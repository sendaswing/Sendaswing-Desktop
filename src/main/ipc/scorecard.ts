/**
 * Scorecard files in the Swing Database (Brendan, Nov 29 2026):
 *
 *   <DB>/<Player>/scorecard.json                 ← the golfer's personal scorecard:
 *                                                  what the app has learned about
 *                                                  their numbers, per club
 *   <DB>/<Player>/<YYYY-MM-DD>/scorecard.json    ← that day's session: every shot,
 *                                                  the grades, the mode
 *
 * Both are rewritten each time a shot is added while Scorecard is used.
 * The personal file keeps one running summary per session date (count, mean
 * and spread of each metric per club). The "learned" numbers are those session
 * summaries combined, so saving the same session again never double-counts.
 * Guest shots go to Guest/.
 *
 * No club (Brendan, Nov 30 2026): shots with no club picked (or OTHER) are
 * learned as one pool, NOCLUB — the golfer's overall pattern with no club
 * attached. That pool is kept OUT of the personal file above and saved on its
 * own beside the tagging index:
 *
 *   <DB>/scorecard-noclub.json                    ← every golfer's no-club
 *                                                  pattern, by player folder:
 *                                                  same sessions / learned shape
 *
 * The day's session file still lists every shot (club '' for no club).
 *
 * Engine v3 memory (Brendan, Nov 30 2026; D20):
 *
 *   <DB>/<Player>/scorecard-memory.json          ← what Target Grade v3 has
 *                                                  learned: per session date and
 *                                                  club (incl. NOCLUB) the target
 *                                                  learning numbers, the target
 *                                                  at the end of the session
 *                                                  (target tracking) and the
 *                                                  session's main pattern
 *                                                  ("clubface closed → left")
 *
 * One entry per date, replaced on every save, so nothing is counted twice.
 * The renderer builds the entry (SessionGrade.memory); main only stores it.
 */
import { ipcMain } from 'electron'
import { existsSync, mkdirSync } from 'fs'
import { readFile, writeFile, rename, readdir, unlink } from 'fs/promises'
import { join } from 'path'
import { hostname } from 'os'
import log from 'electron-log/main'
import { swingRoot, playerFolderName, todayFolderName } from './swingStore'
import { toClubKey, NO_CLUB } from '../../shared/clubs'
import { MODEL_VERSION, masterFileName } from '../../shared/scoringModel'

const FILE = 'scorecard.json'
/** Engine v3 memory, beside the personal scorecard */
const MEMORY_FILE = 'scorecard-memory.json'
/** Beside swing-index.json in the Swing Database root */
const NOCLUB_FILE = 'scorecard-noclub.json'
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

/** Running count / mean / sum of squared differences (Welford) for one metric. */
export interface Agg { n: number; mean: number; m2: number }
/** club → metric → Agg */
export type ClubAggs = Record<string, Record<string, Agg>>

export interface ProfileSession {
  shots: number
  /** Overall session grade when known */
  overall?: number
  clubs: ClubAggs
  updatedAt: string
}

export interface ProfileFile {
  version: 1
  player: string | null
  updatedAt: string
  /** date (YYYY-MM-DD) → that session's summary */
  sessions: Record<string, ProfileSession>
  /**
   * Everything combined, for reading the file by eye or from other tools:
   * club → metric → { n, mean, sd }. Recomputed from `sessions` on every save.
   */
  learned: Record<string, Record<string, { n: number; mean: number; sd: number }>>
}

function combine(a: Agg | undefined, b: Agg | undefined): Agg | undefined {
  if (!a || a.n === 0) return b
  if (!b || b.n === 0) return a
  const n = a.n + b.n
  const delta = b.mean - a.mean
  return { n, mean: a.mean + (delta * b.n) / n, m2: a.m2 + b.m2 + (delta * delta * a.n * b.n) / n }
}

