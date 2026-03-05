import { GatewayStatusCard } from '../components/GatewayStatusCard.js'
import { ChannelStatusCard } from '../components/ChannelStatusCard.js'
import { LlmStatusCard } from '../components/LlmStatusCard.js'
import { RecentEvents } from '../components/RecentEvents.js'

const pageStyle: React.CSSProperties = {
  backgroundColor: '#0f0f23',
  minHeight: '100%',
}

const titleStyle: React.CSSProperties = {
  color: '#fff',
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
  return (
    <div style={pageStyle}>
      <h1 style={titleStyle}>Dashboard</h1>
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
