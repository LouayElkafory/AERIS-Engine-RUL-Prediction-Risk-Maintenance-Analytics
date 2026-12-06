# Model Results and Website Audit

**Reviewed:** 30 November 2026  
**Scope:** NASA C-MAPSS FD001 model artifact, notebook training/evaluation, backend metrics, and the website's result presentation. No model, backend, frontend, or result files were changed for this audit.

## Executive summary

The website is running a real, exported XGBoost regressor from the presentation notebook. It predicts **remaining operating cycles** for the final observed record of each test engine. On all 100 official FD001 test engines, the current backend recomputes **MAE 10.52 cycles, RMSE 14.59 cycles, R² 0.877, and PHM08/NASA score 337.58** from model predictions and the supplied official RUL values. The formulas and engine alignment in the backend are correct.

This is a credible student baseline with useful near-failure behavior, but it is not state of the art. Its hard 125-cycle output cap explains a substantial weakness: 11 test engines have official RUL above 125, while the model cannot predict above 125, so all 11 are necessarily predicted too early. Their MAE is 21.28 cycles. For research comparisons that also cap the *test truth* at 125, this project's recomputed scores are **MAE 9.45, RMSE 13.46, R² 0.887, NASA score 307.65**. The dashboard deliberately uses uncapped official NASA test truth instead, so it reports the harsher, uncapped values above.

The most consequential methodological caveat is that the 33-feature choice was made by comparing feature sets with GroupKFold on the same 80 training engines, after which CV performance was reported on those folds. The group split protects against the same engine appearing in both sides of a fold, but feature-set selection is not nested; the quoted CV estimate may be optimistic. The official test set remains a separate 100-engine evaluation and is the best available performance estimate, provided its labels were not used to select the model.

The site correctly labels results as research/benchmark outputs and warns that it is not live telemetry or certified maintenance advice. Some details can still mislead: metric cards show excessive floating-point precision; the engine evaluation chart legend names an “Official RUL” series that is not actually plotted; and the cost page's scenario totals can be mistaken for real savings without walking through its assumptions.

## Verified project results

| Evaluation | Engines | MAE (cycles) | RMSE (cycles) | R² | NASA / PHM08 score |
|---|---:|---:|---:|---:|---:|
| Backend/dashboard: raw official test RUL | 100 | 10.516 | 14.586 | 0.8768 | 337.581 total |
| Recalculated with official truth clipped to 125, for cap-aligned comparison | 100 | 9.446 | 13.462 | 0.8871 | 307.651 total |
| Official truth ≤125 cycles | 89 | 9.186 | 13.245 | — | 282.23 total |
| Official truth >125 cycles | 11 | 21.279 | 22.686 | — | 55.349 total |

The dashboard's official evaluation uses one prediction per test engine: the prediction at its **last observed cycle**, compared with that engine's official future RUL. Across the raw official labels, median absolute error is 8.69 cycles; 56/100 predictions are within 10 cycles and 84/100 within 20. There are 59 early predictions and 41 late predictions; mean signed residual (`predicted − actual`) is −1.58 cycles. The overall metrics conceal the early-life cap weakness: all 11 engines above 125 cycles are underpredicted, because output is clipped to 0–125.

The pointwise metric definitions are implemented correctly in `backend/app/services/model_service.py`: MAE is the mean absolute residual; RMSE is the square root of mean squared residual; R² is `1 − SSE/SST`; and the NASA score uses the asymmetric PHM08 exponential penalty (scale 13 for early estimates, 10 for late estimates). Lower MAE, RMSE, and NASA score are better; R² closer to 1 is better. R² is **not** “percent correct.” The NASA score is an unnormalised total across 100 engines, so it depends on the number of evaluated engines as well as the errors.

## Dataset, training and evaluation methodology

