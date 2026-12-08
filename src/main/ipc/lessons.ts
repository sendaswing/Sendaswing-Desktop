import { ipcMain, app, BrowserWindow, dialog, shell, net } from 'electron'
import { createWriteStream, existsSync, mkdirSync } from 'fs'
import { open, readFile, writeFile, copyFile, stat, rename, unlink } from 'fs/promises'
import { Readable } from 'stream'
import { pipeline } from 'stream/promises'
import { basename, extname, join } from 'path'
import { hostname } from 'os'
import log from 'electron-log/main'
import { accountToken, sasApi, siteUrl } from './online'
import { LESSONS_FOLDER, safeName, swingRoot } from './swingStore'

/**
 * Send a Swing lessons from the SaS tab (Dec 4 2026, Brendan). Plugin side: wordpress/sas-connect/
 * lessons.php (orders, Stripe Checkout, relay tickets, coach inbox). Relay side: relay/worker.js /l/.
 *
 * Golfer:  lessons:create → lessons:pay (Stripe in a small window) → lessons:send (swings to the relay,
 *          50 MB parts, progress on 'lessons:progress') → My lessons → lessons:get-result (analysis video
 *          into <Swing Database>/Lessons/<golfer>/<date> #<id> <Tier>/).
 * Coach:   lessons:coach-list → lessons:coach-fetch (swings + lesson.txt into the same Lessons folder AND,
 *          when set, the golfer's Google Drive private folder: <Drive folder>/<golfer's folder>/<date> -
 *          <Tier> #<id>/, which Google Drive for desktop syncs to the member page) → analyse in V1 /
 *          Sendaswing → lessons:coach-return (analysis video up, status Ready, the site emails the golfer).
 *
 * Videos never go through sendaswing.com, only through the relay (R2), with tickets the site signs.
 * Files waiting to be sent are remembered in <userData>/lessons-local.json, so a lesson that was paid
 * but not sent (app closed, no internet) can be sent later from My lessons.
 */

type Notify = (channel: string, payload: unknown) => void

const PART = 50 * 1024 * 1024
const LOCAL_FILE = (): string => join(app.getPath('userData'), 'lessons-local.json')
const VIDEO_EXT = /\.(mp4|mov|m4v|3gp|webm|mkv|avi)$/i

export interface LessonFileRef { key: string; name: string; size: number; angle: string; club: string; swing: number }

/** What the renderer gets back for a lesson (the plugin's sas_lesson_out). */
export interface Lesson {
  id: string
  tier: string
  tierName: string
  price: number
  maxSwings: number
  status: 'checkout' | 'paid' | 'sent' | 'in_review' | 'ready' | 'cancelled'
  created: string | null
  paidAt: string | null
  sentAt: string | null
  readyAt: string | null
  handicap: string
  goals: string
  notes: string
  public: boolean
  swingCount: number
  swings: LessonFileRef[]
  coachNote: string
  result: LessonFileRef[]
  // coach only
  username?: string
  email?: string
  driveFolder?: string
  scorecard?: unknown
  deviceName?: string
}

/** A swing file the golfer picked to send. */
export interface PickedFile { path: string; angle: string; club: string; swing: number }

interface LocalState {
  /** lessonId → files picked but not sent yet */
  pending: Record<string, { accountId: string; files: PickedFile[] }>
  /** lessonId → where the analysis video was saved on this PC (golfer) */
  results: Record<string, string[]>
  /** lessonId → where the swings were saved on this PC (coach) */
  fetched: Record<string, { dir: string; files: string[]; driveDir?: string }>
  /** Coach: the Google Drive "Swing Submissions" folder (Drive for desktop), '' = don't copy to Drive */
  driveDir: string
}

async function readLocal(): Promise<LocalState> {
  try {
    const s = JSON.parse(await readFile(LOCAL_FILE(), 'utf-8'))
    return { pending: s.pending ?? {}, results: s.results ?? {}, fetched: s.fetched ?? {}, driveDir: typeof s.driveDir === 'string' ? s.driveDir : '' }
  } catch {
    return { pending: {}, results: {}, fetched: {}, driveDir: '' }
  }
}
let writing: Promise<void> = Promise.resolve()
function changeLocal(fn: (s: LocalState) => void): Promise<void> {
  writing = writing.then(async () => {
    const s = await readLocal()
    fn(s)
    await writeFile(LOCAL_FILE(), JSON.stringify(s, null, 2), 'utf-8')
  }).catch((err) => log.warn('[lessons] could not save lessons-local.json', err))
  return writing
}