function learnedFrom(sessions: Record<string, ProfileSession>): ProfileFile['learned'] {
  const total: ClubAggs = {}
  for (const s of Object.values(sessions)) {
    for (const [raw, metrics] of Object.entries(s.clubs ?? {})) {
      // Older sessions used names like "7 Iron"; fold them into the club key (7i)
      const club = toClubKey(raw) || raw
      total[club] ??= {}
      for (const [metric, agg] of Object.entries(metrics)) {
        const c = combine(total[club][metric], agg)
        if (c) total[club][metric] = c
      }
    }
  }
  const out: ProfileFile['learned'] = {}
  for (const [club, metrics] of Object.entries(total)) {
    out[club] = {}
    for (const [metric, a] of Object.entries(metrics)) {
      const sd = a.n > 1 ? Math.sqrt(a.m2 / (a.n - 1)) : 0
      out[club][metric] = { n: a.n, mean: Math.round(a.mean * 100) / 100, sd: Math.round(sd * 100) / 100 }
    }
  }
  return out
}

function playerDir(player: string | null | undefined): string {
  return join(swingRoot(), playerFolderName(player))
}

async function readJson<T>(path: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(path, 'utf-8')) as T
  } catch (err: any) {
    if (err?.code !== 'ENOENT') log.warn('[scorecard] could not read', path, err?.message ?? err)
    return null
  }
}

async function writeJson(path: string, data: unknown, compact = false): Promise<void> {
  const tmp = `${path}.tmp`
  await writeFile(tmp, compact ? JSON.stringify(data) : JSON.stringify(data, null, 2), 'utf-8')
  await rename(tmp, path)
}

interface MemoryFile {
  version: 1
  player: string | null
  updatedAt: string
  sessions: Record<string, unknown>
}

async function readMemory(dir: string, player: string | null): Promise<MemoryFile> {
  const f = await readJson<MemoryFile>(join(dir, MEMORY_FILE))
  return {
    version: 1,
    player,
    updatedAt: f?.updatedAt ?? new Date().toISOString(),
    sessions: f?.sessions && typeof f.sessions === 'object' ? f.sessions : {}
  }
}

function emptyProfile(player: string | null): ProfileFile {
  return { version: 1, player, updatedAt: new Date().toISOString(), sessions: {}, learned: {} }
}

/** <DB>/scorecard-noclub.json: player folder name → that golfer's no-club pattern */
interface NoClubFile {
  version: 1
  about: string
  updatedAt: string
  players: Record<string, ProfileFile>
}

function noClubPath(): string {
  return join(swingRoot(), NOCLUB_FILE)
}

async function readNoClub(): Promise<NoClubFile> {
  const f = await readJson<NoClubFile>(noClubPath())
  return {
    version: 1,
    about: 'Scorecard shots with no club picked (or OTHER), learned per golfer with no club attached. Written by SaS Desktop.',
    updatedAt: f?.updatedAt ?? new Date().toISOString(),
    players: f?.players && typeof f.players === 'object' ? f.players : {}
  }
}

/**
 * The master scorecard (Dec 1 2026): one entry per golfer per day built by the
 * engine (renderer lib/scorecard/v3/master.ts: every shot's numbers per club,
 * picked vs guessed, plus a log of every graded shot with its measured
 * numbers, grade, club guess, model and source — ~200 bytes a shot).
 *
 * Collect only (scoring model 3.1, Dec 5 2026): one file per model version,
 * <DB>/scorecard-master-<version>.json (shared/scoringModel.ts), so a new
 * version starts collecting fresh and the old file stays for study. Grading
 * never reads it (it uses the baseline shipped with the model), so it's no
 * longer sent to the renderer. Kept in memory here after the first read and
 * written compact (Scorecard audit #1). The pre-3.1 scorecard-master.json is
 * left as it was.
 */
interface MasterFile { version: 1; model: string; about: string; updatedAt: string; sessions: Record<string, unknown> }

function masterPath(): string {
  return join(swingRoot(), masterFileName(MODEL_VERSION))
}

let masterMem: { path: string; file: MasterFile } | null = null

async function readMaster(): Promise<MasterFile> {
  const path = masterPath()
  if (masterMem?.path === path) return masterMem.file
  const f = await readJson<MasterFile>(path)
  const file: MasterFile = {
    version: 1,
    model: MODEL_VERSION,
    about: `Every Scorecard shot on this PC graded with scoring model ${MODEL_VERSION}, per club, all golfers (Guest included), collected to tune the next model. One entry per golfer per day. Grading doesn't read it. Written by SaS Desktop.`,
    updatedAt: f?.updatedAt ?? new Date().toISOString(),
    sessions: f?.sessions && typeof f.sessions === 'object' ? f.sessions : {}
  }
  masterMem = { path, file }
  return file
}

