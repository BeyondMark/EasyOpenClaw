import { Link } from 'react-router-dom'
import type { GatewayStatus, GatewayStatusDetail } from '../../shared/types.js'
import { useGatewayStatus } from '../hooks/useGatewayStatus.js'
import { useUiPreferences } from '../ui/preferences.js'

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

function formatUptime(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  return `${hours}h ${minutes}m ${seconds}s`
}

function renderContent(
  status: GatewayStatus,
  detail: GatewayStatusDetail | null,
  t: (key: string, fallback?: string) => string,
): React.ReactElement {
  switch (status) {
    case 'stopped':
      return (
        <div>
          <p style={{ color: 'var(--color-text-secondary)', margin: 0 }}>{t('gateway.stopped')}</p>
          <div style={buttonRowStyle}>
            <button
              type="button"
              style={primaryButtonStyle}
              onClick={() => window.easyclaw.gateway.start()}
            >
              {t('gateway.button.start')}
            </button>
          </div>
        </div>
      )

    case 'starting':
      return (
        <div>
          <p style={{ color: 'var(--color-accent)', margin: 0 }}>{t('gateway.starting')}</p>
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
            <button
              type="button"
              style={primaryButtonStyle}
              onClick={() => window.easyclaw.gateway.restart()}
            >
              {t('gateway.button.restart')}
            </button>
            <button
              type="button"
              style={dangerButtonStyle}
              onClick={() => window.easyclaw.gateway.stop()}
            >
              {t('gateway.button.stop')}
            </button>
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
            <button
              type="button"
              style={primaryButtonStyle}
              onClick={() => window.easyclaw.gateway.restart()}
            >
              {t('gateway.button.restart')}
            </button>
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
            <button
              type="button"
              style={primaryButtonStyle}
              onClick={() => window.easyclaw.gateway.start()}
            >
              {t('gateway.button.retryNow')}
            </button>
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
      return (
        <div>
          <p style={{ color: 'var(--color-danger)', margin: 0 }}>
            {detail?.failureCategory && (
              <span style={{ fontWeight: 'bold' }}>{detail.failureCategory}: </span>
            )}
            {detail?.failureMessage ?? t('gateway.failed.default')}
          </p>
          <div style={buttonRowStyle}>
            <button
              type="button"
              style={primaryButtonStyle}
              onClick={() => window.easyclaw.gateway.start()}
            >
              {t('gateway.button.retry')}
            </button>
            <button
              type="button"
              style={secondaryButtonStyle}
              onClick={() => window.easyclaw.gateway.repair()}
            >
              {t('gateway.button.aiTry')}
            </button>
            <Link to="/logs" style={{ ...secondaryButtonStyle, textDecoration: 'none' }}>
              {t('gateway.button.viewLogs')}
            </Link>
          </div>
        </div>
      )
  }
}

export function GatewayStatusCard(): React.ReactElement {
  const { status, detail } = useGatewayStatus()
  const { t } = useUiPreferences()

  return (
    <div style={cardStyle}>
      <div style={{ ...headerStyle, backgroundColor: headerColors[status] }}>
        {t('gateway.title')}
      </div>
      <div style={bodyStyle}>{renderContent(status, detail, t)}</div>
    </div>
  )
}