- **Data:** NASA C-MAPSS FD001, a simulated turbofan dataset with 100 run-to-failure training trajectories, 100 truncated test trajectories, one operating condition and one fault mode. Each test engine has one official RUL label at its final observed row. NASA describes the data as simulated, with 26 raw columns: engine, cycle, three operating settings and 21 sensors. [NASA / Data.gov dataset record](https://catalog.data.gov/dataset/cmapss-jet-engine-simulated-data).
- **Inputs:** `op1`–`op3` are setting channels, not sensors. Phase 2 screens the 21 sensor channels from training engines and retains 13. The presentation model starts with 55 engineered candidate features, then removes 22 rolling-slope features after a separate grouped-CV comparison, leaving 33: cycle, selected raw readings, rolling means and early-life-baseline deltas. These feature counts describe different pipeline stages; 13 sensors does not mean the final model has 13 inputs.
- **Feature construction:** Rolling windows use the current and prior cycles of the same engine; sensor deltas reference the first 20 cycles, with that baseline then frozen. Sensor standardisation statistics are saved from training data. `backend/app/ml/pipeline.py` rebuilds the artifact's features and the notebook asserts agreement with the saved Phase 2 output to floating-point tolerance. This is causal feature construction; no future rows are required to score an observation.
- **Targets/model:** Training RUL is remaining cycles to failure, clipped at 125. The XGBoost model uses 300 estimators, learning rate 0.05, max depth 4, subsample 0.8 and column sample 0.8, with seed 42. Inference clips predictions to 0–125.
- **Splits:** The preprocessing config assigns 80 training-file engines to model development and 20 engines to a held-out validation set, at engine level. Five-fold GroupKFold on the 80 development engines keeps each engine's cycles together. The deployed artifact is fit on those same 80 engines; the 20 validation engines are not added to the final fit. The official 100 test engines and their RUL labels are kept outside fit and inference, then used for the final evaluation.
- **Leakage review:** No direct train/test label leakage was found in the inspected feature builder, saved scaler metadata, artifact export, or backend inference. The feature-selection notebook itself flags “Cross-validation feature selection was not nested.” Selecting 33 versus 55 features using CV on the same 80 engines and then quoting CV results from those folds can bias CV estimates downward. The untouched official test is not affected by that issue unless its results were repeatedly used to choose features or model settings; the inspected notebook performs final test reporting after training.
- **CV interpretation:** GroupKFold prevents engine overlap, but snapshot-level folds contain multiple, correlated cycles per held-out engine and weight engines with more rows more heavily. That is not the final benchmark protocol, which scores one final censored observation per engine. CV is useful for model selection, but the official test metrics are the relevant site-level benchmark numbers.

## Benchmark comparison

Published C-MAPSS results are sensitive to the label cap, preprocessing and evaluation protocol. The current site uses raw official test RUL (which reaches 145) while capping targets during training and capping predictions at 125. Some studies also clip the **test truth** to 125. We recomputed a second row from the actual artifact with capped test truth to make that distinction visible; it is not the value currently shown by the site.

| Source / method | FD001 result | Protocol and comparability |
|---|---:|---|
| **This project, XGBoost** | RMSE 14.59 raw truth; **13.46** with truth capped at 125. NASA score 337.58 raw; **307.65** capped. | Verified from the actual `FD001_reg31_xgb.joblib`, official `RUL_FD001.txt`, and backend evaluation code. One final prediction for each of NASA's 100 test engines. Cap-aligned row is more comparable to papers that cap test labels; it is not the dashboard's raw-truth score. |
| Robinson (2026), GBR point model within risk-aware CQR framework | RMSE **13.26**, score **301.1**, R² 0.89 | Same NASA official train/test partitions and final-window point evaluation. The paper explicitly caps RUL labels at 125, so compare this primarily with this project's cap-aligned row (13.46 / 307.65): the current model is slightly worse on both metrics. The paper's preprocessing, tuning and model differ; this is close but not a controlled head-to-head. [Paper and protocol](https://www.papers.phmsociety.org/index.php/ijphm/article/download/4724/2824). |
| Mitici et al. (2023), probabilistic CNN approach | RMSE **12.42**; comparison table includes published FD001 values from **11.17 to 13.02** across CNN, LSTM and hybrid methods | The paper reports final-test RMSE and uses a 125-cycle cap for most cited methods (130 for one). It is a useful same-subset reference, but the model, feature pipeline and some source-study protocols differ; it is not a reproducible head-to-head. This project is behind the reported values even when its official truth is clipped to 125. [Published paper, Table 3 and cap note](https://pure.tudelft.nl/ws/files/149078568/1_s2.0_S095183202300114X_main.pdf). |

**Assessment:** The model is in a reasonable baseline range, near the recent GBR comparator after cap alignment, and weaker than stronger published FD001 results. It is not appropriate to claim “state of the art,” production readiness, or operational cost savings. NASA's set is simulated benchmark data, not a substitute for validation on a real fleet. The cited 2026 article also emphasises uncertainty intervals; this project currently returns point estimates only.

## Strengths and limitations

### Strengths

- Uses the official FD001 test set and supplied ground truth, not a dashboard-only synthetic score.
- Compares at the correct final test observation per engine and implements the reported metrics correctly.
- Splits at engine level and uses GroupKFold, reducing the common error of putting cycles from one engine in both train and validation folds.
- Keeps test labels separate from API prediction inputs; the backend loads a versioned model artifact once and reuses the notebook feature builder.
- Uses causal rolling features and training-derived scaling; no future sensor rows are needed at prediction time.
- The UI exposes data provenance, evaluation-only labels, the 125-cycle cap, and important research-prototype limitations.

### Limitations / risks

- **Hard cap:** 11% of test engines are above the output ceiling. Their error is structurally one-sided and materially worsens raw metrics.
- **Non-nested feature selection:** CV scores after selecting the 33-feature set on the same CV folds are not fully unbiased.
- **Only 80 engines in final fit:** the held-out 20 engines are not used for the exported model after model selection. A final refit could use more data, but a separate, frozen evaluation must remain untouched.
- **No uncertainty estimate:** there are no calibrated intervals, prediction probabilities or SHAP feature contributions. One predicted RUL is a regression estimate, not a guarantee.
- **Limited domain:** FD001 has one simulated operating condition/fault. The result says nothing verified about FD002–FD004 or live aircraft.
- **Uneven error:** near-failure errors are much smaller than the >125 group, where capping dominates. Overall metrics alone hide that pattern.
- **Planning-rule status:** critical/attention bands are configurable display rules. They do not estimate failure probability and are not validated safety limits.
- **Cost scenarios:** totals are deterministic outputs from user-entered cost assumptions and the model's capped point predictions. The calculations do not simulate maintenance effectiveness, post-service reliability, uncertainty, or real operational expenditure.

## Website result presentation audit

- **Fleet Overview:** the 100-engine count and 100/100 prediction availability are data/model availability indicators. “25 requiring attention” comes from the default planning rule (predicted RUL ≤30), not 25 independently verified risky engines. The 15-cycle critical band and 30-cycle attention threshold are editable. Applying them changes labels/sorting, not model training or predictions.
- **Engine selection:** search/filter the engine register and open an ID such as `ENG-001`. Current cycle means the last cycle in that engine's truncated test trajectory.
- **Planning Mode:** shows the model's RUL estimate and a priority derived from the selected thresholds. Official RUL is hidden. It is useful to explore the decision rule without exposing truth, but these are still benchmark test engines, not live fleet inference.
- **Evaluation Mode:** reveals the official NASA RUL for that engine. For `ENG-001`, the actual UI output is 123.3847 predicted cycles and 112 official cycles at current cycle 31, so residual `predicted − actual` is +11.38 cycles (late). The UI does not show that residual directly. Actual RUL is only supplied at the final observation; it is not ground truth for every point in the history chart.
- **Engine history chart:** plots the model's historical prediction by observed cycle plus the planning threshold and target cap. In Evaluation Mode, the legend adds an “Official RUL” marker, but the inspected chart code does not add an actual-RUL series/line/point. Treat the official number card as the verified per-engine truth; do not interpret the legend as a plotted comparison.
- **Sensor trends:** plots raw dataset sensor readings; the Normalize control rescales each displayed series for visual comparison. These are not the standardised model inputs or the engineered 33 features. The page explicitly labels raw sensor, engineered feature, and prediction as distinct.
- **Maintenance guidance:** is threshold-based wording derived from predicted RUL. It is not an automated maintenance instruction or failure probability. SHAP is currently unavailable, so no feature-level explanation is provided.
- **Cost Comparison:** compares Run-to-Failure, Fixed Schedule and Model-Driven Policy using user assumptions. In the captured default scenario the API returns $1,000,000, $1,048,000 and $296,000 respectively. Those are illustrative scenario totals, not measured expenses or realised savings. The page does label them as hypothetical and separate from retrospective benchmark evaluation.
- **Model Performance:** appropriately labels the official-test split, plots final actual vs predicted values and residuals (`predicted − official`), and segments ranges. However, the cards render full Python floating-point precision (`10.515996694...`, etc.), creating false precision. In the scatter plot, points above actual RUL 125 remain visible while predictions stop at the red cap line; this is a valuable cue.

## Prioritized recommendations

| Priority | Problem and evidence | Proposed solution / benefit | Effort |
|---|---|---|---|
| **P0** | CV chooses the 33-feature set using the same grouped folds later used to report CV performance. | Nest feature selection and tuning inside outer engine-group folds, or freeze decisions from a development split and report outer-fold metrics. Gives a less biased development estimate while retaining the official test as final holdout. | Medium–high |
| **P0** | The cap prevents correct estimates above 125; 11/100 test engines exceed the cap and have 21.28-cycle MAE. | Evaluate alternative cap/target strategies and include a cap-aware baseline; report raw-truth and cap-aligned metrics together. Improves early-life behavior and makes paper comparison transparent. | Medium |
| **P1** | Dashboard scores use raw official truth while many papers clip truth at 125. | Label the current metric protocol explicitly and show a separate “truth clipped at 125” comparison card/table. Makes external comparisons fair without hiding official raw error. | Low–medium |
| **P1** | Evaluation chart legend implies an Official RUL plotted series that the chart does not render; engine-level residual is absent. | Remove the legend item or show the final-point truth marker only, and show `Predicted − Official` with early/late wording in Evaluation Mode. Avoids false comparisons across earlier cycles. | Low |
| **P1** | Metric cards show excessive decimals. | Round cycle metrics to 1–2 decimals and R² to 3 decimals; keep full precision in API/export. Improves readability without changing the data. | Low |
| **P1** | The overall score can hide the cap-group failure and the chosen evaluation sample. | Keep the current range table, add explicit counts and clearer bins (e.g., 0–30, 31–60, 61–125, >125) plus within-10/20 counts. Helps users see where errors occur. | Low–medium |
| **P1** | Scenario totals could be mistaken for actual savings; the model is deterministic and point-only. | Put “illustrative assumptions, no realized savings/probability” next to the headline output and show each assumed event/service count alongside costs. Reduces overinterpretation. | Low–medium |
| **P2** | Final artifact uses 80 development engines although 20 validation engines remain. | After decisions are frozen, refit a release candidate on all 100 training trajectories; preserve an untouched external benchmark or temporal/fleet holdout for future claims. More training examples without consuming the official test for tuning. | Medium |
| **P2** | Planning guidance is based on point predictions without uncertainty. | Add calibrated, engine-grouped prediction intervals (for example conformal calibration) and evaluate coverage/width by RUL range before using intervals in UI. Makes uncertainty visible; still requires domain validation. | Medium–high |
| **P2** | No explanation artifact is produced and no external subset has been validated. | Add explanation only after validating stability, then evaluate FD002–FD004 separately with condition-aware preprocessing. Expands transparency and scope without implying FD001 generalizes. | Medium–high |

## Recommended roadmap

1. **Clarify current outputs:** round display metrics; correct the evaluation chart legend; add per-engine residual; make raw-truth versus cap-aligned evaluation protocol visible; clarify cost assumptions.
2. **Strengthen evaluation:** run nested engine-grouped CV for feature/model selection, document fold-level and engine-level aggregation, and keep the official test sealed until the pipeline is frozen.
3. **Address the cap and uncertainty:** compare target-cap choices or alternative targets; if intervals are added, measure marginal and RUL-range conditional coverage on a calibration split.
4. **Expand only with evidence:** evaluate FD002–FD004 using their different conditions/faults and then seek independent real-world validation before any operational claim.

## Sources and reproducibility trail

- Primary dataset facts: [NASA / Data.gov C-MAPSS record](https://catalog.data.gov/dataset/cmapss-jet-engine-simulated-data).
- Published comparison: [Mitici et al. (2023), *Dynamic predictive maintenance for multiple components using data-driven probabilistic RUL prognostics*](https://pure.tudelft.nl/ws/files/149078568/1_s2.0_S095183202300114X_main.pdf).
- Published comparison and capped-label protocol: [Robinson (2026), *Remaining Useful Life Estimation for Aircraft Engines with Risk-Aware Prediction Intervals via Conformalized Quantile Regression*](https://www.papers.phmsociety.org/index.php/ijphm/article/download/4724/2824).
- Local implementation examined: `CMAPSS_FD001_02_Preprocessing_Features_CLEANED.ipynb`; `CMAPSS_FD001_03_1_RUL_Regression_PRESENTATION.ipynb`; `processed/FD001_preprocessing_config.json`; `backend/artifacts/FD001_reg31_xgb.joblib`; `backend/app/ml/pipeline.py`; `backend/app/services/model_service.py`; `frontend/src/pages/FleetPage.tsx`; `frontend/src/pages/EngineDetailsPage.tsx`; `frontend/src/pages/CostComparisonPage.tsx`; `frontend/src/pages/ModelPerformancePage.tsx`.
- Recalculation method: loaded the saved artifact through `CmapssService.initialize()`, paired its final-test predictions by sorted official engine ID with `data/RUL_FD001.txt`, and recomputed metrics using the backend `_score` implementation. Truth-capped comparison uses `min(official_rul, 125)` on the same 100 predictions.
