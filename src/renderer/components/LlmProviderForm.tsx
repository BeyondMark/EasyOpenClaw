import { useState, useCallback } from 'react'
import type { LlmProviderConfig } from '../../shared/types.js'
import { useUiPreferences } from '../ui/preferences.js'

interface LlmProviderFormProps {
  provider?: LlmProviderConfig
  onSave: (config: Partial<LlmProviderConfig>) => void
  onCancel: () => void
}

const DEFAULT_ENDPOINTS: Record<'anthropic' | 'openai', string> = {
  anthropic: 'https://api.anthropic.com',
  openai: 'https://api.openai.com/v1',
}

type TestState =
  | { status: 'idle' }
  | { status: 'testing' }
  | { status: 'success'; latencyMs: number }
  | { status: 'error'; message: string }

export default function LlmProviderForm({
  provider,
  onSave,
  onCancel,
}: LlmProviderFormProps): React.ReactElement {
  const { t } = useUiPreferences()
  const [name, setName] = useState(provider?.name ?? '')
  const [protocol, setProtocol] = useState<'anthropic' | 'openai'>(provider?.protocol ?? 'anthropic')
  const [baseUrl, setBaseUrl] = useState(provider?.baseUrl ?? DEFAULT_ENDPOINTS.anthropic)
  const [apiKeyRef, setApiKeyRef] = useState(provider?.apiKeyRef ?? '')
  const [enabled, setEnabled] = useState(provider?.enabled ?? true)
  const [showKey, setShowKey] = useState(false)
  const [testState, setTestState] = useState<TestState>({ status: 'idle' })

  const handleProtocolChange = useCallback(
    (newProtocol: 'anthropic' | 'openai') => {
      setProtocol(newProtocol)
      // Only update endpoint if user hasn't customized it
      if (!provider || baseUrl === DEFAULT_ENDPOINTS[protocol]) {
        setBaseUrl(DEFAULT_ENDPOINTS[newProtocol])
      }
    },
    [baseUrl, protocol, provider],
  )

  const handleTestConnection = useCallback(async () => {
    setTestState({ status: 'testing' })
    const start = Date.now()
    try {
      const res = await window.easyclaw?.config.validate({
        protocol,
        baseUrl,
        apiKeyRef,
      })
      const latencyMs = Date.now() - start
      if (res?.ok) {
        setTestState({ status: 'success', latencyMs })
      } else {
        setTestState({ status: 'error', message: res?.error ?? t('config.llm.connectionFailed') })
      }
    } catch (e) {
      setTestState({ status: 'error', message: String(e) })
    }
  }, [protocol, baseUrl, apiKeyRef, t])

  const handleSave = useCallback(() => {
    onSave({
      id: provider?.id ?? crypto.randomUUID(),
      name,
      protocol,
      baseUrl,
      apiKeyRef,
      enabled,
      priority: provider?.priority ?? 0,
    })
  }, [provider, name, protocol, baseUrl, apiKeyRef, enabled, onSave])

  const protocolCardStyle = (selected: boolean): React.CSSProperties => ({
    flex: 1,
    padding: '12px 16px',
    borderRadius: '6px',
    border: selected ? '2px solid var(--color-accent)' : '1px solid var(--color-border-subtle)',
    backgroundColor: selected ? 'rgba(74, 144, 217, 0.1)' : 'var(--color-bg-canvas)',
    cursor: 'pointer',
    textAlign: 'center',
    color: selected ? 'var(--color-text-primary)' : 'var(--color-text-secondary)',
    fontWeight: selected ? 600 : 400,
    fontSize: '14px',
  })

  return (
    <div
      style={{
        backgroundColor: 'var(--color-bg-elevated)',
        borderRadius: '8px',
        border: '1px solid var(--color-border-subtle)',
        padding: '20px',
        marginBottom: '16px',
      }}
    >
      {/* Provider Name */}
      <div style={{ marginBottom: '16px' }}>
        <label style={{ color: 'var(--color-text-secondary)', fontSize: '12px', marginBottom: '4px', display: 'block' }}>
          {t('config.llm.providerName')}
        </label>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('config.llm.providerNamePlaceholder')}
          style={{
            backgroundColor: 'var(--color-bg-canvas)',
            border: '1px solid var(--color-border-subtle)',
            color: 'var(--color-text-primary)',
            padding: '8px 12px',
            borderRadius: '4px',
            width: '100%',
            fontSize: '14px',
            boxSizing: 'border-box',
          }}
        />
      </div>

      {/* Protocol Selector */}
      <div style={{ marginBottom: '16px' }}>
        <label style={{ color: 'var(--color-text-secondary)', fontSize: '12px', marginBottom: '4px', display: 'block' }}>
          {t('common.protocol')}
        </label>
        <div style={{ display: 'flex', gap: '12px' }}>
          <div
            style={protocolCardStyle(protocol === 'anthropic')}
            onClick={() => handleProtocolChange('anthropic')}
          >
            {t('config.llm.protocolAnthropic')}
          </div>
          <div
            style={protocolCardStyle(protocol === 'openai')}
            onClick={() => handleProtocolChange('openai')}
          >
            {t('config.llm.protocolOpenai')}
          </div>
        </div>
      </div>

      {/* Endpoint URL */}
      <div style={{ marginBottom: '16px' }}>
        <label style={{ color: 'var(--color-text-secondary)', fontSize: '12px', marginBottom: '4px', display: 'block' }}>
          {t('common.endpointUrl')}
        </label>
        <input
          type="text"
          value={baseUrl}
          onChange={(e) => setBaseUrl(e.target.value)}
          placeholder={DEFAULT_ENDPOINTS[protocol]}
          style={{
            backgroundColor: 'var(--color-bg-canvas)',
            border: '1px solid var(--color-border-subtle)',
            color: 'var(--color-text-primary)',
            padding: '8px 12px',
            borderRadius: '4px',
            width: '100%',
            fontSize: '14px',
            boxSizing: 'border-box',
          }}
        />
      </div>

      {/* API Key */}
      <div style={{ marginBottom: '16px' }}>
        <label style={{ color: 'var(--color-text-secondary)', fontSize: '12px', marginBottom: '4px', display: 'block' }}>
          {t('common.apiKey')}
        </label>
        <div style={{ display: 'flex', gap: '8px' }}>
          <input
            type={showKey ? 'text' : 'password'}
            value={apiKeyRef}
            onChange={(e) => setApiKeyRef(e.target.value)}
            placeholder={t('config.llm.apiKeyPlaceholder')}
            style={{
              backgroundColor: 'var(--color-bg-canvas)',
              border: '1px solid var(--color-border-subtle)',
              color: 'var(--color-text-primary)',
              padding: '8px 12px',
              borderRadius: '4px',
              flex: 1,
              fontSize: '14px',
              boxSizing: 'border-box',
            }}
          />
          <button
            type="button"
            onClick={() => setShowKey(!showKey)}
            style={{
              padding: '8px 12px',
              borderRadius: '6px',
              border: '1px solid var(--color-border-subtle)',
              backgroundColor: 'var(--color-bg-canvas)',
              color: 'var(--color-text-secondary)',
              cursor: 'pointer',
              fontSize: '14px',
              whiteSpace: 'nowrap',
            }}
          >
            {showKey ? t('common.hide') : t('common.show')}
          </button>
        </div>
      </div>

      {/* Enabled Toggle */}
      <div style={{ marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
        <label style={{ color: 'var(--color-text-secondary)', fontSize: '12px' }}>{t('common.enabled')}</label>
        <div
          onClick={() => setEnabled(!enabled)}
          style={{
            width: '44px',
            height: '22px',
            borderRadius: '11px',
            backgroundColor: enabled ? 'var(--color-success)' : 'var(--color-border-subtle)',
            cursor: 'pointer',
            position: 'relative',
            transition: 'background-color 0.2s',
          }}
        >
          <div
            style={{
              width: '18px',
              height: '18px',
              borderRadius: '50%',
              backgroundColor: '#fff',
              position: 'absolute',
              top: '2px',
              left: enabled ? '24px' : '2px',
              transition: 'left 0.2s',
            }}
          />
        </div>
      </div>

      {/* Test Connection */}
      <div style={{ marginBottom: '16px' }}>
        <button
          type="button"
          onClick={handleTestConnection}
          disabled={testState.status === 'testing'}
          style={{
            padding: '8px 16px',
            borderRadius: '6px',
            border: 'none',
            backgroundColor: 'var(--color-accent)',
            color: 'var(--color-text-primary)',
            cursor: testState.status === 'testing' ? 'not-allowed' : 'pointer',
            opacity: testState.status === 'testing' ? 0.6 : 1,
            fontSize: '14px',
          }}
        >
          {testState.status === 'testing' ? t('common.testing') : t('common.testConnection')}
        </button>
        {testState.status === 'success' && (
          <span style={{ marginLeft: '12px', color: 'var(--color-success)', fontSize: '13px' }}>
            {t('common.connected')} ({testState.latencyMs}ms)
          </span>
        )}
        {testState.status === 'error' && (
          <span style={{ marginLeft: '12px', color: 'var(--color-danger)', fontSize: '13px' }}>
            {testState.message}
          </span>
        )}
      </div>

      {/* Save / Cancel */}
      <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
        <button
          type="button"
          onClick={onCancel}
          style={{
            padding: '8px 16px',
            borderRadius: '6px',
            border: '1px solid var(--color-border-subtle)',
            backgroundColor: 'transparent',
            color: 'var(--color-text-secondary)',
            cursor: 'pointer',
            fontSize: '14px',
          }}
        >
          {t('common.cancel')}
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={!name.trim()}
          style={{
            padding: '8px 16px',
            borderRadius: '6px',
            border: 'none',
            backgroundColor: name.trim() ? 'var(--color-success)' : 'var(--color-border-subtle)',
            color: 'var(--color-text-primary)',
            cursor: name.trim() ? 'pointer' : 'not-allowed',
            fontSize: '14px',
          }}
        >
          {t('common.save')}
        </button>
      </div>
    </div>
  )
}
