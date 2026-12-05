# Aeris Dashboard Frontend

React + TypeScript dashboard for the NASA C-MAPSS FD001 RUL project.

## Run locally

- Run npm install.
- Copy .env.example to .env.local.
- Run npm run dev.

Set VITE_API_BASE_URL in .env.local to the FastAPI base URL, including /api/v1. The local FastAPI service is in `../backend/`; start it from the repository root as described in `../backend/README.md`. It loads the trained artifact exported by the notebook. If the API is stopped, the model artifact is missing, or raw test data is missing, the UI shows a clear pending/error state and does not substitute demo predictions.

## Build

- Run npm run build.
- Run npm run preview.

The frontend contains Fleet Overview, Engine Details, Maintenance Cost Comparison, and Model Performance routes. Fleet predictions, engine sensor histories, model metrics, and evaluation charts come from the API. Cost inputs are validated and submitted to the API; returned event counts are deterministic scenario assumptions, not failure probabilities or operational savings.
