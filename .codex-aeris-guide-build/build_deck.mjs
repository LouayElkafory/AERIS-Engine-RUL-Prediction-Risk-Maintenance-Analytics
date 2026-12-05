import fs from 'node:fs/promises';
import path from 'node:path';
import { Presentation, PresentationFile } from '@oai/artifact-tool';

const ROOT = 'D:/Faculty/ai2/Project/1.3 full Project demo';
const BUILD = path.join(ROOT, '.codex-aeris-guide-build');
const SHOTS = path.join(BUILD, 'screenshots');
const OUT = path.join(ROOT, 'docs');
const PREVIEW = path.join(BUILD, 'rendered');
await fs.mkdir(OUT, { recursive: true });
await fs.mkdir(PREVIEW, { recursive: true });

const C = {
  bg: '#F3F6F7', paper: '#FFFFFF', ink: '#17342E', ink2: '#27423D',
  muted: '#53656A', subtle: '#7A8B8E', line: '#D8E2E4', teal: '#078A8E',
  tealLight: '#DDF3F1', amber: '#D99736', amberLight: '#FFF1D8',
  red: '#C86464', redLight: '#FCE8E8', green: '#349A74', dark: '#142C28',
  violet: '#7853B8', violetLight: '#EEE8F8', pale: '#EAF0F1',
};
const FONT = 'Arial';
const W = 1280;
const H = 720;
const presentation = Presentation.create({ slideSize: { width: W, height: H } });

function addShape(slide, geometry, x, y, w, h, opts = {}) {
  return slide.shapes.add({
    geometry,
    name: opts.name,
    position: { left: x, top: y, width: w, height: h, ...(opts.rotation !== undefined ? { rotation: opts.rotation } : {}) },
    fill: opts.fill ?? 'none',
    line: opts.line ?? { style: 'solid', fill: 'none', width: 0 },
    ...(opts.borderRadius ? { borderRadius: opts.borderRadius } : {}),
    ...(opts.shadow ? { shadow: opts.shadow } : {}),
  });
}

function addText(slide, text, x, y, w, h, opts = {}) {
  const shape = addShape(slide, 'textbox', x, y, w, h, {
    name: opts.name,
    fill: opts.boxFill ?? 'none',
    line: opts.boxLine ?? { style: 'solid', fill: 'none', width: 0 },
    borderRadius: opts.borderRadius,
  });
  shape.text = text;
  shape.text.style = {
    typeface: opts.font ?? FONT,
    fontSize: opts.size ?? '17pt',
    bold: opts.bold ?? false,
    color: opts.color ?? C.ink,
    alignment: opts.align ?? 'left',
    verticalAlignment: opts.valign ?? 'top',
    wrap: 'square',
    autoFit: 'shrinkText',
    insets: opts.insets ?? 0,
    ...(opts.italic ? { italic: true } : {}),
    ...(opts.lineSpacing ? { lineSpacing: opts.lineSpacing } : {}),
  };
  return shape;
}

function addPanel(slide, x, y, w, h, opts = {}) {
  return addShape(slide, opts.geometry ?? 'roundRect', x, y, w, h, {
    fill: opts.fill ?? C.paper,
    line: { style: 'solid', fill: opts.stroke ?? C.line, width: opts.strokeWidth ?? 1 },
    borderRadius: opts.radius ?? 14,
    shadow: opts.shadow ? 'shadow-sm' : undefined,
    name: opts.name,
  });
}

function addHeader(slide, title, subtitle, section) {
  slide.background.fill = C.bg;
  addText(slide, section.toUpperCase(), 42, 24, 400, 20, { size: '10pt', bold: true, color: C.teal });
  addText(slide, title, 42, 48, 1180, 45, { size: '27pt', bold: true, color: C.ink });
  if (subtitle) addText(slide, subtitle, 44, 93, 1180, 26, { size: '13pt', color: C.muted });
  addShape(slide, 'rect', 42, 117, 1194, 2, { fill: C.line });
}

function addFooter(slide, page) {
  addShape(slide, 'rect', 42, 684, 1194, 1, { fill: C.line });
  addText(slide, 'AERIS  ·  C-MAPSS FD001  ·  Website guide and results walkthrough', 42, 691, 850, 18, { size: '9pt', color: C.subtle });
  addText(slide, `${String(page).padStart(2, '0')} / 15`, 1140, 691, 96, 18, { size: '9pt', color: C.subtle, align: 'right' });
}

