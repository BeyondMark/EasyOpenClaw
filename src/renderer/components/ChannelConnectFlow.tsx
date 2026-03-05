import { useState } from 'react'

interface ChannelConnectFlowProps {
  platform: string
  connected: boolean
  onConnect: (config: Record<string, string>) => void
  onDisconnect: () => void
}

const inputStyle: React.CSSProperties = {
  backgroundColor: '#0f0f23',
  border: '1px solid #2a2a4a',
  color: '#e0e0e0',
  padding: '8px 12px',
  borderRadius: '4px',
  fontSize: '14px',
  width: '100%',
  boxSizing: 'border-box',
}

const connectButtonStyle: React.CSSProperties = {
  backgroundColor: '#4A90D9',
  color: '#fff',
  border: 'none',
  padding: '8px 20px',
  borderRadius: '4px',
  fontSize: '14px',
  cursor: 'pointer',
  marginTop: '12px',
}

const disconnectButtonStyle: React.CSSProperties = {
  backgroundColor: 'transparent',
  color: '#F44336',
  border: '1px solid #F44336',
  padding: '8px 20px',
  borderRadius: '4px',
  fontSize: '14px',
  cursor: 'pointer',
  marginTop: '12px',
}

const linkStyle: React.CSSProperties = {
  color: '#4A90D9',
  fontSize: '12px',
  marginTop: '4px',
  display: 'block',
}

const labelStyle: React.CSSProperties = {
  color: '#aaa',
  fontSize: '13px',
  marginBottom: '4px',
  display: 'block',
}

export function ChannelConnectFlow({
  platform,
  connected,
  onConnect,
  onDisconnect,
}: ChannelConnectFlowProps): React.ReactElement {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fields, setFields] = useState<Record<string, string>>({})

  const updateField = (key: string, value: string) => {
    setFields((prev) => ({ ...prev, [key]: value }))
  }

  const handleConnect = async () => {
    setLoading(true)
    setError(null)
    try {
      onConnect(fields)
    } catch (e) {
      setError(String(e))
    } finally {
      setLoading(false)
    }
  }

  const handleDisconnect = () => {
    setError(null)
    onDisconnect()
  }

  if (connected) {
    return (
      <div style={{ padding: '16px 0' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
          <div
            style={{
              width: '10px',
              height: '10px',
              borderRadius: '50%',
              backgroundColor: '#4CAF50',
            }}
          />
          <span style={{ color: '#4CAF50', fontSize: '14px', fontWeight: 'bold' }}>Connected</span>
        </div>
        <button type="button" style={disconnectButtonStyle} onClick={handleDisconnect}>
          Disconnect
        </button>
      </div>
    )
  }

  return (
    <div style={{ padding: '16px 0' }}>
      {renderPlatformFields(platform, fields, updateField)}

      {error && (
        <div
          style={{
            color: '#F44336',
            fontSize: '13px',
            marginTop: '8px',
            padding: '8px',
            backgroundColor: 'rgba(244,67,54,0.1)',
            borderRadius: '4px',
          }}
        >
          {error}
        </div>
      )}

      <button
        type="button"
        style={{
          ...connectButtonStyle,
          opacity: loading ? 0.6 : 1,
          cursor: loading ? 'not-allowed' : 'pointer',
        }}
        onClick={handleConnect}
        disabled={loading}
      >
        {loading ? 'Connecting...' : 'Connect'}
      </button>
    </div>
  )
}

function renderPlatformFields(
  platform: string,
  fields: Record<string, string>,
  updateField: (key: string, value: string) => void,
): React.ReactElement {
  switch (platform) {
    case 'whatsapp':
      return (
        <div>
          <div
            style={{
              backgroundColor: '#1a1a2e',
              border: '1px solid #2a2a4a',
              borderRadius: '8px',
              width: '200px',
              height: '200px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#aaa',
              fontSize: '13px',
              textAlign: 'center',
              padding: '16px',
            }}
          >
            QR Code will appear here
          </div>
          <p style={{ color: '#aaa', fontSize: '13px', marginTop: '8px' }}>
            Scan the QR code with WhatsApp on your phone to connect.
          </p>
        </div>
      )

    case 'telegram':
      return (
        <div>
          <label style={labelStyle}>Bot Token</label>
          <input
            type="text"
            style={inputStyle}
            placeholder="123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11"
            value={fields.token || ''}
            onChange={(e) => updateField('token', e.target.value)}
          />
          <span style={linkStyle}>Get token from @BotFather on Telegram</span>
        </div>
      )

    case 'discord':
      return (
        <div>
          <label style={labelStyle}>Bot Token</label>
          <input
            type="text"
            style={inputStyle}
            placeholder="Enter your Discord bot token"
            value={fields.token || ''}
            onChange={(e) => updateField('token', e.target.value)}
          />
          <span style={linkStyle}>Get token from Discord Developer Portal</span>
        </div>
      )

    case 'slack':
      return (
        <div>
          <label style={labelStyle}>App Token</label>
          <input
            type="text"
            style={{ ...inputStyle, marginBottom: '12px' }}
            placeholder="xapp-..."
            value={fields.token || ''}
            onChange={(e) => updateField('token', e.target.value)}
          />
          <label style={labelStyle}>Workspace Name</label>
          <input
            type="text"
            style={inputStyle}
            placeholder="my-workspace"
            value={fields.workspace || ''}
            onChange={(e) => updateField('workspace', e.target.value)}
          />
        </div>
      )

    default:
      return (
        <div>
          <label style={labelStyle}>Token</label>
          <input
            type="text"
            style={inputStyle}
            placeholder="Enter your authentication token"
            value={fields.token || ''}
            onChange={(e) => updateField('token', e.target.value)}
          />
        </div>
      )
  }
}
