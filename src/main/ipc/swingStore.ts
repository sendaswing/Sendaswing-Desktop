/**
 * The Swing Database: one folder the user picks (first launch or Settings),
 * organized so it makes sense in File Explorer without the app:
 *
 *   <Swing Database>\
 *     swing-index.json                 ← the app's index (tags, favorites, …)
 *     Brendan\
 *       2026-11-28\
 *         capture.FO.01.Driver.mp4     ← swing 1, face-on, club known at capture
 *         capture.DL.01.Driver.mp4     ← same swing, down-the-line
 *         import.01.mp4                ← Quick Import (angle unknown)
 *         import.FO.02.mp4             ← Trim & Import (angle picked)
 *     Guest\…                          ← no player picked
 *     Tour Library\                    ← Pro Library downloads, real names,
 *       Tiger Woods - FO - Driver - 2014.mp4   mirroring the Drive subfolders
 *
 * File names carry the important facts (kind, angle, swing number, club), so a
 * lost or damaged index can be rebuilt from the folders by a rescan. The index
 * (swing-index.json, plain text like V1's) holds what names can't: favorites,
 * tags, notes, the original name of an import, Drive ids of tour swings.
 */
import { ipcMain, app, dialog, shell } from 'electron'
import { existsSync, mkdirSync, readdirSync, rmdirSync } from 'fs'
import type { Dirent } from 'fs'
import { readFile, writeFile, rename, readdir, stat, copyFile, unlink } from 'fs/promises'
import { join, relative, sep, dirname, basename, extname, isAbsolute } from 'path'
import log from 'electron-log/main'
import { getRecordingsDir, isSwingRootChosen, setSwingRoot } from './settings'

export const TOUR_FOLDER = 'Tour Library'
export const GUEST_FOLDER = 'Guest'
export const INDEX_FILE = 'swing-index.json'

export type SwingKind = 'capture' | 'import' | 'tour'

export function swingRoot(): string {
  return getRecordingsDir()
}

/** Folder-safe name for Windows: no \ / : * ? " < > |, no trailing dots/spaces. */
export function safeName(name: string): string {
  return name
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 80)
}

export function playerFolderName(player?: string | null): string {
  const n = safeName(player ?? '')
  return n && n.toLowerCase() !== TOUR_FOLDER.toLowerCase() ? n : GUEST_FOLDER
}

