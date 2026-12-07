---
title: RUL Demo
colorFrom: blue
colorTo: indigo
sdk: docker
app_port: 7860
---

# NASA C-MAPSS FD001 RUL Demo

Aeris predicts Remaining Useful Life (RUL), in operating cycles, for NASA C-MAPSS FD001 turbofan-engine sensor readings. The API uses a saved XGBoost model artifact and a shared causal feature pipeline; it does not train during a prediction request.

## Run locally

Requirements: Windows, PowerShell, Python 3.12, and Node.js. From this folder run:

```powershell
.\run_project.ps1
```

The script prepares the Python environment, regenerates evaluation outputs and the reserved upload sample from the current model artifact, builds the frontend, and starts the API and dashboard. Open `http://127.0.0.1:5173`. Use `-RestartServices` to restart the Aeris processes already bound to ports 8000 and 5173.

To retrain the model using the preprocessing metadata saved with the current artifact:

```powershell
.\run_project.ps1 -Retrain
```

Notebook dependencies are pinned in `requirements-notebooks.txt`; runtime API dependencies are pinned in `backend/requirements.txt`. The presentation source notebook is under `notebooks/`; the separate cleaned Phase 2 notebook is retained as feature-selection research because its current output schema differs from the saved model contract. Executed copies and evaluation files are generated under `executed/` and `processed/`.

## Test and evaluation split

The official FD001 test input has 100 engines. A reproducible random split with seed 42 reserves 20 engines for upload-flow testing: `8, 9, 13, 18, 37, 46, 48, 50, 55, 62, 64, 69, 72, 74, 76, 84, 85, 87, 90, 95`. The other 80 engines form the default Fleet and labeled Model Performance cohort. The 20-engine file contains sensor inputs only and is available from **Your File Analysis → Download reserved 20-engine test case**.

After an upload, its predictions become the active dataset for Fleet Overview, Engine Details, and Cost Comparison. The active upload lasts in the API process memory (up to 10 recent uploads) and is remembered in the current browser tab. Clearing it returns those pages to the default 80-engine cohort. Model Performance remains on the labeled 80-engine evaluation cohort because arbitrary uploads do not include true RUL labels.

The runner exports `processed/FD001_reg31_test_evaluation.csv` and per-engine predictions from the current artifact every time it starts. This keeps saved metrics and the API in sync and avoids relying on stale notebook output.

## API and checks

The API listens at `http://127.0.0.1:8000`; interactive docs are at `/docs`. Upload limits and example invalid files are documented in [the test fixture guide](tests/fixtures/input_cases/README.md).

## Deploy the frontend and API separately

The repository is configured for Vercel (frontend) and Render (FastAPI backend):

1. Connect this repository's `main` branch to Vercel. Keep the project root at the repository root; `vercel.json` installs and builds `frontend/`, publishes `frontend/dist/`, proxies `/api/v1/*` to Render, and sends frontend routes to the SPA entry point.
2. Create a Render Blueprint from this repository using `render.yaml`. It installs `backend/requirements.txt`, starts `backend.app.main:app` on Render's `$PORT`, pins Python 3.12.11, and checks `/api/v1/health`.
3. Keep the Render service name `aeris-fd001-rul-api`, which matches the API proxy destination in `vercel.json`. If Render assigns a different hostname, update that destination to the service's `onrender.com` URL before deploying Vercel.
4. After both first deploys succeed, verify the Vercel site and its `/api/v1/health` route. Later pushes to `main` trigger deployments for both connected services.

The Render Blueprint uses its free plan, which can sleep while idle and take longer to answer the first request after inactivity. Uploaded datasets are held in backend process memory, so they expire after a service restart or redeploy.

```powershell
.\.venv\Scripts\python.exe -m pytest -q tests\backend\test_api.py
cd frontend
npm test
npm run build
```

For model and data boundaries, see [backend/README.md](backend/README.md) and [the model-results audit](docs/model_results_audit.md).
