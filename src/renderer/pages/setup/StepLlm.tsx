import { useState, useCallback } from 'react'

interface StepLlmProps {
  onReady: (ready: boolean) => void
}

type Protocol = 'anthropic' | 'openai'
type TestState = 'idle' | 'testing' | 'success' | 'error'

const PROTOCOL_DEFAULTS: Record<Protocol, { label: string; endpoint: string; description: string }> =
  {
    anthropic: {
      label: 'Anthropic Compatible',
      endpoint: 'https://api.anthropic.com',
      description: 'Claude models via Anthropic Messages API',
    },
    openai: {
      label: 'OpenAI Compatible',
      endpoint: 'https://api.openai.com/v1',
      description: 'GPT models, or local models via Ollama/LM Studio',
    },
  }

export default function StepLlm({ onReady }: StepLlmProps): React.ReactElement {
  const [protocol, setProtocol] = useState<Protocol | null>(null)
  const [endpoint, setEndpoint] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [testState, setTestState] = useState<TestState>('idle')
  const [testMessage, setTestMessage] = useState('')

  const selectProtocol = useCallback(
    (p: Protocol) => {
      setProtocol(p)
      setEndpoint(PROTOCOL_DEFAULTS[p].endpoint)
      setApiKey('')
      setTestState('idle')
      setTestMessage('')
      onReady(false)
    },
    [onReady],
  )

  const handleTest = useCallback(async () => {
    if (!protocol) return

    setTestState('testing')
    setTestMessage('')

    try {
      const start = Date.now()
      const res = await window.easyclaw.config.set(
        'llm',
        { protocol, baseUrl: endpoint, apiKey },
        0,
      )
      const latency = Date.now() - start

      if (res.ok) {
        setTestState('success')
        setTestMessage(`Connected successfully (${latency}ms)`)
        onReady(true)
      } else {
        setTestState('error')
        setTestMessage('error' in res ? res.error : 'Connection test failed')
        onReady(false)
      }
    } catch {
      setTestState('error')
      setTestMessage('Failed to reach endpoint')
      onReady(false)
    }
  }, [protocol, endpoint, apiKey, onReady])

  const handleSkip = useCallback(() => {
    onReady(true)
  }, [onReady])

  return (
    <div>
      <h2 style={{ color: '#fff', margin: '0 0 8px', fontSize: '20px' }}>LLM Provider</h2>
      <p style={{ color: '#aaa', margin: '0 0 24px', fontSize: '14px' }}>
        Configure the AI model provider for OpenClaw
      </p>

      {/* Protocol selection cards */}
      <div style={{ display: 'flex', gap: '16px', marginBottom: '24px' }}>
        {(Object.keys(PROTOCOL_DEFAULTS) as Protocol[]).map((p) => {
          const info = PROTOCOL_DEFAULTS[p]
          const isSelected = protocol === p
          return (
            <button
              key={p}
              onClick={() => selectProtocol(p)}
              style={{
                flex: 1,
                padding: '20px',
                backgroundColor: isSelected ? '#1a1a2e' : '#0f0f23',
                border: isSelected ? '2px solid #4A90D9' : '1px solid #2a2a4a',
                borderRadius: '8px',
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <div style={{ color: isSelected ? '#4A90D9' : '#fff', fontSize: '15px', fontWeight: 600 }}>
                {info.label}
              </div>
              <div style={{ color: '#aaa', fontSize: '13px', marginTop: '6px' }}>
                {info.description}
              </div>
            </button>
          )
        })}
      </div>

      {/* Configuration form */}
      {protocol !== null && (
        <div
          style={{
            backgroundColor: '#1a1a2e',
            border: '1px solid #2a2a4a',
            borderRadius: '8px',
            padding: '20px',
          }}
        >
          {/* Endpoint URL */}
          <div style={{ marginBottom: '16px' }}>
            <label
              style={{
                display: 'block',
                color: '#e0e0e0',
                fontSize: '13px',
                marginBottom: '6px',
              }}
            >
              Endpoint URL
            </label>
            <input
              type="text"
              value={endpoint}
              onChange={(e) => {
                setEndpoint(e.target.value)
                setTestState('idle')
                onReady(false)
              }}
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
          </div>

          {/* API Key */}
          <div style={{ marginBottom: '16px' }}>
            <label
              style={{
                display: 'block',
                color: '#e0e0e0',
                fontSize: '13px',
                marginBottom: '6px',
              }}
            >
              API Key
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value)
                  setTestState('idle')
                  onReady(false)
                }}
                placeholder="sk-..."
                style={{
                  width: '100%',
                  padding: '8px 44px 8px 12px',
                  backgroundColor: '#0f0f23',
                  border: '1px solid #2a2a4a',
                  borderRadius: '4px',
                  color: '#e0e0e0',
                  fontSize: '14px',
                  boxSizing: 'border-box',
                }}
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                style={{
                  position: 'absolute',
                  right: '8px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  color: '#888',
                  cursor: 'pointer',
                  fontSize: '13px',
                  padding: '2px 4px',
                }}
              >
                {showKey ? 'Hide' : 'Show'}
              </button>
            </div>
            <p style={{ color: '#888', fontSize: '12px', margin: '6px 0 0' }}>
              Optional for local models like Ollama
            </p>
          </div>

          {/* Test connection button */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <button
              onClick={() => void handleTest()}
              disabled={testState === 'testing' || !endpoint.trim()}
              style={{
                padding: '10px 20px',
                backgroundColor:
                  testState === 'testing' || !endpoint.trim() ? '#2a2a4a' : '#4A90D9',
                color: '#fff',
                border: 'none',
                borderRadius: '6px',
                cursor:
                  testState === 'testing' || !endpoint.trim() ? 'not-allowed' : 'pointer',
                opacity: testState === 'testing' || !endpoint.trim() ? 0.5 : 1,
                fontSize: '14px',
              }}
            >
              {testState === 'testing' ? 'Testing...' : 'Test Connection'}
            </button>

            {testState === 'success' && (
              <span style={{ color: '#4CAF50', fontSize: '14px' }}>&#10003; {testMessage}</span>
            )}
            {testState === 'error' && (
              <span style={{ color: '#F44336', fontSize: '14px' }}>&#10007; {testMessage}</span>
            )}
          </div>
        </div>
      )}

      {/* Skip option */}
      <div style={{ textAlign: 'center', marginTop: '20px' }}>
        <button
          onClick={handleSkip}
          style={{
            background: 'none',
            border: 'none',
            color: '#888',
            cursor: 'pointer',
            fontSize: '13px',
            textDecoration: 'underline',
          }}
        >
          Skip for now
        </button>
      </div>
    </div>
  )
}
