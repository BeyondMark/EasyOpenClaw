import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import node_fs from 'node:fs'
import node_path from 'node:path'
import node_os from 'node:os'
import { Heartbeat } from './heartbeat.js'
import { HEARTBEAT_INTERVAL } from '../shared/constants.js'

let tmpDir: string

beforeEach(() => {
  tmpDir = node_fs.mkdtempSync(node_path.join(node_os.tmpdir(), 'easyclaw-hb-test-'))
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  node_fs.rmSync(tmpDir, { recursive: true, force: true })
})

describe('Heartbeat', () => {
  it('starts writing heartbeat file periodically', () => {
    const filePath = node_path.join(tmpDir, 'heartbeat')
    const hb = new Heartbeat(filePath, 50)

    hb.start()

    // Immediately after start, file should exist (immediate write)
    expect(node_fs.existsSync(filePath)).toBe(true)

    // Advance time and check file gets updated
    const firstTs = node_fs.readFileSync(filePath, 'utf-8').trim()
    vi.advanceTimersByTime(50)
    const secondTs = node_fs.readFileSync(filePath, 'utf-8').trim()

    // After advancing, the timestamp should be updated
    expect(parseInt(secondTs, 10)).toBeGreaterThanOrEqual(parseInt(firstTs, 10))

    hb.stop()
  })

  it('stop() stops the interval', () => {
    const filePath = node_path.join(tmpDir, 'heartbeat')
    const hb = new Heartbeat(filePath, 50)

    hb.start()
    expect(hb.isRunning()).toBe(true)

    hb.stop()
    expect(hb.isRunning()).toBe(false)

    // Remove the file, advance time, and verify it is NOT recreated
    node_fs.unlinkSync(filePath)
    vi.advanceTimersByTime(200)
    expect(node_fs.existsSync(filePath)).toBe(false)
  })

  it('isRunning() returns correct state', () => {
    const filePath = node_path.join(tmpDir, 'heartbeat')
    const hb = new Heartbeat(filePath, 50)

    expect(hb.isRunning()).toBe(false)

    hb.start()
    expect(hb.isRunning()).toBe(true)

    hb.stop()
    expect(hb.isRunning()).toBe(false)
  })

  it('heartbeat file contains recent timestamp', () => {
    const filePath = node_path.join(tmpDir, 'heartbeat')
    const hb = new Heartbeat(filePath, 50)

    const before = Date.now()
    hb.start()
    const after = Date.now()

    const content = node_fs.readFileSync(filePath, 'utf-8').trim()
    const timestamp = parseInt(content, 10)

    expect(timestamp).toBeGreaterThanOrEqual(before)
    expect(timestamp).toBeLessThanOrEqual(after)

    hb.stop()
  })

  it('uses default interval from constants if not provided', () => {
    const filePath = node_path.join(tmpDir, 'heartbeat')
    const hb = new Heartbeat(filePath)

    const setIntervalSpy = vi.spyOn(global, 'setInterval')

    hb.start()

    expect(setIntervalSpy).toHaveBeenCalledWith(expect.any(Function), HEARTBEAT_INTERVAL)

    hb.stop()
    setIntervalSpy.mockRestore()
  })
})
