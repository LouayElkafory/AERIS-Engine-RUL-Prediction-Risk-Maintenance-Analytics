from __future__ import annotations

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from backend.app.ml.pipeline import load_model_artifact
from backend.app.main import app
from backend.app.services.model_service import (
    TEST_CASE_ENGINE_COUNT,
    TEST_CASE_SPLIT_SEED,
    artifact_path,
    project_root,
)


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as test_client:
        yield test_client


def test_health_reports_model_ready(client: TestClient) -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ready"
    assert body["model_ready"] is True
    assert body["engine_count"] == 80
    assert body["reserved_upload_engine_count"] == TEST_CASE_ENGINE_COUNT == 20
    expected_reserved = sorted(np.random.default_rng(TEST_CASE_SPLIT_SEED).choice(np.arange(1, 101), 20, replace=False).tolist())
    assert body["reserved_upload_engine_ids"] == [f"ENG-{unit:03d}" for unit in expected_reserved]
    assert body["feature_count"] == 33
    assert body["model_version"].startswith("fd001-")


def test_api_loads_the_exported_notebook_artifact_without_retraining(client: TestClient) -> None:
    path = artifact_path(project_root())
    before = path.stat().st_mtime_ns
    artifact = load_model_artifact(path)
    service = app.state.service
    assert service.model_version == artifact["model_version"]
    assert service.features == artifact["feature_names"]
    assert type(service.model) is type(artifact["model"])
    assert path.stat().st_mtime_ns == before
    assert service.feature_history["predicted_rul_cycles"].between(0, artifact["target_cap_cycles"]).all()


def test_fleet_uses_model_predictions_and_filters(client: TestClient) -> None:
    response = client.get("/api/v1/fleet?page=1&page_size=6&sort=predicted_rul_asc")
    assert response.status_code == 200
    body = response.json()
    assert body["total_engines"] == body["matched_engines"] == 80
    assert body["predictions_available"] == 80
    assert len(body["engines"]) == 6
    assert body["engines"][0]["predicted_rul_cycles"] <= body["engines"][-1]["predicted_rul_cycles"]
    assert set(body["distribution"]) == {"critical", "attention", "healthy", "unavailable"}

    filtered = client.get("/api/v1/fleet?search=ENG-001&page_size=100")
    assert filtered.status_code == 200
    assert filtered.json()["matched_engines"] == 1
    assert filtered.json()["engines"][0]["engine_id"] == "ENG-001"


def test_engine_planning_hides_labels_and_evaluation_returns_official_label(client: TestClient) -> None:
    planning = client.get("/api/v1/engines/ENG-001?mode=planning")
    evaluation = client.get("/api/v1/engines/ENG-001?mode=evaluation")
    assert planning.status_code == evaluation.status_code == 200
    planning_body = planning.json()
    evaluation_body = evaluation.json()
    assert planning_body["official_rul_cycles"] is None
    assert evaluation_body["official_rul_cycles"] is not None
    assert len(planning_body["rul_history"]) > 1
    assert len(planning_body["sensor_history"]) > 1
    assert planning_body["explanation"]["status"] == "available"
    assert len(planning_body["explanation"]["contributions"]) == 5
    assert planning_body["prediction_status"] == "available"
    custom = client.get("/api/v1/engines/ENG-001?mode=planning&critical_max_cycles=124&attention_max_cycles=125")
    assert custom.status_code == 200
    assert custom.json()["priority"] == "critical"
    assert client.get("/api/v1/engines/ENG-001?critical_max_cycles=30&attention_max_cycles=15").status_code == 422


def test_performance_matches_the_current_artifact_on_the_80_engine_cohort(client: TestClient) -> None:
    response = client.get("/api/v1/model/performance")
    assert response.status_code == 200
    body = response.json()
    service = app.state.service
    engines = service.test_engines
    actual = np.asarray([service.official_rul[int(unit)] for unit in engines["unit"]], dtype=float)
    predicted = engines["predicted_rul_cycles"].to_numpy(dtype=float)
    residual = predicted - actual
    expected_mae = float(np.abs(residual).mean())
    expected_rmse = float(np.sqrt(np.square(residual).mean()))
    expected_r2 = float(1 - np.square(residual).sum() / np.square(actual - actual.mean()).sum())
    expected_nasa = float(np.where(residual < 0, np.expm1(-residual / 13), np.expm1(residual / 10)).sum())

    assert body["split"] == "FD001 held-out 80 engines · 20 reserved for upload testing"
    assert body["engine_count"] == 80
    assert body["mae_cycles"] == pytest.approx(expected_mae, abs=1e-9)
    assert body["rmse_cycles"] == pytest.approx(expected_rmse, abs=1e-9)
    assert body["r2"] == pytest.approx(expected_r2, abs=1e-9)
    assert body["nasa_score"] == pytest.approx(expected_nasa, abs=1e-8)
    assert len(body["evaluation_points"]) == 80
    assert set(engines["unit"].astype(int)).isdisjoint(service.reserved_test_case_units)
    assert sum(row["engines"] for row in body["by_rul_range"]) == 160  # All engines row plus the two disjoint RUL ranges.


def test_evaluation_export_returns_rows(client: TestClient) -> None:
    response = client.get("/api/v1/model/performance/export")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    assert "attachment" in response.headers["content-disposition"]
    exported = pd.read_csv(pd.io.common.StringIO(response.text))
    assert len(exported) == 80
    assert {"actual_rul_cycles", "predicted_rul_cycles", "residual_cycles"}.issubset(exported.columns)


