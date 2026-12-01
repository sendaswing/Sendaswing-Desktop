/**
 * Garmin R10 through the Garmin Golf app's "E6 Connect" option. The phone
 * app connects to this PC over TCP (default port 2483, same Wi-Fi) and talks
 * the E6 protocol — the same one the open-source R10 connectors
 * (gspro-garmin-connect, gsp-r10-adapter) answer:
 *
 *   app → Handshake        we → Handshake (challenge)
 *   app → Challenge        we → Authentication { Success: "true" }
 *   app → SetClubType      we → ACK
 *   app → SetBallData      we → ACK      (ball numbers)
 *   app → SetClubData      we → ACK      (club numbers)
 *   app → SendShot         we → ACK, ShotComplete, Disarm, Arm
 *   we  → SimCommand Ping every 10 s; app → Pong (no Pong in 3 s = gone)
 *
 * Optionally each shot is also passed on to GSPro as an OpenConnect shot,
 * so the R10 can drive GSPro without its separate connector program.
 */
import net from 'net'
import {
  JsonStream, clubFromGarmin, finishMetrics, garminMsg, readGarminBall, readGarminClub, toOpenConnect,
  type LaunchMonitorConfig, type LmMetrics
} from '../../../shared/launchMonitor'
import { lanAddresses, socketError, type ConnectorHost } from './host'
import { GsproClient } from './gsproClient'

type Cfg = LaunchMonitorConfig['garmin']

const PING_MS = 10000
const PONG_WAIT_MS = 3000

export class GarminE6Server {
  private server: net.Server | null = null
  private sock: net.Socket | null = null
  private cfg: Cfg | null = null
  private ping: ReturnType<typeof setInterval> | null = null
  private pongTimer: ReturnType<typeof setTimeout> | null = null
  private retry: ReturnType<typeof setTimeout> | null = null
  private gspro: GsproClient | null = null
  private shots = 0
  private gsproShotNumber = 1
  // The shot being put together (SetBallData + SetClubData, then SendShot)
  private clubRaw = ''
  private ball: { metrics: LmMetrics; extra: Record<string, number> } | null = null
  private club: LmMetrics = {}

  constructor(private host: ConnectorHost) {}

  start(cfg: Cfg): void {
    this.stop()
    this.cfg = { ...cfg }
    if (cfg.forwardToGspro) {
      this.gspro = new GsproClient(cfg.gsproHost, cfg.gsproPort, () => this.report())
      this.gspro.start()
    }
    const server = net.createServer((sock) => this.accept(sock))
    this.server = server
    server.on('error', (err) => {
      this.host.log('[lm] Garmin E6 server error', err)
      const inUse = (err as { code?: string }).code === 'EADDRINUSE'
      this.host.status('garmin', {
        state: 'error',
        detail: inUse ? `Port ${cfg.port} is in use — is the R10 connector program open? Close it (Sendaswing replaces it).` : socketError(err, cfg.port)
      })
      this.retry = setTimeout(() => { if (this.cfg) this.start(this.cfg) }, 10000)
    })
    // All network cards: the phone connects over Wi-Fi
    server.listen(cfg.port, '0.0.0.0', () => this.report())
  }

  stop(): void {
    if (this.retry) clearTimeout(this.retry)
    this.retry = null
    this.dropClient()
    this.server?.close()
    this.server = null
    this.gspro?.stop()
    this.gspro = null
    this.cfg = null
    this.host.status('garmin', { state: 'off', detail: 'Off', gspro: 'off' })
  }

  private report(): void {
    if (!this.cfg) return
    const addresses = lanAddresses()
    this.host.status('garmin', {
      state: this.sock ? 'connected' : 'listening',
      detail: this.sock
        ? `R10 connected${this.clubRaw ? ` · ${this.clubRaw}` : ''}`
        : `Waiting for the Garmin Golf app (E6 Connect) on ${addresses[0] ?? 'this PC'} : ${this.cfg.port}`,
      shots: this.shots,
      gspro: this.cfg.forwardToGspro ? (this.gspro?.connected ? 'connected' : 'down') : 'off',
      addresses
    })
  }

