import { useState, useEffect, useCallback } from 'react'
import type { EasyClawSettings, LlmProviderConfig } from '../../shared/types.js'

const DEFAULT_SETTINGS: EasyClawSettings = {
  tray: { minimizeToTray: true, closeAction: 'minimize' },
  autostart: false,
}

const DEFAULT_LLM: LlmProviderConfig = {
  id: 'repair-llm',
  name: 'Repair Engine',
  protocol: 'anthropic',
  baseUrl: 'https://api.anthropic.com',
  apiKeyRef: '',
  priority: 1,
  enabled: true,
}

const PROTOCOL_DEFAULTS: Record<'anthropic' | 'openai', string> = {
  anthropic: 'https://api.anthropic.com',
  openai: 'https://api.openai.com/v1',
}

// Shared styles
const cardStyle: React.CSSProperties = {
  background: '#1a1a2e',
  borderRadius: '8px',
  border: '1px solid #2a2a4a',
  padding: '20px',
  marginBottom: '16px',
}

const sectionTitleStyle: React.CSSProperties = {
  margin: '0 0 4px',
  fontSize: '16px',
  fontWeight: 600,
  color: '#fff',
}

const descriptionStyle: React.CSSProperties = {
  margin: '0 0 16px',
  fontSize: '13px',
  color: '#aaa',
  lineHeight: '1.5',
}

const labelStyle: React.CSSProperties = {
  display: 'block',
  marginBottom: '6px',
  fontSize: '13px',
  color: '#e0e0e0',
}

const inputStyle: React.CSSProperties = {
  background: '#0f0f23',
  border: '1px solid #2a2a4a',
  color: '#e0e0e0',
  padding: '8px 12px',
  borderRadius: '4px',
  fontSize: '13px',
  width: '100%',
  boxSizing: 'border-box',
  outline: 'none',
}

const buttonStyle: React.CSSProperties = {
  background: '#4A90D9',
  color: '#fff',
  border: 'none',
  padding: '8px 16px',
  borderRadius: '4px',
  cursor: 'pointer',
  fontSize: '13px',
}

const secondaryButtonStyle: React.CSSProperties = {
  background: '#2a2a4a',
  color: '#e0e0e0',
  border: '1px solid #3a3a5a',
  padding: '8px 16px',
  borderRadius: '4px',
  cursor: 'pointer',
  fontSize: '13px',
}

