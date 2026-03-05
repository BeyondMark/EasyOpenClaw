import node_fs from 'node:fs'
import node_fs_promises from 'node:fs/promises'
import node_path from 'node:path'
import node_os from 'node:os'
import { execa } from 'execa'
import type { EnvironmentCheck, InstallProgress } from '../shared/types.js'

// ---------------------------------------------------------------------------
// Version parsing
// ---------------------------------------------------------------------------

interface ParsedVersion {
  major: number
  minor: number
  patch: number
}

const VERSION_RE = /^v?(\d+)\.(\d+)\.(\d+)/

// ---------------------------------------------------------------------------
// Default config search paths for OpenClaw
// ---------------------------------------------------------------------------

function defaultConfigPaths(): string[] {
  const home = node_os.homedir()
  return [
    node_path.join(home, '.openclaw', 'config.json5'),
    node_path.join(home, '.config', 'openclaw', 'config.json5'),
  ]
}

// ---------------------------------------------------------------------------
// Installer
// ---------------------------------------------------------------------------

export class Installer {
  private readonly dataDir: string
  private readonly progressFile: string

  constructor(dataDir: string) {
    this.dataDir = dataDir
    this.progressFile = node_path.join(dataDir, 'install-progress.json')
  }

  // -----------------------------------------------------------------------
  // Environment detection
  // -----------------------------------------------------------------------

  async checkEnvironment(): Promise<EnvironmentCheck> {
    const [node, pnpm, openclaw] = await Promise.all([
      this.detectNode(),
      this.detectPnpm(),
      this.detectOpenClaw(),
    ])

    return { node, pnpm, openclaw }
  }

  private async detectNode(): Promise<EnvironmentCheck['node']> {
    try {
      const { stdout } = await execa('node', ['--version'])
      const raw = stdout.trim()
      const parsed = Installer.parseNodeVersion(raw)
      const version = parsed ? `${parsed.major}.${parsed.minor}.${parsed.patch}` : raw
      const meetsMinimum = Installer.meetsMinimumNodeVersion(raw)
      return { exists: true, version, meetsMinimum }
    } catch {
      return { exists: false, meetsMinimum: false }
    }
  }

  private async detectPnpm(): Promise<EnvironmentCheck['pnpm']> {
    try {
      const { stdout } = await execa('pnpm', ['--version'])
      const version = stdout.trim()
      return { exists: true, version }
    } catch {
      return { exists: false }
    }
  }

  private async detectOpenClaw(): Promise<EnvironmentCheck['openclaw']> {
    try {
      const { stdout } = await execa('openclaw', ['--version'])
      const version = stdout.trim()
      return { exists: true, version }
    } catch {
      return { exists: false }
    }
  }

  // -----------------------------------------------------------------------
  // Existing installation detection
  // -----------------------------------------------------------------------

  async detectExistingInstall(
    searchPaths?: string[],
  ): Promise<{ found: boolean; configPath?: string }> {
    const paths = searchPaths ?? defaultConfigPaths()

    for (const configPath of paths) {
      try {
        node_fs.accessSync(configPath, node_fs.constants.F_OK)
        return { found: true, configPath }
      } catch {
        // path does not exist, continue
      }
    }

    return { found: false }
  }

  // -----------------------------------------------------------------------
  // Progress tracking
  // -----------------------------------------------------------------------

  saveProgress(progress: InstallProgress): void {
    node_fs.mkdirSync(this.dataDir, { recursive: true })
    node_fs.writeFileSync(this.progressFile, JSON.stringify(progress, null, 2))
  }

  loadProgress(): InstallProgress | null {
    try {
      const content = node_fs.readFileSync(this.progressFile, 'utf-8')
      return JSON.parse(content) as InstallProgress
    } catch {
      return null
    }
  }

