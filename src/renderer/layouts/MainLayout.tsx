import { Outlet, useLocation } from 'react-router-dom'
import { Sidebar } from './Sidebar.js'
import { useUiPreferences } from '../ui/preferences.js'
import type { TranslationKey } from '../ui/translations.js'

function getRouteTitle(pathname: string): TranslationKey {
  if (pathname === '/') return 'nav.dashboard'
  if (pathname.startsWith('/config/llm')) return 'nav.aiModels'
  if (pathname.startsWith('/config/channels')) return 'nav.channels'
  if (pathname.startsWith('/config/gateway')) return 'nav.gateway'
  if (pathname.startsWith('/config/skills')) return 'nav.skills'
  if (pathname.startsWith('/config/advanced')) return 'nav.advanced'
  if (pathname.startsWith('/logs')) return 'nav.logs'
  if (pathname.startsWith('/settings')) return 'nav.settings'
  if (pathname.startsWith('/setup')) return 'nav.setup'
  return 'nav.dashboard'
}

export function MainLayout(): React.ReactElement {
  const location = useLocation()
  const { locale, setLocale, theme, toggleTheme, t } = useUiPreferences()
  const routeTitle = getRouteTitle(location.pathname)
  const themeKey: TranslationKey = theme === 'dark' ? 'control.theme.dark' : 'control.theme.light'

  return (
    <div className="app-shell">
      <Sidebar />
      <div className="app-frame">
        <header className="app-topbar">
          <div>
            <h1 className="app-topbar-title">{t(routeTitle)}</h1>
            <p className="app-topbar-subtitle">{t('app.subtitle')}</p>
          </div>
          <div className="app-actions">
            <label className="app-control">
              <span>{t('control.language')}</span>
              <select value={locale} onChange={(event) => setLocale(event.target.value as 'zh-CN' | 'en-US')}>
                <option value="zh-CN">{t('control.language.zh-CN')}</option>
                <option value="en-US">{t('control.language.en-US')}</option>
              </select>
            </label>
            <button type="button" className="theme-toggle" onClick={toggleTheme}>
              {t('control.theme')}: {t(themeKey)}
            </button>
          </div>
        </header>
        <main className="app-main">
          <div className="app-content">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
