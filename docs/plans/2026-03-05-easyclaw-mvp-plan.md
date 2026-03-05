# EasyOpenClaw MVP Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build an Electron-based OpenClaw management platform with daemon supervision, visual configuration, guided installation, and AI repair.

**Architecture:** Electron app (GUI + tray) communicates via Unix Socket IPC with a standalone Node.js daemon. The daemon manages the OpenClaw Gateway lifecycle through a state machine with operation verification, health checks, and AI-powered repair.

**Tech Stack:** TypeScript (strict), Electron, React 19, Vite, pnpm, execa, json5, keytar, pino, @anthropic-ai/sdk, openai, Vitest, Playwright

**Design doc:** `docs/plans/2026-03-05-easyclaw-mvp-design.md`

**Code conventions (from CLAUDE.md):**
- ESM only (`"type": "module"`)
- `node:` prefix for Node.js built-ins
- React functional components + hooks
- Custom error types, no bare string throws
- async/await for all async operations
- `node:path` for file paths
- `execa` for shell commands

---

## Phase 1: Project Scaffolding

### Task 1.1: Initialize pnpm project and TypeScript

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `tsconfig.node.json` (for main/daemon)
- Create: `tsconfig.renderer.json` (for renderer)
- Create: `.npmrc`

**Step 1: Initialize project**

```bash
cd /home/mark/Workspace/EasyOpenClaw
pnpm init
```

**Step 2: Install core dependencies**

```bash
pnpm add electron react react-dom
pnpm add -D typescript @types/node @types/react @types/react-dom vite @vitejs/plugin-react electron-builder vitest eslint prettier
```

**Step 3: Create tsconfig.json (base)**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "declaration": true,
    "declarationMap": true,
    "sourceMap": true,
    "outDir": "./dist",
    "baseUrl": ".",
    "paths": {
      "@shared/*": ["src/shared/*"],
      "@main/*": ["src/main/*"],
      "@daemon/*": ["src/daemon/*"],
      "@renderer/*": ["src/renderer/*"]
    }
  },
  "exclude": ["node_modules", "dist"]
}
```

**Step 4: Create tsconfig.node.json**

```json
{
  "extends": "./tsconfig.json",
  "compilerOptions": {
    "module": "ESNext",
    "outDir": "./dist/main",
    "lib": ["ES2022"]
  },
  "include": ["src/main/**/*", "src/daemon/**/*", "src/shared/**/*"]
}
```

**Step 5: Create tsconfig.renderer.json**

```json
{
  "extends": "./tsconfig.json",
  "compilerOptions": {
    "module": "ESNext",
    "outDir": "./dist/renderer",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "jsx": "react-jsx"
  },
  "include": ["src/renderer/**/*", "src/shared/**/*"]
}
```

**Step 6: Create .npmrc**

```ini
shamefully-hoist=true
strict-peer-dependencies=false
```

**Step 7: Update package.json with ESM and scripts**

Add `"type": "module"` and basic scripts to package.json.

**Step 8: Commit**

```bash
git add -A
git commit -m "chore: initialize project with pnpm, TypeScript, and Electron"
```

### Task 1.2: Vite configuration and Electron entry

**Files:**
- Create: `vite.config.ts` (renderer)
- Create: `vite.main.config.ts` (main process)
- Create: `vite.daemon.config.ts` (daemon)
- Create: `electron-builder.yml`
- Create: `src/main/app.ts` (minimal Electron entry)
- Create: `src/renderer/index.html`
- Create: `src/renderer/main.tsx` (React entry)
- Create: `src/renderer/App.tsx` (placeholder)

**Step 1: Install Vite Electron plugin**

```bash
pnpm add -D vite-plugin-electron vite-plugin-electron-renderer
```

**Step 2: Create vite.config.ts**

Standard Vite config with React plugin and Electron renderer plugin.

**Step 3: Create minimal Electron main entry (src/main/app.ts)**

```typescript
import { app, BrowserWindow } from 'electron'
import node_path from 'node:path'

