import { createHashRouter } from 'react-router-dom'
import { MainLayout } from './layouts/MainLayout.js'
import Dashboard from './pages/Dashboard.js'
import Setup from './pages/Setup.js'
import ConfigLlm from './pages/ConfigLlm.js'
import ConfigChannels from './pages/ConfigChannels.js'
import ConfigGateway from './pages/ConfigGateway.js'
import ConfigSkills from './pages/ConfigSkills.js'
import ConfigAdvanced from './pages/ConfigAdvanced.js'
import Logs from './pages/Logs.js'
import Settings from './pages/Settings.js'
import InstanceManagement from './pages/InstanceManagement.js'

export const router = createHashRouter([
  {
    path: '/',
    element: <MainLayout />,
    children: [
      { index: true, element: <Dashboard /> },
      { path: 'instance', element: <InstanceManagement /> },
      { path: 'setup', element: <Setup /> },
      { path: 'config/llm', element: <ConfigLlm /> },
      { path: 'config/channels', element: <ConfigChannels /> },
      { path: 'config/gateway', element: <ConfigGateway /> },
      { path: 'config/skills', element: <ConfigSkills /> },
      { path: 'config/advanced', element: <ConfigAdvanced /> },
      { path: 'logs', element: <Logs /> },
      { path: 'settings', element: <Settings /> },
    ],
  },
])
