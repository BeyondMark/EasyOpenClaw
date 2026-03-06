import { useState, useEffect, useCallback } from 'react'
import type { LifecycleStatusResponse, UninstallScope } from '../../daemon/lifecycle/types.js'

interface LifecycleProgress {
  operation: string
  stepId: string
  stepName: string
  stepIndex: number
  totalSteps: number
  status: 'running' | 'success' | 'skipped' | 'failed'
  message?: string
}

export function useLifecycle() {
  const [status, setStatus] = useState<LifecycleStatusResponse | null>(null)
  const [progress, setProgress] = useState<LifecycleProgress | null>(null)
  const [isOperating, setIsOperating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refreshStatus = useCallback(async () => {
    const res = await window.easyclaw.lifecycle.status()
    if (res.ok) setStatus(res.data as LifecycleStatusResponse)
  }, [])

  useEffect(() => {
    refreshStatus()

    const handler = (event: any) => {
      if (event.event === 'lifecycle:progress') {
        setProgress(event)
        setIsOperating(event.status === 'running')
        if (event.status === 'failed') {
          setError(event.message ?? 'Operation failed')
        }
        if (event.status !== 'running') refreshStatus()
      }
    }

    window.easyclaw.onEvent(handler)
    return () => window.easyclaw.offEvent(handler)
  }, [refreshStatus])

  /** Run a lifecycle operation with error handling */
  const runOperation = useCallback(async (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setError(null)
    setIsOperating(true)
    try {
      const res = await fn()
      if (!res.ok) {
        setError((res as { error?: string }).error ?? 'Operation failed')
        setIsOperating(false)
      }
      // If ok, isOperating will be reset by lifecycle:progress events
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setIsOperating(false)
    }
  }, [])

  const install = useCallback(
    () => runOperation(() => window.easyclaw.lifecycle.install()),
    [runOperation],
  )

  const uninstall = useCallback(
    (scope: UninstallScope) => runOperation(() => window.easyclaw.lifecycle.uninstall(scope)),
    [runOperation],
  )

  const start = useCallback(
    () => runOperation(() => window.easyclaw.lifecycle.start()),
    [runOperation],
  )

  const stop = useCallback(
    () => runOperation(() => window.easyclaw.lifecycle.stop()),
    [runOperation],
  )

  const upgrade = useCallback(
    () => runOperation(() => window.easyclaw.lifecycle.upgrade()),
    [runOperation],
  )

  const checkUpdate = useCallback(async () => {
    setError(null)
    try {
      const res = await window.easyclaw.lifecycle.checkUpdate()
      if (res.ok)
        return res.data as {
          hasUpdate: boolean
          currentVersion: string
          latestVersion: string
        }
      setError((res as { error?: string }).error ?? 'Check update failed')
      return null
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      return null
    }
  }, [])

  const clearError = useCallback(() => setError(null), [])

  return {
    status,
    progress,
    isOperating,
    error,
    clearError,
    install,
    uninstall,
    start,
    stop,
    upgrade,
    checkUpdate,
    refreshStatus,
  }
}
