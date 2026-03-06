import { useState, useCallback, useMemo } from 'react'
import { useConfig } from '../hooks/useConfig.js'
import { useUiPreferences } from '../ui/preferences.js'

interface SkillEntry {
  name: string
  description: string
  enabled: boolean
  apiKey?: string
  needsApiKey?: boolean
}

interface SkillsConfigData {
  _version: number
  allowBundled: boolean
  entries: SkillEntry[]
  [key: string]: unknown
}

export default function ConfigSkills(): React.ReactElement {
  const { t } = useUiPreferences()
  const { data, loading, error, update } = useConfig('skills')
  const [expandedSkill, setExpandedSkill] = useState<string | null>(null)

  const configData = data as SkillsConfigData | null
  const skills = useMemo(() => configData?.entries ?? [], [configData])
  const allowBundled = configData?.allowBundled ?? true

  const handleToggleBundled = useCallback(async () => {
    await update('skills', { ...configData, allowBundled: !allowBundled })
  }, [configData, allowBundled, update])

  const handleToggleSkill = useCallback(
    async (name: string) => {
      const updated = skills.map((s) => (s.name === name ? { ...s, enabled: !s.enabled } : s))
      await update('skills', { ...configData, entries: updated })
    },
    [skills, configData, update],
  )

  const handleApiKeyChange = useCallback(
    async (name: string, apiKey: string) => {
      const updated = skills.map((s) => (s.name === name ? { ...s, apiKey } : s))
      await update('skills', { ...configData, entries: updated })
    },
    [skills, configData, update],
  )

  if (loading) {
    return (
      <div style={{ color: 'var(--color-text-secondary)', padding: '40px', textAlign: 'center' }}>
        {t('common.loadingConfiguration')}
      </div>
    )
  }

  if (error) {
    return (
      <div style={{ color: 'var(--color-danger)', padding: '40px', textAlign: 'center' }}>
        {t('common.errorPrefix')}: {error}
      </div>
    )
  }

  return (
    <div style={{ maxWidth: '720px' }}>
      {/* Page Header */}
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ color: 'var(--color-text-primary)', margin: '0 0 4px', fontSize: '24px', fontWeight: 600 }}>
          {t('config.skills.title')}
        </h1>
        <p style={{ color: 'var(--color-text-secondary)', margin: 0, fontSize: '14px' }}>
          {t('config.skills.description')}
        </p>
      </div>

      {/* Allow Bundled Toggle */}
      <div
        style={{
          backgroundColor: 'var(--color-bg-elevated)',
          borderRadius: '8px',
          border: '1px solid var(--color-border-subtle)',
          padding: '16px 20px',
          marginBottom: '16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div>
          <div style={{ color: 'var(--color-text-primary)', fontSize: '14px', fontWeight: 600 }}>
            {t('config.skills.allowBundledTitle')}
          </div>
          <div style={{ color: 'var(--color-text-secondary)', fontSize: '12px', marginTop: '2px' }}>
            {t('config.skills.allowBundledDescription')}
          </div>
        </div>
        <div
          onClick={handleToggleBundled}
          style={{
            width: '44px',
            height: '22px',
            borderRadius: '11px',
            backgroundColor: allowBundled ? 'var(--color-success)' : 'var(--color-border-subtle)',
            cursor: 'pointer',
            position: 'relative',
            transition: 'background-color 0.2s',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              width: '18px',
              height: '18px',
              borderRadius: '50%',
              backgroundColor: 'var(--color-text-on-accent)',
              position: 'absolute',
              top: '2px',
              left: allowBundled ? '24px' : '2px',
              transition: 'left 0.2s',
            }}
          />
        </div>
      </div>

      {/* Info text */}
      <div
        style={{
          color: 'var(--color-success)',
          fontSize: '12px',
          marginBottom: '16px',
          padding: '0 4px',
        }}
      >
        {t('config.skills.applyImmediate')}
      </div>

      {/* Skills List */}
      {skills.length === 0 ? (
        <div
          style={{
            backgroundColor: 'var(--color-bg-elevated)',
            borderRadius: '8px',
            border: '1px solid var(--color-border-subtle)',
            padding: '40px',
            textAlign: 'center',
            color: 'var(--color-text-secondary)',
            fontSize: '14px',
          }}
        >
          {t('config.skills.noSkills')}
        </div>
      ) : (
        <div>
          {skills.map((skill) => (
            <div
              key={skill.name}
              style={{
                backgroundColor: 'var(--color-bg-elevated)',
                borderRadius: '8px',
                border: '1px solid var(--color-border-subtle)',
                marginBottom: '8px',
                overflow: 'hidden',
              }}
            >
              {/* Skill Row */}
              <div
                style={{
                  padding: '16px 20px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '16px',
                  cursor: skill.needsApiKey ? 'pointer' : 'default',
                }}
                onClick={() => {
                  if (skill.needsApiKey) {
                    setExpandedSkill(expandedSkill === skill.name ? null : skill.name)
                  }
                }}
              >
                {/* Skill Info */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ color: 'var(--color-text-primary)', fontSize: '14px', fontWeight: 600 }}>
                    {skill.name}
                  </div>
                  <div
                    style={{
                      color: 'var(--color-text-secondary)',
                      fontSize: '12px',
                      marginTop: '2px',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {skill.description}
                  </div>
                </div>

                {/* Expand indicator */}
                {skill.needsApiKey && (
                  <span style={{ color: 'var(--color-text-secondary)', fontSize: '12px' }}>
                    {expandedSkill === skill.name ? '▲' : '▼'}
                  </span>
                )}

                {/* Toggle */}
                <div
                  onClick={(e) => {
                    e.stopPropagation()
                    handleToggleSkill(skill.name)
                  }}
                  style={{
                    width: '44px',
                    height: '22px',
                    borderRadius: '11px',
                    backgroundColor: skill.enabled ? 'var(--color-success)' : 'var(--color-border-subtle)',
                    cursor: 'pointer',
                    position: 'relative',
                    transition: 'background-color 0.2s',
                    flexShrink: 0,
                  }}
                >
                  <div
                    style={{
                      width: '18px',
                      height: '18px',
                      borderRadius: '50%',
                      backgroundColor: 'var(--color-text-on-accent)',
                      position: 'absolute',
                      top: '2px',
                      left: skill.enabled ? '24px' : '2px',
                      transition: 'left 0.2s',
                    }}
                  />
                </div>
              </div>

              {/* Expanded Settings */}
              {expandedSkill === skill.name && skill.needsApiKey && (
                <div
                  style={{
                    padding: '0 20px 16px',
                    borderTop: '1px solid var(--color-border-subtle)',
                    paddingTop: '16px',
                  }}
                >
                  <label
                    style={{
                      color: 'var(--color-text-secondary)',
                      fontSize: '12px',
                      marginBottom: '4px',
                      display: 'block',
                    }}
                  >
                    {t('common.apiKey')}
                  </label>
                  <input
                    type="password"
                    value={skill.apiKey ?? ''}
                    onChange={(e) => handleApiKeyChange(skill.name, e.target.value)}
                    placeholder={t('config.skills.apiKeyPlaceholder')}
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
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
