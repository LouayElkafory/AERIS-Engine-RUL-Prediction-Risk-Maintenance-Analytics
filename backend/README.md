# Local FD001 API

FastAPI serves the fitted XGBoost artifact exported by the presentation notebook. It uses `backend/app/ml/pipeline.py` for the shared causal feature builder and does not train during prediction requests.

## Start

From the repository root, `run_project.ps1` prepares dependencies, regenerates evaluation exports, builds the UI, and starts the dashboard and API. For an intentional retrain, run `run_project.ps1 -Retrain`.

The API listens on `http://127.0.0.1:8000`. Check `/api/v1/health` or `/docs`. Backend root, model path, and CORS origins can be set with `CMAPSS_PROJECT_ROOT`, `CMAPSS_MODEL_PATH`, and `CMAPSS_CORS_ORIGINS`.

## Dataset separation

The official FD001 test inputs contain 100 engines. With seed 42, 20 engine IDs are reserved for the upload test sample and excluded from the default Fleet, cost, and labeled model-evaluation cohort. The remaining 80 engines form the default cohort. The reserved sample engine IDs and split are in `tests/fixtures/input_cases/reserved_engine_split.json`.

Uploaded datasets are held in API process memory, with up to 10 recent uploads cached. The returned `dataset_id` selects the same uploaded predictions for Fleet, Engine Details, and Cost Comparison. An API restart expires these IDs. Uploaded sensor files do not include official RUL labels; evaluation mode returns no label for them, and the Model Performance endpoint remains on the independent labeled 80-engine cohort.

## Endpoints

- `GET /api/v1/health`
- `GET /api/v1/fleet?dataset_id=...` — omit the ID to use the default 80-engine cohort.
- `GET /api/v1/engines/{engine_id}?dataset_id=...`
- `POST /api/v1/cost-scenarios?dataset_id=...`
- `GET /api/v1/model/performance` and `/api/v1/model/performance/export` — always the labeled 80-engine cohort.
- `GET /api/v1/test-cases/sample` — download the reserved 20-engine inputs without labels.
- `POST /api/v1/test-cases/predict` — predict from a raw UTF-8 CSV/TXT body; response includes `dataset_id`.
- `GET /api/v1/test-cases/{dataset_id}` — restore an active upload after a page refresh.

Upload rows use `unit`, `cycle`, `op1`, `op2`, `op3`, and `s1` through `s21`. The header is optional. The API enforces UTF-8, 5 MiB, 60,000 rows, 200 engines, numeric cells, whole-number engine/cycle IDs, unique unit-cycle pairs, and the trained feature contract.

## Reproducible model workflow

1. Install the pinned notebook packages from `requirements-notebooks.txt`.
2. `run_project.ps1 -Retrain` rebuilds training/validation feature snapshots from the preprocessing metadata embedded in the current artifact, then executes the presentation model notebook. This preserves the feature contract; the separate cleaned Phase 2 research notebook currently produces a different feature selection and is not part of the API training path.
3. `backend/scripts/export_runtime_artifacts.py` regenerates the selected-artifact evaluation CSV, per-engine predictions, split manifest, and upload-sample file. The API and saved metrics then use the same model artifact and 80-engine split.
4. Restart the API to load a newly exported artifact.

Run backend checks from the repository root with `.venv\Scripts\python.exe -m pytest -q tests\backend\test_api.py`.
