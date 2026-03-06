import { useState, useEffect, useCallback } from 'react'
import type { EnvironmentCheck } from '../../../shared/types.js'

interface StepEnvCheckProps {
  onReady: (ready: boolean) => void
  onEnvData: (data: EnvironmentCheck) => void
}

type CheckStatus = 'loading' | 'pass' | 'fail'

interface CheckItem {
  label: string
  status: CheckStatus
  detail: string
  action?: string
}

const LOADING_ITEMS: CheckItem[] = [
  { label: 'Node.js', status: 'loading', detail: 'Checking...' },
  { label: 'pnpm', status: 'loading', detail: 'Checking...' },
  { label: 'OpenClaw', status: 'loading', detail: 'Checking...' },
]

function buildCheckItems(env: EnvironmentCheck): CheckItem[] {
  const nodeItem: CheckItem = env.node.exists
    ? env.node.meetsMinimum
      ? { label: 'Node.js', status: 'pass', detail: `v${env.node.version}` }
      : {
          label: 'Node.js',
          status: 'fail',
          detail: `v${env.node.version} (requires >= 22)`,
          action: 'Upgrade',
        }
    : { label: 'Node.js', status: 'fail', detail: 'Not found', action: 'Install' }

  const pnpmItem: CheckItem = env.pnpm.exists
    ? { label: 'pnpm', status: 'pass', detail: `v${env.pnpm.version}` }
    : { label: 'pnpm', status: 'fail', detail: 'Not found', action: 'Install' }

  const openclawItem: CheckItem = env.openclaw.exists
    ? { label: 'OpenClaw', status: 'pass', detail: `v${env.openclaw.version}` }
    : { label: 'OpenClaw', status: 'fail', detail: 'Not installed' }

  return [nodeItem, pnpmItem, openclawItem]
}

