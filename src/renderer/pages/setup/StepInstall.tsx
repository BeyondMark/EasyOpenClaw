import { useState, useEffect, useRef, useCallback } from 'react'
import type { IpcEvent } from '../../../shared/ipc-protocol.js'

interface StepInstallProps {
  openclawDetected: boolean
  onReady: (ready: boolean) => void
}

type InstallState = 'idle' | 'running' | 'success' | 'failed'

export default function StepInstall({
  openclawDetected,
  onReady,
}: StepInstallProps): React.ReactElement {
  const [state, setState] = useState<InstallState>(openclawDetected ? 'success' : 'idle')
  const [logs, setLogs] = useState<string[]>(
    openclawDetected ? ['OpenClaw already installed - skipping installation.'] : [],
  )
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const logEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (openclawDetected) {
      onReady(true)
    }
  }, [openclawDetected, onReady])

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [logs])

  useEffect(() => {
    const handler = (event: IpcEvent) => {
      if (event.event === 'gateway:log') {
        setLogs((prev) => [...prev, event.line])
      }
    }

    window.easyclaw?.onEvent(handler)
    return () => {
      window.easyclaw?.offEvent(handler)
    }
  }, [])

  const handleInstall = useCallback(async () => {
    setState('running')
    setLogs(['Starting OpenClaw installation...'])
    setErrorMessage(null)

    try {
      const res = await window.easyclaw.install.run()
      if (res.ok) {
        setState('success')
        setLogs((prev) => [...prev, '', 'Installation completed successfully.'])
        onReady(true)
      } else {
        setState('failed')
        const msg = 'error' in res ? res.error : 'Installation failed'
        setErrorMessage(msg)
        setLogs((prev) => [...prev, '', `Error: ${msg}`])
        onReady(false)
      }
    } catch {
      setState('failed')
      setErrorMessage('Installation process failed unexpectedly')
      setLogs((prev) => [...prev, '', 'Error: Installation process failed unexpectedly'])
      onReady(false)
    }
  }, [onReady])

  const stateColor =
    state === 'success' ? '#4CAF50' : state === 'failed' ? '#F44336' : '#e0e0e0'

  const stateLabel =
    state === 'idle'
      ? 'Ready to install'
      : state === 'running'
        ? 'Installing...'
        : state === 'success'
          ? 'Installation complete'
          : 'Installation failed'

  return (
    <div>
      <h2 style={{ color: '#fff', margin: '0 0 8px', fontSize: '20px' }}>Install OpenClaw</h2>
      <p style={{ color: '#aaa', margin: '0 0 24px', fontSize: '14px' }}>
        Download and install OpenClaw framework
      </p>

      {/* Status indicator */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          marginBottom: '16px',
        }}
      >
        <div
          style={{
            width: '10px',
            height: '10px',
            borderRadius: '50%',
            backgroundColor: stateColor,
          }}
        />
        <span style={{ color: stateColor, fontSize: '14px' }}>{stateLabel}</span>
      </div>

      {/* Terminal output area */}
      <div
        style={{
          backgroundColor: '#0a0a1a',
          border: '1px solid #2a2a4a',
          borderRadius: '8px',
          padding: '16px',
          fontFamily: 'monospace',
          fontSize: '13px',
          lineHeight: '1.6',
          color: '#aaa',
          height: '260px',
          overflowY: 'auto',
          marginBottom: '20px',
        }}
      >
        {logs.length === 0 ? (
          <span style={{ color: '#888' }}>Waiting for installation to start...</span>
        ) : (
          logs.map((line, i) => (
            <div key={i} style={{ color: line.startsWith('Error:') ? '#F44336' : '#aaa' }}>
              {line}
            </div>
          ))
        )}
        <div ref={logEndRef} />
      </div>

      {/* Error message */}
      {errorMessage && (
        <div
          style={{
            backgroundColor: 'rgba(244, 67, 54, 0.1)',
            border: '1px solid #F44336',
            borderRadius: '8px',
            padding: '12px 16px',
            marginBottom: '16px',
            color: '#F44336',
            fontSize: '14px',
          }}
        >
          {errorMessage}
        </div>
      )}

      {/* Actions */}
      <div style={{ display: 'flex', gap: '12px' }}>
        {state !== 'success' && (
          <button
            onClick={() => void handleInstall()}
            disabled={state === 'running'}
            style={{
              padding: '10px 20px',
              backgroundColor: state === 'running' ? '#2a2a4a' : '#4A90D9',
              color: '#fff',
              border: 'none',
              borderRadius: '6px',
              cursor: state === 'running' ? 'not-allowed' : 'pointer',
              opacity: state === 'running' ? 0.5 : 1,
              fontSize: '14px',
            }}
          >
            {state === 'failed' ? 'Retry Installation' : 'Install OpenClaw'}
          </button>
        )}

        {openclawDetected && state !== 'success' && (
          <button
            onClick={() => {
              setState('success')
              setLogs(['Skipped - using existing OpenClaw installation.'])
              onReady(true)
            }}
            disabled={state === 'running'}
            style={{
              padding: '10px 20px',
              backgroundColor: '#2a2a4a',
              color: '#e0e0e0',
              border: 'none',
              borderRadius: '6px',
              cursor: state === 'running' ? 'not-allowed' : 'pointer',
              opacity: state === 'running' ? 0.5 : 1,
              fontSize: '14px',
            }}
          >
            Skip
          </button>
        )}
      </div>
    </div>
  )
}
