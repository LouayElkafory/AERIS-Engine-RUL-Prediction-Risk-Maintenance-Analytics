---
title: RUL Demo
colorFrom: blue
colorTo: indigo
sdk: docker
app_port: 7860
---

# NASA C-MAPSS FD001 RUL Demo

This project predicts Remaining Useful Life (RUL), measured in operating cycles, for the NASA C-MAPSS FD001 turbofan-engine dataset. It includes the Phase 2 preprocessing notebook and a presentation-ready XGBoost baseline notebook.

## Run locally

Requirements: Windows, Python 3.12, PowerShell, and an internet connection on the first run. `requirements.txt` contains the smaller API runtime dependencies; the project runner also installs notebook packages from `requirements-notebooks.txt`.

From this folder, run:

```powershell
.\run_project.ps1
```

The script creates a local `.venv`, installs packages from `requirements.txt`, downloads the NASA data on the first run, executes the preprocessing notebook, then runs the presentation notebook. Executed notebook copies and generated files are written to `executed/` and `processed/`.

## Notebooks

- `CMAPSS_FD001_02_Preprocessing_Features_CLEANED.ipynb` builds the Phase 2 scaling and causal features.
- `CMAPSS_FD001_03_1_RUL_Regression_PRESENTATION.ipynb` trains and evaluates the selected 33-feature XGBoost baseline.
- `CMAPSS_FD001_03_1_RUL_Regression_CLEANED.ipynb` retains the original model-selection analysis for reference.

The baseline uses a 125-cycle training-target cap, clips predictions to 0–125 cycles, and uses a saved engine-level train/validation split with five-fold GroupKFold validation. The official test labels are loaded only for final evaluation.

Raw data, the virtual environment, generated preprocessing files, and executed copies are excluded from Git. They are recreated by the run script.

## Local dashboard and API

Run the notebook workflow to create processed outputs and export the trained model artifact. Then install API dependencies and start the model-backed service from this folder:

```powershell
& .\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
& .\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

The notebook saves the fitted pipeline and preprocessing metadata under `backend/artifacts/`; the API loads that artifact once at startup and does not train on a prediction request. Then, in another terminal, run the UI:

```powershell
cd frontend
Copy-Item .env.example .env.local
npm install
npm run dev
```

The frontend API base is configurable with `VITE_API_BASE_URL` in `frontend/.env.local`. The default is `http://localhost:8000/api/v1`. More API details and data-boundary notes are in [backend/README.md](backend/README.md).


For [Arabic viva notes and the evidence behind the main choices](NOTEBOOK_DECISION_LOG_AR.md), see the decision log.