function addNotes(slide, notes) {
  slide.speakerNotes.text = notes;
}

async function addScreenshot(slide, file, x, y, w, h, alt) {
  const bytes = new Uint8Array(await fs.readFile(path.join(SHOTS, file)));
  return slide.images.add({
    blob: bytes,
    contentType: 'image/png',
    alt,
    fit: 'contain',
    geometry: 'roundRect',
    borderRadius: 10,
    position: { left: x, top: y, width: w, height: h },
  });
}

function marker(slide, n, x, y) {
  const s = addShape(slide, 'ellipse', x - 13, y - 13, 26, 26, {
    fill: C.teal,
    line: { style: 'solid', fill: C.paper, width: 2 },
    shadow: 'shadow-sm',
  });
  s.text = String(n);
  s.text.style = { typeface: FONT, fontSize: '12pt', bold: true, color: C.paper, alignment: 'center', verticalAlignment: 'middle', insets: 0, autoFit: 'shrinkText' };
  return s;
}

function addArrow(slide, x1, y1, x2, y2) {
  // A short, fully editable arrow pointer local to its UI target.
  const dx = x2 - x1, dy = y2 - y1;
  const length = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx) * 180 / Math.PI;
  const midX = (x1 + x2) / 2, midY = (y1 + y2) / 2;
  addShape(slide, 'rect', midX - length / 2, midY - 1.4, length, 2.8, { fill: C.teal, rotation: angle });
  addShape(slide, 'triangle', x2 - 5, y2 - 5, 10, 10, { fill: C.teal, rotation: angle + 90 });
}

function addCallout(slide, index, y, title, body, opts = {}) {
  const x = opts.x ?? 900;
  const w = opts.w ?? 334;
  const h = opts.h ?? 105;
  addPanel(slide, x, y, w, h, { fill: C.paper, stroke: C.line, radius: 12, shadow: true });
  const badge = addShape(slide, 'ellipse', x + 14, y + 14, 28, 28, { fill: opts.badge ?? C.teal });
  badge.text = String(index);
  badge.text.style = { typeface: FONT, fontSize: '12pt', bold: true, color: C.paper, alignment: 'center', verticalAlignment: 'middle', insets: 0 };
  addText(slide, title, x + 52, y + 12, w - 66, 24, { size: '14pt', bold: true, color: C.ink });
  addText(slide, body, x + 52, y + 40, w - 66, h - 48, { size: opts.bodySize ?? '15pt', color: C.muted, align: opts.align ?? 'left' });
  return { x, y, w, h };
}

function screenshotTarget(nativeX, nativeY, frame = { x: 38, y: 130, w: 824, h: 515 }) {
  return { x: frame.x + nativeX * frame.w / 1600, y: frame.y + nativeY * frame.h / 1000 };
}

async function annotatedSlide({ title, subtitle, section, screenshot, alt, callouts, notes, page, frame }) {
  const slide = presentation.slides.add();
  addHeader(slide, title, subtitle, section);
  const f = frame ?? { x: 38, y: 132, w: 824, h: 515 };
  addPanel(slide, f.x - 4, f.y - 4, f.w + 8, f.h + 8, { fill: C.paper, stroke: C.line, radius: 12, shadow: true });
  await addScreenshot(slide, screenshot, f.x, f.y, f.w, f.h, alt);
  const rows = callouts.map((c, i) => addCallout(slide, i + 1, c.rowY ?? 132 + i * 127, c.title, c.body, { h: c.h ?? 112, badge: c.badge, bodySize: c.bodySize }));
  for (let i = 0; i < callouts.length; i += 1) {
    const target = screenshotTarget(callouts[i].target[0], callouts[i].target[1], f);
    const badge = { x: target.x + 20, y: target.y - 18 };
    addArrow(slide, badge.x, badge.y, target.x, target.y);
    marker(slide, i + 1, badge.x, badge.y);
  }
  // Bring markers forward so they remain readable over both screenshot and arrows.
  addFooter(slide, page);
  addNotes(slide, notes);
  return slide;
}

