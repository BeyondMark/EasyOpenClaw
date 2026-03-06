import { useState, useCallback, useMemo } from 'react'
import { useConfig } from '../hooks/useConfig.js'
import { RESTART_REQUIRED_FIELDS, HOT_RELOAD_FIELDS } from '../../shared/reload-fields.js'
import { useUiPreferences } from '../ui/preferences.js'

interface GatewayFormData {
  port: number
  bind: string
  mode: string
  auth: {
    mode: 'none' | 'token' | 'basic'
    token?: string
    password?: string
    rateLimit: {
      maxRequests: number
      windowSeconds: number
    }
  }
  controlUi: {
    enabled: boolean
    path: string
  }
}

const DEFAULT_FORM: GatewayFormData = {
  port: 18789,
  bind: '0.0.0.0',
  mode: 'standalone',
  auth: {
    mode: 'none',
    rateLimit: {
      maxRequests: 100,
      windowSeconds: 60,
    },
  },
  controlUi: {
    enabled: true,
    path: '/control',
  },
}

type SaveBanner =
  | { type: 'none' }
  | { type: 'restart'; message: string }
  | { type: 'hotReload'; message: string }

function fieldMatchesPattern(field: string, pattern: string): boolean {
  if (pattern.endsWith('.*')) {
    return field.startsWith(pattern.slice(0, -1))
  }
  return field === pattern
}

function getChangedFields(original: GatewayFormData, current: GatewayFormData): string[] {
  const changed: string[] = []
  if (original.port !== current.port) changed.push('gateway.port')
  if (original.bind !== current.bind) changed.push('gateway.bind')
  if (original.mode !== current.mode) changed.push('gateway.mode')
  if (original.auth.mode !== current.auth.mode) changed.push('gateway.auth.mode')
  if (original.auth.token !== current.auth.token) changed.push('gateway.auth.token')
  if (original.auth.password !== current.auth.password) changed.push('gateway.auth.password')
  if (original.auth.rateLimit.maxRequests !== current.auth.rateLimit.maxRequests)
    changed.push('gateway.auth.rateLimit.maxRequests')
  if (original.auth.rateLimit.windowSeconds !== current.auth.rateLimit.windowSeconds)
    changed.push('gateway.auth.rateLimit.windowSeconds')
  if (original.controlUi.enabled !== current.controlUi.enabled)
    changed.push('gateway.controlUi.enabled')
  if (original.controlUi.path !== current.controlUi.path) changed.push('gateway.controlUi.path')
  return changed
}

function parseGatewayData(data: unknown): GatewayFormData {
  if (!data) return DEFAULT_FORM
  const d = data as Record<string, unknown>
  const auth = (d.auth ?? {}) as Record<string, unknown>
  const rateLimit = (auth.rateLimit ?? {}) as Record<string, unknown>
  const controlUi = (d.controlUi ?? {}) as Record<string, unknown>
  return {
    port: (d.port as number) ?? DEFAULT_FORM.port,
    bind: (d.bind as string) ?? DEFAULT_FORM.bind,
    mode: (d.mode as string) ?? DEFAULT_FORM.mode,
    auth: {
      mode: (auth.mode as 'none' | 'token' | 'basic') ?? 'none',
      token: auth.token as string | undefined,
      password: auth.password as string | undefined,
      rateLimit: {
        maxRequests: (rateLimit.maxRequests as number) ?? DEFAULT_FORM.auth.rateLimit.maxRequests,
        windowSeconds:
          (rateLimit.windowSeconds as number) ?? DEFAULT_FORM.auth.rateLimit.windowSeconds,
      },
    },
    controlUi: {
      enabled: (controlUi.enabled as boolean) ?? DEFAULT_FORM.controlUi.enabled,
      path: (controlUi.path as string) ?? DEFAULT_FORM.controlUi.path,
    },
  }
}

