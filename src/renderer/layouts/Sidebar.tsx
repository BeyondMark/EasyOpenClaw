import { NavLink } from 'react-router-dom'
import { useGatewayStatus } from '../hooks/useGatewayStatus.js'
import { useUiPreferences } from '../ui/preferences.js'
import type { TranslationKey } from '../ui/translations.js'

interface NavItem {
  path: string
  labelKey: string
  icon: string
  groupKey?: string
}

const navItems: NavItem[] = [
  { path: '/', labelKey: 'nav.dashboard', icon: '\u{1F4CA}' },
  { path: '/instance', labelKey: 'nav.instance', icon: '\u{1F4E6}' },
  { path: '/config/llm', labelKey: 'nav.aiModels', icon: '\u{1F916}', groupKey: 'group.openclaw' },
  { path: '/config/channels', labelKey: 'nav.channels', icon: '\u{1F4AC}', groupKey: 'group.openclaw' },
  { path: '/config/gateway', labelKey: 'nav.gateway', icon: '\u{1F310}', groupKey: 'group.openclaw' },
  { path: '/config/skills', labelKey: 'nav.skills', icon: '\u26A1', groupKey: 'group.openclaw' },
  { path: '/config/advanced', labelKey: 'nav.advanced', icon: '\u2699\uFE0F', groupKey: 'group.openclaw' },
  { path: '/logs', labelKey: 'nav.logs', icon: '\u{1F4DD}' },
  { path: '/settings', labelKey: 'nav.settings', icon: '\u{1F527}' },
]

const STATUS_COLORS: Record<string, string> = {
  stopped: 'var(--color-text-muted)',
  starting: 'var(--color-accent)',
  running: 'var(--color-success)',
  unhealthy: 'var(--color-warning)',
  stopping: 'var(--color-accent)',
  crashed: 'var(--color-danger)',
  repairing: 'var(--color-accent)',
  failed: 'var(--color-danger)',
}

const STATUS_LABEL_KEYS: Record<string, TranslationKey> = {
  stopped: 'status.stopped',
  starting: 'status.starting',
  running: 'status.running',
  unhealthy: 'status.unhealthy',
  stopping: 'status.stopping',
  crashed: 'status.crashed',
  repairing: 'status.repairing',
  failed: 'status.failed',
}

const navItemsWithGroupHeader = navItems.map((item, index) => {
  const prevGroup = index > 0 ? navItems[index - 1].groupKey : undefined
  const showGroup = Boolean(item.groupKey && item.groupKey !== prevGroup)
  return { ...item, showGroup }
})

export function Sidebar(): React.ReactElement {
  const { status } = useGatewayStatus()
  const { t } = useUiPreferences()

  const statusLabelKey = STATUS_LABEL_KEYS[status] ?? 'status.failed'

  return (
    <nav className="sidebar">
      <div className="sidebar-brand">
        <span className="sidebar-brand-dot" />
        <div>
          <p className="sidebar-brand-title">{t('app.name')}</p>
          <p className="sidebar-brand-subtitle">{t('app.tagline')}</p>
        </div>
      </div>

      <div className="sidebar-scroll">
        {navItemsWithGroupHeader.map((item) => (
          <div key={item.path}>
            {item.showGroup && <div className="sidebar-group">{t(item.groupKey ?? 'group.openclaw')}</div>}
            <NavLink
              to={item.path}
              end={item.path === '/'}
              className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
            >
              <span>{item.icon}</span>
              <span>{t(item.labelKey)}</span>
            </NavLink>
          </div>
        ))}
      </div>

      <div className="sidebar-footer">
        <span
          className="sidebar-status-dot"
          style={{ backgroundColor: STATUS_COLORS[status] || 'var(--color-text-muted)' }}
        />
        <span>
          {t('sidebar.gateway')}: {t(statusLabelKey, status)}
        </span>
      </div>
    </nav>
  )
}