/** Today's date folder, YYYY-MM-DD (decision D1). */
export function todayFolderName(): string {
  const now = new Date()
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const dd = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${mm}-${dd}`
}

/** <root>/<Player>/<today>, created if needed. */
export function sessionDir(player?: string | null): string {
  const dir = join(swingRoot(), playerFolderName(player), todayFolderName())
  mkdirSync(dir, { recursive: true })
  return dir
}

// ── File names ───────────────────────────────────────────────────────────────

const CLUB_NAMES = ['Driver', 'FW', 'Hybrid', 'Iron', 'Wedge', 'Putt']
const NAME_RE = /^(capture|import)(?:\.(FO|DL|Other))?\.(\d+)(?:\.([A-Za-z]+))?\.([A-Za-z0-9]+)$/i

export interface ParsedName {
  kind: 'capture' | 'import'
  angle: string
  number: number
  club: string
  ext: string
}

function normAngle(a?: string | null): string {
  const up = (a ?? '').toUpperCase()
  if (up === 'FO' || up === 'DL') return up
  return up === 'OTHER' ? 'Other' : ''
}

function normClub(c?: string | null): string {
  const hit = CLUB_NAMES.find((x) => x.toLowerCase() === (c ?? '').toLowerCase())
  return hit ?? ''
}

/** capture.FO.01.Driver.mp4 / import.03.mp4 */
export function buildFileName(o: { kind: 'capture' | 'import'; angle?: string; number: number; club?: string; ext?: string }): string {
  const parts: string[] = [o.kind]
  const angle = normAngle(o.angle)
  if (angle) parts.push(angle)
  parts.push(String(Math.max(1, o.number)).padStart(2, '0'))
  const club = normClub(o.club)
  if (club) parts.push(club)
  return `${parts.join('.')}.${(o.ext || 'mp4').replace(/^\./, '')}`
}

export function parseFileName(name: string): ParsedName | null {
  const m = name.match(NAME_RE)
  if (!m) return null
  return {
    kind: m[1].toLowerCase() as 'capture' | 'import',
    angle: normAngle(m[2]),
    number: parseInt(m[3], 10),
    club: normClub(m[4]),
    ext: m[5]
  }
}

/** Highest swing number of this kind in a folder, + 1. */
export function nextNumber(dir: string, kind: 'capture' | 'import'): number {
  let max = 0
  try {
    for (const name of readdirSync(dir)) {
      const p = parseFileName(name)
      if (p && p.kind === kind) max = Math.max(max, p.number)
    }
  } catch { /* new folder */ }
  return max + 1
}

/** Path for a capture clip; bumps the number if that angle's file already exists. */
export function capturePath(player: string | null | undefined, angle: string, number: number, club: string, ext = 'mp4'): { path: string; number: number } {
  const dir = sessionDir(player)
  let n = Math.max(1, number)
  let p = join(dir, buildFileName({ kind: 'capture', angle, number: n, club, ext }))
  while (existsSync(p)) {
    n++
    p = join(dir, buildFileName({ kind: 'capture', angle, number: n, club, ext }))
  }
  return { path: p, number: n }
}

/** Path for the next import in today's folder. */
export function importPath(player: string | null | undefined, angle = '', club = ''): string {
  const dir = sessionDir(player)
  let n = nextNumber(dir, 'import')
  let p = join(dir, buildFileName({ kind: 'import', angle, number: n, club }))
  while (existsSync(p)) {
    n++
    p = join(dir, buildFileName({ kind: 'import', angle, number: n, club }))
  }
  return p
}

/** <root>/Tour Library/<Drive subfolders>/<name>.mp4 */
export function tourPath(folder: string, fileName: string): string {
  const segments = folder.split(/\s*\/\s*/).map(safeName).filter(Boolean)
  const dir = join(swingRoot(), TOUR_FOLDER, ...segments)
  mkdirSync(dir, { recursive: true })
  const base = safeName(fileName.replace(/\.[^.]+$/, '')) || 'swing'
  return join(dir, `${base}.mp4`)
}

// ── Index (swing-index.json in the root) ─────────────────────────────────────

export interface SwingEntry {
  kind: SwingKind
  player: string | null
  /** YYYY-MM-DD */
  date: string
  angle: string
  club: string
  number: number | null
  favorite: boolean
  tags: string[]
  notes: string
  /** Original file name of an import, or the Drive name of a tour swing. */
  originalName?: string
  /** Drive file id of a tour swing. */
  driveId?: string
  duration?: number
  fps?: number
  createdAt: string
}

interface IndexFile {
  version: 1
  /** Keyed by path relative to the root, with forward slashes. */
  swings: Record<string, SwingEntry>
}

let index: IndexFile | null = null
let indexRoot = ''
let saveChain: Promise<void> = Promise.resolve()

function relKey(absPath: string): string {
  return relative(swingRoot(), absPath).split(sep).join('/')
}

async function loadIndex(): Promise<IndexFile> {
  const root = swingRoot()
  if (index && indexRoot === root) return index
  indexRoot = root
  try {
    const raw = JSON.parse(await readFile(join(root, INDEX_FILE), 'utf-8'))
    index = { version: 1, swings: raw && typeof raw.swings === 'object' ? raw.swings : {} }
  } catch (err: any) {
    if (err?.code !== 'ENOENT') log.warn('[swings] could not read the index, starting a new one:', err?.message ?? err)
    index = { version: 1, swings: {} }
  }
  return index
}

/** Save the index (serialized; temp file + rename so a crash never leaves half a file). */
function saveIndex(): Promise<void> {
  saveChain = saveChain.then(async () => {
    if (!index) return
    const file = join(indexRoot, INDEX_FILE)
    try {
      mkdirSync(indexRoot, { recursive: true })
      await writeFile(`${file}.tmp`, JSON.stringify(index, null, 2), 'utf-8')
      await rename(`${file}.tmp`, file)
    } catch (err: any) {
      log.error('[swings] could not save the index:', err?.message ?? err)
    }
  })
  return saveChain
}

/** Record a new or changed clip in the index. Never throws (the video is what matters). */
export async function recordSwing(absPath: string, entry: Partial<SwingEntry> & { kind: SwingKind }): Promise<void> {
  try {
    const idx = await loadIndex()
    const key = relKey(absPath)
    const prev: SwingEntry | undefined = idx.swings[key]
    const defaults: SwingEntry = {
      kind: entry.kind,
      player: null,
      date: todayFolderName(),
      angle: '',
      club: '',
      number: null,
      favorite: false,
      tags: [],
      notes: '',
      createdAt: new Date().toISOString()
    }
    // Keep favorites/tags/notes from an earlier entry for the same file
    idx.swings[key] = { ...defaults, ...(prev ?? {}), ...entry }
    await saveIndex()
  } catch (err) {
    log.warn('[swings] could not record', absPath, err)
  }
}

export async function forgetSwing(absPath: string): Promise<void> {
  try {
    const idx = await loadIndex()
    delete idx.swings[relKey(absPath)]
    await saveIndex()
  } catch { /* ignore */ }
}

// ── My Swings: list, edit, rename/move, rescan ──────────────────────────────

const VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm', '.m4v', '.avi', '.mkv'])
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

/** One clip in the Swing Database, as My Swings shows it (names + index merged). */
export interface SwingRecord {
  filePath: string
  /** Path relative to the root, forward slashes (the index key). */
  relPath: string
  name: string
  kind: 'capture' | 'import' | 'tour' | 'other'
  /** null = Guest (or a Tour Library swing) */
  player: string | null
  /** YYYY-MM-DD */
  date: string
  angle: string
  club: string
  number: number | null
  favorite: boolean
  tags: string[]
  notes: string
  originalName?: string
  mtimeMs: number
  sizeBytes: number
}

function dayOf(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Is this path inside the Swing Database (and not the root itself)? */
function insideRoot(absPath: string): boolean {
  const rel = relative(swingRoot(), absPath)
  return !!rel && !rel.startsWith('..') && !isAbsolute(rel)
}

/** What the folders + file name say about a clip (no index needed). */
function factsFromPath(absPath: string, mtimeMs: number): Omit<SwingRecord, 'favorite' | 'tags' | 'notes' | 'originalName' | 'sizeBytes'> {
  const relPath = relKey(absPath)
  const parts = relPath.split('/')
  const name = parts.pop()!
  let player: string | null = null
  let date = ''
  for (const dir of parts) {
    if (ISO_DAY.test(dir)) date = date || dir
    else player = dir.toLowerCase() === GUEST_FOLDER.toLowerCase() ? null : dir
  }
  const parsed = parseFileName(name)
  return {
    filePath: absPath,
    relPath,
    name,
    kind: parsed?.kind ?? 'other',
    player,
    date: date || dayOf(mtimeMs),
    angle: parsed?.angle ?? '',
    club: parsed?.club ?? '',
    number: parsed?.number ?? null,
    mtimeMs
  }
}

interface FoundFile { absPath: string; mtimeMs: number; sizeBytes: number }

/** Every video under the root. Player/date clips two folders deep; the Tour Library deeper when asked. */
async function walkVideos(includeTour: boolean): Promise<FoundFile[]> {
  const root = swingRoot()
  const out: FoundFile[] = []
  const walk = async (dir: string, depth: number, inTour: boolean): Promise<void> => {
    let entries: Dirent[] = []
    try { entries = await readdir(dir, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      if (e.name.startsWith('.')) continue
      const full = join(dir, e.name)
      if (e.isDirectory()) {
        const isTour = depth === 0 && e.name.toLowerCase() === TOUR_FOLDER.toLowerCase()
        if (isTour && !includeTour) continue
        const maxDepth = inTour || isTour ? 6 : 2
        if (depth < maxDepth) await walk(full, depth + 1, inTour || isTour)
      } else if (e.isFile() && VIDEO_EXTS.has(extname(e.name).toLowerCase())) {
        try {
          const info = await stat(full)
          out.push({ absPath: full, mtimeMs: info.mtimeMs, sizeBytes: info.size })
        } catch { /* vanished */ }
      }
    }
  }
  if (!existsSync(root)) return []
  await walk(root, 0, false)
  return out
}

/** "Tiger Woods - FO - Driver.mp4" → FO */
function angleInTourName(name: string): string {
  const m = name.match(/(?:^|[^A-Za-z])(FO|DL)(?:[^A-Za-z]|$)/i)
  return m ? m[1].toUpperCase() : ''
}

/** "Rory - DL - 7 Iron.mp4" → Iron */
function clubInTourName(name: string): string {
  const map: Record<string, string> = { driver: 'Driver', iron: 'Iron', irons: 'Iron', wedge: 'Wedge', fw: 'FW', wood: 'FW', fairway: 'FW', hybrid: 'Hybrid', putt: 'Putt', putter: 'Putt' }
  for (const w of name.replace(/\.[^.]+$/, '').split(/[^A-Za-z]+/)) {
    const c = map[w.toLowerCase()]
    if (c) return c
  }
  return ''
}

function toRecord(f: FoundFile, entry: SwingEntry | undefined): SwingRecord {
  return {
    ...factsFromPath(f.absPath, f.mtimeMs),
    favorite: !!entry?.favorite,
    tags: Array.isArray(entry?.tags) ? entry!.tags : [],
    notes: typeof entry?.notes === 'string' ? entry!.notes : '',
    originalName: entry?.originalName,
    sizeBytes: f.sizeBytes
  }
}

/** Every clip in the Swing Database (Tour Library swings marked kind 'tour'), newest first. */
export async function listSwings(): Promise<SwingRecord[]> {
  const idx = await loadIndex()
  const files = await walkVideos(true)
  const tourPrefix = TOUR_FOLDER.toLowerCase() + '/'
  const out = files.map((f) => {
    const r = toRecord(f, idx.swings[relKey(f.absPath)])
    if (r.relPath.toLowerCase().startsWith(tourPrefix)) {
      // Tour swings: the real name says who it is; the folder isn't a player
      return { ...r, kind: 'tour' as const, player: null, angle: r.angle || angleInTourName(r.name), club: r.club || clubInTourName(r.name), number: null }
    }
    return r
  })
  out.sort((a, b) => (a.date === b.date ? b.mtimeMs - a.mtimeMs : a.date < b.date ? 1 : -1))
  return out
}

function cleanTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const t of tags) {
    const v = String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, 40)
    if (v && !seen.has(v.toLowerCase())) { seen.add(v.toLowerCase()); out.push(v) }
  }
  return out.slice(0, 30)
}

function entryFromFacts(absPath: string): SwingEntry {
  const f = factsFromPath(absPath, Date.now())
  const isTour = f.relPath.toLowerCase().startsWith(TOUR_FOLDER.toLowerCase() + '/')
  return {
    kind: isTour ? 'tour' : f.kind === 'other' ? 'import' : f.kind,
    player: isTour ? null : f.player,
    date: f.date,
    angle: f.angle,
    club: f.club,
    number: f.number,
    favorite: false,
    tags: [],
    notes: '',
    createdAt: new Date().toISOString()
  }
}

export type SwingPatch = { favorite?: boolean; tags?: string[]; notes?: string }

/** Favorite / tags / notes. These live only in the index (file names don't change). */
export async function updateSwing(absPath: string, patch: SwingPatch): Promise<{ ok: true; favorite: boolean; tags: string[]; notes: string } | { ok: false; error: string }> {
  if (!insideRoot(absPath)) return { ok: false, error: 'outside' }
  if (!existsSync(absPath)) return { ok: false, error: 'That video is no longer there.' }
  const idx = await loadIndex()
  const key = relKey(absPath)
  const entry = idx.swings[key] ?? entryFromFacts(absPath)
  if (typeof patch.favorite === 'boolean') entry.favorite = patch.favorite
  if (patch.tags !== undefined) entry.tags = cleanTags(patch.tags)
  if (typeof patch.notes === 'string') entry.notes = patch.notes.slice(0, 4000)
  idx.swings[key] = entry
  await saveIndex()
  return { ok: true, favorite: !!entry.favorite, tags: entry.tags ?? [], notes: entry.notes ?? '' }
}

/** Index info for one file (Analyze's star), or null if it's not in the Swing Database. */
export async function getSwing(absPath: string): Promise<{ favorite: boolean; tags: string[]; notes: string } | null> {
  if (!insideRoot(absPath)) return null
  const idx = await loadIndex()
  const e = idx.swings[relKey(absPath)]
  return { favorite: !!e?.favorite, tags: e?.tags ?? [], notes: e?.notes ?? '' }
}

async function moveFile(from: string, to: string): Promise<void> {
  try {
    await rename(from, to)
  } catch (err: any) {
    if (err?.code !== 'EXDEV') throw err
    await copyFile(from, to)
    await unlink(from)
  }
}

export type RetagChanges = { angle?: string; club?: string; player?: string | null }
export type RetagResult = { ok: true; renames: Array<{ from: string; to: string }> } | { ok: false; error: string }

/**
 * Change a clip's angle, club or player. These are part of the file name /
 * folder, so the file is renamed or moved. Club and player apply to every
 * angle of the same capture (FO + DL stay together); angle only to this clip.
 * A player change moves the swing to <Player>/<same date>/ with the next free
 * swing number there.
 */
export async function retagSwing(absPath: string, changes: RetagChanges): Promise<RetagResult> {
  if (!insideRoot(absPath)) return { ok: false, error: 'Only swings in your Swing Database can be renamed.' }
  if (!existsSync(absPath)) return { ok: false, error: 'That video is no longer there.' }
  const dir = dirname(absPath)
  const name = basename(absPath)
  const parsed = parseFileName(name)
  if (!parsed) return { ok: false, error: `“${name}” wasn't named by the app, so it can't be renamed automatically.` }
  if (relKey(absPath).toLowerCase().startsWith(TOUR_FOLDER.toLowerCase() + '/')) {
    return { ok: false, error: 'Tour Library swings keep their own names.' }
  }

  // The clips that move together: every angle of this capture
  const group: Array<{ path: string; p: ParsedName }> = [{ path: absPath, p: parsed }]
  const together = changes.club !== undefined || changes.player !== undefined
  if (parsed.kind === 'capture' && together) {
    try {
      for (const n of readdirSync(dir)) {
        if (n === name) continue
        const q = parseFileName(n)
        if (q && q.kind === 'capture' && q.number === parsed.number) group.push({ path: join(dir, n), p: q })
      }
    } catch { /* just this clip */ }
  }

  // Where they go
  const dateFolder = ISO_DAY.test(basename(dir)) ? basename(dir) : todayFolderName()
  let targetDir = dir
  if (changes.player !== undefined) {
    targetDir = join(swingRoot(), playerFolderName(changes.player), dateFolder)
  }
  const moving = targetDir.toLowerCase() !== dir.toLowerCase()
  if (moving) mkdirSync(targetDir, { recursive: true })
  const number = moving ? nextNumber(targetDir, parsed.kind) : parsed.number

  const plan = group.map(({ path, p }) => {
    const angle = path === absPath && changes.angle !== undefined ? changes.angle : p.angle
    const club = changes.club !== undefined ? changes.club : p.club
    const to = join(targetDir, buildFileName({ kind: p.kind, angle, number, club, ext: p.ext }))
    return { from: path, to, angle: normAngle(angle), club: normClub(club) }
  })

  const sources = new Set(plan.map((x) => x.from.toLowerCase()))
  const targets = new Set<string>()
  for (const x of plan) {
    const t = x.to.toLowerCase()
    if (targets.has(t)) return { ok: false, error: `Swing ${parsed.number} already has a ${x.angle || 'no-angle'} clip.` }
    targets.add(t)
    if (!sources.has(t) && existsSync(x.to)) {
      return {
        ok: false,
        error: x.from === absPath && changes.angle !== undefined && !moving
          ? `Swing ${parsed.number} already has a ${x.angle || 'no-angle'} clip.`
          : `${basename(x.to)} already exists in that folder.`
      }
    }
  }
  const work = plan.filter((x) => x.from !== x.to)
  if (!work.length) return { ok: true, renames: [] }

  // Two steps (via temporary names) so swapping FO ⇄ DL never collides; undo on failure
  const tmp = work.map((x, i) => ({ ...x, tmp: join(dirname(x.from), `.renaming-${Date.now()}-${i}${extname(x.from)}`) }))
  const doneTmp: typeof tmp = []
  const doneFinal: typeof tmp = []
  try {
    for (const x of tmp) { await moveFile(x.from, x.tmp); doneTmp.push(x) }
    for (const x of tmp) { await moveFile(x.tmp, x.to); doneFinal.push(x) }
  } catch (err: any) {
    for (const x of doneFinal) { try { await moveFile(x.to, x.tmp) } catch { /* ignore */ } }
    for (const x of doneTmp) { try { await moveFile(x.tmp, x.from) } catch { /* ignore */ } }
    const busy = err?.code === 'EBUSY' || err?.code === 'EPERM'
    log.warn('[swings] rename failed:', err?.message ?? err)
    return { ok: false, error: busy ? 'The video is in use (open in another program?). Close it and try again.' : `Couldn't rename: ${err?.message ?? err}` }
  }

  // Move the index entries along (favorites/tags/notes stay with the clip)
  try {
    const idx = await loadIndex()
    for (const x of work) {
      const oldKey = relKey(x.from)
      const entry = idx.swings[oldKey] ?? entryFromFacts(x.from)
      delete idx.swings[oldKey]
      idx.swings[relKey(x.to)] = {
        ...entry,
        date: dateFolder,
        angle: x.angle,
        club: x.club,
        number,
        player: changes.player !== undefined ? (playerFolderName(changes.player) === GUEST_FOLDER ? null : playerFolderName(changes.player)) : entry.player
      }
    }
    await saveIndex()
  } catch (err) {
    log.warn('[swings] index update after rename failed:', err)
  }

  // Tidy up an emptied date folder (and player folder) after a move
  if (moving) {
    for (const d of [dir, dirname(dir)]) {
      try { if (d !== swingRoot() && readdirSync(d).length === 0) rmdirSync(d) } catch { /* not empty */ }
    }
  }
  return { ok: true, renames: work.map((x) => ({ from: x.from, to: x.to })) }
}

