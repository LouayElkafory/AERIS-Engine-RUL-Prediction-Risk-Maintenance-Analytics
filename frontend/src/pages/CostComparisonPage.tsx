import { useMemo, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { postCostScenario } from '../api/client'
import { DataLabel, Panel, PageHeading, StateNotice } from '../components/Ui'
import type { CostScenarioRequest, CostScenarioResponse } from '../types/api'
import { useActiveDataset } from '../state/ActiveDatasetContext'

const initialValues: CostScenarioRequest = {
  attention_threshold_cycles: 30,
  scenario_horizon_cycles: 30,
  preventive_cost_usd: 8000,
  failure_cost_usd: 40000,
  fixed_interval_cycles: 150,
  preventive_effectiveness_pct: 80,
}
const initialText: Record<keyof CostScenarioRequest, string> = Object.fromEntries(Object.entries(initialValues).map(([key, value]) => [key, String(value)])) as Record<keyof CostScenarioRequest, string>

const strategyLabels = {
  run_to_failure: 'Run-to-Failure',
  fixed_schedule: 'Fixed Schedule',
  model_driven: 'Model-Driven Policy',
} as const

export function CostComparisonPage() {
  const { activeDataset } = useActiveDataset()
  const [values, setValues] = useState(initialValues)
  const [valueText, setValueText] = useState(initialText)
  const [result, setResult] = useState<CostScenarioResponse | null>(null)
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle')
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [view, setView] = useState<'total' | 'breakdown'>('total')
  const controllerRef = useRef<AbortController | null>(null)
  const formRef = useRef<HTMLFormElement>(null)

  function update(field: keyof CostScenarioRequest, value: string) {
    controllerRef.current?.abort()
    controllerRef.current = null
    setStatus('idle')
    setError('')
    setResult(null)
    setValueText((current) => ({ ...current, [field]: value }))
    setValues((current) => ({ ...current, [field]: value.trim() === '' ? Number.NaN : Number(value) }))
    setFieldErrors((current) => ({ ...current, [field]: '' }))
  }

  function validate() {
    const errors: Record<string, string> = {}
    if (!Number.isInteger(values.attention_threshold_cycles) || values.attention_threshold_cycles < 1 || values.attention_threshold_cycles > 125) errors.attention_threshold_cycles = 'Enter a positive whole number up to 125.'
    if (!Number.isInteger(values.scenario_horizon_cycles) || values.scenario_horizon_cycles < 1 || values.scenario_horizon_cycles > 10000) errors.scenario_horizon_cycles = 'Enter a whole number from 1 to 10,000.'
    if (!Number.isFinite(values.preventive_cost_usd) || values.preventive_cost_usd < 0 || values.preventive_cost_usd > 1_000_000_000) errors.preventive_cost_usd = 'Enter an amount from 0 to 1,000,000,000.'
    if (!Number.isFinite(values.failure_cost_usd) || values.failure_cost_usd < 0 || values.failure_cost_usd > 1_000_000_000) errors.failure_cost_usd = 'Enter an amount from 0 to 1,000,000,000.'
    if (!Number.isInteger(values.fixed_interval_cycles) || values.fixed_interval_cycles < 1 || values.fixed_interval_cycles > 100000) errors.fixed_interval_cycles = 'Enter a whole number from 1 to 100,000.'
    if (!Number.isFinite(values.preventive_effectiveness_pct) || values.preventive_effectiveness_pct < 0 || values.preventive_effectiveness_pct > 100) errors.preventive_effectiveness_pct = 'Enter a percentage from 0 to 100.'
    setFieldErrors(errors)
    return Object.keys(errors).length === 0
  }

  async function applyScenario(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!validate()) return
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setStatus('loading')
    setError('')
    try {
      const response = await postCostScenario(values, controller.signal, activeDataset?.datasetId)
      setResult(response)
      setStatus('idle')
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') return
      setError(cause instanceof Error ? cause.message : 'Scenario calculation failed.')
      setStatus('error')
    }
  }

  function cancelScenario() {
    controllerRef.current?.abort()
    controllerRef.current = null
    setStatus('idle')
  }

  const chartData = useMemo(() => (result?.strategies ?? []).map((strategy) => ({
    name: strategy.label || strategyLabels[strategy.key],
    total: strategy.total_cost_usd,
    preventive: strategy.preventive_cost_usd,
    failures: strategy.failure_cost_usd,
    key: strategy.key,
  })).filter((strategy) => view === 'total' ? strategy.total !== null : strategy.preventive !== null || strategy.failures !== null), [result, view])
  return (
    <div className="page-stack">
      <PageHeading title="Maintenance Cost Comparison" description="Compare three strategies under hypothetical, user-defined scenario assumptions. Not actual operational costs." action={<Link className="text-link back-link" to="/fleet"><span aria-hidden="true">←</span> Back to fleet</Link>} />
      <div className="assumption-banner"><DataLabel type="scenario" /><span>{activeDataset ? `Scenario counts use ${activeDataset.engineCount} engines from the active upload “${activeDataset.datasetName}”. Costs remain illustrative assumptions, not operational savings.` : 'Scenario counts use the 80-engine FD001 evaluation cohort. Every cost and event count is illustrative and kept separate from retrospective benchmark evaluation.'}</span></div>

      <Panel title="Scenario inputs" label="scenario" action={<button className="button button--primary" type="submit" form="scenario-form" disabled={status === 'loading'}>{status === 'loading' ? <><span className="button-spinner" /> Applying…</> : 'Apply scenario'}</button>} className="scenario-input-panel">
        <form id="scenario-form" ref={formRef} className="scenario-form" onSubmit={applyScenario} noValidate>
          <ScenarioField label="RUL attention threshold (cycles)" value={valueText.attention_threshold_cycles} error={fieldErrors.attention_threshold_cycles} hint="Positive integer, max 125." min={1} max={125} onChange={(value) => update('attention_threshold_cycles', value)} />
          <ScenarioField label="Scenario horizon (cycles)" value={valueText.scenario_horizon_cycles} error={fieldErrors.scenario_horizon_cycles} hint="Positive integer, max 10,000." min={1} max={10000} onChange={(value) => update('scenario_horizon_cycles', value)} />
          <ScenarioField label="Preventive cost (USD)" value={valueText.preventive_cost_usd} error={fieldErrors.preventive_cost_usd} hint="Per intervention · 0–1,000,000,000." min={0} max={1000000000} onChange={(value) => update('preventive_cost_usd', value)} />
          <ScenarioField label="Failure cost (USD)" value={valueText.failure_cost_usd} error={fieldErrors.failure_cost_usd} hint="Per event · 0–1,000,000,000." min={0} max={1000000000} onChange={(value) => update('failure_cost_usd', value)} />
          <ScenarioField label="Fixed-schedule interval (cycles)" value={valueText.fixed_interval_cycles} error={fieldErrors.fixed_interval_cycles} hint="Positive integer, max 100,000." min={1} max={100000} onChange={(value) => update('fixed_interval_cycles', value)} />
          <ScenarioField label="Preventive effectiveness (%)" value={valueText.preventive_effectiveness_pct} error={fieldErrors.preventive_effectiveness_pct} hint="Assumed reduction in failure events after service · 0–100%." min={0} max={100} onChange={(value) => update('preventive_effectiveness_pct', value)} />
        </form>
        {Number.isFinite(values.fixed_interval_cycles) && values.fixed_interval_cycles > 0 && Number.isFinite(values.scenario_horizon_cycles) && values.scenario_horizon_cycles > 0 && values.fixed_interval_cycles > values.scenario_horizon_cycles && <p className="scenario-warning">The interval is longer than the selected horizon, so fixed-schedule service will not be counted.</p>}
        {status === 'error' && <StateNotice state={{ status: 'error', message: error }} onRetry={() => formRef.current?.requestSubmit()} />}
        {status === 'loading' && <div className="loading-inline" role="status"><span className="spinner" />Applying the scenario to available model outputs…<button type="button" className="text-button" onClick={cancelScenario}>Cancel</button></div>}
      </Panel>

      <section className="strategy-grid" aria-label="Maintenance strategies">
        {(result?.strategies ?? (['run_to_failure', 'fixed_schedule', 'model_driven'] as const).map((key) => ({ key, label: strategyLabels[key], total_cost_usd: null, preventive_interventions: null, assumed_failures: null, preventive_cost_usd: null, failure_cost_usd: null, explanation: '' }))).map((strategy) => (
          <article key={strategy.key} className={`strategy-card${strategy.key === 'model_driven' ? ' strategy-card--featured' : ''}`}>
            <h2>{strategy.label || strategyLabels[strategy.key]}</h2>
            <div className="strategy-total">{strategy.total_cost_usd === null ? '—' : formatCurrency(strategy.total_cost_usd)}</div>
            <span className="metric-helper">Total scenario cost · {result ? 'Scenario Output' : 'pending'}</span>
            <p>{strategy.explanation || (strategy.key === 'run_to_failure' ? '0 preventive interventions by definition' : strategy.key === 'fixed_schedule' ? `Service every ${values.fixed_interval_cycles} cycles, counted only inside the horizon` : `Review when predicted RUL ≤ ${values.attention_threshold_cycles} cycles`)}</p>
            {!result && <DataLabel type="pending" />}
          </article>
        ))}
      </section>

      <Panel title="Scenario cost by strategy" subtitle="Illustrative scenario difference — not realized operational savings." action={<div className="segmented-control" role="group" aria-label="Cost chart view"><button type="button" className={view === 'total' ? 'is-active' : ''} onClick={() => setView('total')}>Total cost</button><button type="button" className={view === 'breakdown' ? 'is-active' : ''} onClick={() => setView('breakdown')}>Breakdown</button></div>} className="cost-chart-panel">
        {chartData.length ? <div className="cost-chart-wrap"><ResponsiveContainer width="100%" height="100%"><BarChart data={chartData} layout="vertical" margin={{ left: 20, right: 40, top: 12, bottom: 10 }}>
          <CartesianGrid stroke="#e9edf2" strokeDasharray="3 3" horizontal={false} /><XAxis type="number" tick={{ fill: '#7b8897', fontSize: 11 }} tickFormatter={(value) => `$${Number(value).toLocaleString()}`} axisLine={false} tickLine={false} /><YAxis type="category" dataKey="name" width={145} tick={{ fill: '#586675', fontSize: 12 }} axisLine={false} tickLine={false} /><Tooltip formatter={(value) => [formatCurrency(Number(value)), 'Scenario cost']} />
          {view === 'total' ? <Bar dataKey="total" name="Total scenario cost" radius={[0, 6, 6, 0]} fill="#294038" /> : <>
            <Bar dataKey="preventive" name="Preventive maintenance" stackId="costs" fill="#8ba1ba" />
            <Bar dataKey="failures" name="In-service failures" stackId="costs" radius={[0, 6, 6, 0]} fill="#d9966b" />
          </>}
        </BarChart></ResponsiveContainer></div> : <div className="chart-empty-grid cost-chart-empty"><div className="chart-empty-message"><DataLabel type="pending" /><span>{status === 'loading' ? 'Scenario results are being calculated.' : 'Apply the scenario to compare costs using the connected FD001 model outputs.'}</span></div></div>}
      </Panel>

      <Panel title="Cost breakdown" label="scenario" className="cost-breakdown-panel">
        <div className="table-scroll"><table className="cost-table"><thead><tr><th>Cost category</th><th>Run-to-Failure</th><th>Fixed Schedule</th><th>Model-Driven Policy</th></tr></thead><tbody>
          <CostRow label="Preventive intervention count" strategies={result} field="preventive_interventions" formatter={(value) => value === null ? '—' : String(value)} />
          <CostRow label="Preventive maintenance cost" strategies={result} field="preventive_cost_usd" formatter={formatOptionalCurrency} />
          <CostRow label="Expected in-service failures" strategies={result} field="assumed_failures" formatter={formatExpectedCount} />
          <CostRow label="In-service failure cost" strategies={result} field="failure_cost_usd" formatter={formatOptionalCurrency} />
          <tr className="total-row"><th>Total scenario cost</th>{(result?.strategies ?? [null, null, null]).map((strategy, index) => <td key={index}>{strategy?.total_cost_usd === null || !strategy ? '—' : formatCurrency(strategy.total_cost_usd)}</td>)}</tr>
        </tbody></table></div>
          <p className="table-footnote">Total = interventions × preventive cost + expected failures × failure cost. Expected failures can be fractional because preventive effectiveness is an assumption.</p>
      </Panel>

      <section className="cost-explainer-grid">
        <div className="savings-card"><span>MODEL-DRIVEN VS. RUN-TO-FAILURE · SCENARIO</span><strong>{result?.savings_vs_run_to_failure_usd == null ? '—' : `${formatCurrency(result.savings_vs_run_to_failure_usd)} saved`}</strong><p>Illustrative scenario difference — not realized operational savings.</p><small>{result ? 'All three strategies have been calculated.' : 'Shown once all three strategies are calculated.'}</small></div>
        <Panel title="How this scenario is calculated" className="scenario-method-panel">
          <p><DataLabel type="scenario" /> Preventive: {formatCurrency(values.preventive_cost_usd)} per intervention · In-service failure: {formatCurrency(values.failure_cost_usd)} per event · Assumed preventive effectiveness: {values.preventive_effectiveness_pct}%</p>
          <p>Run-to-Failure counts engines whose current predicted RUL is within the horizon. Fixed Schedule assumes the first service is one selected interval after the current observation; no maintenance history is available to infer prior service dates.</p>
          <p>Model-Driven schedules one review when predicted RUL reaches the {values.attention_threshold_cycles}-cycle attention band. If service occurs before predicted failure, the selected effectiveness reduces expected failures; it never removes every event automatically.</p>
          <p>Each engine has at most one service opportunity and one possible failure event in this horizon. No post-maintenance RUL reset or repeated failure cycle is simulated. These are scenario assumptions, not calibrated probabilities or operational savings.</p>
          <p>Retrospective benchmark evaluation and hypothetical scenario simulation are separate. Official test RUL labels are not simulated as future failures. The model gives one prediction per engine at its last observed cycle.</p>
        </Panel>
      </section>
    </div>
  )
}

