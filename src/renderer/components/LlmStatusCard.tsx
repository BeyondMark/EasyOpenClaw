import { Link } from 'react-router-dom'
import { useConfig } from '../hooks/useConfig.js'

const cardStyle: React.CSSProperties = {
  backgroundColor: '#1a1a2e',
  border: '1px solid #2a2a4a',
  borderRadius: '8px',
  padding: '16px 20px',
}

const titleStyle: React.CSSProperties = {
  color: '#fff',
  fontSize: '16px',
  fontWeight: 'bold',
  margin: '0 0 12px 0',
}

interface LlmConfig {
  provider?: string
  model?: string
  enabled?: boolean
}

export function LlmStatusCard(): React.ReactElement {
  const { data, loading } = useConfig('llm')

  if (loading) {
    return (
      <div style={cardStyle}>
        <h3 style={titleStyle}>AI Model</h3>
        <p style={{ color: '#aaa', margin: 0, fontSize: '14px' }}>Loading...</p>
      </div>
    )
  }

  const llm = data as LlmConfig | null

  const isConfigured = llm?.provider != null

  return (
    <div style={cardStyle}>
      <h3 style={titleStyle}>AI Model</h3>

      {isConfigured ? (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
            <div
              style={{
                width: '10px',
                height: '10px',
                borderRadius: '50%',
                backgroundColor: llm?.enabled !== false ? '#4CAF50' : '#aaa',
              }}
            />
            <span style={{ color: '#e0e0e0', fontSize: '14px' }}>
              {llm?.provider}
            </span>
          </div>
          {llm?.model && (
            <p style={{ color: '#aaa', fontSize: '13px', margin: '0 0 8px 0' }}>
              Model: {llm.model}
            </p>
          )}
          <Link
            to="/config/llm"
            style={{ color: '#4A90D9', fontSize: '14px', textDecoration: 'none' }}
          >
            Configure
          </Link>
        </div>
      ) : (
        <div>
          <p style={{ color: '#aaa', margin: '0 0 8px 0', fontSize: '14px' }}>
            Not configured
          </p>
          <Link
            to="/config/llm"
            style={{ color: '#4A90D9', fontSize: '14px', textDecoration: 'none' }}
          >
            Configure
          </Link>
        </div>
      )}
    </div>
  )
}
