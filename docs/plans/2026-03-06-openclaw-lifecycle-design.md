# OpenClaw Lifecycle Management Design

Date: 2026-03-06

## Overview

Rewrite OpenClaw's install/uninstall/start/stop/upgrade capabilities with a unified Step Pipeline + Platform Strategy architecture. Replaces existing `installer.ts`, `install-flow.ts`, and lifecycle-related handlers in `gateway-handlers.ts`.

## Requirements

| Capability | Requirements |
|-----------|-------------|
| **Install** | Official script as primary method; platform-specific prerequisites auto-install (Node.js, Homebrew, Python); macOS desktop app via `brew install openclaw`; breakpoint resume support |
| **Uninstall** | User-selectable cleanup scope (program / config / data); stop running instance first |
| **Start** | Pre-start config validation (LLM key, channels); guide user to complete missing config; single instance |
| **Stop** | Graceful SIGTERM with SIGKILL fallback; verify process exit and port release |
| **Upgrade** | Manual trigger only; version comparison; config backup and restore; auto-restart if was running |

## Architecture: Step Pipeline + Platform Strategy

### Core Abstractions

```typescript
interface Step {
  id: string;
  name: string;
  platform?: NodeJS.Platform;
  failurePolicy: 'abort' | 'skip' | 'retry';
  maxRetries?: number;
  run(ctx: PipelineContext): Promise<StepResult>;
  rollback?(ctx: PipelineContext): Promise<void>;
}

interface StepResult {
  status: 'success' | 'skipped' | 'failed';
  message?: string;
  data?: Record<string, unknown>;
}

interface PipelineContext {
  platform: Platform;
  dataDir: string;
  instanceDir: string;
  config: Record<string, unknown>;
  stepData: Map<string, unknown>;
  signal: AbortSignal;
  emit(event: ProgressEvent): void;
}
```

### Pipeline Runner

```typescript
class PipelineRunner {
  async run(steps: Step[], ctx: PipelineContext): Promise<PipelineResult>;
  // 1. Filter steps by platform
  // 2. Execute sequentially, emit progress per step
  // 3. On abort: reverse rollback completed steps
  // 4. Support resumeFrom for breakpoint recovery
}

interface PipelineResult {
  status: 'completed' | 'failed' | 'cancelled';
  completedSteps: string[];
  failedStep?: { id: string; error: string };
}
```

### Platform Strategy

```typescript
interface PlatformStrategy {
  platform: NodeJS.Platform;
  checkPackageManager(): Promise<boolean>;
  installPackageManager(): Promise<void>;
  getInstallCommand(): string;
  getUninstallSteps(): string[];
  getPythonCommand(): string;
  getDesktopAppInstallCmd?(): string;
}
```

Three implementations:

| Platform | Package Manager | Install Method | Desktop App |
|----------|----------------|----------------|-------------|
| macOS | Homebrew | Official script + `brew install openclaw` | Yes |
| Linux | apt / dnf / pacman (detect) | Official script | No |
| Windows | choco / winget | Official script (PowerShell) | No |

Python is an optional dependency (skip on failure). Guidance is platform-specific:
- macOS: `brew install python`
- Linux: `apt install python3` / `dnf install python3`
- Windows: Microsoft Store or python.org

## Pipeline Definitions

### Install Pipeline

| # | Step | Failure Policy | Rollback |
|---|------|---------------|----------|
| 1 | CheckNodeStep | abort | - |
| 2 | CheckPkgManagerStep | abort | - |
| 3 | InstallPkgManagerStep | retry(3) | - |
| 4 | CheckPythonStep | skip | - |
| 5 | InstallPythonStep | skip | - |
| 6 | RunInstallScriptStep | retry(2) | uninstall |
| 7 | InstallDesktopAppStep (macOS) | skip | - |
| 8 | VerifyInstallStep | abort | - |
| 9 | InitWorkspaceStep | abort | - |

### Uninstall Pipeline

