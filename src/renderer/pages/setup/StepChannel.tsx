import { useState, useCallback } from 'react'

interface StepChannelProps {
  onReady: (ready: boolean) => void
}

interface PlatformConfig {
  id: string
  icon: string
  name: string
  description: string
  tokenLabel: string
  tokenPlaceholder: string
}

const PLATFORMS: PlatformConfig[] = [
  {
    id: 'whatsapp',
    icon: '\uD83D\uDCAC',
    name: 'WhatsApp',
    description: 'Connect via WhatsApp Web bridge',
    tokenLabel: 'Phone Number',
    tokenPlaceholder: '+1234567890',
  },
  {
    id: 'telegram',
    icon: '\u2708\uFE0F',
    name: 'Telegram',
    description: 'Connect via Telegram Bot API',
    tokenLabel: 'Bot Token',
    tokenPlaceholder: '123456:ABC-DEF...',
  },
  {
    id: 'discord',
    icon: '\uD83C\uDFAE',
    name: 'Discord',
    description: 'Connect via Discord Bot gateway',
    tokenLabel: 'Bot Token',
    tokenPlaceholder: 'MTIz...',
  },
  {
    id: 'slack',
    icon: '\uD83D\uDCE8',
    name: 'Slack',
    description: 'Connect via Slack App socket mode',
    tokenLabel: 'App Token',
    tokenPlaceholder: 'xapp-...',
  },
]

export default function StepChannel({ onReady }: StepChannelProps): React.ReactElement {
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [tokens, setTokens] = useState<Record<string, string>>({})

  const handleCardClick = useCallback((id: string) => {
    setExpandedId((prev) => (prev === id ? null : id))
  }, [])

  const handleTokenChange = useCallback((id: string, value: string) => {
    setTokens((prev) => ({ ...prev, [id]: value }))
  }, [])

  const handleSkip = useCallback(() => {
    onReady(true)
  }, [onReady])

  const handleConfigure = useCallback(
    (id: string) => {
      // Placeholder: in a real implementation this would save the channel config
      const token = tokens[id]
      if (token?.trim()) {
        setExpandedId(null)
        onReady(true)
      }
    },
    [tokens, onReady],
  )

  return (
    <div>
      <h2 style={{ color: '#fff', margin: '0 0 8px', fontSize: '20px' }}>
        Connect Messaging Platform
      </h2>
      <p style={{ color: '#aaa', margin: '0 0 24px', fontSize: '14px' }}>
        Choose a platform to connect OpenClaw with your messaging service
      </p>

      {/* Platform cards grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, 1fr)',
          gap: '16px',
          marginBottom: '24px',
        }}
      >
        {PLATFORMS.map((platform) => {
          const isExpanded = expandedId === platform.id
          return (
            <div
              key={platform.id}
              style={{
                backgroundColor: '#1a1a2e',
                border: isExpanded ? '2px solid #4A90D9' : '1px solid #2a2a4a',
                borderRadius: '8px',
                overflow: 'hidden',
              }}
            >
              {/* Card header */}
              <button
                onClick={() => handleCardClick(platform.id)}
                style={{
                  width: '100%',
                  padding: '20px',
                  backgroundColor: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  textAlign: 'left',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                }}
              >
                <span style={{ fontSize: '28px' }}>{platform.icon}</span>
                <div>
                  <div
                    style={{
                      color: isExpanded ? '#4A90D9' : '#fff',
                      fontSize: '15px',
                      fontWeight: 600,
                    }}
                  >
                    {platform.name}
                  </div>
                  <div style={{ color: '#aaa', fontSize: '12px', marginTop: '2px' }}>
                    {platform.description}
                  </div>
                </div>
              </button>

              {/* Expanded config */}
              {isExpanded && (
                <div
                  style={{
                    padding: '0 20px 20px',
                    borderTop: '1px solid #2a2a4a',
                  }}
                >
                  <label
                    style={{
                      display: 'block',
                      color: '#e0e0e0',
                      fontSize: '13px',
                      margin: '16px 0 6px',
                    }}
                  >
                    {platform.tokenLabel}
                  </label>
                  <input
                    type="password"
                    value={tokens[platform.id] || ''}
                    onChange={(e) => handleTokenChange(platform.id, e.target.value)}
                    placeholder={platform.tokenPlaceholder}
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      backgroundColor: '#0f0f23',
                      border: '1px solid #2a2a4a',
                      borderRadius: '4px',
                      color: '#e0e0e0',
                      fontSize: '14px',
                      boxSizing: 'border-box',
                    }}
                  />
                  <button
                    onClick={() => handleConfigure(platform.id)}
                    disabled={!tokens[platform.id]?.trim()}
                    style={{
                      marginTop: '12px',
                      padding: '8px 16px',
                      backgroundColor: tokens[platform.id]?.trim() ? '#4A90D9' : '#2a2a4a',
                      color: '#fff',
                      border: 'none',
                      borderRadius: '6px',
                      cursor: tokens[platform.id]?.trim() ? 'pointer' : 'not-allowed',
                      opacity: tokens[platform.id]?.trim() ? 1 : 0.5,
                      fontSize: '13px',
                    }}
                  >
                    Save
                  </button>
                  <p style={{ color: '#888', fontSize: '11px', margin: '8px 0 0' }}>
                    Note: Connection will be tested when the gateway starts
                  </p>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Skip option */}
      <div style={{ textAlign: 'center' }}>
        <button
          onClick={handleSkip}
          style={{
            padding: '10px 20px',
            backgroundColor: '#2a2a4a',
            color: '#e0e0e0',
            border: 'none',
            borderRadius: '6px',
            cursor: 'pointer',
            fontSize: '14px',
          }}
        >
          Skip for now
        </button>
        <p style={{ color: '#888', fontSize: '12px', marginTop: '8px' }}>
          You can configure channels later from the sidebar
        </p>
      </div>
    </div>
  )
}
