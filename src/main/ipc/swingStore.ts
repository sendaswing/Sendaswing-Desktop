/**
 * The Swing Database: one folder the user picks (first launch or Settings),
 * organized so it makes sense in File Explorer without the app:
 *
 *   <Swing Database>\
 *     swing-index.json                 ← the app's index (tags, favorites, …)
 *     Brendan\
 *       2026-11-28\
 *         capture.FO.01.mp4            ← swing 1, face-on, no club tag yet
 *         capture.DL.01.mp4            ← same swing, down-the-line
 *         import.01.mp4                ← Quick Import (no club tag)
 *         DR-FO-01.mp4                 ← tagged with a club: <ClubKey>-<Angle>-NN
 *         DR-DL-01.mp4                   (NN counts that club's swings for the
 *         7i-FO-01.mp4                    day; FO + DL of one swing share it)
 *         52deg-DL-01.mp4              ← club keys come from shared/clubs.ts
 *     Guest\…                          ← no player picked
 *     Tour Library\                    ← Pro Library downloads, real names,
 *       Tiger Woods - FO - Driver - 2014.mp4   mirroring the Drive subfolders
 *
 * Once a swing has a club tag (at capture, at import, or later) it's named
 * <ClubKey>-<Angle>-NN, whatever made it (club keys: shared/clubs.ts, one
 * per badge; files from before Nov 30 2026 may still say Driver/FW/Hybrid/
 * Iron/Wedge/Putt; a rescan renames Driver → DR and Putt → PUTT). File
 * names carry the important facts (angle, number, club), so a lost or
 * damaged index can be rebuilt from the folders by a rescan; whether a tagged
 * swing was a capture or an import lives in the index. The index
 * (swing-index.json, plain text like V1's) holds what names can't: favorites,
 * tags, notes, the original name of an import, Drive ids of tour swings.
 */
import { ipcMain, app, dialog, shell } from 'electron'
import { existsSync, mkdirSync, readdirSync, rmdirSync } from 'fs'
import type { Dirent } from 'fs'
import { readFile, writeFile, rename, readdir, stat, copyFile, unlink } from 'fs/promises'
import { join, relative, sep, dirname, basename, extname, isAbsolute } from 'path'
import log from 'electron-log/main'
import { getRecordingsDir, isSwingRootChosen, setSwingRoot, isInsideAppFolder, warnAppFolder } from './settings'
import { clubFromText, clubKeyFromNamePart } from '../../shared/clubs'

export const TOUR_FOLDER = 'Tour Library'
/** Send a Swing lessons (SaS tab): <root>/Lessons/<golfer>/<date> #<id> <Tier>/. Not a golfer, never listed as swings. */
export const LESSONS_FOLDER = 'Lessons'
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
  return n && n.toLowerCase() !== TOUR_FOLDER.toLowerCase() && n.toLowerCase() !== LESSONS_FOLDER.toLowerCase() ? n : GUEST_FOLDER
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

/** Untagged: capture.FO.01.mp4, import.01.mp4 (older files may end .Driver.mp4) */
const NAME_RE = /^(capture|import)(?:\.(FO|DL|Other))?\.(\d+)(?:\.([A-Za-z]+))?\.([A-Za-z0-9]+)$/i
/**
 * Tagged with a club: 7i-FO-01.mp4, DR-DL-03.mp4, 52deg-01.mp4 (no angle).
 * The first part must be a club (shared/clubs.ts), so IMG-0001.mp4 isn't one.
 */
const TAGGED_RE = /^([A-Za-z0-9]+)(?:-(FO|DL|Other))?-(\d+)\.([A-Za-z0-9]+)$/i

export interface ParsedName {
  /** 'tagged' = <Club>-<Angle>-NN (capture or import; the index knows which) */
  kind: 'capture' | 'import' | 'tagged'
  angle: string
  number: number
  club: string
  /** The club as written in the name (Driver, 7I …) when it isn't the key */
  rawClub?: string
  ext: string
}

function normAngle(a?: string | null): string {
  const up = (a ?? '').toUpperCase()
  if (up === 'FO' || up === 'DL') return up
  return up === 'OTHER' ? 'Other' : ''
}

