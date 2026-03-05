import { useState, useEffect } from 'react'
import type { ChannelStatus } from '../../shared/types.js'
import type { IpcEvent } from '../../shared/ipc-protocol.js'

export function useChannels() {
  const [channels, setChannels] = useState<ChannelStatus[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    window.easyclaw?.channels
      .status()
      .then((res) => {
        if (res.ok) {
          setChannels(res.data as ChannelStatus[])
        }
        setLoading(false)
      })
      .catch(() => setLoading(false))

    const handler = (event: IpcEvent) => {
      if (event.event === 'channels:status-changed') {
        setChannels(event.channels)
      }
    }

    window.easyclaw?.onEvent(handler)
    return () => {
      window.easyclaw?.offEvent(handler)
    }
  }, [])

  return { channels, loading }
}