// 1 — Cover
{
  const slide = presentation.slides.add();
  slide.background.fill = C.dark;
  addShape(slide, 'rect', 0, 0, 14, H, { fill: C.teal });
  addText(slide, 'AERIS', 58, 54, 390, 56, { size: '35pt', bold: true, color: C.paper });
  addText(slide, 'ENGINE RISK & MAINTENANCE ANALYTICS', 60, 108, 440, 24, { size: '10pt', bold: true, color: '#A9D6D1' });
  addText(slide, 'Website user guide\n& model results walkthrough', 58, 189, 435, 164, { size: '31pt', bold: true, color: C.paper });
  addText(slide, 'Explore the pages, analysis modes,\nand what the displayed numbers mean.', 62, 380, 430, 72, { size: '18pt', color: '#D2E2DF' });
  addShape(slide, 'roundRect', 60, 506, 408, 50, { fill: '#28443E', borderRadius: 12, line: { style: 'solid', fill: '#42615A', width: 1 } });
  addText(slide, 'NASA C-MAPSS FD001  ·  XGBoost RUL', 80, 520, 370, 24, { size: '12pt', bold: true, color: '#DCEAE7', align: 'center' });
  await addScreenshot(slide, 'fleet-desktop.png', 523, 134, 704, 440, 'Actual Fleet Overview page from the local website');
  addShape(slide, 'roundRect', 523, 134, 704, 440, { fill: 'none', borderRadius: 10, line: { style: 'solid', fill: '#56756E', width: 2 } });
  addText(slide, 'Based on the actual website interface and loaded model artifact.', 540, 609, 670, 34, { size: '13pt', color: '#BCD1CD' });
  addText(slide, 'Local demonstration copy  ·  November 30, 2026', 60, 665, 450, 22, { size: '9pt', color: '#A2B9B4' });
  addNotes(slide, 'This guide uses real screenshots from the local website and verified values from the loaded model artifact. C-MAPSS FD001 is simulated benchmark data. Dataset source: https://catalog.data.gov/dataset/cmapss-jet-engine-simulated-data');
}

// 2 — Main dashboard/navigation
await annotatedSlide({
  page: 2,
  title: 'Start with the site map',
  subtitle: 'Four pages, each with a different role in exploring results.',
  section: '01 · Interface overview',
  screenshot: 'fleet-desktop.png',
  alt: 'Fleet Overview screenshot with sidebar, provenance banner, KPI cards and data labels',
  callouts: [
    { title: 'Main navigation', body: 'Use the sidebar to move between Fleet Overview, Engine Details, Cost Comparison, and Model Performance.', target: [100, 165] },
    { title: 'Data source banner', body: 'FD001 is simulated benchmark data; the site is not connected to live aircraft measurements.', target: [780, 209] },
    { title: 'Fleet KPIs', body: '100 test engines, 25 inside the current attention rule, and predictions available for all 100.', target: [890, 345] },
    { title: 'Provenance labels', body: 'Labels distinguish model output, planning rules, evaluation-only truth, and scenario assumptions.', target: [420, 264] },
  ],
  notes: 'Fleet Overview is the home page. Counts 100 and 100/100 come from the live local API. The value 25 is calculated using the default predicted RUL ≤ 30 rule; it is not a learned risk classification. Local sources: frontend/src/components/AppShell.tsx, frontend/src/pages/FleetPage.tsx, backend/app/services/model_service.py. Dataset source: https://catalog.data.gov/dataset/cmapss-jet-engine-simulated-data',
});

// 3 — Fleet workflow
await annotatedSlide({
  page: 3,
  title: 'Find an engine and open its details',
  subtitle: 'The fleet register shows each engine’s prediction at its last observed cycle.',
  section: '02 · Fleet Overview',
  screenshot: 'fleet-desktop.png',
  alt: 'Fleet Overview actual screenshot with engine search, filters, register and View details links',
  callouts: [
    { title: 'Search by Engine ID', body: 'Search for an ID such as ENG-001 to narrow the register to one engine.', target: [430, 750] },
    { title: 'Priority filters', body: 'All / Critical / Attention / Healthy filter engines using the selected threshold rule.', target: [710, 750] },
    { title: 'Engine register', body: 'Current cycle is the last observed cycle; Predicted RUL is the model estimate in cycles.', target: [600, 840] },
    { title: 'View details', body: 'Select the engine ID or View details to open its analysis page.', target: [1400, 840] },
  ],
  notes: 'Open an ID that exists in the FD001 data. The default sort is ascending by predicted RUL, so smaller estimates appear first. Data is provided by backend/app/services/model_service.py and displayed by frontend/src/pages/FleetPage.tsx.',
});

