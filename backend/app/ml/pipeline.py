from __future__ import annotations

import hashlib
import json
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBRegressor

ARTIFACT_FORMAT = "aeris-cmapss-rul"
ARTIFACT_FORMAT_VERSION = 1


def build_model_features(
    data: pd.DataFrame,
    model_features: list[str],
    preprocessing_config: dict[str, Any],
) -> pd.DataFrame:
    """Build the notebook's scaled, causal FD001 features for each cycle."""
    required = {"unit", "cycle", *preprocessing_config["kept_sensors"]}
    missing = sorted(required.difference(data.columns))
    if missing:
        raise ValueError(f"Raw engine data is missing required columns: {missing}.")
    if data[list(required)].isna().any().any():
        raise ValueError("Raw engine data contains missing values in model inputs.")
    if data.duplicated(["unit", "cycle"]).any():
        raise ValueError("Raw engine data contains duplicate unit/cycle rows.")

    sensors: list[str] = list(preprocessing_config["kept_sensors"])
    scaler_mean = preprocessing_config["scaler_mean"]
    scaler_std = preprocessing_config["scaler_std"]
    baseline_cycles = int(preprocessing_config["baseline_cycles"])

    scaled = data.copy()
    for sensor in sensors:
        scale = float(scaler_std[sensor])
        if not np.isfinite(scale) or scale == 0:
            raise ValueError(f"Invalid saved scale for sensor {sensor}.")
        mean = float(scaler_mean[sensor])
        if not np.isfinite(mean):
            raise ValueError(f"Invalid saved mean for sensor {sensor}.")
        scaled[sensor] = (scaled[sensor] - mean) / scale

    parts: list[pd.DataFrame] = []
    ordered = scaled.sort_values(["unit", "cycle"])
    for _, engine in ordered.groupby("unit", sort=False):
        columns: dict[str, Any] = {"unit": engine["unit"], "cycle": engine["cycle"]}
        for feature in model_features:
            if feature == "cycle":
                continue
            sensor = feature.split("_", 1)[0]
            if sensor not in sensors:
                raise ValueError(f"Selected feature {feature} requires a sensor not retained in preprocessing metadata.")
            values = engine[sensor]
            if feature == sensor:
                columns[feature] = values
            elif "_mean" in feature:
                window = int(feature.rsplit("_mean", 1)[1])
                if window < 1:
                    raise ValueError(f"Selected feature {feature} has an invalid rolling window.")
                columns[feature] = values.rolling(window, min_periods=1).mean()
            elif feature.endswith("_delta"):
                baseline = values.expanding().mean().where(
                    engine["cycle"] <= baseline_cycles,
                    values.iloc[:baseline_cycles].mean(),
                )
                columns[feature] = values - baseline
            else:
                raise ValueError(f"Unsupported selected feature in model artifact: {feature}.")
        parts.append(pd.DataFrame(columns, index=engine.index))

    if not parts:
        raise ValueError("No engine rows were supplied for feature generation.")
    result = pd.concat(parts, ignore_index=True)[["unit", *model_features]]
    if not np.isfinite(result[model_features].to_numpy(dtype=float)).all():
        raise ValueError("Generated model features contain non-finite values.")
    return result


def build_regression_pipeline(
    parameters: dict[str, Any],
    *,
    random_state: int = 42,
    n_jobs: int = 2,
) -> Pipeline:
    """Return the same post-feature-scaling XGBoost pipeline used for training."""
    return Pipeline(
        [
            ("scale", StandardScaler()),
            (
                "xgb",
                XGBRegressor(
                    **parameters,
                    random_state=random_state,
                    n_jobs=n_jobs,
                ),
            ),
        ]
    )


def predict_rul(
    model: Any,
    feature_rows: pd.DataFrame,
    feature_names: list[str],
    target_cap: int,
) -> np.ndarray:
    missing = sorted(set(feature_names).difference(feature_rows.columns))
    if missing:
        raise ValueError(f"Inference rows are missing model features: {missing}.")
    matrix = feature_rows[feature_names].to_numpy(dtype=float)
    if matrix.ndim != 2 or matrix.shape[1] != len(feature_names) or not np.isfinite(matrix).all():
        raise ValueError("Inference features must be a finite two-dimensional matrix in saved feature order.")
    predictions = np.asarray(model.predict(feature_rows[feature_names]), dtype=float).reshape(-1)
    if len(predictions) != len(feature_rows) or not np.isfinite(predictions).all():
        raise ValueError("The loaded model returned missing, non-finite, or misaligned predictions.")
    return np.clip(predictions, 0, target_cap)


