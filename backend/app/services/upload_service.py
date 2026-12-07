from __future__ import annotations

import io
import re
import uuid
from typing import Any

import pandas as pd

from backend.app.ml.pipeline import build_model_features, load_model_artifact, predict_rul
from backend.app.services.model_service import (
    RAW_COLUMNS,
    CmapssService,
    _priority,
    _suggested_step,
    artifact_path,
)

MAX_ROWS = 60_000
MAX_ENGINES = 200
_NUMBER = re.compile(r"[-+]?\d+(\.\d+)?([eE][-+]?\d+)?")
_config_cache: dict[str, dict[str, Any]] = {}


class UploadValidationError(ValueError):
    """The uploaded test-case file is not usable; the message is safe to show to the user."""


def _preprocessing_config(service: CmapssService) -> dict[str, Any]:
    path = artifact_path(service.root)
    key = str(path)
    if key not in _config_cache:
        _config_cache[key] = load_model_artifact(path)["preprocessing_config"]
    return _config_cache[key]


def parse_test_case(text: str) -> pd.DataFrame:
    text = text.strip()
    if not text:
        raise UploadValidationError("The uploaded file is empty.")

    first_line = text.splitlines()[0].strip()
    first_token = re.split(r"[\s,;]+", first_line)[0]
    has_header = not _NUMBER.fullmatch(first_token)

    try:
        frame = pd.read_csv(
            io.StringIO(text),
            sep=r"[\s,;]+",
            engine="python",
            header=0 if has_header else None,
        )
    except Exception as error:
        raise UploadValidationError(f"The file could not be read as a table of numbers: {error}") from error

    frame = frame.dropna(axis=1, how="all")

    if has_header:
        frame.columns = [str(column).strip().lower() for column in frame.columns]
        missing = [column for column in RAW_COLUMNS if column not in frame.columns]
        if missing:
            raise UploadValidationError(f"The file header is missing columns: {', '.join(missing)}.")
        frame = frame[RAW_COLUMNS]
    else:
        if frame.shape[1] != len(RAW_COLUMNS):
            raise UploadValidationError(
                f"Expected {len(RAW_COLUMNS)} columns (unit, cycle, 3 operating settings, 21 sensors) "
                f"but found {frame.shape[1]}."
            )
        frame.columns = RAW_COLUMNS

    frame = frame.apply(pd.to_numeric, errors="coerce")
    if frame.isna().any().any():
        raise UploadValidationError("The file contains missing or non-numeric values.")
    if len(frame) > MAX_ROWS:
        raise UploadValidationError(f"The file has too many rows (maximum {MAX_ROWS}).")
    if ((frame["unit"] % 1) != 0).any() or ((frame["cycle"] % 1) != 0).any():
        raise UploadValidationError("The unit and cycle columns must contain whole numbers.")

    frame["unit"] = frame["unit"].astype(int)
    frame["cycle"] = frame["cycle"].astype(int)
    if frame["unit"].nunique() > MAX_ENGINES:
        raise UploadValidationError(f"The file has too many engines (maximum {MAX_ENGINES}).")
    return frame


def predict_uploaded_test_case(
    service: CmapssService,
    text: str,
    critical_max_cycles: int,
    attention_max_cycles: int,
    file_name: str | None = None,
) -> dict[str, Any]:
    raw = parse_test_case(text)
    ordered = raw.sort_values(["unit", "cycle"]).reset_index(drop=True)

    try:
        config = _preprocessing_config(service)
        features = build_model_features(ordered, service.features, config)
        predictions = predict_rul(service.model, features, service.features, service.prediction_cap)
    except ValueError as error:
        raise UploadValidationError(str(error)) from error

    ordered["predicted_rul_cycles"] = predictions.astype(float)

    engines: list[dict[str, Any]] = []
    for unit, group in ordered.groupby("unit", sort=True):
        latest = group.iloc[-1]
        prediction = float(latest["predicted_rul_cycles"])
        priority = _priority(prediction, critical_max_cycles, attention_max_cycles)
        engines.append(
            {
                "engine_id": f"ENG-{int(unit):03d}",
                "current_cycle": int(latest["cycle"]),
                "cycles_uploaded": int(len(group)),
                "predicted_rul_cycles": prediction,
                "priority": priority,
                "suggested_next_step": _suggested_step(priority),
                "prediction_status": "available",
            }
        )

    engines.sort(key=lambda item: (item["predicted_rul_cycles"], item["engine_id"]))
    distribution = {"critical": 0, "attention": 0, "healthy": 0}
    for engine in engines:
        distribution[engine["priority"]] += 1

    clean_name = re.split(r"[\\/]", file_name or "Uploaded test case")[-1].strip() or "Uploaded test case"
    clean_name = clean_name[:120]
    dataset_id = uuid.uuid4().hex
    response = {
        "status": "available",
        "dataset_id": dataset_id,
        "dataset_name": clean_name,
        "engine_count": len(engines),
        "row_count": int(len(ordered)),
        "critical_max_cycles": critical_max_cycles,
        "attention_max_cycles": attention_max_cycles,
        "distribution": distribution,
        "engines": engines,
        "note": "Prediction only. The last uploaded cycle of each engine is treated as its current cycle. No official RUL labels are used.",
    }
    history = ordered[["unit", "cycle", "predicted_rul_cycles"]].copy()
    service.register_uploaded_dataset(
        dataset_id,
        clean_name,
        ordered[RAW_COLUMNS].copy(),
        history,
        response,
    )
    return response
