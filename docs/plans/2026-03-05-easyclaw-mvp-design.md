# EasyOpenClaw MVP Design

Date: 2026-03-05

## 1. Overview

EasyOpenClaw is an Electron-based management platform for OpenClaw. It solves all OpenClaw usage pain points by providing process supervision, visual configuration, guided installation, and AI-powered repair.

Target users: developers first (knows npm, uses terminal), then iterate to support non-technical users.

## 2. MVP Scope

### In scope

| Feature | Description |
|---------|-------------|
| Daemon supervision | Full state machine, operation verification, crash recovery |
| AI repair | LLM-powered diagnosis when retries exhausted, with fallback |
| LLM config (OpenClaw) | Dual protocol (Anthropic/OpenAI compatible), custom endpoints, multi-provider, fallback models |
| LLM config (EasyOpenClaw) | Separate config for AI repair engine |
| Channel connection | Guided setup (WhatsApp QR, Telegram token, etc.) + status monitoring |
| Visual config | Form-based for common settings + built-in JSON5 editor for advanced |
| Pre-installed Skills | Bundled curated skills, GUI enable/disable |
| Progressive install | Environment detection, guided install, resume on interruption |
| Import existing config | Detect and import existing OpenClaw setup |
| Log viewer | Gateway/Daemon/Repair logs with filtering |
| Integrated doctor | openclaw doctor as part of health checks |
| Tray + autostart | Configurable minimize-to-tray, optional boot autostart |

### Out of scope (future)

- Monitoring dashboard / alerting
- Multi-instance management
- Version detection + update notification
- Skill marketplace

## 3. Architecture

```
+--------------+    IPC     +--------------------+
|  Electron    |<---------->|  Daemon            |
|  +- Main     |  (Socket)  |  +- GatewayManager |
|  +- Renderer |            |  +- OperationRunner|
|  +- Tray     |            |  +- HealthChecker  |
+--------------+            |  +- AiRepairer     |
                            |  +- ConfigManager  |
                            |  +- Installer      |
                            |  +- IpcServer      |
                            +--------+-----------+
                                     |
                            spawn / signal / verify
                                     |
                            +--------v-----------+
                            |  OpenClaw Gateway   |
                            |  (WebSocket :18789) |
                            +--------------------+
```

### Project structure

```
src/
  main/                    # Electron main process
    app.ts                 # Entry, window/tray management
    tray.ts                # System tray
    ipc/                   # Electron <-> Renderer IPC
    daemon-client.ts       # Daemon IPC client

  daemon/                  # Standalone daemon process
    index.ts               # Daemon entry
    gateway-manager.ts     # Gateway lifecycle (state machine)
    operation-runner.ts    # Operation execution + verification
    health-checker.ts      # Routine health checks
    ai-repairer.ts         # AI diagnosis and repair
    config-manager.ts      # Config read/write/reload/validation
    installer.ts           # OpenClaw install detection + guidance
    ipc-server.ts          # IPC server

  renderer/                # React frontend
    pages/
      Dashboard.tsx        # Main panel (status + quick actions)
      Setup.tsx            # Installation wizard
      ConfigLlm.tsx        # OpenClaw LLM config
      ConfigChannels.tsx   # Channel management
      ConfigGateway.tsx    # Gateway settings
      ConfigSkills.tsx     # Skills management
      ConfigAdvanced.tsx   # JSON5 editor
      Logs.tsx             # Log viewer
      Settings.tsx         # EasyOpenClaw own settings
    components/
    hooks/

  shared/                  # Shared across all processes
    types.ts
    constants.ts
    ipc-protocol.ts

resources/
  skills/                  # Bundled skills
  icons/
```

### Data directory

```
~/.easyclaw/
  daemon.pid
  daemon.sock             # Unix Socket (macOS/Linux)
  heartbeat               # Daemon heartbeat timestamp
  settings.json           # EasyOpenClaw own settings
  install-progress.json   # Installation progress (resume support)
  instances/
    default/
      gateway.pid
      config.json5        # OpenClaw config
      config.json5.bak.*  # Config backups
      logs/
        gateway.log       # Gateway log (rotated)
        daemon.log        # Daemon log
        repair.log        # AI repair log
      skills/             # Pre-installed skills directory
  ai/
    repair-history.json   # AI repair history
```

