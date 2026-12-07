from __future__ import annotations

import math
import os
import re
from collections import OrderedDict
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from backend.app.ml.pipeline import build_model_features, load_model_artifact, predict_rul
from backend.app.schemas import CostScenarioRequest

SUBSET = "FD001"
PREDICTION_CAP = 125
TEST_CASE_ENGINE_COUNT = 20
TEST_CASE_SPLIT_SEED = 42
EARLY_PENALTY_SCALE = 13
LATE_PENALTY_SCALE = 10
RAW_COLUMNS = ["unit", "cycle", "op1", "op2", "op3"] + [f"s{i}" for i in range(1, 22)]
LIMITATIONS = [
    "FD001 is simulated benchmark data, not live aircraft telemetry.",
    "One operating condition and one fault mode.",
    "The seed-fixed 20-engine upload sample is held out; model evaluation uses the remaining 80 official test engines.",
    "The model predicts RUL, not failure probability.",
    "Predictions are capped at 125 cycles; early-life estimates are limited by the target cap.",
    "No calibrated confidence intervals are available.",
    "No validated maintenance safety threshold exists.",
    "The model is a research prototype.",
    "Cross-validation feature selection was not nested.",
    "Results are not operational savings or certified maintenance recommendations.",
]


class DataUnavailableError(RuntimeError):
    """Raised when generated project outputs required by the API are missing."""


def project_root() -> Path:
    configured = os.getenv("CMAPSS_PROJECT_ROOT")
    if configured:
        return Path(configured).expanduser().resolve()
    return Path(__file__).resolve().parents[3]


def artifact_path(root: Path) -> Path:
    configured = os.getenv("CMAPSS_MODEL_PATH")
    if configured:
        return Path(configured).expanduser().resolve()
    return root / "backend" / "artifacts" / "FD001_reg31_xgb.joblib"


def _priority(prediction: float, critical: int, attention: int) -> str:
    if prediction <= critical:
        return "critical"
    if prediction <= attention:
        return "attention"
    return "healthy"


def _suggested_step(priority: str) -> str:
    return {
        "critical": "Review for maintenance planning",
        "attention": "Consider increased monitoring",
        "healthy": "Continue monitoring",
    }[priority]


def _score(actual: np.ndarray, predicted: np.ndarray) -> dict[str, float | int]:
    difference = predicted - actual
    if len(actual) == 0:
        return {"n": 0, "mae": 0.0, "rmse": 0.0, "nasa": 0.0, "direction": "Unavailable"}
    penalties = np.where(
        difference < 0,
        np.expm1(-difference / EARLY_PENALTY_SCALE),
        np.expm1(difference / LATE_PENALTY_SCALE),
    )
    late = int((difference > 0).sum())
    early = int((difference < 0).sum())
    direction = "Mostly late" if late > early else "Mostly early" if early > late else "Balanced"
    return {
        "n": len(actual),
        "mae": float(np.abs(difference).mean()),
        "rmse": float(np.sqrt(np.square(difference).mean())),
        "nasa": float(penalties.sum()),
        "direction": direction,
    }