async function writeMaster(file: MasterFile): Promise<void> {
  file.updatedAt = new Date().toISOString()
  try {
    await writeJson(masterPath(), file, true)
  } catch (err) {
    masterMem = null // read it fresh next time
    throw err
  }
}

/**
 * Each golfer's latest all-time rating (Dec 2 2026), for the login list:
 * <DB>/scorecard-ratings.json, keyed by player folder. The renderer works the
 * rating out (lib/scorecard/rating.ts, from every graded shot) whenever the
 * Scorecard is open for a golfer and saves the result here; main only stores it.
 */
const RATINGS_FILE = 'scorecard-ratings.json'
export interface SavedRating { name: string | null; overall?: number; provisional: boolean; shots: number; updatedAt: string }
interface RatingsFile { version: 1; about: string; updatedAt: string; players: Record<string, SavedRating> }

function ratingsPath(): string {
  return join(swingRoot(), RATINGS_FILE)
}

async function readRatings(): Promise<RatingsFile> {
  const f = await readJson<RatingsFile>(ratingsPath())
  return {
    version: 1,
    about: 'Each golfer\'s latest all-time Scorecard rating, for the login list. Rebuilt from the shots whenever the Scorecard runs. Written by SaS Desktop.',
    updatedAt: f?.updatedAt ?? new Date().toISOString(),
    players: f?.players && typeof f.players === 'object' ? f.players : {}
  }
}

let ratingsQueue: Promise<unknown> = Promise.resolve()
function saveRating(player: string | null, r: { overall?: number; provisional?: boolean; shots?: number }): Promise<void> {
  const run = ratingsQueue.then(async () => {
    const f = await readRatings()
    f.players[playerFolderName(player)] = {
      name: player,
      overall: typeof r.overall === 'number' && Number.isFinite(r.overall) ? Math.round(r.overall * 10) / 10 : undefined,
      provisional: !!r.provisional,
      shots: typeof r.shots === 'number' ? r.shots : 0,
      updatedAt: new Date().toISOString()
    }
    f.updatedAt = new Date().toISOString()
    await writeJson(ratingsPath(), f)
  })
  ratingsQueue = run.catch(() => {})
  return run
}

let masterQueue: Promise<unknown> = Promise.resolve()

/** This PC's name, so shots from several PCs can be told apart once masters are merged */
function pcName(): string {
  try { return hostname() } catch { return '' }
}

/** Replace one golfer-day entry (null = remove it). `keyOverride`: a guest session's own key (Guest|date|g<time>). */
function saveMaster(player: string | null, date: string, entry: unknown, keyOverride?: string): Promise<MasterFile> {
  const run = async (): Promise<MasterFile> => {
    const file = await readMaster()
    const key = keyOverride ?? `${playerFolderName(player)}|${date}`
    if (entry && typeof entry === 'object') file.sessions[key] = { ...(entry as object), pc: pcName() }
    else delete file.sessions[key]
    await writeMaster(file)
    return file
  }
  const p = masterQueue.then(run, run)
  masterQueue = p.catch(() => undefined)
  return p
}

/** One write at a time: every golfer shares this file */
let noClubQueue: Promise<unknown> = Promise.resolve()

/** Fold one session's no-club summary (or its removal) into the shared file. */
function saveNoClub(player: string | null, date: string, agg: Record<string, Agg> | undefined): Promise<ProfileFile> {
  const run = async (): Promise<ProfileFile> => {
    const file = await readNoClub()
    const key = playerFolderName(player)
    const prof = file.players[key] ?? emptyProfile(player ?? null)
    prof.sessions ??= {}
    const shots = agg ? Math.max(0, ...Object.values(agg).map((a) => a.n)) : 0
    if (agg && shots > 0) prof.sessions[date] = { shots, clubs: { [NO_CLUB]: agg }, updatedAt: new Date().toISOString() }
    else delete prof.sessions[date]
    prof.learned = learnedFrom(prof.sessions)
    prof.updatedAt = new Date().toISOString()
    file.players[key] = prof
    file.updatedAt = prof.updatedAt
    await writeJson(noClubPath(), file)
    return prof
  }
  const p = noClubQueue.then(run, run)
  noClubQueue = p.catch(() => undefined)
  return p
}

