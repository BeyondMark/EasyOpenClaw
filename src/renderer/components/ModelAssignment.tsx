import { useUiPreferences } from '../ui/preferences.js'

interface ModelAssignmentProps {
  models: string[]
  defaultModel?: string
  fallbackModel?: string
  pdfModel?: string
  onChange: (field: 'defaultModel' | 'fallbackModel' | 'pdfModel', value: string) => void
}

const selectStyle: React.CSSProperties = {
  backgroundColor: 'var(--color-bg-canvas)',
  border: '1px solid var(--color-border-subtle)',
  color: 'var(--color-text-primary)',
  padding: '8px 12px',
  borderRadius: '4px',
  width: '100%',
  fontSize: '14px',
  boxSizing: 'border-box',
}

const labelStyle: React.CSSProperties = {
  color: 'var(--color-text-secondary)',
  fontSize: '12px',
  marginBottom: '4px',
  display: 'block',
}

const fields = [
  { key: 'defaultModel' as const, label: 'Default Model' },
  { key: 'fallbackModel' as const, label: 'Fallback Model' },
  { key: 'pdfModel' as const, label: 'PDF Model' },
] as const

export default function ModelAssignment({
  models,
  defaultModel,
  fallbackModel,
  pdfModel,
  onChange,
}: ModelAssignmentProps): React.ReactElement {
  const { t } = useUiPreferences()
  const hasModels = models.length > 0
  const values: Record<string, string | undefined> = {
    defaultModel,
    fallbackModel,
    pdfModel,
  }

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
      <h3 style={{ color: 'var(--color-text-primary)', margin: '0 0 16px', fontSize: '16px', fontWeight: 600 }}>
        {t('config.llm.modelAssignment.title')}
      </h3>
      <div style={{ display: 'grid', gap: '16px' }}>
        {fields.map(({ key, label }) => (
          <div key={key}>
            <label style={labelStyle}>{t(`config.llm.modelAssignment.field.${key}`, label)}</label>
            <select
              value={values[key] ?? ''}
              onChange={(e) => onChange(key, e.target.value)}
              disabled={!hasModels}
              style={{
                ...selectStyle,
                opacity: hasModels ? 1 : 0.5,
                cursor: hasModels ? 'pointer' : 'not-allowed',
              }}
            >
              {hasModels ? (
                <>
                  <option value="">{t('common.none')}</option>
                  {models.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </>
              ) : (
                <option value="">{t('config.llm.modelAssignment.addProviderFirst')}</option>
              )}
            </select>
          </div>
        ))}
      </div>
    </div>
  )
}
