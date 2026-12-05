# Aeris Dashboard — Local Architecture Plan

**Status:** React frontend and local FastAPI integration implemented; no commit or push has been made.

## Design reviewed

The supplied [UI export](design/UI.png) shows four desktop routes with a shared dark-green sidebar, top bar, pale workspace, cards, charts, tables, and explicit provenance/status labels (`Model Output`, `Planning Rule`, `Evaluation-Only`, `Scenario Assumption`, `Unavailable / Pending`). The sidebar can collapse. No mobile or tablet frames are included, so the narrow-screen behavior below is a proposal rather than a Figma-confirmed layout.

| Page | Main content and interactions | Backend contract |
|---|---|---|
| Fleet Overview | Fleet counts; critical/attention thresholds; apply planning rule; RUL distribution; searchable, sortable, paginated engine register; open engine details. Sample bands are critical ≤15 cycles and attention ≤30 cycles. | `GET /api/v1/fleet?critical_max_cycles=15&attention_max_cycles=30&search=&priority=&page=1&page_size=6&sort=predicted_rul_asc` returns summary, distribution, and engine rows. |
| Engine Details & RUL Analysis | Select an engine; planning/evaluation mode; RUL, cycle, priority; RUL history and sensor trends; maintenance guidance; explanation panel; back-to-fleet and cost-comparison navigation. | `GET /api/v1/engines/{engine_id}?mode=planning` returns prediction and sensor data. Evaluation mode may additionally return official RUL, only for evaluation. |
| Maintenance Cost Comparison | Editable RUL threshold, scenario horizon, preventive/failure costs, fixed interval; apply scenario; compare run-to-failure, fixed schedule, and model-driven policy; total/breakdown view. | `POST /api/v1/cost-scenarios` takes the scenario assumptions and engine predictions; returns intervention/failure counts and cost breakdown by strategy. |
| Model Performance & Data Context | MAE/RMSE/R²/NASA score; actual-versus-predicted and residual plots; error by RUL range; limitations; export metrics. | `GET /api/v1/model/performance` returns evaluation aggregates and per-engine evaluation rows; `GET /api/v1/model/performance/export` downloads the evaluation CSV. |

Shared service endpoint: `GET /api/v1/health` reports API and model-artifact readiness.

## Repository integration

The project remains a Python/Jupyter workflow. The React frontend is in `frontend/`; the FastAPI service is in `backend/app/`. Training remains in the presentation notebook. It now calls the shared feature/model pipeline in `backend/app/ml/pipeline.py` and exports the fitted model to an ignored local artifact. The API loads that model once at startup; it never trains or executes a notebook during inference.

The exported artifact includes the fitted `StandardScaler` + XGBoost pipeline, selected feature order, preprocessing sensor scaling/baseline metadata, target cap, and model version. The API uses the same causal feature builder as the notebook to predict all observed cycles for the 100 official FD001 test engines. Current endpoint metrics match the selected saved evaluation row: MAE **10.516**, RMSE **14.586**, R² **0.8768**, NASA total **337.581**.

The model predicts numeric RUL cycles clipped to 0–125; it does not produce calibrated failure probabilities, survival probabilities, confidence intervals, or SHAP explanations. Keep those design sections explicitly `Unavailable / Pending`. Official test labels are kept out of planning responses and are used only by explicit evaluation endpoints/mode. Cost outputs are deterministic hypothetical calculations from model outputs and user-entered assumptions, not operational savings.

The official test target is present in `processed/FD001_reg31_test.csv`. Planning responses must never expose it. Only the evaluation route/mode should reveal actual RUL. Likewise, cost figures are scenario assumptions, not NASA operational costs; retain the design’s assumption labels and document the scenario formula.

## Recommended stack and code layout

Use **React + TypeScript + Vite** for the dashboard, React Router for the four routes, and Recharts for the distribution, RUL-history, sensor, cost, and evaluation charts. Use project-local CSS variables/CSS modules for the Figma palette and spacing. Use **FastAPI + Pydantic** for a Python API that can reuse the model and preprocessing code. Do not make the browser execute or import a notebook.

```text
frontend/
  src/
    App.tsx               # page routes and lazy loading
    components/           # shared shell, cards, tables, badges, states
    pages/                # fleet, engine, costs, model performance
    api/                  # typed API client
    types/                # request/response models
backend/
  app/
    main.py               # FastAPI routes and CORS
    schemas.py            # Pydantic request/response contracts
    ml/
      pipeline.py         # shared feature engineering, model creation, artifact I/O
    services/
      model_service.py    # artifact loading, predictions, evaluation
    artifacts/            # generated local model artifact (ignored by Git)
```

Keep the current notebooks and `processed/` workflow at the repository root. The notebook exports the fitted artifact after training. After retraining, restart the API so it loads the new artifact; the frontend API contract stays stable and requires no rebuild.

## Core response shapes

- **Engine row:** `engine_id` (for example `ENG-001`), `current_cycle`, `predicted_rul_cycles`, `priority` (`critical|attention|healthy|unavailable`), `suggested_next_step`, `prediction_status`.
- **Fleet summary:** `total_engines`, `predictions_available`, counts by priority, configured cycle thresholds, and the current page of engine rows.
- **Engine detail:** the engine row plus `sensor_history[]`, `prediction_history[]` when computed, and `actual_rul_cycles` only in evaluation mode. Unsupported model explanations/probabilities remain `null` with an availability reason.
- **Cost request:** `attention_threshold_cycles`, `scenario_horizon_cycles`, `preventive_cost_usd`, `failure_cost_usd`, `fixed_interval_cycles`. Return strategy totals, preventive interventions, assumed failures, and component costs with a `scenario_assumption` provenance tag.
- **Performance:** `split`, `engine_count`, metric values, cap, per-engine evaluation points, RUL-range aggregates, and provenance. This endpoint is evaluation-only.

## Responsive behavior and implementation order

The desktop design supports a collapsible sidebar. At tablet widths, retain an icon rail; on mobile, use an off-canvas menu, stack metric/control cards, and convert the engine table to compact cards or horizontal scrolling. Confirm these breakpoints against mobile Figma frames if pixel-level responsive matching is required.

For updates, rerun `run_project.ps1` to execute preprocessing and the presentation notebook, which overwrites the ignored local model artifact. Restart FastAPI to load that artifact. API integration tests then exercise the fitted model and actual FD001 files.

**Scope note:** this plan reflects the local project folder. That folder has no `.git` metadata; remote branch state was not used to define this architecture.