// ── Golfer moves (D23, Dec 2 2026; used by golferMove.ts) ────────────────────
//
// The day file (<Player>/<date>/scorecard.json) holds the shots. Everything else
// for that day (personal summary, memory, no-club pool, master entry) is built
// from those shots by the engine, so after a move the old golfer's entries are
// removed and the renderer regrades the day for the new golfer (and for the old
// one if shots are left), which writes fresh entries with the right golfer's
// targets. Nothing is merged by hand.

type DayFile = { player?: string | null; shots?: Array<{ id?: string; player?: string | null; at?: unknown } & Record<string, unknown>> } & Record<string, unknown>

/** Remove one golfer's summary / memory / no-club / master entries for a date. */
export async function removeScorecardDay(player: string | null, date: string): Promise<void> {
  const dir = playerDir(player)
  const profile = await readJson<ProfileFile>(join(dir, FILE))
  if (profile?.sessions?.[date]) {
    delete profile.sessions[date]
    profile.learned = learnedFrom(profile.sessions)
    profile.updatedAt = new Date().toISOString()
    await writeJson(join(dir, FILE), profile)
  }
  if (existsSync(join(dir, MEMORY_FILE))) {
    const memory = await readMemory(dir, player)
    if (memory.sessions[date]) {
      delete memory.sessions[date]
      memory.updatedAt = new Date().toISOString()
      await writeJson(join(dir, MEMORY_FILE), memory)
    }
  }
  if ((await readNoClub()).players[playerFolderName(player)]?.sessions?.[date]) await saveNoClub(player, date, undefined)
  if ((await readMaster()).sessions[`${playerFolderName(player)}|${date}`]) await saveMaster(player, date, null)
}

/**
 * Move Scorecard shots of one date from one golfer to another (all of them, or
 * only `ids`). The receiving day file keeps its own shots too (no duplicates by
 * id). Returns the golfer-days the renderer must regrade.
 */
export async function moveScorecardShots(
  from: string | null, to: string | null, date: string, ids?: Set<string>
): Promise<Array<{ player: string | null; date: string }>> {
  const srcFile = join(playerDir(from), date, FILE)
  const dstDir = join(playerDir(to), date)
  const dstFile = join(dstDir, FILE)
  const src = await readJson<DayFile>(srcFile)
  const regrade: Array<{ player: string | null; date: string }> = []
  const srcShots = Array.isArray(src?.shots) ? src!.shots : []
  const moving = srcShots.filter((s) => !ids || (s.id && ids.has(s.id)))
  // The day folder may already have been renamed to the new golfer, file and all:
  // then there's nothing left to move, only the old golfer's entries to remove
  if (!src) {
    await removeScorecardDay(from, date)
    if (existsSync(dstFile)) {
      const dst = await readJson<DayFile>(dstFile)
      if (dst) {
        dst.player = to
        dst.shots = (dst.shots ?? []).map((s) => ({ ...s, player: to }))
        await writeJson(dstFile, dst)
        regrade.push({ player: to, date })
      }
    }
    return regrade
  }
  if (!moving.length) return regrade

  const dst = (await readJson<DayFile>(dstFile)) ?? { ...src, shots: [] }
  const have = new Set((dst.shots ?? []).map((s) => s.id))
  dst.player = to
  dst.shots = [...(dst.shots ?? []), ...moving.filter((s) => !have.has(s.id)).map((s) => ({ ...s, player: to }))]
  dst.shots.sort((a, b) => String(a.at ?? '').localeCompare(String(b.at ?? '')))
  if (!existsSync(dstDir)) mkdirSync(dstDir, { recursive: true })
  await writeJson(dstFile, dst)
  regrade.push({ player: to, date })

  const left = srcShots.filter((s) => !moving.includes(s))
  await removeScorecardDay(from, date)
  if (left.length) {
    await writeJson(srcFile, { ...src, shots: left })
    regrade.push({ player: from, date })
  } else {
    try { await unlink(srcFile) } catch { /* ignore */ }
  }
  return regrade
}

