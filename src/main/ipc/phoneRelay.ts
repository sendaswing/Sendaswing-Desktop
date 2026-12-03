/**
 * Send from phone, any network: the default for the Home QR code.
 *
 * The phone uploads to the Sendaswing relay (a Cloudflare Worker + R2 bucket,
 * code in relay/worker.js). Clicking "Generate QR code" opens a session there;
 * its link is the QR code. While the code is open this PC checks every 3 s for
 * finished videos (one cheap R2 read per check), downloads each one into the
 * phone inbox, deletes it from the relay, and hands it to the renderer for
 * Quick Import (IPC lives in phoneUpload.ts).
 *
 * The code closes itself after OPEN_WINDOW_MS with nothing arriving (any
 * activity restarts the clock), so idle PCs never poll. Closing deletes the
 * session on the relay.
 *
 * Limits live in the Worker: 400 MB per code, 40 videos per code, codes last
 * 2 h at most, 5 GB waiting in total, and R2 deletes anything older than a day.
 *
 * Needs MAIN_VITE_RELAY_TOKEN in .env (same value as the Worker's APP_TOKEN
 * secret). Without it the phone card says phone upload isn't set up.
 */
import { app, net } from 'electron'
import { createWriteStream, existsSync, renameSync, unlinkSync, writeFileSync } from 'fs'
import { join } from 'path'
import { hostname } from 'os'
import { Readable } from 'stream'
import { pipeline } from 'stream/promises'
import log from 'electron-log/main'

const DEFAULT_RELAY_URL = 'https://sendaswing-relay.brendan-e43.workers.dev'
const POLL_MS = 3000
/** A code stays open this long after it's made or after the last video activity. */
const OPEN_WINDOW_MS = 15 * 60 * 1000

export interface RelaySession {
  id: string; url: string; expiresAt: number; closesAt: number
  /** The golfer picked when this code was made: every video sent to it goes into their folder (null = Guest). */
  player: string | null
}
export interface RelayUsage { objects: number; bytes: number; limitBytes: number }

type Notify = (channel: string, payload: unknown) => void

let session: RelaySession | null = null
let timer: NodeJS.Timeout | null = null
let polling = false
let downloading = 0
let notify: Notify = () => {}
let inboxDir: () => string = () => app.getPath('temp')
/** Keys being downloaded or already handed over, so a slow poll never grabs a file twice. */
const handled = new Set<string>()
const failures = new Map<string, number>()

function env(name: string): string {
  // import.meta.env also holds booleans (DEV, PROD), so read it as unknown
  const v = (import.meta.env as unknown as Record<string, unknown>)[name]
  return ((typeof v === 'string' && v) || process.env[name] || '').trim()
}

function relayUrl(): string {
  return (env('MAIN_VITE_RELAY_URL') || DEFAULT_RELAY_URL).replace(/\/+$/, '')
}

function token(): string {
  return env('MAIN_VITE_RELAY_TOKEN')
}

export function relayConfigured(): boolean {
  return token().length > 0
}

export function initRelay(opts: { notify: Notify; inboxDir: () => string }): void {
  notify = opts.notify
  inboxDir = opts.inboxDir
}

async function api(method: string, path: string, body?: unknown): Promise<any> {
  const res = await net.fetch(relayUrl() + path, {
    method,
    headers: {
      authorization: `Bearer ${token()}`,
      ...(body !== undefined ? { 'content-type': 'application/json' } : {})
    },
    body: body !== undefined ? JSON.stringify(body) : undefined
  })
  const text = await res.text()
  let data: any = {}
  try { data = JSON.parse(text) } catch { /* not JSON */ }
  if (!res.ok || data.ok === false) {
    if (res.status === 401) throw new Error('The relay rejected this PC’s token (check MAIN_VITE_RELAY_TOKEN in .env).')
    throw new Error(data.error || `Relay error ${res.status}`)
  }
  return data
}

function deleteSession(s: RelaySession | null): void {
  if (!s) return
  api('DELETE', `/api/session/${s.id}`).catch((err) => log.warn('[relay] could not delete old session', err))
}

/** The open code, if any (lets the Home card pick up where it was after switching tabs). */
export function currentRelay(): RelaySession | null {
  return session
}

/** Something happened (a video started or finished): keep the code open longer. */
function bump(): void {
  if (!session) return
  session.closesAt = Math.min(session.expiresAt, Date.now() + OPEN_WINDOW_MS)
}

/**
 * Open a code and start checking it. Reuses the open one unless fresh (old link stops working).
 * `player` is only used for a new code: an open code keeps the golfer it was made for.
 */
