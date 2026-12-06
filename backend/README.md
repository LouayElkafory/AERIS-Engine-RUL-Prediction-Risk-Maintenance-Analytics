# Local FD001 API

The API loads the fitted model artifact exported by the RUL presentation notebook. It does not execute the notebook or train a model while serving predictions. The artifact includes the fitted model (including its `StandardScaler`), selected feature order, Phase 2 sensor scaling metadata, baseline cycles, cap, and model version. The notebook and API both call the shared causal feature builder in `backend/app/ml/pipeline.py`, so inference features have one source. No official test RUL labels are used as planning inputs.

## Prerequisites and run

Run `run_project.ps1` from the repository root to install notebook dependencies, create processed files, train the selected model, and export the artifact. Then install API dependencies and launch the service from the root:

```powershell
& .\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
& .\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

The API loads the already trained artifact once at startup. Check `http://127.0.0.1:8000/api/v1/health` and the interactive schema at `http://127.0.0.1:8000/docs`.

In another terminal, start the dashboard from `frontend/`:

```powershell
Copy-Item .env.example .env.local
npm install
npm run dev
```

`VITE_API_BASE_URL` in `frontend/.env.local` controls the API base URL and defaults to `http://localhost:8000/api/v1`. Backend project root, model artifact path, and allowed dev origins can be configured with `CMAPSS_PROJECT_ROOT`, `CMAPSS_MODEL_PATH`, and `CMAPSS_CORS_ORIGINS`.

## Endpoints

- `GET /api/v1/health`
- `GET /api/v1/fleet`
- `GET /api/v1/engines/{engine_id}?mode=planning|evaluation`
- `POST /api/v1/cost-scenarios`
- `GET /api/v1/model/performance`
- `GET /api/v1/model/performance/export`

Evaluation labels are returned only for explicit `mode=evaluation` or evaluation endpoints. Scenario event counts use the real model outputs with the submitted assumptions; they are hypothetical deterministic heuristics for a 100-engine benchmark cohort, not operational estimates or failure probabilities. SHAP explanations remain unavailable.

## Retraining and replacing the model

1. Update the training/model choices in `CMAPSS_FD001_03_1_RUL_Regression_PRESENTATION.ipynb` while keeping the output RUL in cycles and the artifact's feature/preprocessing metadata complete.
2. Run `run_project.ps1` from the repository root to regenerate preprocessing outputs, train the model with the notebook's engine-grouped CV, and export the fitted artifact to `backend/artifacts/FD001_reg31_xgb.joblib`. If preprocessing is unchanged, executing the presentation notebook alone also refreshes the artifact.
3. Restart the API. It loads the new artifact once at startup; the frontend can keep using the same response contract and does not need a rebuild. To load a different artifact file, set `CMAPSS_MODEL_PATH` before starting Uvicorn.

Tests use the real exported artifact and FD001 files. Run the notebook workflow first, then run `.venv\Scripts\python.exe -m pytest -q tests\backend\test_api.py` from the repository root.
