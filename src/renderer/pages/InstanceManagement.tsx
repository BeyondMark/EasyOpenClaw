import { useState } from 'react'
import { useLifecycle } from '../hooks/useLifecycle.js'
import { useUiPreferences } from '../ui/preferences.js'
import type { UninstallScope } from '../../daemon/lifecycle/types.js'

/* ---------- Badge ---------- */

function Badge({ label, active, color }: { label: string; active: boolean; color?: string }): React.ReactElement {
  const bg = active
    ? (color ?? 'var(--color-success)')
    : 'var(--color-text-muted)'
  return (
    <span
      style={{
        display: 'inline-block',
        padding: '2px 10px',
        borderRadius: '9999px',
        fontSize: '12px',
        fontWeight: 600,
        color: '#fff',
        backgroundColor: bg,
      }}
    >
      {label}
    </span>
  )
}

/* ---------- StatusPanel ---------- */

function StatusPanel({ t, status }: {
  t: (key: string, fallback?: string) => string
  status: NonNullable<ReturnType<typeof useLifecycle>['status']>
}): React.ReactElement {
  const deps = status.dependencies
  return (
    <section style={{ marginBottom: '24px' }}>
      <h2 style={{ color: 'var(--color-text-primary)', fontSize: '16px', margin: '0 0 12px' }}>
        {t('instance.status.title')}
      </h2>
      <div
        style={{
          backgroundColor: 'var(--color-bg-elevated)',
          border: '1px solid var(--color-border-subtle)',
          borderRadius: '8px',
          padding: '16px',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '12px',
          alignItems: 'center',
        }}
      >
        <Badge label={status.installed ? t('instance.badge.installed') : t('instance.badge.notInstalled')} active={status.installed} />
        {status.version && (
          <span style={{ color: 'var(--color-text-secondary)', fontSize: '13px' }}>
            v{status.version}
          </span>
        )}
        <Badge
          label={status.running ? t('instance.badge.running') : t('instance.badge.stopped')}
          active={status.running}
          color={status.running ? 'var(--color-success)' : undefined}
        />
      </div>

      {/* Dependencies */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '12px' }}>
        <Badge
          label={`Node ${deps.node.version ?? '?'}${deps.node.sufficient ? '' : ` (${t('instance.dep.insufficient')})`}`}
          active={deps.node.installed && deps.node.sufficient}
        />
        <Badge
          label={`${deps.packageManager.name ?? 'pkg'} ${deps.packageManager.version ?? '?'}`}
          active={deps.packageManager.installed}
        />
        <Badge
          label={`Python ${deps.python.version ?? '?'}`}
          active={deps.python.installed}
        />
        {deps.desktopApp && (
          <Badge
            label={`Desktop App ${deps.desktopApp.version ?? '?'}`}
            active={deps.desktopApp.installed}
          />
        )}
      </div>
    </section>
  )
}

/* ---------- ActionBar ---------- */

function ActionBar({ t, status, isOperating, actions }: {
  t: (key: string, fallback?: string) => string
  status: NonNullable<ReturnType<typeof useLifecycle>['status']>
  isOperating: boolean
  actions: ReturnType<typeof useLifecycle>
}): React.ReactElement {
  const [updateInfo, setUpdateInfo] = useState<{ hasUpdate: boolean; latestVersion: string } | null>(null)

  const handleCheckUpdate = async () => {
    const res = await actions.checkUpdate()
    if (res) setUpdateInfo(res)
  }

  const btnStyle = (disabled: boolean): React.CSSProperties => ({
    padding: '6px 16px',
    borderRadius: '6px',
    fontSize: '13px',
    fontWeight: 600,
    border: '1px solid var(--color-border-subtle)',
    backgroundColor: disabled ? 'var(--color-bg-elevated)' : 'var(--color-accent)',
    color: disabled ? 'var(--color-text-muted)' : '#fff',
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.5 : 1,
  })

  return (
    <section style={{ marginBottom: '24px' }}>
      <h2 style={{ color: 'var(--color-text-primary)', fontSize: '16px', margin: '0 0 12px' }}>
        {t('instance.actions.title')}
      </h2>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
        <button
          type="button"
          disabled={status.installed || isOperating}
          style={btnStyle(status.installed || isOperating)}
          onClick={actions.install}
        >
          {t('instance.action.install')}
        </button>
        <button
          type="button"
          disabled={!status.installed || status.running || isOperating}
          style={btnStyle(!status.installed || status.running || isOperating)}
          onClick={actions.start}
        >
          {t('instance.action.start')}
        </button>
        <button
          type="button"
          disabled={!status.running || isOperating}
          style={btnStyle(!status.running || isOperating)}
          onClick={actions.stop}
        >
          {t('instance.action.stop')}
        </button>
        <button
          type="button"
          disabled={!status.running || isOperating}
          style={btnStyle(!status.running || isOperating)}
          onClick={async () => { await actions.stop(); await actions.start() }}
        >
          {t('instance.action.restart')}
        </button>

        {/* Upgrade: show Check Update first, then Upgrade if available */}
        {updateInfo?.hasUpdate ? (
          <button
            type="button"
            disabled={!status.installed || isOperating}
            style={btnStyle(!status.installed || isOperating)}
            onClick={actions.upgrade}
          >
            {t('instance.action.upgrade')} → {updateInfo.latestVersion}
          </button>
        ) : (
          <button
            type="button"
            disabled={!status.installed || isOperating}
            style={btnStyle(!status.installed || isOperating)}
            onClick={handleCheckUpdate}
          >
            {t('instance.action.checkUpdate')}
          </button>
        )}
      </div>
    </section>
  )
}