def _training_signature(
    feature_names: list[str],
    training_features: pd.DataFrame,
    training_target: np.ndarray,
    parameters: dict[str, Any],
    preprocessing_config: dict[str, Any],
    target_cap: int,
) -> str:
    data_hash = pd.util.hash_pandas_object(
        training_features[feature_names], index=False
    ).to_numpy().tobytes() + np.asarray(training_target, dtype=float).tobytes()
    metadata = json.dumps(
        {
            "features": feature_names,
            "parameters": parameters,
            "preprocessing": preprocessing_config,
            "target_cap": target_cap,
        },
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    return hashlib.sha256(metadata + data_hash).hexdigest()


def export_model_artifact(
    path: str | Path,
    *,
    model: Any,
    feature_names: list[str],
    preprocessing_config: dict[str, Any],
    parameters: dict[str, Any],
    training_features: pd.DataFrame,
    training_target: np.ndarray,
    training_engine_ids: list[int] | np.ndarray,
    target_cap: int = 125,
    subset: str = "FD001",
) -> dict[str, Any]:
    """Atomically export a fitted model and the exact metadata needed for inference."""
    if not hasattr(model, "predict"):
        raise ValueError("Only a fitted model exposing predict() can be exported.")
    if not feature_names or len(set(feature_names)) != len(feature_names):
        raise ValueError("Model feature names must be non-empty and unique.")
    if not set(feature_names).issubset(training_features.columns):
        raise ValueError("Training feature rows do not contain every selected model feature.")
    if target_cap < 1:
        raise ValueError("The RUL target cap must be a positive number of cycles.")

    signature = _training_signature(
        feature_names,
        training_features,
        training_target,
        parameters,
        preprocessing_config,
        target_cap,
    )
    artifact = {
        "artifact_format": ARTIFACT_FORMAT,
        "artifact_format_version": ARTIFACT_FORMAT_VERSION,
        "model_version": f"{subset.lower()}-{signature[:12]}",
        "model_family": type(model.named_steps["xgb"]).__name__ if hasattr(model, "named_steps") and "xgb" in model.named_steps else type(model).__name__,
        "created_at_utc": datetime.now(timezone.utc).isoformat(),
        "subset": subset,
        "target_cap_cycles": int(target_cap),
        "feature_names": list(feature_names),
        "preprocessing_config": preprocessing_config,
        "model_parameters": dict(parameters),
        "training_engine_ids": sorted(int(unit) for unit in training_engine_ids),
        "training_signature": signature,
        "model": model,
    }

    target = Path(path).expanduser().resolve()
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.with_name(f".{target.name}.tmp")
    try:
        joblib.dump(artifact, temporary)
        os.replace(temporary, target)
    finally:
        if temporary.exists():
            temporary.unlink()
    return {key: value for key, value in artifact.items() if key != "model"}


def load_model_artifact(path: str | Path) -> dict[str, Any]:
    artifact = joblib.load(Path(path).expanduser().resolve())
    if not isinstance(artifact, dict):
        raise ValueError("The model artifact must be a versioned dictionary.")
    required = {
        "artifact_format",
        "artifact_format_version",
        "model_version",
        "model_family",
        "subset",
        "target_cap_cycles",
        "feature_names",
        "preprocessing_config",
        "model_parameters",
        "model",
    }
    missing = sorted(required.difference(artifact))
    if missing:
        raise ValueError(f"The saved model artifact is missing metadata: {missing}.")
    if artifact["artifact_format"] != ARTIFACT_FORMAT or artifact["artifact_format_version"] != ARTIFACT_FORMAT_VERSION:
        raise ValueError("This backend does not support the saved model artifact format/version.")
    if artifact["subset"] != "FD001":
        raise ValueError(f"Expected an FD001 model artifact, got {artifact['subset']}.")
    if not isinstance(artifact["model_version"], str) or not artifact["model_version"].strip():
        raise ValueError("The model artifact does not declare a valid model version.")
    if not isinstance(artifact["model_family"], str) or not artifact["model_family"].strip():
        raise ValueError("The model artifact does not declare a model family.")
    if not hasattr(artifact["model"], "predict"):
        raise ValueError("The model artifact has no callable prediction model.")
    if not isinstance(artifact["feature_names"], list) or not artifact["feature_names"]:
        raise ValueError("The model artifact has no selected feature order.")
    if not isinstance(artifact["preprocessing_config"], dict):
        raise ValueError("The model artifact has no preprocessing metadata.")
    return artifact