/** A golfer's folder was renamed: re-key the shared files (no-club pool, master) and the player fields. */
export async function renameScorecardGolfer(oldName: string, newName: string): Promise<void> {
  const oldF = playerFolderName(oldName)
  const newF = playerFolderName(newName)
  const nc = await readNoClub()
  if (nc.players[oldF]) {
    nc.players[newF] = { ...nc.players[oldF], player: newName }
    if (oldF !== newF) delete nc.players[oldF]
    nc.updatedAt = new Date().toISOString()
    await writeJson(noClubPath(), nc)
  }
  const m = await readMaster()
  let changed = false
  for (const key of Object.keys(m.sessions)) {
    const [p, d] = key.split('|')
    if (p.toLowerCase() === oldF.toLowerCase()) {
      const v = m.sessions[key]
      delete m.sessions[key]
      m.sessions[`${newF}|${d}`] = v
      changed = true
    }
  }
  if (changed) await writeMaster(m)
  const rf = await readRatings()
  if (rf.players[oldF]) {
    rf.players[newF] = { ...rf.players[oldF], name: newName }
    if (oldF !== newF) delete rf.players[oldF]
    await writeJson(ratingsPath(), rf)
  }
  const dir = playerDir(newName)
  for (const f of [FILE, MEMORY_FILE]) {
    const doc = await readJson<{ player?: string | null }>(join(dir, f))
    if (doc) { doc.player = newName; await writeJson(join(dir, f), doc) }
  }
}

/** Most days of history sent to the Scorecard plot */
const HISTORY_MAX_DAYS = 400

