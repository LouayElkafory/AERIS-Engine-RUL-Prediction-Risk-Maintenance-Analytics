import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { getFleet } from '../api/client'
import { DataLegend, LoadingRows, MetricCard, PageHeading, Panel, ResearchBanner, StateNotice } from '../components/Ui'
import { Icon } from '../components/Icon'
import { useApiResource } from '../hooks/useApiResource'
import type { RiskPriority } from '../types/api'
import { useActiveDataset } from '../state/ActiveDatasetContext'

const PAGE_SIZE = 6
const priorities: Array<{ key: 'all' | RiskPriority; label: string }> = [
  { key: 'all', label: 'All engines' },
  { key: 'critical', label: 'Critical' },
  { key: 'attention', label: 'Attention' },
  { key: 'healthy', label: 'Healthy' },
]

function pluralEngines(value: number) {
  return `${value} ${value === 1 ? 'engine' : 'engines'}`
}

export function FleetPage() {
  const { activeDataset } = useActiveDataset()
  const [criticalDraft, setCriticalDraft] = useState(String(activeDataset?.criticalMaxCycles ?? 15))
  const [attentionDraft, setAttentionDraft] = useState(String(activeDataset?.attentionMaxCycles ?? 30))
  const [thresholds, setThresholds] = useState({ critical: activeDataset?.criticalMaxCycles ?? 15, attention: activeDataset?.attentionMaxCycles ?? 30 })
  const [thresholdError, setThresholdError] = useState('')
  const [searchDraft, setSearchDraft] = useState('')
  const [search, setSearch] = useState('')
  const [priority, setPriority] = useState<'all' | RiskPriority>('all')
  const [page, setPage] = useState(1)

  useEffect(() => {
    const critical = activeDataset?.criticalMaxCycles ?? 15
    const attention = activeDataset?.attentionMaxCycles ?? 30
    setCriticalDraft(String(critical))
    setAttentionDraft(String(attention))
    setThresholds({ critical, attention })
    setPage(1)
    setPriority('all')
  }, [activeDataset?.datasetId])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchDraft.trim())
      setPage(1)
    }, 280)
    return () => window.clearTimeout(timer)
  }, [searchDraft])

  const query = useMemo(() => ({
    criticalMaxCycles: thresholds.critical,
    attentionMaxCycles: thresholds.attention,
    search,
    priority,
    page,
    pageSize: PAGE_SIZE,
    sort: 'predicted_rul_asc',
  }), [thresholds, search, priority, page])
  const resourceKey = JSON.stringify({ ...query, datasetId: activeDataset?.datasetId })
  const { state, retry } = useApiResource(resourceKey, (signal) => getFleet(query, signal, activeDataset?.datasetId))
  const data = state.status === 'ready' ? state.data : null

  function applyPlanningRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const critical = Number(criticalDraft)
    const attention = Number(attentionDraft)
    if (!Number.isInteger(critical) || !Number.isInteger(attention) || critical < 1 || attention < 1 || critical > 125 || attention > 125) {
      setThresholdError('Enter whole-number cycle thresholds from 1 to 125.')
      return
    }
    if (critical >= attention) {
      setThresholdError('The attention threshold must be greater than the critical band.')
      return
    }
    setThresholdError('')
    setThresholds({ critical, attention })
    setPage(1)
  }

  const distribution = data?.distribution
  const knownTotal = distribution ? distribution.critical + distribution.attention + distribution.healthy : 0
  const bands: Array<{ key: RiskPriority; label: string; color: string }> = [
    { key: 'critical', label: 'Critical', color: 'var(--risk-critical)' },
    { key: 'attention', label: 'Attention', color: 'var(--risk-attention)' },
    { key: 'healthy', label: 'Healthy', color: 'var(--risk-healthy)' },
  ]

  return (
    <div className="page-stack">
      <PageHeading
        title="Fleet Overview"
        description={activeDataset ? `Showing ${activeDataset.engineCount} engines from ${activeDataset.datasetName}. Fleet, engine details, and cost scenarios use this active upload.` : 'Monitor predicted remaining useful life across the 80-engine evaluation cohort and prioritize engines for further inspection.'}
        badge={<span className="benchmark-badge"><span className="live-dot" />{activeDataset ? `Active upload · ${activeDataset.engineCount} engines` : 'NASA C-MAPSS FD001 · 80-engine cohort'}</span>}
      />
      <ResearchBanner compact />
      <DataLegend />

      <section className="metric-grid metric-grid--three" aria-label="Fleet metrics">
        <MetricCard label="Total engines" value={data?.total_engines ?? null} helper={activeDataset ? 'Engines in the active uploaded file' : 'FD001 evaluation cohort after reserving 20 engines for upload testing'} provenance={activeDataset ? 'model' : 'evaluation'} icon="engine" />
        <MetricCard
          label="Engines requiring attention"
          value={distribution ? distribution.critical + distribution.attention : null}
          helper={`Planning rule: predicted RUL ≤ ${thresholds.attention} cycles`}
          provenance="planning"
          icon="alert"
        />
        <MetricCard label="Model predictions available" value={data ? `${data.predictions_available} / ${data.total_engines}` : null} helper={data ? 'Predictions returned by the configured model service' : state.status === 'loading' ? 'Loading model predictions' : 'Model prediction output unavailable'} provenance={data ? 'model' : 'pending'} icon="model" />
      </section>

      <section className="fleet-tools-grid">
        <Panel title="Planning configuration" label="planning" action={<a className="text-link" href="#understand-results">Understand these results <Icon name="arrow" size={14} /></a>} className="planning-panel">
          <form className="planning-form" onSubmit={applyPlanningRule} noValidate>
            <label className="field"><span>Critical band (≤ cycles) <b>*</b></span><input type="number" min="1" max="125" step="1" value={criticalDraft} onChange={(event) => setCriticalDraft(event.target.value)} aria-invalid={Boolean(thresholdError)} /><small>Positive integer, max 125.</small></label>
            <label className="field"><span>Attention threshold (≤ cycles) <b>*</b></span><input type="number" min="1" max="125" step="1" value={attentionDraft} onChange={(event) => setAttentionDraft(event.target.value)} aria-invalid={Boolean(thresholdError)} /><small>Positive integer, max 125; above critical band.</small></label>
            <button className="button button--primary apply-rule" type="submit">Apply planning rule</button>
          </form>
          {thresholdError && <p className="field-error" role="alert">{thresholdError}</p>}
          <p className="fine-print">Planning rule, not a certified safety limit. Predictions are clipped to 0–125 cycles; the training target was capped at 125, so values near 125 are not exact early-life RUL.</p>
        </Panel>

        <Panel title="Fleet RUL distribution" label="planning" action={<span className="muted">{data ? pluralEngines(data.total_engines) : '—'}</span>} className="distribution-panel">
          {state.status === 'loading' ? <div className="chart-skeleton" aria-label="Loading distribution" /> : state.status === 'error' ? <StateNotice state={state} onRetry={retry} /> : knownTotal === 0 ? <StateNotice state={state} emptyTitle="Predictions unavailable" emptyMessage="The distribution appears after engine RUL predictions are connected." /> : <>
            <div className="distribution-summary"><span className="distribution-mark" />engines at or below the attention threshold</div>
            <div className="risk-bar" role="img" aria-label={`${distribution?.critical} critical, ${distribution?.attention} attention, ${distribution?.healthy} healthy engines`}>
              {bands.map((band) => <span key={band.key} style={{ width: `${((distribution?.[band.key] ?? 0) / knownTotal) * 100}%`, background: band.color }} />)}
            </div>
            <div className="risk-legend">{bands.map((band) => <span key={band.key}><i style={{ background: band.color }} />{band.label} · {distribution?.[band.key] ?? 0}</span>)}</div>
          </>}
        </Panel>
      </section>

      <Panel title="Engine register" label={data ? 'model' : 'pending'} action={<span className="muted">Default sort: predicted RUL ↑</span>} className="engine-register-panel">
        <div className="register-controls">
          <label className="search-field"><Icon name="search" size={17} /><span className="sr-only">Search by Engine ID</span><input value={searchDraft} onChange={(event) => setSearchDraft(event.target.value)} placeholder="Search by Engine ID" /></label>
          <div className="priority-filters" role="group" aria-label="Filter engines by priority">
            {priorities.map((filter) => {
              const count = filter.key === 'all' ? data?.total_engines : data?.distribution[filter.key]
              return <button key={filter.key} type="button" className={`filter-chip${priority === filter.key ? ' filter-chip--active' : ''}`} onClick={() => { setPriority(filter.key); setPage(1) }}>{filter.label}<span>{count ?? '—'}</span></button>
            })}
          </div>
        </div>

        <div className="table-scroll">
          <table className="engine-table">
            <thead><tr><th>Engine ID</th><th>Current cycle</th><th>Predicted RUL (cycles) <span className="sort-arrow">↑</span></th><th>Priority</th><th>Suggested next step</th><th>Prediction status</th><th>Details</th></tr></thead>
            {state.status === 'ready' && state.data.engines.length > 0 && <tbody>{state.data.engines.map((engine) => <tr key={engine.engine_id}>
              <th scope="row"><Link className="engine-id-link" to={`/engines/${encodeURIComponent(engine.engine_id)}?critical_max_cycles=${thresholds.critical}&attention_max_cycles=${thresholds.attention}`}>{engine.engine_id}</Link></th>
              <td>{engine.current_cycle ?? '—'}</td>
              <td className="rul-cell">{engine.predicted_rul_cycles === null ? '—' : engine.predicted_rul_cycles.toFixed(1)}</td>
              <td><RiskBadge priority={engine.priority} /></td>
              <td>{engine.suggested_next_step ?? '—'}</td>
              <td>{engine.prediction_status === 'available' ? <span className="status-text status-text--available"><i />Available</span> : <span className="status-text">{engine.prediction_status}</span>}</td>
              <td><Link className="text-link" to={`/engines/${encodeURIComponent(engine.engine_id)}?critical_max_cycles=${thresholds.critical}&attention_max_cycles=${thresholds.attention}`}>View details <Icon name="arrow" size={14} /></Link></td>
            </tr>)}</tbody>}
          </table>
          {state.status === 'loading' && <LoadingRows rows={PAGE_SIZE} />}
          {state.status === 'error' && <StateNotice state={state} onRetry={retry} className="table-state" />}
          {state.status === 'ready' && state.data.engines.length === 0 && <StateNotice state={state} emptyTitle={search || priority !== 'all' ? 'No engines match these filters' : 'No engine predictions available'} emptyMessage={search || priority !== 'all' ? 'Clear the search or choose another priority band.' : 'Engine records will appear when the backend provides prediction results.'} className="table-state" />}
        </div>

        <div className="table-footer">
          <span>{data ? `Showing ${data.engines.length ? (data.page - 1) * data.page_size + 1 : 0}–${(data.page - 1) * data.page_size + data.engines.length} of ${data.matched_engines} matching engines` : 'Waiting for engine data'}</span>
          <div className="pagination" aria-label="Table pagination">
            <button type="button" disabled={!data || data.page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button>
            <span>{data ? `${data.page} / ${Math.max(data.total_pages, 1)}` : '—'}</span>
            <button type="button" disabled={!data || data.page >= data.total_pages} onClick={() => setPage((value) => Math.min(data?.total_pages ?? 1, value + 1))}>Next <Icon name="arrow" size={14} /></button>
          </div>
        </div>
      </Panel>

      <Panel title="Understand these results" subtitle="Keep model estimates, configured planning rules, and benchmark labels separate when reading the dashboard." className="understand-results-panel" >
        <div className="understand-results-grid" id="understand-results">
          <article><DataLegendItem title="Predicted RUL" type="model">Estimated remaining operating cycles at the engine’s last observed point. Outputs are clipped to the 0–125 cycle training range; this is not a failure probability.</DataLegendItem></article>
          <article><DataLegendItem title="Priority bands" type="planning">Critical and attention labels follow the thresholds you configure above. They are planning rules for this demo, not certified safety limits.</DataLegendItem></article>
          <article><DataLegendItem title="Official RUL" type="evaluation">Ground-truth remaining life is reserved for evaluation mode. It is not used in fleet planning predictions.</DataLegendItem></article>
        </div>
      </Panel>

      <footer className="page-footer"><span>Predictions support research and planning only · NASA C-MAPSS FD001 simulated data · RUL predictions are clipped to 0–125 cycles.</span><a href="#main-content">Back to top</a></footer>
    </div>
  )
}

function DataLegendItem({ title, type, children }: { title: string; type: 'model' | 'planning' | 'evaluation'; children: string }) {
  return <><span className={`data-label data-label--${type}`}><span className="label-dot" />{type === 'model' ? 'Model Output' : type === 'planning' ? 'Planning Rule' : 'Evaluation-Only'}</span><h3>{title}</h3><p>{children}</p></>
}

export function RiskBadge({ priority }: { priority: RiskPriority }) {
  const label = priority === 'critical' ? 'Critical' : priority === 'attention' ? 'Attention' : priority === 'healthy' ? 'Healthy' : 'Unavailable'
  return <span className={`risk-badge risk-badge--${priority}`}><i />{label}</span>
}
