import type { FailureCategory } from '../shared/types.js'

interface PatternRule {
  pattern: RegExp
  category: FailureCategory
}

const rules: PatternRule[] = [
  // port_conflict (highest priority)
  { pattern: /EADDRINUSE/i, category: 'port_conflict' },
  { pattern: /address already in use/i, category: 'port_conflict' },

  // config_error
  { pattern: /config parse error/i, category: 'config_error' },
  { pattern: /invalid configuration/i, category: 'config_error' },
  { pattern: /SyntaxError.*config/i, category: 'config_error' },
  { pattern: /ENOENT.*config/i, category: 'config_error' },

  // dependency_missing
  { pattern: /command not found/i, category: 'dependency_missing' },
  { pattern: /Cannot find module/i, category: 'dependency_missing' },
  { pattern: /spawn.*ENOENT/i, category: 'dependency_missing' },

  // permission_denied
  { pattern: /EACCES/i, category: 'permission_denied' },
  { pattern: /permission denied/i, category: 'permission_denied' },
  { pattern: /EPERM/i, category: 'permission_denied' },
]

/**
 * Parse Gateway stderr output and categorize it into a failure type.
 * Checks patterns in priority order and returns the first match.
 * Pure function with no side effects.
 */
export function parseStderr(stderr: string): FailureCategory {
  for (const rule of rules) {
    if (rule.pattern.test(stderr)) {
      return rule.category
    }
  }
  return 'unknown'
}