/** Club key for a name part or a requested tag: 7i, DR, 52deg (Driver → DR); '' if not a club. */
function normClub(c?: string | null): string {
  return clubKeyFromNamePart(c)
}

const pad = (n: number): string => String(Math.max(1, n)).padStart(2, '0')

/**
 * With a club: 7i-FO-01.mp4 (7i-01.mp4 with no angle), for captures and
 * imports alike. Without one: capture.FO.01.mp4 / import.03.mp4.
 */
export function buildFileName(o: { kind: 'capture' | 'import' | 'tagged'; angle?: string; number: number; club?: string; ext?: string }): string {
  const ext = (o.ext || 'mp4').replace(/^\./, '')
  const angle = normAngle(o.angle)
  const club = normClub(o.club)
  if (club) return `${[club, angle, pad(o.number)].filter(Boolean).join('-')}.${ext}`
  const parts: string[] = [o.kind === 'import' ? 'import' : 'capture']
  if (angle) parts.push(angle)
  parts.push(pad(o.number))
  return `${parts.join('.')}.${ext}`
}

export function parseFileName(name: string): ParsedName | null {
  const t = name.match(TAGGED_RE)
  const tagClub = t ? normClub(t[1]) : ''
  if (t && tagClub) {
    return { kind: 'tagged', club: tagClub, rawClub: t[1] !== tagClub ? t[1] : undefined, angle: normAngle(t[2]), number: parseInt(t[3], 10), ext: t[4] }
  }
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

/**
 * Next number in a folder: with a club, after that club's highest tagged
 * number (7i-…-03 → 4); without one, after the highest capture./import.
 * number of that kind.
 */
export function nextNumber(dir: string, kind: 'capture' | 'import', club = ''): number {
  const c = normClub(club)
  let max = 0
  try {
    for (const name of readdirSync(dir)) {
      const p = parseFileName(name)
      if (!p) continue
      if (c ? p.kind === 'tagged' && p.club === c : p.kind === kind) max = Math.max(max, p.number)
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

/** Path for the next import in today's folder (7i-FO-02.mp4 when it has a club). */
export function importPath(player: string | null | undefined, angle = '', club = ''): string {
  const dir = sessionDir(player)
  let n = nextNumber(dir, 'import', club)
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
  /**
   * Scorecard shots hit during this swing (Dec 1 2026): written when a
   * launch-monitor shot and a captured swing land close together in time
   * (renderer lib/scorecard/swingLink.ts). The shot itself lives in
   * <Player>/<date>/scorecard.json; this is just the pointer.
   */
  shots?: ShotLink[]
}

export interface ShotLink {
  id: string
  /** The Scorecard player folder the shot was saved under (null = Guest) */
  player: string | null
  /** YYYY-MM-DD of the scorecard.json holding the shot */
  date: string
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
    // A tagged name (7i-FO-01) doesn't say capture vs import: capture
    // unless the index says otherwise (see toRecord)
    kind: parsed ? (parsed.kind === 'tagged' ? 'capture' : parsed.kind) : 'other',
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
        if (depth === 0 && e.name.toLowerCase() === LESSONS_FOLDER.toLowerCase()) continue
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

/** "Rory - DL - 7 Iron.mp4" → 7i */
function clubInTourName(name: string): string {
  return clubFromText(name)
}

function toRecord(f: FoundFile, entry: SwingEntry | undefined): SwingRecord {
  const facts = factsFromPath(f.absPath, f.mtimeMs)
  return {
    ...facts,
    kind: facts.kind === 'capture' && entry?.kind === 'import' ? 'import' : facts.kind,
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

export interface SwingInfo {
  favorite: boolean
  tags: string[]
  notes: string
  /** For linking the swing to Scorecard shots (Analyze footer) */
  kind?: SwingKind
  player?: string | null
  date?: string
  createdAt?: string
  duration?: number
  shots: ShotLink[]
}

/** Index info for one file (Analyze's star + shot footer), or null if it's not in the Swing Database. */
export async function getSwing(absPath: string): Promise<SwingInfo | null> {
  if (!insideRoot(absPath)) return null
  const idx = await loadIndex()
  const e = idx.swings[relKey(absPath)]
  return {
    favorite: !!e?.favorite, tags: e?.tags ?? [], notes: e?.notes ?? '',
    kind: e?.kind, player: e?.player ?? null, date: e?.date, createdAt: e?.createdAt, duration: e?.duration,
    shots: Array.isArray(e?.shots) ? e!.shots : []
  }
}

/**
 * Tie Scorecard shots to the swing videos they were hit with (all angles of
 * one swing). Adds to what's there; the same shot is never added twice.
 */
export async function linkShot(paths: string[], link: ShotLink): Promise<{ ok: boolean; linked: number }> {
  if (!link || typeof link.id !== 'string' || typeof link.date !== 'string') return { ok: false, linked: 0 }
  const idx = await loadIndex()
  let linked = 0
  for (const p of paths) {
    if (typeof p !== 'string' || !insideRoot(p) || !existsSync(p)) continue
    const key = relKey(p)
    const entry = idx.swings[key] ?? entryFromFacts(p)
    const list = Array.isArray(entry.shots) ? entry.shots : []
    if (!list.some((x) => x.id === link.id)) list.push({ id: link.id, player: link.player ?? null, date: link.date })
    entry.shots = list
    idx.swings[key] = entry
    linked++
  }
  if (linked) await saveIndex()
  return { ok: linked > 0, linked }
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

  const idx0 = await loadIndex()
  /** capture or import, also for a tagged name (the index remembers) */
  const baseKind = (path: string, p: ParsedName): 'capture' | 'import' =>
    p.kind !== 'tagged' ? p.kind : idx0.swings[relKey(path)]?.kind === 'import' ? 'import' : 'capture'
  // An older name with the club at the end (capture.FO.01.Driver.mp4), or an
  // older club word (Driver-FO-01 → DR-FO-01), gets the current name, so it
  // moves as a whole swing too
  const legacyClub = (parsed.kind !== 'tagged' && !!parsed.club) || (parsed.kind === 'tagged' && !!parsed.rawClub)

  // The clips that move together: every angle of this swing
  const group: Array<{ path: string; p: ParsedName }> = [{ path: absPath, p: parsed }]
  const together = changes.club !== undefined || changes.player !== undefined || legacyClub
  const sameSwing = (q: ParsedName): boolean =>
    q.number === parsed.number &&
    (parsed.kind === 'tagged' ? q.kind === 'tagged' && q.club === parsed.club : q.kind === parsed.kind && parsed.kind === 'capture')
  if ((parsed.kind === 'capture' || parsed.kind === 'tagged') && together) {
    try {
      for (const n of readdirSync(dir)) {
        if (n === name) continue
        const q = parseFileName(n)
        if (q && sameSwing(q)) group.push({ path: join(dir, n), p: q })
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

  // Name style + number: with a club → <ClubKey>-<Angle>-NN, numbered within that
  // club for the day; without → capture./import. names again
  const newClub = normClub(changes.club !== undefined ? changes.club : parsed.club)
  const kind = baseKind(absPath, parsed)
  let number: number
  if (newClub) {
    number = !moving && parsed.kind === 'tagged' && parsed.club === newClub ? parsed.number : nextNumber(targetDir, kind, newClub)
  } else {
    number = !moving && parsed.kind === kind ? parsed.number : nextNumber(targetDir, kind)
  }

  const plan = group.map(({ path, p }) => {
    const angle = path === absPath && changes.angle !== undefined ? changes.angle : p.angle
    const to = join(targetDir, buildFileName({ kind, angle, number, club: newClub, ext: p.ext }))
    return { from: path, to, angle: normAngle(angle), club: newClub }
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
export async function rescanSwings(): Promise<{ total: number; added: number; removed: number; renamed: number }> {
  // Older names → current ones: club at the end (capture.FO.01.Driver.mp4 →
  // DR-FO-NN) and old club words (Driver-FO-01 → DR-FO-01, Putt- → PUTT-)
  let renamed = 0
  for (const f of await walkVideos(false)) {
    const p = parseFileName(basename(f.absPath))
    if (!p || !existsSync(f.absPath)) continue
    const old = p.kind === 'tagged' ? !!p.rawClub : !!p.club
    if (!old) continue
    const r = await retagSwing(f.absPath, {})
    if (r.ok) renamed += r.renames.length
  }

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
      : { ...prev, kind: prev.kind === 'import' ? 'import' : facts.kind, player: facts.player, date: facts.date, angle: facts.angle, club: facts.club, number: facts.number }
  }
  const removed = Object.keys(idx.swings).filter((k) => !keep[k]).length
  idx.swings = keep
  await saveIndex()
  return { total: files.length, added, removed, renamed }
}

// ── Golfer moves (D23, Dec 2 2026; used by golferMove.ts) ────────────────────

/** Index value for a golfer: null for Guest, else the folder name. */
export function indexPlayer(player: string | null | undefined): string | null {
  const f = playerFolderName(player)
  return f === GUEST_FOLDER ? null : f
}

/**
 * A folder was renamed/moved as a whole (`Mike/2026-12-02` → `Sarah/2026-12-02`,
 * or `Mike` → `Michael`): re-key every index entry under it and set its golfer.
 * Paths are relative to the root, forward slashes, no trailing slash.
 */
export async function moveIndexPrefix(fromRel: string, toRel: string, player: string | null): Promise<void> {
  const idx = await loadIndex()
  const from = fromRel.toLowerCase() + '/'
  const next: Record<string, SwingEntry> = {}
  let changed = false
  for (const [key, entry] of Object.entries(idx.swings)) {
    if (key.toLowerCase().startsWith(from)) {
      next[toRel + key.slice(fromRel.length)] = { ...entry, player: indexPlayer(player) }
      changed = true
    } else {
      next[key] = entry
    }
  }
  if (!changed) return
  idx.swings = next
  await saveIndex()
}

/** One file moved by hand (not through retagSwing): move its index entry along. */
export async function moveIndexEntry(fromAbs: string, toAbs: string, player: string | null): Promise<void> {
  const idx = await loadIndex()
  const entry = idx.swings[relKey(fromAbs)]
  if (!entry) return
  delete idx.swings[relKey(fromAbs)]
  idx.swings[relKey(toAbs)] = { ...entry, player: indexPlayer(player) }
  await saveIndex()
}

/**
 * Scorecard shots moved to another golfer: point the swing links at them there.
 * `date` null = every date (a golfer rename); `ids` = only these shots.
 */
export async function relinkShots(fromPlayer: string | null, toPlayer: string | null, date: string | null, ids?: Set<string>): Promise<void> {
  const idx = await loadIndex()
  const fromF = playerFolderName(fromPlayer).toLowerCase()
  const to = indexPlayer(toPlayer)
  let changed = false
  for (const entry of Object.values(idx.swings)) {
    for (const link of entry.shots ?? []) {
      if (playerFolderName(link.player).toLowerCase() !== fromF) continue
      if (date && link.date !== date) continue
      if (ids && !ids.has(link.id)) continue
      link.player = to
      changed = true
    }
  }
  if (changed) await saveIndex()
}

// ── IPC ──────────────────────────────────────────────────────────────────────

export function registerSwingStoreHandlers(): void {
  ipcMain.handle('swings:root-status', () => ({
    root: swingRoot(),
    chosen: isSwingRootChosen(),
    suggested: join(app.getPath('documents'), 'Sendaswing Swing Database')
  }))

  /** Use this folder (the suggested default, or one the user typed/picked). */
  ipcMain.handle('swings:set-root', async (_e, dir: string) => {
    if (typeof dir !== 'string' || !dir.trim()) return null
    if (isInsideAppFolder(dir.trim())) { await warnAppFolder(); return null }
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
    if (isInsideAppFolder(result.filePaths[0])) { await warnAppFolder(); return null }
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
  ipcMain.handle('swings:link-shot', (_e, paths: string[], link: ShotLink) =>
    Array.isArray(paths) ? linkShot(paths, link) : { ok: false, linked: 0 })

  /** The whole index (for My Swings / Home). */
  ipcMain.handle('swings:index', async () => {
    const idx = await loadIndex()
    return { root: swingRoot(), swings: idx.swings }
  })
}
