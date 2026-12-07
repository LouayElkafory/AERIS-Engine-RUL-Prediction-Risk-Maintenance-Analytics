import { useState } from 'react'
import { Link } from 'react-router'
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts'
import { downloadModelPerformance, getModelPerformance } from '../api/client'
import { Icon } from '../components/Icon'
import { DataLabel, MetricCard, PageHeading, Panel, ResearchBanner, StateNotice } from '../components/Ui'
import { useApiResource, type ResourceState } from '../hooks/useApiResource'
import type { ModelPerformance } from '../types/api'
import { useActiveDataset } from '../state/ActiveDatasetContext'

const limitations = [
  'FD001 is simulated benchmark data, not live aircraft telemetry.',
  'One operating condition and one fault mode.',
  'Twenty seed-selected official test engines are reserved for upload testing; the remaining 80 engines are evaluated.',
  'The model predicts RUL, not failure probability.',
  'Predictions are capped at 125 cycles; early-life estimates are limited by the target cap.',
  'No calibrated confidence intervals are available.',
  'No validated maintenance safety threshold exists.',
  'The model is a research prototype.',
  'Cross-validation feature selection was not nested.',
  'Results are not operational savings or certified maintenance recommendations.',
]

export function ModelPerformancePage() {
  const { activeDataset } = useActiveDataset()
  const { state, retry } = useApiResource('model-performance', (signal) => getModelPerformance(signal))
  const data = state.status === 'ready' ? state.data : null
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')

  async function exportMetrics() {
    setExporting(true)
    setExportError('')
    try {
      await downloadModelPerformance()
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'Metrics export is unavailable.')
    } finally {
      setExporting(false)
    }
  }

  const points = data?.evaluation_points ?? []
  const residuals = data?.residual_distribution ?? []
  const rangeMetrics = data?.by_rul_range ?? []

  return (
    <div className="page-stack">
      <PageHeading title="Model Performance & Data Context" description="Evaluation of the XGBoost RUL regression model on 80 FD001 engines. Twenty separate engines are reserved for upload-flow testing." action={<><button className="button button--secondary" type="button" onClick={exportMetrics} disabled={exporting}><Icon name="download" size={15} />{exporting ? 'Preparing…' : 'Export Metrics'}</button><Link className="text-link back-link" to="/fleet">Back to Fleet</Link></>} />
      <ResearchBanner />
      {activeDataset && <div className="assumption-banner"><DataLabel type="evaluation" /><span>The active upload is used in Fleet Overview, Engine Details, and Cost Comparison. Model metrics stay on the separate 80-engine labeled evaluation cohort because uploaded files do not provide official RUL labels.</span></div>}

      <section className="metric-grid metric-grid--four" aria-label="Model evaluation metrics">
        <MetricCard label="MAE" value={formatMetric(data?.mae_cycles)} unit="cycles" helper="Average absolute error" provenance="evaluation" helpText="Mean absolute error: the average absolute difference between predicted and official RUL, measured in cycles." />
        <MetricCard label="RMSE" value={formatMetric(data?.rmse_cycles)} unit="cycles" helper="Penalizes large errors more" provenance="evaluation" helpText="Root mean squared error weights larger errors more strongly than MAE." />
        <MetricCard label="R²" value={formatMetric(data?.r2)} helper="Share of RUL variation explained" provenance="evaluation" helpText="R² describes variation explained by the regression. It is not a percentage classification accuracy." />
        <MetricCard label="NASA score" value={formatMetric(data?.nasa_score)} helper="Sum over evaluated engines · lower is better" provenance="evaluation" helpText="The benchmark score penalizes late predictions more sharply than early predictions; lower totals are better." />
      </section>
      <div className="metric-footnote"><Icon name="info" size={14} />{data ? <>Median absolute error: <strong>{formatValue(data.median_absolute_error_cycles)} cycles</strong> · Test engines: <strong>{data.engine_count}</strong> · Predictions clipped to <strong>0–{data.prediction_cap_cycles} cycles</strong>.</> : 'Evaluation values appear when the model-performance API is available. R² is not a percentage accuracy.'}</div>
      {exportError && <StateNotice state={{ status: 'error', message: exportError }} />}

      <section className="model-chart-grid">
        <Panel title="Actual vs predicted RUL" subtitle="XGBoost regression mapping against official ground-truth test bounds." label="evaluation" className="model-plot-panel">
          {state.status === 'loading' ? <div className="chart-skeleton chart-skeleton--tall" /> : points.length ? <div className="chart-wrap chart-wrap--model"><ResponsiveContainer width="100%" height="100%"><ScatterChart margin={{ top: 20, right: 18, bottom: 10, left: 8 }}>
            <CartesianGrid stroke="#e9edf2" strokeDasharray="3 3" /><XAxis type="number" dataKey="actual_rul_cycles" name="Official RUL" domain={[0, data?.prediction_cap_cycles ?? 125]} tick={{ fill: '#7b8897', fontSize: 11 }} label={{ value: 'X: Official RUL (cycles) — Evaluation-Only', position: 'insideBottom', offset: -4, fill: '#677687', fontSize: 10 }} /><YAxis type="number" dataKey="predicted_rul_cycles" name="Predicted RUL" domain={[0, data?.prediction_cap_cycles ?? 125]} tick={{ fill: '#7b8897', fontSize: 11 }} label={{ value: 'Predicted RUL (cycles)', angle: -90, position: 'insideLeft', fill: '#677687', fontSize: 10 }} /><Tooltip cursor={{ strokeDasharray: '3 3' }} formatter={(value, name) => [`${Number(value).toFixed(2)} cycles`, String(name)]} /><ReferenceLine segment={[{ x: 0, y: 0 }, { x: data?.prediction_cap_cycles ?? 125, y: data?.prediction_cap_cycles ?? 125 }]} stroke="#718a7c" strokeDasharray="5 4" label="Perfect prediction (y = x)" /><ReferenceLine x={data?.prediction_cap_cycles ?? 125} stroke="#dc7777" strokeDasharray="5 4" label="Target cap" /><Scatter data={points} fill="#078b95" fillOpacity={0.74} />
          </ScatterChart></ResponsiveContainer></div> : <ChartEmpty state={state} title="Actual vs predicted RUL" retry={retry} message="Scatter plot appears once per-engine test results are connected." />}
          <div className="plot-caption"><span>Y: Predicted RUL (cycles)</span><span>X: Official RUL (cycles) — Evaluation-Only Ground Truth</span></div>
        </Panel>

        <Panel title="Residual distribution" subtitle="Residual = predicted RUL − official RUL. Negative means predicted too early; positive means too late." label="evaluation" className="model-plot-panel">
          {state.status === 'loading' ? <div className="chart-skeleton chart-skeleton--tall" /> : residuals.length ? <div className="chart-wrap chart-wrap--model"><ResponsiveContainer width="100%" height="100%"><BarChart data={residuals} margin={{ top: 20, right: 18, bottom: 10, left: 8 }}>
            <CartesianGrid stroke="#e9edf2" strokeDasharray="3 3" vertical={false} /><XAxis type="number" dataKey="residual_cycles" tick={{ fill: '#7b8897', fontSize: 11 }} label={{ value: 'Residual in cycles (Predicted − Official)', position: 'insideBottom', offset: -4, fill: '#677687', fontSize: 10 }} /><YAxis type="number" dataKey="count" tick={{ fill: '#7b8897', fontSize: 11 }} label={{ value: 'Number of engines', angle: -90, position: 'insideLeft', fill: '#677687', fontSize: 10 }} /><Tooltip formatter={(value) => [String(value), 'Engines']} /><ReferenceLine x={0} stroke="#294038" strokeDasharray="5 4" label="Zero error" /><Bar dataKey="count" fill="#8ba1ba" radius={[3, 3, 0, 0]} />
          </BarChart></ResponsiveContainer></div> : <ChartEmpty state={state} title="Residual distribution" retry={retry} message="Residuals appear once per-engine test results are connected." />}
          <div className="plot-caption"><span>Y: Number of engines</span><span>X: Residual in cycles (Predicted − Official)</span></div>
        </Panel>
      </section>

      <Panel title="Error analysis by RUL range" subtitle="Performance stratification by remaining operational-cycle horizon." label="evaluation" className="error-range-panel">
        <div className="table-scroll"><table className="data-table"><thead><tr><th>RUL range</th><th>Engines</th><th>MAE (cycles)</th><th>RMSE (cycles)</th><th>NASA score</th><th>Error direction</th></tr></thead>
          {rangeMetrics.length > 0 && <tbody>{rangeMetrics.map((row) => <tr key={row.range}><th scope="row">{row.range}</th><td>{row.engines}</td><td>{row.mae_cycles.toFixed(2)}</td><td>{row.rmse_cycles.toFixed(2)}</td><td>{row.nasa_score.toFixed(2)}</td><td>{row.error_direction}</td></tr>)}</tbody>}
        </table>
        {!rangeMetrics.length && <ChartEmpty state={state} title="RUL range metrics unavailable" retry={retry} message="Per-engine evaluation records are required to calculate these ranges." compact />}
        </div>
        <p className="table-footnote">When official RUL exceeds 125 cycles, the model cannot distinguish values above the training cap. Errors in that group reflect the cap as well as model ranking.</p>
      </Panel>

      <Panel title="Model limitations & data context" className="limitations-panel">
        <ul className="limitations-grid">{limitations.map((item) => <li key={item}>{item}</li>)}</ul>
      </Panel>
      <footer className="page-footer"><span>Predictions support research and planning only · NASA C-MAPSS FD001 simulated data · RUL predictions are clipped to 0–125 cycles.</span><span>Evaluation-only view</span></footer>
    </div>
  )
}

function ChartEmpty({ state, title, message, retry, compact = false }: { state: ResourceState<ModelPerformance>; title: string; message: string; retry: () => void; compact?: boolean }) {
  return <div className={`chart-empty-grid${compact ? ' chart-empty-grid--compact' : ''}`}>{state.status === 'error' ? <StateNotice state={state} onRetry={retry} /> : state.status === 'loading' ? <div className="state-notice state-notice--loading"><span className="spinner" />Loading evaluation…</div> : <div className="chart-empty-message"><DataLabel type="pending" /><strong>{title}</strong><span>{message}</span></div>}</div>
}

function formatValue(value: number | null) {
  return value === null ? '—' : value.toFixed(2)
}

function formatMetric(value: number | null | undefined) {
  return value == null ? null : value.toFixed(2)
}
