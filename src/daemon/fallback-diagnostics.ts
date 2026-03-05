import type { FailureCategory } from '../shared/types.js'
import { parseStderr } from './stderr-parser.js'

export interface DiagnosticResult {
  category: FailureCategory
  diagnosis: string
  suggestions: string[]
  severity: 'low' | 'medium' | 'high' | 'critical'
}

interface DiagnosisEntry {
  diagnosis: (stderr: string, exitCode: number | null) => string
  suggestions: string[]
  severity: DiagnosticResult['severity']
}

function extractErrorLine(stderr: string): string {
  const firstLine = stderr.split('\n')[0]?.trim() || 'unknown error'
  return firstLine.length > 200 ? firstLine.slice(0, 200) + '...' : firstLine
}

const DIAGNOSIS_MAP: Record<FailureCategory, DiagnosisEntry> = {
  config_error: {
    diagnosis: (stderr) => `Configuration error detected: ${extractErrorLine(stderr)}`,
    suggestions: [
      'Open the config editor to review and fix the configuration',
      'Check for syntax errors in your config.json5 file',
      'Restore from a recent backup if available',
    ],
    severity: 'high',
  },
  port_conflict: {
    diagnosis: (stderr) => {
      const portMatch = stderr.match(/:(\d+)/)
      const port = portMatch ? portMatch[1] : 'unknown'
      return `Port ${port} is already in use by another process`
    },
    suggestions: [
      'Change the Gateway port in settings',
      'Stop the process currently using this port',
      'Check if another OpenClaw instance is running',
    ],
    severity: 'high',
  },
  dependency_missing: {
    diagnosis: () => 'OpenClaw or a required dependency is not installed',
    suggestions: [
      'Run the installation wizard to set up OpenClaw',
      'Ensure Node.js 22+ is installed',
      'Try running: pnpm add -g openclaw',
    ],
    severity: 'critical',
  },
  permission_denied: {
    diagnosis: (stderr) => `Permission denied: ${extractErrorLine(stderr)}`,
    suggestions: [
      'Check file and directory permissions',
      'Ensure the application has write access to its data directory',
      'On Linux, check if the user has appropriate group memberships',
    ],
    severity: 'high',
  },
  crash: {
    diagnosis: (_, exitCode) =>
      `Gateway crashed${exitCode !== null ? ` with exit code ${exitCode}` : ''}`,
    suggestions: [
      'Check the Gateway logs for more details',
      'Try restarting the Gateway',
      'If the problem persists, check the OpenClaw documentation',
    ],
    severity: 'medium',
  },
  unhealthy_timeout: {
    diagnosis: () => 'Gateway health checks are timing out',
    suggestions: [
      'Check system resources (CPU, memory, disk)',
      'Restart the Gateway',
      'Check network connectivity',
    ],
    severity: 'medium',
  },
  max_retries: {
    diagnosis: (_, exitCode) =>
      `Maximum restart attempts reached${exitCode !== null ? ` (last exit code: ${exitCode})` : ''}`,
    suggestions: [
      'Review Gateway logs for recurring errors',
      'Try the AI repair option if available',
      'Check system resources and configuration',
    ],
    severity: 'high',
  },
  unknown: {
    diagnosis: (stderr, exitCode) => {
      const excerpt = stderr.slice(0, 200).trim()
      return `Unexpected error${exitCode !== null ? ` (exit code: ${exitCode})` : ''}: ${excerpt || 'no details available'}`
    },
    suggestions: [
      'Check the Gateway logs for more details',
      'Try restarting the Gateway',
      'Report this issue if it persists',
    ],
    severity: 'medium',
  },
}

/**
 * Provide fallback diagnostics when AI repair is unavailable.
 * Analyzes stderr output, exit code, and optional doctor output
 * to produce actionable diagnostic information.
 */
export function diagnose(
  stderr: string,
  exitCode: number | null,
  doctorOutput?: string,
): DiagnosticResult {
  const category = parseStderr(stderr)
  const entry = DIAGNOSIS_MAP[category]

  let diagnosis = entry.diagnosis(stderr, exitCode)

  if (doctorOutput) {
    diagnosis += `\nDoctor output: ${doctorOutput.trim()}`
  }

  return {
    category,
    diagnosis,
    suggestions: [...entry.suggestions],
    severity: entry.severity,
  }
}