class CmapssService:
    """Model-backed read-only services for the local FD001 benchmark."""

    def __init__(self, root: Path | None = None) -> None:
        self.root = root or project_root()
        self.model: Any | None = None
        self.features: list[str] = []
        self.params: dict[str, Any] = {}
        self.model_version: str | None = None
        self.model_family = "Unavailable"
        self.prediction_cap = PREDICTION_CAP
        self.raw_test: pd.DataFrame | None = None
        self.feature_history: pd.DataFrame | None = None
        self.prediction_history: dict[int, np.ndarray] = {}
        self.test_engines: pd.DataFrame | None = None
        self.official_rul: dict[int, int] = {}
        self.reserved_test_case_units: list[int] = []
        self.test_case_sample: pd.DataFrame | None = None
        self.uploaded_datasets: OrderedDict[str, dict[str, Any]] = OrderedDict()
        self.kept_sensors: list[str] = []
        self.validation_info = ""

    @property
    def ready(self) -> bool:
        return self.model is not None and self.test_engines is not None

    def initialize(self) -> None:
        data = self.root / "data"
        paths = {
            "trained model artifact": artifact_path(self.root),
            "raw test sensors": data / "test_FD001.txt",
            "official test RUL": data / "RUL_FD001.txt",
        }
        missing = [label for label, path in paths.items() if not path.is_file()]
        if missing:
            raise DataUnavailableError(
                "Required model/data files are missing ("
                + ", ".join(missing)
                + "). Run the RUL presentation notebook once to export the trained artifact."
            )

        try:
            artifact = load_model_artifact(paths["trained model artifact"])
        except Exception as error:
            raise DataUnavailableError(f"Could not load trained model artifact: {error}") from error
        self.model = artifact["model"]
        self.features = list(artifact["feature_names"])
        self.params = dict(artifact["model_parameters"])
        self.model_version = artifact["model_version"]
        self.model_family = artifact["model_family"]
        self.prediction_cap = int(artifact["target_cap_cycles"])
        if self.prediction_cap != PREDICTION_CAP:
            raise DataUnavailableError(
                f"The loaded model predicts with a {self.prediction_cap}-cycle cap; this API contract currently requires {PREDICTION_CAP}."
            )
        preprocess_config = artifact["preprocessing_config"]
        self.kept_sensors = list(preprocess_config["kept_sensors"])
        if not self.features or len(set(self.features)) != len(self.features):
            raise DataUnavailableError("The model artifact has an empty or duplicate feature order.")

        raw_test = pd.read_csv(paths["raw test sensors"], sep=r"\s+", header=None, names=RAW_COLUMNS)
        if raw_test.isna().any().any() or raw_test.duplicated(["unit", "cycle"]).any():
            raise DataUnavailableError("The raw FD001 test sensor file contains missing or duplicate observations.")

        raw_rul = pd.read_csv(paths["official test RUL"], header=None).iloc[:, 0].to_numpy(dtype=int)
        all_test_units = np.sort(raw_test["unit"].unique().astype(int))
        if len(raw_rul) != len(all_test_units) or not np.array_equal(all_test_units, np.arange(1, len(all_test_units) + 1)):
            raise DataUnavailableError("Official test RUL labels are not aligned with the sorted FD001 test engines.")

        if len(all_test_units) <= TEST_CASE_ENGINE_COUNT:
            raise DataUnavailableError("The FD001 test set must contain more than 20 engines to reserve the upload sample.")
        reserved = np.sort(
            np.random.default_rng(TEST_CASE_SPLIT_SEED).choice(
                all_test_units,
                size=TEST_CASE_ENGINE_COUNT,
                replace=False,
            ).astype(int)
        )
        evaluation_units = np.setdiff1d(all_test_units, reserved, assume_unique=True)
        sample_raw = raw_test[raw_test["unit"].isin(reserved)].sort_values(["unit", "cycle"]).reset_index(drop=True)
        evaluation_raw = raw_test[raw_test["unit"].isin(evaluation_units)].sort_values(["unit", "cycle"]).reset_index(drop=True)
        feature_history = build_model_features(evaluation_raw, self.features, preprocess_config)
        all_predictions = predict_rul(self.model, feature_history, self.features, self.prediction_cap)
        feature_history = feature_history.copy()
        feature_history["predicted_rul_cycles"] = all_predictions.astype(float)
        latest = (
            feature_history.sort_values(["unit", "cycle"])
            .groupby("unit", sort=False)
            .tail(1)
            .sort_values("unit")
            .reset_index(drop=True)
        )
        self.raw_test = evaluation_raw
        self.feature_history = feature_history
        self.prediction_history = {
            int(unit): group["predicted_rul_cycles"].to_numpy(dtype=float)
            for unit, group in feature_history.groupby("unit", sort=True)
        }
        self.test_engines = latest[["unit", "cycle", "predicted_rul_cycles"]].copy()
        self.official_rul = {
            int(unit): int(raw_rul[int(unit) - 1])
            for unit in evaluation_units
        }
        self.reserved_test_case_units = reserved.tolist()
        self.test_case_sample = sample_raw
        self.validation_info = (
            f"Loaded model artifact {self.model_version}; seed {TEST_CASE_SPLIT_SEED} reserves "
            f"{TEST_CASE_ENGINE_COUNT} official test engines for upload testing and evaluates the remaining {len(evaluation_units)}."
        )

    def health(self, detail: str | None = None) -> dict[str, Any]:
        engine_count = len(self.test_engines) if self.test_engines is not None else 0
        return {
            "status": "ready" if self.ready else "not_ready",
            "dataset": "NASA C-MAPSS FD001",
            "model": f"{self.model_family} · NASA C-MAPSS FD001 RUL regressor",
            "model_version": self.model_version,
            "model_ready": self.ready,
            "engine_count": engine_count,
            "reserved_upload_engine_count": len(self.reserved_test_case_units),
            "reserved_upload_engine_ids": [f"ENG-{unit:03d}" for unit in self.reserved_test_case_units],
            "feature_count": len(self.features),
            "detail": detail,
        }

    def _require_ready(self) -> tuple[Any, pd.DataFrame, pd.DataFrame]:
        if self.model is None or self.test_engines is None or self.raw_test is None or self.feature_history is None:
            raise DataUnavailableError("The model service is not ready. Check /api/v1/health and run the notebook workflow if data is missing.")
        return self.model, self.test_engines, self.raw_test

    def register_uploaded_dataset(
        self,
        dataset_id: str,
        dataset_name: str,
        raw: pd.DataFrame,
        feature_history: pd.DataFrame,
        response: dict[str, Any],
    ) -> None:
        engines = (
            feature_history.sort_values(["unit", "cycle"])
            .groupby("unit", sort=False)
            .tail(1)[["unit", "cycle", "predicted_rul_cycles"]]
            .sort_values("unit")
            .reset_index(drop=True)
        )
        self.uploaded_datasets[dataset_id] = {
            "dataset_name": dataset_name,
            "raw": raw.reset_index(drop=True),
            "feature_history": feature_history.reset_index(drop=True),
            "engines": engines,
            "response": response,
        }
        self.uploaded_datasets.move_to_end(dataset_id)
        while len(self.uploaded_datasets) > 10:
            self.uploaded_datasets.popitem(last=False)

    def get_uploaded_dataset(self, dataset_id: str) -> dict[str, Any]:
        try:
            return self.uploaded_datasets[dataset_id]
        except KeyError as error:
            raise KeyError("The uploaded dataset expired or is no longer available. Upload it again to continue.") from error

    def get_uploaded_prediction(self, dataset_id: str) -> dict[str, Any]:
        return self.get_uploaded_dataset(dataset_id)["response"]

    def export_test_case_sample_csv(self) -> str:
        if self.test_case_sample is None:
            raise DataUnavailableError("The reserved 20-engine test sample is not available.")
        return self.test_case_sample[RAW_COLUMNS].to_csv(index=False, float_format="%.8g")

    def _summary(self, row: pd.Series, critical: int, attention: int) -> dict[str, Any]:
        prediction = float(row["predicted_rul_cycles"])
        priority = _priority(prediction, critical, attention)
        return {
            "engine_id": f"ENG-{int(row['unit']):03d}",
            "current_cycle": int(row["cycle"]),
            "predicted_rul_cycles": prediction,
            "priority": priority,
            "suggested_next_step": _suggested_step(priority),
            "prediction_status": "available",
        }

    def get_fleet(
        self,
        critical_max_cycles: int,
        attention_max_cycles: int,
        search: str,
        priority: str | None,
        page: int,
        page_size: int,
        sort: str,
        dataset_id: str | None = None,
    ) -> dict[str, Any]:
        if dataset_id:
            engines = self.get_uploaded_dataset(dataset_id)["engines"]
        else:
            _, engines, _ = self._require_ready()
        if critical_max_cycles >= attention_max_cycles:
            raise ValueError("attention_max_cycles must be greater than critical_max_cycles.")
        frame = engines.copy()
        frame["priority"] = frame["predicted_rul_cycles"].map(
            lambda prediction: _priority(float(prediction), critical_max_cycles, attention_max_cycles)
        )
        counts = frame["priority"].value_counts().to_dict()
        distribution = {
            "critical": int(counts.get("critical", 0)),
            "attention": int(counts.get("attention", 0)),
            "healthy": int(counts.get("healthy", 0)),
            "unavailable": 0,
        }

        if search.strip():
            needle = search.strip().upper()
            frame = frame[frame["unit"].map(lambda unit: f"ENG-{int(unit):03d}").str.contains(re.escape(needle), regex=True)]
        if priority:
            frame = frame[frame["priority"] == priority]
        if sort == "current_cycle_asc":
            frame = frame.sort_values(["cycle", "unit"])
        elif sort == "engine_id_asc":
            frame = frame.sort_values("unit")
        else:
            frame = frame.sort_values(["predicted_rul_cycles", "unit"])

        matched = len(frame)
        total_pages = max(1, math.ceil(matched / page_size))
        start = (page - 1) * page_size
        rows = [self._summary(row, critical_max_cycles, attention_max_cycles) for _, row in frame.iloc[start : start + page_size].iterrows()]
        return {
            "total_engines": len(engines),
            "matched_engines": matched,
            "predictions_available": len(engines),
            "critical_max_cycles": critical_max_cycles,
            "attention_max_cycles": attention_max_cycles,
            "distribution": distribution,
            "engines": rows,
            "total_pages": total_pages,
            "page": page,
            "page_size": page_size,
        }

    def get_engine(
        self,
        engine_id: str,
        mode: str,
        critical_threshold: int = 15,
        attention_threshold: int = 30,
        dataset_id: str | None = None,
    ) -> dict[str, Any]:
        uploaded = self.get_uploaded_dataset(dataset_id) if dataset_id else None
        if uploaded:
            engines = uploaded["engines"]
            raw = uploaded["raw"]
            feature_history = uploaded["feature_history"]
        else:
            _, engines, raw = self._require_ready()
            feature_history = self.feature_history
        normalized = engine_id.strip().upper()
        match = re.fullmatch(r"ENG-(\d{1,3})", normalized)
        if not match:
            raise KeyError(f"Engine {engine_id} was not found. Use an ID such as ENG-001.")
        unit = int(match.group(1))
        engine = engines[engines["unit"] == unit]
        if engine.empty:
            cohort = "the active uploaded dataset" if uploaded else "the default 80-engine evaluation cohort; reserved IDs are for the upload test case"
            raise KeyError(f"Engine {normalized} is not in {cohort}.")
        row = engine.iloc[0]
        prediction = float(row["predicted_rul_cycles"])
        priority = _priority(prediction, critical_threshold, attention_threshold)
        sensor_rows = raw[raw["unit"] == unit]
        history_rows = feature_history[feature_history["unit"] == unit].sort_values("cycle")
        actual = self.official_rul[unit] if mode == "evaluation" and uploaded is None else None
        explanation = self._explain_engine(history_rows)
        return {
            **self._summary(row, critical_threshold, attention_threshold),
            "dataset": uploaded["dataset_name"] if uploaded else "NASA C-MAPSS FD001 evaluation cohort (80 engines)",
            "official_rul_cycles": actual,
            "rul_history": [
                {"cycle": int(point.cycle), "predicted_rul_cycles": float(point.predicted_rul_cycles)}
                for point in history_rows.itertuples(index=False)
            ],
            "sensor_history": [
                {
                    "cycle": int(sensor.cycle),
                    "sensors": {name: float(getattr(sensor, name)) for name in self.kept_sensors},
                }
                for sensor in sensor_rows.itertuples(index=False)
            ],
            "explanation": explanation,
            "maintenance_guidance": {
                "status": "available",
                "rule": f"predicted_rul_cycles <= {attention_threshold}",
                "message": f"{_suggested_step(priority)} under the configured planning threshold of {attention_threshold} cycles. This is a research planning rule, not a safety limit.",
            },
        }

    def _explain_engine(self, history_rows: pd.DataFrame) -> dict[str, Any]:
        """Return the strongest native XGBoost TreeSHAP contributions for the latest row."""
        try:
            if self.model is None or history_rows.empty or not self.features:
                raise ValueError("The model or latest engine feature row is unavailable.")
            from xgboost import DMatrix

            scaler = self.model.named_steps["scale"]
            estimator = self.model.named_steps["xgb"]
            latest = history_rows.iloc[[-1]][self.features]
            scaled = scaler.transform(latest)
            raw_contributions = estimator.get_booster().predict(
                DMatrix(scaled), pred_contribs=True
            )[0, :-1]
            order = np.argsort(np.abs(raw_contributions))[::-1][:5]
            contributions = [
                {"feature": self.features[int(index)], "contribution": float(raw_contributions[index])}
                for index in order
            ]
            return {
                "status": "available",
                "message": "Native XGBoost TreeSHAP contributions for the latest engine observation. Positive values push predicted RUL higher; negative values push it lower.",
                "contributions": contributions,
            }
        except Exception as error:
            return {
                "status": "unavailable",
                "message": f"Feature attribution is unavailable for this model output: {error}",
                "contributions": None,
            }

    def get_performance(self) -> dict[str, Any]:
        _, engines, _ = self._require_ready()
        units = engines["unit"].to_numpy(dtype=int)
        predicted = engines["predicted_rul_cycles"].to_numpy(dtype=float)
        actual = np.asarray([self.official_rul[int(unit)] for unit in units], dtype=float)
        residual = predicted - actual
        overall = _score(actual, predicted)
        variance = float(np.square(actual - actual.mean()).sum())
        r2 = 1 - float(np.square(residual).sum()) / variance if variance > 0 else 0.0

        range_metrics = []
        for label, mask in [
            ("All engines", np.ones(len(actual), dtype=bool)),
            (f"Official RUL ≤ {PREDICTION_CAP}", actual <= PREDICTION_CAP),
            (f"Official RUL > {PREDICTION_CAP}", actual > PREDICTION_CAP),
        ]:
            scores = _score(actual[mask], predicted[mask])
            if scores["n"] == 0:
                continue
            range_metrics.append(
                {
                    "range": label,
                    "engines": int(scores["n"]),
                    "mae_cycles": float(scores["mae"]),
                    "rmse_cycles": float(scores["rmse"]),
                    "nasa_score": float(scores["nasa"]),
                    "error_direction": str(scores["direction"]),
                }
            )

        bin_width = 5
        left = math.floor(float(residual.min()) / bin_width) * bin_width
        right = math.ceil(float(residual.max()) / bin_width) * bin_width
        if left == right:
            right += bin_width
        edges = np.arange(left, right + bin_width, bin_width)
        if len(edges) < 2:
            edges = np.array([left, left + bin_width])
        counts, boundaries = np.histogram(residual, bins=edges)
        residual_distribution = [
            {"residual_cycles": int(round((boundaries[index] + boundaries[index + 1]) / 2)), "count": int(count)}
            for index, count in enumerate(counts)
            if count > 0
        ]
        points = [
            {
                "engine_id": f"ENG-{int(unit):03d}",
                "actual_rul_cycles": int(actual_value),
                "predicted_rul_cycles": float(predicted_value),
                "residual_cycles": float(error),
            }
            for unit, actual_value, predicted_value, error in zip(units, actual, predicted, residual, strict=True)
        ]
        return {
            "split": "FD001 held-out 80 engines · 20 reserved for upload testing",
            "engine_count": len(points),
            "mae_cycles": float(overall["mae"]),
            "rmse_cycles": float(overall["rmse"]),
            "r2": float(r2),
            "nasa_score": float(overall["nasa"]),
            "median_absolute_error_cycles": float(np.median(np.abs(residual))),
            "prediction_cap_cycles": PREDICTION_CAP,
            "evaluation_points": points,
            "residual_distribution": residual_distribution,
            "by_rul_range": range_metrics,
            "limitations": LIMITATIONS,
        }

    def export_performance_csv(self) -> str:
        performance = self.get_performance()
        frame = pd.DataFrame(performance["evaluation_points"])
        frame["absolute_error_cycles"] = (frame["predicted_rul_cycles"] - frame["actual_rul_cycles"]).abs()
        return frame.to_csv(index=False, float_format="%.6f")

    def calculate_cost_scenario(
        self,
        request: CostScenarioRequest,
        dataset_id: str | None = None,
    ) -> dict[str, Any]:
        if dataset_id:
            uploaded = self.get_uploaded_dataset(dataset_id)
            engines = uploaded["engines"]
            dataset_name = uploaded["dataset_name"]
        else:
            _, engines, _ = self._require_ready()
            dataset_name = "NASA C-MAPSS FD001 evaluation cohort (80 engines)"
        horizon = request.scenario_horizon_cycles
        threshold = request.attention_threshold_cycles
        interval = request.fixed_interval_cycles
        predictions = engines["predicted_rul_cycles"].to_numpy(dtype=float)

        run_failures = int((predictions <= horizon).sum())
        fixed_interventions = 0
        fixed_failures = 0.0
        model_interventions = 0
        model_failures = 0.0
        residual_failure_fraction = 1.0 - request.preventive_effectiveness_pct / 100.0
        for predicted_rul in predictions:
            failure_in_horizon = float(predicted_rul) <= horizon

            # With no maintenance history, model one upcoming service opportunity
            # relative to the current observation instead of guessing from cycle modulo.
            fixed_service_time = float(interval)
            fixed_service_in_horizon = fixed_service_time <= horizon and (
                not failure_in_horizon or fixed_service_time < float(predicted_rul)
            )
            fixed_interventions += int(fixed_service_in_horizon)
            if failure_in_horizon:
                fixed_failures += (
                    residual_failure_fraction
                    if fixed_service_in_horizon and fixed_service_time < float(predicted_rul)
                    else 1.0
                )

            model_review_time = max(float(predicted_rul) - threshold, 0.0)
            model_service_in_horizon = float(predicted_rul) > 0 and model_review_time <= horizon
            model_interventions += int(model_service_in_horizon)
            if failure_in_horizon:
                model_failures += (
                    residual_failure_fraction
                    if model_service_in_horizon and model_review_time < float(predicted_rul)
                    else 1.0
                )

        specs = [
            (
                "run_to_failure",
                "Run-to-Failure",
                0,
                run_failures,
                "Assumed event count: engines whose predicted RUL is within the scenario horizon; no preventive service is modeled.",
            ),
            (
                "fixed_schedule",
                "Fixed Schedule",
                fixed_interventions,
                fixed_failures,
                "One fixed service opportunity is scheduled one interval after the current observation. If it occurs by the predicted failure, it reduces expected failures by the user-selected effectiveness assumption.",
            ),
            (
                "model_driven",
                "Model-Driven Policy",
                model_interventions,
                model_failures,
                "One review is scheduled when predicted RUL reaches the attention band. If it occurs by the predicted failure, it reduces expected failures by the user-selected effectiveness assumption.",
            ),
        ]
        strategies = []
        for key, label, interventions, failures, explanation in specs:
            preventive_cost = interventions * request.preventive_cost_usd
            failure_cost = failures * request.failure_cost_usd
            strategies.append(
                {
                    "key": key,
                    "label": label,
                    "total_cost_usd": float(preventive_cost + failure_cost),
                    "preventive_interventions": int(interventions),
                    "assumed_failures": float(failures),
                    "preventive_cost_usd": float(preventive_cost),
                    "failure_cost_usd": float(failure_cost),
                    "explanation": explanation,
                }
            )
        run_total = strategies[0]["total_cost_usd"]
        model_total = strategies[2]["total_cost_usd"]
        return {
            "status": "available",
            "assumptions": request.model_dump(),
            "engine_count": len(engines),
            "dataset_name": dataset_name,
            "strategies": strategies,
            "savings_vs_run_to_failure_usd": float(run_total - model_total),
            "provenance": "scenario_assumption",
        }
