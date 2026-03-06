import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ChannelManager } from './channel-manager.js'
import { EasyClawError, DependencyMissingError } from '../shared/errors.js'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function createMockExec() {
  return vi.fn<(cmd: string, args: string[]) => Promise<{ stdout: string; stderr: string }>>()
}

function resolved(stdout: string, stderr = '') {
  return Promise.resolve({ stdout, stderr })
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ChannelManager', () => {
  let exec: ReturnType<typeof createMockExec>
  let manager: ChannelManager

  beforeEach(() => {
    exec = createMockExec()
    manager = new ChannelManager({ execCommand: exec })
  })

  // -------------------------------------------------------------------------
  // getStatus
  // -------------------------------------------------------------------------

  describe('getStatus', () => {
    it('parses valid JSON array output', async () => {
      const channels = [
        { platform: 'whatsapp', connected: true, name: 'Main' },
        { platform: 'telegram', connected: false, error: 'auth expired' },
      ]
      exec.mockReturnValueOnce(resolved(JSON.stringify(channels)))

      const result = await manager.getStatus()

      expect(exec).toHaveBeenCalledWith('openclaw', [
        'channels',
        'status',
        '--json',
      ])
      expect(result).toEqual(channels)
    })

    it('throws on non-JSON output', async () => {
      exec.mockReturnValueOnce(resolved('not json at all'))

      const error = await manager.getStatus().catch((e: unknown) => e)
      expect(error).toBeInstanceOf(EasyClawError)
      expect((error as EasyClawError).code).toBe('CHANNEL_PARSE_ERROR')
    })

    it('throws on JSON output that is not an array', async () => {
      exec.mockReturnValueOnce(resolved('{"status":"ok"}'))

      await expect(manager.getStatus()).rejects.toThrow(
        /expected a JSON array/,
      )
    })

    it('throws when the command fails', async () => {
      const err = new Error('exit code 1')
      Object.assign(err, { stderr: 'openclaw: unknown command' })
      exec.mockRejectedValueOnce(err)

      const error = await manager.getStatus().catch((e: unknown) => e)
      expect(error).toBeInstanceOf(EasyClawError)
      expect((error as EasyClawError).code).toBe('CHANNEL_COMMAND_FAILED')
    })
  })

  // -------------------------------------------------------------------------
  // connect
  // -------------------------------------------------------------------------

  describe('connect', () => {
    it('builds correct command args with config entries', async () => {
      exec.mockReturnValueOnce(resolved(''))

      await manager.connect('whatsapp', {
        phone: '+1234567890',
        token: 'abc123',
      })

      expect(exec).toHaveBeenCalledWith('openclaw', [
        'channels',
        'connect',
        'whatsapp',
        '--config',
        'phone=+1234567890',
        '--config',
        'token=abc123',
      ])
    })

    it('builds correct command args with empty config', async () => {
      exec.mockReturnValueOnce(resolved(''))

      await manager.connect('telegram', {})

      expect(exec).toHaveBeenCalledWith('openclaw', [
        'channels',
        'connect',
        'telegram',
      ])
    })

    it('throws when the command fails', async () => {
      const err = new Error('exit code 1')
      Object.assign(err, { stderr: 'invalid config' })
      exec.mockRejectedValueOnce(err)

      await expect(
        manager.connect('whatsapp', { phone: '123' }),
      ).rejects.toThrow(EasyClawError)
    })
  })

  // -------------------------------------------------------------------------
  // disconnect
  // -------------------------------------------------------------------------

  describe('disconnect', () => {
    it('builds correct command args', async () => {
      exec.mockReturnValueOnce(resolved(''))

      await manager.disconnect('telegram')

      expect(exec).toHaveBeenCalledWith('openclaw', [
        'channels',
        'disconnect',
        'telegram',
      ])
    })

    it('throws when the command fails', async () => {
      const err = new Error('exit code 1')
      Object.assign(err, { stderr: 'not connected' })
      exec.mockRejectedValueOnce(err)

      await expect(manager.disconnect('slack')).rejects.toThrow(EasyClawError)
    })
  })

  // -------------------------------------------------------------------------
  // ENOENT handling (openclaw not installed)
  // -------------------------------------------------------------------------

  describe('openclaw not found (ENOENT)', () => {
    it('throws DependencyMissingError on getStatus', async () => {
      const err = new Error('spawn openclaw ENOENT')
      Object.assign(err, { code: 'ENOENT' })
      exec.mockRejectedValueOnce(err)

      const error = await manager.getStatus().catch((e: unknown) => e)
      expect(error).toBeInstanceOf(DependencyMissingError)
      expect((error as DependencyMissingError).dependency).toBe('openclaw')
    })

    it('throws DependencyMissingError on connect', async () => {
      const err = new Error('spawn openclaw ENOENT')
      Object.assign(err, { code: 'ENOENT' })
      exec.mockRejectedValueOnce(err)

      await expect(
        manager.connect('whatsapp', { phone: '123' }),
      ).rejects.toThrow(DependencyMissingError)
    })

    it('throws DependencyMissingError on disconnect', async () => {
      const err = new Error('spawn openclaw ENOENT')
      Object.assign(err, { code: 'ENOENT' })
      exec.mockRejectedValueOnce(err)

      await expect(manager.disconnect('telegram')).rejects.toThrow(
        DependencyMissingError,
      )
    })
  })

  // -------------------------------------------------------------------------
  // Generic error without stderr
  // -------------------------------------------------------------------------

  describe('generic error handling', () => {
    it('falls back to error message when stderr is empty', async () => {
      exec.mockRejectedValueOnce(new Error('something went wrong'))

      await expect(manager.getStatus()).rejects.toThrow(/something went wrong/)
    })

    it('prefers stderr over error message', async () => {
      const err = new Error('exit code 1')
      Object.assign(err, { stderr: 'detailed stderr output' })
      exec.mockRejectedValueOnce(err)

      await expect(manager.getStatus()).rejects.toThrow(
        /detailed stderr output/,
      )
    })
  })
})
