import type { GatewayStateMachine } from './gateway-manager.js'
import type { AiRepairer } from './ai-repairer.js'
import type { IpcEvent } from '../shared/ipc-protocol.js'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface GatewayRepairDeps {
  stateMachine: GatewayStateMachine
  broadcast: (event: IpcEvent) => void
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function broadcastStatusChanged(deps: GatewayRepairDeps): void {
  const detail = deps.stateMachine.getDetail()
  deps.broadcast({
    event: 'gateway:status-changed',
    status: detail.status,
    detail,
  })
}

// ---------------------------------------------------------------------------
// handleGatewayRepair
// ---------------------------------------------------------------------------

/**
 * Attempt AI-powered repair of a Gateway failure.
 *
 * 1. Check AI availability.
 * 2. Transition to repairing.
 * 3. Call aiRepairer.repair().
 * 4. Broadcast repair:result and transition accordingly.
 */
export async function handleGatewayRepair(
  deps: GatewayRepairDeps,
  aiRepairer: AiRepairer,
  stderr: string,
  exitCode: number | null,
): Promise<void> {
  try {
    // Step 1: Check AI availability
    const available = await aiRepairer.checkAvailability()
    if (!available) {
      // Cannot repair without AI — transition to failed
      deps.stateMachine.transition('repair_failed')
      broadcastStatusChanged(deps)
      deps.broadcast({
        event: 'repair:result',
        result: {
          success: false,
          actions: [],
          diagnosis: '',
          error: 'AI repair unavailable: no LLM provider configured or API key missing',
        },
      })
      return
    }

    // Step 2: Broadcast repair started
    deps.broadcast({ event: 'repair:started' })

    // Step 3: Run the repair
    const result = await aiRepairer.repair(stderr, exitCode)

    // Step 4: Broadcast result and transition
    deps.broadcast({ event: 'repair:result', result })

    if (result.success) {
      deps.stateMachine.transition('repair_success')
      broadcastStatusChanged(deps)
    } else {
      deps.stateMachine.transition('repair_failed')
      broadcastStatusChanged(deps)
    }
  } catch (err) {
    // Unexpected error during repair
    const errorMessage = err instanceof Error ? err.message : String(err)

    deps.broadcast({
      event: 'repair:result',
      result: {
        success: false,
        actions: [],
        diagnosis: '',
        error: `Repair failed unexpectedly: ${errorMessage}`,
      },
    })

    try {
      deps.stateMachine.transition('repair_failed')
      broadcastStatusChanged(deps)
    } catch {
      // Transition not valid from current state — swallow
    }
  }
}
