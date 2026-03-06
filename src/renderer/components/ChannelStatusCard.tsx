import { Link } from 'react-router-dom'
import { useChannels } from '../hooks/useChannels.js'
import { useUiPreferences } from '../ui/preferences.js'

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

const rowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: '8px 0',
  borderBottom: '1px solid var(--color-border-subtle)',
}

const platformEmojis: Record<string, string> = {
  whatsapp: '\uD83D\uDCAC',
  telegram: '\u2708\uFE0F',
  discord: '\uD83C\uDFAE',
  slack: '\uD83D\uDCBC',
  messenger: '\uD83D\uDCE8',
  wechat: '\uD83C\uDF0F',
  signal: '\uD83D\uDD12',
  line: '\uD83D\uDFE2',
  matrix: '\uD83D\uDD17',
}

function getRelativeTime(timestamp: number): string {
  const now = Date.now()
  const diff = Math.floor((now - timestamp) / 1000)

  if (diff < 60) return `${diff}s ago`
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  return `${Math.floor(diff / 86400)}d ago`
}

export function ChannelStatusCard(): React.ReactElement {
  const { t } = useUiPreferences()
  const { channels, loading } = useChannels()

  if (loading) {
    return (
      <div style={cardStyle}>
        <h3 style={titleStyle}>{t('channel.title')}</h3>
        <p style={{ color: 'var(--color-text-secondary)', margin: 0, fontSize: '14px' }}>
          {t('channel.loading')}
        </p>
      </div>
    )
  }

  return (
    <div style={cardStyle}>
      <h3 style={titleStyle}>{t('channel.title')}</h3>

      {channels.length === 0 ? (
        <div>
          <p style={{ color: 'var(--color-text-secondary)', margin: '0 0 8px 0', fontSize: '14px' }}>
            {t('channel.none')}
          </p>
          <Link
            to="/config/channels"
            style={{ color: 'var(--color-accent)', fontSize: '14px', textDecoration: 'none' }}
          >
            {t('channel.setup')}
          </Link>
        </div>
      ) : (
        <div>
          {channels.map((channel) => (
            <div key={channel.platform} style={rowStyle}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '16px' }}>
                  {platformEmojis[channel.platform] ?? '\uD83D\uDD0C'}
                </span>
                <span style={{ color: 'var(--color-text-primary)', fontSize: '14px' }}>
                  {channel.name ?? channel.platform}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <div
                    style={{
                      width: '10px',
                      height: '10px',
                      borderRadius: '50%',
                      backgroundColor: channel.connected ? 'var(--color-success)' : 'var(--color-danger)',
                    }}
                  />
                  <span
                    style={{
                      color: channel.connected ? 'var(--color-success)' : 'var(--color-danger)',
                      fontSize: '12px',
                    }}
                  >
                    {channel.connected ? t('channel.connected') : t('channel.disconnected')}
                  </span>
                </div>
                {channel.lastSeen != null && (
                  <span style={{ color: 'var(--color-text-secondary)', fontSize: '12px' }}>
                    {getRelativeTime(channel.lastSeen)}
                  </span>
                )}
              </div>
            </div>
          ))}
          <div style={{ marginTop: '12px' }}>
            <Link
              to="/config/channels"
              style={{ color: 'var(--color-accent)', fontSize: '14px', textDecoration: 'none' }}
            >
              {t('channel.manage')}
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}