/**
 * Rebuild / repair swing-index.json from the folders: adds files the index
 * doesn't know (moved or copied in Explorer), refreshes angle/club/player/date
 * from the names, and drops entries whose file is gone. Favorites, tags and
 * notes of files that are still there are kept.
 */
export async function rescanSwings(): Promise<{ total: number; added: number; removed: number }> {
  const idx = await loadIndex()
  const files = await walkVideos(true)
  const keep: Record<string, SwingEntry> = {}
  let added = 0
  for (const f of files) {
    const key = relKey(f.absPath)
    const facts = entryFromFacts(f.absPath)
    const prev = idx.swings[key]
    if (!prev) {
      added++
      keep[key] = { ...facts, date: facts.date, createdAt: new Date(f.mtimeMs).toISOString() }
      continue
    }
    keep[key] = prev.kind === 'tour'
      ? prev
      : { ...prev, player: facts.player, date: facts.date, angle: facts.angle, club: facts.club, number: facts.number }
  }
  const removed = Object.keys(idx.swings).filter((k) => !keep[k]).length
  idx.swings = keep
  await saveIndex()
  return { total: files.length, added, removed }
}

// ── IPC ──────────────────────────────────────────────────────────────────────

export function registerSwingStoreHandlers(): void {
  ipcMain.handle('swings:root-status', () => ({
    root: swingRoot(),
    chosen: isSwingRootChosen(),
    suggested: join(app.getPath('documents'), 'Sendaswing Swing Database')
  }))

  /** Use this folder (the suggested default, or one the user typed/picked). */
  ipcMain.handle('swings:set-root', (_e, dir: string) => {
    if (typeof dir !== 'string' || !dir.trim()) return null
    try {
      setSwingRoot(dir.trim())
      index = null
      return swingRoot()
    } catch (err) {
      log.error('[swings] could not use folder', dir, err)
      return null
    }
  })

  ipcMain.handle('swings:choose-root', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Choose where your Swing Database lives',
      defaultPath: isSwingRootChosen() ? swingRoot() : app.getPath('documents'),
      properties: ['openDirectory', 'createDirectory']
    })
    if (result.canceled || !result.filePaths[0]) return null
    setSwingRoot(result.filePaths[0])
    index = null
    return swingRoot()
  })

  ipcMain.handle('swings:open-root', async () => {
    mkdirSync(swingRoot(), { recursive: true })
    await shell.openPath(swingRoot())
  })

  ipcMain.handle('swings:list', () => listSwings())
  ipcMain.handle('swings:get', (_e, path: string) => (typeof path === 'string' ? getSwing(path) : null))
  ipcMain.handle('swings:update', (_e, path: string, patch: SwingPatch) =>
    typeof path === 'string' ? updateSwing(path, patch ?? {}) : { ok: false, error: 'bad path' })
  ipcMain.handle('swings:retag', (_e, path: string, changes: RetagChanges) =>
    typeof path === 'string' ? retagSwing(path, changes ?? {}) : { ok: false, error: 'bad path' })
  ipcMain.handle('swings:rescan', () => rescanSwings())

  /** The whole index (for My Swings / Home). */
  ipcMain.handle('swings:index', async () => {
    const idx = await loadIndex()
    return { root: swingRoot(), swings: idx.swings }
  })
}
