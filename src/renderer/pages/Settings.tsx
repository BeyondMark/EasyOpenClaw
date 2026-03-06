import { useState, useEffect, useCallback } from 'react'
import type { EasyClawSettings, LlmProviderConfig } from '../../shared/types.js'
import { useUiPreferences } from '../ui/preferences.js'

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
  background: 'var(--color-bg-elevated)',
  borderRadius: '8px',
  border: '1px solid var(--color-border-subtle)',
  padding: '20px',
  marginBottom: '16px',
}

const sectionTitleStyle: React.CSSProperties = {
  margin: '0 0 4px',
  fontSize: '16px',
  fontWeight: 600,
  color: 'var(--color-text-primary)',
}

const descriptionStyle: React.CSSProperties = {
  margin: '0 0 16px',
  fontSize: '13px',
  color: 'var(--color-text-secondary)',
  lineHeight: '1.5',
}

const labelStyle: React.CSSProperties = {
  display: 'block',
  marginBottom: '6px',
  fontSize: '13px',
  color: 'var(--color-text-primary)',
}

const inputStyle: React.CSSProperties = {
  background: 'var(--color-bg-canvas)',
  border: '1px solid var(--color-border-subtle)',
  color: 'var(--color-text-primary)',
  padding: '8px 12px',
  borderRadius: '4px',
  fontSize: '13px',
  width: '100%',
  boxSizing: 'border-box',
  outline: 'none',
}

const buttonStyle: React.CSSProperties = {
  background: 'var(--color-accent)',
  color: 'var(--color-text-primary)',
  border: 'none',
  padding: '8px 16px',
  borderRadius: '4px',
  cursor: 'pointer',
  fontSize: '13px',
}

const secondaryButtonStyle: React.CSSProperties = {
  background: 'var(--color-border-subtle)',
  color: 'var(--color-text-primary)',
  border: '1px solid var(--color-border-strong)',
  padding: '8px 16px',
  borderRadius: '4px',
  cursor: 'pointer',
  fontSize: '13px',
}