// 4 — Planning mode
await annotatedSlide({
  page: 4,
  title: 'Engine Details · Planning mode',
  subtitle: 'This mode shows the model estimate and rule-based priority while hiding official truth.',
  section: '03 · One-engine analysis',
  screenshot: 'engine-planning-desktop.png',
  alt: 'Actual Engine Details page for ENG-001 in Planning mode',
  callouts: [
    { title: 'Engine + mode', body: 'Example: ENG-001 at its last observed cycle, 31. Planning mode hides the official RUL.', target: [1425, 207] },
    { title: 'Predicted remaining useful life', body: '123.4 cycles is an XGBoost regression estimate, not a confirmed failure date.', target: [285, 280] },
    { title: 'Priority = rule result', body: 'Healthy because 123.4 is above the default Attention threshold of 30; this is not a model class.', target: [650, 280] },
    { title: 'Official RUL hidden', body: 'The dash is intentional; official test truth is reserved for Evaluation mode.', target: [1260, 280] },
  ],
  notes: 'Verified API values for ENG-001: current cycle 31, prediction 123.38471221923828, and Healthy priority at thresholds 15/30. Official RUL = 112 is not returned in Planning mode. See backend/app/services/model_service.py and frontend/src/pages/EngineDetailsPage.tsx.',
});

// 5 — Histories, sensor trends, guidance
await annotatedSlide({
  page: 5,
  title: 'Read the charts carefully',
  subtitle: 'The charts show prediction history and sensor measurements, not failure probabilities.',
  section: '04 · Charts and interpretation',
  screenshot: 'engine-trends-desktop.png',
  alt: 'Actual lower section of Engine Details showing predicted RUL history, pending SHAP, sensor trends and planning guidance',
  callouts: [
    { title: 'RUL prediction history', body: 'Each point is a prediction at an observed cycle; orange is the planning threshold, red is the 125-cycle cap.', target: [650, 180] },
    { title: 'Sensor trends', body: 'These are raw sensor readings. Normalize changes display only; it does not change the model prediction.', target: [945, 530] },
    { title: 'SHAP unavailable', body: 'No feature contributions are available; do not attribute a prediction change to one sensor.', target: [1360, 120] },
    { title: 'Guidance panel', body: 'This panel turns RUL thresholds into planning follow-up, not certified maintenance instructions.', target: [1370, 585] },
  ],
  notes: 'The history chart plots model predictions at observed cycles. Official truth is provided only for each test engine’s final observation, not for every historical cycle. The UI normalizes each displayed sensor series for visual comparison; this is not the model preprocessing. No SHAP artifact is available. Sources: frontend/src/pages/EngineDetailsPage.tsx; NASA dataset record https://catalog.data.gov/dataset/cmapss-jet-engine-simulated-data',
});

// 6 — Evaluation mode
await annotatedSlide({
  page: 6,
  title: 'Evaluation mode · Reveal official truth',
  subtitle: 'Switching modes reveals the test label for comparison; it does not retrain or change the prediction.',
  section: '05 · One-engine evaluation',
  screenshot: 'engine-evaluation-desktop.png',
  alt: 'Actual Engine Details page for ENG-001 in Evaluation mode showing official RUL 112 cycles',
  callouts: [
    { title: 'Evaluation mode', body: 'Use this after noting the estimate to compare it against the available test truth.', target: [1490, 207] },
    { title: 'Official RUL = 112', body: 'This is NASA’s official remaining-life value at the engine’s final observed cycle.', target: [1260, 280] },
    { title: 'Predicted RUL + error', body: '123.4 − 112 = +11.4 cycles: the estimate is late by that amount.', target: [285, 280] },
    { title: 'Chart note', body: 'Truth appears in the card; the chart legend names Official RUL but no truth series is plotted.', target: [700, 790] },
  ],
  notes: 'The API returns official_rul_cycles only in Evaluation mode. For ENG-001, 123.38471221923828 − 112 = +11.3847 cycles; a positive residual means the estimate is late. Official RUL refers to the final observation, not every earlier point in the history. NASA source: https://catalog.data.gov/dataset/cmapss-jet-engine-simulated-data',
});

