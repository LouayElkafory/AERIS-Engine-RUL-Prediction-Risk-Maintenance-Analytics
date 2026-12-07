from __future__ import annotations

import json
import shutil
from pathlib import Path
import sys

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from backend.app.services.model_service import (
    TEST_CASE_ENGINE_COUNT,
    TEST_CASE_SPLIT_SEED,
    CmapssService,
)


PROCESSED = ROOT / "processed"
SAMPLE_PATH = ROOT / "tests" / "fixtures" / "input_cases" / "uploads" / "fd001_reserved_20_engine_test_case.csv"
SPLIT_PATH = ROOT / "tests" / "fixtures" / "input_cases" / "reserved_engine_split.json"
MODEL_TABLE_PATH = PROCESSED / "FD001_reg31_test_models.csv"
REPORT_PATH = PROCESSED / "FD001_reg31_evaluation_report.md"


def main() -> None:
    service = CmapssService(ROOT)
    service.initialize()
    performance = service.get_performance()
    points = pd.DataFrame(performance["evaluation_points"])
    points["absolute_error_cycles"] = points["residual_cycles"].abs()

    PROCESSED.mkdir(parents=True, exist_ok=True)
    points.to_csv(PROCESSED / "FD001_reg31_test_predictions.csv", index=False, float_format="%.12g")

    actual = points["actual_rul_cycles"].to_numpy(dtype=float)
    predicted = points["predicted_rul_cycles"].to_numpy(dtype=float)
    residual = predicted - actual
    nasa = np.where(residual < 0, np.expm1(-residual / 13), np.expm1(residual / 10))
    summary = pd.DataFrame(
        [
            {
                "range": "All engines",
                "n": len(points),
                "MAE": float(np.abs(residual).mean()),
                "RMSE": float(np.sqrt(np.square(residual).mean())),
                "R2": float(performance["r2"]),
                "NASA_total": float(nasa.sum()),
                "NASA_per_engine": float(nasa.mean()),
                "late": int((residual > 0).sum()),
                "early": int((residual < 0).sum()),
            }
        ]
    )
    summary.to_csv(PROCESSED / "FD001_reg31_test_evaluation.csv", index=False, float_format="%.12g")

    current_row = summary.iloc[0].to_dict()
    current_row["model"] = "XGBoost · current exported artifact"
    write_current_table = True
    if MODEL_TABLE_PATH.is_file():
        try:
            previous_table = pd.read_csv(MODEL_TABLE_PATH)
            if "n" in previous_table.columns and (previous_table["n"] == len(points)).any():
                write_current_table = False
            elif "n" in previous_table.columns and (previous_table["n"] == 100).any():
                previous_models = MODEL_TABLE_PATH.with_name("FD001_reg31_test_models_pre_split_100_engines.csv")
                if not previous_models.exists():
                    shutil.copy2(MODEL_TABLE_PATH, previous_models)
        except Exception:
            write_current_table = True
    if write_current_table:
        pd.DataFrame([current_row]).to_csv(MODEL_TABLE_PATH, index=False, float_format="%.12g")
    previous_report = REPORT_PATH.with_name("FD001_reg31_evaluation_report_pre_split_100_engines.md")
    if REPORT_PATH.is_file() and not previous_report.exists():
        shutil.copy2(REPORT_PATH, previous_report)
    REPORT_PATH.write_text(
        "# FD001 current-artifact evaluation\n\n"
        "Generated from the model artifact currently loaded by `CmapssService`; it replaces any older notebook metric snapshot as the current evaluation summary.\n\n"
        f"- Model version: `{service.model_version}`\n"
        f"- Split: 80 labeled evaluation engines; 20 engines reserved for the upload test case (seed {TEST_CASE_SPLIT_SEED}).\n"
        f"- MAE: {performance['mae_cycles']:.6f} cycles\n"
        f"- RMSE: {performance['rmse_cycles']:.6f} cycles\n"
        f"- R2: {performance['r2']:.6f}\n"
        f"- NASA score: {performance['nasa_score']:.6f}\n\n"
        "Official test RUL labels for the reserved engines are excluded from this evaluation and are not used by upload predictions. Multi-model selection reports from earlier runs are historical; this summary is the current exported artifact's evaluation.\n",
        encoding="utf-8",
    )

    service.test_case_sample.to_csv(SAMPLE_PATH, index=False, float_format="%.8g")
    split = {
        "dataset": "NASA C-MAPSS FD001 official test set",
        "seed": TEST_CASE_SPLIT_SEED,
        "reserved_for_upload_test_case": service.reserved_test_case_units,
        "evaluation_engine_ids": service.test_engines["unit"].astype(int).tolist(),
        "reserved_count": TEST_CASE_ENGINE_COUNT,
        "evaluation_count": len(service.test_engines),
        "note": "The upload sample contains sensor inputs only. Its official RUL labels are excluded from model-performance evaluation.",
    }
    SPLIT_PATH.write_text(json.dumps(split, indent=2) + "\n", encoding="utf-8")
    print(f"Exported consistent 80-engine evaluation metrics to {PROCESSED / 'FD001_reg31_test_evaluation.csv'}")
    print(f"Exported the reserved 20-engine upload file to {SAMPLE_PATH}")


if __name__ == "__main__":
    main()
