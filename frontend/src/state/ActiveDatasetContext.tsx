import { createContext, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react'
import { getUploadedTestCase, type UploadPredictionResponse } from '../api/client'

const STORAGE_KEY = 'aeris.active-uploaded-dataset.v1'

export interface ActiveDataset {
  datasetId: string
  datasetName: string
  engineCount: number
  rowCount: number
  criticalMaxCycles: number
  attentionMaxCycles: number
  response: UploadPredictionResponse | null
}

interface ActiveDatasetContextValue {
  activeDataset: ActiveDataset | null
  activateUploadedDataset: (response: UploadPredictionResponse) => void
  clearActiveDataset: () => void
}

const ActiveDatasetContext = createContext<ActiveDatasetContextValue | null>(null)

function readStoredDataset(): Omit<ActiveDataset, 'response'> | null {
  try {
    const value = sessionStorage.getItem(STORAGE_KEY)
    if (!value) return null
    const parsed = JSON.parse(value) as Omit<ActiveDataset, 'response'>
    if (typeof parsed.datasetId !== 'string' || !parsed.datasetId) return null
    return parsed
  } catch {
    return null
  }
}

export function ActiveDatasetProvider({ children }: PropsWithChildren) {
  const [activeDataset, setActiveDataset] = useState<ActiveDataset | null>(() => {
    const saved = readStoredDataset()
    return saved ? { ...saved, response: null } : null
  })

  useEffect(() => {
    if (!activeDataset || activeDataset.response) return
    const datasetId = activeDataset.datasetId
    const controller = new AbortController()
    getUploadedTestCase(datasetId, controller.signal)
      .then((response) => {
        setActiveDataset((current) => current?.datasetId === datasetId ? { ...current, response } : current)
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        setActiveDataset((current) => {
          if (current?.datasetId !== datasetId) return current
          try { sessionStorage.removeItem(STORAGE_KEY) } catch { /* Storage can be unavailable in private contexts. */ }
          return null
        })
      })
    return () => controller.abort()
  }, [activeDataset?.datasetId, activeDataset?.response])

  function activateUploadedDataset(response: UploadPredictionResponse) {
    const next: ActiveDataset = {
      datasetId: response.dataset_id,
      datasetName: response.dataset_name,
      engineCount: response.engine_count,
      rowCount: response.row_count,
      criticalMaxCycles: response.critical_max_cycles,
      attentionMaxCycles: response.attention_max_cycles,
      response,
    }
    setActiveDataset(next)
    try {
      const metadata = {
        datasetId: next.datasetId,
        datasetName: next.datasetName,
        engineCount: next.engineCount,
        rowCount: next.rowCount,
        criticalMaxCycles: next.criticalMaxCycles,
        attentionMaxCycles: next.attentionMaxCycles,
      }
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(metadata))
    } catch {
      // Keep the dataset active for the current tab when storage is unavailable.
    }
  }

  function clearActiveDataset() {
    setActiveDataset(null)
    try { sessionStorage.removeItem(STORAGE_KEY) } catch { /* Storage can be unavailable in private contexts. */ }
  }

  const value = useMemo(() => ({ activeDataset, activateUploadedDataset, clearActiveDataset }), [activeDataset])
  return <ActiveDatasetContext.Provider value={value}>{children}</ActiveDatasetContext.Provider>
}

export function useActiveDataset() {
  const value = useContext(ActiveDatasetContext)
  if (!value) throw new Error('useActiveDataset must be used inside ActiveDatasetProvider.')
  return value
}
