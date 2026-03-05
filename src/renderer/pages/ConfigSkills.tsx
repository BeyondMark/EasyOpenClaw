import { useState, useCallback, useMemo } from 'react'
import { useConfig } from '../hooks/useConfig.js'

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
      <div style={{ color: '#aaa', padding: '40px', textAlign: 'center' }}>
        Loading configuration...
      </div>
    )
  }

  if (error) {
    return (
      <div style={{ color: '#F44336', padding: '40px', textAlign: 'center' }}>Error: {error}</div>
    )
  }

  return (
    <div style={{ maxWidth: '720px' }}>
      {/* Page Header */}
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ color: '#fff', margin: '0 0 4px', fontSize: '24px', fontWeight: 600 }}>
          Skills
        </h1>
        <p style={{ color: '#aaa', margin: 0, fontSize: '14px' }}>
          Manage OpenClaw skills and plugins
        </p>
      </div>

      {/* Allow Bundled Toggle */}
      <div
        style={{
          backgroundColor: '#1a1a2e',
          borderRadius: '8px',
          border: '1px solid #2a2a4a',
          padding: '16px 20px',
          marginBottom: '16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div>
          <div style={{ color: '#fff', fontSize: '14px', fontWeight: 600 }}>
            Allow Bundled Skills
          </div>
          <div style={{ color: '#aaa', fontSize: '12px', marginTop: '2px' }}>
            Enable the default skill set that ships with OpenClaw
          </div>
        </div>
        <div
          onClick={handleToggleBundled}
          style={{
            width: '44px',
            height: '22px',
            borderRadius: '11px',
            backgroundColor: allowBundled ? '#4CAF50' : '#2a2a4a',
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
              backgroundColor: '#fff',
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
          color: '#4CAF50',
          fontSize: '12px',
          marginBottom: '16px',
          padding: '0 4px',
        }}
      >
        Changes apply immediately without restart
      </div>

      {/* Skills List */}
      {skills.length === 0 ? (
        <div
          style={{
            backgroundColor: '#1a1a2e',
            borderRadius: '8px',
            border: '1px solid #2a2a4a',
            padding: '40px',
            textAlign: 'center',
            color: '#aaa',
            fontSize: '14px',
          }}
        >
          No skills installed
        </div>
      ) : (
        <div>
          {skills.map((skill) => (
            <div
              key={skill.name}
              style={{
                backgroundColor: '#1a1a2e',
                borderRadius: '8px',
                border: '1px solid #2a2a4a',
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
                  <div style={{ color: '#fff', fontSize: '14px', fontWeight: 600 }}>
                    {skill.name}
                  </div>
                  <div
                    style={{
                      color: '#aaa',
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
                  <span style={{ color: '#aaa', fontSize: '12px' }}>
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
                    backgroundColor: skill.enabled ? '#4CAF50' : '#2a2a4a',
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
                      backgroundColor: '#fff',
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
                    borderTop: '1px solid #2a2a4a',
                    paddingTop: '16px',
                  }}
                >
                  <label
                    style={{
                      color: '#aaa',
                      fontSize: '12px',
                      marginBottom: '4px',
                      display: 'block',
                    }}
                  >
                    API Key
                  </label>
                  <input
                    type="password"
                    value={skill.apiKey ?? ''}
                    onChange={(e) => handleApiKeyChange(skill.name, e.target.value)}
                    placeholder="Enter API key for this skill"
                    style={{
                      backgroundColor: '#0f0f23',
                      border: '1px solid #2a2a4a',
                      color: '#e0e0e0',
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
