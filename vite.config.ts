import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import electron from 'vite-plugin-electron/simple'

export default defineConfig({
  plugins: [
    react(),
    electron({
      main: {
        entry: 'src/main/app.ts',
      },
      preload: {
        input: 'src/main/preload.ts',
      },
      renderer: {},
    }),
  ],
  resolve: {
    alias: {
      '@shared': '/src/shared',
      '@renderer': '/src/renderer',
    },
  },
})
