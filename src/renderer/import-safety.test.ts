import node_fs from 'node:fs'
import node_path from 'node:path'
import { describe, it, expect } from 'vitest'

function collectTsFiles(dir: string): string[] {
  const files: string[] = []
  const entries = node_fs.readdirSync(dir, { withFileTypes: true })

  for (const entry of entries) {
    const fullPath = node_path.join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...collectTsFiles(fullPath))
      continue
    }
    if (/\.(ts|tsx)$/.test(entry.name)) {
      files.push(fullPath)
    }
  }

  return files
}

describe('renderer import safety', () => {
  it('renderer files should not import shared/constants (node-only)', () => {
    const rendererDir = node_path.join(process.cwd(), 'src', 'renderer')
    const files = collectTsFiles(rendererDir)
    const offenders: string[] = []

    for (const file of files) {
      if (file.endsWith('import-safety.test.ts')) {
        continue
      }
      const source = node_fs.readFileSync(file, 'utf-8')
      const importsSharedConstants =
        source.includes(`from '../../shared/constants.js'`) ||
        source.includes(`from '../shared/constants.js'`) ||
        source.includes(`from '@shared/constants'`)

      if (importsSharedConstants) {
        offenders.push(node_path.relative(process.cwd(), file))
      }
    }

    expect(offenders).toEqual([])
  })
})
