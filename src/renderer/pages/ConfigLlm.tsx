import { useState, useCallback, useMemo } from 'react'
import type { LlmProviderConfig } from '../../shared/types.js'
import { useConfig } from '../hooks/useConfig.js'
import LlmProviderForm from '../components/LlmProviderForm.js'
import ModelAssignment from '../components/ModelAssignment.js'
import { useUiPreferences } from '../ui/preferences.js'

interface LlmConfigData {
  _version: number
  providers: LlmProviderConfig[]
  defaultModel?: string
  fallbackModel?: string
  pdfModel?: string
  [key: string]: unknown
}

export default function ConfigLlm(): React.ReactElement {
  const { t } = useUiPreferences()
  const { data, loading, error, update } = useConfig('llm')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [showAddForm, setShowAddForm] = useState(false)

  const configData = data as LlmConfigData | null
  const providers = useMemo(() => configData?.providers ?? [], [configData])

  const handleSaveProvider = useCallback(
    async (partial: Partial<LlmProviderConfig>) => {
      const updated = [...providers]
      const existingIndex = updated.findIndex((p) => p.id === partial.id)
      if (existingIndex >= 0) {
        updated[existingIndex] = { ...updated[existingIndex], ...partial }
      } else {
        const newProvider: LlmProviderConfig = {
          id: partial.id ?? crypto.randomUUID(),
          name: partial.name ?? '',
          protocol: partial.protocol ?? 'anthropic',
          baseUrl: partial.baseUrl ?? '',
          apiKeyRef: partial.apiKeyRef ?? '',
          priority: providers.length + 1,
          enabled: partial.enabled ?? true,
        }
        updated.push(newProvider)
      }
      await update('llm', { ...configData, providers: updated })
      setEditingId(null)
      setShowAddForm(false)
    },
    [providers, configData, update],
  )

  const handleDeleteProvider = useCallback(
    async (id: string) => {
      const updated = providers
        .filter((p) => p.id !== id)
        .map((p, i) => ({ ...p, priority: i + 1 }))
      await update('llm', { ...configData, providers: updated })
    },
    [providers, configData, update],
  )

  const handleReorder = useCallback(
    async (id: string, direction: 'up' | 'down') => {
      const sorted = [...providers].sort((a, b) => a.priority - b.priority)
      const idx = sorted.findIndex((p) => p.id === id)
      if (idx < 0) return
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1
      if (swapIdx < 0 || swapIdx >= sorted.length) return
      const temp = sorted[idx]
      sorted[idx] = sorted[swapIdx]
      sorted[swapIdx] = temp
      const reordered = sorted.map((p, i) => ({ ...p, priority: i + 1 }))
      await update('llm', { ...configData, providers: reordered })
    },
    [providers, configData, update],
  )

  const handleModelChange = useCallback(
    async (field: 'defaultModel' | 'fallbackModel' | 'pdfModel', value: string) => {
      await update('llm', { ...configData, [field]: value || undefined })
    },
    [configData, update],
  )

  const sortedProviders = useMemo(
    () => [...providers].sort((a, b) => a.priority - b.priority),
    [providers],
  )

  // Derive available model names from enabled providers
  const modelNames = useMemo(
    () => sortedProviders.filter((p) => p.enabled).map((p) => p.name),
    [sortedProviders],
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
          {t('config.llm.title')}
        </h1>
        <p style={{ color: 'var(--color-text-secondary)', margin: 0, fontSize: '14px' }}>
          {t('config.llm.description')}
        </p>
      </div>

      {/* Provider List */}
      <div style={{ marginBottom: '24px' }}>
        {sortedProviders.map((provider) =>
          editingId === provider.id ? (
            <LlmProviderForm
              key={provider.id}
              provider={provider}
              onSave={handleSaveProvider}
              onCancel={() => setEditingId(null)}
            />
          ) : (
            <div
              key={provider.id}
              style={{
                backgroundColor: 'var(--color-bg-elevated)',
                borderRadius: '8px',
                border: '1px solid var(--color-border-subtle)',
                padding: '16px 20px',
                marginBottom: '12px',
                display: 'flex',
                alignItems: 'center',
                gap: '16px',
              }}
            >
              {/* Priority Number */}
              <div
                style={{
                  color: 'var(--color-text-secondary)',
                  fontSize: '14px',
                  fontWeight: 600,
                  minWidth: '24px',
                  textAlign: 'center',
                }}
              >
                {provider.priority}
              </div>

              {/* Reorder Arrows */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <button
                  type="button"
                  onClick={() => handleReorder(provider.id, 'up')}
                  disabled={provider.priority <= 1}
                  style={{
                    background: 'none',
                    border: 'none',
                    color:
                      provider.priority <= 1
                        ? 'var(--color-text-disabled)'
                        : 'var(--color-text-secondary)',
                    cursor: provider.priority <= 1 ? 'default' : 'pointer',
                    padding: '0',
                    fontSize: '12px',
                    lineHeight: 1,
                  }}
                >
                  ▲
                </button>
                <button
                  type="button"
                  onClick={() => handleReorder(provider.id, 'down')}
                  disabled={provider.priority >= sortedProviders.length}
                  style={{
                    background: 'none',
                    border: 'none',
                    color:
                      provider.priority >= sortedProviders.length
                        ? 'var(--color-text-disabled)'
                        : 'var(--color-text-secondary)',
                    cursor: provider.priority >= sortedProviders.length ? 'default' : 'pointer',
                    padding: '0',
                    fontSize: '12px',
                    lineHeight: 1,
                  }}
                >
                  ▼
                </button>
              </div>

              {/* Enabled Dot */}
              <div
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  backgroundColor:
                    provider.enabled ? 'var(--color-success)' : 'var(--color-text-muted)',
                  flexShrink: 0,
                }}
              />

              {/* Provider Info */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    color: 'var(--color-text-primary)',
                    fontSize: '14px',
                    fontWeight: 600,
                    marginBottom: '4px',
                  }}
                >
                  {provider.name}
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '12px',
                  }}
                >
                  <span
                    style={{
                      padding: '2px 8px',
                      borderRadius: '4px',
                      backgroundColor:
                        provider.protocol === 'anthropic'
                          ? 'rgba(74, 144, 217, 0.15)'
                          : 'rgba(76, 175, 80, 0.15)',
                      color: provider.protocol === 'anthropic' ? 'var(--color-accent)' : 'var(--color-success)',
                      fontSize: '11px',
                      fontWeight: 500,
                    }}
                  >
                    {provider.protocol === 'anthropic'
                      ? t('config.llm.protocolAnthropic')
                      : t('config.llm.protocolOpenai')}
                  </span>
                  <span
                    style={{
                      color: 'var(--color-text-secondary)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {provider.baseUrl}
                  </span>
                </div>
              </div>

              {/* Actions */}
              <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={() => setEditingId(provider.id)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '6px',
                    border: '1px solid var(--color-border-subtle)',
                    backgroundColor: 'transparent',
                    color: 'var(--color-text-secondary)',
                    cursor: 'pointer',
                    fontSize: '13px',
                  }}
                >
                  {t('common.edit')}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteProvider(provider.id)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: '6px',
                    border: '1px solid var(--color-border-subtle)',
                    backgroundColor: 'transparent',
                    color: 'var(--color-danger)',
                    cursor: 'pointer',
                    fontSize: '13px',
                  }}
                >
                  {t('common.delete')}
                </button>
              </div>
            </div>
          ),
        )}

        {/* Empty state */}
        {sortedProviders.length === 0 && !showAddForm && (
          <div
            style={{
              backgroundColor: 'var(--color-bg-elevated)',
              borderRadius: '8px',
              border: '1px solid var(--color-border-subtle)',
              padding: '40px',
              textAlign: 'center',
              color: 'var(--color-text-secondary)',
              fontSize: '14px',
              marginBottom: '12px',
            }}
          >
            {t('config.llm.emptyProviders')}
          </div>
        )}

        {/* Add Provider Form */}
        {showAddForm && (
          <LlmProviderForm onSave={handleSaveProvider} onCancel={() => setShowAddForm(false)} />
        )}

        {/* Add Provider Button */}
        {!showAddForm && editingId === null && (
          <button
            type="button"
            onClick={() => setShowAddForm(true)}
            style={{
              padding: '8px 16px',
              borderRadius: '6px',
              border: 'none',
              backgroundColor: 'var(--color-accent)',
              color: 'var(--color-text-primary)',
              cursor: 'pointer',
              fontSize: '14px',
            }}
          >
            {t('config.llm.addProvider')}
          </button>
        )}
      </div>

      {/* Model Assignment */}
      <ModelAssignment
        models={modelNames}
        defaultModel={configData?.defaultModel}
        fallbackModel={configData?.fallbackModel}
        pdfModel={configData?.pdfModel}
        onChange={handleModelChange}
      />
    </div>
  )
}