## 4. Daemon Design

### 4.1 Gateway States

```typescript
type GatewayStatus =
  | 'stopped'       // Not running
  | 'starting'      // Spawning, awaiting verification
  | 'running'       // Healthy
  | 'unhealthy'     // Process alive but health checks failing
  | 'stopping'      // Graceful shutdown in progress
  | 'crashed'       // Exited, pending auto-restart
  | 'repairing'     // AI diagnosis and repair in progress
  | 'failed'        // Terminal state, needs user intervention
```

### 4.2 Failure Categories

```typescript
type FailureCategory =
  | 'crash'                // Process exited unexpectedly, retryable
  | 'unhealthy_timeout'    // Health checks failing, retryable
  | 'max_retries'          // Retries exhausted
  | 'config_error'         // Config parse/validation failure
  | 'port_conflict'        // Port occupied by another process
  | 'dependency_missing'   // OpenClaw/Node.js not installed
  | 'permission_denied'    // Filesystem or network permission issue
  | 'unknown'              // Unclassified

const RETRYABLE: FailureCategory[] = ['crash', 'unhealthy_timeout']
const NON_RETRYABLE: FailureCategory[] = [
  'config_error', 'port_conflict',
  'dependency_missing', 'permission_denied'
]
```

### 4.3 State Transitions

```
User clicks "Start" or Daemon auto-start
  |
  v
[starting] -- spawn process
  |
  +-- Operation verification (1s interval, 15 attempts)
  |   Check: PID alive? Port listening? API responsive?
  |
  +-- All pass --> [running]
  |
  +-- Failure detected --> parse stderr:
      +-- config_error ---------> [failed] (show in config editor)
      +-- port_conflict --------> [failed] (show occupying process info)
      +-- dependency_missing ---> [failed] (jump to install wizard)
      +-- permission_denied ----> [failed] (show fix instructions)
      +-- crash / unknown ------> [crashed]

[running] -- routine health checks
  |
  +-- Process exits --> [crashed]
  +-- 3 consecutive health check failures --> [unhealthy]
  +-- Disk space critical --> [unhealthy]

[unhealthy]
  +-- 2 consecutive checks pass --> [running]
  +-- 6 consecutive failures --> force restart --> [crashed]
  +-- User clicks restart --> restart operation

[crashed]
  +-- Retryable + retries < 5 + no duplicate error --> [starting] (with backoff)
  +-- Duplicate error detected (2x same stderr) --> skip remaining retries
  +-- Retries exhausted or non-retryable --> [repairing] (if AI available)
  +-- Retries exhausted + AI unavailable --> [failed]

[repairing]
  +-- Check AI availability first (LLM configured + connectable?)
  |   +-- Not available --> [failed] (with pattern-match + doctor diagnosis)
  |
  +-- Collect context (logs, stderr, config, system info)
  +-- Backup config
  +-- Call LLM for diagnosis + structured repair actions
  +-- Execute repair (config changes only, within allowed fields)
  +-- Attempt start with full verification
  |   +-- Success --> [running] (notify user what was fixed)
  |   +-- Failure --> rollback config --> [failed]
  +-- LLM timeout/error --> [failed]
  +-- Max 1 AI attempt, no loops

[failed]
  +-- Display reason based on FailureCategory
  +-- User options: [Retry] [Let AI try] [Open config] [View logs]
  +-- User action --> [starting] or [repairing]

[stopping] -- SIGTERM
  +-- Process exits + port released --> [stopped]
  +-- 5s timeout --> SIGKILL --> verify --> [stopped] or [failed]
```

### 4.4 Operation Verification Model

Every operation (start/stop/restart/config-reload) follows:

