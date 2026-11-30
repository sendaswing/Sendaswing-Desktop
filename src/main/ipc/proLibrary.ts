/**
 * Pro Library — tour swings from Brendan's public Google Drive folder
 * ("Swing Database", shared anyone-with-link / view).
 *
 * Works on any PC with internet: no Google sign-in and no Drive for Desktop.
 * The app lists the folder through the Drive API with a read-only API key,
 * downloads a swing the first time it's opened, converts it to the studio
 * format (every frame a keyframe, 1080p max, same as Quick Import) so HQ tour
 * clips scrub instantly, and saves it in the Swing Database under
 * "Tour Library" with its real name (Drive subfolders mirrored), so it opens
 * instantly after that and shows a thumbnail in File Explorer too.
 *
 * API key: MAIN_VITE_GDRIVE_API_KEY in the project's .env (gitignored). It is
 * restricted to the Drive API and can only see files that are already public.
 */
import { ipcMain, app, net, type BrowserWindow } from 'electron'
import type { ChildProcess } from 'child_process'
import { copyFileSync, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'fs'
import { join, extname } from 'path'
import { Readable } from 'stream'
import { pipeline } from 'stream/promises'
import { probe, encodeStudio, scaleFilter, QUICK_QUALITY } from './convert'
import { tourPath, recordSwing, forgetSwing, swingRoot, TOUR_FOLDER } from './swingStore'

/** Drive folder id of the public "Swing Database". */
const ROOT_FOLDER_ID = '1cfkXZyQq5o1KNRkCHqPYoGVVZrlWBQHN'
const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files'
const FOLDER_MIME = 'application/vnd.google-apps.folder'
/** How many subfolder levels to look into (Swing Database/Drivers/2024/...). */
const MAX_DEPTH = 3
const VIDEO_EXTS = new Set(['.mp4', '.mov', '.m4v', '.webm', '.avi'])

export interface ProItem {
  /** Drive file id. */
  id: string
  name: string
  sizeBytes: number
  modifiedTime: string
  /** Subfolder path inside Swing Database, e.g. "Drivers" or "" for the top level. */
  folder: string
  /** Local copy, if this swing has already been downloaded. */
  cachedPath: string | null
}

export type ProListResult =
  | { ok: true; items: ProItem[]; fetchedAt: string; offline: boolean }
  | { ok: false; code: 'no-key' | 'network' | 'api'; error: string }

export type ProDownloadResult =
  | { ok: true; filePath: string }
  | { ok: false; error: string; cancelled?: boolean }

function apiKey(): string {
  // import.meta.env also holds booleans (DEV, PROD), so read it as unknown
  const v = (import.meta.env as unknown as Record<string, unknown>).MAIN_VITE_GDRIVE_API_KEY
  return ((typeof v === 'string' && v) || process.env.MAIN_VITE_GDRIVE_API_KEY || '').trim()
}

function baseDir(): string {
  return join(app.getPath('userData'), 'pro-library')
}

/** Downloads in progress live here; finished swings go to the Tour Library folder. */
function tmpDir(): string {
  const dir = join(baseDir(), 'tmp')
  mkdirSync(dir, { recursive: true })
  return dir
}

function indexPath(): string {
  return join(baseDir(), 'index.json')
}

function safeId(id: string): string {
  return id.replace(/[^A-Za-z0-9_-]/g, '')
}

/** <Swing Database>/Tour Library/<Drive subfolders>/<name>.mp4 — the optimized copy. */
function finalPathFor(folder: string, name: string): string {
  return tourPath(folder, name)
}

/** Same place, original extension: only used if optimizing failed. */
function originalFallbackFor(folder: string, name: string): string {
  return finalPathFor(folder, name).replace(/\.mp4$/i, extname(name).toLowerCase() || '.mp4')
}

/** The saved swing, if this one has been opened before. */
function cachedPathIfComplete(folder: string, name: string): string | null {
  for (const p of [finalPathFor(folder, name), originalFallbackFor(folder, name)]) {
    try {
      const st = statSync(p)
      if (st.isFile() && st.size > 0) return p
    } catch { /* not saved */ }
  }
  return null
}

/** "Tiger Woods - FO - Driver - 2014.mp4" → FO (for the Swing Database index). */
function angleOf(name: string): string {
  const m = name.match(/(?:^|[^A-Za-z])(FO|DL)(?:[^A-Za-z]|$)/i)
  return m ? m[1].toUpperCase() : ''
}

// ── Listing ──────────────────────────────────────────────────────────────────

interface DriveFile { id: string; name: string; mimeType: string; size?: string; modifiedTime?: string }

class DriveApiError extends Error {
  constructor(message: string, readonly network: boolean) { super(message) }
}

async function driveGet(url: string): Promise<any> {
  let res: Response
  try {
    res = await net.fetch(url)
  } catch (err) {
    throw new DriveApiError(`Couldn't reach Google Drive (${String(err)})`, true)
  }
  if (!res.ok) {
    let msg = `Google Drive answered ${res.status}`
    try {
      const body = await res.json()
      if (body?.error?.message) msg = body.error.message
    } catch { /* not JSON */ }
    throw new DriveApiError(msg, false)
  }
  return res.json()
}

async function listChildren(folderId: string, key: string): Promise<DriveFile[]> {
  const out: DriveFile[] = []
  let pageToken = ''
  do {
    const params = new URLSearchParams({
      q: `'${folderId}' in parents and trashed = false`,
      fields: 'nextPageToken,files(id,name,mimeType,size,modifiedTime)',
      pageSize: '1000',
      orderBy: 'name',
      key
    })
    if (pageToken) params.set('pageToken', pageToken)
    const body = await driveGet(`${DRIVE_FILES_API}?${params.toString()}`)
    out.push(...((body.files ?? []) as DriveFile[]))
    pageToken = body.nextPageToken ?? ''
  } while (pageToken)
  return out
}

async function listAll(key: string): Promise<ProItem[]> {
  const items: ProItem[] = []
  const walk = async (folderId: string, path: string[], depth: number): Promise<void> => {
    const children = await listChildren(folderId, key)
    for (const f of children) {
      if (f.mimeType === FOLDER_MIME) {
        if (depth < MAX_DEPTH) await walk(f.id, [...path, f.name], depth + 1)
      } else if (f.mimeType.startsWith('video/') || VIDEO_EXTS.has(extname(f.name).toLowerCase())) {
        const sizeBytes = Number(f.size) || 0
        items.push({
          id: f.id,
          name: f.name,
          sizeBytes,
          modifiedTime: f.modifiedTime ?? '',
          folder: path.join(' / '),
          cachedPath: null
        })
      }
    }
  }
  await walk(ROOT_FOLDER_ID, [], 0)
  return items
}

function withCacheState(items: ProItem[]): ProItem[] {
  return items.map((it) => ({ ...it, cachedPath: cachedPathIfComplete(it.folder, it.name) }))
}

function saveIndex(items: ProItem[], fetchedAt: string): void {
  try {
    mkdirSync(baseDir(), { recursive: true })
    writeFileSync(indexPath(), JSON.stringify({ fetchedAt, items }, null, 2), 'utf-8')
  } catch { /* cache is a convenience only */ }
}

function loadIndex(): { fetchedAt: string; items: ProItem[] } | null {
  try {
    const raw = JSON.parse(readFileSync(indexPath(), 'utf-8'))
    if (Array.isArray(raw?.items)) return { fetchedAt: String(raw.fetchedAt ?? ''), items: raw.items as ProItem[] }
  } catch { /* no saved list yet */ }
  return null
}

async function list(): Promise<ProListResult> {
  const key = apiKey()
  if (!key) {
    const saved = loadIndex()
    if (saved) return { ok: true, items: withCacheState(saved.items), fetchedAt: saved.fetchedAt, offline: true }
    return { ok: false, code: 'no-key', error: 'No Google Drive API key on this PC (MAIN_VITE_GDRIVE_API_KEY in .env).' }
  }
  try {
    const items = await listAll(key)
    const fetchedAt = new Date().toISOString()
    saveIndex(items, fetchedAt)
    return { ok: true, items: withCacheState(items), fetchedAt, offline: false }
  } catch (err) {
    const network = err instanceof DriveApiError && err.network
    // Offline or Drive hiccup: fall back to the last list we saw, so already
    // downloaded swings still open.
    const saved = loadIndex()
    if (saved) return { ok: true, items: withCacheState(saved.items), fetchedAt: saved.fetchedAt, offline: true }
    return { ok: false, code: network ? 'network' : 'api', error: err instanceof Error ? err.message : String(err) }
  }
}

// ── Download + optimize ──────────────────────────────────────────────────────

type ProPhase = 'download' | 'optimize'

const downloads = new Map<string, {
  controller: AbortController
  child: ChildProcess | null
  promise: Promise<ProDownloadResult>
}>()

/** Move a file, falling back to copy + delete across drives (app data on C:, Swing Database on D:). */
function moveFile(from: string, to: string): void {
  try { if (existsSync(to)) unlinkSync(to) } catch { /* ignore */ }
  try {
    renameSync(from, to)
  } catch {
    copyFileSync(from, to)
    try { unlinkSync(from) } catch { /* ignore */ }
  }
}

async function downloadOriginal(
  id: string, name: string, sizeBytes: number, key: string,
  controller: AbortController, send: (phase: ProPhase, pct: number) => void
): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
  const target = join(tmpDir(), `${safeId(id)}.download${extname(name).toLowerCase() || '.mp4'}`)
  const partPath = `${target}.part`
  const params = new URLSearchParams({ alt: 'media', key })
  const res = await net.fetch(`${DRIVE_FILES_API}/${encodeURIComponent(id)}?${params.toString()}`, {
    signal: controller.signal
  })
  if (!res.ok || !res.body) {
    let msg = `Download failed (${res.status})`
    try {
      const body = await res.json()
      if (body?.error?.message) msg = body.error.message
    } catch { /* not JSON */ }
    return { ok: false, error: msg }
  }

  const total = Number(res.headers.get('content-length')) || sizeBytes || 0
  let received = 0
  const body = Readable.fromWeb(res.body as any)
  body.on('data', (chunk: Buffer) => {
    received += chunk.length
    if (total > 0) send('download', received / total)
  })
  try {
    await pipeline(body, createWriteStream(partPath))
  } catch (err) {
    try { if (existsSync(partPath)) unlinkSync(partPath) } catch { /* ignore */ }
    throw err
  }
  if (sizeBytes > 0 && received !== sizeBytes) {
    try { unlinkSync(partPath) } catch { /* ignore */ }
    return { ok: false, error: 'Download was incomplete. Try again.' }
  }
  moveFile(partPath, target)
  return { ok: true, path: target }
}