type Result<T> = ({ ok: true } & T) | { ok: false; error: string; offline?: boolean; unlinked?: boolean }

/** Call the plugin as this account; maps the usual failures to plain words. */
async function call<T>(accountId: string, path: string, init: { method?: string; body?: unknown } = {}): Promise<Result<{ data: T }>> {
  const token = await accountToken(accountId)
  if (!token) return { ok: false, unlinked: true, error: 'This golfer isn’t logged in to sendaswing.com on this PC.' }
  try {
    const r = await sasApi<T & { message?: string; code?: string }>(path, { ...init, token })
    if (r.status === 401) return { ok: false, unlinked: true, error: 'This PC was unlinked on sendaswing.com. Log in again on the Profile tab.' }
    if (r.status === 404 && r.json?.code === 'rest_no_route') return { ok: false, error: 'sendaswing.com needs the Sendaswing Connect 0.4.0 update for lessons.' }
    if (r.status < 200 || r.status >= 300 || !r.json) return { ok: false, error: r.json?.message || `sendaswing.com answered ${r.status}` }
    return { ok: true, data: r.json as T }
  } catch {
    return { ok: false, offline: true, error: 'Can’t reach sendaswing.com. Check the internet connection.' }
  }
}

async function ticket(accountId: string, lessonId: string, box: 'in' | 'out', op: 'put' | 'get' | 'del'): Promise<{ relay: string; ticket: string }> {
  const r = await call<{ relay: string; ticket: string }>(accountId, `/lessons/${lessonId}/ticket`, { method: 'POST', body: { box, op } })
  if (!r.ok) throw new Error(r.error)
  return r.data
}

async function relayJson<T>(t: { relay: string; ticket: string }, method: string, path: string, body?: unknown): Promise<T> {
  const res = await net.fetch(t.relay + path, {
    method,
    headers: { 'X-Lesson-Ticket': t.ticket, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined
  })
  const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string } & T
  if (!res.ok || json.ok === false) throw new Error(json.error || `Relay error ${res.status}`)
  return json
}

/** Upload one file to the relay in 50 MB parts. onBytes gets the bytes sent so far for this file. */
async function uploadFile(t: { relay: string; ticket: string }, path: string, name: string, onBytes: (n: number) => void): Promise<{ key: string; size: number }> {
  const size = (await stat(path)).size
  const start = await relayJson<{ key: string; uploadId: string }>(t, 'POST', `/l/start?name=${encodeURIComponent(name)}&size=${size}`)
  const fh = await open(path, 'r')
  const parts: Array<{ partNumber: number; etag: string }> = []
  let sent = 0
  try {
    const count = Math.max(1, Math.ceil(size / PART))
    for (let n = 1; n <= count; n++) {
      const len = Math.min(PART, size - (n - 1) * PART)
      const buf = Buffer.alloc(len)
      await fh.read(buf, 0, len, (n - 1) * PART)
      // Parts carry raw bytes, so they don't go through relayJson. Up to 3 tries each.
      let tries = 0
      for (;;) {
        try {
          const res = await net.fetch(`${t.relay}/l/part?key=${encodeURIComponent(start.key)}&uploadId=${encodeURIComponent(start.uploadId)}&n=${n}`, {
            method: 'PUT', headers: { 'X-Lesson-Ticket': t.ticket }, body: buf
          })
          const j = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; partNumber?: number; etag?: string }
          if (!res.ok || j.ok === false || !j.etag) throw new Error(j.error || `Relay error ${res.status}`)
          parts.push({ partNumber: j.partNumber ?? n, etag: j.etag })
          break
        } catch (err) {
          if (++tries >= 3) throw err
          await new Promise((r) => setTimeout(r, 1500 * tries))
        }
      }
      sent += len
      onBytes(sent)
    }
    await relayJson(t, 'POST', '/l/complete', { key: start.key, uploadId: start.uploadId, parts })
    return { key: start.key, size }
  } catch (err) {
    await relayJson(t, 'POST', '/l/abort', { key: start.key, uploadId: start.uploadId }).catch(() => null)
    throw err
  } finally {
    await fh.close()
  }
}