def test_reserved_20_engine_upload_flows_into_fleet_engine_and_cost_pages(client: TestClient) -> None:
    sample = client.get("/api/v1/test-cases/sample")
    assert sample.status_code == 200
    assert "fd001-reserved-20-engine-test-case.csv" in sample.headers["content-disposition"]
    raw = pd.read_csv(pd.io.common.StringIO(sample.text))
    fixture = pd.read_csv("tests/fixtures/input_cases/uploads/fd001_reserved_20_engine_test_case.csv")
    service = app.state.service
    assert raw["unit"].nunique() == 20
    assert sorted(raw["unit"].unique().astype(int).tolist()) == service.reserved_test_case_units
    assert len(raw.columns) == 26
    pd.testing.assert_frame_equal(raw, fixture)
    reserved_id = f"ENG-{service.reserved_test_case_units[0]:03d}"
    excluded = client.get(f"/api/v1/engines/{reserved_id}?mode=planning")
    assert excluded.status_code == 404
    assert "reserved IDs" in excluded.json()["detail"]

    uploaded = client.post(
        "/api/v1/test-cases/predict?critical_max_cycles=15&attention_max_cycles=30",
        content=sample.text,
        headers={"Content-Type": "text/plain", "X-Upload-Filename": "reserved-sample.csv"},
    )
    assert uploaded.status_code == 200
    result = uploaded.json()
    dataset_id = result["dataset_id"]
    assert result["engine_count"] == 20
    assert result["dataset_name"] == "reserved-sample.csv"
    assert client.get(f"/api/v1/test-cases/{dataset_id}").json()["dataset_id"] == dataset_id

    fleet = client.get(f"/api/v1/fleet?page_size=100&dataset_id={dataset_id}")
    assert fleet.status_code == 200
    assert fleet.json()["total_engines"] == fleet.json()["predictions_available"] == 20
    assert {row["engine_id"] for row in fleet.json()["engines"]} == {row["engine_id"] for row in result["engines"]}

    engine_id = result["engines"][0]["engine_id"]
    detail = client.get(f"/api/v1/engines/{engine_id}?mode=evaluation&dataset_id={dataset_id}")
    assert detail.status_code == 200
    assert detail.json()["dataset"] == "reserved-sample.csv"
    assert detail.json()["official_rul_cycles"] is None
    assert len(detail.json()["sensor_history"]) > 1

    scenario = {
        "attention_threshold_cycles": 30,
        "scenario_horizon_cycles": 30,
        "preventive_cost_usd": 8000,
        "failure_cost_usd": 40000,
        "fixed_interval_cycles": 150,
    }
    uploaded_costs = client.post(f"/api/v1/cost-scenarios?dataset_id={dataset_id}", json=scenario)
    baseline_costs = client.post("/api/v1/cost-scenarios", json=scenario)
    assert uploaded_costs.status_code == baseline_costs.status_code == 200
    assert uploaded_costs.json()["engine_count"] == 20
    assert uploaded_costs.json()["dataset_name"] == "reserved-sample.csv"
    assert baseline_costs.json()["engine_count"] == 80
    assert client.get("/api/v1/fleet?dataset_id=missing-upload-id").status_code == 404


def test_cost_scenario_uses_predictions_and_returns_calculated_costs(client: TestClient) -> None:
    request = {
        "attention_threshold_cycles": 30,
        "scenario_horizon_cycles": 30,
        "preventive_cost_usd": 8000,
        "failure_cost_usd": 40000,
        "fixed_interval_cycles": 150,
    }
    response = client.post("/api/v1/cost-scenarios", json=request)
    assert response.status_code == 200
    body = response.json()
    assert body["provenance"] == "scenario_assumption"
    strategies = {item["key"]: item for item in body["strategies"]}
    for result in strategies.values():
        assert result["total_cost_usd"] == pytest.approx(
            result["preventive_cost_usd"] + result["failure_cost_usd"]
        )
    assert strategies["run_to_failure"]["preventive_interventions"] == 0
    assert strategies["run_to_failure"]["assumed_failures"] > 0
    assert strategies["model_driven"]["preventive_interventions"] > 0
    assert "attention band" in strategies["model_driven"]["explanation"]


@pytest.mark.parametrize(
    "query",
    [
        "critical_max_cycles=30&attention_max_cycles=15",
        "critical_max_cycles=126&attention_max_cycles=127",
        "page=0",
        "page_size=101",
    ],
)
def test_invalid_fleet_query_is_rejected(client: TestClient, query: str) -> None:
    assert client.get(f"/api/v1/fleet?{query}").status_code == 422


def test_invalid_cost_scenario_is_rejected(client: TestClient) -> None:
    response = client.post(
        "/api/v1/cost-scenarios",
        json={
            "attention_threshold_cycles": 130,
            "scenario_horizon_cycles": 30,
            "preventive_cost_usd": -1,
            "failure_cost_usd": 40000,
            "fixed_interval_cycles": 150,
        },
    )
    assert response.status_code == 422


def test_unknown_engine_is_not_returned(client: TestClient) -> None:
    assert client.get("/api/v1/engines/ENG-999?mode=planning").status_code == 404
