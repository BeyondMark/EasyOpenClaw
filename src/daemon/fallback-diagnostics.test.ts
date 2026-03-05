import { describe, it, expect } from 'vitest'
import { diagnose } from './fallback-diagnostics.js'

describe('diagnose', () => {
  describe('config_error', () => {
    it('provides diagnosis for config parse errors', () => {
      const result = diagnose('Error: config parse error at line 5', 1)
      expect(result.category).toBe('config_error')
      expect(result.diagnosis).toContain('Configuration error')
      expect(result.diagnosis).toContain('config parse error')
    })

    it('suggests opening config editor', () => {
      const result = diagnose('Error: config parse error at line 5', 1)
      expect(result.suggestions.some((s) => s.toLowerCase().includes('config editor'))).toBe(true)
    })

    it('has high severity', () => {
      const result = diagnose('Error: config parse error at line 5', 1)
      expect(result.severity).toBe('high')
    })
  })

  describe('port_conflict', () => {
    it('provides diagnosis for EADDRINUSE', () => {
      const result = diagnose('Error: listen EADDRINUSE: address already in use :::18789', 1)
      expect(result.category).toBe('port_conflict')
      expect(result.diagnosis).toContain('already in use')
    })

    it('includes port number in diagnosis when available', () => {
      const result = diagnose('Error: listen EADDRINUSE: address already in use :::18789', 1)
      expect(result.diagnosis).toContain('18789')
    })

    it('suggests changing port or stopping occupying process', () => {
      const result = diagnose('Error: listen EADDRINUSE: address already in use :::18789', 1)
      expect(result.suggestions.some((s) => s.toLowerCase().includes('port'))).toBe(true)
      expect(result.suggestions.some((s) => s.toLowerCase().includes('stop'))).toBe(true)
    })

    it('has high severity', () => {
      const result = diagnose('Error: listen EADDRINUSE: address already in use :::18789', 1)
      expect(result.severity).toBe('high')
    })
  })

  describe('dependency_missing', () => {
    it('provides diagnosis for missing openclaw', () => {
      const result = diagnose('command not found: openclaw', 127)
      expect(result.category).toBe('dependency_missing')
      expect(result.diagnosis).toContain('not installed')
    })

    it('suggests running install wizard', () => {
      const result = diagnose('command not found: openclaw', 127)
      expect(result.suggestions.some((s) => s.toLowerCase().includes('install'))).toBe(true)
    })

    it('has critical severity', () => {
      const result = diagnose('command not found: openclaw', 127)
      expect(result.severity).toBe('critical')
    })
  })

  describe('permission_denied', () => {
    it('provides diagnosis for EACCES', () => {
      const result = diagnose("Error: EACCES: permission denied, open '/etc/foo'", 1)
      expect(result.category).toBe('permission_denied')
      expect(result.diagnosis).toContain('Permission denied')
    })

    it('suggests checking file permissions', () => {
      const result = diagnose("Error: EACCES: permission denied, open '/etc/foo'", 1)
      expect(result.suggestions.some((s) => s.toLowerCase().includes('permission'))).toBe(true)
    })

    it('has high severity', () => {
      const result = diagnose("Error: EACCES: permission denied, open '/etc/foo'", 1)
      expect(result.severity).toBe('high')
    })
  })

  describe('unknown errors', () => {
    it('provides generic diagnosis for unknown errors', () => {
      const result = diagnose('something went wrong', 1)
      expect(result.category).toBe('unknown')
      expect(result.diagnosis).toContain('Unexpected error')
    })

    it('includes stderr excerpt in diagnosis', () => {
      const result = diagnose('something went wrong with the frobnicator', 1)
      expect(result.diagnosis).toContain('something went wrong with the frobnicator')
    })

    it('suggests checking logs', () => {
      const result = diagnose('something went wrong', 1)
      expect(result.suggestions.some((s) => s.toLowerCase().includes('log'))).toBe(true)
    })

    it('has medium severity', () => {
      const result = diagnose('something went wrong', 1)
      expect(result.severity).toBe('medium')
    })
  })

  describe('exit codes', () => {
    it('includes exit code in diagnosis when available', () => {
      const result = diagnose('something went wrong', 42)
      expect(result.diagnosis).toContain('42')
    })

    it('handles null exit code', () => {
      const result = diagnose('something went wrong', null)
      expect(result.diagnosis).not.toContain('null')
      expect(result.category).toBe('unknown')
    })
  })

  describe('doctor output integration', () => {
    it('includes doctor findings in diagnosis when provided', () => {
      const doctorOutput = 'WARN: Node.js version is outdated'
      const result = diagnose('something went wrong', 1, doctorOutput)
      expect(result.diagnosis).toContain('Doctor output')
      expect(result.diagnosis).toContain('Node.js version is outdated')
    })

    it('works without doctor output', () => {
      const result = diagnose('something went wrong', 1)
      expect(result.diagnosis).not.toContain('Doctor output')
    })
  })
})
