import node_net from 'node:net'
import node_fs from 'node:fs'
import type { IpcRequest, IpcResponse, IpcEvent } from '../shared/ipc-protocol.js'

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
      // Need at least the 4-byte header
      if (this.buffer.byteLength < 4) break

      const payloadLength = this.buffer.readUInt32BE(0)
      const totalLength = 4 + payloadLength

      // Wait for the full payload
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

type RequestHandler = (req: IpcRequest) => Promise<IpcResponse>

export class IpcServer {
  private readonly socketPath: string
  private server: node_net.Server | null = null
  private readonly clients = new Set<node_net.Socket>()
  private requestHandler: RequestHandler | null = null

  constructor(socketPath: string) {
    this.socketPath = socketPath
  }

  /**
   * Register a handler for incoming requests.
   * Only one handler can be active; subsequent calls replace the previous.
   */
  onRequest(handler: RequestHandler): void {
    this.requestHandler = handler
  }

  /**
   * Start listening on the Unix socket.
   * Cleans up stale socket files and sets 0600 permissions.
   */
  async start(): Promise<void> {
    // Clean up stale socket file
    try {
      node_fs.unlinkSync(this.socketPath)
    } catch {
      // File doesn't exist -- that's fine
    }

    return new Promise<void>((resolve, reject) => {
      const srv = node_net.createServer((socket) => this.handleConnection(socket))

      srv.on('error', (err) => {
        reject(err)
      })

      srv.listen(this.socketPath, () => {
        // Set socket file permissions to 0600 (owner read+write only)
        if (process.platform !== 'win32') {
          try {
            node_fs.chmodSync(this.socketPath, 0o600)
          } catch {
            // Best effort on chmod
          }
        }
        this.server = srv
        resolve()
      })
    })
  }

  /**
   * Stop the server and close all connections.
   */
  async stop(): Promise<void> {
    for (const socket of this.clients) {
      socket.destroy()
    }
    this.clients.clear()

    return new Promise<void>((resolve, reject) => {
      if (!this.server) {
        resolve()
        return
      }
      this.server.close((err) => {
        this.server = null
        if (err) {
          reject(err)
        } else {
          resolve()
        }
      })
    })
  }

  /**
   * Broadcast an event to all connected clients.
   */
  broadcast(event: IpcEvent): void {
    const wireEvent: WireEvent = { event }
    const encoded = encodeMessage(wireEvent)

    for (const socket of this.clients) {
      if (!socket.destroyed) {
        socket.write(encoded)
      }
    }
  }

  private handleConnection(socket: node_net.Socket): void {
    this.clients.add(socket)

    const decoder = new FrameDecoder((msg) => {
      void this.handleMessage(socket, msg)
    })

    socket.on('data', (chunk: Buffer) => {
      decoder.feed(chunk)
    })

    socket.on('close', () => {
      this.clients.delete(socket)
    })

    socket.on('error', () => {
      this.clients.delete(socket)
    })
  }

  private async handleMessage(socket: node_net.Socket, msg: unknown): Promise<void> {
    // Type-guard for wire request
    if (
      typeof msg === 'object' &&
      msg !== null &&
      'id' in msg &&
      'request' in msg &&
      typeof (msg as WireRequest).id === 'string'
    ) {
      const wire = msg as WireRequest
      let response: IpcResponse

      if (this.requestHandler) {
        try {
          response = await this.requestHandler(wire.request)
        } catch (err) {
          response = {
            ok: false,
            error: err instanceof Error ? err.message : String(err),
            code: 'HANDLER_ERROR',
          }
        }
      } else {
        response = { ok: false, error: 'No handler registered', code: 'NO_HANDLER' }
      }

      const wireResponse: WireResponse = { id: wire.id, response }
      if (!socket.destroyed) {
        socket.write(encodeMessage(wireResponse))
      }
    }
  }
}
