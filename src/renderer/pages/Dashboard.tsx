import { GatewayStatusCard } from '../components/GatewayStatusCard.js'
import { ChannelStatusCard } from '../components/ChannelStatusCard.js'
import { LlmStatusCard } from '../components/LlmStatusCard.js'
import { RecentEvents } from '../components/RecentEvents.js'
import { useUiPreferences } from '../ui/preferences.js'

const pageStyle: React.CSSProperties = {
  backgroundColor: 'var(--color-bg-canvas)',
  minHeight: '100%',
}

const titleStyle: React.CSSProperties = {
  color: 'var(--color-text-primary)',
  fontSize: '24px',
  fontWeight: 'bold',
  margin: '0 0 16px 0',
}

const gridStyle: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '1fr 1fr',
  gap: '16px',
}

export default function Dashboard(): React.ReactElement {
  const { t } = useUiPreferences()

  return (
    <div style={pageStyle}>
      <h1 style={titleStyle}>{t('page.dashboard.title')}</h1>
      <div style={gridStyle}>
        <div style={{ gridColumn: '1 / -1' }}>
          <GatewayStatusCard />
        </div>
        <ChannelStatusCard />
        <LlmStatusCard />
        <div style={{ gridColumn: '1 / -1' }}>
          <RecentEvents />
        </div>
      </div>
    </div>
  )
}