export default function Settings(): React.ReactElement {
  const [settings, setSettings] = useState<EasyClawSettings>(DEFAULT_SETTINGS)
  const [llm, setLlm] = useState<LlmProviderConfig>(DEFAULT_LLM)
  const [version, setVersion] = useState(0)
  const [showApiKey, setShowApiKey] = useState(false)
  const [testResult, setTestResult] = useState<{ status: 'idle' | 'loading' | 'success' | 'error'; message?: string }>({
    status: 'idle',
  })
  const [saveMessage, setSaveMessage] = useState<string | null>(null)

  // Load settings on mount
  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const res = await window.easyclaw?.config.get('settings')
        if (cancelled) return
        if (res?.ok && res.data) {
          const data = res.data as EasyClawSettings & { _version?: number }
          setSettings({
            tray: data.tray || DEFAULT_SETTINGS.tray,
            autostart: data.autostart ?? DEFAULT_SETTINGS.autostart,
            llm: data.llm,
          })
          if (data.llm) {
            setLlm(data.llm)
          }
          setVersion(data._version || 0)
        }
      } catch {
        // Settings may not exist yet, use defaults
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [])

  // Save all settings
  const handleSave = useCallback(async () => {
    const settingsToSave: EasyClawSettings = {
      ...settings,
      llm: llm.apiKeyRef ? llm : undefined,
    }

    try {
      const res = await window.easyclaw?.config.set('settings', settingsToSave, version)
      if (res?.ok) {
        setVersion((prev) => prev + 1)
        setSaveMessage('Settings saved successfully')
      } else if (res) {
        setSaveMessage('Failed to save: ' + (res as { error: string }).error)
      }
    } catch (e) {
      setSaveMessage('Failed to save: ' + String(e))
    }

    setTimeout(() => setSaveMessage(null), 3000)
  }, [settings, llm, version])

  // Test LLM connection
  const handleTestConnection = useCallback(async () => {
    setTestResult({ status: 'loading' })

    try {
      // Attempt a simple validation via config.validate
      const res = await window.easyclaw?.config.validate({ llm })
      if (res?.ok) {
        setTestResult({ status: 'success', message: 'Connection successful' })
      } else if (res) {
        setTestResult({ status: 'error', message: (res as { error: string }).error })
      }
    } catch (e) {
      setTestResult({ status: 'error', message: String(e) })
    }

    setTimeout(() => setTestResult({ status: 'idle' }), 5000)
  }, [llm])

  // Protocol change handler
  const handleProtocolChange = useCallback(
    (protocol: 'anthropic' | 'openai') => {
      setLlm((prev) => ({
        ...prev,
        protocol,
        baseUrl: prev.baseUrl === PROTOCOL_DEFAULTS[prev.protocol] ? PROTOCOL_DEFAULTS[protocol] : prev.baseUrl,
      }))
    },
    [],
  )

  return (
    <div style={{ color: '#fff', maxWidth: '640px' }}>
      <h1 style={{ margin: '0 0 20px', fontSize: '24px', fontWeight: 'bold' }}>EasyOpenClaw Settings</h1>

      {/* Save message banner */}
      {saveMessage && (
        <div
          style={{
            padding: '10px 14px',
            marginBottom: '16px',
            borderRadius: '4px',
            fontSize: '13px',
            background: saveMessage.includes('success') ? '#1a3a1a' : '#3a1a1a',
            border: saveMessage.includes('success') ? '1px solid #4CAF50' : '1px solid #F44336',
            color: saveMessage.includes('success') ? '#4CAF50' : '#F44336',
          }}
        >
          {saveMessage}
        </div>
      )}

      {/* Section 1: AI Repair LLM Config */}
      <div style={cardStyle}>
        <h2 style={sectionTitleStyle}>AI Repair Engine</h2>
        <p style={descriptionStyle}>
          Configure the LLM provider used for automatic error diagnosis and repair. Without this, AI repair features
          will be disabled.
        </p>

        {/* Protocol selector */}
        <div style={{ marginBottom: '14px' }}>
          <span style={labelStyle}>Protocol</span>
          <div style={{ display: 'flex', gap: '16px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: '#e0e0e0', cursor: 'pointer' }}>
              <input
                type="radio"
                name="protocol"
                checked={llm.protocol === 'anthropic'}
                onChange={() => handleProtocolChange('anthropic')}
                style={{ accentColor: '#4A90D9' }}
              />
              Anthropic Compatible
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: '#e0e0e0', cursor: 'pointer' }}>
              <input
                type="radio"
                name="protocol"
                checked={llm.protocol === 'openai'}
                onChange={() => handleProtocolChange('openai')}
                style={{ accentColor: '#4A90D9' }}
              />
              OpenAI Compatible
            </label>
          </div>
        </div>

        {/* Endpoint URL */}
        <div style={{ marginBottom: '14px' }}>
          <label style={labelStyle}>Endpoint URL</label>
          <input
            type="text"
            value={llm.baseUrl}
            onChange={(e) => setLlm((prev) => ({ ...prev, baseUrl: e.target.value }))}
            placeholder={PROTOCOL_DEFAULTS[llm.protocol]}
            style={inputStyle}
          />
        </div>

        {/* API Key */}
        <div style={{ marginBottom: '14px' }}>
          <label style={labelStyle}>API Key</label>
          <div style={{ position: 'relative' }}>
            <input
              type={showApiKey ? 'text' : 'password'}
              value={llm.apiKeyRef}
              onChange={(e) => setLlm((prev) => ({ ...prev, apiKeyRef: e.target.value }))}
              placeholder="Enter your API key"
              style={{ ...inputStyle, paddingRight: '60px' }}
            />
            <button
              onClick={() => setShowApiKey((prev) => !prev)}
              style={{
                position: 'absolute',
                right: '8px',
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'none',
                border: 'none',
                color: '#aaa',
                cursor: 'pointer',
                fontSize: '12px',
                padding: '2px 4px',
              }}
            >
              {showApiKey ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>

        {/* Action buttons */}
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <button
            onClick={handleTestConnection}
            disabled={testResult.status === 'loading'}
            style={{
              ...secondaryButtonStyle,
              opacity: testResult.status === 'loading' ? 0.6 : 1,
            }}
          >
            {testResult.status === 'loading' ? 'Testing...' : 'Test Connection'}
          </button>
          <button onClick={handleSave} style={buttonStyle}>
            Save
          </button>
          {testResult.status === 'success' && (
            <span style={{ fontSize: '13px', color: '#4CAF50' }}>{testResult.message}</span>
          )}
          {testResult.status === 'error' && (
            <span style={{ fontSize: '13px', color: '#F44336' }}>{testResult.message}</span>
          )}
        </div>

        <p style={{ margin: '12px 0 0', fontSize: '12px', color: '#888', fontStyle: 'italic' }}>
          This is separate from OpenClaw&apos;s own LLM configuration.
        </p>
      </div>

      {/* Section 2: Tray Behavior */}
      <div style={cardStyle}>
        <h2 style={sectionTitleStyle}>Window Behavior</h2>
        <p style={descriptionStyle}>Configure what happens when you close the application window.</p>

        <div style={{ marginBottom: '14px' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#e0e0e0', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={settings.tray.minimizeToTray}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  tray: { ...prev.tray, minimizeToTray: e.target.checked },
                }))
              }
              style={{ accentColor: '#4A90D9' }}
            />
            Minimize to system tray on close
          </label>
          <p style={{ margin: '4px 0 0 26px', fontSize: '12px', color: '#888' }}>
            Keep the application running in the background when the window is closed.
          </p>
        </div>

        <div>
          <span style={{ ...labelStyle, marginBottom: '8px' }}>Close action</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginLeft: '4px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: '#e0e0e0', cursor: 'pointer' }}>
              <input
                type="radio"
                name="closeAction"
                checked={settings.tray.closeAction === 'minimize'}
                onChange={() =>
                  setSettings((prev) => ({
                    ...prev,
                    tray: { ...prev.tray, closeAction: 'minimize' },
                  }))
                }
                style={{ accentColor: '#4A90D9' }}
              />
              Minimize to tray
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: '#e0e0e0', cursor: 'pointer' }}>
              <input
                type="radio"
                name="closeAction"
                checked={settings.tray.closeAction === 'quit'}
                onChange={() =>
                  setSettings((prev) => ({
                    ...prev,
                    tray: { ...prev.tray, closeAction: 'quit' },
                  }))
                }
                style={{ accentColor: '#4A90D9' }}
              />
              Quit application
            </label>
          </div>
        </div>
      </div>

      {/* Section 3: Autostart */}
      <div style={cardStyle}>
        <h2 style={sectionTitleStyle}>Startup</h2>

        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#e0e0e0', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={settings.autostart}
            onChange={(e) => setSettings((prev) => ({ ...prev, autostart: e.target.checked }))}
            style={{ accentColor: '#4A90D9' }}
          />
          Start EasyOpenClaw at login
        </label>
        <p style={{ margin: '4px 0 0 26px', fontSize: '12px', color: '#888' }}>
          Automatically start EasyOpenClaw when you log in to your computer.
        </p>
      </div>

      {/* Section 4: About */}
      <div style={cardStyle}>
        <h2 style={sectionTitleStyle}>About</h2>
        <p style={{ margin: '0 0 4px', fontSize: '14px', color: '#e0e0e0' }}>EasyOpenClaw v0.1.0</p>
        <p style={{ margin: '0 0 12px', fontSize: '13px', color: '#aaa' }}>OpenClaw management platform</p>
        <div style={{ display: 'flex', gap: '12px' }}>
          <a
            href="#"
            onClick={(e) => e.preventDefault()}
            style={{ color: '#4A90D9', fontSize: '13px', textDecoration: 'none' }}
          >
            View on GitHub
          </a>
          <a
            href="#"
            onClick={(e) => e.preventDefault()}
            style={{ color: '#4A90D9', fontSize: '13px', textDecoration: 'none' }}
          >
            Report Issue
          </a>
        </div>
      </div>
    </div>
  )
}