const inputStyle: React.CSSProperties = {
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

const sectionStyle: React.CSSProperties = {
  backgroundColor: 'var(--color-bg-elevated)',
  borderRadius: '8px',
  border: '1px solid var(--color-border-subtle)',
  padding: '20px',
  marginBottom: '16px',
}

interface GatewayFormProps {
  initialData: unknown
  onSave: (data: GatewayFormData) => Promise<void>
}

function GatewayForm({ initialData, onSave }: GatewayFormProps): React.ReactElement {
  const { t } = useUiPreferences()
  const [form, setForm] = useState<GatewayFormData>(() => parseGatewayData(initialData))
  const [originalForm] = useState<GatewayFormData>(() => parseGatewayData(initialData))
  const [banner, setBanner] = useState<SaveBanner>({ type: 'none' })

  const portError = useMemo(() => {
    if (form.port < 1 || form.port > 65535) return t('config.gateway.portRangeError')
    return null
  }, [form.port, t])

  const handleSave = useCallback(async () => {
    if (portError) return
    const changedFields = getChangedFields(originalForm, form)
    if (changedFields.length === 0) return

    const needsRestart = changedFields.some((f) =>
      RESTART_REQUIRED_FIELDS.some((pattern) => fieldMatchesPattern(f, pattern)),
    )
    const isHotReload = changedFields.every((f) =>
      HOT_RELOAD_FIELDS.some((pattern) => fieldMatchesPattern(f, pattern)),
    )

    await onSave(form)

    if (needsRestart) {
      setBanner({
        type: 'restart',
        message: t('config.gateway.message.restartRequired'),
      })
    } else if (isHotReload) {
      setBanner({ type: 'hotReload', message: t('config.gateway.message.hotReloadApplied') })
    } else {
      setBanner({ type: 'none' })
    }
  }, [form, originalForm, portError, onSave, t])

  return (
    <div style={{ maxWidth: '720px' }}>
      {/* Page Header */}
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ color: 'var(--color-text-primary)', margin: '0 0 4px', fontSize: '24px', fontWeight: 600 }}>
          {t('config.gateway.title')}
        </h1>
      </div>

      {/* Banner */}
      {banner.type === 'restart' && (
        <div
          style={{
            backgroundColor: 'rgba(255, 193, 7, 0.1)',
            border: '1px solid var(--color-warning)',
            borderRadius: '6px',
            padding: '12px 16px',
            marginBottom: '16px',
            color: 'var(--color-warning)',
            fontSize: '14px',
          }}
        >
          {banner.message}
        </div>
      )}
      {banner.type === 'hotReload' && (
        <div
          style={{
            backgroundColor: 'rgba(76, 175, 80, 0.1)',
            border: '1px solid var(--color-success)',
            borderRadius: '6px',
            padding: '12px 16px',
            marginBottom: '16px',
            color: 'var(--color-success)',
            fontSize: '14px',
          }}
        >
          {banner.message}
        </div>
      )}

      {/* Network Section */}
      <div style={sectionStyle}>
        <h3 style={{ color: 'var(--color-text-primary)', margin: '0 0 16px', fontSize: '16px', fontWeight: 600 }}>
          {t('config.gateway.section.network')}
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
          <div>
            <label style={labelStyle}>{t('config.gateway.label.port')}</label>
            <input
              type="number"
              value={form.port}
              onChange={(e) => setForm({ ...form, port: Number(e.target.value) })}
              min={1}
              max={65535}
              style={{
                ...inputStyle,
                borderColor: portError ? 'var(--color-danger)' : 'var(--color-border-subtle)',
              }}
            />
            {portError && (
              <div style={{ color: 'var(--color-danger)', fontSize: '11px', marginTop: '4px' }}>
                {portError}
              </div>
            )}
          </div>
          <div>
            <label style={labelStyle}>{t('config.gateway.label.bindAddress')}</label>
            <input
              type="text"
              value={form.bind}
              onChange={(e) => setForm({ ...form, bind: e.target.value })}
              placeholder="0.0.0.0"
              style={inputStyle}
            />
          </div>
        </div>
        <div style={{ marginTop: '16px' }}>
          <label style={labelStyle}>{t('common.mode')}</label>
          <select
            value={form.mode}
            onChange={(e) => setForm({ ...form, mode: e.target.value })}
            style={{ ...inputStyle, cursor: 'pointer' }}
          >
            <option value="standalone">{t('config.gateway.option.standalone')}</option>
            <option value="cluster">{t('config.gateway.option.cluster')}</option>
            <option value="development">{t('config.gateway.option.development')}</option>
          </select>
        </div>
      </div>

      {/* Authentication Section */}
      <div style={sectionStyle}>
        <h3 style={{ color: 'var(--color-text-primary)', margin: '0 0 16px', fontSize: '16px', fontWeight: 600 }}>
          {t('config.gateway.section.auth')}
        </h3>
        <div>
          <label style={labelStyle}>{t('config.gateway.label.authMode')}</label>
          <select
            value={form.auth.mode}
            onChange={(e) =>
              setForm({
                ...form,
                auth: { ...form.auth, mode: e.target.value as 'none' | 'token' | 'basic' },
              })
            }
            style={{ ...inputStyle, cursor: 'pointer' }}
          >
            <option value="none">{t('common.none')}</option>
            <option value="token">{t('common.token')}</option>
            <option value="basic">{t('config.gateway.option.basic')}</option>
          </select>
        </div>

        {form.auth.mode === 'token' && (
          <div style={{ marginTop: '16px' }}>
            <label style={labelStyle}>{t('common.token')}</label>
            <input
              type="password"
              value={form.auth.token ?? ''}
              onChange={(e) =>
                setForm({ ...form, auth: { ...form.auth, token: e.target.value } })
              }
              placeholder={t('config.gateway.placeholder.token')}
              style={inputStyle}
            />
          </div>
        )}

        {form.auth.mode === 'basic' && (
          <div style={{ marginTop: '16px' }}>
            <label style={labelStyle}>{t('common.password')}</label>
            <input
              type="password"
              value={form.auth.password ?? ''}
              onChange={(e) =>
                setForm({ ...form, auth: { ...form.auth, password: e.target.value } })
              }
              placeholder={t('config.gateway.placeholder.password')}
              style={inputStyle}
            />
          </div>
        )}
      </div>

      {/* Rate Limiting Section */}
      <div style={sectionStyle}>
        <h3 style={{ color: 'var(--color-text-primary)', margin: '0 0 16px', fontSize: '16px', fontWeight: 600 }}>
          {t('config.gateway.section.rateLimit')}
        </h3>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
          <div>
            <label style={labelStyle}>{t('config.gateway.label.maxRequests')}</label>
            <input
              type="number"
              value={form.auth.rateLimit.maxRequests}
              onChange={(e) =>
                setForm({
                  ...form,
                  auth: {
                    ...form.auth,
                    rateLimit: { ...form.auth.rateLimit, maxRequests: Number(e.target.value) },
                  },
                })
              }
              min={0}
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>{t('config.gateway.label.windowSeconds')}</label>
            <input
              type="number"
              value={form.auth.rateLimit.windowSeconds}
              onChange={(e) =>
                setForm({
                  ...form,
                  auth: {
                    ...form.auth,
                    rateLimit: { ...form.auth.rateLimit, windowSeconds: Number(e.target.value) },
                  },
                })
              }
              min={1}
              style={inputStyle}
            />
          </div>
        </div>
      </div>

      {/* Control UI Section */}
      <div style={sectionStyle}>
        <h3 style={{ color: 'var(--color-text-primary)', margin: '0 0 16px', fontSize: '16px', fontWeight: 600 }}>
          {t('config.gateway.section.controlUi')}
        </h3>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
          <label style={{ color: 'var(--color-text-secondary)', fontSize: '12px' }}>
            {t('common.enabled')}
          </label>
          <div
            onClick={() =>
              setForm({
                ...form,
                controlUi: { ...form.controlUi, enabled: !form.controlUi.enabled },
              })
            }
            style={{
              width: '44px',
              height: '22px',
              borderRadius: '11px',
              backgroundColor: form.controlUi.enabled ? 'var(--color-success)' : 'var(--color-border-subtle)',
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
                backgroundColor: 'var(--color-text-on-accent)',
                position: 'absolute',
                top: '2px',
                left: form.controlUi.enabled ? '24px' : '2px',
                transition: 'left 0.2s',
              }}
            />
          </div>
        </div>
        <div>
          <label style={labelStyle}>{t('common.path')}</label>
          <input
            type="text"
            value={form.controlUi.path}
            onChange={(e) =>
              setForm({ ...form, controlUi: { ...form.controlUi, path: e.target.value } })
            }
            placeholder="/control"
            style={inputStyle}
          />
        </div>
      </div>

      {/* Save Button */}
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button
          type="button"
          onClick={handleSave}
          disabled={!!portError}
          style={{
            padding: '8px 16px',
            borderRadius: '6px',
            border: 'none',
            backgroundColor: portError ? 'var(--color-border-subtle)' : 'var(--color-success)',
            color: 'var(--color-text-primary)',
            cursor: portError ? 'not-allowed' : 'pointer',
            fontSize: '14px',
          }}
        >
          {t('common.save')}
        </button>
      </div>
    </div>
  )
}

export default function ConfigGateway(): React.ReactElement {
  const { t } = useUiPreferences()
  const { data, loading, error, update } = useConfig('gateway')

  const handleSave = useCallback(
    async (formData: GatewayFormData) => {
      await update('gateway', formData)
    },
    [update],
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

  return <GatewayForm key={String(data)} initialData={data} onSave={handleSave} />
}