```typescript
type OperationState = 'pending' | 'executing' | 'verifying' | 'success' | 'failed' | 'timeout'

interface Operation {
  id: string
  type: 'start' | 'stop' | 'restart' | 'config-reload'
  state: OperationState
  startedAt: number
  timeout: number
  verifyAttempts: number
  maxVerifyAttempts: number
  error?: string
}
```

Start verification: PID alive + port listening + API responsive (all 3 must pass).
Stop verification: process exited + port released (both must pass).
Restart: verified stop, then verified start.
Config-reload: write config, reload/restart, read back config and compare.

### 4.5 Health Check Configuration

```typescript
interface HealthCheckConfig {
  routine: {
    interval: 10_000          // Every 10s
    timeout: 5_000            // Per-check timeout
    unhealthyAfter: 3         // 3 consecutive failures -> unhealthy
    forceRestartAfter: 6      // 6 consecutive -> force restart
    recoveryAfter: 2          // 2 consecutive passes -> recovered
    integrateDoctorCheck: true // Run openclaw doctor periodically
  }
  operationVerify: {
    interval: 1_000           // Every 1s (more frequent)
    timeout: 3_000
    maxAttempts: 15           // ~15s total
    checks: ['pid', 'port', 'api']
  }
  system: {
    diskSpace: {
      warnBelow: '500MB'
      criticalBelow: '100MB'
    }
  }
  channels: {
    trigger: ['gateway_started', 'routine', 'user_request']
    interval: 60_000          // Every 60s
    method: 'openclaw channels status --probe'
    onDisconnect: 'notify_only'  // Don't auto-reconnect
  }
}
```

### 4.6 Restart Policy

```typescript
interface RestartPolicy {
  maxRetries: 5
  backoff: [5, 10, 30, 60, 60]    // seconds
  stableThreshold: 120             // Reset counter after 120s stable
  skipOnDuplicateError: true       // Skip retries if same stderr 2x
  aiRepair: {
    maxAttempts: 1
    timeout: 30_000
    rollbackOnFailure: true
    checkAvailabilityFirst: true
  }
}
```

### 4.7 AI Repair

Safety boundaries:

```typescript
const AI_REPAIR_LIMITS = {
  maxAttempts: 1,
  configChangeOnly: true,
  mustBackup: true,
  rollbackOnFailure: true,
  timeout: 30_000,
  forbidden: [
    'gateway.auth.token',
    'gateway.auth.password',
    'skills.entries.*.apiKey',
    'skills.entries.*.env',
  ],
  allowed: [
    'gateway.port',
    'gateway.bind',
    'gateway.mode',
    'gateway.controlUi.*',
    'skills.allowBundled',
    'skills.load.*',
    'skills.entries.*.enabled',
    'agents.defaults.*',
  ],
}
```

Fallback when AI unavailable: stderr pattern matching + openclaw doctor output + common error code -> known solution mapping.

### 4.8 Failure Detection Methods

| Failure type | Detection method | Target state |
|-------------|-----------------|-------------|
| Process crash | Child process `exit` event, exitCode != 0 | crashed |
| Port unreachable | Health check WebSocket connect fails 3x | unhealthy |
| Config error | stderr matches `config parse error` / `invalid configuration` | failed(config_error) |
| Port conflict | stderr matches `EADDRINUSE` | failed(port_conflict) |
| Not installed | `which openclaw` fails or stderr `command not found` | failed(dependency_missing) |
| Permission denied | stderr matches `EACCES` / `permission denied` | failed(permission_denied) |
| Disk space | statvfs check below threshold | unhealthy |

### 4.9 Port Conflict Handling

Do NOT auto-change port. Query occupying process and present to user:

```typescript
interface PortConflictDetail {
  port: number
  occupiedBy: {
    pid: number
    processName: string
    user: string
  } | null
  isOpenClawInstance: boolean  // Is it another OpenClaw Gateway?
}
```

If occupying process is OpenClaw: offer [Adopt this instance] / [Stop it and manage] / [Change port].
If other process: offer [Change OpenClaw port] / [Close occupying process] / [Later].

### 4.10 Config Error Handling

Do NOT auto-send to AI repair. Separate by source:

