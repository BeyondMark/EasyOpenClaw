import { useState } from 'react'
import { useUiPreferences } from '../ui/preferences.js'

interface ChannelConnectFlowProps {
  platform: string
  connected: boolean
  onConnect: (config: Record<string, string>) => void
  onDisconnect: () => void
}

const inputStyle: React.CSSProperties = {
  backgroundColor: 'var(--color-bg-canvas)',
  border: '1px solid var(--color-border-subtle)',
  color: 'var(--color-text-primary)',
  padding: '8px 12px',
  borderRadius: '4px',
  fontSize: '14px',
  width: '100%',
  boxSizing: 'border-box',
}

const connectButtonStyle: React.CSSProperties = {
  backgroundColor: 'var(--color-accent)',
  color: 'var(--color-text-primary)',
  border: 'none',
  padding: '8px 20px',
  borderRadius: '4px',
  fontSize: '14px',
  cursor: 'pointer',
  marginTop: '12px',
}

const disconnectButtonStyle: React.CSSProperties = {
  backgroundColor: 'transparent',
  color: 'var(--color-danger)',
  border: '1px solid var(--color-danger)',
  padding: '8px 20px',
  borderRadius: '4px',
  fontSize: '14px',
  cursor: 'pointer',
  marginTop: '12px',
}

const linkStyle: React.CSSProperties = {
  color: 'var(--color-accent)',
  fontSize: '12px',
  marginTop: '4px',
  display: 'block',
}

const labelStyle: React.CSSProperties = {
  color: 'var(--color-text-secondary)',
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
  const { t } = useUiPreferences()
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
              backgroundColor: 'var(--color-success)',
            }}
          />
          <span style={{ color: 'var(--color-success)', fontSize: '14px', fontWeight: 'bold' }}>
            {t('common.connected')}
          </span>
        </div>
        <button type="button" style={disconnectButtonStyle} onClick={handleDisconnect}>
          {t('common.disconnect')}
        </button>
      </div>
    )
  }

  return (
    <div style={{ padding: '16px 0' }}>
      {renderPlatformFields(platform, fields, updateField, t)}

      {error && (
        <div
          style={{
            color: 'var(--color-danger)',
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
        {loading ? t('common.connecting') : t('common.connect')}
      </button>
    </div>
  )
}

function renderPlatformFields(
  platform: string,
  fields: Record<string, string>,
  updateField: (key: string, value: string) => void,
  t: (key: string, fallback?: string) => string,
): React.ReactElement {
  switch (platform) {
    case 'whatsapp':
      return (
        <div>
          <div
            style={{
              backgroundColor: 'var(--color-bg-elevated)',
              border: '1px solid var(--color-border-subtle)',
              borderRadius: '8px',
              width: '200px',
              height: '200px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--color-text-secondary)',
              fontSize: '13px',
              textAlign: 'center',
              padding: '16px',
            }}
          >
            {t('channelFlow.qrPlaceholder')}
          </div>
          <p style={{ color: 'var(--color-text-secondary)', fontSize: '13px', marginTop: '8px' }}>
            {t('channelFlow.qrHint')}
          </p>
        </div>
      )

    case 'telegram':
      return (
        <div>
          <label style={labelStyle}>{t('channelFlow.botToken')}</label>
          <input
            type="text"
            style={inputStyle}
            placeholder="123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11"
            value={fields.token || ''}
            onChange={(e) => updateField('token', e.target.value)}
          />
          <span style={linkStyle}>{t('channelFlow.telegramTokenHint')}</span>
        </div>
      )

    case 'discord':
      return (
        <div>
          <label style={labelStyle}>{t('channelFlow.botToken')}</label>
          <input
            type="text"
            style={inputStyle}
            placeholder={t('channelFlow.discordTokenPlaceholder')}
            value={fields.token || ''}
            onChange={(e) => updateField('token', e.target.value)}
          />
          <span style={linkStyle}>{t('channelFlow.discordTokenHint')}</span>
        </div>
      )

    case 'slack':
      return (
        <div>
          <label style={labelStyle}>{t('channelFlow.appToken')}</label>
          <input
            type="text"
            style={{ ...inputStyle, marginBottom: '12px' }}
            placeholder="xapp-..."
            value={fields.token || ''}
            onChange={(e) => updateField('token', e.target.value)}
          />
          <label style={labelStyle}>{t('channelFlow.workspaceName')}</label>
          <input
            type="text"
            style={inputStyle}
            placeholder={t('channelFlow.workspacePlaceholder')}
            value={fields.workspace || ''}
            onChange={(e) => updateField('workspace', e.target.value)}
          />
        </div>
      )

    default:
      return (
        <div>
          <label style={labelStyle}>{t('common.token')}</label>
          <input
            type="text"
            style={inputStyle}
            placeholder={t('channelFlow.tokenPlaceholder')}
            value={fields.token || ''}
            onChange={(e) => updateField('token', e.target.value)}
          />
        </div>
      )
  }
}
