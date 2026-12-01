/**
 * GSPro OpenConnect v1 (gsprogolf.com/GSProConnectV1.html), from GSPro's side:
 * launch monitor connectors connect to us over TCP and send JSON shots.
 *
 *  - receive: Sendaswing stands in for GSPro on port 921 (GSPro closed). We
 *    answer each message with {"Code":200} like GSPro does, and send the club
 *    picked in Sendaswing as a 201 "player" message so connectors that read it
 *    (MLM2PRO-GSPro-Connector, …) set the monitor's club.
 *  - relay: Sendaswing listens on another port (9921) in FRONT of GSPro. Every
 *    byte goes on to GSPro and every reply comes back, untouched; we just read
 *    the shots on the way past, and the club GSPro reports (201).
 *    If GSPro isn't open, we answer for it so the connector doesn't stall.
 *
 * Connectors write JSON objects back to back; JsonStream splits them.
 */
import net from 'net'
import {
  JsonStream, clubFromGsproCode, clubToGsproCode, openConnectReply, readGsproReply, readOpenConnect,
  type LaunchMonitorConfig
} from '../../../shared/launchMonitor'
import { socketError, type ConnectorHost } from './host'

type Cfg = LaunchMonitorConfig['openConnect']

interface Client {
  sock: net.Socket
  stream: JsonStream
  upstream: net.Socket | null
  upstreamUp: boolean
  /** GSPro's club for this connection (relay) */
  gsproClub?: string
  device: string
  lastShotNumber?: number
}

export class OpenConnectServer {
  private server: net.Server | null = null
  private clients = new Set<Client>()
  private cfg: Cfg | null = null
  private shots = 0
  private lastPlayerSent = ''
  private retry: ReturnType<typeof setTimeout> | null = null

  constructor(private host: ConnectorHost) {}

  start(cfg: Cfg): void {
    this.stop()
    this.cfg = { ...cfg }
    // Same port as GSPro on the same PC can't both work
    if (cfg.mode === 'relay' && cfg.port === cfg.gsproPort && /^(127\.0\.0\.1|localhost)$/i.test(cfg.gsproHost)) {
      this.host.status('openConnect', { state: 'error', detail: `Pass-through needs its own port (GSPro already uses ${cfg.gsproPort}). Try 9921.` })
      return
    }
    const server = net.createServer((sock) => this.accept(sock))
    this.server = server
    server.on('error', (err) => {
      this.host.log('[lm] OpenConnect server error', err)
      const inUse = (err as { code?: string }).code === 'EADDRINUSE'
      this.host.status('openConnect', {
        state: 'error',
        detail: inUse && cfg.mode === 'receive' && cfg.port === 921
          ? 'Port 921 is in use — GSPro is probably open. Close it, or use "In front of GSPro".'
          : socketError(err, cfg.port)
      })
      // Try again in a while (GSPro may get closed)
      this.retry = setTimeout(() => { if (this.cfg) this.start(this.cfg) }, 10000)
    })
    server.listen(cfg.port, '0.0.0.0', () => this.report())
  }

  stop(): void {
    if (this.retry) clearTimeout(this.retry)
    this.retry = null
    for (const c of this.clients) {
      c.upstream?.destroy()
      c.sock.destroy()
    }
    this.clients.clear()
    this.server?.close()
    this.server = null
    this.cfg = null
    this.host.status('openConnect', { state: 'off', detail: 'Off', gspro: 'off' })
  }

  /** The club picked in Sendaswing changed: tell connected monitors (receive mode only — in relay mode GSPro does). */
  sendPlayer(): void {
    if (!this.cfg || this.cfg.mode !== 'receive') return
    const msg = this.playerMessage()
    if (!msg || msg === this.lastPlayerSent) return
    this.lastPlayerSent = msg
    for (const c of this.clients) c.sock.write(msg)
  }

  private playerMessage(): string {
    const p = this.host.player()
    const code = clubToGsproCode(p.club)
    if (!code) return ''
    return openConnectReply(201, 'GSPro Player Information', { handed: p.handed, club: code })
  }