/* ---------- ProgressPanel ---------- */

const STEP_STATUS_COLORS: Record<string, string> = {
  running: 'var(--color-accent)',
  success: 'var(--color-success)',
  skipped: 'var(--color-warning)',
  failed: 'var(--color-danger)',
}

function ProgressPanel({ t, progress }: {
  t: (key: string, fallback?: string) => string
  progress: NonNullable<ReturnType<typeof useLifecycle>['progress']>
}): React.ReactElement {
  return (
    <section style={{ marginBottom: '24px' }}>
      <h2 style={{ color: 'var(--color-text-primary)', fontSize: '16px', margin: '0 0 12px' }}>
        {t('instance.progress.title')}
      </h2>
      <div
        style={{
          backgroundColor: 'var(--color-bg-elevated)',
          border: '1px solid var(--color-border-subtle)',
          borderRadius: '8px',
          padding: '16px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
          <span style={{ color: 'var(--color-text-primary)', fontSize: '14px', fontWeight: 600 }}>
            {progress.stepName}
          </span>
          <span style={{ color: 'var(--color-text-secondary)', fontSize: '13px' }}>
            {t('instance.progress.step')} {progress.stepIndex + 1}/{progress.totalSteps}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span
            style={{
              display: 'inline-block',
              width: '8px',
              height: '8px',
              borderRadius: '50%',
              backgroundColor: STEP_STATUS_COLORS[progress.status] ?? 'var(--color-text-muted)',
            }}
          />
          <span style={{ color: STEP_STATUS_COLORS[progress.status] ?? 'var(--color-text-secondary)', fontSize: '13px' }}>
            {t(`instance.progress.status.${progress.status}`)}
          </span>
        </div>
        {progress.message && (
          <p style={{ color: 'var(--color-text-secondary)', fontSize: '12px', margin: '8px 0 0' }}>
            {progress.message}
          </p>
        )}
      </div>
    </section>
  )
}

/* ---------- UninstallDialog ---------- */

function UninstallDialog({ t, onConfirm, onCancel }: {
  t: (key: string, fallback?: string) => string
  onConfirm: (scope: UninstallScope) => void
  onCancel: () => void
}): React.ReactElement {
  const [scope, setScope] = useState<UninstallScope>({
    removeConfig: false,
    removeData: false,
    removeDesktopApp: false,
  })

  const toggle = (key: keyof UninstallScope) =>
    setScope((prev) => ({ ...prev, [key]: !prev[key] }))

  const checkboxRow = (key: keyof UninstallScope, label: string) => (
    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '14px', color: 'var(--color-text-primary)' }}>
      <input type="checkbox" checked={scope[key]} onChange={() => toggle(key)} />
      {label}
    </label>
  )

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0,0,0,0.5)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
      }}
    >
      <div
        style={{
          backgroundColor: 'var(--color-bg-elevated)',
          border: '1px solid var(--color-border-subtle)',
          borderRadius: '12px',
          padding: '24px',
          minWidth: '360px',
          maxWidth: '480px',
        }}
      >
        <h3 style={{ color: 'var(--color-text-primary)', fontSize: '16px', margin: '0 0 16px' }}>
          {t('instance.uninstall.title')}
        </h3>
        <p style={{ color: 'var(--color-text-secondary)', fontSize: '13px', margin: '0 0 16px' }}>
          {t('instance.uninstall.description')}
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '20px' }}>
          {checkboxRow('removeConfig', t('instance.uninstall.removeConfig'))}
          {checkboxRow('removeData', t('instance.uninstall.removeData'))}
          {checkboxRow('removeDesktopApp', t('instance.uninstall.removeDesktopApp'))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
          <button
            type="button"
            style={{
              padding: '6px 16px',
              borderRadius: '6px',
              fontSize: '13px',
              border: '1px solid var(--color-border-subtle)',
              backgroundColor: 'transparent',
              color: 'var(--color-text-primary)',
              cursor: 'pointer',
            }}
            onClick={onCancel}
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            style={{
              padding: '6px 16px',
              borderRadius: '6px',
              fontSize: '13px',
              fontWeight: 600,
              border: 'none',
              backgroundColor: 'var(--color-danger)',
              color: '#fff',
              cursor: 'pointer',
            }}
            onClick={() => onConfirm(scope)}
          >
            {t('instance.uninstall.confirm')}
          </button>
        </div>
      </div>
    </div>
  )
}

