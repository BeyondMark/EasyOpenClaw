import { NavLink } from 'react-router-dom'
import { useGatewayStatus } from '../hooks/useGatewayStatus.js'

const navItems = [
  { path: '/', label: 'Dashboard', icon: '\u{1F4CA}' },
  { path: '/config/llm', label: 'AI Models', icon: '\u{1F916}', group: 'OpenClaw Config' },
  { path: '/config/channels', label: 'Channels', icon: '\u{1F4AC}', group: 'OpenClaw Config' },
  { path: '/config/gateway', label: 'Gateway', icon: '\u{1F310}', group: 'OpenClaw Config' },
  { path: '/config/skills', label: 'Skills', icon: '\u26A1', group: 'OpenClaw Config' },
  { path: '/config/advanced', label: 'Advanced', icon: '\u2699\uFE0F', group: 'OpenClaw Config' },
  { path: '/logs', label: 'Logs', icon: '\u{1F4DD}' },
  { path: '/settings', label: 'Settings', icon: '\u{1F527}' },
]

const STATUS_COLORS: Record<string, string> = {
  stopped: '#888',
  starting: '#4A90D9',
  running: '#4CAF50',
  unhealthy: '#FFC107',
  stopping: '#4A90D9',
  crashed: '#F44336',
  repairing: '#4A90D9',
  failed: '#F44336',
}

// Pre-compute which items should show a group header
const navItemsWithGroupHeader = navItems.map((item, index) => {
  const prevGroup = index > 0 ? navItems[index - 1].group : undefined
  const showGroup = Boolean(item.group && item.group !== prevGroup)
  return { ...item, showGroup }
})

export function Sidebar(): React.ReactElement {
  const { status } = useGatewayStatus()

  return (
    <nav
      style={{
        width: '220px',
        backgroundColor: '#1a1a2e',
        color: '#e0e0e0',
        display: 'flex',
        flexDirection: 'column',
        padding: '16px 0',
        borderRight: '1px solid #2a2a4a',
      }}
    >
      <div style={{ padding: '0 16px 16px', fontSize: '18px', fontWeight: 'bold', color: '#fff' }}>
        EasyOpenClaw
      </div>

      <div style={{ flex: 1, overflow: 'auto' }}>
        {navItemsWithGroupHeader.map((item) => (
          <div key={item.path}>
            {item.showGroup && (
              <div
                style={{
                  padding: '12px 16px 4px',
                  fontSize: '11px',
                  textTransform: 'uppercase',
                  color: '#888',
                  letterSpacing: '1px',
                }}
              >
                {item.group}
              </div>
            )}
            <NavLink
              to={item.path}
              end={item.path === '/'}
              style={({ isActive }) => ({
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 16px',
                color: isActive ? '#fff' : '#aaa',
                backgroundColor: isActive ? '#2a2a4a' : 'transparent',
                textDecoration: 'none',
                fontSize: '14px',
                borderLeft: isActive ? '3px solid #4A90D9' : '3px solid transparent',
              })}
            >
              <span>{item.icon}</span>
              <span>{item.label}</span>
            </NavLink>
          </div>
        ))}
      </div>

      {/* Gateway status indicator */}
      <div
        style={{
          padding: '12px 16px',
          borderTop: '1px solid #2a2a4a',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          fontSize: '13px',
        }}
      >
        <div
          style={{
            width: '8px',
            height: '8px',
            borderRadius: '50%',
            backgroundColor: STATUS_COLORS[status] || '#888',
          }}
        />
        <span style={{ color: '#aaa' }}>Gateway: {status}</span>
      </div>
    </nav>
  )
}
