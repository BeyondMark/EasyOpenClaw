import { describe, it, expect } from 'vitest'
import { parseStderr } from './stderr-parser.js'

describe('parseStderr', () => {
  describe('config_error detection', () => {
    it('detects "config parse error"', () => {
      expect(parseStderr('Error: config parse error at line 5')).toBe('config_error')
    })
    it('detects "invalid configuration"', () => {
      expect(parseStderr('invalid configuration: missing field "port"')).toBe('config_error')
    })
    it('detects JSON parse errors in config', () => {
      expect(parseStderr('SyntaxError: Unexpected token in config.json5')).toBe('config_error')
    })
    it('detects "ENOENT" for config file', () => {
      expect(parseStderr("Error: ENOENT: no such file or directory, open 'config.json5'")).toBe(
        'config_error',
      )
    })
  })

  describe('port_conflict detection', () => {
    it('detects EADDRINUSE', () => {
      expect(parseStderr('Error: listen EADDRINUSE: address already in use :::18789')).toBe(
        'port_conflict',
      )
    })
    it('detects "address already in use"', () => {
      expect(parseStderr('Error: address already in use :18789')).toBe('port_conflict')
    })
  })

  describe('dependency_missing detection', () => {
    it('detects "command not found"', () => {
      expect(parseStderr('command not found: openclaw')).toBe('dependency_missing')
    })
    it('detects "not found" for module', () => {
      expect(parseStderr("Error: Cannot find module 'openclaw'")).toBe('dependency_missing')
    })
    it('detects "ENOENT" for executable', () => {
      expect(parseStderr('spawn openclaw ENOENT')).toBe('dependency_missing')
    })
  })

  describe('permission_denied detection', () => {
    it('detects EACCES', () => {
      expect(parseStderr("Error: EACCES: permission denied, open '/etc/foo'")).toBe(
        'permission_denied',
      )
    })
    it('detects "permission denied" text', () => {
      expect(parseStderr('Error: permission denied')).toBe('permission_denied')
    })
    it('detects EPERM', () => {
      expect(parseStderr('Error: EPERM: operation not permitted')).toBe('permission_denied')
    })
  })

  describe('unknown fallback', () => {
    it('returns unknown for unrecognized errors', () => {
      expect(parseStderr('something went wrong')).toBe('unknown')
    })
    it('returns unknown for empty string', () => {
      expect(parseStderr('')).toBe('unknown')
    })
    it('returns unknown for generic error', () => {
      expect(parseStderr('Error: unexpected error occurred')).toBe('unknown')
    })
  })

  describe('priority ordering', () => {
    it('prioritizes config_error over unknown', () => {
      expect(parseStderr('Error: config parse error\nsome other stuff')).toBe('config_error')
    })
    it('prioritizes port_conflict when EADDRINUSE present', () => {
      expect(parseStderr('failed to start\nEADDRINUSE\nretrying...')).toBe('port_conflict')
    })
  })
})
