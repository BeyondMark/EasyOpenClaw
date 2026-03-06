import { Link } from 'react-router-dom'
import { useConfig } from '../hooks/useConfig.js'
import { useUiPreferences } from '../ui/preferences.js'

const cardStyle: React.CSSProperties = {
  backgroundColor: 'var(--color-bg-elevated)',
  border: '1px solid var(--color-border-subtle)',
  borderRadius: '8px',
  padding: '16px 20px',
}

const titleStyle: React.CSSProperties = {
  color: 'var(--color-text-primary)',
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
  const { t } = useUiPreferences()
  const { data, loading } = useConfig('llm')

  if (loading) {
    return (
      <div style={cardStyle}>
        <h3 style={titleStyle}>{t('llm.title')}</h3>
        <p style={{ color: 'var(--color-text-secondary)', margin: 0, fontSize: '14px' }}>
          {t('llm.loading')}
        </p>
      </div>
    )
  }

  const llm = data as LlmConfig | null

  const isConfigured = llm?.provider != null

  return (
    <div style={cardStyle}>
      <h3 style={titleStyle}>{t('llm.title')}</h3>

      {isConfigured ? (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
            <div
              style={{
                width: '10px',
                height: '10px',
                borderRadius: '50%',
                backgroundColor: llm?.enabled !== false ? 'var(--color-success)' : '#aaa',
              }}
            />
            <span style={{ color: 'var(--color-text-primary)', fontSize: '14px' }}>
              {llm?.provider}
            </span>
          </div>
          {llm?.model && (
            <p style={{ color: 'var(--color-text-secondary)', fontSize: '13px', margin: '0 0 8px 0' }}>
              {t('llm.model')}: {llm.model}
            </p>
          )}
          <Link
            to="/config/llm"
            style={{ color: 'var(--color-accent)', fontSize: '14px', textDecoration: 'none' }}
          >
            {t('llm.configure')}
          </Link>
        </div>
      ) : (
        <div>
          <p style={{ color: 'var(--color-text-secondary)', margin: '0 0 8px 0', fontSize: '14px' }}>
            {t('llm.notConfigured')}
          </p>
          <Link
            to="/config/llm"
            style={{ color: 'var(--color-accent)', fontSize: '14px', textDecoration: 'none' }}
          >
            {t('llm.configure')}
          </Link>
        </div>
      )}
    </div>
  )
}
