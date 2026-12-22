# AERIS

### Engine RUL Prediction, Risk & Maintenance Analytics

AERIS turns turbofan sensor histories into **remaining useful life (RUL) predictions**, fleet risk priorities, and maintenance cost scenarios. It is an interactive research and demonstration application built around NASA's C-MAPSS FD001 benchmark.

> **Research prototype:** AERIS is for exploration and planning demonstrations. It does not calculate calibrated failure probabilities, provide certified maintenance instructions, or replace engineering judgment.

[Open the live dashboard](https://aeris-engine-rul-prediction-risk-ma.vercel.app/)

**Quick navigation** · [Pipeline](#project-pipeline) · [Application tour](#application-tour) · [Model results](#current-evaluation-results) · [Run locally](#run-locally) · [API](#api-reference)

## Project documents

| Document | Link |
| --- | --- |
| Project proposal | [PDF](docs/AERIS_Project_Proposal.pdf) |
| Complete project presentation | [PDF](presentations/AERIS_Project_Presentation.pdf) |
| Application user guide | [PDF](docs/user_guide.pdf) |
| Model results audit | [Markdown](docs/model_results_audit.md) |

## At a glance

- Predicts RUL in operating cycles from per-engine sensor histories using a saved XGBoost regression model.
- Summarizes a fleet with configurable critical, attention, and healthy planning groups.
- Accepts a CSV or TXT sensor-history upload and carries its predictions through Fleet Overview, Engine Details, and Cost Comparison.
- Shows cycle-by-cycle prediction history and selected sensor trends for each engine.
- Compares illustrative run-to-failure, fixed-schedule, and model-driven cost scenarios from user-provided assumptions.
- Keeps labeled model evaluation separate from arbitrary uploads that have no known RUL labels.

## Application tour

| Page | Purpose |
| --- | --- |
| **Fleet Overview** | Search, sort, filter, and review engine RUL predictions and planning priorities. |
| **Engine Details** | Inspect an engine's current estimate, historical predictions, retained sensor trends, and rule-based planning guidance. |
| **Cost Comparison** | Compare three assumption-based cost policies for the active dataset. |
| **Model Performance** | Review evaluation metrics, residual distribution, and errors by RUL range for the labeled 80-engine cohort. |
| **Your File Analysis** | Upload a sensor file, view its predictions, and download the reserved 20-engine test example. |

### How uploaded data flows through the app

After an upload, the API returns a `dataset_id`. The frontend keeps the active ID for the current browser tab and sends it with Fleet, Engine Details, and Cost Comparison requests. Clearing the active dataset returns those pages to the default cohort. A page refresh can restore an upload while the backend process still holds it in memory.

Model Performance stays on a separate labeled cohort. An uploaded sensor file does not contain verified future RUL labels, so its predictions cannot be scored as actual model performance.

```mermaid
flowchart LR
    U[Sensor CSV or TXT] --> V[Validate schema and limits]
    V --> F[Shared causal feature pipeline]
    F --> M[Saved XGBoost model]
    M --> D[Predictions and dataset ID]
    D --> O[Fleet Overview]
    D --> E[Engine Details]
    D --> C[Cost Comparison]
    L[Default 80-engine test cohort] --> M
    L --> T[Official RUL labels]
    M --> P[Model Performance for labeled cohort]
    T --> P
```

---

## Project pipeline

The training workflow prepares engine histories and selects a regression model. The application loads the saved model for predictions.

```mermaid
flowchart LR
    A[NASA C-MAPSS FD001] --> B[Engine-level split]
    B --> C[Sensor selection and scaling]
    C --> D[Causal features and RUL targets]
    D --> E[GroupKFold model comparison]
    E --> F[Saved XGBoost model and metadata]
    F --> G[FastAPI prediction service]
    G --> H[React dashboard]
```

## Data and model

### NASA C-MAPSS FD001

The application uses the FD001 turbofan-engine subset. It represents one simulated operating condition and one fault mode; it is a benchmark dataset, not live aircraft telemetry.

Each sensor-history row contains 26 numeric fields:

| Fields | Meaning |
| --- | --- |
| `unit` | Engine identifier |
| `cycle` | Operating cycle for that engine |
| `op1`–`op3` | Operating settings |
| `s1`–`s21` | Sensor readings |

Training RUL targets are derived from the remaining cycles to simulated failure and capped at 125 cycles. The official test sensor file contains histories; `RUL_FD001.txt` supplies one final RUL label for each test engine for evaluation.

### Prediction pipeline

The API loads the fitted model artifact at startup and does not train during a prediction request. For each engine history, it:

1. Validates the input and orders observations by engine and cycle.
2. Applies saved sensor-scaling values from the model artifact.
3. Builds 33 ordered features: cycle, selected raw sensor values, rolling means, and differences from an early-life baseline.
4. Runs the saved XGBoost regressor and clips the estimate to **0–125 cycles**.
5. Treats the latest uploaded cycle as the engine's current cycle and returns its RUL prediction.

The rolling and baseline features use observations from the same engine at the current or earlier cycles. Feature names, ordering, and preprocessing settings are stored with the model so inference follows the same contract as training.

| Artifact detail | Current value |
| --- | --- |
| Estimator | XGBoost `XGBRegressor` |
| Model version | `fd001-dab21a47ac41` |
| Selected features | 33: cycle + 12 raw readings + 10 rolling means + 10 baseline deltas |
| RUL target cap | 125 cycles |
| Main parameters | 300 estimators, learning rate 0.05, max depth 4, row and column subsampling 0.8 |

### Evaluation split

The official FD001 test input contains 100 engines. A reproducible random split with seed 42 reserves 20 engines for upload-flow testing; the remaining 80 engines form the default Fleet and labeled Model Performance cohort.

Reserved upload sample IDs:

`8, 9, 13, 18, 37, 46, 48, 50, 55, 62, 64, 69, 72, 74, 76, 84, 85, 87, 90, 95`

The reserved sample contains sensor inputs only. Its official RUL labels are excluded from upload predictions and from the reported evaluation metrics.

### Current evaluation results

The current saved artifact is evaluated on **80 held-out labeled engines**, using one prediction at the final test cycle of each engine:

| Metric | Result | Interpretation |
| --- | ---: | --- |
| MAE | 10.391 cycles | Mean absolute error in cycles |
| RMSE | 14.201 cycles | Penalizes larger errors more heavily |
| R² | 0.884 | Fit statistic; it is not an accuracy percentage |
| NASA score | 252.465 | Lower is better; late estimates receive a steeper penalty |

These values are regenerated from the current model artifact and split. Older notebook reports may describe a different model version or evaluation cohort. See [`docs/model_results_audit.md`](docs/model_results_audit.md) for the current audit details.

---

## Upload format and limits

Upload a UTF-8 `.csv` or `.txt` sensor-history file with these fields:

```text
unit,cycle,op1,op2,op3,s1,s2,...,s21
```

- The header is optional. If present, required column names are matched case-insensitively; additional columns are ignored.
- Commas, semicolons, spaces, and tabs can separate values.
- Required cells must be present and numeric. `unit` and `cycle` must be whole numbers, and every engine-cycle pair must be unique.
- Maximum file size: **5 MiB**. Maximum data rows: **60,000**. Maximum engines per file: **200**.
- Full or partial histories are accepted. A prediction is returned per engine using its latest uploaded cycle.
- RUL labels are not required and must not be included as input features.

Download the reproducible 20-engine example from **Your File Analysis → Download reserved 20-engine test case**. Other valid and invalid boundary samples are in [`tests/fixtures/input_cases/`](tests/fixtures/input_cases/).

---

## Run locally

### Requirements

- Windows and PowerShell for the convenience script
- Python 3.12
- Node.js and npm

From the repository root, run:

```powershell
.\run_project.ps1
```

The script installs backend and test dependencies, exports evaluation and sample artifacts from the current model, builds the frontend, starts the API and dashboard, and checks that both respond. Open:

- Dashboard: <http://127.0.0.1:5173>
- API health: <http://127.0.0.1:8000/api/v1/health>
- Interactive API docs: <http://127.0.0.1:8000/docs>

Restart existing AERIS processes already bound to ports 8000 and 5173:

```powershell
.\run_project.ps1 -RestartServices
```

To execute the model retraining notebook workflow before startup:

```powershell
.\run_project.ps1 -Retrain
```

Notebook packages are pinned in `requirements-notebooks.txt`. Executed notebooks and generated exports go under `executed/` and `processed/`; these reproducible outputs are ignored by Git.

### Manual development

Backend, from the repository root:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt -r backend\requirements-dev.txt
.\.venv\Scripts\python.exe backend\scripts\export_runtime_artifacts.py
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

Frontend, in another terminal:

```powershell
cd frontend
npm ci
npm run dev -- --host 127.0.0.1
```

The API uses the model artifact in `backend/artifacts/` plus `data/test_FD001.txt` and `data/RUL_FD001.txt`. Generated `processed/` files are not required to start the API.

---

## API reference

All routes are prefixed with `/api/v1`. The upload endpoint accepts the raw text file body rather than a multipart form.

| Method and path | Purpose |
| --- | --- |
| `GET /api/v1/health` | Readiness, model/version, cohort sizes, reserved sample IDs, and feature count. |
| `GET /api/v1/fleet` | Paginated predictions with filters, sorting, thresholds, and optional `dataset_id`. |
| `GET /api/v1/engines/{engine_id}` | Current prediction, prediction/sensor history, and planning guidance; accepts `dataset_id` and `mode`. |
| `POST /api/v1/cost-scenarios` | Compare cost policies for the default cohort or selected uploaded dataset. |
| `GET /api/v1/model/performance` | Metrics and residuals for the labeled 80-engine cohort. |
| `GET /api/v1/model/performance/export` | Download per-engine evaluation rows as CSV. |
| `GET /api/v1/test-cases/sample` | Download the reserved sensor-only 20-engine input file. |
| `POST /api/v1/test-cases/predict` | Validate and predict a CSV/TXT body; returns a `dataset_id`. |
| `GET /api/v1/test-cases/{dataset_id}` | Restore a recent upload after a page refresh. |

### Upload example

From PowerShell at the repository root:

```powershell
curl.exe -X POST "http://127.0.0.1:8000/api/v1/test-cases/predict" `
  -H "Content-Type: text/plain" `
  -H "X-Upload-Filename: engines.csv" `
  --data-binary "@tests/fixtures/input_cases/uploads/valid_fd001_header.csv"
```

The result contains per-engine latest-cycle predictions and a `dataset_id`. Pass this ID as a query parameter to `/api/v1/fleet`, `/api/v1/engines/{engine_id}`, or `/api/v1/cost-scenarios` to keep those screens on the same uploaded data.

### Cost request example

```json
{
  "attention_threshold_cycles": 30,
  "scenario_horizon_cycles": 60,
  "preventive_cost_usd": 1200,
  "failure_cost_usd": 12000,
  "fixed_interval_cycles": 50
}
```

The request requires exactly these fields. Bounds are: attention threshold 1–125 cycles, scenario horizon 1–10,000 cycles, finite preventive/failure costs from $0 to $1,000,000,000, and fixed service interval 1–100,000 cycles.

### Cost scenario assumptions

The calculator applies the submitted costs, horizon, threshold, and interval to the current RUL predictions. It estimates three simplified policies:

1. **Run-to-Failure:** count engines whose predicted RUL is within the scenario horizon.
2. **Fixed Schedule:** count cycle-interval services in the horizon and assumed failures predicted before the next scheduled service.
3. **Model-Driven Policy:** count one preventive review per engine when predicted RUL reaches the attention band within the horizon.

It does not simulate post-maintenance health, component changes, repeated future failures, uncertainty, or real-world failure probabilities. Any displayed savings are scenario arithmetic, not measured or validated operational savings.

### Errors and upload lifetime

- Invalid format, values, planning bounds, or row/engine limits return HTTP `422`.
- Files larger than 5 MiB return HTTP `413`.
- Unknown or expired upload IDs return HTTP `404`.
- The API holds up to 10 recent uploads in process memory. Restarting or redeploying the backend clears them.
- Local CORS origins can be configured with the comma-separated `CMAPSS_CORS_ORIGINS` environment variable. The Vercel deployment proxies requests through the frontend origin.

---

## Tests and verification

Run backend API tests from the repository root:

```powershell
.\.venv\Scripts\python.exe -m pytest -q tests\backend\test_api.py
```

Run frontend client tests and the production build:

```powershell
cd frontend
npm ci
npm test
npm run build
```

`npm test` runs the Vitest suite. Upload-format and cost-scenario boundaries, expected status codes, and sample payloads are documented in [`tests/fixtures/input_cases/README.md`](tests/fixtures/input_cases/README.md).

---

## Deployment

The current deployment uses **Vercel for the frontend** and **Railway for the backend**.

### Frontend on Vercel

The repository supports either a Vercel project root at the repository root or at `frontend/`:

- Root-level [`vercel.json`](vercel.json) builds `frontend/` from the repository root.
- [`frontend/vercel.json`](frontend/vercel.json) uses `npm ci`, builds in that directory, and publishes `dist/` if the Vercel Root Directory is set to `frontend`.
- Both configurations rewrite `/api/v1/*` to the Railway API and send other paths to the SPA entry point for direct links and page refreshes.

The current Railway API rewrite target is:

`https://aeris-engine-rul-prediction-risk-maintenance-ana-production.up.railway.app/api/v1/*`

If the Railway public domain changes, update the destination in both Vercel configuration files.

### Backend on Railway

Railway builds the root [`Dockerfile`](Dockerfile). Its first stage installs frontend packages and builds the SPA; the runtime stage installs `backend/requirements.txt` and includes the model artifact, required FD001 input files, and built frontend assets. It does not copy generated `processed/` output.

The container binds FastAPI to `0.0.0.0` and Railway's injected `PORT`. The health endpoint is `/api/v1/health`; a ready service reports `"status": "ready"`. The current Railway domain is `aeris-engine-rul-prediction-risk-maintenance-ana-production.up.railway.app`.

After connecting both services to the repository's `main` branch, commits can trigger new deployments on each platform. Verify the Railway health endpoint first, then verify the Vercel site's `/api/v1/health` route through the proxy.

### Run the Docker image locally

From the repository root, with Docker installed:

```powershell
docker build -t aeris .
docker run --rm -p 7860:7860 aeris
```

Then visit <http://127.0.0.1:7860>. To use a custom container port, pass a `PORT` environment variable and publish that same port.

---

## Repository map

- `backend/app/main.py` — FastAPI routes, startup, health checks, and the optional static frontend mount.
- `backend/app/ml/pipeline.py` — Model artifact loading and the shared causal feature builder.
- `backend/app/services/model_service.py` — FD001 initialization, fleet and engine responses, labeled evaluation, and cost scenarios.
- `backend/app/services/upload_service.py` — Upload parsing, validation, feature generation, and prediction.
- `backend/app/schemas.py` — API request and response contracts.
- `backend/artifacts/` — Saved XGBoost model and preprocessing metadata.
- `backend/scripts/` — Runtime evaluation exporter and notebook execution helper.
- `data/` — FD001 training/test sensors and official test RUL labels.
- `frontend/src/api/` — Typed API client.
- `frontend/src/pages/` — Fleet, engine, cost, performance, and upload views.
- `frontend/src/state/` — Active uploaded-dataset context for the current browser tab.
- `notebooks/` — Clean source notebooks for feature research and the model workflow.
- `tests/backend/` — Backend API tests.
- `tests/fixtures/` — Upload and cost-scenario examples and boundary cases.
- `presentations/` — Complete project presentation PDF.
- `processed/` and `executed/` — Generated evaluation exports and executed notebooks; both are Git-ignored.

---

## Limitations

- FD001 is simulated benchmark data with one operating condition and one fault mode; these results do not establish performance on other subsets or live fleets.
- RUL is a point estimate capped at 125 cycles. No calibrated uncertainty intervals or failure probabilities are available.
- Critical and attention bands are configurable planning thresholds, not validated safety limits.
- Cost comparisons are assumption-based and are not verified savings or maintenance recommendations.
- Feature selection was not nested inside cross-validation, so cross-validation scores may be optimistic.

## References

- NASA C-MAPSS dataset: <https://data.nasa.gov/dataset/cmapss-jet-engine-simulated-data>
- Model-results audit: [`docs/model_results_audit.md`](docs/model_results_audit.md)
- Backend design and data boundaries: [`backend/README.md`](backend/README.md)
- Upload and scenario fixtures: [`tests/fixtures/input_cases/README.md`](tests/fixtures/input_cases/README.md)
