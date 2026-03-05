import { useState } from 'react'
import type { ChannelStatus } from '../../shared/types.js'
import { useChannels } from '../hooks/useChannels.js'
import { ChannelConnectFlow } from '../components/ChannelConnectFlow.js'

const PLATFORM_CARDS = [
  { platform: 'whatsapp', emoji: '\uD83D\uDCAC', name: 'WhatsApp', desc: 'Connect via QR code' },
  { platform: 'telegram', emoji: '\u2708\uFE0F', name: 'Telegram', desc: 'Connect with Bot Token' },
  { platform: 'discord', emoji: '\uD83C\uDFAE', name: 'Discord', desc: 'Connect with Bot Token' },
  { platform: 'slack', emoji: '\uD83D\uDCAC', name: 'Slack', desc: 'Connect with App Token' },
] as const

function formatRelativeTime(timestamp: number): string {
  const seconds = Math.floor((Date.now() - timestamp) / 1000)
  if (seconds < 60) return 'just now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${String(minutes)}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${String(hours)}h ago`
  const days = Math.floor(hours / 24)
  return `${String(days)}d ago`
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
  const { channels, loading } = useChannels()
  const [expandedPlatform, setExpandedPlatform] = useState<string | null>(null)

  const connectedChannels = channels.filter((ch: ChannelStatus) => ch.connected)

  const handleCardClick = (platform: string) => {
    setExpandedPlatform((prev) => (prev === platform ? null : platform))
  }

  const handleConnect = (_config: Record<string, string>) => {
    // IPC call will be wired in a future phase
  }

  const handleDisconnect = () => {
    // IPC call will be wired in a future phase
  }

  if (loading) {
    return (
      <div style={{ padding: '32px', color: '#aaa' }}>
        <p>Loading channels...</p>
      </div>
    )
  }

  return (
    <div style={{ padding: '32px', maxWidth: '900px' }}>
      {/* Page header */}
      <h1 style={{ color: '#fff', fontSize: '24px', margin: '0 0 4px' }}>Channel Management</h1>
      <p style={{ color: '#aaa', fontSize: '14px', margin: '0 0 32px' }}>
        Connect messaging platforms to your OpenClaw instance.
      </p>

      {/* Connected Channels section */}
      <section style={{ marginBottom: '32px' }}>
        <h2 style={{ color: '#e0e0e0', fontSize: '16px', margin: '0 0 12px' }}>
          Connected Channels
        </h2>

        {connectedChannels.length === 0 ? (
          <p style={{ color: '#aaa', fontSize: '14px' }}>No channels connected yet.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {connectedChannels.map((ch: ChannelStatus) => (
              <div
                key={ch.platform}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  backgroundColor: '#1a1a2e',
                  border: '1px solid #2a2a4a',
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
                      backgroundColor: ch.connected ? '#4CAF50' : '#F44336',
                      flexShrink: 0,
                    }}
                  />
                  <span style={{ color: '#fff', fontSize: '14px' }}>
                    {platformEmoji(ch.platform)} {platformDisplayName(ch.platform)}
                  </span>
                  {ch.name && <span style={{ color: '#aaa', fontSize: '13px' }}>{ch.name}</span>}
                  {ch.lastSeen != null && (
                    <span style={{ color: '#aaa', fontSize: '12px' }}>
                      Last seen: {formatRelativeTime(ch.lastSeen)}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  style={{
                    backgroundColor: 'transparent',
                    color: '#F44336',
                    border: '1px solid #F44336',
                    padding: '4px 12px',
                    borderRadius: '4px',
                    fontSize: '13px',
                    cursor: 'pointer',
                  }}
                  onClick={handleDisconnect}
                >
                  Disconnect
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Add Channel section */}
      <section>
        <h2 style={{ color: '#e0e0e0', fontSize: '16px', margin: '0 0 12px' }}>Add Channel</h2>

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
                  backgroundColor: '#1a1a2e',
                  border:
                    expandedPlatform === card.platform
                      ? '1px solid #4A90D9'
                      : '1px solid #2a2a4a',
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
                <div style={{ color: '#fff', fontSize: '14px', fontWeight: 'bold' }}>
                  {card.name}
                </div>
                <div style={{ color: '#aaa', fontSize: '12px', marginTop: '4px' }}>
                  {card.desc}
                </div>
              </div>

              {expandedPlatform === card.platform && (
                <div
                  style={{
                    backgroundColor: '#1a1a2e',
                    border: '1px solid #2a2a4a',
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
                    onDisconnect={handleDisconnect}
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
