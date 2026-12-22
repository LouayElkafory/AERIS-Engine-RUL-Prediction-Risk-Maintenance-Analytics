# AERIS

**Engine RUL Prediction, Risk & Maintenance Analytics**

AERIS is a research web application for estimating turbofan engine remaining useful life (RUL) from sensor histories. It combines an XGBoost regression model with a React dashboard and FastAPI service using NASA C-MAPSS FD001 simulated data.

## Project documents

- [Project proposal](docs/AERIS_Project_Proposal.pdf)
- [Complete project presentation](presentations/AERIS_Project_Presentation.pdf)
- [User guide](docs/user_guide.pdf)
- [Model results audit](docs/model_results_audit.md)

## Application

- **Fleet Overview** lists predicted RUL and configurable planning priorities.
- **Engine Details** shows predictions, sensor history and rule-based planning guidance.
- **Cost Comparison** compares illustrative maintenance policies using user-supplied costs.
- **Model Performance** displays metrics for the labeled evaluation cohort.
- **Your File Analysis** accepts CSV or TXT histories and returns predictions for each engine.

Uploaded datasets are held temporarily in backend memory. Model Performance remains tied to the labeled evaluation cohort.

## Data and model

The [NASA C-MAPSS dataset](https://data.nasa.gov/dataset/cmapss-jet-engine-simulated-data) provides simulated run-to-failure training histories and truncated test histories. FD001 contains 100 training and 100 test engines, with one operating condition and one fault mode.

Training engines were split into 80 training and 20 validation engines. GroupKFold uses engine IDs for five-fold cross-validation. The fitted XGBoost model uses 33 features and clips predictions to 0-125 cycles. Features include cycle, selected sensor readings, rolling means and early-life baseline differences.

The dashboard evaluates one final-cycle prediction for each of 80 labeled test engines. The other 20 test engines are reserved for upload demonstrations.

| Metric | Result |
| --- | ---: |
| MAE | 10.391 cycles |
| RMSE | 14.201 cycles |
| R² | 0.884344 |
| NASA score | 252.465 |

Feature selection was not nested within cross-validation. FD001 results do not establish performance on live fleets. RUL is a point estimate and the planning bands and cost scenarios are illustrative. AERIS does not provide certified maintenance decisions or calibrated failure probabilities.

## Run locally

Requirements are Python 3.12, Node.js and npm. On Windows, from the repository root:

~~~powershell
.\run_project.ps1
~~~

Open the dashboard at http://127.0.0.1:5173 and API documentation at http://127.0.0.1:8000/docs. Use `-Retrain` to run the notebook training workflow.

For manual development, create a Python environment and start the API from the repository root.

~~~powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt -r backend\requirements-dev.txt
.\.venv\Scripts\python.exe backend\scripts\export_runtime_artifacts.py
.\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
~~~

In a second terminal:

~~~powershell
cd frontend
npm ci
npm run dev
~~~

## Upload format

Upload a UTF-8 CSV or TXT file with numeric fields in this order.

~~~text
unit,cycle,op1,op2,op3,s1,s2,...,s21
~~~

The header is optional. Each engine-cycle pair must be unique. Limits are 5 MiB, 60,000 rows and 200 engines. The application provides a downloadable 20-engine sensor-only sample.

## API

All routes use the `/api/v1` prefix. See the interactive API documentation at `/docs` on the running backend.

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/health` | Service readiness |
| GET | `/fleet` | Fleet predictions |
| GET | `/engines/{engine_id}` | Engine history and planning information |
| POST | `/cost-scenarios` | Compare cost scenarios |
| GET | `/model/performance` | Labeled evaluation metrics |
| GET | `/model/performance/export` | Export evaluation rows |
| GET | `/test-cases/sample` | Download sample input |
| POST | `/test-cases/predict` | Predict from an uploaded text body |
| GET | `/test-cases/{dataset_id}` | Restore a recent upload |

## Tests

~~~powershell
.\.venv\Scripts\python.exe -m pytest -q tests\backend\test_api.py
~~~

~~~powershell
cd frontend
npm test
npm run build
~~~

## Repository structure

- [Backend](backend/README.md) contains the API, model artifact and feature pipeline.
- [Frontend](frontend/README.md) contains the dashboard.
- [Notebooks](notebooks/) document preprocessing and model training.
- [Data](data/) contains the FD001 input files and official test labels.
- [Tests](tests/) contain API tests and example inputs.
- [Presentations](presentations/) contain the project presentation.

## Deployment

The repository includes Vercel configuration for the frontend and a Dockerfile for the backend. The deployment configuration points the frontend API proxy to the Railway service. Update the deployment configuration if the service address changes.
