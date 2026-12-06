import type { ReactNode } from 'react'
import type { ResourceState } from '../hooks/useApiResource'
import { Icon, type IconName } from './Icon'

export type Provenance = 'model' | 'planning' | 'evaluation' | 'scenario' | 'pending'

const provenanceText: Record<Provenance, string> = {
  model: 'Model Output',
  planning: 'Planning Rule',
  evaluation: 'Evaluation-Only',
  scenario: 'Scenario Assumption',
  pending: 'Unavailable / Pending',
}

export function DataLabel({ type }: { type: Provenance }) {
  return <span className={`data-label data-label--${type}`}><span className="label-dot" />{provenanceText[type]}</span>
}

export function ResearchBanner({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`research-banner${compact ? ' research-banner--compact' : ''}`}>
      <span className="research-icon" aria-hidden="true">⚗</span>
      <div><strong>Research prototype</strong><span>NASA C-MAPSS FD001 simulated benchmark data. This dashboard is not connected to live aircraft telemetry and is not a certified maintenance system.</span></div>
    </div>
  )
}

export function DataLegend() {
  return (
    <div className="data-legend">
      <span className="eyebrow">DATA LABELS</span>
      <DataLabel type="model" /><DataLabel type="planning" /><DataLabel type="evaluation" /><DataLabel type="scenario" /><DataLabel type="pending" />
    </div>
  )
}

export function PageHeading({ title, description, action, badge }: { title: string; description: string; action?: ReactNode; badge?: ReactNode }) {
  return (
    <div className="page-heading">
      <div><div className="heading-title-row"><h1>{title}</h1>{badge}</div><p>{description}</p></div>
      {action && <div className="page-heading-action">{action}</div>}
    </div>
  )
}

export function Panel({ title, subtitle, label, action, className = '', children }: { title?: string; subtitle?: string; label?: Provenance; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`panel ${className}`}>
      {(title || action || label) && <div className="panel-heading">
        <div className="panel-title-wrap">{title && <h2>{title}</h2>}{subtitle && <p>{subtitle}</p>}{label && <DataLabel type={label} />}</div>
        {action && <div className="panel-action">{action}</div>}
      </div>}
      {children}
    </section>
  )
}

export function MetricCard({ label, value, unit, helper, provenance = 'model', icon, helpText }: { label: string; value: string | number | null; unit?: string; helper?: string; provenance?: Provenance; icon?: IconName; helpText?: ReactNode }) {
  return (
    <article className="metric-card">
      <div className="metric-card-top"><span>{label}</span>{helpText && <InfoTip title={label}>{helpText}</InfoTip>}{icon && <span className="metric-icon"><Icon name={icon} size={17} /></span>}</div>
      <div className="metric-value">{value ?? '—'}{unit && value !== null && <small>{unit}</small>}</div>
      {helper && <p className="metric-helper">{helper}</p>}
      <DataLabel type={provenance} />
    </article>
  )
}

export function StateNotice({ state, emptyTitle, emptyMessage, onRetry, className = '' }: { state: ResourceState<unknown>; emptyTitle?: string; emptyMessage?: string; onRetry?: () => void; className?: string }) {
  if (state.status === 'ready') return <div className={`empty-state ${className}`}><span className="empty-state-icon"><Icon name="search" size={20} /></span><strong>{emptyTitle ?? 'No results to show'}</strong><span>{emptyMessage ?? 'No records match the current filters.'}</span></div>
  if (state.status === 'loading') return <div className={`state-notice state-notice--loading ${className}`} role="status"><span className="spinner" /><span>Loading project data…</span></div>
  return (
    <div className={`state-notice state-notice--error ${className}`} role="alert">
      <span className="state-notice-icon"><Icon name="alert" size={18} /></span>
      <div><strong>Data service unavailable</strong><span>{state.message}</span></div>
      {onRetry && <button className="icon-button retry-button" type="button" onClick={onRetry} aria-label="Retry loading data"><Icon name="refresh" size={16} /></button>}
    </div>
  )
}

export function InfoTip({ title, children }: { title: string; children: ReactNode }) {
  return <details className="info-tip"><summary aria-label={`About ${title}`} title={`About ${title}`}><Icon name="info" size={15} /></summary><div className="info-tip-content"><strong>{title}</strong><p>{children}</p></div></details>
}

export function LoadingRows({ rows = 5 }: { rows?: number }) {
  return <div className="table-skeleton" aria-label="Loading rows">{Array.from({ length: rows }, (_, index) => <span key={index} />)}</div>
}