async function download(win: BrowserWindow, id: string, name: string, folder: string, sizeBytes: number): Promise<ProDownloadResult> {
  const saved = cachedPathIfComplete(folder, name)
  if (saved) return { ok: true, filePath: saved }

  const running = downloads.get(id)
  if (running) return running.promise

  const key = apiKey()
  if (!key) return { ok: false, error: 'No Google Drive API key on this PC.' }

  const entry = { controller: new AbortController(), child: null as ChildProcess | null, promise: null as unknown as Promise<ProDownloadResult> }
  let lastSent = 0
  const send = (phase: ProPhase, pct: number, force = false): void => {
    const now = Date.now()
    if (!force && now - lastSent < 120) return
    lastSent = now
    if (!win.isDestroyed()) win.webContents.send('pro:progress', { id, phase, pct: Math.max(0, Math.min(1, pct)) })
  }
  const record = (filePath: string, duration?: number, fps?: number): void => {
    void recordSwing(filePath, {
      kind: 'tour', player: null, date: '', angle: angleOf(name), originalName: name, driveId: id, duration, fps
    })
  }

  entry.promise = (async (): Promise<ProDownloadResult> => {
    // 1) Download the original to the app's temp folder
    let source: string
    try {
      send('download', 0, true)
      const got = await downloadOriginal(id, name, sizeBytes, key, entry.controller, send)
      if (!got.ok) return got
      source = got.path
    } catch (err) {
      if (entry.controller.signal.aborted) return { ok: false, error: 'cancelled', cancelled: true }
      return { ok: false, error: `Couldn't download from Google Drive (${err instanceof Error ? err.message : String(err)})` }
    }

    const cleanupSource = (): void => { try { if (existsSync(source)) unlinkSync(source) } catch { /* ignore */ } }
    if (entry.controller.signal.aborted) { cleanupSource(); return { ok: false, error: 'cancelled', cancelled: true } }

    // 2) Optimize (studio format, 1080p max) in temp, then move into the Tour Library
    send('optimize', 0, true)
    const tmpOut = join(tmpDir(), `${safeId(id)}.studio.mp4`)
    try {
      const info = await probe(source)
      const result = await encodeStudio({
        srcPath: source,
        outPath: tmpOut,
        totalSec: info.duration,
        fps: info.fps,
        vf: scaleFilter(info, '1080'),
        preset: QUICK_QUALITY.preset,
        crf: QUICK_QUALITY.crf,
        onSpawn: (child) => { entry.child = child },
        onProgress: (pct) => send('optimize', pct)
      })
      entry.child = null
      if (result.ok) {
        const final = finalPathFor(folder, name)
        moveFile(tmpOut, final)
        cleanupSource()
        send('optimize', 1, true)
        const out = await probe(final).catch(() => null)
        record(final, out?.duration, out?.fps)
        return { ok: true, filePath: final }
      }
      if (result.cancelled || entry.controller.signal.aborted) {
        cleanupSource()
        return { ok: false, error: 'cancelled', cancelled: true }
      }
      throw new Error(result.error)
    } catch (err) {
      // Couldn't optimize (odd codec etc.): keep the original; it opens, just scrubs slower
      console.error('[pro-library] optimize failed, keeping the original:', err)
      try { if (existsSync(tmpOut)) unlinkSync(tmpOut) } catch { /* ignore */ }
      const fallback = originalFallbackFor(folder, name)
      moveFile(source, fallback)
      record(fallback)
      return { ok: true, filePath: fallback }
    }
  })().finally(() => { downloads.delete(id) })

  downloads.set(id, entry)
  return entry.promise
}

