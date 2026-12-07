# Model results and data split

**Updated:** 7 December 2026 · **Source of truth:** the exported model artifact, the API's `/api/v1/model/performance`, and `backend/scripts/export_runtime_artifacts.py`.

## Current evaluation

The official FD001 test inputs contain 100 engines. A reproducible random selection with seed 42 reserves 20 IDs for upload-flow testing; the remaining 80 labeled engines form the dashboard's default fleet and model-evaluation cohort. The reserved IDs are listed in `tests/fixtures/input_cases/reserved_engine_split.json`.

| Cohort | Engines | MAE (cycles) | RMSE (cycles) | R² | NASA score |
|---|---:|---:|---:|---:|---:|
| Current exported XGBoost artifact · labeled evaluation cohort | 80 | 10.390980 | 14.201483 | 0.884344 | 252.464724 |

These numbers were recalculated from the currently exported model artifact and the 80-engine split. The API and the generated `processed/FD001_reg31_test_evaluation.csv` use the same predictions and labels. `run_project.ps1` refreshes these files whenever the app starts. `run_project.ps1 -Retrain` retrains the selected XGBoost model using the feature metadata embedded in the current artifact.

The earlier report described a different 100-engine evaluation and its metrics are not comparable to this split. The exporter preserves it as `processed/FD001_reg31_evaluation_report_pre_split_100_engines.md` when refreshing the current report.

## Data flow

- The model is a fitted XGBoost RUL regressor with 33 ordered features, exported preprocessing metadata, and predictions clipped to 0–125 cycles.
- Fleet, Engine Details, and Cost Comparison use 80 engines by default. Uploading a file creates a temporary `dataset_id`; those pages use its predictions until the user clears the active upload.
- The upload sample uses the reserved 20 engine IDs and contains sensor readings only. No official labels for those engines are included in the sample, returned by upload endpoints, or used by cost planning.
- Model Performance remains on the labeled 80-engine cohort. An arbitrary upload has no actual RUL column, so the app cannot honestly calculate its MAE, RMSE, R², or NASA score.
- Upload datasets are held in API memory (up to 10 recent uploads); restarting the API expires them.

## Research limits

FD001 is simulated data with one operating condition and one fault mode. The model predicts point RUL, not failure probability, and has no calibrated intervals or validated maintenance safety threshold. The cost page shows scenario assumptions, not realized operational savings. Results are for research and planning only, not certified maintenance decisions.
