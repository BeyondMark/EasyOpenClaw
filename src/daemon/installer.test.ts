import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import node_fs from 'node:fs'
import node_fs_promises from 'node:fs/promises'
import node_path from 'node:path'
import node_os from 'node:os'

vi.mock('execa', () => ({
  execa: vi.fn(),
}))

import { execa } from 'execa'
import { Installer } from './installer.js'

const mockExeca = vi.mocked(execa)

/** Helper to create a mock execa resolved value with the given stdout. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mockResult(stdout: string): any {
  return { stdout }
}

let tmpDir: string
let installer: Installer

beforeEach(() => {
  tmpDir = node_fs.mkdtempSync(node_path.join(node_os.tmpdir(), 'easyclaw-installer-test-'))
  installer = new Installer(tmpDir)
  vi.clearAllMocks()
})

afterEach(() => {
  node_fs.rmSync(tmpDir, { recursive: true, force: true })
})

describe('Installer', () => {
  describe('checkEnvironment', () => {
    it('detects Node.js with version', async () => {
      mockExeca.mockResolvedValueOnce(mockResult('v22.5.0'))
      mockExeca.mockResolvedValueOnce(mockResult('9.15.0'))
      mockExeca.mockRejectedValueOnce(new Error('command not found'))

      const result = await installer.checkEnvironment()

      expect(result.node.exists).toBe(true)
      expect(result.node.version).toBe('22.5.0')
    })

    it('detects Node.js meeting minimum version (>=22)', async () => {
      mockExeca.mockResolvedValueOnce(mockResult('v22.5.0'))
      mockExeca.mockResolvedValueOnce(mockResult('9.15.0'))
      mockExeca.mockRejectedValueOnce(new Error('command not found'))

      const result = await installer.checkEnvironment()

      expect(result.node.meetsMinimum).toBe(true)
    })

    it('detects Node.js below minimum version', async () => {
      mockExeca.mockResolvedValueOnce(mockResult('v20.11.1'))
      mockExeca.mockResolvedValueOnce(mockResult('9.15.0'))
      mockExeca.mockRejectedValueOnce(new Error('command not found'))

      const result = await installer.checkEnvironment()

      expect(result.node.exists).toBe(true)
      expect(result.node.version).toBe('20.11.1')
      expect(result.node.meetsMinimum).toBe(false)
    })

    it('handles Node.js not found', async () => {
      mockExeca.mockRejectedValueOnce(new Error('command not found'))
      mockExeca.mockRejectedValueOnce(new Error('command not found'))
      mockExeca.mockRejectedValueOnce(new Error('command not found'))

      const result = await installer.checkEnvironment()

      expect(result.node.exists).toBe(false)
      expect(result.node.version).toBeUndefined()
      expect(result.node.meetsMinimum).toBe(false)
    })

    it('detects pnpm with version', async () => {
      mockExeca.mockResolvedValueOnce(mockResult('v22.5.0'))
      mockExeca.mockResolvedValueOnce(mockResult('9.15.0'))
      mockExeca.mockRejectedValueOnce(new Error('command not found'))

      const result = await installer.checkEnvironment()

      expect(result.pnpm.exists).toBe(true)
      expect(result.pnpm.version).toBe('9.15.0')
    })

    it('handles pnpm not found', async () => {
      mockExeca.mockResolvedValueOnce(mockResult('v22.5.0'))
      mockExeca.mockRejectedValueOnce(new Error('command not found'))
      mockExeca.mockRejectedValueOnce(new Error('command not found'))

      const result = await installer.checkEnvironment()

      expect(result.pnpm.exists).toBe(false)
      expect(result.pnpm.version).toBeUndefined()
    })

    it('detects openclaw with version', async () => {
      mockExeca.mockResolvedValueOnce(mockResult('v22.5.0'))
      mockExeca.mockResolvedValueOnce(mockResult('9.15.0'))
      mockExeca.mockResolvedValueOnce(mockResult('1.2.3'))

      const result = await installer.checkEnvironment()

      expect(result.openclaw.exists).toBe(true)
      expect(result.openclaw.version).toBe('1.2.3')
    })

    it('handles openclaw not found', async () => {
      mockExeca.mockResolvedValueOnce(mockResult('v22.5.0'))
      mockExeca.mockResolvedValueOnce(mockResult('9.15.0'))
      mockExeca.mockRejectedValueOnce(new Error('command not found'))

      const result = await installer.checkEnvironment()

      expect(result.openclaw.exists).toBe(false)
      expect(result.openclaw.version).toBeUndefined()
    })
  })

  describe('parseNodeVersion', () => {
    it('parses v22.0.0', () => {
      const result = Installer.parseNodeVersion('v22.0.0')
      expect(result).toEqual({ major: 22, minor: 0, patch: 0 })
    })

    it('parses v20.11.1', () => {
      const result = Installer.parseNodeVersion('v20.11.1')
      expect(result).toEqual({ major: 20, minor: 11, patch: 1 })
    })

    it('returns null for invalid format', () => {
      expect(Installer.parseNodeVersion('not-a-version')).toBeNull()
    })

    it('returns null for empty string', () => {
      expect(Installer.parseNodeVersion('')).toBeNull()
    })
  })

  describe('meetsMinimumNodeVersion', () => {
    it('22.0.0 meets minimum 22', () => {
      expect(Installer.meetsMinimumNodeVersion('22.0.0')).toBe(true)
    })

    it('23.1.0 meets minimum 22', () => {
      expect(Installer.meetsMinimumNodeVersion('23.1.0')).toBe(true)
    })

    it('20.11.1 does not meet minimum 22', () => {
      expect(Installer.meetsMinimumNodeVersion('20.11.1')).toBe(false)
    })

    it('handles versions with v prefix', () => {
      expect(Installer.meetsMinimumNodeVersion('v22.5.0')).toBe(true)
      expect(Installer.meetsMinimumNodeVersion('v20.0.0')).toBe(false)
    })
  })

  describe('progress tracking', () => {
    it('saves progress to file', () => {
      const progress = {
        currentStep: 2,
        completedSteps: [0, 1],
        startedAt: 1000,
        lastUpdatedAt: 2000,
      }

      installer.saveProgress(progress)

      const filePath = node_path.join(tmpDir, 'install-progress.json')
      expect(node_fs.existsSync(filePath)).toBe(true)
      const content = JSON.parse(node_fs.readFileSync(filePath, 'utf-8'))
      expect(content).toEqual(progress)
    })

    it('loads saved progress', () => {
      const progress = {
        currentStep: 3,
        completedSteps: [0, 1, 2],
        startedAt: 1000,
        lastUpdatedAt: 3000,
        data: { foo: 'bar' },
      }

      installer.saveProgress(progress)
      const loaded = installer.loadProgress()

      expect(loaded).toEqual(progress)
    })

    it('returns null for missing progress file', () => {
      const loaded = installer.loadProgress()
      expect(loaded).toBeNull()
    })

    it('clears progress file', () => {
      const progress = {
        currentStep: 1,
        completedSteps: [0],
        startedAt: 1000,
        lastUpdatedAt: 1500,
      }

      installer.saveProgress(progress)
      installer.clearProgress()

      const filePath = node_path.join(tmpDir, 'install-progress.json')
      expect(node_fs.existsSync(filePath)).toBe(false)
      expect(installer.loadProgress()).toBeNull()
    })

    it('creates data directory if needed', () => {
      const nestedDir = node_path.join(tmpDir, 'nested', 'deep')
      const nestedInstaller = new Installer(nestedDir)

      const progress = {
        currentStep: 0,
        completedSteps: [],
        startedAt: 1000,
        lastUpdatedAt: 1000,
      }

      nestedInstaller.saveProgress(progress)

      expect(node_fs.existsSync(nestedDir)).toBe(true)
      expect(nestedInstaller.loadProgress()).toEqual(progress)
    })
  })

  describe('detectExistingInstall', () => {
    it('detects existing OpenClaw config', async () => {
      const configDir = node_path.join(tmpDir, '.openclaw')
      node_fs.mkdirSync(configDir, { recursive: true })
      node_fs.writeFileSync(node_path.join(configDir, 'config.json5'), '{}')

      const result = await installer.detectExistingInstall([
        node_path.join(tmpDir, '.openclaw', 'config.json5'),
      ])

      expect(result.found).toBe(true)
      expect(result.configPath).toBe(node_path.join(tmpDir, '.openclaw', 'config.json5'))
    })

    it('returns not found when no config exists', async () => {
      const result = await installer.detectExistingInstall([
        node_path.join(tmpDir, '.openclaw', 'config.json5'),
        node_path.join(tmpDir, '.config', 'openclaw', 'config.json5'),
      ])

      expect(result.found).toBe(false)
      expect(result.configPath).toBeUndefined()
    })
  })

  describe('skill bundling', () => {
    let bundledDir: string
    let targetDir: string

    beforeEach(() => {
      bundledDir = node_path.join(tmpDir, 'bundled-skills')
      targetDir = node_path.join(tmpDir, 'target-skills')
    })

    it('listBundledSkills returns skill directory names', async () => {
      // Create bundled skills directory with two skill subdirectories
      node_fs.mkdirSync(node_path.join(bundledDir, 'skill-a'), { recursive: true })
      node_fs.mkdirSync(node_path.join(bundledDir, 'skill-b'), { recursive: true })
      // Create a file that should be ignored (not a directory)
      node_fs.writeFileSync(node_path.join(bundledDir, 'README.md'), '# readme')

      const skills = await Installer.listBundledSkills(bundledDir)

      expect(skills).toHaveLength(2)
      expect(skills).toContain('skill-a')
      expect(skills).toContain('skill-b')
    })

    it('listBundledSkills returns empty array if path missing', async () => {
      const nonExistentPath = node_path.join(tmpDir, 'does-not-exist')

      const skills = await Installer.listBundledSkills(nonExistentPath)

      expect(skills).toEqual([])
    })

    it('copyBundledSkills copies new skills to target', async () => {
      // Set up bundled skill with a file inside
      const skillDir = node_path.join(bundledDir, 'my-skill')
      node_fs.mkdirSync(skillDir, { recursive: true })
      node_fs.writeFileSync(node_path.join(skillDir, 'index.js'), 'export default {}')
      node_fs.writeFileSync(node_path.join(skillDir, 'config.json'), '{"name":"my-skill"}')

      // Ensure target exists but is empty
      node_fs.mkdirSync(targetDir, { recursive: true })

      const result = await Installer.copyBundledSkills(bundledDir, targetDir)

      expect(result.copied).toEqual(['my-skill'])
      expect(result.skipped).toEqual([])

      // Verify files were actually copied
      const copiedIndex = await node_fs_promises.readFile(
        node_path.join(targetDir, 'my-skill', 'index.js'),
        'utf-8',
      )
      expect(copiedIndex).toBe('export default {}')

      const copiedConfig = await node_fs_promises.readFile(
        node_path.join(targetDir, 'my-skill', 'config.json'),
        'utf-8',
      )
      expect(copiedConfig).toBe('{"name":"my-skill"}')
    })

    it('copyBundledSkills skips existing skills', async () => {
      // Set up bundled skills
      const skillADir = node_path.join(bundledDir, 'skill-a')
      node_fs.mkdirSync(skillADir, { recursive: true })
      node_fs.writeFileSync(node_path.join(skillADir, 'index.js'), 'bundled version')

      const skillBDir = node_path.join(bundledDir, 'skill-b')
      node_fs.mkdirSync(skillBDir, { recursive: true })
      node_fs.writeFileSync(node_path.join(skillBDir, 'index.js'), 'new skill')

      // skill-a already exists in target with different content
      const existingDir = node_path.join(targetDir, 'skill-a')
      node_fs.mkdirSync(existingDir, { recursive: true })
      node_fs.writeFileSync(node_path.join(existingDir, 'index.js'), 'user version')

      const result = await Installer.copyBundledSkills(bundledDir, targetDir)

      expect(result.copied).toEqual(['skill-b'])
      expect(result.skipped).toEqual(['skill-a'])

      // Verify existing skill was NOT overwritten
      const existingContent = await node_fs_promises.readFile(
        node_path.join(targetDir, 'skill-a', 'index.js'),
        'utf-8',
      )
      expect(existingContent).toBe('user version')

      // Verify new skill was copied
      const newContent = await node_fs_promises.readFile(
        node_path.join(targetDir, 'skill-b', 'index.js'),
        'utf-8',
      )
      expect(newContent).toBe('new skill')
    })

    it('copyBundledSkills handles empty bundled directory', async () => {
      node_fs.mkdirSync(bundledDir, { recursive: true })
      node_fs.mkdirSync(targetDir, { recursive: true })

      const result = await Installer.copyBundledSkills(bundledDir, targetDir)

      expect(result.copied).toEqual([])
      expect(result.skipped).toEqual([])
    })

    it('syncBundledSkillsForInstance copies skills into instance skills directory', async () => {
      const skillDir = node_path.join(bundledDir, 'peekaboo')
      node_fs.mkdirSync(skillDir, { recursive: true })
      node_fs.writeFileSync(node_path.join(skillDir, 'SKILL.md'), '# Peekaboo')

      const result = await installer.syncBundledSkillsForInstance('default', bundledDir)
      const expectedTarget = node_path.join(tmpDir, 'instances', 'default', 'skills')

      expect(result.targetPath).toBe(expectedTarget)
      expect(result.copied).toEqual(['peekaboo'])
      expect(result.skipped).toEqual([])

      const copied = await node_fs_promises.readFile(
        node_path.join(expectedTarget, 'peekaboo', 'SKILL.md'),
        'utf-8',
      )
      expect(copied).toBe('# Peekaboo')
    })

    it('syncBundledSkillsForInstance skips existing skills on subsequent runs', async () => {
      const skillDir = node_path.join(bundledDir, 'web-search')
      node_fs.mkdirSync(skillDir, { recursive: true })
      node_fs.writeFileSync(node_path.join(skillDir, 'SKILL.md'), '# Web Search')

      const first = await installer.syncBundledSkillsForInstance('default', bundledDir)
      const second = await installer.syncBundledSkillsForInstance('default', bundledDir)

      expect(first.copied).toEqual(['web-search'])
      expect(first.skipped).toEqual([])
      expect(second.copied).toEqual([])
      expect(second.skipped).toEqual(['web-search'])
    })
  })
})
