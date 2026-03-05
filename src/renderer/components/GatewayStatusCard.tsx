import { Link } from 'react-router-dom'
import type { GatewayStatus, GatewayStatusDetail } from '../../shared/types.js'
import { useGatewayStatus } from '../hooks/useGatewayStatus.js'

const headerColors: Record<GatewayStatus, string> = {
  stopped: '#666',
  starting: '#4A90D9',
  running: '#4CAF50',
  unhealthy: '#FFC107',
  stopping: '#4A90D9',
  crashed: '#F44336',
  repairing: '#4A90D9',
  failed: '#F44336',
}

const cardStyle: React.CSSProperties = {
  backgroundColor: '#1a1a2e',
  border: '1px solid #2a2a4a',
  borderRadius: '8px',
  overflow: 'hidden',
}

const headerStyle: React.CSSProperties = {
  padding: '12px 20px',
  fontWeight: 'bold',
  fontSize: '14px',
  color: '#fff',
}

const bodyStyle: React.CSSProperties = {
  padding: '16px 20px',
}

const primaryButtonStyle: React.CSSProperties = {
  backgroundColor: '#4A90D9',
  color: '#fff',
  border: 'none',
  padding: '8px 16px',
  borderRadius: '6px',
  cursor: 'pointer',
  fontSize: '14px',
}

const secondaryButtonStyle: React.CSSProperties = {
  backgroundColor: '#2a2a4a',
  color: '#fff',
  border: 'none',
  padding: '8px 16px',
  borderRadius: '6px',
  cursor: 'pointer',
  fontSize: '14px',
}

const dangerButtonStyle: React.CSSProperties = {
  backgroundColor: '#F44336',
  color: '#fff',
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
  color: '#aaa',
  fontSize: '12px',
}

const infoValueStyle: React.CSSProperties = {
  color: '#e0e0e0',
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
): React.ReactElement {
  switch (status) {
    case 'stopped':
      return (
        <div>
          <p style={{ color: '#aaa', margin: 0 }}>Gateway is not running</p>
          <div style={buttonRowStyle}>
            <button
              type="button"
              style={primaryButtonStyle}
              onClick={() => window.easyclaw.gateway.start()}
            >
              Start
            </button>
          </div>
        </div>
      )

    case 'starting':
      return (
        <div>
          <p style={{ color: '#4A90D9', margin: 0 }}>Starting...</p>
        </div>
      )

    case 'running':
      return (
        <div>
          <div style={infoRowStyle}>
            <div>
              <div style={infoLabelStyle}>PID</div>
              <div style={infoValueStyle}>{detail?.pid ?? '---'}</div>
            </div>
            <div>
              <div style={infoLabelStyle}>Port</div>
              <div style={infoValueStyle}>{detail?.port ?? '---'}</div>
            </div>
            <div>
              <div style={infoLabelStyle}>Uptime</div>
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
              Restart
            </button>
            <button
              type="button"
              style={dangerButtonStyle}
              onClick={() => window.easyclaw.gateway.stop()}
            >
              Stop
            </button>
          </div>
        </div>
      )

    case 'unhealthy':
      return (
        <div>
          <p style={{ color: '#FFC107', margin: 0 }}>
            Gateway is unhealthy and may not be responding correctly
          </p>
          <div style={buttonRowStyle}>
            <button
              type="button"
              style={primaryButtonStyle}
              onClick={() => window.easyclaw.gateway.restart()}
            >
              Restart
            </button>
          </div>
        </div>
      )

    case 'stopping':
      return (
        <div>
          <p style={{ color: '#4A90D9', margin: 0 }}>Stopping...</p>
        </div>
      )

    case 'crashed':
      return (
        <div>
          <p style={{ color: '#F44336', margin: 0 }}>
            Crashed
            {detail?.retryCount != null && ` (retry ${detail.retryCount})`}
            {detail?.retryIn != null && ` - retrying in ${detail.retryIn}s`}
          </p>
          <div style={buttonRowStyle}>
            <button
              type="button"
              style={primaryButtonStyle}
              onClick={() => window.easyclaw.gateway.start()}
            >
              Retry Now
            </button>
          </div>
        </div>
      )

    case 'repairing':
      return (
        <div>
          <p style={{ color: '#4A90D9', margin: 0 }}>AI Repair in progress...</p>
        </div>
      )

    case 'failed':
      return (
        <div>
          <p style={{ color: '#F44336', margin: 0 }}>
            {detail?.failureCategory && (
              <span style={{ fontWeight: 'bold' }}>{detail.failureCategory}: </span>
            )}
            {detail?.failureMessage ?? 'Gateway has failed'}
          </p>
          <div style={buttonRowStyle}>
            <button
              type="button"
              style={primaryButtonStyle}
              onClick={() => window.easyclaw.gateway.start()}
            >
              Retry
            </button>
            <button
              type="button"
              style={secondaryButtonStyle}
              onClick={() => window.easyclaw.gateway.repair()}
            >
              Let AI Try
            </button>
            <Link to="/logs" style={{ ...secondaryButtonStyle, textDecoration: 'none' }}>
              View Logs
            </Link>
          </div>
        </div>
      )
  }
}

export function GatewayStatusCard(): React.ReactElement {
  const { status, detail } = useGatewayStatus()

  return (
    <div style={cardStyle}>
      <div style={{ ...headerStyle, backgroundColor: headerColors[status] }}>
        Gateway
      </div>
      <div style={bodyStyle}>{renderContent(status, detail)}</div>
    </div>
  )
}