// 7 — Planning vs evaluation
{
  const slide = presentation.slides.add();
  addHeader(slide, 'Planning vs. Evaluation: when to use each mode?', 'The model stays the same; the difference is whether official test truth is visible.', '06 · Compare the modes');
  addPanel(slide, 38, 132, 585, 355, { fill: C.paper, shadow: true });
  addPanel(slide, 657, 132, 585, 355, { fill: C.paper, shadow: true });
  await addScreenshot(slide, 'engine-planning-desktop.png', 48, 142, 565, 333, 'Actual Engine Details page in Planning mode');
  await addScreenshot(slide, 'engine-evaluation-desktop.png', 667, 142, 565, 333, 'Actual Engine Details page in Evaluation mode');
  addShape(slide, 'roundRect', 48, 142, 565, 333, { fill: 'none', borderRadius: 10, line: { style: 'solid', fill: C.line, width: 1 } });
  addShape(slide, 'roundRect', 667, 142, 565, 333, { fill: 'none', borderRadius: 10, line: { style: 'solid', fill: C.line, width: 1 } });
  addText(slide, 'PLANNING MODE', 62, 492, 540, 28, { size: '17pt', bold: true, color: C.teal });
  addText(slide, 'Explore the RUL estimate and how Critical / Attention thresholds affect priority. Official truth stays hidden.', 62, 525, 540, 70, { size: '16pt', color: C.ink });
  addText(slide, 'EVALUATION MODE', 680, 492, 540, 28, { size: '17pt', bold: true, color: C.amber });
  addText(slide, 'Review the official test label and engine-level error. The model prediction does not change.', 680, 525, 540, 70, { size: '16pt', color: C.ink });
  addPanel(slide, 358, 612, 564, 50, { fill: C.tealLight, stroke: '#B8DFDB', radius: 12 });
  addText(slide, 'Quick rule: Planning asks “What does the model estimate?”  |  Evaluation asks “How did it compare with truth?”', 376, 625, 528, 24, { size: '14pt', bold: true, color: C.ink, align: 'center' });
  addFooter(slide, 7);
  addNotes(slide, 'The interface reveals official_rul_cycles only in Evaluation mode; prediction and history still come from the same artifact. Ground truth is not available at every historical cycle: the benchmark supplies one final-observation label per test engine. NASA source: https://catalog.data.gov/dataset/cmapss-jet-engine-simulated-data');
}

// 8 — Cost comparison
await annotatedSlide({
  page: 8,
  title: 'Compare maintenance costs using your assumptions',
  subtitle: 'This page compares hypothetical scenarios using user-defined intervention costs.',
  section: '07 · Planning scenarios',
  screenshot: 'cost-scenario-desktop.png',
  alt: 'Actual Maintenance Cost Comparison page with user assumptions, strategy totals and bar chart',
  callouts: [
    { title: 'Scenario inputs', body: 'Defaults: 30-cycle horizon, $8k preventive cost, $40k failure cost, and 150-cycle schedule interval.', target: [780, 342] },
    { title: 'Three strategies', body: 'Run-to-Failure, Fixed Schedule, and Model-Driven Policy; each card follows its displayed rules.', target: [800, 475] },
    { title: 'Scenario output', body: 'With these assumptions: $1.00M, $1.048M, and $296k, respectively.', target: [1150, 475] },
    { title: 'Not actual savings', body: 'These are not real operating expenses or realized savings; they are simplified scenario calculations.', target: [780, 690] },
  ],
  notes: 'Captured local backend result after Apply scenario with attention threshold 30, horizon 30, preventive cost $8,000, failure cost $40,000, and fixed interval 150: totals were $1,000,000 / $1,048,000 / $296,000. The backend documents these as illustrative scenarios, not operational savings. Sources: backend/app/services/model_service.py and frontend/src/pages/CostComparisonPage.tsx.',
});

// 9 — Performance dashboard
await annotatedSlide({
  page: 9,
  title: 'Model Performance · Full test-set results',
  subtitle: 'Each metric uses 100 engines in the official FD001 test set, one final point per engine.',
  section: '08 · Model evaluation',
  screenshot: 'model-performance-desktop.png',
  alt: 'Actual Model Performance page with official-test metrics, actual-predicted scatter and residual histogram',
  callouts: [
    { title: 'MAE · 10.52 cycles', body: 'Mean absolute error; a smaller value means predictions are closer on average.', target: [280, 280] },
    { title: 'RMSE · 14.59 cycles', body: 'Like MAE, but large errors have more influence because they are squared.', target: [615, 280] },
    { title: 'R² · 0.877', body: 'A variance-fit measure, not “87.7% prediction accuracy.”', target: [950, 280] },
    { title: 'NASA score · 337.58', body: 'Asymmetric total penalty: late estimates cost more; lower is better.', target: [1290, 280] },
  ],
  notes: 'Values recomputed from actual artifact: MAE=10.5159967, RMSE=14.5862217, R2=0.87679564, PHM08/NASA total=337.5805273 on 100 raw official test labels. Metric implementations in backend/app/services/model_service.py. The PHM08 score formula penalizes late estimates more heavily: https://www.papers.phmsociety.org/index.php/ijphm/article/download/4724/2824',
});