| # | Step | Failure Policy |
|---|------|---------------|
| 1 | StopIfRunningStep | abort |
| 2 | UninstallProgramStep | abort |
| 3 | UninstallDesktopAppStep (macOS) | skip |
| 4 | CleanConfigStep (user opt-in) | skip |
| 5 | CleanDataStep (user opt-in) | skip |
| 6 | VerifyUninstallStep | skip |

### Start Pipeline

| # | Step | Failure Policy |
|---|------|---------------|
| 1 | CheckInstallStep | abort |
| 2 | CheckNotRunningStep | abort |
| 3 | ValidateConfigStep | abort (returns missing items list) |
| 4 | CheckPortStep | abort |
| 5 | SpawnProcessStep | abort |
| 6 | WaitForReadyStep | retry(3) |

### Stop Pipeline

| # | Step | Failure Policy |
|---|------|---------------|
| 1 | CheckRunningStep | abort |
| 2 | GracefulStopStep | abort |
| 3 | ForceKillStep | abort (only runs if graceful fails) |
| 4 | VerifyStoppedStep | abort |

### Upgrade Pipeline

| # | Step | Failure Policy | Rollback |
|---|------|---------------|----------|
| 1 | CheckInstallStep | abort | - |
| 2 | CheckVersionStep | abort | - |
| 3 | StopIfRunningStep | abort | - |
| 4 | BackupConfigStep | abort | - |
| 5 | RunUpgradeStep | retry(2) | restore backup |
| 6 | UpgradeDesktopAppStep (macOS) | skip | - |
| 7 | VerifyInstallStep | abort | - |
| 8 | RestoreConfigStep | abort | - |
| 9 | StartIfWasRunningStep | skip | - |

### Step Reuse

| Step | Used In |
|------|---------|
| CheckInstallStep | Start, Upgrade |
| VerifyInstallStep | Install, Upgrade |
| StopIfRunningStep | Uninstall, Upgrade |

## IPC Protocol Changes

### Replaced Requests

| Old | New |
|-----|-----|
| `install:check` | `lifecycle:status` |
| `install:run` | `lifecycle:install` |
| `gateway:start` | `lifecycle:start` |
| `gateway:stop` | `lifecycle:stop` |
| `gateway:restart` | `lifecycle:restart` |

### New Requests

- `lifecycle:uninstall` — Uninstall Pipeline
- `lifecycle:upgrade` — Upgrade Pipeline
- `lifecycle:check-update` — Version check only

### Unchanged Requests

`gateway:status`, `gateway:repair`, `config:*`, `channels:*`, `doctor:run`, `logs:recent`

### Type Definitions

```typescript
type LifecycleRequest =
  | { type: 'lifecycle:status' }
  | { type: 'lifecycle:install' }
  | { type: 'lifecycle:uninstall'; scope: UninstallScope }
  | { type: 'lifecycle:start' }
  | { type: 'lifecycle:stop' }
  | { type: 'lifecycle:restart' }
  | { type: 'lifecycle:upgrade' }
  | { type: 'lifecycle:check-update' };

interface UninstallScope {
  removeConfig: boolean;
  removeData: boolean;
  removeDesktopApp: boolean;
}

interface LifecycleStatusResponse {
  installed: boolean;
  version?: string;
  latestVersion?: string;
  running: boolean;
  pid?: number;
  port?: number;
  platform: NodeJS.Platform;
  dependencies: {
    node: { installed: boolean; version?: string; sufficient: boolean };
    packageManager: { installed: boolean; name: string };
    python: { installed: boolean; version?: string };
    desktopApp?: { installed: boolean };
  };
}

interface LifecycleProgressEvent {
  event: 'lifecycle:progress';
  operation: 'install' | 'uninstall' | 'start' | 'stop' | 'upgrade';
  stepId: string;
  stepName: string;
  stepIndex: number;
  totalSteps: number;
  status: 'running' | 'success' | 'skipped' | 'failed';
  message?: string;
}
```

## File Structure

### New Files