  private dropClient(): void {
    if (this.ping) clearInterval(this.ping)
    if (this.pongTimer) clearTimeout(this.pongTimer)
    this.ping = null
    this.pongTimer = null
    this.sock?.destroy()
    this.sock = null
  }

  private write(text: string): void {
    if (this.sock && !this.sock.destroyed) this.sock.write(text)
  }

  private accept(sock: net.Socket): void {
    // One phone at a time: a new connection replaces the old one (the app reconnects after sleep)
    this.dropClient()
    this.sock = sock
    this.ball = null
    this.club = {}
    sock.setEncoding('utf8')
    sock.setNoDelay(true)
    const stream = new JsonStream()
    this.host.log(`[lm] Garmin app connected from ${sock.remoteAddress}`)
    sock.on('data', (text: string) => {
      for (const m of stream.feed(text)) this.onMessage(m as Record<string, any>)
    })
    sock.on('error', () => { /* close follows */ })
    sock.on('close', () => {
      if (this.sock === sock) {
        this.dropClient()
        this.report()
      }
    })
    this.ping = setInterval(() => {
      this.write(garminMsg.simCommand('Ping'))
      if (this.pongTimer) clearTimeout(this.pongTimer)
      this.pongTimer = setTimeout(() => {
        this.host.log('[lm] Garmin app stopped answering')
        if (this.sock === sock) { this.dropClient(); this.report() }
      }, PONG_WAIT_MS)
    }, PING_MS)
    this.report()
  }

  private onMessage(m: Record<string, any>): void {
    switch (m?.Type) {
      case 'Handshake':
        this.write(garminMsg.handshake())
        break
      case 'Challenge':
        this.write(garminMsg.authenticated())
        break
      case 'Pong':
        if (this.pongTimer) clearTimeout(this.pongTimer)
        this.pongTimer = null
        break
      case 'Disconnect':
        this.dropClient()
        this.report()
        break
      case 'SetClubType':
        this.clubRaw = typeof m.ClubType === 'string' ? m.ClubType : ''
        this.write(garminMsg.ack('SetClubType'))
        this.report()
        break
      case 'SetBallData':
        this.ball = readGarminBall(m.BallData)
        this.write(garminMsg.ack('SetBallData'))
        break
      case 'SetClubData':
        this.club = readGarminClub(m.ClubData)
        this.write(garminMsg.ack('SetClubData'))
        break
      case 'SendShot':
        this.sendShot()
        break
      default:
        // Anything new from Garmin: acknowledge so the app keeps going
        if (typeof m?.Type === 'string') this.write(garminMsg.ack(m.Type))
    }
  }

  private sendShot(): void {
    this.write(garminMsg.ack('SendShot'))
    const ball = this.ball
    const metrics = finishMetrics({ ...(ball?.metrics ?? {}), ...this.club })
    const extra = { ...(ball?.extra ?? {}) }
    const clubRaw = this.clubRaw
    // The app expects these after a shot (it re-arms the R10 on "Arm")
    setTimeout(() => this.write(garminMsg.shotComplete(metrics, clubRaw, extra)), 300)
    setTimeout(() => this.write(garminMsg.simCommand('Disarm')), 700)
    setTimeout(() => this.write(garminMsg.simCommand('Arm')), 1000)
    this.ball = null
    this.club = {}
    if (metrics.ballSpeed === undefined) return

    if (this.gspro) this.gspro.send(toOpenConnect(metrics, this.gsproShotNumber++, 'Sendaswing (Garmin R10)', extra))
    this.shots++
    const at = new Date().toISOString()
    this.host.shot({ connector: 'garmin', device: 'Garmin R10', club: clubFromGarmin(clubRaw), clubRaw: clubRaw || undefined, metrics, extra, at })
    this.host.status('garmin', { shots: this.shots, lastShotAt: at })
  }
}
