#!/usr/bin/env node
/**
 * Kill the EasyOpenClaw daemon process and clean up stale files.
 * Usage: node scripts/kill-daemon.mjs
 */
import node_fs from 'node:fs'
import node_path from 'node:path'
import node_os from 'node:os'

const DATA_DIR = node_path.join(node_os.homedir(), '.easyclaw')
const PID_PATH = node_path.join(DATA_DIR, 'daemon.pid')
const SOCK_PATH = node_path.join(DATA_DIR, 'daemon.sock')

function readPid() {
  try {
    return parseInt(node_fs.readFileSync(PID_PATH, 'utf-8').trim(), 10)
  } catch {
    return null
  }
}

function isAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

function cleanup() {
  for (const f of [PID_PATH, SOCK_PATH]) {
    try {
      node_fs.unlinkSync(f)
    } catch {
      // ignore
    }
  }
}

const pid = readPid()

if (pid && isAlive(pid)) {
  process.kill(pid, 'SIGTERM')
  // Wait up to 3s for graceful exit
  let waited = 0
  while (isAlive(pid) && waited < 3000) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100)
    waited += 100
  }
  if (isAlive(pid)) {
    process.kill(pid, 'SIGKILL')
  }
  cleanup()
  console.log(`Daemon (PID ${pid}) stopped.`)
} else {
  cleanup()
  console.log(pid ? `Daemon (PID ${pid}) was not running. Cleaned up stale files.` : 'No daemon running.')
}