// 10 — Read plots and range table
await annotatedSlide({
  page: 10,
  title: 'How should we read the charts and errors?',
  subtitle: 'Check the point pattern and residual distribution, then compare performance across RUL ranges.',
  section: '09 · Error analysis',
  screenshot: 'model-range-desktop.png',
  alt: 'Actual lower section of Model Performance showing actual vs predicted scatter, residual histogram, RUL range table and limitations',
  callouts: [
    { title: 'Actual vs predicted', body: 'Each dot is one engine. Points closer to the diagonal are closer to truth.', target: [650, 220] },
    { title: 'Residual = predicted − actual', body: 'Negative = early; positive = late. Zero means an exact final-point match.', target: [1250, 210] },
    { title: 'RUL range table', body: '89 engines at or below 125: MAE 9.19; 11 above 125: MAE 21.28.', target: [780, 590] },
    { title: 'The cap is visible', body: 'Predictions cannot exceed 125, so every engine with truth above 125 is underpredicted.', target: [1020, 675] },
  ],
  notes: 'The scatter uses official untruncated RUL, so x-axis reaches 145 while model predictions are capped at 125. The range table has 89 at/below cap, 11 above. Metrics recomputed from artifact and official labels. More detailed audit: docs/model_results_audit.md. Published cap-aligned benchmark and protocol: https://www.papers.phmsociety.org/index.php/ijphm/article/download/4724/2824',
});

// 11 — A practical example
{
  const slide = presentation.slides.add();
  addHeader(slide, 'Example workflow · From search to evaluation', 'Follow this sequence when introducing the site to someone new.', '10 · Step-by-step walkthrough');
  const cards = [
    { x: 38, file: 'fleet-desktop.png', label: '1 · Fleet Overview', text: 'Search for ENG-001 in the engine register and open View details.' },
    { x: 449, file: 'engine-planning-desktop.png', label: '2 · Planning mode', text: 'Read the 123.4-cycle estimate and last cycle 31; Healthy follows the 30-cycle threshold.' },
    { x: 860, file: 'engine-evaluation-desktop.png', label: '3 · Evaluation mode', text: 'Reveal truth 112; the +11.4-cycle residual means the prediction is late.' },
  ];
  for (const card of cards) {
    addPanel(slide, card.x, 132, 382, 223, { fill: C.paper, shadow: true });
    await addScreenshot(slide, card.file, card.x + 8, 140, 366, 205, `Actual website screenshot for ${card.label}`);
    addText(slide, card.label, card.x + 8, 365, 366, 27, { size: '16pt', bold: true, color: C.teal, align: 'center' });
    addPanel(slide, card.x, 402, 382, 186, { fill: C.paper, stroke: C.line, radius: 13 });
    addText(slide, card.text, card.x + 24, 425, 334, 112, { size: '17pt', color: C.ink });
  }
  // Editable process arrows between the three real screenshots.
  addShape(slide, 'rightArrow', 405, 205, 36, 24, { fill: C.teal, rotation: 0 });
  addShape(slide, 'rightArrow', 816, 205, 36, 24, { fill: C.teal, rotation: 0 });
  addPanel(slide, 232, 614, 816, 43, { fill: C.tealLight, stroke: '#B8DFDB', radius: 12 });
  addText(slide, 'This example demonstrates how to read one engine; do not generalize one error to the whole fleet.', 250, 624, 780, 24, { size: '14pt', bold: true, color: C.ink, align: 'center' });
  addFooter(slide, 11);
  addNotes(slide, 'Actual backend values for ENG-001: current cycle 31, planning prediction 123.3847122192, official evaluation truth 112. Residual is defined as predicted minus actual. Source: backend/app/services/model_service.py; screenshots captured from running local app. NASA provides final RUL at the last test observation: https://catalog.data.gov/dataset/cmapss-jet-engine-simulated-data');
}

