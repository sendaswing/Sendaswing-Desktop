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
 */
import { ipcMain } from 'electron'
import { existsSync, mkdirSync } from 'fs'
import { readFile, writeFile, rename } from 'fs/promises'
import { join } from 'path'
import log from 'electron-log/main'
import { swingRoot, playerFolderName, todayFolderName } from './swingStore'

const FILE = 'scorecard.json'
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
    for (const [club, metrics] of Object.entries(s.clubs ?? {})) {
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

async function writeJson(path: string, data: unknown): Promise<void> {
  const tmp = `${path}.tmp`
  await writeFile(tmp, JSON.stringify(data, null, 2), 'utf-8')
  await rename(tmp, path)
}

function emptyProfile(player: string | null): ProfileFile {
  return { version: 1, player, updatedAt: new Date().toISOString(), sessions: {}, learned: {} }
}

export function registerScorecardHandlers(): void {
  /** The golfer's personal scorecard + today's session (if one was started). */
  ipcMain.handle('scorecard:load', async (_e, player: string | null) => {
    const dir = playerDir(player)
    const date = todayFolderName()
    const profile = (await readJson<ProfileFile>(join(dir, FILE))) ?? emptyProfile(player ?? null)
    const session = await readJson<unknown>(join(dir, date, FILE))
    return { date, profile, session, profilePath: join(dir, FILE) }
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
  }) => {
    try {
      const date = typeof req?.date === 'string' && ISO_DAY.test(req.date) ? req.date : todayFolderName()
      const dir = playerDir(req.player)
      const dayDir = join(dir, date)
      if (!existsSync(dayDir)) mkdirSync(dayDir, { recursive: true })
      await writeJson(join(dayDir, FILE), req.session)

      const profile = (await readJson<ProfileFile>(join(dir, FILE))) ?? emptyProfile(req.player ?? null)
      profile.sessions ??= {}
      if (req.summary && req.summary.shots > 0) {
        profile.sessions[date] = { ...req.summary, updatedAt: new Date().toISOString() }
      } else {
        delete profile.sessions[date]
      }
      profile.learned = learnedFrom(profile.sessions)
      profile.updatedAt = new Date().toISOString()
      await writeJson(join(dir, FILE), profile)
      return { ok: true, profile }
    } catch (err: any) {
      log.warn('[scorecard] save failed:', err?.message ?? err)
      return { ok: false, error: String(err?.message ?? err) }
    }
  })
}
