# Gateway 生命周期 & 安装管理 实现计划

Date: 2026-03-06

## 问题

`daemon/index.ts` 的 IPC 请求路由只实现了 3/16 个 handler。点击"启动"时 `gateway:start` 直接返回 `Unknown request`。OpenClaw 未安装时没有引导用户去安装向导。

## 目标

1. 补全 daemon 所有 IPC handler，让 gateway 启动/停止/重启流程跑通
2. 未安装 OpenClaw 时正确引导用户到安装向导
3. 接入 HealthChecker、崩溃重试、AI 修复的完整链路

## 范围

**做**：daemon IPC 路由补全、gateway 进程管理、前端错误处理和安装引导、HealthChecker 接入、崩溃重试调度

**不做（后续迭代）**：OpenClaw uninstall/upgrade、AiRepairer._callLlm() 真实 SDK 调用、多实例管理、监控告警

---

## Phase 1: Daemon 核心 — Gateway 进程管理

**目标**：让 `gateway:start/stop/restart` 真正能启动和管理 OpenClaw 进程。

### Task 1.1: GatewayStateMachine 补充 setter

**文件**: `src/daemon/gateway-manager.ts`
**改动**: 新增 `setPid(pid)` 和 `setPort(port)` 公开方法（私有字段 `_pid`、`_port` 目前无法从外部设置）
**测试**: `src/daemon/gateway-manager.test.ts` 补充用例

### Task 1.2: 创建 gateway-spawner

**新建文件**: `src/daemon/gateway-spawner.ts`
**职责**: 封装 `execa('openclaw', ['start', '--port', port])` 调用，返回 `{ pid, kill(), onStderr() }`
**接口**:
```typescript
interface SpawnResult {
  pid: number
  kill: () => Promise<void>
  onExit: (cb: (code: number, stderr: string) => void) => void
}

function spawnGateway(port: number, dataDir: string): SpawnResult
```
**测试**: `src/daemon/gateway-spawner.test.ts`（mock execa）

### Task 1.3: 创建 gateway-handlers

**新建文件**: `src/daemon/gateway-handlers.ts`
**职责**: 异步操作函数，从 `index.ts` 分离：
- `handleGatewayStart(deps)` — spawn 进程 → 验证 → 状态转换 → broadcast
- `handleGatewayStop(deps)` — kill 进程 → 等待退出 → 状态转换
- `handleGatewayRestart(deps)` — stop → start
- `handleGatewayRepair(deps)` — 调用 AiRepairer → 根据结果转换状态

每个函数的关键流程：

**handleGatewayStart**:
1. `installer.checkEnvironment()` → OpenClaw 未安装时 `transition('dependency_missing')` 返回错误
2. `checkPortAvailable(port)` → 端口占用时 `transition('port_conflict')`
3. `spawnGateway(port, dataDir)` → 拿到 pid
4. `stateMachine.setPid(pid)` / `setPort(port)`
5. `operationRunner.runStart()` → 验证三重检查
6. 成功 → `transition('verify_success')`；失败 → `transition('process_exit')`

**注意**: 这些函数异步执行（`void handleGatewayStart(...)`），IPC handler 立即返回 `{ok: true, data: {status: 'starting'}}`。

**测试**: `src/daemon/gateway-handlers.test.ts`

### Task 1.4: 创建 config-handlers

**新建文件**: `src/daemon/config-handlers.ts`
**职责**:
- `handleConfigGet(configManager, path?)` — 完整配置或按 dot-notation path 取值
- `handleConfigSet(configManager, path, value, expectedVersion)` — 乐观锁写入 + reload 策略判断
- `handleConfigReload(configManager, stateMachine, operationRunner, gatewayPid)` — hot reload（SIGHUP）或 restart

**测试**: `src/daemon/config-handlers.test.ts`

### Task 1.5: 创建 channel-manager

