import node_net from 'node:net'
import node_crypto from 'node:crypto'
import type { IpcRequest, IpcResponse, IpcEvent } from '../shared/ipc-protocol.js'
import { IpcError, OperationTimeoutError } from '../shared/errors.js'

/** Length-prefixed JSON framing: 4-byte big-endian length header + JSON payload */

function encodeMessage(obj: unknown): Buffer {
  const json = JSON.stringify(obj)
  const payload = Buffer.from(json, 'utf8')
  const header = Buffer.alloc(4)
  header.writeUInt32BE(payload.byteLength, 0)
  return Buffer.concat([header, payload])
}

/**
 * Streaming decoder that handles partial reads across TCP boundaries.
 * Calls `onMessage` for each complete JSON message decoded from the stream.
 */
class FrameDecoder {
  private buffer = Buffer.alloc(0)
  private readonly onMessage: (msg: unknown) => void

  constructor(onMessage: (msg: unknown) => void) {
    this.onMessage = onMessage
  }

  feed(chunk: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, chunk])

    while (true) {
      if (this.buffer.byteLength < 4) break

      const payloadLength = this.buffer.readUInt32BE(0)
      const totalLength = 4 + payloadLength

      if (this.buffer.byteLength < totalLength) break

      const jsonBuf = this.buffer.subarray(4, totalLength)
      this.buffer = this.buffer.subarray(totalLength)

      const parsed: unknown = JSON.parse(jsonBuf.toString('utf8'))
      this.onMessage(parsed)
    }
  }
}

/** Wire format for request messages (client -> server) */
interface WireRequest {
  id: string
  request: IpcRequest
}

/** Wire format for response messages (server -> client) */
interface WireResponse {
  id: string
  response: IpcResponse
}

/** Wire format for event messages (server -> client) */
interface WireEvent {
  event: IpcEvent
}

/** Default timeout for requests (10 seconds) */
const DEFAULT_TIMEOUT_MS = 10_000

export class IpcClient {
  private readonly socketPath: string
  private socket: node_net.Socket | null = null
  private decoder: FrameDecoder | null = null
  private readonly pendingRequests = new Map<
    string,
    { resolve: (res: IpcResponse) => void; reject: (err: Error) => void }
  >()
  private eventHandler: ((event: IpcEvent) => void) | null = null

  constructor(socketPath: string) {
    this.socketPath = socketPath
  }

  /**
   * Connect to the IPC server.
   */
  async connect(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const socket = node_net.createConnection(this.socketPath)

      this.decoder = new FrameDecoder((msg) => {
        this.handleMessage(msg)
      })

      socket.on('connect', () => {
        this.socket = socket
        resolve()
      })

      socket.on('data', (chunk: Buffer) => {
        this.decoder?.feed(chunk)
      })

      socket.on('error', (err) => {
        // Reject all pending requests on socket error
        for (const [id, pending] of this.pendingRequests) {
          pending.reject(new IpcError(err.message, id))
        }
        this.pendingRequests.clear()

        // If we haven't connected yet, reject the connect promise
        if (!this.socket) {
          reject(err)
        }
      })

      socket.on('close', () => {
        // Reject all pending requests on disconnect
        for (const [id, pending] of this.pendingRequests) {
          pending.reject(new IpcError('Connection closed', id))
        }
        this.pendingRequests.clear()
        this.socket = null
      })
    })
  }

  /**
   * Disconnect from the IPC server.
   */
  async disconnect(): Promise<void> {
    return new Promise<void>((resolve) => {
      if (!this.socket) {
        resolve()
        return
      }

      const socket = this.socket
      this.socket = null

      socket.once('close', () => {
        resolve()
      })
      socket.destroy()
    })
  }

  /**
   * Send a request to the server and await the response.
   * Throws OperationTimeoutError if no response within timeoutMs.
   */
  async request(req: IpcRequest, timeoutMs: number = DEFAULT_TIMEOUT_MS): Promise<IpcResponse> {
    if (!this.socket || this.socket.destroyed) {
      throw new IpcError('Not connected', req.type)
    }

    const id = node_crypto.randomUUID()
    const wireReq: WireRequest = { id, request: req }

    return new Promise<IpcResponse>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingRequests.delete(id)
        reject(new OperationTimeoutError(req.type, timeoutMs))
      }, timeoutMs)

      this.pendingRequests.set(id, {
        resolve: (res: IpcResponse) => {
          clearTimeout(timer)
          resolve(res)
        },
        reject: (err: Error) => {
          clearTimeout(timer)
          reject(err)
        },
      })

      this.socket!.write(encodeMessage(wireReq))
    })
  }

  /**
   * Register a handler for server-pushed events.
   * Only one handler can be active; subsequent calls replace the previous.
   */
  onEvent(handler: (event: IpcEvent) => void): void {
    this.eventHandler = handler
  }

  private handleMessage(msg: unknown): void {
    if (typeof msg !== 'object' || msg === null) return

    // Response message (has 'id' and 'response')
    if ('id' in msg && 'response' in msg) {
      const wire = msg as WireResponse
      const pending = this.pendingRequests.get(wire.id)
      if (pending) {
        this.pendingRequests.delete(wire.id)
        pending.resolve(wire.response)
      }
      return
    }

    // Event message (has 'event' but not 'id')
    if ('event' in msg && !('id' in msg)) {
      const wire = msg as WireEvent
      this.eventHandler?.(wire.event)
    }
  }
}
