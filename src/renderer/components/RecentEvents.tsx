import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import type { IpcEvent } from '../../shared/ipc-protocol.js'
import { useUiPreferences } from '../ui/preferences.js'

interface DashboardEvent {
  id: number
  timestamp: Date
  type: string
  badge: string
  badgeColor: string
  description: string
}

const cardStyle: React.CSSProperties = {
  backgroundColor: 'var(--color-bg-elevated)',
  border: '1px solid var(--color-border-subtle)',
  borderRadius: '8px',
  padding: '16px 20px',
}

const titleStyle: React.CSSProperties = {
  color: 'var(--color-text-primary)',
  fontSize: '16px',
  fontWeight: 'bold',
  margin: '0 0 12px 0',
}

const listStyle: React.CSSProperties = {
  maxHeight: '300px',
  overflowY: 'auto',
  margin: 0,
  padding: 0,
  listStyle: 'none',
}

const eventRowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '10px',
  padding: '8px 0',
  borderBottom: '1px solid var(--color-border-subtle)',
}

const timestampStyle: React.CSSProperties = {
  color: 'var(--color-text-secondary)',
  fontSize: '12px',
  fontFamily: 'monospace',
  flexShrink: 0,
}

const descriptionStyle: React.CSSProperties = {
  color: 'var(--color-text-primary)',
  fontSize: '13px',
  flex: 1,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}

const MAX_EVENTS = 50

function makeBadgeStyle(color: string): React.CSSProperties {
  return {
    padding: '2px 8px',
    borderRadius: '10px',
    fontSize: '11px',
    fontWeight: 'bold',
    color: 'var(--color-text-primary)',
    backgroundColor: color,
    flexShrink: 0,
  }
}

function formatTime(date: Date): string {
  const h = String(date.getHours()).padStart(2, '0')
  const m = String(date.getMinutes()).padStart(2, '0')
  const s = String(date.getSeconds()).padStart(2, '0')
  return `${h}:${m}:${s}`
}

let eventIdCounter = 0

function mapEvent(event: IpcEvent): DashboardEvent | null {
  const id = ++eventIdCounter
  const timestamp = new Date()

  switch (event.event) {
    case 'gateway:status-changed':
      return {
        id,
        timestamp,
        type: event.event,
        badge: 'Status',
        badgeColor: 'var(--color-accent)',
        description: `Gateway status changed to ${event.status}`,
      }
    case 'gateway:crash':
      return {
        id,
        timestamp,
        type: event.event,
        badge: 'Crash',
        badgeColor: 'var(--color-danger)',
        description: `Gateway crashed with exit code ${event.exitCode}`,
      }
    case 'repair:started':
      return {
        id,
        timestamp,
        type: event.event,
        badge: 'Repair',
        badgeColor: 'var(--color-accent)',
        description: 'AI repair started',
      }
    case 'repair:result':
      return {
        id,
        timestamp,
        type: event.event,
        badge: 'Repair',
        badgeColor: event.result.success ? 'var(--color-success)' : 'var(--color-danger)',
        description: event.result.success
          ? 'AI repair completed successfully'
          : `AI repair failed: ${event.result.error ?? 'unknown error'}`,
      }
    case 'channels:status-changed':
      return {
        id,
        timestamp,
        type: event.event,
        badge: 'Channel',
        badgeColor: 'var(--color-accent)',
        description: `Channel status updated (${event.channels.length} channel${event.channels.length === 1 ? '' : 's'})`,
      }
    default:
      return null
  }
}

export function RecentEvents(): React.ReactElement {
  const { t } = useUiPreferences()
  const [events, setEvents] = useState<DashboardEvent[]>([])

  useEffect(() => {
    const handler = (event: IpcEvent) => {
      const mapped = mapEvent(event)
      if (mapped) {
        setEvents((prev) => [mapped, ...prev].slice(0, MAX_EVENTS))
      }
    }

    window.easyclaw?.onEvent(handler)
    return () => {
      window.easyclaw?.offEvent(handler)
    }
  }, [])

  return (
    <div style={cardStyle}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h3 style={titleStyle}>{t('events.title')}</h3>
        <Link
          to="/logs"
          style={{ color: 'var(--color-accent)', fontSize: '13px', textDecoration: 'none' }}
        >
          {t('events.viewAllLogs')}
        </Link>
      </div>

      {events.length === 0 ? (
        <p style={{ color: 'var(--color-text-secondary)', margin: 0, fontSize: '14px' }}>
          {t('events.none')}
        </p>
      ) : (
        <ul style={listStyle}>
          {events.map((evt) => (
            <li key={evt.id} style={eventRowStyle}>
              <span style={timestampStyle}>{formatTime(evt.timestamp)}</span>
              <span style={makeBadgeStyle(evt.badgeColor)}>{evt.badge}</span>
              <span style={descriptionStyle}>{evt.description}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
