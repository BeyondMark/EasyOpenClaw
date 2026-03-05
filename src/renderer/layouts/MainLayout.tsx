import { Outlet } from 'react-router-dom'
import { Sidebar } from './Sidebar.js'

export function MainLayout(): React.ReactElement {
  return (
    <div style={{ display: 'flex', height: '100vh' }}>
      <Sidebar />
      <main style={{ flex: 1, overflow: 'auto', padding: '24px' }}>
        <Outlet />
      </main>
    </div>
  )
}
