import type { Step } from './types.js'
import type { StopIfRunningDeps } from './steps/stop-if-running.js'
import type { SpawnDeps } from './steps/spawn-process.js'
import type { GracefulStopDeps } from './steps/graceful-stop.js'
import type { ValidateConfigDeps } from './steps/validate-config.js'
import type { CheckRunningDeps } from './steps/check-running.js'
import type { CheckNotRunningDeps } from './steps/check-not-running.js'
import type { VerifyStoppedDeps } from './steps/verify-stopped.js'

import { CheckNodeStep } from './steps/check-node.js'
import { CheckPkgManagerStep } from './steps/check-pkg-manager.js'
import { InstallPkgManagerStep } from './steps/install-pkg-manager.js'
import { CheckPythonStep } from './steps/check-python.js'
import { RunInstallScriptStep } from './steps/run-install-script.js'
import { InstallDesktopAppStep } from './steps/install-desktop-app.js'
import { VerifyInstallStep } from './steps/verify-install.js'
import { InitWorkspaceStep } from './steps/init-workspace.js'
import { StopIfRunningStep } from './steps/stop-if-running.js'
import { UninstallProgramStep } from './steps/uninstall-program.js'
import { UninstallDesktopAppStep } from './steps/uninstall-desktop-app.js'
import { CleanConfigStep } from './steps/clean-config.js'
import { CleanDataStep } from './steps/clean-data.js'
import { VerifyUninstallStep } from './steps/verify-uninstall.js'
import { CheckInstallStep } from './steps/check-install.js'
import { CheckNotRunningStep } from './steps/check-not-running.js'
import { ValidateConfigStep } from './steps/validate-config.js'
import { CheckPortStep } from './steps/check-port.js'
import { SpawnProcessStep } from './steps/spawn-process.js'
import { WaitForReadyStep } from './steps/wait-for-ready.js'
import { CheckRunningStep } from './steps/check-running.js'
import { GracefulStopStep } from './steps/graceful-stop.js'
import { ForceKillStep } from './steps/force-kill.js'
import { VerifyStoppedStep } from './steps/verify-stopped.js'
import { CheckVersionStep } from './steps/check-version.js'
import { BackupConfigStep } from './steps/backup-config.js'
import { RunUpgradeStep } from './steps/run-upgrade.js'
import { UpgradeDesktopAppStep } from './steps/upgrade-desktop-app.js'
import { RestoreConfigStep } from './steps/restore-config.js'

export interface PipelineDeps {
  stopDeps: StopIfRunningDeps
  spawnDeps: SpawnDeps
  gracefulStopDeps: GracefulStopDeps
  validateConfigDeps: ValidateConfigDeps
  checkRunningDeps: CheckRunningDeps
  checkNotRunningDeps: CheckNotRunningDeps
  verifyStoppedDeps: VerifyStoppedDeps
}

export function createInstallPipeline(): Step[] {
  return [
    new CheckNodeStep(),
    new CheckPkgManagerStep(),
    new InstallPkgManagerStep(),
    new CheckPythonStep(),
    new RunInstallScriptStep(),
    new InstallDesktopAppStep(),
    new VerifyInstallStep(),
    new InitWorkspaceStep(),
  ]
}

export function createUninstallPipeline(deps: PipelineDeps): Step[] {
  return [
    new StopIfRunningStep(deps.stopDeps),
    new UninstallProgramStep(),
    new UninstallDesktopAppStep(),
    new CleanConfigStep(),
    new CleanDataStep(),
    new VerifyUninstallStep(),
  ]
}

export function createStartPipeline(deps: PipelineDeps): Step[] {
  return [
    new CheckInstallStep(),
    new CheckNotRunningStep(deps.checkNotRunningDeps),
    new ValidateConfigStep(deps.validateConfigDeps),
    new CheckPortStep(),
    new SpawnProcessStep(deps.spawnDeps),
    new WaitForReadyStep(),
  ]
}

export function createStopPipeline(deps: PipelineDeps): Step[] {
  return [
    new CheckRunningStep(deps.checkRunningDeps),
    new GracefulStopStep(deps.gracefulStopDeps),
    new ForceKillStep(deps.gracefulStopDeps),
    new VerifyStoppedStep(deps.verifyStoppedDeps),
  ]
}

export function createUpgradePipeline(deps: PipelineDeps): Step[] {
  return [
    new CheckInstallStep(),
    new CheckVersionStep(),
    new StopIfRunningStep(deps.stopDeps),
    new BackupConfigStep(),
    new RunUpgradeStep(),
    new UpgradeDesktopAppStep(),
    new VerifyInstallStep(),
    new RestoreConfigStep(),
  ]
}
