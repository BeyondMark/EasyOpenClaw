import { useState } from 'react'
import type { ChannelStatus } from '../../shared/types.js'
import { useChannels } from '../hooks/useChannels.js'
import { useIpc } from '../hooks/useIpc.js'
import { ChannelConnectFlow } from '../components/ChannelConnectFlow.js'
import { useUiPreferences } from '../ui/preferences.js'

const PLATFORM_CARDS = [
  { platform: 'whatsapp', emoji: '\uD83D\uDCAC', name: 'WhatsApp', descKey: 'config.channels.card.whatsapp' },
  { platform: 'telegram', emoji: '\u2708\uFE0F', name: 'Telegram', descKey: 'config.channels.card.telegram' },
  { platform: 'discord', emoji: '\uD83C\uDFAE', name: 'Discord', descKey: 'config.channels.card.discord' },
  { platform: 'slack', emoji: '\uD83D\uDCAC', name: 'Slack', descKey: 'config.channels.card.slack' },
] as const

function formatRelativeTime(
  timestamp: number,
  t: (key: string, fallback?: string) => string,
): string {
  const seconds = Math.floor((Date.now() - timestamp) / 1000)
  if (seconds < 60) return t('config.channels.time.justNow')
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${String(minutes)}${t('config.channels.time.minutesAgoSuffix')}`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${String(hours)}${t('config.channels.time.hoursAgoSuffix')}`
  const days = Math.floor(hours / 24)
  return `${String(days)}${t('config.channels.time.daysAgoSuffix')}`
}

function platformEmoji(platform: string): string {
  const card = PLATFORM_CARDS.find((c) => c.platform === platform)
  return card?.emoji ?? '\uD83D\uDD17'
}

function platformDisplayName(platform: string): string {
  const card = PLATFORM_CARDS.find((c) => c.platform === platform)
  return card?.name ?? platform.charAt(0).toUpperCase() + platform.slice(1)
}

export default function ConfigChannels(): React.ReactElement {
  const { t } = useUiPreferences()
  const { channels, loading } = useChannels()
  const { channels: channelsApi } = useIpc()
  const [expandedPlatform, setExpandedPlatform] = useState<string | null>(null)

  const connectedChannels = channels.filter((ch: ChannelStatus) => ch.connected)

  const handleCardClick = (platform: string) => {
    setExpandedPlatform((prev) => (prev === platform ? null : platform))
  }

  const handleConnect = async (config: Record<string, string>) => {
    if (!channelsApi || !expandedPlatform) return
    const result = await channelsApi.connect(expandedPlatform, config)
    if (!result.ok) {
      console.error('Channel connect failed:', result.error)
    }
    setExpandedPlatform(null)
  }

  const handleDisconnect = async (platform: string) => {
    if (!channelsApi) return
    const result = await channelsApi.disconnect(platform)
    if (!result.ok) {
      console.error('Channel disconnect failed:', result.error)
    }
  }

  if (loading) {
    return (
      <div style={{ padding: '32px', color: 'var(--color-text-secondary)' }}>
        <p>{t('config.channels.loading')}</p>
      </div>
    )
  }

  return (
    <div style={{ padding: '32px', maxWidth: '900px' }}>
      {/* Page header */}
      <h1 style={{ color: 'var(--color-text-primary)', fontSize: '24px', margin: '0 0 4px' }}>
        {t('config.channels.title')}
      </h1>
      <p style={{ color: 'var(--color-text-secondary)', fontSize: '14px', margin: '0 0 32px' }}>
        {t('config.channels.description')}
      </p>

      {/* Connected Channels section */}
      <section style={{ marginBottom: '32px' }}>
        <h2 style={{ color: 'var(--color-text-primary)', fontSize: '16px', margin: '0 0 12px' }}>
          {t('config.channels.connectedSection')}
        </h2>

        {connectedChannels.length === 0 ? (
          <p style={{ color: 'var(--color-text-secondary)', fontSize: '14px' }}>
            {t('config.channels.noneConnected')}
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {connectedChannels.map((ch: ChannelStatus) => (
              <div
                key={ch.platform}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  backgroundColor: 'var(--color-bg-elevated)',
                  border: '1px solid var(--color-border-subtle)',
                  borderRadius: '8px',
                  padding: '12px 16px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div
                    style={{
                      width: '10px',
                      height: '10px',
                      borderRadius: '50%',
                      backgroundColor: ch.connected ? 'var(--color-success)' : 'var(--color-danger)',
                      flexShrink: 0,
                    }}
                  />
                  <span style={{ color: 'var(--color-text-primary)', fontSize: '14px' }}>
                    {platformEmoji(ch.platform)} {platformDisplayName(ch.platform)}
                  </span>
                  {ch.name && <span style={{ color: 'var(--color-text-secondary)', fontSize: '13px' }}>{ch.name}</span>}
                  {ch.lastSeen != null && (
                    <span style={{ color: 'var(--color-text-secondary)', fontSize: '12px' }}>
                      {t('common.lastSeen')}: {formatRelativeTime(ch.lastSeen, t)}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  style={{
                    backgroundColor: 'transparent',
                    color: 'var(--color-danger)',
                    border: '1px solid var(--color-danger)',
                    padding: '4px 12px',
                    borderRadius: '4px',
                    fontSize: '13px',
                    cursor: 'pointer',
                  }}
                  onClick={() => handleDisconnect(ch.platform)}
                >
                  {t('common.disconnect')}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Add Channel section */}
      <section>
        <h2 style={{ color: 'var(--color-text-primary)', fontSize: '16px', margin: '0 0 12px' }}>
          {t('config.channels.addSection')}
        </h2>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
            gap: '12px',
          }}
        >
          {PLATFORM_CARDS.map((card) => (
            <div key={card.platform}>
              <div
                role="button"
                tabIndex={0}
                style={{
                  backgroundColor: 'var(--color-bg-elevated)',
                  border:
                    expandedPlatform === card.platform
                      ? '1px solid var(--color-accent)'
                      : '1px solid var(--color-border-subtle)',
                  borderRadius: '8px',
                  padding: '16px',
                  minWidth: '200px',
                  cursor: 'pointer',
                  transition: 'border-color 0.2s',
                }}
                onClick={() => handleCardClick(card.platform)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    handleCardClick(card.platform)
                  }
                }}
              >
                <div style={{ fontSize: '28px', marginBottom: '8px' }}>{card.emoji}</div>
                <div style={{ color: 'var(--color-text-primary)', fontSize: '14px', fontWeight: 'bold' }}>
                  {card.name}
                </div>
                <div style={{ color: 'var(--color-text-secondary)', fontSize: '12px', marginTop: '4px' }}>
                  {t(card.descKey)}
                </div>
              </div>

              {expandedPlatform === card.platform && (
                <div
                  style={{
                    backgroundColor: 'var(--color-bg-elevated)',
                    border: '1px solid var(--color-border-subtle)',
                    borderTop: 'none',
                    borderRadius: '0 0 8px 8px',
                    padding: '0 16px 16px',
                    marginTop: '-8px',
                  }}
                >
                  <ChannelConnectFlow
                    platform={card.platform}
                    connected={channels.some(
                      (ch: ChannelStatus) => ch.platform === card.platform && ch.connected,
                    )}
                    onConnect={handleConnect}
                    onDisconnect={() => handleDisconnect(card.platform)}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