**新建文件**: `src/daemon/channel-manager.ts`
**职责**: 封装 `execa('openclaw', ['channels', ...])` 调用
**方法**:
- `getStatus(): Promise<ChannelStatus[]>`
- `connect(platform, config): Promise<void>`
- `disconnect(platform): Promise<void>`

**测试**: `src/daemon/channel-manager.test.ts`（mock execa）

---

## Phase 2: Daemon 路由补全

**目标**: `daemon/index.ts` 处理所有 16 种 IPC 请求。

### Task 2.1: 初始化所有模块实例

**文件**: `src/daemon/index.ts`
**改动**: 在 `main()` 中初始化：
```
ConfigManager, LogManager, AiRepairer, OperationRunner, ChannelManager
```
维护 daemon 级状态：
```
currentGatewayPid, lastCrashContext
```

### Task 2.2: 完成 switch 路由

**文件**: `src/daemon/index.ts`
**改动**: 补全 13 个缺失的 case：

| 请求 | 调用 |
|------|------|
| `gateway:start` | 状态守卫 → `handleGatewayStart()` (async, 不 await) |
| `gateway:stop` | 状态守卫 → `handleGatewayStop()` (async) |
| `gateway:restart` | → `handleGatewayRestart()` (async) |
| `gateway:repair` | 状态守卫 → broadcast repair:started → `handleGatewayRepair()` (async) |
| `config:get` | `handleConfigGet(configManager, req.path)` |
| `config:set` | `handleConfigSet(configManager, req.path, req.value, req.expectedVersion)` |
| `config:reload` | `handleConfigReload(...)` |
| `config:validate` | `configManager.validate(req.config)` |
| `channels:status` | `channelManager.getStatus()` |
| `channels:connect` | `channelManager.connect(req.platform, req.config)` |
| `channels:disconnect` | `channelManager.disconnect(req.platform)` |
| `doctor:run` | `diagnose(lastCrashContext.stderr, lastCrashContext.exitCode)` |
| `logs:recent` | `logManager.getRecentLogs(req.source, req.lines)` |

### Task 2.3: OperationRunner 事件转发

**文件**: `src/daemon/index.ts`
**改动**: 监听 operationRunner 的 `operation:progress` 事件，通过 `ipcServer.broadcast()` 推送给前端。

---

## Phase 3: 崩溃恢复 & 健康检查

**目标**: 接入自动重试、健康检查、稳定性标记。

### Task 3.1: 崩溃重试调度器

**新建文件**: `src/daemon/crash-recovery.ts`
**职责**:
- 监听状态机 `crashed` 状态
- 读取 `RESTART_POLICY_DEFAULTS.backoff` 数组计算延迟
- 调用 `stateMachine.shouldSkipRetries()` 判断是否跳过
- 重试上限后触发 `retries_exhausted_ai_available` 或 `retries_exhausted_ai_unavailable`

**接口**:
```typescript
class CrashRecovery {
  constructor(stateMachine, aiRepairer, restartFn)
  onCrash(stderr: string, exitCode: number): void  // 入口
  cancel(): void                                      // 停止重试
}
```

**测试**: `src/daemon/crash-recovery.test.ts`

### Task 3.2: 接入 HealthChecker

**文件**: `src/daemon/index.ts`
**改动**:
- 在 gateway 进入 `running` 后启动 HealthChecker
- HealthChecker 结果回调中调用 `stateMachine.transition('health_check_passed/failed')`
- 在 `stopped`/`failed` 时停止 HealthChecker

### Task 3.3: 稳定性标记

**文件**: `src/daemon/index.ts`
**改动**: gateway 进入 `running` 后启动 120s 计时器，到期调用 `stateMachine.markStable()`。

---

## Phase 4: 前端引导

**目标**: 未安装 OpenClaw 时引导用户去安装向导，启动过程有正确的 UI 反馈。

### Task 4.1: useGatewayStatus hook 扩展

