import { useRef, useState } from 'react'
import type { DragEvent } from 'react'
import { Link } from 'react-router'
import { downloadReservedTestCaseSample, postTestCaseFile, type UploadPredictionResponse } from '../api/client'
import { DataLabel, DataLegend, MetricCard, PageHeading, Panel, ResearchBanner } from '../components/Ui'
import { useActiveDataset } from '../state/ActiveDatasetContext'

const TEMPLATE_HEADER = 'unit,cycle,op1,op2,op3,' + Array.from({ length: 21 }, (_, i) => `s${i + 1}`).join(',')
const TEMPLATE_ROW = '1,1,-0.0007,-0.0004,100.0,518.67,641.82,1589.70,1400.60,14.62,21.61,554.36,2388.06,9046.19,1.30,47.47,521.66,2388.02,8138.62,8.4195,0.03,392,2388,100.00,39.06,23.4190'

const priorityStyle: Record<string, { background: string; color: string; label: string }> = {
  critical: { background: '#fde8e8', color: '#9b1c1c', label: 'Critical' },
  attention: { background: '#fef3c7', color: '#92400e', label: 'Attention' },
  healthy: { background: '#dcfce7', color: '#166534', label: 'Healthy' },
}

function downloadTemplate() {
  const blob = new Blob([`${TEMPLATE_HEADER}\n${TEMPLATE_ROW}\n`], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'aeris-fd001-template.csv'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function YourFileAnalysisPage() {
  const { activeDataset, activateUploadedDataset } = useActiveDataset()
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)
  const [critical, setCritical] = useState('15')
  const [attention, setAttention] = useState('30')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<UploadPredictionResponse | null>(null)
  const [hideActiveResult, setHideActiveResult] = useState(false)

  function chooseFile(candidate: File | undefined) {
    if (!candidate) return
    const name = candidate.name.toLowerCase()
    if (!name.endsWith('.csv') && !name.endsWith('.txt')) {
      setError('Only CSV or TXT files are accepted.')
      return
    }
    setError(null)
    setResult(null)
    setHideActiveResult(true)
    setFile(candidate)
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDragging(false)
    chooseFile(event.dataTransfer.files?.[0])
  }

  async function runAnalysis() {
    if (!file) {
      setError('Choose a file first.')
      return
    }
    const criticalValue = Number(critical)
    const attentionValue = Number(attention)
    if (!Number.isInteger(criticalValue) || !Number.isInteger(attentionValue) || criticalValue < 1 || criticalValue > 124 || attentionValue < 2 || attentionValue > 125) {
      setError('Critical band must be 1–124 and attention threshold 2–125 (whole cycles).')
      return
    }
    if (criticalValue >= attentionValue) {
      setError('The attention threshold must be greater than the critical band.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const uploaded = await postTestCaseFile(file, criticalValue, attentionValue)
      setResult(uploaded)
      setHideActiveResult(false)
      activateUploadedDataset(uploaded)
    } catch (caught) {
      setResult(null)
      setError(caught instanceof Error ? caught.message : 'The analysis failed.')
    } finally {
      setLoading(false)
    }
  }

  const visibleResult = result ?? (hideActiveResult ? null : activeDataset?.response ?? null)
  const needsAttention = visibleResult ? visibleResult.distribution.critical + visibleResult.distribution.attention : null

  async function downloadReservedSample() {
    setError(null)
    try {
      await downloadReservedTestCaseSample()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The reserved sample could not be downloaded.')
    }
  }

  return (
    <div className="page-stack">
      <PageHeading
        title="Your File Analysis"
        description="Upload engine sensor readings, analyze remaining useful life, and prioritize engines for inspection."
        badge={<DataLabel type={visibleResult ? 'model' : 'pending'} />}
      />
      {activeDataset && <div className="assumption-banner"><DataLabel type="model" /><span>Active dataset: {activeDataset.datasetName} · {activeDataset.engineCount} engines. Fleet Overview, Engine Details, and Cost Comparison use this dataset until it is cleared.</span></div>}
      <ResearchBanner compact />
      <DataLegend />

      <div className="metric-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16, margin: '16px 0' }}>
        <MetricCard label="Total engines" value={visibleResult ? visibleResult.engine_count : null} helper="Engine count from the uploaded sensor readings" provenance={visibleResult ? 'model' : 'pending'} />
        <MetricCard label="Engines requiring attention" value={needsAttention} helper={`Planning Rule: predicted RUL ≤ ${visibleResult?.attention_max_cycles ?? attention} cycles`} provenance={visibleResult ? 'planning' : 'pending'} />
        <MetricCard label="Model predictions available" value={visibleResult ? `${visibleResult.engine_count} / ${visibleResult.engine_count}` : null} helper={visibleResult ? `${visibleResult.row_count} sensor rows analysed` : 'Upload readings and run analysis'} provenance={visibleResult ? 'model' : 'pending'} />
      </div>

      <Panel title="Upload sensor data" subtitle="Upload turbofan sensor readings to compute Remaining Useful Life (RUL) across the fleet." label={file ? 'model' : 'pending'} action={<span className="eyebrow">SCHEMA: FD001</span>}>
        <div
          onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          style={{ border: `2px dashed ${dragging ? '#0f766e' : '#a9bde0'}`, background: dragging ? '#e6f4f1' : '#eef4ff', borderRadius: 10, padding: '40px 16px', textAlign: 'center' }}
        >
          <input ref={inputRef} type="file" accept=".csv,.txt,text/plain,text/csv" hidden onChange={(event) => { chooseFile(event.target.files?.[0]); event.target.value = '' }} />
          <p style={{ fontSize: 18, margin: 0 }}>
            <strong>Drag a file here or </strong>
            <button type="button" onClick={() => inputRef.current?.click()} style={{ background: 'none', border: 'none', padding: 0, font: 'inherit', fontWeight: 700, textDecoration: 'underline', cursor: 'pointer', color: 'inherit' }}>Browse</button>
          </p>
          <p style={{ margin: '6px 0 16px' }}>Accepted formats: CSV, TXT</p>
          {file && <p style={{ margin: '0 0 16px', fontWeight: 600 }}>Selected: {file.name} ({Math.max(1, Math.round(file.size / 1024))} KB)</p>}
          <div style={{ background: '#fff', display: 'inline-block', maxWidth: 560, padding: '10px 14px', borderRadius: 6, textAlign: 'left', fontSize: 14 }}>
            <strong>Expected format:</strong> one row per engine and operating cycle. Columns: engine ID, cycle, 3 operating settings, 21 sensor readings (NASA C-MAPSS layout). A header row is optional.
          </div>
          <div style={{ marginTop: 14 }}>
            <button type="button" onClick={downloadTemplate} style={{ background: 'none', border: 'none', cursor: 'pointer', font: 'inherit', textDecoration: 'underline' }}>Download template file</button>
            <span aria-hidden="true"> · </span>
            <button type="button" onClick={downloadReservedSample} style={{ background: 'none', border: 'none', cursor: 'pointer', font: 'inherit', textDecoration: 'underline' }}>Download reserved 20-engine test case</button>
          </div>
        </div>
      </Panel>

      <Panel title="Planning configuration" label="planning">
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label style={{ display: 'grid', gap: 4 }}>
            <span>Critical band (≤ cycles) *</span>
            <input type="number" min={1} max={124} value={critical} onChange={(event) => setCritical(event.target.value)} style={{ padding: 10, minWidth: 180 }} />
          </label>
          <label style={{ display: 'grid', gap: 4 }}>
            <span>RUL attention threshold (cycles) *</span>
            <input type="number" min={2} max={125} value={attention} onChange={(event) => setAttention(event.target.value)} style={{ padding: 10, minWidth: 180 }} />
          </label>
          <button className="button button--primary" type="button" onClick={runAnalysis} disabled={loading || !file}>
            {loading ? 'Analysing…' : 'Run Analysis'}
          </button>
        </div>
      </Panel>

      {error && (
        <div className="state-notice state-notice--error" role="alert" style={{ marginTop: 16 }}>
          <div><strong>Could not analyse the file</strong><span>{error}</span></div>
        </div>
      )}

      {visibleResult && (
        <Panel title="Fleet RUL results" subtitle={`${visibleResult.engine_count} engines · most urgent first`} label="model">
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
            <Link className="button button--secondary" to="/fleet">Open this dataset in Fleet Overview</Link>
            <Link className="button button--secondary" to="/costs">Compare scenario costs for this dataset</Link>
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
            {(['critical', 'attention', 'healthy'] as const).map((key) => (
              <span key={key} style={{ ...priorityStyle[key], padding: '4px 10px', borderRadius: 999, fontSize: 13, fontWeight: 600 }}>
                {priorityStyle[key].label}: {visibleResult.distribution[key]}
              </span>
            ))}
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
              <thead>
                <tr style={{ textAlign: 'left', borderBottom: '1px solid #d6dbe4' }}>
                  <th style={{ padding: 8 }}>Engine</th>
                  <th style={{ padding: 8 }}>Current cycle</th>
                  <th style={{ padding: 8 }}>Predicted RUL (cycles)</th>
                  <th style={{ padding: 8 }}>Priority</th>
                  <th style={{ padding: 8 }}>Suggested next step</th>
                </tr>
              </thead>
              <tbody>
                {visibleResult.engines.map((engine) => (
                  <tr key={engine.engine_id} style={{ borderBottom: '1px solid #eef0f4' }}>
                    <td style={{ padding: 8, fontWeight: 600 }}>{engine.engine_id}</td>
                    <td style={{ padding: 8 }}>{engine.current_cycle}</td>
                    <td style={{ padding: 8 }}>{engine.predicted_rul_cycles.toFixed(1)}</td>
                    <td style={{ padding: 8 }}>
                      <span style={{ ...priorityStyle[engine.priority], padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 600 }}>{priorityStyle[engine.priority].label}</span>
                    </td>
                    <td style={{ padding: 8 }}>{engine.suggested_next_step}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p style={{ fontSize: 13, marginTop: 12 }}>{visibleResult.note}</p>
        </Panel>
      )}
    </div>
  )
}
