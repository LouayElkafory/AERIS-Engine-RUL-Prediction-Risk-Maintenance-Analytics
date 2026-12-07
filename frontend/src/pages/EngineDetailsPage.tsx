import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { getEngine } from '../api/client'
import { Icon } from '../components/Icon'
import { DataLabel, MetricCard, PageHeading, Panel, StateNotice } from '../components/Ui'
import { useApiResource, type ResourceState } from '../hooks/useApiResource'
import type { EngineDetails } from '../types/api'
import { RiskBadge } from './FleetPage'
import { useActiveDataset } from '../state/ActiveDatasetContext'

const sensorColors = ['#087f8c', '#7189a5', '#dc9367', '#7b6ba8', '#4e9278']

export function EngineDetailsPage() {
  const { activeDataset } = useActiveDataset()
  const { engineId: routeId } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const engineId = routeId ?? ''
  const requestedCritical = Number(searchParams.get('critical_max_cycles') ?? 15)
  const requestedAttention = Number(searchParams.get('attention_max_cycles') ?? 30)
  const validThresholds = Number.isInteger(requestedCritical) && Number.isInteger(requestedAttention)
    && requestedCritical >= 1 && requestedCritical < requestedAttention && requestedAttention <= 125
  const criticalThreshold = validThresholds ? requestedCritical : 15
  const attentionThreshold = validThresholds ? requestedAttention : 30
  const [mode, setMode] = useState<'planning' | 'evaluation'>('planning')
  const [engineInput, setEngineInput] = useState(engineId)
  const [engineInputError, setEngineInputError] = useState('')
  const [normalized, setNormalized] = useState(true)
  const [selectedSensors, setSelectedSensors] = useState<string[]>([])

  useEffect(() => {
    if (activeDataset) setMode('planning')
  }, [activeDataset?.datasetId])

  const key = engineId ? `${engineId}:${mode}:${criticalThreshold}:${attentionThreshold}:${activeDataset?.datasetId ?? ''}` : 'engine-unselected'
  const { state, retry } = useApiResource<EngineDetails | null>(key, (signal) => engineId ? getEngine(engineId, mode, signal, criticalThreshold, attentionThreshold, activeDataset?.datasetId) : Promise.resolve(null))
  const details = state.status === 'ready' ? state.data : null

  function openEngine(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const normalizedId = engineInput.trim().toUpperCase()
    if (!normalizedId) {
      setEngineInputError('Enter an engine ID to open its analysis.')
      return
    }
    setEngineInputError('')
    navigate(`/engines/${encodeURIComponent(normalizedId)}`)
  }

  const sensorNames = useMemo(() => {
    const available = details?.sensor_history?.[0]?.sensors ? Object.keys(details.sensor_history[0].sensors) : []
    return selectedSensors.length ? selectedSensors.filter((name) => available.includes(name)) : available.slice(0, 3)
  }, [details?.sensor_history, selectedSensors])

  const chartSensors = useMemo(() => {
    if (!details?.sensor_history) return []
    return details.sensor_history.map((point) => {
      const entry: Record<string, number> = { cycle: point.cycle }
      sensorNames.forEach((sensor) => {
        const values = details.sensor_history?.map((row) => row.sensors[sensor]).filter((value): value is number => Number.isFinite(value)) ?? []
        const raw = point.sensors[sensor]
        if (!Number.isFinite(raw)) return
        if (!normalized || values.length < 2) entry[sensor] = raw
        else {
          const min = Math.min(...values)
          const max = Math.max(...values)
          entry[sensor] = max === min ? 0.5 : (raw - min) / (max - min)
        }
      })
      return entry
    })
  }, [details?.sensor_history, sensorNames, normalized])

  function toggleSensor(sensor: string) {
    const available = details?.sensor_history?.[0]?.sensors ? Object.keys(details.sensor_history[0].sensors) : []
    setSelectedSensors((current) => {
      const selected = current.length ? current : available.slice(0, 3)
      return selected.includes(sensor) ? selected.filter((item) => item !== sensor) : [...selected, sensor]
    })
  }

  return (
    <div className="page-stack">
      <PageHeading title="Engine Details & RUL Analysis" description={engineId ? `Fleet Overview  /  ${engineId}  ·  NASA C-MAPSS FD001` : 'Select an engine from the fleet to inspect its current analysis.'} action={engineId ? <Link className="text-link back-link" to="/fleet"><span aria-hidden="true">←</span> Back to fleet</Link> : undefined} />

      {!engineId ? <Panel title="Open engine analysis" subtitle="Engine records come from the API; no sample engine is selected." className="engine-selector-panel">
        <form className="engine-lookup-form" onSubmit={openEngine} noValidate>
          <label className="field"><span>Engine ID</span><input value={engineInput} onChange={(event) => setEngineInput(event.target.value)} placeholder="Enter an engine ID" aria-invalid={Boolean(engineInputError)} /></label>
          <button className="button button--primary" type="submit">Open details <Icon name="arrow" size={15} /></button>
        </form>
        {engineInputError && <p className="field-error" role="alert">{engineInputError}</p>}
        <p className="fine-print">The engine ID must exist in the connected FD001 data service.</p>
      </Panel> : <>
        <section className="engine-toolbar panel">
          <form className="engine-lookup-inline" onSubmit={openEngine} noValidate>
            <label htmlFor="engine-id-input">Engine</label>
            <input id="engine-id-input" value={engineInput} onChange={(event) => setEngineInput(event.target.value)} aria-label="Engine ID" />
            <button className="button button--secondary" type="submit">Open</button>
          </form>
          <div className="engine-meta"><span>Last observed cycle <strong>{details?.current_cycle ?? '—'}</strong></span><span>Dataset <strong>{details?.dataset ?? 'NASA C-MAPSS FD001'}</strong></span><span>Prediction availability <DataLabel type={details?.prediction_status === 'available' ? 'model' : 'pending'} /></span></div>
          <div className="mode-switch" role="group" aria-label="Analysis mode">
            <button className={mode === 'planning' ? 'is-active' : ''} type="button" onClick={() => setMode('planning')}>Planning mode</button>
            <button className={mode === 'evaluation' ? 'is-active' : ''} type="button" disabled={Boolean(activeDataset)} title={activeDataset ? 'Uploaded files have no official RUL labels.' : undefined} onClick={() => setMode('evaluation')}>Evaluation mode</button>
          </div>
        </section>
        {engineInputError && <p className="field-error" role="alert">{engineInputError}</p>}

        {state.status === 'error' ? <StateNotice state={state} onRetry={retry} /> : <>
          <section className="metric-grid metric-grid--four engine-metrics">
            <MetricCard label="Predicted remaining useful life" value={formatCycles(details?.predicted_rul_cycles)} unit="cycles" helper="Model Output · cycles" provenance={details?.prediction_status === 'available' ? 'model' : 'pending'} icon="clock" />
            <article className="metric-card"><div className="metric-card-top"><span>Maintenance planning priority</span><Icon name="filter" size={17} /></div><div className="metric-value metric-value--text">{details ? <RiskBadge priority={details.priority} /> : 'Pending'}</div><p className="metric-helper">Planning Rule · from RUL thresholds</p><DataLabel type="planning" /></article>
            <MetricCard label="Current operating cycle" value={details?.current_cycle ?? null} helper="Last observed cycle · test data" provenance={details ? 'evaluation' : 'pending'} icon="engine" />
            <MetricCard label="Official RUL" value={mode === 'evaluation' ? details?.official_rul_cycles ?? null : null} helper={mode === 'evaluation' ? 'Evaluation-Only Ground Truth' : 'Hidden in planning mode'} provenance="evaluation" icon="model" />
          </section>

          <section className="engine-analysis-grid">
            <Panel title="RUL prediction history" subtitle="Model-predicted RUL by operating cycle, with the configured planning threshold." action={<span className="muted">Unit: operating cycles</span>} className="rul-history-panel">
              {state.status === 'loading' ? <div className="chart-skeleton" /> : details?.rul_history?.length ? <div className="chart-wrap chart-wrap--large"><ResponsiveContainer width="100%" height="100%"><LineChart data={details.rul_history} margin={{ top: 12, right: 18, bottom: 10, left: 0 }}>
                <CartesianGrid stroke="#e9edf2" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="cycle" tick={{ fill: '#7b8897', fontSize: 11 }} tickLine={false} axisLine={{ stroke: '#d8dfe7' }} label={{ value: 'Operating cycle', position: 'insideBottom', offset: -5, fill: '#7b8897', fontSize: 11 }} />
                <YAxis domain={[0, 125]} ticks={[0, 25, 50, 75, 100, 125]} tick={{ fill: '#7b8897', fontSize: 11 }} tickLine={false} axisLine={false} width={34} />
                <Tooltip formatter={(value) => [`${Number(value).toFixed(1)} cycles`, 'Predicted RUL']} labelFormatter={(value) => `Cycle ${value}`} />
                <ReferenceLine y={attentionThreshold} stroke="#e8a34c" strokeDasharray="5 4" label={{ value: `Planning threshold · ${attentionThreshold}`, position: 'insideTopLeft', fill: '#c08129', fontSize: 10 }} />
                <ReferenceLine y={125} stroke="#d97575" strokeDasharray="5 4" label={{ value: 'Target cap · 125', position: 'insideTopLeft', fill: '#c35d5d', fontSize: 10 }} />
                <Line type="monotone" dataKey="predicted_rul_cycles" name="Predicted RUL (Model Output)" stroke="#088b96" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
              </LineChart></ResponsiveContainer></div> : <ChartPlaceholder state={state} text="Historical predictions are not available for this engine." retry={retry} />}
              <div className="chart-legend"><span><i className="legend-line legend-line--model" />Predicted RUL (Model Output)</span><span><i className="legend-line legend-line--planning" />Planning threshold (Planning Rule)</span>{mode === 'evaluation' && <span><i className="legend-dot legend-dot--evaluation" />Official RUL (Evaluation-Only)</span>}</div>
            </Panel>

            <Panel title="Model explanation (SHAP)" label={details?.explanation.status === 'available' ? 'model' : 'pending'} className="explanation-panel">
              <div className="explanation-copy"><p>{details?.explanation.message ?? 'TreeSHAP contributions will appear when the model explanation is available.'}</p>
                {details?.explanation.contributions?.length ? <div className="contribution-list">{details.explanation.contributions.map((item) => <div key={item.feature}><span>{item.feature}</span><strong className={item.contribution < 0 ? 'contribution-negative' : ''}>{item.contribution > 0 ? '+' : ''}{item.contribution.toFixed(3)}</strong></div>)}</div> : <strong className="muted">{details?.explanation.status === 'pending' ? 'Pending · no feature contributions are shown' : 'No feature contributions are available.'}</strong>}
                <h3>How to read it</h3><p>Positive values push predicted RUL higher; negative values push it lower. Contributions describe the model output and do not establish physical causality.</p>
                <h3>About the 125-cycle cap</h3><p>Predictions near 125 cycles represent the model's capped output range and should not be interpreted as exact early-life RUL.</p>
              </div>
            </Panel>

            <Panel title="Sensor trends" subtitle="Raw sensor measurements · normalized view is a display option · units are dataset-specific." action={<div className="sensor-controls"><label><input type="checkbox" checked={normalized} onChange={(event) => setNormalized(event.target.checked)} /> Normalize</label><label className="sensor-select"><span className="sr-only">Sensor series</span><select value="selected" onChange={(event) => { if (event.target.value) toggleSensor(event.target.value) }}><option value="selected">Sensors</option>{details?.sensor_history?.[0] && Object.keys(details.sensor_history[0].sensors).map((sensor) => <option key={sensor} value={sensor}>{sensor}</option>)}</select></label></div>} className="sensor-trends-panel">
              {state.status === 'loading' ? <div className="chart-skeleton" /> : chartSensors.length > 0 && sensorNames.length > 0 ? <div className="chart-wrap chart-wrap--sensor"><ResponsiveContainer width="100%" height="100%"><LineChart data={chartSensors} margin={{ top: 10, right: 12, bottom: 5, left: 0 }}>
                <CartesianGrid stroke="#e9edf2" strokeDasharray="3 3" vertical={false} /><XAxis dataKey="cycle" tick={{ fill: '#7b8897', fontSize: 10 }} tickLine={false} axisLine={{ stroke: '#d8dfe7' }} label={{ value: 'Observed operating cycle', position: 'insideBottom', offset: -2, fill: '#7b8897', fontSize: 10 }} /><YAxis domain={normalized ? [0, 1] : ['auto', 'auto']} tick={{ fill: '#7b8897', fontSize: 10 }} tickLine={false} axisLine={false} width={32} /><Tooltip /><Line dataKey={sensorNames[0]} stroke={sensorColors[0]} dot={false} strokeWidth={2} />{sensorNames.slice(1).map((sensor, index) => <Line key={sensor} dataKey={sensor} stroke={sensorColors[(index + 1) % sensorColors.length]} dot={false} strokeWidth={2} />)}</LineChart></ResponsiveContainer></div> : <ChartPlaceholder state={state} text="Sensor measurements for this engine are not connected. Selected sensors will plot here." retry={retry} />}
              <div className="sensor-legend">{sensorNames.length ? sensorNames.map((sensor, index) => <label key={sensor}><input type="checkbox" checked onChange={() => toggleSensor(sensor)} /><i style={{ background: sensorColors[index % sensorColors.length] }} />{sensor}</label>) : <span className="muted">Sensor series are unavailable.</span>}<span className="sensor-legend-note">Raw sensor ≠ engineered feature ≠ prediction</span></div>
            </Panel>

            <Panel className="maintenance-guidance-panel">
              <div className="guidance-kicker">MAINTENANCE GUIDANCE · PLANNING RULE</div>
              <h2>{details?.maintenance_guidance.status === 'available' ? 'Guidance available' : 'Guidance pending'}</h2>
              <strong className="guidance-highlight">{details?.predicted_rul_cycles === null || details?.predicted_rul_cycles === undefined ? 'Predicted RUL not available' : `Predicted RUL: ${details.predicted_rul_cycles.toFixed(1)} cycles`}</strong>
              <p>{details?.maintenance_guidance.message ?? 'Planning rule: predicted RUL ≤ threshold → review for maintenance planning. Within the monitoring band → consider increased monitoring. Otherwise → continue monitoring.'}</p>
              <small>Research and planning guidance only. Not a certified maintenance instruction.</small>
              <Link className="button button--dark guidance-button" to="/costs">Compare maintenance strategies <Icon name="arrow" size={15} /></Link>
            </Panel>
          </section>

          <Panel title="About this prediction" label="model" className="about-prediction-panel">
            <p>Regression estimate of remaining useful life in operating cycles, made at the last observed cycle. The training target is capped at 125; predictions are clipped to 0–125. No calibrated confidence intervals or failure probabilities are available.</p>
            <span className="model-stamp">XGBoost regressor · FD001</span>
          </Panel>
        </>}
      </>}
    </div>
  )
}

function ChartPlaceholder({ state, text, retry }: { state: ResourceState<EngineDetails | null>; text: string; retry: () => void }) {
  return <div className="chart-empty-grid">{state.status === 'error' ? <StateNotice state={state} onRetry={retry} /> : <div className="chart-empty-message"><DataLabel type="pending" /><span>{text}</span></div>}</div>
}

function formatCycles(value: number | null | undefined) {
  return value == null ? null : value.toFixed(2)
}
