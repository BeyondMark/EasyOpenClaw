import { useState, useEffect, useCallback } from 'react'

export function useConfig(path?: string) {
  const [data, setData] = useState<unknown>(null)
  const [version, setVersion] = useState<number>(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchConfig = useCallback(async () => {
    setLoading(true)
    try {
      const res = await window.easyclaw?.config.get(path)
      if (res?.ok) {
        const config = res.data as { _version: number; [key: string]: unknown }
        setData(config)
        setVersion(config._version || 0)
        setError(null)
      } else if (res) {
        setError(res.error)
      }
    } catch (e) {
      setError(String(e))
    }
    setLoading(false)
  }, [path])

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const res = await window.easyclaw?.config.get(path)
        if (cancelled) return
        if (res?.ok) {
          const config = res.data as { _version: number; [key: string]: unknown }
          setData(config)
          setVersion(config._version || 0)
          setError(null)
        } else if (res) {
          setError(res.error)
        }
      } catch (e) {
        if (!cancelled) setError(String(e))
      }
      if (!cancelled) setLoading(false)
    }

    load()
    return () => {
      cancelled = true
    }
  }, [path])

  const update = useCallback(
    async (updatePath: string, value: unknown) => {
      const res = await window.easyclaw?.config.set(updatePath, value, version)
      if (res?.ok) {
        await fetchConfig()
        return true
      }
      return false
    },
    [version, fetchConfig],
  )

  return { data, version, loading, error, refetch: fetchConfig, update }
}