**文件**: `src/renderer/hooks/useGatewayStatus.ts`
**改动**: 初始化时并发调用 `install.check()`，暴露 `isOpenClawInstalled: boolean | null`。

### Task 4.2: GatewayStatusCard 错误处理

**文件**: `src/renderer/components/GatewayStatusCard.tsx`
**改动**:
1. `onStart` 点击时：`isOpenClawInstalled === false` → `navigate('/setup')`
2. `handleAction` 中：`result.code === 'DEPENDENCY_MISSING'` → `navigate('/setup')`
3. `case 'failed'` 分支：`failureCategory === 'dependency_missing'` → 渲染"前往安装"按钮
4. `case 'starting'` 分支：增加 spinner

### Task 4.3: IPC 错误本地化

**新建文件**: `src/renderer/utils/ipc-error.ts`
**职责**: `localizeIpcError(code, rawMessage, t)` 将 IPC 错误码映射到 i18n 文本

### Task 4.4: i18n 补充

**文件**: `src/renderer/ui/translations.ts`
**新增 key**:

| key | zh-CN | en-US |
|-----|-------|-------|
| `gateway.failed.dependencyMissing` | OpenClaw 未安装 | OpenClaw is not installed |
| `gateway.button.goSetup` | 前往安装向导 | Go to Setup |
| `gateway.error.portConflict` | 端口被占用 | Port is already in use |
| `gateway.error.invalidState` | 当前状态不允许此操作 | Operation not allowed in current state |

---

## Phase 5: 安装执行

**目标**: 实现 `installOpenClaw()` 让安装向导真正可用。

### Task 5.1: Installer 新增安装方法

**文件**: `src/daemon/installer.ts`
**新增方法**:
- `installPnpm(): Promise<void>` — `npm install -g pnpm`
- `installOpenClaw(): Promise<void>` — `pnpm add -g openclaw`（或 npm）
- `importExistingConfig(sourcePath): Promise<void>` — 复制到 `~/.easyclaw/instances/default/`

**测试**: `src/daemon/installer.test.ts` 补充

### Task 5.2: install:run handler 补全

**文件**: `src/daemon/install-flow.ts`
**改动**: `handleInstallRun` 根据 `checkEnvironment()` 结果决定执行哪些安装步骤，通过 `operation:progress` 事件报告进度。

---

## 依赖关系

```
Phase 1 (核心模块) → Phase 2 (路由接入) → Phase 3 (恢复/检查)
                                          → Phase 4 (前端引导)
                                          → Phase 5 (安装执行)
Phase 3/4/5 互相独立，可并行。
```

## 文件清单

**新建 (7)**:
- `src/daemon/gateway-spawner.ts` + test
- `src/daemon/gateway-handlers.ts` + test
- `src/daemon/config-handlers.ts` + test
- `src/daemon/channel-manager.ts` + test
- `src/daemon/crash-recovery.ts` + test
- `src/renderer/utils/ipc-error.ts`

**修改 (6)**:
- `src/daemon/gateway-manager.ts` — 新增 setPid/setPort
- `src/daemon/index.ts` — 完整路由 + 模块初始化
- `src/daemon/installer.ts` — 新增 installPnpm/installOpenClaw
- `src/daemon/install-flow.ts` — 补全 handleInstallRun
- `src/renderer/components/GatewayStatusCard.tsx` — 错误处理 + 安装引导
- `src/renderer/hooks/useGatewayStatus.ts` — 安装状态检测
- `src/renderer/ui/translations.ts` — 新增 i18n key

## 估算

| Phase | 新文件 | 改动文件 | 预计行数 |
|-------|--------|---------|---------|
| 1 | 5 (+tests) | 1 | ~600 |
| 2 | 0 | 1 | ~150 |
| 3 | 1 (+test) | 1 | ~200 |
| 4 | 1 | 3 | ~150 |
| 5 | 0 | 2 | ~100 |
| **合计** | **7** | **8** | **~1200** |
