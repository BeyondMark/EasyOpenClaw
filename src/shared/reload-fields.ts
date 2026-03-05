// Config fields that require Gateway restart
export const RESTART_REQUIRED_FIELDS = [
  'gateway.port',
  'gateway.bind',
  'gateway.auth.mode',
  'gateway.tailscale.*',
]

// Config fields that can be hot-reloaded
export const HOT_RELOAD_FIELDS = [
  'gateway.auth.rateLimit.*',
  'gateway.controlUi.*',
  'skills.entries.*',
  'agents.defaults.*',
]