export function registerScorecardHandlers(): void {
  /**
   * Shot history for the Scorecard plot: the shots in every earlier
   * <DB>/<Player>/<YYYY-MM-DD>/scorecard.json (today is the live session, so
   * it's left out), oldest first, up to HISTORY_MAX_DAYS days.
   */
  ipcMain.handle('scorecard:history', async (_e, player: string | null) => {
    const dir = playerDir(player)
    const today = todayFolderName()
    let names: string[] = []
    try {
      names = (await readdir(dir, { withFileTypes: true }))
        .filter((d) => d.isDirectory() && ISO_DAY.test(d.name) && d.name !== today)
        .map((d) => d.name)
        .sort()
        .slice(-HISTORY_MAX_DAYS)
    } catch (err: any) {
      if (err?.code !== 'ENOENT') log.warn('[scorecard] history: could not list', dir, err?.message ?? err)
      return []
    }
    const days: Array<{ date: string; shots: unknown[] }> = []
    for (const date of names) {
      const s = await readJson<{ shots?: unknown[] }>(join(dir, date, FILE))
      if (Array.isArray(s?.shots) && s!.shots.length) days.push({ date, shots: s!.shots })
    }
    return days
  })

  /**
   * One day's session for a golfer (Analyze footer: the shot hit with a saved
   * swing, graded the way the Scorecard grades that day) + their memory.
   */
  /** Every golfer's latest all-time rating, keyed by player folder (login list). */
  ipcMain.handle('scorecard:ratings', async () => (await readRatings()).players)
  ipcMain.handle('scorecard:save-rating', async (_e, player: string | null, r: unknown) => {
    if (!r || typeof r !== 'object') return false
    // Guests have no rating (v1.0.1): nothing about a guest is kept except the master learning
    if (!(typeof player === 'string' && player)) return true
    try { await saveRating(typeof player === 'string' && player ? player : null, r as { overall?: number }); return true } catch { return false }
  })

  ipcMain.handle('scorecard:day', async (_e, player: string | null, date: string) => {
    if (typeof date !== 'string' || !ISO_DAY.test(date)) return null
    const dir = playerDir(player)
    const session = await readJson<unknown>(join(dir, date, FILE))
    const memory = await readMemory(dir, player ?? null)
    return { date, session, memory }
  })

  /** The golfer's personal scorecard + today's session (if one was started). */
  ipcMain.handle('scorecard:load', async (_e, player: string | null) => {
    const dir = playerDir(player)
    const date = todayFolderName()
    // Guest (v1.0.1, Brendan): every guest session starts fresh; only the master learning is kept
    if (!player) {
      return { date, profile: emptyProfile(null), session: null, profilePath: '', noClub: emptyProfile(null), noClubPath: '', memory: { version: 1, player: null, updatedAt: new Date().toISOString(), sessions: {} } }
    }
    const profile = (await readJson<ProfileFile>(join(dir, FILE))) ?? emptyProfile(player ?? null)
    const session = await readJson<unknown>(join(dir, date, FILE))
    const noClub = (await readNoClub()).players[playerFolderName(player)] ?? emptyProfile(player ?? null)
    const memory = await readMemory(dir, player ?? null)
    return { date, profile, session, profilePath: join(dir, FILE), noClub, noClubPath: noClubPath(), memory }
  })

  /**
   * Save the session file and this session's summary into the personal file.
   * `session` is the whole session document (shots, grades); `summary` is the
   * per-club metric summary of its valid shots.
   */
  ipcMain.handle('scorecard:save', async (_e, req: {
    player: string | null
    date: string
    session: unknown
    summary: { shots: number; overall?: number; clubs: ClubAggs }
    /** Engine v3: this session's memory entry (null/absent = remove the date) */
    memory?: { pools?: Record<string, unknown> } | null
    /** Engine v3: this session's master scorecard entry (null = remove it) */
    master?: unknown
    /** Guest sessions: their own master key, Guest|YYYY-MM-DD|g<digits> */
    masterKey?: string
  }) => {
    try {
      const date = typeof req?.date === 'string' && ISO_DAY.test(req.date) ? req.date : todayFolderName()
      // Guest (v1.0.1, Brendan): save nothing but the master learning (every golfer's shots, used
      // to learn what each club does). No session file, no Guest profile, memory or rating.
      if (!req?.player) {
        const key = typeof req?.masterKey === 'string' && /^Guest\|\d{4}-\d{2}-\d{2}\|g\d{6,16}$/.test(req.masterKey) && req.masterKey.includes(`|${date}|`) ? req.masterKey : undefined
        if ('master' in (req ?? {})) await saveMaster(null, date, req.master, key)
        return { ok: true, profile: emptyProfile(null), noClub: emptyProfile(null), memory: undefined }
      }
      const dir = playerDir(req.player)
      const dayDir = join(dir, date)
      if (!existsSync(dayDir)) mkdirSync(dayDir, { recursive: true })
      await writeJson(join(dayDir, FILE), req.session)

      // No club goes to its own file; the personal file keeps the clubs
      const { [NO_CLUB]: noClubAgg, ...clubAggs } = req.summary?.clubs ?? {}
      const noClub = await saveNoClub(req.player ?? null, date, noClubAgg)
      const noClubShots = noClub.sessions[date]?.shots ?? 0

      const profile = (await readJson<ProfileFile>(join(dir, FILE))) ?? emptyProfile(req.player ?? null)
      profile.sessions ??= {}
      const clubShots = Math.max(0, (req.summary?.shots ?? 0) - noClubShots)
      if (req.summary && clubShots > 0 && Object.keys(clubAggs).length) {
        profile.sessions[date] = { ...req.summary, shots: clubShots, clubs: clubAggs, updatedAt: new Date().toISOString() }
      } else {
        delete profile.sessions[date]
      }
      profile.learned = learnedFrom(profile.sessions)
      profile.updatedAt = new Date().toISOString()
      await writeJson(join(dir, FILE), profile)

      // Engine v3 memory: replace this date's entry
      let memory: MemoryFile | undefined
      if ('memory' in (req ?? {})) {
        memory = await readMemory(dir, req.player ?? null)
        const entry = req.memory
        if (entry && typeof entry === 'object' && entry.pools && Object.keys(entry.pools).length) memory.sessions[date] = { ...entry, date }
        else delete memory.sessions[date]
        memory.updatedAt = new Date().toISOString()
        await writeJson(join(dir, MEMORY_FILE), memory)
      }
      // Master: collected only (never sent back: grading uses the shipped baseline)
      if ('master' in (req ?? {})) await saveMaster(req.player ?? null, date, req.master)
      return { ok: true, profile, noClub, memory }
    } catch (err: any) {
      log.warn('[scorecard] save failed:', err?.message ?? err)
      return { ok: false, error: String(err?.message ?? err) }
    }
  })
}
