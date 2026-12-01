/**
 * A connection TO GSPro (its OpenConnect window listens on 127.0.0.1:921).
 * Used by the Garmin R10 link's "also send to GSPro" option. Reconnects every
 * 5 s while GSPro is closed; shots sent while it's down are dropped (GSPro
 * can't take a shot it isn't open for).
 */
import net from 'net'
import { JsonStream, readGsproReply } from '../../../shared/launchMonitor'

export class GsproClient {
  private sock: net.Socket | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private stopped = true
  private stream = new JsonStream()
  connected = false

  constructor(
    private host: string,
    private port: number,
    private onState: (connected: boolean) => void,
    private onPlayer?: (p: { club?: string; handed?: string }) => void
  ) {}

  start(): void {
    this.stopped = false
    this.connect()
  }

  stop(): void {
    this.stopped = true
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.sock?.destroy()
    this.sock = null
    this.setConnected(false)
  }

  /** Send one message; false if GSPro isn't connected. */
  send(json: string): boolean {
    if (!this.sock || !this.connected) return false
    this.sock.write(json)
    return true
  }

  private setConnected(v: boolean): void {
    if (this.connected === v) return
    this.connected = v
    this.onState(v)
  }

  private connect(): void {
    if (this.stopped) return
    this.stream = new JsonStream()
    const s = net.createConnection({ host: this.host, port: this.port })
    this.sock = s
    s.setEncoding('utf8')
    s.on('connect', () => this.setConnected(true))
    s.on('data', (d: string) => {
      for (const m of this.stream.feed(d)) {
        const r = readGsproReply(m)
        if (r.code === 201 && this.onPlayer) this.onPlayer({ club: r.club, handed: r.handed })
      }
    })
    s.on('error', () => { /* 'close' follows */ })
    s.on('close', () => {
      if (this.sock === s) this.sock = null
      this.setConnected(false)
      if (!this.stopped) this.timer = setTimeout(() => this.connect(), 5000)
    })
  }
}