  clearProgress(): void {
    try {
      node_fs.unlinkSync(this.progressFile)
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw err
      }
    }
  }

  // -----------------------------------------------------------------------
  // Static version helpers
  // -----------------------------------------------------------------------

  static parseNodeVersion(versionString: string): ParsedVersion | null {
    const match = VERSION_RE.exec(versionString)
    if (!match) return null
    return {
      major: parseInt(match[1], 10),
      minor: parseInt(match[2], 10),
      patch: parseInt(match[3], 10),
    }
  }

  static meetsMinimumNodeVersion(version: string, minimum = '22.0.0'): boolean {
    const current = Installer.parseNodeVersion(version)
    const min = Installer.parseNodeVersion(minimum)
    if (!current || !min) return false

    if (current.major !== min.major) return current.major > min.major
    if (current.minor !== min.minor) return current.minor > min.minor
    return current.patch >= min.patch
  }

  // -----------------------------------------------------------------------
  // Skill bundling
  // -----------------------------------------------------------------------

  /**
   * Sync bundled skills to an instance-specific skills directory.
   * Existing skills are preserved and only missing ones are copied.
   */
  async syncBundledSkillsForInstance(
    instanceName = 'default',
    bundledPath = Installer.getBundledSkillsPath(),
  ): Promise<{ copied: string[]; skipped: string[]; targetPath: string }> {
    const targetPath = node_path.join(this.dataDir, 'instances', instanceName, 'skills')
    const result = await Installer.copyBundledSkills(bundledPath, targetPath)
    return {
      ...result,
      targetPath,
    }
  }

  /**
   * Returns the path to the bundled skills directory shipped with the app.
   */
  static getBundledSkillsPath(): string {
    const packagedPath =
      typeof process.resourcesPath === 'string'
        ? node_path.join(process.resourcesPath, 'skills')
        : null
    const devPath = node_path.resolve(import.meta.dirname, '..', '..', 'resources', 'skills')

    if (packagedPath && node_fs.existsSync(packagedPath)) {
      return packagedPath
    }
    return devPath
  }

  /**
   * Lists skill directory names inside the given bundled skills path.
   * Returns an empty array when the path does not exist.
   */
  static async listBundledSkills(bundledPath: string): Promise<string[]> {
    try {
      const entries = await node_fs_promises.readdir(bundledPath, { withFileTypes: true })
      return entries.filter((e) => e.isDirectory()).map((e) => e.name)
    } catch {
      return []
    }
  }

  /**
   * Copies skill directories from `bundledPath` into `targetPath`.
   *
   * - Skills that already exist in `targetPath` are skipped (never overwritten).
   * - Missing skills are recursively copied.
   *
   * Returns lists of copied and skipped skill names.
   */
  static async copyBundledSkills(
    bundledPath: string,
    targetPath: string,
  ): Promise<{ copied: string[]; skipped: string[] }> {
    const skills = await Installer.listBundledSkills(bundledPath)
    const copied: string[] = []
    const skipped: string[] = []

    await node_fs_promises.mkdir(targetPath, { recursive: true })

    for (const skill of skills) {
      const dest = node_path.join(targetPath, skill)
      try {
        await node_fs_promises.access(dest)
        // Destination already exists -- skip
        skipped.push(skill)
      } catch {
        // Destination does not exist -- copy recursively
        const src = node_path.join(bundledPath, skill)
        await copyDirRecursive(src, dest)
        copied.push(skill)
      }
    }

    return { copied, skipped }
  }
}

// ---------------------------------------------------------------------------
// Recursive directory copy helper
// ---------------------------------------------------------------------------

async function copyDirRecursive(src: string, dest: string): Promise<void> {
  await node_fs_promises.mkdir(dest, { recursive: true })
  const entries = await node_fs_promises.readdir(src, { withFileTypes: true })

  for (const entry of entries) {
    const srcPath = node_path.join(src, entry.name)
    const destPath = node_path.join(dest, entry.name)

    if (entry.isDirectory()) {
      await copyDirRecursive(srcPath, destPath)
    } else {
      await node_fs_promises.copyFile(srcPath, destPath)
    }
  }
}