// 12 — Scope and guardrails
{
  const slide = presentation.slides.add();
  addHeader(slide, 'Project scope · What it does and does not tell us', 'This is a benchmark exploration tool, not a substitute for operational or engineering validation.', '11 · Limits and context');
  addPanel(slide, 38, 132, 594, 522, { fill: C.paper, shadow: true });
  await addScreenshot(slide, 'fleet-desktop.png', 48, 142, 574, 359, 'Actual Fleet Overview screenshot with research prototype notice');
  addText(slide, 'The warning shown in the interface is important:', 68, 518, 534, 34, { size: '18pt', bold: true, color: C.ink });
  addText(slide, 'Simulated data • No live measurements • Not certified maintenance advice or a safety limit.', 68, 558, 534, 70, { size: '16pt', color: C.muted });
  const list = [
    ['FD001 only', 'One operating condition and one fault mode in C-MAPSS.'],
    ['Point estimates only', 'No failure probabilities or calibrated prediction intervals.'],
    ['125-cycle cap', 'Values near the ceiling are not precise early-life RUL.'],
    ['Planning rule', 'Critical / Attention bands are editable, not safety limits.'],
    ['Hypothetical costs', 'Outputs do not represent real expenses or realized savings.'],
  ];
  let y = 147;
  for (let i = 0; i < list.length; i += 1) {
    addPanel(slide, 666, y, 576, 91, { fill: i === 0 ? C.amberLight : C.paper, stroke: i === 0 ? '#F0D7A7' : C.line, radius: 12 });
    addText(slide, list[i][0], 688, y + 13, 530, 25, { size: '15pt', bold: true, color: C.ink, align: 'left' });
    addText(slide, list[i][1], 688, y + 44, 530, 34, { size: '15pt', color: C.muted, align: 'left' });
    y += 101;
  }
  addFooter(slide, 12);
  addNotes(slide, 'NASA identifies C-MAPSS as simulated turbofan data. This project tests FD001 only and labels itself as a research prototype. See limitations in backend/app/services/model_service.py and frontend/src/pages/ModelPerformancePage.tsx. NASA source: https://catalog.data.gov/dataset/cmapss-jet-engine-simulated-data');
}

// 13 — Glossary
{
  const slide = presentation.slides.add();
  addHeader(slide, 'Key terms in plain English', 'Use these definitions when explaining the results or answering metric questions.', '12 · Quick glossary');
  const terms = [
    ['RUL', 'Remaining Useful Life: the estimated number of operating cycles left until failure.'],
    ['Official RUL', 'The test ground-truth value at an engine’s last observed cycle.'],
    ['MAE', 'Average absolute prediction error in cycles; it ignores error direction.'],
    ['RMSE', 'Similar to MAE, but large errors count more because errors are squared.'],
    ['R²', 'Compares explained variation with the mean baseline; it is not accuracy.'],
    ['Residual', 'Prediction − truth: negative is early; positive is late.'],
    ['NASA / PHM08 score', 'An asymmetric exponential penalty; late error costs more than early error.'],
    ['125-cycle cap', 'A ceiling on training targets and predictions; values above it cannot be separated.'],
    ['Planning threshold', 'An adjustable display rule for priority; it is not failure probability.'],
  ];
  const xs = [40, 446, 852];
  const ys = [137, 313, 489];
  let k = 0;
  for (let r = 0; r < 3; r += 1) {
    for (let c = 0; c < 3; c += 1) {
      const [term, def] = terms[k++];
      addPanel(slide, xs[c], ys[r], 388, 151, { fill: C.paper, shadow: true, radius: 13 });
      addShape(slide, 'rect', xs[c], ys[r], 7, 151, { fill: c === 0 ? C.teal : c === 1 ? C.amber : C.violet });
      addText(slide, term, xs[c] + 24, ys[r] + 20, 340, 29, { size: '17pt', bold: true, color: C.ink });
      addText(slide, def, xs[c] + 24, ys[r] + 59, 340, 76, { size: '15pt', color: C.muted });
    }
  }
  addFooter(slide, 13);
  addNotes(slide, 'Metric definitions are consistent with backend/app/services/model_service.py. The official PHM08 score asymmetrically penalizes positive residuals (late predictions) more strongly than negative residuals (early predictions). Source: https://www.papers.phmsociety.org/index.php/ijphm/article/download/4724/2824. Dataset ground-truth timing: https://catalog.data.gov/dataset/cmapss-jet-engine-simulated-data');
}