/* ---------- Page ---------- */

/* ---------- ErrorBanner ---------- */

function ErrorBanner({ message, onDismiss }: { message: string; onDismiss: () => void }): React.ReactElement {
  return (
    <div
      style={{
        backgroundColor: 'var(--color-danger)',
        color: '#fff',
        padding: '10px 16px',
        borderRadius: '8px',
        marginBottom: '16px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        fontSize: '13px',
      }}
    >
      <span>{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        style={{
          background: 'none',
          border: 'none',
          color: '#fff',
          cursor: 'pointer',
          fontSize: '16px',
          lineHeight: 1,
          padding: '0 0 0 12px',
        }}
      >
        ×
      </button>
    </div>
  )
}

/* ---------- Page ---------- */

export default function InstanceManagement(): React.ReactElement {
  const { t } = useUiPreferences()
  const lifecycle = useLifecycle()
  const { status, progress, isOperating, error, clearError } = lifecycle
  const [showUninstall, setShowUninstall] = useState(false)

  if (!status) {
    return (
      <div style={{ padding: '32px', color: 'var(--color-text-secondary)' }}>
        <p>{t('common.loading')}</p>
      </div>
    )
  }

  const uninstallDisabled = !status.installed || status.running || isOperating

  return (
    <div style={{ padding: '32px', maxWidth: '900px' }}>
      <h1 style={{ color: 'var(--color-text-primary)', fontSize: '24px', margin: '0 0 4px' }}>
        {t('instance.title')}
      </h1>
      <p style={{ color: 'var(--color-text-secondary)', fontSize: '14px', margin: '0 0 32px' }}>
        {t('instance.description')}
      </p>

      {error && <ErrorBanner message={error} onDismiss={clearError} />}

      <StatusPanel t={t} status={status} />

      <ActionBar t={t} status={status} isOperating={isOperating} actions={lifecycle} />

      {/* Uninstall button — separate from ActionBar for safety */}
      <div style={{ marginBottom: '24px' }}>
        <button
          type="button"
          disabled={uninstallDisabled}
          style={{
            padding: '6px 16px',
            borderRadius: '6px',
            fontSize: '13px',
            fontWeight: 600,
            border: '1px solid var(--color-danger)',
            backgroundColor: 'transparent',
            color: uninstallDisabled ? 'var(--color-text-muted)' : 'var(--color-danger)',
            cursor: uninstallDisabled ? 'not-allowed' : 'pointer',
            opacity: uninstallDisabled ? 0.5 : 1,
          }}
          onClick={() => setShowUninstall(true)}
        >
          {t('instance.action.uninstall')}
        </button>
      </div>

      {(isOperating || progress) && progress && (
        <ProgressPanel t={t} progress={progress} />
      )}

      {showUninstall && (
        <UninstallDialog
          t={t}
          onConfirm={(scope) => {
            setShowUninstall(false)
            lifecycle.uninstall(scope)
          }}
          onCancel={() => setShowUninstall(false)}
        />
      )}
    </div>
  )
}
