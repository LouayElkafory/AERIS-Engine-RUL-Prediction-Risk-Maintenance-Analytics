import type {
  CostScenarioRequest,
  CostScenarioResponse,
  EngineDetails,
  FleetResponse,
  ModelPerformance,
} from '../types/api'

const API_BASE = (import.meta.env.VITE_API_BASE_URL || (import.meta.env.DEV ? 'http://localhost:8000/api/v1' : '/api/v1')).replace(/\/$/, '')

function apiErrorMessage(detail: unknown, fallback: string): string {
  if (typeof detail === 'object' && detail !== null && 'detail' in detail) {
    const apiDetail = (detail as { detail?: unknown }).detail
    if (typeof apiDetail === 'string') return apiDetail
    if (Array.isArray(apiDetail)) {
      const messages = apiDetail.map((issue) => {
        if (typeof issue !== 'object' || issue === null) return ''
        const entry = issue as { loc?: unknown[]; msg?: unknown }
        const field = Array.isArray(entry.loc) ? entry.loc.slice(1).join('.') : ''
        return typeof entry.msg === 'string' ? `${field ? `${field}: ` : ''}${entry.msg}` : ''
      }).filter(Boolean)
      if (messages.length) return messages.join(' ')
    }
  }
  return fallback
}

export class ApiError extends Error {
  readonly status: number | null
  readonly detail: unknown

  constructor(message: string, status: number | null = null, detail: unknown = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError(`Could not reach the API at ${API_BASE}. Start the backend or update VITE_API_BASE_URL.`)
  }

  if (!response.ok) {
    let detail: unknown
    let message = `The API returned ${response.status} ${response.statusText}.`
    try {
      detail = await response.json()
      if (typeof detail === 'object' && detail !== null && 'detail' in detail) {
        const apiDetail = (detail as { detail?: unknown }).detail
        message = typeof apiDetail === 'string' ? apiDetail : apiErrorMessage(detail, message)
      }
    } catch {
      // The server may return an empty or non-JSON error body.
    }
    throw new ApiError(message, response.status, detail)
  }

  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

function queryString(values: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams()
  Object.entries(values).forEach(([key, value]) => {
    if (value !== undefined && value !== '') params.set(key, String(value))
  })
  const result = params.toString()
  return result ? `?${result}` : ''
}

export interface FleetQuery {
  criticalMaxCycles: number
  attentionMaxCycles: number
  search: string
  priority: string
  page: number
  pageSize: number
  sort: string
}

export function getFleet(query: FleetQuery, signal?: AbortSignal, datasetId?: string): Promise<FleetResponse> {
  const suffix = queryString({
    critical_max_cycles: query.criticalMaxCycles,
    attention_max_cycles: query.attentionMaxCycles,
    search: query.search,
    priority: query.priority === 'all' ? undefined : query.priority,
    page: query.page,
    page_size: query.pageSize,
    sort: query.sort,
    dataset_id: datasetId,
  })
  return request<FleetResponse>(`/fleet${suffix}`, { signal })
}

export function getEngine(
  engineId: string,
  mode: 'planning' | 'evaluation',
  signal?: AbortSignal,
  criticalMaxCycles = 15,
  attentionMaxCycles = 30,
  datasetId?: string,
) {
  return request<EngineDetails>(`/engines/${encodeURIComponent(engineId)}${queryString({
    mode,
    critical_max_cycles: criticalMaxCycles,
    attention_max_cycles: attentionMaxCycles,
    dataset_id: datasetId,
  })}`, { signal })
}

export function postCostScenario(body: CostScenarioRequest, signal?: AbortSignal, datasetId?: string) {
  return request<CostScenarioResponse>(`/cost-scenarios${queryString({ dataset_id: datasetId })}`, {
    method: 'POST',
    body: JSON.stringify(body),
    signal,
  })
}

export function getModelPerformance(signal?: AbortSignal) {
  return request<ModelPerformance>('/model/performance', { signal })
}

export async function downloadModelPerformance(signal?: AbortSignal): Promise<void> {
  let response: Response
  try {
    response = await fetch(`${API_BASE}/model/performance/export`, { signal, headers: { Accept: 'text/csv' } })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError(`Could not reach the API at ${API_BASE}. Start the backend or update VITE_API_BASE_URL.`)
  }
  if (!response.ok) {
    let detail: unknown
    try { detail = await response.json() } catch { /* The server may return a non-JSON error body. */ }
    const fallback = `Metrics export failed with ${response.status} ${response.statusText}.`
    throw new ApiError(apiErrorMessage(detail, fallback), response.status, detail)
  }

  const blob = await response.blob()
  const objectUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = 'cmapss-fd001-model-performance.csv'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
}

export function getApiBaseUrl(): string {
  return API_BASE
}


export interface UploadedEngine {
  engine_id: string
  current_cycle: number
  cycles_uploaded: number
  predicted_rul_cycles: number
  priority: 'critical' | 'attention' | 'healthy'
  suggested_next_step: string
  prediction_status: string
}

export interface UploadPredictionResponse {
  status: string
  dataset_id: string
  dataset_name: string
  engine_count: number
  row_count: number
  critical_max_cycles: number
  attention_max_cycles: number
  distribution: { critical: number; attention: number; healthy: number }
  engines: UploadedEngine[]
  note: string
}

export async function postTestCaseFile(
  file: File,
  criticalMaxCycles: number,
  attentionMaxCycles: number,
  signal?: AbortSignal,
): Promise<UploadPredictionResponse> {
  const text = await file.text()
  return request<UploadPredictionResponse>(
    `/test-cases/predict${queryString({
      critical_max_cycles: criticalMaxCycles,
      attention_max_cycles: attentionMaxCycles,
    })}`,
    {
      method: 'POST',
      body: text,
      headers: { 'Content-Type': 'text/plain', 'X-Upload-Filename': file.name },
      signal,
    },
  )
}

export function getUploadedTestCase(datasetId: string, signal?: AbortSignal) {
  return request<UploadPredictionResponse>(`/test-cases/${encodeURIComponent(datasetId)}`, { signal })
}

export async function downloadReservedTestCaseSample(): Promise<void> {
  let response: Response
  try {
    response = await fetch(`${API_BASE}/test-cases/sample`, { headers: { Accept: 'text/csv' } })
  } catch {
    throw new ApiError(`Could not reach the API at ${API_BASE}. Start the backend or update VITE_API_BASE_URL.`)
  }
  if (!response.ok) {
    let detail: unknown
    try { detail = await response.json() } catch { /* The server may return a non-JSON error body. */ }
    throw new ApiError(apiErrorMessage(detail, `Test sample download failed with ${response.status} ${response.statusText}.`), response.status, detail)
  }
  const blob = await response.blob()
  const objectUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = 'fd001-reserved-20-engine-test-case.csv'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
}