- From GUI operation: This is an EasyOpenClaw bug, log the error.
- From external edit: Open config editor, highlight error line, let user fix.
- AI repair only available as user-initiated option ("Let AI try" button).

### 4.11 Daemon Self-Resilience

```
Daemon writes heartbeat file every 5s.

Electron on startup:
  PID exists + heartbeat fresh -> daemon OK, connect
  PID exists + heartbeat stale -> daemon stuck, kill and respawn
  PID absent -> spawn new daemon

Daemon internally:
  uncaughtException / unhandledRejection -> log, attempt graceful recovery
  If unrecoverable -> restart self
```

### 4.12 Orphan Gateway Adoption

On daemon startup, before spawning new Gateway:

```typescript
async function adoptOrStart(): Promise<void> {
  const pid = readPidFile('gateway.pid')
  if (pid) {
    const isGateway = await verifyProcess(pid, {
      checkCmdLine: 'openclaw',
      checkPort: expectedPort,
      checkApiResponse: true,
    })
    if (isGateway) {
      adopt(pid)  // Monitor this process
      return
    }
    removePidFile('gateway.pid')
  }
  start()
}
```

### 4.13 Concurrent Config Protection

```typescript
interface ConfigFile {
  _version: number
  _lastModifiedBy: 'user' | 'ai-repair' | 'daemon'
  _lastModifiedAt: number
  // ... actual config content
}

// Optimistic concurrency: check version before write
// During AI repair: lock GUI config editing
```

### 4.14 Log Rotation

```typescript
interface LogRotation {
  maxSize: '50MB'
  maxFiles: 5
  compress: true  // gzip old files
}
```

### 4.15 Config Hot-Reload vs Restart

Program determines reload strategy automatically:

```typescript
const RESTART_REQUIRED_FIELDS = [
  'gateway.port', 'gateway.bind', 'gateway.auth.mode', 'gateway.tailscale.*'
]
const HOT_RELOAD_FIELDS = [
  'gateway.auth.rateLimit.*', 'gateway.controlUi.*',
  'skills.entries.*', 'agents.defaults.*'
]

function determineReloadStrategy(changes: ConfigDiff[]): 'hot' | 'restart' {
  return changes.some(c => matchesAny(c.path, RESTART_REQUIRED_FIELDS))
    ? 'restart' : 'hot'
}
```

## 5. IPC Protocol

### Electron -> Daemon (Request/Response)

```typescript
type IpcRequest =
  | { type: 'gateway:start' }
  | { type: 'gateway:stop' }
  | { type: 'gateway:restart' }
  | { type: 'gateway:status' }
  | { type: 'gateway:repair' }
  | { type: 'config:get'; path?: string }
  | { type: 'config:set'; path: string; value: unknown; expectedVersion: number }
  | { type: 'config:reload' }
  | { type: 'config:validate'; config: object }
  | { type: 'install:check' }
  | { type: 'install:run' }
  | { type: 'channels:status' }
  | { type: 'doctor:run' }
  | { type: 'logs:recent'; source: 'gateway' | 'daemon' | 'repair'; lines?: number }

type IpcResponse =
  | { ok: true; data: unknown }
  | { ok: false; error: string; code: string }
```

### Daemon -> Electron (Push Events)

```typescript
type IpcEvent =
  | { event: 'gateway:status-changed'; status: GatewayStatus; detail: GatewayStatusDetail }
  | { event: 'gateway:log'; line: string }
  | { event: 'gateway:crash'; exitCode: number; restartIn: number }
  | { event: 'repair:started' }
  | { event: 'repair:result'; result: AiRepairResult }
  | { event: 'channels:status-changed'; channels: ChannelStatus[] }
  | { event: 'operation:progress'; op: Operation }
  | { event: 'system:disk-warning'; available: string }
```

## 6. Frontend Design

### 6.1 Page Structure

Sidebar:
- Dashboard (main panel)
- OpenClaw Config
  - AI Models (LLM providers)
  - Channels
  - Gateway
  - Skills
  - Advanced Editor
- Logs
- EasyOpenClaw Settings
- Gateway status indicator (always visible)

