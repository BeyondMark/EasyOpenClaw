import type {
  GatewayStatus,
  GatewayStatusDetail,
  AiRepairResult,
  ChannelStatus,
  Operation,
} from './types.js'
import type { UninstallScope, LifecycleOperation } from '../daemon/lifecycle/types.js'

// Electron -> Daemon requests
export type IpcRequest =
  | { type: 'gateway:start' }
  | { type: 'gateway:stop' }
  | { type: 'gateway:restart' }
  | { type: 'gateway:status' }
  | { type: 'gateway:repair' }
  | { type: 'config:get'; path?: string }
  | { type: 'config:set'; path: string; value: unknown; expectedVersion: number }
  | { type: 'config:reload' }
  | { type: 'config:validate'; config: object }
  | { type: 'channels:status' }
  | { type: 'channels:connect'; platform: string; config: Record<string, string> }
  | { type: 'channels:disconnect'; platform: string }
  | { type: 'doctor:run' }
  | { type: 'logs:recent'; source: 'gateway' | 'daemon' | 'repair'; lines?: number }
  | { type: 'lifecycle:status' }
  | { type: 'lifecycle:install' }
  | { type: 'lifecycle:uninstall'; scope: UninstallScope }
  | { type: 'lifecycle:start' }
  | { type: 'lifecycle:stop' }
  | { type: 'lifecycle:restart' }
  | { type: 'lifecycle:upgrade' }
  | { type: 'lifecycle:check-update' }

// Daemon -> Electron responses
export type IpcResponse =
  | { ok: true; data: unknown }
  | { ok: false; error: string; code: string }

// Daemon -> Electron push events
export type IpcEvent =
  | { event: 'gateway:status-changed'; status: GatewayStatus; detail: GatewayStatusDetail }
  | { event: 'gateway:log'; line: string }
  | { event: 'gateway:crash'; exitCode: number; restartIn: number }
  | { event: 'repair:started' }
  | { event: 'repair:result'; result: AiRepairResult }
  | { event: 'channels:status-changed'; channels: ChannelStatus[] }
  | { event: 'operation:progress'; op: Operation }
  | { event: 'system:disk-warning'; available: string }
  | { event: 'lifecycle:progress'; operation: LifecycleOperation; stepId: string; stepName: string; stepIndex: number; totalSteps: number; status: 'running' | 'success' | 'skipped' | 'failed'; message?: string }
