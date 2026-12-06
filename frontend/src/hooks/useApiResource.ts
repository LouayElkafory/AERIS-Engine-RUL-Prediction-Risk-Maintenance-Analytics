import { useEffect, useRef, useState } from 'react'

export type ResourceState<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: T }

export function useApiResource<T>(key: string, loader: (signal: AbortSignal) => Promise<T>) {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<ResourceState<T>>({ status: 'loading' })
  const loaderRef = useRef(loader)
  loaderRef.current = loader

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    setState({ status: 'loading' })

    loaderRef.current(controller.signal)
      .then((data) => {
        if (active) setState({ status: 'ready', data })
      })
      .catch((error: unknown) => {
        if (!active || (error instanceof DOMException && error.name === 'AbortError')) return
        setState({
          status: 'error',
          message: error instanceof Error ? error.message : 'An unexpected API error occurred.',
        })
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [key, attempt])

  return { state, retry: () => setAttempt((value) => value + 1) }
}