export default function Settings(): React.ReactElement {
  const { t } = useUiPreferences()
  const [settings, setSettings] = useState<EasyClawSettings>(DEFAULT_SETTINGS)
  const [llm, setLlm] = useState<LlmProviderConfig>(DEFAULT_LLM)
  const [version, setVersion] = useState(0)
  const [showApiKey, setShowApiKey] = useState(false)
  const [testResult, setTestResult] = useState<{ status: 'idle' | 'loading' | 'success' | 'error'; message?: string }>({
    status: 'idle',
  })
  const [saveMessage, setSaveMessage] = useState<{
    type: 'success' | 'error'
    message: string
  } | null>(null)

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
        setSaveMessage({ type: 'success', message: t('settings.saveSuccess') })
      } else if (res) {
        setSaveMessage({
          type: 'error',
          message: `${t('settings.saveFailedPrefix')}: ${(res as { error: string }).error}`,
        })
      }
    } catch (e) {
      setSaveMessage({
        type: 'error',
        message: `${t('settings.saveFailedPrefix')}: ${String(e)}`,
      })
    }

    setTimeout(() => setSaveMessage(null), 3000)
  }, [settings, llm, version, t])

  // Test LLM connection
  const handleTestConnection = useCallback(async () => {
    setTestResult({ status: 'loading' })

    try {
      // Attempt a simple validation via config.validate
      const res = await window.easyclaw?.config.validate({ llm })
      if (res?.ok) {
        setTestResult({ status: 'success', message: t('settings.connectionSuccess') })
      } else if (res) {
        setTestResult({ status: 'error', message: (res as { error: string }).error })
      }
    } catch (e) {
      setTestResult({ status: 'error', message: String(e) })
    }

    setTimeout(() => setTestResult({ status: 'idle' }), 5000)
  }, [llm, t])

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
    <div style={{ color: 'var(--color-text-primary)', maxWidth: '640px' }}>
      <h1 style={{ margin: '0 0 20px', fontSize: '24px', fontWeight: 'bold' }}>
        {t('settings.title')}
      </h1>

      {/* Save message banner */}
      {saveMessage && (
        <div
          style={{
            padding: '10px 14px',
            marginBottom: '16px',
            borderRadius: '4px',
            fontSize: '13px',
            background: saveMessage.type === 'success' ? '#1a3a1a' : '#3a1a1a',
            border:
              saveMessage.type === 'success'
                ? '1px solid var(--color-success)'
                : '1px solid var(--color-danger)',
            color: saveMessage.type === 'success' ? 'var(--color-success)' : 'var(--color-danger)',
          }}
        >
          {saveMessage.message}
        </div>
      )}

      {/* Section 1: AI Repair LLM Config */}
      <div style={cardStyle}>
        <h2 style={sectionTitleStyle}>{t('settings.section.aiRepair.title')}</h2>
        <p style={descriptionStyle}>
          {t('settings.section.aiRepair.description')}
        </p>

        {/* Protocol selector */}
        <div style={{ marginBottom: '14px' }}>
          <span style={labelStyle}>{t('common.protocol')}</span>
          <div style={{ display: 'flex', gap: '16px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: 'var(--color-text-primary)', cursor: 'pointer' }}>
              <input
                type="radio"
                name="protocol"
                checked={llm.protocol === 'anthropic'}
                onChange={() => handleProtocolChange('anthropic')}
                style={{ accentColor: 'var(--color-accent)' }}
              />
              {t('config.llm.protocolAnthropic')}
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: 'var(--color-text-primary)', cursor: 'pointer' }}>
              <input
                type="radio"
                name="protocol"
                checked={llm.protocol === 'openai'}
                onChange={() => handleProtocolChange('openai')}
                style={{ accentColor: 'var(--color-accent)' }}
              />
              {t('config.llm.protocolOpenai')}
            </label>
          </div>
        </div>

        {/* Endpoint URL */}
        <div style={{ marginBottom: '14px' }}>
          <label style={labelStyle}>{t('common.endpointUrl')}</label>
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
          <label style={labelStyle}>{t('common.apiKey')}</label>
          <div style={{ position: 'relative' }}>
            <input
              type={showApiKey ? 'text' : 'password'}
              value={llm.apiKeyRef}
              onChange={(e) => setLlm((prev) => ({ ...prev, apiKeyRef: e.target.value }))}
              placeholder={t('settings.apiKeyPlaceholder')}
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
                color: 'var(--color-text-secondary)',
                cursor: 'pointer',
                fontSize: '12px',
                padding: '2px 4px',
              }}
            >
              {showApiKey ? t('common.hide') : t('common.show')}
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
            {testResult.status === 'loading' ? t('common.testing') : t('common.testConnection')}
          </button>
          <button onClick={handleSave} style={buttonStyle}>
            {t('common.save')}
          </button>
          {testResult.status === 'success' && (
            <span style={{ fontSize: '13px', color: 'var(--color-success)' }}>{testResult.message}</span>
          )}
          {testResult.status === 'error' && (
            <span style={{ fontSize: '13px', color: 'var(--color-danger)' }}>{testResult.message}</span>
          )}
        </div>

        <p style={{ margin: '12px 0 0', fontSize: '12px', color: 'var(--color-text-muted)', fontStyle: 'italic' }}>
          {t('settings.section.aiRepair.note')}
        </p>
      </div>

      {/* Section 2: Tray Behavior */}
      <div style={cardStyle}>
        <h2 style={sectionTitleStyle}>{t('settings.section.windowBehavior.title')}</h2>
        <p style={descriptionStyle}>{t('settings.section.windowBehavior.description')}</p>

        <div style={{ marginBottom: '14px' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: 'var(--color-text-primary)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={settings.tray.minimizeToTray}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  tray: { ...prev.tray, minimizeToTray: e.target.checked },
                }))
              }
              style={{ accentColor: 'var(--color-accent)' }}
            />
            {t('settings.trayMinimizeOnClose')}
          </label>
          <p style={{ margin: '4px 0 0 26px', fontSize: '12px', color: 'var(--color-text-muted)' }}>
            {t('settings.trayMinimizeDescription')}
          </p>
        </div>

        <div>
          <span style={{ ...labelStyle, marginBottom: '8px' }}>{t('settings.closeAction')}</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginLeft: '4px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: 'var(--color-text-primary)', cursor: 'pointer' }}>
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
                style={{ accentColor: 'var(--color-accent)' }}
              />
              {t('settings.closeActionMinimize')}
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: 'var(--color-text-primary)', cursor: 'pointer' }}>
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
                style={{ accentColor: 'var(--color-accent)' }}
              />
              {t('settings.closeActionQuit')}
            </label>
          </div>
        </div>
      </div>

      {/* Section 3: Autostart */}
      <div style={cardStyle}>
        <h2 style={sectionTitleStyle}>{t('settings.section.startup.title')}</h2>

        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: 'var(--color-text-primary)', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={settings.autostart}
            onChange={(e) => setSettings((prev) => ({ ...prev, autostart: e.target.checked }))}
            style={{ accentColor: 'var(--color-accent)' }}
          />
          {t('settings.startAtLogin')}
        </label>
        <p style={{ margin: '4px 0 0 26px', fontSize: '12px', color: 'var(--color-text-muted)' }}>
          {t('settings.startAtLoginDescription')}
        </p>
      </div>

      {/* Section 4: About */}
      <div style={cardStyle}>
        <h2 style={sectionTitleStyle}>{t('settings.section.about.title')}</h2>
        <p style={{ margin: '0 0 4px', fontSize: '14px', color: 'var(--color-text-primary)' }}>EasyOpenClaw v0.1.0</p>
        <p style={{ margin: '0 0 12px', fontSize: '13px', color: 'var(--color-text-secondary)' }}>
          {t('settings.aboutDescription')}
        </p>
        <div style={{ display: 'flex', gap: '12px' }}>
          <a
            href="#"
            onClick={(e) => e.preventDefault()}
            style={{ color: 'var(--color-accent)', fontSize: '13px', textDecoration: 'none' }}
          >
            {t('settings.aboutGithub')}
          </a>
          <a
            href="#"
            onClick={(e) => e.preventDefault()}
            style={{ color: 'var(--color-accent)', fontSize: '13px', textDecoration: 'none' }}
          >
            {t('settings.aboutReportIssue')}
          </a>
        </div>
      </div>
    </div>
  )
}