function ScenarioField({ label, value, error, hint, min, max, onChange }: { label: string; value: string; error?: string; hint: string; min: number; max?: number; onChange: (value: string) => void }) {
  const id = label.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  return <label className="field" htmlFor={id}><span>{label} <b>*</b></span><input id={id} type="number" min={min} max={max} step="1" value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={Boolean(error)} />{error ? <small className="field-error">{error}</small> : <small>{hint}</small>}</label>
}

function CostRow({ label, strategies, field, formatter }: { label: string; strategies: CostScenarioResponse | null; field: 'preventive_interventions' | 'preventive_cost_usd' | 'assumed_failures' | 'failure_cost_usd'; formatter: (value: number | null) => string }) {
  const keys = ['run_to_failure', 'fixed_schedule', 'model_driven'] as const
  return <tr><th scope="row">{label}</th>{keys.map((key) => <td key={key}>{formatter(strategies?.strategies.find((strategy) => strategy.key === key)?.[field] ?? null)}</td>)}</tr>
}

function formatCurrency(value: number) {
  if (!Number.isFinite(value)) return '—'
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value)
}

function formatOptionalCurrency(value: number | null) {
  return value === null ? '—' : formatCurrency(value)
}

function formatExpectedCount(value: number | null) {
  return value === null ? '—' : value.toFixed(1)
}