async function downloadFile(t: { relay: string; ticket: string }, key: string, dest: string, expected: number, onBytes: (n: number) => void): Promise<void> {
  const res = await net.fetch(`${t.relay}/l/file?key=${encodeURIComponent(key)}`, { headers: { 'X-Lesson-Ticket': t.ticket } })
  if (!res.ok || !res.body) throw new Error(`Relay download error ${res.status}`)
  const part = dest + '.part'
  let got = 0
  const source = Readable.fromWeb(res.body as any)
  source.on('data', (c: Buffer) => { got += c.length; onBytes(got) })
  try {
    await pipeline(source, createWriteStream(part))
    if (expected > 0 && got !== expected) throw new Error(`Incomplete download (${got} of ${expected} bytes)`)
    await rename(part, dest)
  } catch (err) {
    await unlink(part).catch(() => null)
    throw err
  }
}

/** A file name not used yet in dir. */
function freeName(dir: string, name: string): string {
  const ext = extname(name)
  const stem = name.slice(0, name.length - ext.length)
  let n = 1
  let out = name
  while (existsSync(join(dir, out))) out = `${stem} (${++n})${ext}`
  return out
}

function dateOf(iso: string | null): string {
  const d = iso ? new Date(iso) : new Date()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

/** <Swing Database>/Lessons/<golfer>/<YYYY-MM-DD> #<id> <Tier> */
function lessonDir(golfer: string, l: Lesson): string {
  return join(swingRoot(), LESSONS_FOLDER, safeName(golfer) || 'Golfer', `${dateOf(l.created)} #${l.id} ${safeName(l.tierName)}`)
}

/** "Swing 1 - FO - 7i.mp4" for a swing a golfer sent. */
function swingFileName(f: LessonFileRef): string {
  const ext = extname(f.name) || '.mp4'
  return [`Swing ${f.swing}`, f.angle, f.club].filter(Boolean).join(' - ') + ext
}

function lessonText(l: Lesson): string {
  const card = l.scorecard as { rating?: { overall?: number | null }; clubData?: Record<string, Record<string, number>>; shots?: number } | undefined
  const lines = [
    `Send a Swing lesson #${l.id}`,
    `Golfer: ${l.username ?? ''}${l.email ? ` (${l.email})` : ''}`,
    `Lesson: ${l.tierName} ($${Math.round(l.price / 100)})`,
    `Ordered: ${l.created ?? ''}`,
    `Posting: ${l.public ? 'public is OK' : 'PRIVATE'}`,
    `Handicap: ${l.handicap || '—'}`,
    '',
    'Goals:',
    l.goals || '—',
    '',
    'Notes:',
    l.notes || '—',
    ''
  ]
  if (card && typeof card === 'object') {
    lines.push(`Scorecard: all-time rating ${card.rating?.overall ?? '—'} · ${card.shots ?? 0} graded shots`)
    for (const [club, d] of Object.entries(card.clubData ?? {})) {
      const bits = [
        d.grade != null ? `grade ${d.grade}` : '',
        d.carry != null ? `carry ${d.carry}` : '',
        d.ballSpeed != null ? `ball ${d.ballSpeed} mph` : '',
        d.offline != null ? `offline ${d.offline > 0 ? '+' : ''}${d.offline}` : '',
        d.shots != null ? `${d.shots} shots` : ''
      ].filter(Boolean)
      lines.push(`  ${club}: ${bits.join(' · ')}`)
    }
    lines.push('(full numbers in scorecard.json)')
  }
  return lines.join('\r\n')
}

// ── Payment window ───────────────────────────────────────────────────────────

let paying: Promise<void> | null = null

/** Stripe Checkout in a small window. Resolves when it lands back on sendaswing.com, is paid, or is closed. */
function payWindow(parent: BrowserWindow, url: string, isPaid: () => Promise<boolean>): Promise<void> {
  if (paying) return paying
  paying = new Promise<void>((resolve) => {
    const site = new URL(siteUrl()).origin
    const win = new BrowserWindow({
      parent, modal: true, width: 520, height: 860, minimizable: false, maximizable: false,
      title: 'Send a Swing: payment', autoHideMenuBar: true, backgroundColor: '#1C2521', show: false,
      webPreferences: { partition: 'persist:sas-checkout', sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: !app.isPackaged }
    })
    win.removeMenu()
    win.once('ready-to-show', () => win.show())
    // https only. Payment methods that need a pop-up (bank checks, wallets) get one; everything else stays in the window.
    const guard = (e: Electron.Event, u: string): void => { if (!/^https:\/\//.test(u)) e.preventDefault() }
    win.webContents.on('will-navigate', guard)
    win.webContents.on('will-redirect', guard)
    win.webContents.setWindowOpenHandler(({ url: u }) => (/^https:\/\//.test(u)
      ? { action: 'allow', overrideBrowserWindowOptions: { parent: win, autoHideMenuBar: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } } }
      : { action: 'deny' }))

    let done = false
    const finish = (): void => {
      if (done) return
      done = true
      clearInterval(poll)
      if (!win.isDestroyed()) win.destroy()
      paying = null
      resolve()
    }
    const onUrl = (u: string): void => {
      try {
        const x = new URL(u)
        if (x.origin !== site) return
        if (x.searchParams.has('sas_lesson_paid')) setTimeout(finish, 2500) // let them read "Payment received"
        if (x.searchParams.has('sas_lesson_cancel')) setTimeout(finish, 1200)
      } catch { /* ignore */ }
    }
    win.webContents.on('did-navigate', (_e, u) => onUrl(u))
    const poll = setInterval(() => { void isPaid().then((p) => { if (p) setTimeout(finish, 2500) }).catch(() => null) }, 5000)
    win.on('closed', finish)
    void win.loadURL(url)
  })
  return paying
}

// ── Handlers ─────────────────────────────────────────────────────────────────

export function registerLessonHandlers(win: BrowserWindow): void {
  const notify: Notify = (channel, payload) => { if (!win.isDestroyed()) win.webContents.send(channel, payload) }

  ipcMain.handle('lessons:tiers', async () => {
    try {
      const r = await sasApi<{ tiers: unknown[]; payments: boolean; howToRecord: string }>('/lessons/tiers')
      if (r.status === 200 && r.json?.tiers) return { ok: true, ...r.json }
      return { ok: false, error: r.status === 404 ? 'sendaswing.com needs the Sendaswing Connect 0.4.0 update for lessons.' : `sendaswing.com answered ${r.status}` }
    } catch {
      return { ok: false, offline: true, error: 'Can’t reach sendaswing.com. Check the internet connection.' }
    }
  })

  ipcMain.handle('lessons:list', async (_e, accountId: string) => {
    const r = await call<{ coach: boolean; lessons: Lesson[] }>(String(accountId), '/lessons')
    if (!r.ok) return r
    const local = await readLocal()
    return {
      ok: true,
      coach: !!r.data.coach,
      lessons: r.data.lessons,
      pending: Object.fromEntries(Object.entries(local.pending).map(([id, p]) => [id, p.files.length])),
      results: local.results
    }
  })

  /** Make the order and its Stripe page. Remembers the picked swings so they can be sent once paid. */
  ipcMain.handle('lessons:create', async (_e, accountId: string, order: {
    tier: string; handicap: string; goals: string; notes: string; public: boolean; scorecard: unknown; files: PickedFile[]
  }) => {
    const files = (Array.isArray(order?.files) ? order.files : []).filter((f) => f && typeof f.path === 'string' && VIDEO_EXT.test(f.path) && existsSync(f.path))
    if (!files.length) return { ok: false, error: 'Pick at least one swing.' }
    const swingCount = new Set(files.map((f) => f.swing)).size
    const r = await call<{ lesson: Lesson; checkoutUrl: string }>(String(accountId), '/lessons', {
      method: 'POST',
      body: {
        tier: order.tier, handicap: order.handicap, goals: order.goals, notes: order.notes, public: !!order.public,
        scorecard: order.scorecard ?? null, swingCount, deviceName: hostname().slice(0, 80)
      }
    })
    if (!r.ok) return r
    await changeLocal((s) => { s.pending[r.data.lesson.id] = { accountId: String(accountId), files } })
    return { ok: true, lesson: r.data.lesson, checkoutUrl: r.data.checkoutUrl }
  })

  /** Show the payment window (a fresh Stripe page if none is given), then return the lesson as it stands. */
  ipcMain.handle('lessons:pay', async (_e, accountId: string, lessonId: string, checkoutUrl?: string | null) => {
    let url = checkoutUrl || ''
    if (!url) {
      const r = await call<{ lesson: Lesson; checkoutUrl: string | null }>(String(accountId), `/lessons/${lessonId}/checkout`, { method: 'POST', body: {} })
      if (!r.ok) return r
      if (!r.data.checkoutUrl) return { ok: true, lesson: r.data.lesson }
      url = r.data.checkoutUrl
    }
    if (!/^https:\/\//.test(url)) return { ok: false, error: 'Bad payment link.' }
    const check = async (): Promise<boolean> => {
      const r = await call<{ lesson: Lesson }>(String(accountId), `/lessons/${lessonId}`)
      return r.ok && r.data.lesson.status !== 'checkout'
    }
    await payWindow(win, url, check)
    const r = await call<{ lesson: Lesson }>(String(accountId), `/lessons/${lessonId}`)
    return r.ok ? { ok: true, lesson: r.data.lesson } : r
  })

  ipcMain.handle('lessons:cancel', async (_e, accountId: string, lessonId: string) => {
    const r = await call<{ ok: boolean }>(String(accountId), `/lessons/${lessonId}/cancel`, { method: 'POST', body: {} })
    if (r.ok) await changeLocal((s) => { delete s.pending[String(lessonId)] })
    return r.ok ? { ok: true } : r
  })

  /** Send the remembered swings of a paid lesson (or `files` when given: picked again). */
  const sending = new Set<string>()
  ipcMain.handle('lessons:send', async (_e, accountId: string, lessonId: string, files?: PickedFile[]) => {
    const id = String(lessonId)
    if (sending.has(id)) return { ok: false, error: 'Already sending.' }
    sending.add(id)
    try {
      if (Array.isArray(files) && files.length) await changeLocal((s) => { s.pending[id] = { accountId: String(accountId), files } })
      const picked = (await readLocal()).pending[id]?.files ?? []
      const usable = picked.filter((f) => existsSync(f.path))
      if (!usable.length) return { ok: false, error: 'The swings for this lesson aren’t on this PC any more. Pick them again.', needFiles: true }
      const t = await ticket(String(accountId), id, 'in', 'put')
      const sizes = await Promise.all(usable.map(async (f) => (await stat(f.path)).size))
      const total = sizes.reduce((a, b) => a + b, 0)
      let before = 0
      const out: LessonFileRef[] = []
      for (let i = 0; i < usable.length; i++) {
        const f = usable[i]
        const name = basename(f.path)
        notify('lessons:progress', { lessonId: id, file: name, index: i, count: usable.length, sent: before, total })
        const up = await uploadFile(t, f.path, name, (n) => notify('lessons:progress', { lessonId: id, file: name, index: i, count: usable.length, sent: before + n, total }))
        out.push({ key: up.key, name, size: up.size, angle: f.angle || '', club: f.club || '', swing: f.swing || 1 })
        before += sizes[i]
      }
      const r = await call<{ lesson: Lesson }>(String(accountId), `/lessons/${id}/sent`, { method: 'POST', body: { files: out } })
      if (!r.ok) return r
      await changeLocal((s) => { delete s.pending[id] })
      notify('lessons:progress', { lessonId: id, done: true, sent: total, total })
      log.info(`[lessons] sent ${out.length} files for lesson ${id}`)
      return { ok: true, lesson: r.data.lesson }
    } catch (err) {
      const msg = (err as Error)?.message || String(err)
      log.warn(`[lessons] send ${id} failed:`, msg)
      notify('lessons:progress', { lessonId: id, failed: true, error: msg })
      return { ok: false, error: `Sending stopped: ${msg}. Press Send swings to try again.` }
    } finally {
      sending.delete(id)
    }
  })

  /** Golfer: save the analysis video(s) of a ready lesson to this PC. */
  ipcMain.handle('lessons:get-result', async (_e, accountId: string, lesson: Lesson, golfer: string) => {
    try {
      const have = (await readLocal()).results[lesson.id]
      if (have?.length && have.every((p) => existsSync(p))) return { ok: true, files: have }
      const t = await ticket(String(accountId), lesson.id, 'out', 'get')
      const dir = lessonDir(golfer, lesson)
      mkdirSync(dir, { recursive: true })
      const total = lesson.result.reduce((n, f) => n + f.size, 0)
      let before = 0
      const files: string[] = []
      for (const f of lesson.result) {
        const dest = join(dir, freeName(dir, f.name.replace(/^\d+-/, '') || `Lesson ${lesson.id}.mp4`))
        await downloadFile(t, f.key, dest, f.size, (n) => notify('lessons:progress', { lessonId: lesson.id, receiving: true, sent: before + n, total }))
        before += f.size
        files.push(dest)
      }
      if (lesson.coachNote) await writeFile(join(dir, 'Coach notes.txt'), lesson.coachNote.replace(/\r?\n/g, '\r\n'), 'utf-8')
      await changeLocal((s) => { s.results[lesson.id] = files })
      notify('lessons:progress', { lessonId: lesson.id, receiving: true, done: true })
      return { ok: true, files }
    } catch (err) {
      notify('lessons:progress', { lessonId: lesson.id, receiving: true, failed: true })
      return { ok: false, error: (err as Error)?.message || 'Download failed' }
    }
  })

  ipcMain.handle('lessons:show-file', (_e, path: string) => {
    if (typeof path === 'string' && existsSync(path)) shell.showItemInFolder(path)
  })

  // ── Coach ──

  ipcMain.handle('lessons:coach-list', async (_e, accountId: string) => {
    const r = await call<{ lessons: Lesson[] }>(String(accountId), '/coach/lessons')
    if (!r.ok) return r
    const local = await readLocal()
    return { ok: true, lessons: r.data.lessons, fetched: local.fetched, driveDir: local.driveDir }
  })

  ipcMain.handle('lessons:coach-drive-dir', async (_e, choose: boolean | string) => {
    if (choose === '') { await changeLocal((s) => { s.driveDir = '' }); return '' }
    const pick = await dialog.showOpenDialog(win, {
      title: 'Your Google Drive "Swing Submissions" folder (Google Drive for desktop)',
      properties: ['openDirectory'],
      defaultPath: (await readLocal()).driveDir || undefined
    })
    if (pick.canceled || !pick.filePaths[0]) return (await readLocal()).driveDir
    await changeLocal((s) => { s.driveDir = pick.filePaths[0] })
    return pick.filePaths[0]
  })

  /** Coach: download a lesson's swings into the Swing Database (+ the golfer's Drive folder), mark it In review. */
  const fetching = new Set<string>()
  ipcMain.handle('lessons:coach-fetch', async (_e, accountId: string, lesson: Lesson) => {
    if (fetching.has(lesson.id)) return { ok: false, error: 'Already downloading.' }
    fetching.add(lesson.id)
    try {
      const local = await readLocal()
      const prev = local.fetched[lesson.id]
      if (prev?.files.length && prev.files.every((p) => existsSync(p))) return { ok: true, ...prev }
      const t = await ticket(String(accountId), lesson.id, 'in', 'get')
      const golfer = lesson.username || 'Golfer'
      const dir = lessonDir(golfer, lesson)
      mkdirSync(dir, { recursive: true })
      const total = lesson.swings.reduce((n, f) => n + f.size, 0)
      let before = 0
      const files: string[] = []
      for (const f of lesson.swings) {
        const dest = join(dir, freeName(dir, swingFileName(f)))
        await downloadFile(t, f.key, dest, f.size, (n) => notify('lessons:progress', { lessonId: lesson.id, receiving: true, sent: before + n, total }))
        before += f.size
        files.push(dest)
      }
      await writeFile(join(dir, 'lesson.txt'), lessonText(lesson), 'utf-8')
      if (lesson.scorecard) await writeFile(join(dir, 'scorecard.json'), JSON.stringify(lesson.scorecard, null, 2), 'utf-8')

      // The golfer's Google Drive private folder (Integrate Google Drive names it after the display name)
      let driveDir: string | undefined
      if (local.driveDir && existsSync(local.driveDir)) {
        try {
          driveDir = join(local.driveDir, safeName(lesson.driveFolder || golfer) || safeName(golfer), `${dateOf(lesson.created)} - ${safeName(lesson.tierName)} #${lesson.id}`)
          mkdirSync(driveDir, { recursive: true })
          for (const p of files) await copyFile(p, join(driveDir, basename(p)))
          await copyFile(join(dir, 'lesson.txt'), join(driveDir, 'lesson.txt'))
        } catch (err) {
          log.warn('[lessons] copy to Drive folder failed', err)
          driveDir = undefined
        }
      }
      await changeLocal((s) => { s.fetched[lesson.id] = { dir, files, driveDir } })
      if (lesson.status === 'sent') await call(String(accountId), `/coach/lessons/${lesson.id}`, { method: 'POST', body: { status: 'in_review' } })
      // Safe on this PC (and Drive) now: free the relay
      const del = await ticket(String(accountId), lesson.id, 'in', 'del').catch(() => null)
      if (del) for (const f of lesson.swings) await relayJson(del, 'DELETE', `/l/file?key=${encodeURIComponent(f.key)}`).catch(() => null)
      notify('lessons:progress', { lessonId: lesson.id, receiving: true, done: true })
      log.info(`[lessons] coach fetched lesson ${lesson.id} → ${dir}${driveDir ? ` + ${driveDir}` : ''}`)
      return { ok: true, dir, files, driveDir }
    } catch (err) {
      notify('lessons:progress', { lessonId: lesson.id, receiving: true, failed: true })
      return { ok: false, error: (err as Error)?.message || 'Download failed' }
    } finally {
      fetching.delete(lesson.id)
    }
  })

  ipcMain.handle('lessons:coach-pick-video', async () => {
    const pick = await dialog.showOpenDialog(win, {
      title: 'The finished analysis video',
      properties: ['openFile'],
      filters: [{ name: 'Videos', extensions: ['mp4', 'mov', 'm4v', 'mkv', 'webm', 'avi'] }]
    })
    return pick.canceled ? null : pick.filePaths[0] ?? null
  })

  /** Coach: upload the analysis video, save the note, mark Ready (the site emails the golfer). */
  ipcMain.handle('lessons:coach-return', async (_e, accountId: string, lesson: Lesson, videoPath: string, note: string, ready: boolean) => {
    try {
      let result: LessonFileRef[] | undefined
      if (videoPath) {
        if (!VIDEO_EXT.test(videoPath) || !existsSync(videoPath)) return { ok: false, error: 'Pick a video file.' }
        const t = await ticket(String(accountId), lesson.id, 'out', 'put')
        const name = `Send a Swing ${lesson.tierName} #${lesson.id}${extname(videoPath).toLowerCase() || '.mp4'}`
        const total = (await stat(videoPath)).size
        const up = await uploadFile(t, videoPath, name, (n) => notify('lessons:progress', { lessonId: lesson.id, sent: n, total }))
        // A new video replaces the old one on the relay
        const del = await ticket(String(accountId), lesson.id, 'out', 'del').catch(() => null)
        if (del) for (const f of lesson.result) await relayJson(del, 'DELETE', `/l/file?key=${encodeURIComponent(f.key)}`).catch(() => null)
        result = [{ key: up.key, name, size: up.size, angle: '', club: '', swing: 1 }]
        // Copy it beside the swings, and into the golfer's Drive folder
        const fetched = (await readLocal()).fetched[lesson.id]
        for (const d of [fetched?.dir, fetched?.driveDir]) {
          if (d && existsSync(d)) await copyFile(videoPath, join(d, freeName(d, name))).catch((err) => log.warn('[lessons] copy analysis failed', d, err))
        }
      }
      const r = await call<{ lesson: Lesson }>(String(accountId), `/coach/lessons/${lesson.id}`, {
        method: 'POST',
        body: { coachNote: note ?? '', ...(result ? { result } : {}), ...(ready ? { status: 'ready' } : {}) }
      })
      if (!r.ok) return r
      notify('lessons:progress', { lessonId: lesson.id, done: true })
      return { ok: true, lesson: r.data.lesson }
    } catch (err) {
      notify('lessons:progress', { lessonId: lesson.id, failed: true })
      return { ok: false, error: (err as Error)?.message || 'Upload failed' }
    }
  })

  ipcMain.handle('lessons:coach-status', async (_e, accountId: string, lessonId: string, status: 'sent' | 'in_review') => {
    const r = await call<{ lesson: Lesson }>(String(accountId), `/coach/lessons/${lessonId}`, { method: 'POST', body: { status } })
    return r.ok ? { ok: true, lesson: r.data.lesson } : r
  })

  ipcMain.handle('lessons:open-dir', async (_e, dir: string) => {
    if (typeof dir === 'string' && existsSync(dir)) await shell.openPath(dir)
  })
}
