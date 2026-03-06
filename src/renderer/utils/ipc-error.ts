export function localizeIpcError(
  code: string,
  rawMessage: string,
  t: (key: string) => string,
): string {
  const keyMap: Record<string, string> = {
    DEPENDENCY_MISSING: 'gateway.error.dependencyMissing',
    PORT_CONFLICT: 'gateway.error.portConflict',
    INVALID_STATE: 'gateway.error.invalidState',
    VERSION_MISMATCH: 'gateway.error.versionMismatch',
  }
  const key = keyMap[code]
  return key ? t(key) : rawMessage
}