export async function startRelay(fresh = false, player: string | null = null): Promise<RelaySession> {
  if (!relayConfigured()) throw new Error('No relay token on this PC (MAIN_VITE_RELAY_TOKEN in .env).')
  if (fresh || !session || Date.now() > session.closesAt - 60_000) {
    const old = session
    const data = await api('POST', '/api/session', { pcName: hostname() })
    session = { id: data.id, url: data.url, expiresAt: data.expiresAt, closesAt: Math.min(data.expiresAt, Date.now() + OPEN_WINDOW_MS), player }
    handled.clear()
    failures.clear()
    deleteSession(old)
    log.info('[relay] code opened', session.id, 'for', player ?? 'Guest')
  }
  if (!timer) timer = setInterval(() => { void poll() }, POLL_MS)
  void poll()
  return session
}

/** Close the code: stop checking and delete it from the relay. */
export function stopRelay(): void {
  if (timer) clearInterval(timer)
  timer = null
  const had = session !== null
  deleteSession(session)
  session = null
  if (had) notify('phone:closed', {})
}

export async function relayUsage(): Promise<RelayUsage> {
  const data = await api('GET', '/api/usage')
  return { objects: data.objects, bytes: data.bytes, limitBytes: data.limitBytes }
}

async function poll(): Promise<void> {
  if (polling || !session) return
  polling = true
  const s = session
  try {
    const data = await api('GET', `/api/session/${s.id}/files`)
    const files = (data.files ?? []) as Array<{ key: string; name: string; size: number }>
    // A phone opened the link or started a video: keep the code open while it works.
    if (typeof data.activeAt === 'number' && data.activeAt > 0 && session === s) {
      s.closesAt = Math.max(s.closesAt, Math.min(s.expiresAt, data.activeAt + OPEN_WINDOW_MS))
    }
    if (files.length === 0 && downloading === 0 && (data.gone || Date.now() > s.closesAt)) {
      if (session === s) {
        log.info('[relay] code closed (quiet for a while)', s.id)
        stopRelay()
      }
      return
    }
    for (const f of files) {
      if (session !== s) break // a new code was made mid-poll
      if (handled.has(f.key)) continue
      handled.add(f.key)
      bump()
      downloading++
      try {
        await download(f, s.player)
        failures.delete(f.key)
      } catch (err) {
        const n = (failures.get(f.key) ?? 0) + 1
        failures.set(f.key, n)
        log.error('[relay] download failed', f.name, `attempt ${n}`, err)
        if (n < 3) handled.delete(f.key) // try again next poll
        else notify('phone:activity', { name: f.name, state: 'failed' })
      } finally {
        downloading--
        bump()
      }
    }
  } catch (err) {
    log.warn('[relay] poll failed', err)
  } finally {
    polling = false
  }
}

async function download(f: { key: string; name: string; size: number }, player: string | null): Promise<void> {
  const name = f.name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 120) || 'phone-video.mp4'
  const final = join(inboxDir(), `${Date.now()}-${name}`)
  const part = `${final}.part`
  notify('phone:activity', { name, state: 'receiving', pct: 0 })

  const res = await net.fetch(`${relayUrl()}/api/file?key=${encodeURIComponent(f.key)}`, {
    headers: { authorization: `Bearer ${token()}` }
  })
  if (!res.ok || !res.body) throw new Error(`Relay download error ${res.status}`)

  let received = 0
  let lastSent = 0
  const source = Readable.fromWeb(res.body as any)
  source.on('data', (chunk: Buffer) => {
    received += chunk.length
    const now = Date.now()
    if (f.size > 0 && now - lastSent > 200) {
      lastSent = now
      notify('phone:activity', { name, state: 'receiving', pct: received / f.size })
    }
  })
  try {
    await pipeline(source, createWriteStream(part))
    if (received !== f.size) throw new Error(`Incomplete download (${received} of ${f.size} bytes)`)
    // Note beside the video saying whose it is, written BEFORE the video gets its final
    // name, so a video in the inbox always knows its golfer (restart recovery, D23)
    writeFileSync(`${final}.json`, JSON.stringify({ name, player, receivedAt: Date.now(), tries: 0 }))
    renameSync(part, final)
  } catch (err) {
    try { if (existsSync(part)) unlinkSync(part) } catch { /* ignore */ }
    try { if (existsSync(`${final}.json`) && !existsSync(final)) unlinkSync(`${final}.json`) } catch { /* ignore */ }
    throw err
  }

  // Safe on this PC now (the inbox copy is only removed after a successful import,
  // and unfinished ones are picked up again at the next launch); free the relay space.
  // Keeping it on the relay wouldn't help: closing the app deletes the whole session there.
  await api('DELETE', `/api/file?key=${encodeURIComponent(f.key)}`).catch((err) => log.warn('[relay] delete failed', err))
  log.info('[relay] received', name, received, 'bytes')
  notify('phone:activity', { name, state: 'received' })
  notify('phone:received', { path: final, name, player })
}

app.on('before-quit', () => {
  if (timer) clearInterval(timer)
  timer = null
  deleteSession(session)
})
