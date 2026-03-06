import { useState, useEffect } from 'react'
import type { GatewayStatus, GatewayStatusDetail } from '../../shared/types.js'
import type { IpcEvent } from '../../shared/ipc-protocol.js'

export function useGatewayStatus() {
  const [status, setStatus] = useState<GatewayStatus>('stopped')
  const [detail, setDetail] = useState<GatewayStatusDetail | null>(null)

  useEffect(() => {
    void window.easyclaw?.gateway
      .status()
      .then((res) => {
        if (res.ok) {
          const data = res.data as GatewayStatusDetail
          setStatus(data.status)
          setDetail(data)
        }
      })
      .catch(() => {})

    const handler = (event: IpcEvent) => {
      if (event.event === 'gateway:status-changed') {
        setStatus(event.status)
        setDetail(event.detail)
      }
    }

    window.easyclaw?.onEvent(handler)
    return () => {
      window.easyclaw?.offEvent(handler)
    }
  }, [])

  return { status, detail }
}
