import { useState, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { GatewayStatus, GatewayStatusDetail } from '../../shared/types.js'
import type { IpcResponse } from '../../shared/ipc-protocol.js'
import { useGatewayStatus } from '../hooks/useGatewayStatus.js'
import { useUiPreferences } from '../ui/preferences.js'
import { localizeIpcError } from '../utils/ipc-error.js'

const headerColors: Record<GatewayStatus, string> = {
  stopped: 'var(--color-text-disabled)',
  starting: 'var(--color-accent)',
  running: 'var(--color-success)',
  unhealthy: 'var(--color-warning)',
  stopping: 'var(--color-accent)',
  crashed: 'var(--color-danger)',
  repairing: 'var(--color-accent)',
  failed: 'var(--color-danger)',
}

const cardStyle: React.CSSProperties = {
  backgroundColor: 'var(--color-bg-elevated)',
  border: '1px solid var(--color-border-subtle)',
  borderRadius: '8px',
  overflow: 'hidden',
}

const headerStyle: React.CSSProperties = {
  padding: '12px 20px',
  fontWeight: 'bold',
  fontSize: '14px',
  color: 'var(--color-text-primary)',
}

const bodyStyle: React.CSSProperties = {
  padding: '16px 20px',
}

const primaryButtonStyle: React.CSSProperties = {
  backgroundColor: 'var(--color-accent)',
  color: 'var(--color-text-on-accent)',
  border: 'none',
  padding: '8px 16px',
  borderRadius: '6px',
  cursor: 'pointer',
  fontSize: '14px',
}

const secondaryButtonStyle: React.CSSProperties = {
  backgroundColor: 'var(--color-border-subtle)',
  color: 'var(--color-text-primary)',
  border: 'none',
  padding: '8px 16px',
  borderRadius: '6px',
  cursor: 'pointer',
  fontSize: '14px',
}

const dangerButtonStyle: React.CSSProperties = {
  backgroundColor: 'var(--color-danger)',
  color: 'var(--color-text-on-accent)',
  border: 'none',
  padding: '8px 16px',
  borderRadius: '6px',
  cursor: 'pointer',
  fontSize: '14px',
}

const disabledButtonStyle: React.CSSProperties = {
  opacity: 0.6,
  cursor: 'not-allowed',
}

const buttonRowStyle: React.CSSProperties = {
  display: 'flex',
  gap: '8px',
  marginTop: '12px',
}

const infoRowStyle: React.CSSProperties = {
  display: 'flex',
  gap: '24px',
  marginTop: '8px',
}

const infoLabelStyle: React.CSSProperties = {
  color: 'var(--color-text-secondary)',
  fontSize: '12px',
}

const infoValueStyle: React.CSSProperties = {
  color: 'var(--color-text-primary)',
  fontSize: '16px',
  fontWeight: 'bold',
}

const errorBarStyle: React.CSSProperties = {
  color: 'var(--color-danger)',
  fontSize: '13px',
  marginTop: '8px',
  padding: '8px 12px',
  backgroundColor: 'rgba(244,67,54,0.1)',
  borderRadius: '4px',
}

function formatUptime(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  return `${hours}h ${minutes}m ${seconds}s`
}

interface ActionButtonProps {
  label: string
  style: React.CSSProperties
  loading: boolean
  onClick: () => void
}

function ActionButton({ label, style, loading, onClick }: ActionButtonProps): React.ReactElement {
  return (
    <button
      type="button"
      style={loading ? { ...style, ...disabledButtonStyle } : style}
      onClick={onClick}
      disabled={loading}
    >
      {loading ? `${label}...` : label}
    </button>
  )
}

export function GatewayStatusCard(): React.ReactElement {
  const { status, detail } = useGatewayStatus()
  const { t } = useUiPreferences()
  const navigate = useNavigate()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleAction = useCallback(async (action: () => Promise<IpcResponse>) => {
    setLoading(true)
    setError(null)
    try {
      const result = await action()
      if (!result.ok) {
        if (result.code === 'DEPENDENCY_MISSING') {
          navigate('/setup')
          return
        }
        setError(localizeIpcError(result.code, result.error, t))
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [navigate, t])

  const onStart = useCallback(() => {
    return handleAction(() => window.easyclaw.lifecycle.start())
  }, [handleAction])
  const onStop = useCallback(() => handleAction(() => window.easyclaw.lifecycle.stop()), [handleAction])
  const onRestart = useCallback(() => handleAction(() => window.easyclaw.lifecycle.restart()), [handleAction])
  const onRepair = useCallback(() => handleAction(() => window.easyclaw.gateway.repair()), [handleAction])

  return (
    <div style={cardStyle}>
      <div style={{ ...headerStyle, backgroundColor: headerColors[status] }}>
        {t('gateway.title')}
      </div>
      <div style={bodyStyle}>
        {renderContent(status, detail, t, loading, onStart, onStop, onRestart, onRepair, navigate)}
        {error && <div style={errorBarStyle}>{error}</div>}
      </div>
    </div>
  )
}

function renderContent(
  status: GatewayStatus,
  detail: GatewayStatusDetail | null,
  t: (key: string, fallback?: string) => string,
  loading: boolean,
  onStart: () => void,
  onStop: () => void,
  onRestart: () => void,
  onRepair: () => void,
  navigate: (path: string) => void,
): React.ReactElement {
  switch (status) {
    case 'stopped':
      return (
        <div>
          <p style={{ color: 'var(--color-text-secondary)', margin: 0 }}>{t('gateway.stopped')}</p>
          <div style={buttonRowStyle}>
            <ActionButton label={t('gateway.button.start')} style={primaryButtonStyle} loading={loading} onClick={onStart} />
          </div>
        </div>
      )

    case 'starting':
      return (
        <div>
          <style>{`@keyframes gateway-spin { to { transform: rotate(360deg); } }`}</style>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span
              style={{
                display: 'inline-block',
                width: '16px',
                height: '16px',
                border: '2px solid var(--color-border-subtle)',
                borderTop: '2px solid var(--color-accent)',
                borderRadius: '50%',
                animation: 'gateway-spin 0.8s linear infinite',
              }}
            />
            <p style={{ color: 'var(--color-accent)', margin: 0 }}>{t('gateway.starting')}</p>
          </div>
        </div>
      )

    case 'running':
      return (
        <div>
          <div style={infoRowStyle}>
            <div>
              <div style={infoLabelStyle}>{t('gateway.label.pid')}</div>
              <div style={infoValueStyle}>{detail?.pid ?? '---'}</div>
            </div>
            <div>
              <div style={infoLabelStyle}>{t('gateway.label.port')}</div>
              <div style={infoValueStyle}>{detail?.port ?? '---'}</div>
            </div>
            <div>
              <div style={infoLabelStyle}>{t('gateway.label.uptime')}</div>
              <div style={infoValueStyle}>
                {detail?.uptime != null ? formatUptime(detail.uptime) : '---'}
              </div>
            </div>
          </div>
          <div style={buttonRowStyle}>
            <ActionButton label={t('gateway.button.restart')} style={primaryButtonStyle} loading={loading} onClick={onRestart} />
            <ActionButton label={t('gateway.button.stop')} style={dangerButtonStyle} loading={loading} onClick={onStop} />
          </div>
        </div>
      )

    case 'unhealthy':
      return (
        <div>
          <p style={{ color: 'var(--color-warning)', margin: 0 }}>
            {t('gateway.unhealthy')}
          </p>
          <div style={buttonRowStyle}>
            <ActionButton label={t('gateway.button.restart')} style={primaryButtonStyle} loading={loading} onClick={onRestart} />
          </div>
        </div>
      )

    case 'stopping':
      return (
        <div>
          <p style={{ color: 'var(--color-accent)', margin: 0 }}>{t('gateway.stopping')}</p>
        </div>
      )

    case 'crashed':
      return (
        <div>
          <p style={{ color: 'var(--color-danger)', margin: 0 }}>
            {t('gateway.crashed')}
            {detail?.retryCount != null && ` (retry ${detail.retryCount})`}
            {detail?.retryIn != null && ` - retrying in ${detail.retryIn}s`}
          </p>
          <div style={buttonRowStyle}>
            <ActionButton label={t('gateway.button.retryNow')} style={primaryButtonStyle} loading={loading} onClick={onStart} />
          </div>
        </div>
      )

    case 'repairing':
      return (
        <div>
          <p style={{ color: 'var(--color-accent)', margin: 0 }}>{t('gateway.repairing')}</p>
        </div>
      )

    case 'failed':
      if (detail?.failureCategory === 'dependency_missing') {
        return (
          <div>
            <p style={{ color: 'var(--color-danger)', margin: 0, fontWeight: 'bold' }}>
              {t('gateway.failed.dependencyMissing')}
            </p>
            <div style={buttonRowStyle}>
              <button
                type="button"
                style={primaryButtonStyle}
                onClick={() => navigate('/setup')}
              >
                {t('gateway.button.goSetup')}
              </button>
              <Link to="/logs" style={{ ...secondaryButtonStyle, textDecoration: 'none' }}>
                {t('gateway.button.viewLogs')}
              </Link>
            </div>
          </div>
        )
      }
      return (
        <div>
          <p style={{ color: 'var(--color-danger)', margin: 0 }}>
            {detail?.failureCategory && (
              <span style={{ fontWeight: 'bold' }}>{detail.failureCategory}: </span>
            )}
            {detail?.failureMessage ?? t('gateway.failed.default')}
          </p>
          <div style={buttonRowStyle}>
            <ActionButton label={t('gateway.button.retry')} style={primaryButtonStyle} loading={loading} onClick={onStart} />
            <ActionButton label={t('gateway.button.aiTry')} style={secondaryButtonStyle} loading={loading} onClick={onRepair} />
            <Link to="/logs" style={{ ...secondaryButtonStyle, textDecoration: 'none' }}>
              {t('gateway.button.viewLogs')}
            </Link>
          </div>
        </div>
      )
  }
}