const createWindow = (): void => {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: node_path.join(import.meta.dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  if (process.env.VITE_DEV_SERVER_URL) {
    win.loadURL(process.env.VITE_DEV_SERVER_URL)
  } else {
    win.loadFile(node_path.join(import.meta.dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(createWindow)
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
```

**Step 4: Create minimal React app (src/renderer/App.tsx)**

```tsx
export default function App(): React.ReactElement {
  return <div>EasyOpenClaw</div>
}
```

**Step 5: Create index.html and main.tsx**

**Step 6: Create electron-builder.yml**

```yaml
appId: com.easyclaw.app
productName: EasyOpenClaw
directories:
  output: release
mac:
  target: dmg
win:
  target: nsis
linux:
  target: AppImage
extraResources:
  - from: dist/daemon/
    to: daemon/
  - from: resources/skills/
    to: skills/
```

**Step 7: Verify dev server starts**

Run: `pnpm dev`
Expected: Electron window opens showing "EasyOpenClaw"

**Step 8: Commit**

```bash
git add -A
git commit -m "chore: add Vite config, Electron entry, and React shell"
```

### Task 1.3: ESLint + Prettier + Vitest setup

**Files:**
- Create: `eslint.config.js`
- Create: `.prettierrc`
- Create: `vitest.config.ts`

**Step 1: Install lint and test deps**

```bash
pnpm add -D @eslint/js typescript-eslint eslint-plugin-react-hooks eslint-plugin-react-refresh prettier vitest
```

**Step 2: Create eslint.config.js** (flat config)

**Step 3: Create .prettierrc**

```json
{
  "semi": false,
  "singleQuote": true,
  "trailingComma": "all",
  "printWidth": 100
}
```

**Step 4: Create vitest.config.ts**

```typescript
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts'],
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
```

**Step 5: Add scripts to package.json**

```json
{
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "test": "vitest run",
    "test:watch": "vitest",
    "lint": "eslint src/",
    "format": "prettier --write src/"
  }
}
```

**Step 6: Run lint and test to verify setup**

Run: `pnpm lint && pnpm test`
Expected: No errors, no tests found (yet)

**Step 7: Commit**

```bash
git add -A
git commit -m "chore: add ESLint, Prettier, and Vitest configuration"
```

---

## Phase 2: Shared Layer

### Task 2.1: Core types

**Files:**
- Create: `src/shared/types.ts`
- Test: `src/shared/types.test.ts`

**Step 1: Write type tests (compile-time validation)**

```typescript
// src/shared/types.test.ts
import { describe, it, expectTypeOf } from 'vitest'
import type {
  GatewayStatus,
  FailureCategory,
  OperationState,
  Operation,
  GatewayStatusDetail,
  HealthCheckResult,
  LlmProviderConfig,
  PortConflictDetail,
  AiRepairAction,
  AiRepairResult,
  ChannelStatus,
  InstallProgress,
  ConfigFile,
  RestartPolicy,
} from './types.js'

describe('types', () => {
  it('GatewayStatus has all expected values', () => {
    expectTypeOf<GatewayStatus>().toEqualTypeOf<
      'stopped' | 'starting' | 'running' | 'unhealthy' | 'stopping' | 'crashed' | 'repairing' | 'failed'
    >()
  })

  it('Operation has required fields', () => {
    expectTypeOf<Operation>().toHaveProperty('id')
    expectTypeOf<Operation>().toHaveProperty('type')
    expectTypeOf<Operation>().toHaveProperty('state')
  })

  it('LlmProviderConfig has protocol field', () => {
    expectTypeOf<LlmProviderConfig>().toHaveProperty('protocol')
  })
})
```

**Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/shared/types.test.ts`
Expected: FAIL - module not found

**Step 3: Implement all types**

Create `src/shared/types.ts` with all types from design doc sections 4.1-4.15, 5, 6.3, 7:
- GatewayStatus, FailureCategory, OperationState, Operation
- GatewayStatusDetail, HealthCheckResult, HealthCheckConfig
- RestartPolicy, LogRotation
- FailureCategory categorization (RETRYABLE, NON_RETRYABLE)
- LlmProviderConfig, PortConflictDetail
- AiRepairAction, AiRepairResult, AiRepairLimits
- ChannelStatus
- InstallProgress, EnvironmentCheck
- ConfigFile (with _version, _lastModifiedBy, _lastModifiedAt)
- EasyClawSettings

**Step 4: Run test to verify it passes**

Run: `pnpm vitest run src/shared/types.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add src/shared/types.ts src/shared/types.test.ts
git commit -m "feat: add core shared types"
```

### Task 2.2: IPC protocol types

**Files:**
- Create: `src/shared/ipc-protocol.ts`
- Test: `src/shared/ipc-protocol.test.ts`

**Step 1: Write test**

```typescript
import { describe, it, expectTypeOf } from 'vitest'
import type { IpcRequest, IpcResponse, IpcEvent } from './ipc-protocol.js'

describe('IPC protocol', () => {
  it('IpcRequest covers all operation types', () => {
    const startReq: IpcRequest = { type: 'gateway:start' }
    const configReq: IpcRequest = { type: 'config:set', path: 'gateway.port', value: 18790, expectedVersion: 1 }
    expect(startReq.type).toBe('gateway:start')
    expect(configReq.type).toBe('config:set')
  })
})
```

**Step 2: Run test to verify it fails**

**Step 3: Implement IPC protocol types** from design doc section 5.

**Step 4: Run test to verify it passes**

**Step 5: Commit**

```bash
git add src/shared/ipc-protocol.ts src/shared/ipc-protocol.test.ts
git commit -m "feat: add IPC protocol types"
```

### Task 2.3: Constants and error types

**Files:**
- Create: `src/shared/constants.ts`
- Create: `src/shared/errors.ts`
- Test: `src/shared/constants.test.ts`
- Test: `src/shared/errors.test.ts`

**Step 1: Write tests**

Test constants (DEFAULT_PORT, DATA_DIR, RESTART_REQUIRED_FIELDS, HOT_RELOAD_FIELDS, AI_REPAIR_LIMITS, etc.)
Test custom error classes (EasyClawError, ConfigValidationError, PortConflictError, DependencyMissingError, etc.)

**Step 2: Run tests to verify they fail**

**Step 3: Implement constants and errors**

Constants from design doc: default port (18789), data directory paths, health check intervals, backoff values, restart policy defaults, AI repair limits, field categorization for hot-reload vs restart.

Error types: base EasyClawError with code property, and specific subclasses.

**Step 4: Run tests to verify they pass**

**Step 5: Commit**

```bash
git add src/shared/constants.ts src/shared/errors.ts src/shared/constants.test.ts src/shared/errors.test.ts
git commit -m "feat: add constants and custom error types"
```

---

## Phase 3: Daemon Core

### Task 3.1: IPC server and client

**Files:**
- Create: `src/daemon/ipc-server.ts`
- Create: `src/main/daemon-client.ts`
- Test: `src/daemon/ipc-server.test.ts`

**Step 1: Write IPC server test**

```typescript
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { IpcServer } from './ipc-server.js'
import { IpcClient } from '../main/daemon-client.js'
import node_fs from 'node:fs'
import node_os from 'node:os'
import node_path from 'node:path'

describe('IpcServer', () => {
  const socketPath = node_path.join(node_os.tmpdir(), `easyclaw-test-${Date.now()}.sock`)
  let server: IpcServer
  let client: IpcClient

  afterEach(async () => {
    await client?.disconnect()
    await server?.stop()
    if (node_fs.existsSync(socketPath)) node_fs.unlinkSync(socketPath)
  })

  it('accepts connections and handles request/response', async () => {
    server = new IpcServer(socketPath)
    server.onRequest(async (req) => {
      if (req.type === 'gateway:status') {
        return { ok: true, data: { status: 'stopped' } }
      }
      return { ok: false, error: 'unknown', code: 'UNKNOWN_REQUEST' }
    })
    await server.start()

    client = new IpcClient(socketPath)
    await client.connect()

    const response = await client.request({ type: 'gateway:status' })
    expect(response.ok).toBe(true)
    if (response.ok) expect(response.data).toEqual({ status: 'stopped' })
  })

  it('pushes events to connected clients', async () => {
    server = new IpcServer(socketPath)
    await server.start()

    client = new IpcClient(socketPath)
    await client.connect()

    const events: unknown[] = []
    client.onEvent((event) => events.push(event))

    server.broadcast({ event: 'gateway:status-changed', status: 'running', detail: {} })

    await new Promise((r) => setTimeout(r, 50))
    expect(events).toHaveLength(1)
  })

  it('sets socket file permissions to 0600', async () => {
    server = new IpcServer(socketPath)
    await server.start()

    const stats = node_fs.statSync(socketPath)
    expect(stats.mode & 0o777).toBe(0o600)
  })
})
```

**Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/daemon/ipc-server.test.ts`
Expected: FAIL

**Step 3: Implement IPC server**

Use `node:net` to create Unix Socket server. Message framing: length-prefixed JSON.
- `IpcServer`: listens on socket path, handles request/response, broadcasts events
- `IpcClient`: connects to socket, sends requests, receives events
- Socket permissions: chmod 0600 after listen
- Stale socket cleanup: unlink existing socket file on start

**Step 4: Run test to verify it passes**

**Step 5: Commit**

```bash
git add src/daemon/ipc-server.ts src/main/daemon-client.ts src/daemon/ipc-server.test.ts
git commit -m "feat: implement IPC server and client with Unix Socket"
```

### Task 3.2: Gateway state machine

**Files:**
- Create: `src/daemon/gateway-manager.ts`
- Test: `src/daemon/gateway-manager.test.ts`

**Step 1: Write state machine tests**

```typescript
import { describe, it, expect } from 'vitest'
import { GatewayStateMachine } from './gateway-manager.js'

describe('GatewayStateMachine', () => {
  it('starts in stopped state', () => {
    const sm = new GatewayStateMachine()
    expect(sm.status).toBe('stopped')
  })

  it('transitions stopped -> starting on start()', () => {
    const sm = new GatewayStateMachine()
    sm.transition('start')
    expect(sm.status).toBe('starting')
  })

  it('transitions starting -> running on verify_success', () => {
    const sm = new GatewayStateMachine()
    sm.transition('start')
    sm.transition('verify_success')
    expect(sm.status).toBe('running')
  })

  it('transitions running -> crashed on process_exit', () => {
    const sm = new GatewayStateMachine()
    sm.transition('start')
    sm.transition('verify_success')
    sm.transition('process_exit')
    expect(sm.status).toBe('crashed')
  })

  it('transitions running -> unhealthy on health_check_failed (3x)', () => {
    const sm = new GatewayStateMachine()
    sm.transition('start')
    sm.transition('verify_success')
    sm.transition('health_check_failed')
    sm.transition('health_check_failed')
    sm.transition('health_check_failed')
    expect(sm.status).toBe('unhealthy')
  })

  it('transitions unhealthy -> running on health_check_passed (2x)', () => {
    const sm = new GatewayStateMachine()
    sm.transition('start')
    sm.transition('verify_success')
    sm.transition('health_check_failed')
    sm.transition('health_check_failed')
    sm.transition('health_check_failed')
    expect(sm.status).toBe('unhealthy')
    sm.transition('health_check_passed')
    sm.transition('health_check_passed')
    expect(sm.status).toBe('running')
  })

  it('transitions crashed -> starting when retries remain', () => {
    const sm = new GatewayStateMachine()
    sm.transition('start')
    sm.transition('verify_success')
    sm.transition('process_exit')
    expect(sm.status).toBe('crashed')
    sm.transition('retry')
    expect(sm.status).toBe('starting')
  })

  it('transitions crashed -> repairing when retries exhausted and AI available', () => {
    const sm = new GatewayStateMachine()
    sm.transition('start')
    sm.transition('verify_success')
    // Exhaust retries
    for (let i = 0; i < 5; i++) {
      sm.transition('process_exit')
      if (i < 4) sm.transition('retry')
    }
    sm.transition('retries_exhausted_ai_available')
    expect(sm.status).toBe('repairing')
  })

  it('transitions crashed -> failed when retries exhausted and AI unavailable', () => {
    const sm = new GatewayStateMachine()
    sm.transition('start')
    sm.transition('verify_success')
    sm.transition('process_exit')
    sm.transition('retries_exhausted_ai_unavailable')
    expect(sm.status).toBe('failed')
  })

  it('transitions starting -> failed on non-retryable error', () => {
    const sm = new GatewayStateMachine()
    sm.transition('start')
    sm.transition('config_error')
    expect(sm.status).toBe('failed')
  })

  it('transitions starting -> failed on port_conflict', () => {
    const sm = new GatewayStateMachine()
    sm.transition('start')
    sm.transition('port_conflict')
    expect(sm.status).toBe('failed')
  })

  it('rejects invalid transitions', () => {
    const sm = new GatewayStateMachine()
    expect(() => sm.transition('verify_success')).toThrow()
  })

  it('resets retry counter after stable threshold', () => {
    const sm = new GatewayStateMachine()
    sm.transition('start')
    sm.transition('verify_success')
    sm.transition('process_exit')
    sm.transition('retry')
    sm.transition('verify_success')
    sm.markStable()
    expect(sm.retryCount).toBe(0)
  })

  it('skips retries on duplicate stderr', () => {
    const sm = new GatewayStateMachine()
    sm.transition('start')
    sm.transition('verify_success')
    sm.recordCrash({ stderr: 'Error: foo', exitCode: 1 })
    sm.transition('process_exit')
    sm.transition('retry')
    sm.transition('verify_success')
    sm.recordCrash({ stderr: 'Error: foo', exitCode: 1 })
    sm.transition('process_exit')
    expect(sm.shouldSkipRetries()).toBe(true)
  })

  it('emits status-changed events', () => {
    const sm = new GatewayStateMachine()
    const events: string[] = []
    sm.on('status-changed', (status) => events.push(status))
    sm.transition('start')
    sm.transition('verify_success')
    expect(events).toEqual(['starting', 'running'])
  })
})
```

**Step 2: Run test to verify it fails**

**Step 3: Implement GatewayStateMachine**

EventEmitter-based state machine implementing all transitions from design doc section 4.3. Internal state: status, retryCount, consecutiveHealthFailures, consecutiveHealthPasses, crashHistory.

**Step 4: Run test to verify it passes**

**Step 5: Commit**

```bash
git add src/daemon/gateway-manager.ts src/daemon/gateway-manager.test.ts
git commit -m "feat: implement Gateway state machine with all transitions"
```

### Task 3.3: Operation runner

**Files:**
- Create: `src/daemon/operation-runner.ts`
- Test: `src/daemon/operation-runner.test.ts`

**Step 1: Write operation runner tests**

Test: operation lifecycle (pending -> executing -> verifying -> success/failed/timeout), start verification (PID + port + API checks), stop verification (process exit + port release), timeout handling.

Use mocks for process spawning and port checking.

**Step 2: Run test to verify it fails**

**Step 3: Implement OperationRunner**

- `runStart()`: spawn process via execa, then verify (PID alive, port listening, API responsive)
- `runStop()`: SIGTERM, verify process exit + port release, SIGKILL on timeout
- `runRestart()`: verified stop then verified start
- Each operation tracks OperationState with event emission
- Verification loop: 1s interval, 3s timeout per check, 15 max attempts
- stderr parsing for failure categorization

**Step 4: Run test to verify it passes**

**Step 5: Commit**

```bash
git add src/daemon/operation-runner.ts src/daemon/operation-runner.test.ts
git commit -m "feat: implement operation runner with verification"
```

### Task 3.4: Process utilities (PID files, port checking, process verification)

**Files:**
- Create: `src/daemon/process-utils.ts`
- Test: `src/daemon/process-utils.test.ts`

**Step 1: Write tests**

Test: PID file read/write/cleanup, port availability check, process alive check, process cmdline verification, stale PID detection, orphan Gateway adoption logic.

**Step 2: Run test to verify it fails**

**Step 3: Implement process-utils**

- `writePidFile(path, pid)` / `readPidFile(path)` / `removePidFile(path)`
- `isProcessAlive(pid)`: kill -0
- `verifyProcess(pid, opts)`: check cmdline contains 'openclaw', check port, check API
- `checkPortAvailable(port)`: net.connect attempt
- `findPortOccupier(port)`: parse lsof/netstat output for PortConflictDetail
- `adoptOrStart()`: orphan Gateway detection from design doc 4.12

**Step 4: Run test to verify it passes**

**Step 5: Commit**

```bash
git add src/daemon/process-utils.ts src/daemon/process-utils.test.ts
git commit -m "feat: add process utilities for PID, port, and process verification"
```

### Task 3.5: Stderr parser (failure categorization)

**Files:**
- Create: `src/daemon/stderr-parser.ts`
- Test: `src/daemon/stderr-parser.test.ts`

**Step 1: Write tests**

```typescript
import { describe, it, expect } from 'vitest'
import { parseStderr } from './stderr-parser.js'

describe('parseStderr', () => {
  it('detects config_error', () => {
    expect(parseStderr('Error: config parse error at line 5')).toBe('config_error')
    expect(parseStderr('invalid configuration: missing field "port"')).toBe('config_error')
  })

  it('detects port_conflict', () => {
    expect(parseStderr('Error: listen EADDRINUSE: address already in use :::18789')).toBe('port_conflict')
  })

  it('detects dependency_missing', () => {
    expect(parseStderr('command not found: openclaw')).toBe('dependency_missing')
  })

  it('detects permission_denied', () => {
    expect(parseStderr('Error: EACCES: permission denied')).toBe('permission_denied')
  })

  it('returns unknown for unrecognized errors', () => {
    expect(parseStderr('something went wrong')).toBe('unknown')
  })
})
```

**Step 2: Run test to verify it fails**

**Step 3: Implement parseStderr function**

Pattern matching against known error signatures.

**Step 4: Run test to verify it passes**

**Step 5: Commit**

```bash
git add src/daemon/stderr-parser.ts src/daemon/stderr-parser.test.ts
git commit -m "feat: add stderr parser for failure categorization"
```

### Task 3.6: Daemon entry and heartbeat

**Files:**
- Create: `src/daemon/index.ts`
- Create: `src/daemon/heartbeat.ts`
- Test: `src/daemon/heartbeat.test.ts`

**Step 1: Write heartbeat tests**

Test: heartbeat file creation, periodic update, freshness check, stale detection.

**Step 2: Run test to verify it fails**

**Step 3: Implement heartbeat and daemon entry**

- `Heartbeat`: writes timestamp to file every 5s, `isFresh(maxAge)` check
- `daemon/index.ts`: entry point that initializes IPC server, gateway manager, health checker, registers signal handlers, starts heartbeat

**Step 4: Run test to verify it passes**

**Step 5: Commit**

```bash
git add src/daemon/index.ts src/daemon/heartbeat.ts src/daemon/heartbeat.test.ts
git commit -m "feat: add daemon entry point and heartbeat"
```

---

## Phase 4: Config, Health, and Installer

### Task 4.1: Config manager

**Files:**
- Create: `src/daemon/config-manager.ts`
- Test: `src/daemon/config-manager.test.ts`

**Step 1: Write tests**

Test: read/write JSON5 config, config validation (port range, required fields), version tracking, concurrent write detection, backup creation, config diff detection, hot-reload vs restart determination, config file recreation on deletion.

**Step 2: Run test to verify it fails**

**Step 3: Install json5 and implement ConfigManager**

```bash
pnpm add json5
```

- `read()`: parse JSON5, ensure _version metadata
- `write(config, expectedVersion)`: validate, check version, backup, write
- `validate(config)`: port range, required fields, value type checks
- `diff(oldConfig, newConfig)`: return changed paths
- `determineReloadStrategy(changes)`: hot vs restart based on RESTART_REQUIRED_FIELDS
- `ensureConfig()`: recreate from backup or default if missing
- `backupConfig()`: copy to .bak.{timestamp}

**Step 4: Run test to verify it passes**

**Step 5: Commit**

```bash
git add src/daemon/config-manager.ts src/daemon/config-manager.test.ts
git commit -m "feat: implement config manager with validation and versioning"
```

### Task 4.2: Health checker

**Files:**
- Create: `src/daemon/health-checker.ts`
- Test: `src/daemon/health-checker.test.ts`

**Step 1: Write tests**

Test: PID check, port connectivity check, disk space check, consecutive failure counting, unhealthy/recovery thresholds, doctor integration, channel status checking.

**Step 2: Run test to verify it fails**

**Step 3: Implement HealthChecker**

- `checkHealth()`: PID alive + port connect + API response
- `checkDiskSpace(path)`: statvfs, return available bytes
- `checkChannels()`: exec `openclaw channels status --probe`, parse output
- `runDoctor()`: exec `openclaw doctor`, parse output
- Routine check loop with interval, consecutive failure/pass tracking
- Emits events: health-ok, health-failed, unhealthy, recovered, disk-warning

**Step 4: Run test to verify it passes**

**Step 5: Commit**

```bash
git add src/daemon/health-checker.ts src/daemon/health-checker.test.ts
git commit -m "feat: implement health checker with disk, port, and doctor checks"
```

### Task 4.3: Installer (environment detection)

**Files:**
- Create: `src/daemon/installer.ts`
- Test: `src/daemon/installer.test.ts`

**Step 1: Write tests**

Test: Node.js detection and version parsing, pnpm detection, OpenClaw detection and version, install progress persistence and resume, existing config import detection.

**Step 2: Run test to verify it fails**

**Step 3: Install execa and implement Installer**

```bash
pnpm add execa
```

- `checkEnvironment()`: returns EnvironmentCheck (node exists + version, pnpm, openclaw)
- `detectExistingInstall()`: find existing OpenClaw config, channels, skills
- `importExistingConfig(sourcePath)`: copy to ~/.easyclaw/instances/default/
- `saveProgress(progress)` / `loadProgress()`: install-progress.json
- `installPnpm()` / `installOpenClaw()`: exec install commands
- Version comparison: semver >= 22.0.0 for Node.js

**Step 4: Run test to verify it passes**

**Step 5: Commit**

```bash
git add src/daemon/installer.ts src/daemon/installer.test.ts
git commit -m "feat: implement installer with environment detection and progress tracking"
```

### Task 4.4: Log manager (rotation)

**Files:**
- Create: `src/daemon/log-manager.ts`
- Test: `src/daemon/log-manager.test.ts`

**Step 1: Write tests**

Test: log writing, rotation on size threshold, max file count, recent log reading.

**Step 2: Run test to verify it fails**

**Step 3: Install pino and implement LogManager**

```bash
pnpm add pino pino-roll
```

- `createLogger(name, logDir)`: pino logger with pino-roll transport
- `getRecentLogs(source, lines)`: read last N lines from log file
- Rotation config: 50MB max size, 5 max files, gzip compression

**Step 4: Run test to verify it passes**

**Step 5: Commit**

```bash
git add src/daemon/log-manager.ts src/daemon/log-manager.test.ts
git commit -m "feat: implement log manager with rotation"
```

---

## Phase 5: AI Repair

### Task 5.1: AI repairer

**Files:**
- Create: `src/daemon/ai-repairer.ts`
- Test: `src/daemon/ai-repairer.test.ts`

**Step 1: Write tests**

Test: AI availability check, context collection, repair action execution within allowed fields, forbidden field rejection, config backup before repair, rollback on failure, timeout handling, LLM call mocking.

**Step 2: Run test to verify it fails**

**Step 3: Install LLM SDKs and implement AiRepairer**

```bash
pnpm add @anthropic-ai/sdk openai
```

- `checkAvailability()`: verify LLM config exists and connectivity
- `collectContext()`: gather logs, stderr, config, system info
- `diagnose(context)`: call LLM with structured prompt, parse AiRepairAction[]
- `executeRepair(actions)`: apply config changes within AI_REPAIR_LIMITS
- `rollback(backupPath)`: restore config from backup
- Safety: validate actions against allowed/forbidden lists before executing

**Step 4: Run test to verify it passes**

**Step 5: Commit**

```bash
git add src/daemon/ai-repairer.ts src/daemon/ai-repairer.test.ts
git commit -m "feat: implement AI repairer with safety boundaries"
```

### Task 5.2: Fallback diagnostics (non-AI)

**Files:**
- Create: `src/daemon/fallback-diagnostics.ts`
- Test: `src/daemon/fallback-diagnostics.test.ts`

**Step 1: Write tests**

Test: stderr pattern -> known solution mapping, doctor output parsing, common error code mapping.

**Step 2: Run test to verify it fails**

**Step 3: Implement FallbackDiagnostics**

- `diagnose(stderr, exitCode, doctorOutput)`: returns diagnosis string + suggested actions
- Known error patterns with human-readable explanations
- Used when AI is unavailable

**Step 4: Run test to verify it passes**

**Step 5: Commit**

```bash
git add src/daemon/fallback-diagnostics.ts src/daemon/fallback-diagnostics.test.ts
git commit -m "feat: add fallback diagnostics for non-AI error analysis"
```

---

## Phase 6: Electron Main Process

### Task 6.1: Daemon lifecycle management

**Files:**
- Create: `src/main/daemon-lifecycle.ts`
- Modify: `src/main/app.ts`

**Step 1: Implement daemon-lifecycle.ts**

- `startDaemon()`: check PID + heartbeat, spawn if needed (ELECTRON_RUN_AS_NODE=1, detached, unref)
- `connectToDaemon()`: create IpcClient, connect to daemon.sock
- `checkDaemonHealth()`: PID alive + heartbeat fresh
- `killStaleDaemon(pid)`: kill stale process, clean up PID/socket files

**Step 2: Integrate into app.ts**

On app ready: single instance lock -> start daemon -> connect -> create window.
On second-instance: focus existing window.

**Step 3: Verify Electron starts and connects to daemon**

Run: `pnpm dev`
Expected: Electron starts, daemon process spawned, IPC connected

**Step 4: Commit**

```bash
git add src/main/daemon-lifecycle.ts src/main/app.ts
git commit -m "feat: add daemon lifecycle management in Electron main"
```

### Task 6.2: Preload script and context bridge

**Files:**
- Create: `src/main/preload.ts`
- Create: `src/main/ipc/handlers.ts`

**Step 1: Create preload.ts**

Expose safe API via contextBridge:
- `easyclaw.gateway.start()` / `.stop()` / `.restart()` / `.status()` / `.repair()`
- `easyclaw.config.get(path?)` / `.set(path, value, version)` / `.validate(config)` / `.reload()`
- `easyclaw.install.check()` / `.run()`
- `easyclaw.channels.status()`
- `easyclaw.doctor.run()`
- `easyclaw.logs.recent(source, lines?)`
- `easyclaw.onEvent(callback)` / `.offEvent(callback)`

**Step 2: Create IPC handlers**

Bridge Electron IPC (ipcMain/ipcRenderer) to daemon IPC (socket).
Forward requests from renderer to daemon, forward events from daemon to renderer.

**Step 3: Verify preload exposes API**

Open DevTools in Electron, check `window.easyclaw` exists.

**Step 4: Commit**

```bash
git add src/main/preload.ts src/main/ipc/handlers.ts
git commit -m "feat: add preload script with contextBridge API"
```

### Task 6.3: System tray

**Files:**
- Create: `src/main/tray.ts`
- Modify: `src/main/app.ts`

**Step 1: Implement tray.ts**

- Create tray icon (different colors per state)
- Context menu: status display, open window, restart/stop Gateway, autostart toggle, quit
- Update tray icon and menu on status change events

**Step 2: Integrate into app.ts**

Create tray on app ready. Handle window close based on settings (minimize to tray vs quit).

**Step 3: Verify tray works**

Run: `pnpm dev`
Expected: tray icon appears, menu items work, closing window minimizes to tray

**Step 4: Commit**

```bash
git add src/main/tray.ts src/main/app.ts
git commit -m "feat: add system tray with Gateway status and controls"
```

### Task 6.4: Autostart (boot launch)

**Files:**
- Modify: `src/main/app.ts`

**Step 1: Implement autostart**

Use `app.setLoginItemSettings()` for macOS/Windows.
For Linux, manage `~/.config/autostart/easyclaw.desktop` file.

**Step 2: Verify autostart toggle works**

Toggle from tray menu, verify login items updated.

**Step 3: Commit**

```bash
git add src/main/app.ts
git commit -m "feat: add optional boot autostart"
```

---

## Phase 7: Renderer Foundation

### Task 7.1: Layout and routing

**Files:**
- Create: `src/renderer/App.tsx`
- Create: `src/renderer/layouts/MainLayout.tsx`
- Create: `src/renderer/layouts/Sidebar.tsx`
- Create: `src/renderer/router.tsx`

**Step 1: Install routing library**

```bash
pnpm add react-router-dom
```

**Step 2: Implement MainLayout with Sidebar**

Sidebar with navigation items matching design: Dashboard, OpenClaw Config (sub-items), Logs, Settings.
Gateway status indicator always visible at bottom of sidebar.

**Step 3: Implement router**

Routes: `/` (Dashboard), `/setup` (wizard), `/config/llm`, `/config/channels`, `/config/gateway`, `/config/skills`, `/config/advanced`, `/logs`, `/settings`.

**Step 4: Verify navigation works**

Run: `pnpm dev`
Expected: sidebar navigation switches pages

**Step 5: Commit**

```bash
git add src/renderer/
git commit -m "feat: add app layout, sidebar, and routing"
```

### Task 7.2: State management and hooks

**Files:**
- Create: `src/renderer/hooks/useGatewayStatus.ts`
- Create: `src/renderer/hooks/useIpc.ts`
- Create: `src/renderer/hooks/useConfig.ts`
- Create: `src/renderer/hooks/useChannels.ts`

**Step 1: Implement useIpc hook**

Base hook wrapping `window.easyclaw` API. Handles event subscriptions and cleanup.

**Step 2: Implement domain hooks**

- `useGatewayStatus()`: subscribe to status-changed events, return current status + detail
- `useConfig(path?)`: fetch config, return data + setter + version
- `useChannels()`: subscribe to channel status events

**Step 3: Verify hooks provide data**

Add temporary debug display to Dashboard, verify status updates in real-time.

**Step 4: Commit**

```bash
git add src/renderer/hooks/
git commit -m "feat: add React hooks for IPC communication"
```

---

## Phase 8: Setup Wizard

### Task 8.1: Setup wizard flow

**Files:**
- Create: `src/renderer/pages/Setup.tsx`
- Create: `src/renderer/pages/setup/StepEnvCheck.tsx`
- Create: `src/renderer/pages/setup/StepInstall.tsx`
- Create: `src/renderer/pages/setup/StepLlm.tsx`
- Create: `src/renderer/pages/setup/StepChannel.tsx`
- Create: `src/renderer/pages/setup/StepComplete.tsx`

**Step 1: Implement Setup.tsx stepper**

Multi-step wizard with progress indicator, previous/next navigation.
Load install-progress.json on mount to resume from last completed step.

**Step 2: Implement StepEnvCheck**

Display Node.js (version check >= 22), pnpm, OpenClaw detection results.
Show install/upgrade actions for missing/outdated components.
Detect existing OpenClaw install: offer import or fresh setup.

**Step 3: Implement StepInstall**

Show terminal-like output for `pnpm add -g openclaw@latest`.
Progress indication. Skip if already installed.

**Step 4: Implement StepLlm**

Two protocol options (Anthropic compatible / OpenAI compatible).
Endpoint (with default, editable) + API key + test connection button.
Show available models and latency on successful connection.
API key optional for local models.

**Step 5: Implement StepChannel**

Platform cards (WhatsApp, Telegram, Discord, etc.).
Each with its own connection flow. At least one required (or skip option).

**Step 6: Implement StepComplete**

Summary of setup. Autostart and tray behavior options.
"Start using" button: start Gateway, navigate to Dashboard.

**Step 7: Verify full wizard flow**

Run: `pnpm dev`
Expected: wizard navigates through all steps, persists progress

**Step 8: Commit**

```bash
git add src/renderer/pages/Setup.tsx src/renderer/pages/setup/
git commit -m "feat: implement setup wizard with 5-step flow"
```

---

## Phase 9: Dashboard

### Task 9.1: Dashboard page

**Files:**
- Create: `src/renderer/pages/Dashboard.tsx`
- Create: `src/renderer/components/GatewayStatusCard.tsx`
- Create: `src/renderer/components/ChannelStatusCard.tsx`
- Create: `src/renderer/components/LlmStatusCard.tsx`
- Create: `src/renderer/components/RecentEvents.tsx`

**Step 1: Implement GatewayStatusCard**

State-specific display: color, icon, status text, PID, port, uptime.
Action buttons: restart, stop (contextual per state).
State-specific banners: unhealthy (yellow), crashed (red + countdown), repairing (blue + live output), failed (red + reason + action buttons).

**Step 2: Implement ChannelStatusCard**

List connected channels with status indicators.
Reconnect button for disconnected channels.
"Manage channels" link to config page.

**Step 3: Implement LlmStatusCard**

Current provider and model. Status indicator. Link to config.

**Step 4: Implement RecentEvents**

Scrollable list of recent events from daemon (status changes, crashes, repairs).
Link to full logs.

**Step 5: Compose Dashboard page**

Arrange cards in responsive grid layout.

**Step 6: Verify dashboard shows live data**

Run: `pnpm dev`
Expected: dashboard shows Gateway status, updates in real-time

**Step 7: Commit**

```bash
git add src/renderer/pages/Dashboard.tsx src/renderer/components/
git commit -m "feat: implement dashboard with status cards and events"
```

---

## Phase 10: Config Pages

### Task 10.1: LLM config page (OpenClaw)

**Files:**
- Create: `src/renderer/pages/ConfigLlm.tsx`
- Create: `src/renderer/components/LlmProviderForm.tsx`
- Create: `src/renderer/components/ModelAssignment.tsx`

**Step 1: Implement LlmProviderForm**

Reusable form: protocol selector (Anthropic/OpenAI compatible), endpoint input (with default), API key input (masked), test connection button with result display (latency, available models, error).

**Step 2: Implement ConfigLlm page**

Provider list with add/edit/delete. Priority ordering.
Model assignment section: default model, fallback model, PDF model (dropdowns populated from connected providers).

**Step 3: Verify LLM config page works**

Test: add provider, test connection, assign models, save.

**Step 4: Commit**

```bash
git add src/renderer/pages/ConfigLlm.tsx src/renderer/components/LlmProviderForm.tsx src/renderer/components/ModelAssignment.tsx
git commit -m "feat: implement OpenClaw LLM config page with multi-provider support"
```

### Task 10.2: Gateway config page

**Files:**
- Create: `src/renderer/pages/ConfigGateway.tsx`

**Step 1: Implement ConfigGateway**

Form sections: network (port, bind, mode), auth (mode, token, rate limit), control UI (enabled, path).
Validation: port 1-65535, required fields.
Save with auto-detect hot-reload vs restart. Show warning for restart-requiring changes.

**Step 2: Verify config save and reload**

**Step 3: Commit**

```bash
git add src/renderer/pages/ConfigGateway.tsx
git commit -m "feat: implement Gateway config page"
```

### Task 10.3: Skills config page

**Files:**
- Create: `src/renderer/pages/ConfigSkills.tsx`

**Step 1: Implement ConfigSkills**

List bundled and installed skills. Enable/disable toggle per skill.
Skill-specific settings (API key if needed).
Changes apply via hot-reload (no restart needed).

**Step 2: Commit**

```bash
git add src/renderer/pages/ConfigSkills.tsx
git commit -m "feat: implement Skills config page"
```

### Task 10.4: Channels config page

**Files:**
- Create: `src/renderer/pages/ConfigChannels.tsx`
- Create: `src/renderer/components/ChannelConnectFlow.tsx`

**Step 1: Implement ChannelConnectFlow**

Per-platform connection component. WhatsApp: QR display. Telegram/Discord: token input + tutorial link.
Real-time connection status feedback.

**Step 2: Implement ConfigChannels page**

Connected channels list with status. Add new channel button. Disconnect option.

**Step 3: Commit**

```bash
git add src/renderer/pages/ConfigChannels.tsx src/renderer/components/ChannelConnectFlow.tsx
git commit -m "feat: implement Channels config page with guided connection"
```

### Task 10.5: Advanced config editor

**Files:**
- Create: `src/renderer/pages/ConfigAdvanced.tsx`

**Step 1: Install code editor component**

```bash
pnpm add @monaco-editor/react
```

**Step 2: Implement ConfigAdvanced**

Monaco editor with JSON5 syntax. Live validation (syntax + field checks).
Save with validation, backup, hot-reload/restart auto-determination.
Restore from backup dropdown.

**Step 3: Commit**

```bash
git add src/renderer/pages/ConfigAdvanced.tsx
git commit -m "feat: implement advanced JSON5 config editor"
```

---

## Phase 11: Logs and Settings

### Task 11.1: Log viewer

**Files:**
- Create: `src/renderer/pages/Logs.tsx`

**Step 1: Implement Logs page**

Source selector: Gateway / Daemon / AI Repair.
Log display with auto-scroll and search.
Color coding: ERROR (red), WARN (yellow), INFO (default).
Real-time: subscribe to gateway:log events. Historical: fetch via logs:recent.

**Step 2: Commit**

```bash
git add src/renderer/pages/Logs.tsx
git commit -m "feat: implement log viewer with filtering and live streaming"
```

### Task 11.2: Settings page (EasyOpenClaw self)

**Files:**
- Create: `src/renderer/pages/Settings.tsx`

**Step 1: Implement Settings page**

EasyOpenClaw self-use LLM config (single provider for AI repair).
Tray behavior: minimize to tray / quit on close.
Boot autostart toggle.

**Step 2: Commit**

```bash
git add src/renderer/pages/Settings.tsx
git commit -m "feat: implement EasyOpenClaw settings page"
```

---

## Phase 12: Security, Integration, and Packaging

### Task 12.1: Secret store (keytar)

**Files:**
- Create: `src/shared/secret-store.ts`
- Test: `src/shared/secret-store.test.ts`

**Step 1: Install keytar**

```bash
pnpm add keytar
```

**Step 2: Write tests**

Test: set/get/delete secrets, config stores apiKeyRef not plaintext.

**Step 3: Implement SecretStore**

OS-level credential storage. Config files only contain references.

**Step 4: Commit**

```bash
git add src/shared/secret-store.ts src/shared/secret-store.test.ts
git commit -m "feat: implement OS-level secret store with keytar"
```

### Task 12.2: Integration testing

**Files:**
- Create: `tests/integration/daemon-gateway.test.ts`
- Create: `tests/integration/config-flow.test.ts`

**Step 1: Write integration tests**

- Daemon starts, spawns mock Gateway, health checks pass, status is running
- Config change flows: GUI -> daemon -> write -> reload -> verify
- Crash and recovery cycle
- AI repair flow with mock LLM

**Step 2: Run integration tests**

Run: `pnpm vitest run tests/integration/`
Expected: PASS

**Step 3: Commit**

```bash
git add tests/
git commit -m "test: add integration tests for daemon and config flows"
```

### Task 12.3: Electron build and packaging

**Step 1: Configure electron-builder**

Finalize electron-builder.yml with all platform targets, extraResources, icons.

**Step 2: Build for current platform**

```bash
pnpm build
```

**Step 3: Verify packaged app works**

Launch built app, verify: daemon starts, tray appears, wizard shows on first run.

**Step 4: Commit**

```bash
git add electron-builder.yml
git commit -m "chore: finalize Electron packaging configuration"
```

### Task 12.4: Pre-installed skills bundling

**Files:**
- Create: `resources/skills/README.md` (placeholder for bundled skills)
- Modify: `src/daemon/installer.ts` (skill copy logic)

**Step 1: Add skill bundling logic**

On first setup: copy skills from resources/skills/ to OpenClaw workspace.
For existing users: only add missing skills.

**Step 2: Commit**

```bash
git add resources/ src/daemon/installer.ts
git commit -m "feat: add pre-installed skills bundling"
```

---

## Execution Summary

| Phase | Tasks | Description |
|-------|-------|-------------|
| 1 | 1.1-1.3 | Project scaffolding (pnpm, TS, Vite, Electron, ESLint, Vitest) |
| 2 | 2.1-2.3 | Shared types, IPC protocol, constants, errors |
| 3 | 3.1-3.6 | Daemon core (IPC, state machine, operations, process utils, stderr parser, heartbeat) |
| 4 | 4.1-4.4 | Config manager, health checker, installer, log manager |
| 5 | 5.1-5.2 | AI repairer, fallback diagnostics |
| 6 | 6.1-6.4 | Electron main (daemon lifecycle, preload, tray, autostart) |
| 7 | 7.1-7.2 | Renderer foundation (layout, routing, hooks) |
| 8 | 8.1 | Setup wizard (5-step flow) |
| 9 | 9.1 | Dashboard |
| 10 | 10.1-10.5 | Config pages (LLM, Gateway, Skills, Channels, Advanced) |
| 11 | 11.1-11.2 | Log viewer, Settings |
| 12 | 12.1-12.4 | Security, integration tests, packaging, skills bundling |

**Total: 12 phases, 27 tasks**

Dependencies:
- Phase 2 depends on Phase 1
- Phase 3 depends on Phase 2
- Phase 4 depends on Phase 2 + 3.1
- Phase 5 depends on Phase 4.1
- Phase 6 depends on Phase 3
- Phase 7 depends on Phase 6
- Phase 8-11 depend on Phase 7
- Phase 12 depends on all previous phases
- Phases 8, 9, 10, 11 can run in parallel

Parallelization opportunities:
- Tasks 2.1, 2.2, 2.3 can run in parallel
- Tasks 3.2, 3.3, 3.4, 3.5 can run in parallel (all depend on 3.1 and Phase 2)
- Tasks 4.1, 4.2, 4.3, 4.4 can run in parallel
- Tasks 5.1, 5.2 can run in parallel
- Tasks 8.1, 9.1, 10.x, 11.x can run in parallel (all frontend pages)