  private report(): void {
    if (!this.cfg) return
    const n = this.clients.size
    const relay = this.cfg.mode === 'relay'
    const up = [...this.clients].some((c) => c.upstreamUp)
    const devices = [...new Set([...this.clients].map((c) => c.device).filter(Boolean))]
    this.host.status('openConnect', {
      state: n ? 'connected' : 'listening',
      detail: n
        ? `${devices.length ? devices.join(', ') : 'A launch monitor'} connected`
        : `Waiting for a launch monitor on port ${this.cfg.port}`,
      shots: this.shots,
      gspro: relay ? (n ? (up ? 'connected' : 'down') : 'off') : 'off'
    })
  }

  private accept(sock: net.Socket): void {
    const cfg = this.cfg
    if (!cfg) { sock.destroy(); return }
    sock.setEncoding('utf8')
    sock.setNoDelay(true)
    const c: Client = { sock, stream: new JsonStream(), upstream: null, upstreamUp: false, device: '' }
    this.clients.add(c)
    this.host.log(`[lm] OpenConnect client from ${sock.remoteAddress}`)

    if (cfg.mode === 'relay') this.openUpstream(c, cfg)
    else {
      // Like GSPro: tell the connector which club is up, shortly after it connects
      setTimeout(() => {
        const msg = this.playerMessage()
        if (msg && this.clients.has(c)) sock.write(msg)
      }, 500)
    }

    sock.on('data', (text: string) => {
      if (c.upstream && c.upstreamUp) c.upstream.write(text)
      for (const m of c.stream.feed(text)) this.onMessage(c, m)
    })
    sock.on('error', () => { /* close follows */ })
    sock.on('close', () => {
      c.upstream?.destroy()
      this.clients.delete(c)
      this.report()
    })
    this.report()
  }

  private openUpstream(c: Client, cfg: Cfg): void {
    const up = net.createConnection({ host: cfg.gsproHost, port: cfg.gsproPort })
    c.upstream = up
    const replies = new JsonStream()
    up.setEncoding('utf8')
    up.setNoDelay(true)
    up.on('connect', () => { c.upstreamUp = true; this.report() })
    up.on('data', (text: string) => {
      // Everything GSPro says goes straight back to the connector
      if (!c.sock.destroyed) c.sock.write(text)
      for (const m of replies.feed(text)) {
        const r = readGsproReply(m)
        if (r.code === 201 && r.club) c.gsproClub = r.club
      }
    })
    up.on('error', () => { /* close follows */ })
    up.on('close', () => {
      c.upstreamUp = false
      if (c.upstream === up) c.upstream = null
      this.report()
      // Keep trying while the connector is still connected (GSPro opened later)
      if (this.clients.has(c) && this.cfg?.mode === 'relay') {
        setTimeout(() => { if (this.clients.has(c) && !c.upstream) this.openUpstream(c, this.cfg!) }, 5000)
      }
    })
  }

  private onMessage(c: Client, m: unknown): void {
    const r = readOpenConnect(m)
    if (r.device) c.device = r.device
    // Answer for GSPro when we are GSPro, or GSPro isn't there to answer
    const answer = !c.upstreamUp
    if (r.heartbeat || !r.shot) {
      if (answer) c.sock.write(openConnectReply(200, r.heartbeat ? 'Heartbeat received' : 'Message received'))
      return
    }
    if (answer) c.sock.write(openConnectReply(200, 'Shot received successfully'))
    // Some connectors resend a shot after a timeout: same number from the same device = same shot
    if (r.shotNumber !== undefined && r.shotNumber === c.lastShotNumber) return
    c.lastShotNumber = r.shotNumber
    this.shots++
    const at = new Date().toISOString()
    this.host.shot({
      connector: 'openConnect',
      device: r.device ? `GSPro OpenConnect: ${r.device}` : 'GSPro OpenConnect',
      club: c.gsproClub ? clubFromGsproCode(c.gsproClub) : '',
      clubRaw: c.gsproClub,
      metrics: r.metrics,
      extra: r.extra,
      at
    })
    this.host.status('openConnect', { shots: this.shots, lastShotAt: at })
  }
}
