from __future__ import annotations

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from backend.app.ml.pipeline import load_model_artifact
from backend.app.main import app
from backend.app.services.model_service import artifact_path, project_root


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
    assert body["engine_count"] == 100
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
    assert body["total_engines"] == body["matched_engines"] == 100
    assert body["predictions_available"] == 100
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
    assert planning_body["explanation"]["status"] == "pending"
    assert planning_body["prediction_status"] == "available"
    custom = client.get("/api/v1/engines/ENG-001?mode=planning&critical_max_cycles=124&attention_max_cycles=125")
    assert custom.status_code == 200
    assert custom.json()["priority"] == "critical"
    assert client.get("/api/v1/engines/ENG-001?critical_max_cycles=30&attention_max_cycles=15").status_code == 422


def test_performance_matches_saved_selected_model_metrics(client: TestClient) -> None:
    response = client.get("/api/v1/model/performance")
    assert response.status_code == 200
    body = response.json()
    stored = pd.read_csv("processed/FD001_reg31_test_evaluation.csv").iloc[0]
    assert body["engine_count"] == 100
    assert body["mae_cycles"] == pytest.approx(stored["MAE"], abs=1e-6)
    assert body["rmse_cycles"] == pytest.approx(stored["RMSE"], abs=1e-6)
    assert body["r2"] == pytest.approx(stored["R2"], abs=1e-6)
    assert body["nasa_score"] == pytest.approx(stored["NASA_total"], abs=1e-5)
    assert len(body["evaluation_points"]) == 100
    assert {row["engines"] for row in body["by_rul_range"] if row["range"] != "All engines"} == {11, 89}


def test_evaluation_export_returns_rows(client: TestClient) -> None:
    response = client.get("/api/v1/model/performance/export")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    assert "attachment" in response.headers["content-disposition"]
    exported = pd.read_csv(pd.io.common.StringIO(response.text))
    assert len(exported) == 100
    assert {"actual_rul_cycles", "predicted_rul_cycles", "residual_cycles"}.issubset(exported.columns)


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