```
src/daemon/lifecycle/
  index.ts                    # LifecycleManager
  pipeline-runner.ts          # PipelineRunner
  types.ts                    # Step/Pipeline/Context types
  platform/
    strategy.ts               # PlatformStrategy interface
    darwin.ts
    linux.ts
    win32.ts
  steps/
    check-node.ts
    check-pkg-manager.ts
    install-pkg-manager.ts
    check-python.ts
    install-python.ts
    run-install-script.ts
    install-desktop-app.ts
    verify-install.ts
    init-workspace.ts
    stop-if-running.ts
    uninstall-program.ts
    uninstall-desktop-app.ts
    clean-config.ts
    clean-data.ts
    verify-uninstall.ts
    check-not-running.ts
    validate-config.ts
    guide-config.ts
    check-port.ts
    spawn-process.ts
    wait-for-ready.ts
    graceful-stop.ts
    force-kill.ts
    verify-stopped.ts
    check-version.ts
    backup-config.ts
    run-upgrade.ts
    upgrade-desktop-app.ts
    restore-config.ts

src/renderer/
  pages/InstanceManagement.tsx
  hooks/useLifecycle.ts
```

### Deleted Files

```
src/daemon/installer.ts
src/daemon/install-flow.ts
```

### Modified Files

```
src/daemon/index.ts           # Route lifecycle:* to LifecycleManager
src/daemon/gateway-handlers.ts # Remove start/stop/restart, keep repair
src/shared/ipc-protocol.ts    # Add LifecycleRequest/Response types
src/main/ipc/handlers.ts      # Forward lifecycle:*
src/main/preload.ts           # Expose lifecycle API
src/renderer/pages/Dashboard.tsx # Use lifecycle:start/stop
```

### Module Dependencies

```
LifecycleManager
  +-- PipelineRunner
  |     +-- Step[] (assembled per operation)
  +-- PlatformStrategy (injected into PipelineContext)
  +-- GatewaySpawner (called by spawn-process step)
  +-- GatewayStateMachine (synced on start/stop)
```

## Error Handling

### Failure Policies

| Policy | Behavior | Use Case |
|--------|----------|----------|
| `abort` | Stop pipeline, reverse rollback | Core steps (install script, spawn) |
| `skip` | Log warning, continue | Optional steps (Python, desktop app) |
| `retry` | Retry N times then abort | Network steps (download, install) |

### Rollback

Triggered only on `abort`. Reverse-order `rollback()` on completed steps. Most steps don't need rollback — only `RunInstallScriptStep` (uninstall) and `SpawnProcessStep` (kill process).

### Breakpoint Resume

Install and Upgrade support resume from failed step:

```typescript
interface ResumeState {
  operation: string;
  completedSteps: string[];
  lastFailedStep: string;
  savedAt: number;
}
// Stored at ~/.easyclaw/resume-state.json
```

## UI: Instance Management Page

### Layout

```
StatusPanel         — install/run status, version, dependency status
ActionBar           — context-aware buttons (install/uninstall/start/stop/check update)
ProgressPanel       — step-by-step progress during operations
UninstallDialog     — cleanup scope selection modal
```

### Button State Rules

```
Not installed        → only [Install] enabled
Installed, stopped   → [Start] [Uninstall] [Check Update] enabled
Running              → [Stop] [Check Update] enabled
Operating            → all disabled
```

### Config Validation on Start

When `ValidateConfigStep` returns missing items:
1. ProgressPanel shows "Config incomplete"
2. Lists missing items (e.g., "LLM API Key not configured")
3. [Go to Config] button navigates to config page
4. User returns and clicks [Start] again

## Testing

### Unit Tests

Each Step's `run()` and `rollback()` tested independently with mocked external commands. PipelineRunner tested for execute/skip/retry/rollback/resume logic. All three PlatformStrategy implementations tested.

### Integration Tests

Full pipeline execution with mocked system commands but real step-to-step data flow.

### Test Files

```
src/daemon/lifecycle/
  pipeline-runner.test.ts
  platform/darwin.test.ts
  platform/linux.test.ts
  platform/win32.test.ts
  steps/check-node.test.ts
  steps/run-install-script.test.ts
  steps/spawn-process.test.ts
  ...
```

Framework: Vitest (consistent with existing project).
