import { contextBridge } from 'electron'

contextBridge.exposeInMainWorld('easyclaw', {
  // Placeholder - will be populated in Task 6.2
  version: '0.1.0',
})
