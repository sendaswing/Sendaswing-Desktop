/**
 * Local web inbox: POST a shot as JSON to http://127.0.0.1:2485/shot (or
 * from another device when "allow other devices" is on). For DIY monitors,
 * scripts and other apps. Body: Sendaswing's own keys
 *   { "club": "7i", "ballSpeed": 121.9, "launchAngle": 17.8, "carry": 165 }
 * or { "club": "...", "metrics": { … } }, common export names
 * ("Ball Speed", "Carry (m)"), or a GSPro OpenConnect message.
 * An array posts several shots. Content-Type must be application/json.
 * GET / shows a short help page.
 */
import http from 'http'
import { readAnyJson, type LaunchMonitorConfig } from '../../../shared/launchMonitor'
import { lanAddresses, socketError, type ConnectorHost } from './host'

type Cfg = LaunchMonitorConfig['http']

const MAX_BODY = 256 * 1024

export class HttpInbox {
  private server: http.Server | null = null
  private shots = 0

  constructor(private host: ConnectorHost) {}

  start(cfg: Cfg): void {
    this.stop()
    const server = http.createServer((req, res) => this.handle(req, res))
    this.server = server
    server.on('error', (err) => {
      this.host.log('[lm] web inbox error', err)
      this.host.status('http', { state: 'error', detail: socketError(err, cfg.port) })
    })
    server.listen(cfg.port, cfg.allowLan ? '0.0.0.0' : '127.0.0.1', () => {
      const addresses = cfg.allowLan ? lanAddresses() : []
      this.host.status('http', {
        state: 'listening',
        detail: `POST shots to http://${cfg.allowLan && addresses[0] ? addresses[0] : '127.0.0.1'}:${cfg.port}/shot`,
        shots: this.shots,
        addresses
      })
    })
  }

  stop(): void {
    this.server?.close()
    this.server = null
    this.host.status('http', { state: 'off', detail: 'Off' })
  }

  private reply(res: http.ServerResponse, code: number, body: unknown): void {
    const text = typeof body === 'string' ? body : JSON.stringify(body)
    // No CORS headers on purpose: web pages open in a browser can't post shots here
    res.writeHead(code, { 'Content-Type': typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json' })
    res.end(text)
  }

  private handle(req: http.IncomingMessage, res: http.ServerResponse): void {
    if (req.method === 'GET') {
      return this.reply(res, 200, [
        'Sendaswing shot inbox',
        '',
        'POST JSON (Content-Type: application/json) to /shot, for example:',
        '  {"club":"7i","ballSpeed":121.9,"launchAngle":17.8,"spinRate":6630,"spinAxis":-2.3,"carry":165.2,"offline":-3.1}',
        '',
        'Units: mph, yards, feet, rpm, degrees. Directions: + = right of target.',
        'Also accepted: a GSPro OpenConnect message, export column names ("Ball Speed", "Carry (m)"), or an array of shots.'
      ].join('\n'))
    }
    if (req.method !== 'POST') return this.reply(res, 405, { ok: false, error: 'POST a shot to /shot' })
    // application/json only: a browser can't send that cross-site without permission we never give
    if (!/application\/json/i.test(req.headers['content-type'] ?? '')) {
      return this.reply(res, 415, { ok: false, error: 'Send Content-Type: application/json' })
    }
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > MAX_BODY) { req.destroy(); return }
      chunks.push(c)
    })
    req.on('end', () => {
      let body: unknown
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch {
        return this.reply(res, 400, { ok: false, error: 'Body is not JSON' })
      }
      const list = Array.isArray(body) ? body : [body]
      let accepted = 0
      for (const item of list.slice(0, 500)) {
        const r = readAnyJson(item)
        if (!r) continue
        accepted++
        this.shots++
        const at = new Date().toISOString()
        this.host.shot({
          connector: 'http',
          device: r.device ? `Web inbox: ${r.device}` : 'Web inbox',
          club: r.club,
          clubRaw: r.clubRaw,
          metrics: r.metrics,
          extra: r.extra,
          at
        })
        this.host.status('http', { shots: this.shots, lastShotAt: at })
      }
      if (!accepted) return this.reply(res, 422, { ok: false, error: 'No shot found (needs at least ballSpeed or carry)' })
      this.reply(res, 200, { ok: true, accepted })
    })
  }
}
