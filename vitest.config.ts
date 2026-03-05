import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/shared/**', 'src/daemon/**'],
    },
  },
  resolve: {
    alias: {
      '@shared': '/src/shared',
      '@daemon': '/src/daemon',
      '@main': '/src/main',
    },
  },
})