// 14 — Responsive/mobile
{
  const slide = presentation.slides.add();
  addHeader(slide, 'On mobile · Open the menu and choose a page', 'At 390px wide, the sidebar becomes a menu button and content stacks vertically.', '13 · Mobile use');
  addPanel(slide, 38, 136, 240, 520, { fill: C.paper, shadow: true });
  await addScreenshot(slide, 'fleet-mobile.png', 45, 144, 226, 504, 'Actual mobile viewport of Fleet Overview at 390px');
  addPanel(slide, 294, 136, 240, 520, { fill: C.paper, shadow: true });
  await addScreenshot(slide, 'fleet-mobile-menu.png', 301, 144, 226, 504, 'Actual mobile viewport with navigation menu open');
  const mobileFacts = [
    ['1 · Open the menu', 'Tap the top-left icon to open navigation.'],
    ['2 · Choose a page', 'Select Fleet / Engine / Costs / Model; navigation closes the menu.'],
    ['3 · Stacked content', 'Cards and controls become a single column for scrolling.'],
    ['4 · No horizontal overflow', 'At a 390px viewport, the document fits without horizontal scrolling.'],
  ];
  let y = 147;
  for (const [title, body] of mobileFacts) {
    addPanel(slide, 566, y, 676, 110, { fill: C.paper, radius: 12 });
    addText(slide, title, 588, y + 16, 628, 25, { size: '15pt', bold: true, color: C.teal });
    addText(slide, body, 588, y + 48, 628, 48, { size: '16pt', color: C.muted });
    y += 122;
  }
  addFooter(slide, 14);
  addNotes(slide, 'Screenshots captured from the running frontend at 390×844 viewport. Browser check: document scroll width equaled viewport width; menu opened and route navigation closed it. No app code was changed for this guide.');
}

// 15 — Quick reference
{
  const slide = presentation.slides.add();
  addHeader(slide, 'Quick reference · Suggested presentation order', 'Show each page, explain what its data means, and give the next step.', '14 · Summary');
  const shots = [
    ['Fleet Overview', 'fleet-desktop.png'],
    ['Engine Details', 'engine-planning-desktop.png'],
    ['Cost Comparison', 'cost-scenario-desktop.png'],
    ['Model Performance', 'model-performance-desktop.png'],
  ];
  const xVals = [38, 344, 650, 956];
  for (let i = 0; i < shots.length; i += 1) {
    const x = xVals[i];
    addPanel(slide, x, 143, 286, 188, { fill: C.paper, shadow: true });
    await addScreenshot(slide, shots[i][1], x + 6, 149, 274, 171, `Actual screenshot of ${shots[i][0]}`);
    addText(slide, shots[i][0], x + 4, 337, 278, 28, { size: '14pt', bold: true, color: C.ink, align: 'center' });
  }
  addPanel(slide, 38, 388, 1204, 229, { fill: C.ink, stroke: C.ink, radius: 16 });
  addText(slide, 'Suggested walkthrough', 68, 414, 1140, 31, { size: '19pt', bold: true, color: '#B8E4DF' });
  addText(slide, 'Fleet  →  Open ENG-001  →  Planning  →  Evaluation  →  Model Performance  →  Cost Comparison', 68, 460, 1140, 38, { size: '17pt', bold: true, color: C.paper, align: 'center' });
  addText(slide, 'Three key points: RUL is measured in cycles; official test truth appears in Evaluation; cost results are hypothetical scenarios.', 90, 520, 1100, 64, { size: '16pt', color: '#D5E4E1' });
  addFooter(slide, 15);
  addNotes(slide, 'Close by distinguishing model prediction (RUL), planning thresholds, evaluation-only actual labels, and scenario assumptions. C-MAPSS source: https://catalog.data.gov/dataset/cmapss-jet-engine-simulated-data. Verified results and method caveats are documented in docs/model_results_audit.md.');
}

// Export editable PPTX draft and high-resolution slide previews for visual QA.
for (let i = 0; i < presentation.slides.items.length; i += 1) {
  const slide = presentation.slides.items[i];
  const png = await presentation.export({ slide, format: 'png', scale: 1 });
  await fs.writeFile(path.join(PREVIEW, `slide-${String(i + 1).padStart(2, '0')}.png`), new Uint8Array(await png.arrayBuffer()));
}
const draft = await PresentationFile.exportPptx(presentation);
await draft.save(path.join(BUILD, 'user_guide_draft.pptx'));
console.log(JSON.stringify({ slides: presentation.slides.items.length, draft: path.join(BUILD, 'user_guide_draft.pptx'), previews: PREVIEW }));
