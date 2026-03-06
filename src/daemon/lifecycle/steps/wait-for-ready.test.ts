import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { WaitForReadyStep } from './wait-for-ready.js'
import type { PipelineContext } from '../types.js'

function makeCtx(port?: number, aborted = false): PipelineContext {
  const stepData = new Map<string, unknown>()
  if (port !== undefined) {
    stepData.set('port', port)
  }
  return {
    stepData,
    signal: { aborted } as AbortSignal,
  } as unknown as PipelineContext
}

describe('WaitForReadyStep', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('has correct metadata', () => {
    const step = new WaitForReadyStep()
    expect(step.id).toBe('wait-for-ready')
    expect(step.name).toBe('Wait for Gateway Ready')
    expect(step.failurePolicy).toBe('abort')
  })

  it('returns success when gateway connects immediately', async () => {
    const step = new WaitForReadyStep()
    // Override tryConnect to succeed immediately
    vi.spyOn(step as any, 'tryConnect').mockResolvedValue(true)

    const result = await step.run(makeCtx(9999))
    expect(result.status).toBe('success')
    expect(result.message).toContain('9999')
  })

  it('returns success after a few retries', async () => {
    const step = new WaitForReadyStep()
    let attempt = 0
    vi.spyOn(step as any, 'tryConnect').mockImplementation(async () => {
      attempt++
      return attempt >= 3
    })

    const promise = step.run(makeCtx(9999))
    // Advance timers for the retry intervals
    await vi.advanceTimersByTimeAsync(1000) // attempt 2
    await vi.advanceTimersByTimeAsync(1000) // attempt 3 (succeeds)

    const result = await promise
    expect(result.status).toBe('success')
  })

  it('returns failed when cancelled via signal', async () => {
    const step = new WaitForReadyStep()
    vi.spyOn(step as any, 'tryConnect').mockResolvedValue(false)

    const abortController = new AbortController()
    const ctx = {
      stepData: new Map<string, unknown>(),
      signal: abortController.signal,
    } as unknown as PipelineContext

    abortController.abort()

    const result = await step.run(ctx)
    expect(result.status).toBe('failed')
    expect(result.message).toContain('Cancelled')
  })

  it('returns failed on timeout', async () => {
    const step = new WaitForReadyStep()
    vi.spyOn(step as any, 'tryConnect').mockResolvedValue(false)

    const promise = step.run(makeCtx(9999))
    // Advance past the 30s timeout
    await vi.advanceTimersByTimeAsync(31_000)

    const result = await promise
    expect(result.status).toBe('failed')
    expect(result.message).toContain('did not become ready')
  })

  it('defaults to port 18789', async () => {
    const step = new WaitForReadyStep()
    const spy = vi.spyOn(step as any, 'tryConnect').mockResolvedValue(true)

    await step.run(makeCtx())
    expect(spy).toHaveBeenCalledWith(18789)
  })
})