// ── Saved tour swings ────────────────────────────────────────────────────────

/** Saved swings = files in the Tour Library that match the last Drive list. */
function savedFiles(): string[] {
  const saved = loadIndex()
  if (!saved) return []
  const out: string[] = []
  for (const it of saved.items) {
    const p = cachedPathIfComplete(it.folder, it.name)
    if (p) out.push(p)
  }
  return out
}

function cacheInfo(): { count: number; bytes: number; dir: string } {
  let bytes = 0
  const files = savedFiles()
  for (const p of files) {
    try { bytes += statSync(p).size } catch { /* skip */ }
  }
  return { count: files.length, bytes, dir: join(swingRoot(), TOUR_FOLDER) }
}

/** Delete downloaded tour swings (only ones from the Drive list, never anything else in the folder). */
async function clearCache(): Promise<boolean> {
  let ok = true
  for (const p of savedFiles()) {
    try { unlinkSync(p); await forgetSwing(p) } catch { ok = false }
  }
  return ok
}

export function registerProLibraryHandlers(win: BrowserWindow): void {
  ipcMain.handle('pro:status', () => ({ hasKey: apiKey().length > 0 }))
  ipcMain.handle('pro:list', () => list())
  ipcMain.handle('pro:download', (_e, req: { id: string; name: string; folder?: string; sizeBytes: number }) =>
    download(win, String(req.id), String(req.name), String(req.folder ?? ''), Number(req.sizeBytes) || 0))
  ipcMain.handle('pro:cancel', (_e, id: string) => {
    const d = downloads.get(String(id))
    if (!d) return false
    d.controller.abort()
    d.child?.kill('SIGTERM')
    return true
  })
  ipcMain.handle('pro:cache-info', () => cacheInfo())
  ipcMain.handle('pro:clear-cache', () => clearCache())
}