### 6.2 First-Time Setup Wizard

Steps: Environment Check -> Install OpenClaw -> Configure LLM -> Connect Channel -> Done

Each step persisted to install-progress.json for resume on interruption.

Existing OpenClaw detected: offer [Import existing config] or [Fresh setup].

Environment check includes: Node.js (exists + version >= 22), pnpm, OpenClaw.

### 6.3 LLM Configuration (Two Separate Areas)

**EasyOpenClaw Settings page** - Self-use LLM:
- Single provider for AI repair engine
- Protocol (Anthropic/OpenAI compatible) + endpoint + API key
- Optional: works without it, AI repair disabled

**OpenClaw Config > AI Models page** - OpenClaw's LLM:
- Multiple providers with priority ordering
- Each: protocol + endpoint + API key + test connection
- Model assignment: default model, fallback model, PDF model
- Context length setting

### 6.4 LLM Provider Config

Two protocols only:
- Anthropic compatible: baseUrl (default: api.anthropic.com, changeable for proxies) + API key
- OpenAI compatible: baseUrl (default: api.openai.com/v1, changeable for proxies/Ollama/any) + API key (optional for local)

Test connection before saving: verify connectivity, list available models.

### 6.5 Channel Connection

Each platform has its own guided flow:
- WhatsApp: QR code display, wait for scan, real-time status
- Telegram: Bot token input, link to tutorial, test connection
- Discord: Bot token input, link to tutorial, test connection
- Others: similar guided flows

Channel health displayed on dashboard with real-time status.
Disconnect: notify user only, don't auto-reconnect (channel reconnection is OpenClaw's responsibility, may require re-auth).

### 6.6 Config Management

Common settings: form-based UI with real-time validation.
Advanced settings: built-in JSON5 editor with syntax highlighting, autocomplete, live validation.
All config changes: validate before save, auto-determine hot-reload vs restart, backup before write.

### 6.7 Dashboard

Shows: Gateway status (with state-specific colors and messages), channel connection states, LLM status, recent events.

State-specific displays:
- running: green, uptime, PID, port
- unhealthy: yellow warning bar
- crashed: red warning, retry countdown
- repairing: blue info bar with live output
- failed: red error block with reason + action buttons

### 6.8 Tray

Menu: status, open window, restart/stop Gateway, autostart toggle, quit.
Icon color follows Gateway state: green/yellow/red/blue.
Window close behavior: configurable (minimize to tray or quit).

### 6.9 Single Instance Lock

Use Electron requestSingleInstanceLock to prevent multiple instances.

## 7. Security

### API Key Storage

Use OS-level credential management:
- macOS: Keychain
- Windows: Credential Manager (via keytar)
- Linux: libsecret (GNOME Keyring / KDE Wallet)

Config files store references (apiKeyRef), never plaintext keys.

### IPC Security

- daemon.sock: chmod 0600 (current user only)
- Electron renderer: contextBridge whitelist API only, no direct Node.js access

## 8. Packaging

Daemon bundled as extraResources, runs via Electron's Node.js with ELECTRON_RUN_AS_NODE=1.
Pre-installed skills bundled in resources/skills/.
Targets: macOS (dmg), Windows (exe + NSIS), Linux (AppImage).

Boot autostart:
- macOS: Login Items (app.setLoginItemSettings)
- Windows: Registry Run key
- Linux: ~/.config/autostart/easyclaw.desktop

## 9. Pre-installed Skills

Selection criteria: commonly expected, no extra dependencies, no extra API keys needed.
Current list: peekaboo (screenshot + vision), web-search.

Install method: copy from bundle to OpenClaw workspace on first setup.
For existing users: only add missing skills, don't overwrite existing ones.

## 10. Key Dependencies

- Electron, React 19, TypeScript 5
- execa (process management), json5 (config), keytar (secrets)
- @anthropic-ai/sdk + openai (AI repair)
- pino + pino-roll (logging with rotation)
- Node.js net module for IPC (no extra dependency)
- Vite + electron-builder (build), Vitest + Playwright (test)