export default function StepEnvCheck({
  onReady,
  onEnvData,
}: StepEnvCheckProps): React.ReactElement {
  const [items, setItems] = useState<CheckItem[]>(LOADING_ITEMS)
  const [openclawExists, setOpenclawExists] = useState(false)
  const [setupMode, setSetupMode] = useState<'import' | 'fresh' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [retryCount, setRetryCount] = useState(0)
  // Store fetched env in state so parent callbacks are called from a separate effect
  const [envResult, setEnvResult] = useState<EnvironmentCheck | null>(null)
  const [checkDone, setCheckDone] = useState(false)

  // Effect: fetch environment data from daemon
  useEffect(() => {
    let cancelled = false

    window.easyclaw.lifecycle
      .status()
      .then((res: { ok: boolean; data?: unknown; error?: string }) => {
        if (cancelled) return

        if (!res.ok) {
          setError('error' in res && res.error ? res.error : 'Environment check failed')
          setCheckDone(true)
          return
        }

        const env = res.data as EnvironmentCheck
        setItems(buildCheckItems(env))
        setOpenclawExists(env.openclaw.exists)
        setEnvResult(env)
        setCheckDone(true)
      })
      .catch(() => {
        if (cancelled) return
        setError('Failed to connect to daemon')
        setCheckDone(true)
      })

    return () => {
      cancelled = true
    }
  }, [retryCount])

  // Effect: notify parent when check results change
  useEffect(() => {
    if (!checkDone) return

    if (envResult) {
      onEnvData(envResult)
      const ready = envResult.node.exists && envResult.node.meetsMinimum && envResult.pnpm.exists
      onReady(ready)
    } else {
      onReady(false)
    }
  }, [checkDone, envResult, onReady, onEnvData])

  const handleRetry = useCallback(() => {
    // Reset state before triggering a new check
    setError(null)
    setItems(LOADING_ITEMS)
    setEnvResult(null)
    setCheckDone(false)
    setRetryCount((c) => c + 1)
  }, [])

  const statusIcon = (status: CheckStatus): React.ReactElement => {
    if (status === 'loading') {
      return (
        <span
          style={{
            display: 'inline-block',
            width: '20px',
            height: '20px',
            border: '2px solid var(--color-border-subtle)',
            borderTop: '2px solid var(--color-accent)',
            borderRadius: '50%',
            animation: 'spin 0.8s linear infinite',
          }}
        />
      )
    }
    if (status === 'pass') {
      return <span style={{ color: 'var(--color-success)', fontSize: '20px' }}>&#10003;</span>
    }
    return <span style={{ color: 'var(--color-danger)', fontSize: '20px' }}>&#10007;</span>
  }

  return (
    <div>
      {/* Inline keyframes for spinner */}
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>

      <h2 style={{ color: 'var(--color-text-primary)', margin: '0 0 8px', fontSize: '20px' }}>Environment Check</h2>
      <p style={{ color: 'var(--color-text-secondary)', margin: '0 0 24px', fontSize: '14px' }}>
        Verifying system requirements for OpenClaw
      </p>

      {error && (
        <div
          style={{
            backgroundColor: 'rgba(244, 67, 54, 0.1)',
            border: '1px solid var(--color-danger)',
            borderRadius: '8px',
            padding: '12px 16px',
            marginBottom: '16px',
            color: 'var(--color-danger)',
            fontSize: '14px',
          }}
        >
          {error}
          <button
            onClick={handleRetry}
            style={{
              marginLeft: '12px',
              padding: '4px 12px',
              backgroundColor: 'var(--color-border-subtle)',
              color: 'var(--color-text-primary)',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
              fontSize: '13px',
            }}
          >
            Retry
          </button>
        </div>
      )}

      <div
        style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '24px' }}
      >
        {items.map((item) => (
          <div
            key={item.label}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              backgroundColor: 'var(--color-bg-elevated)',
              border: '1px solid var(--color-border-subtle)',
              borderRadius: '8px',
              padding: '14px 16px',
            }}
          >
            <div style={{ width: '24px', textAlign: 'center', flexShrink: 0 }}>
              {statusIcon(item.status)}
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ color: 'var(--color-text-primary)', fontSize: '14px', fontWeight: 500 }}>{item.label}</div>
              <div style={{ color: 'var(--color-text-secondary)', fontSize: '13px', marginTop: '2px' }}>
                {item.detail}
              </div>
            </div>
            {item.action && (
              <span
                style={{
                  color: 'var(--color-warning)',
                  fontSize: '12px',
                  padding: '4px 10px',
                  backgroundColor: 'rgba(255, 193, 7, 0.1)',
                  borderRadius: '4px',
                }}
              >
                {item.action}
              </span>
            )}
          </div>
        ))}
      </div>

      {openclawExists && setupMode === null && (
        <div
          style={{
            backgroundColor: 'var(--color-bg-elevated)',
            border: '1px solid var(--color-border-subtle)',
            borderRadius: '8px',
            padding: '20px',
          }}
        >
          <p style={{ color: 'var(--color-text-primary)', margin: '0 0 16px', fontSize: '14px' }}>
            An existing OpenClaw installation was detected. How would you like to proceed?
          </p>
          <div style={{ display: 'flex', gap: '12px' }}>
            <button
              onClick={() => setSetupMode('import')}
              style={{
                padding: '10px 20px',
                backgroundColor: 'var(--color-accent)',
                color: 'var(--color-text-primary)',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
                fontSize: '14px',
              }}
            >
              Import Existing
            </button>
            <button
              onClick={() => setSetupMode('fresh')}
              style={{
                padding: '10px 20px',
                backgroundColor: 'var(--color-border-subtle)',
                color: 'var(--color-text-primary)',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
                fontSize: '14px',
              }}
            >
              Fresh Setup
            </button>
          </div>
        </div>
      )}

      {setupMode !== null && (
        <div
          style={{
            color: 'var(--color-success)',
            fontSize: '13px',
            marginTop: '8px',
          }}
        >
          Mode selected:{' '}
          {setupMode === 'import' ? 'Import existing installation' : 'Fresh setup'}
        </div>
      )}
    </div>
  )
}
