import type { PlatformStrategy } from '../types.js'
import { DarwinStrategy } from './darwin.js'
import { LinuxStrategy } from './linux.js'
import { Win32Strategy } from './win32.js'

export function createPlatformStrategy(platform?: NodeJS.Platform): PlatformStrategy {
  const p = platform ?? process.platform
  switch (p) {
    case 'darwin': return new DarwinStrategy()
    case 'linux':  return new LinuxStrategy()
    case 'win32':  return new Win32Strategy()
    default: throw new Error(`Unsupported platform: ${p}`)
  }
}

export { DarwinStrategy, LinuxStrategy, Win32Strategy }
