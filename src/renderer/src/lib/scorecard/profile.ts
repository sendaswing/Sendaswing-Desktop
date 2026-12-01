/**
 * Learning a golfer's numbers (the personal scorecard).
 *
 * For every club the golfer hits, each metric keeps a running count, mean and
 * spread (Welford). The saved file (main: ipc/scorecard.ts) holds one summary
 * per session date; "expected" numbers are those combined with the shots hit
 * so far today. Once a club has CALIBRATED_SHOTS shots its numbers count as
 * known, and every new shot is compared against them: the metrics furthest
 * from the golfer's usual get pointed out.
 *
 * Shots with no club (or OTHER) all go in one pool, NO_CLUB: the golfer's
 * overall pattern with no club attached. It's learned and compared the same
 * way, but saved in its own file (main: scorecard-noclub.json).
 */
import { METRIC_FIELDS, type Shot, type ShotMetrics } from './types'
import { NO_CLUB, isNoClub, toClubKey } from '../../../../shared/clubs'

/** The club key for a shot or saved summary (older data said "7 Iron"; now 7i). */
export function canonicalClub(club: string): string {
  return toClubKey(club) || club
}

/** Where a shot's numbers are learned: its club key, or NO_CLUB for no club / OTHER. */
export function poolKey(club: string | null | undefined): string {
  return isNoClub(club) ? NO_CLUB : canonicalClub(club!)
}

export interface Agg { n: number; mean: number; m2: number }
/** club → metric → Agg */
export type ClubAggs = Record<string, Record<string, Agg>>

export interface ProfileSession { shots: number; overall?: number; clubs: ClubAggs; updatedAt: string }
export interface ScorecardProfile {
  version: 1
  player: string | null
  updatedAt: string
  sessions: Record<string, ProfileSession>
  learned: Record<string, Record<string, { n: number; mean: number; sd: number }>>
}

/** Shots per club before its numbers count as known ("calibrated"). */
export const CALIBRATED_SHOTS = 3
/** How far (in spreads) a number must be from usual before it's pointed out. */
export const FLAG_Z = 1.5

/**
 * Smallest spread used when comparing, so a club with three near-identical
 * shots doesn't flag a 1-yard difference as huge.
 */
const MIN_SPREAD: Partial<Record<keyof ShotMetrics, number>> = {
  carry: 3, total: 3, offline: 4, height: 4,
  ballSpeed: 1.5, clubSpeed: 1.5, smashFactor: 0.02,
  launchAngle: 1, launchDirection: 1, spinRate: 200, spinAxis: 1.5,
  attackAngle: 1, clubPath: 1, faceAngle: 1, faceToPath: 1, dynamicLoft: 1.5, landingAngle: 1.5
}

/** Wording for "more" / "less" of each metric. */
const WORDS: Partial<Record<keyof ShotMetrics, [string, string]>> = {
  carry: ['longer', 'shorter'], total: ['longer', 'shorter'],
  offline: ['more right', 'more left'], launchDirection: ['more right', 'more left'], spinAxis: ['more right', 'more left'],
  clubPath: ['more in-to-out', 'more out-to-in'], faceAngle: ['more open', 'more closed'], faceToPath: ['more open', 'more closed']
}

export function addValue(a: Agg | undefined, x: number): Agg {
  const cur = a ?? { n: 0, mean: 0, m2: 0 }
  const n = cur.n + 1
  const delta = x - cur.mean
  const mean = cur.mean + delta / n
  return { n, mean, m2: cur.m2 + delta * (x - mean) }
}

export function combine(a: Agg | undefined, b: Agg | undefined): Agg | undefined {
  if (!a || a.n === 0) return b
  if (!b || b.n === 0) return a
  const n = a.n + b.n
  const delta = b.mean - a.mean
  return { n, mean: a.mean + (delta * b.n) / n, m2: a.m2 + b.m2 + (delta * delta * a.n * b.n) / n }
}

export function sdOf(a: Agg): number {
  return a.n > 1 ? Math.sqrt(a.m2 / (a.n - 1)) : 0
}

/** Per-club metric summary of these shots (skip the ids in `skip`, e.g. data errors). */
export function summarize(shots: Shot[], skip: Set<string> = new Set()): ClubAggs {
  const out: ClubAggs = {}
  for (const s of shots) {
    if (skip.has(s.id)) continue
    const club = (out[poolKey(s.club)] ??= {})
    for (const f of METRIC_FIELDS) {
      const v = s.metrics[f.key]
      if (typeof v === 'number' && Number.isFinite(v)) club[f.key] = addValue(club[f.key], v)
    }
  }
  return out
}

export function mergeAggs(...sets: ClubAggs[]): ClubAggs {
  const out: ClubAggs = {}
  for (const set of sets) {
    for (const [raw, metrics] of Object.entries(set)) {
      const club = poolKey(raw)
      out[club] ??= {}
      for (const [metric, agg] of Object.entries(metrics)) {
        const c = combine(out[club][metric], agg)
        if (c) out[club][metric] = c
      }
    }
  }
  return out
}

/** All saved sessions except `exceptDate` (today's is replaced by the live shots). */
export function savedAggs(profile: ScorecardProfile | null, exceptDate: string): ClubAggs {
  if (!profile) return {}
  return mergeAggs(...Object.entries(profile.sessions ?? {}).filter(([d]) => d !== exceptDate).map(([, s]) => s.clubs ?? {}))
}

/** How many shots of a club the golfer has (count of the most-filled metric). */
export function clubShotCount(aggs: ClubAggs, club: string): number {
  const m = aggs[poolKey(club)]
  if (!m) return 0
  return Math.max(0, ...Object.values(m).map((a) => a.n))
}

export interface Deviation {
  metric: keyof ShotMetrics
  label: string
  unit: string
  value: number
  usual: number
  /** Distance from usual in spreads (signed) */
  z: number
  text: string
}

function fmtNum(v: number, unit: string): string {
  const abs = Math.abs(v)
  const n = abs >= 100 ? Math.round(v).toString() : abs >= 10 ? v.toFixed(0) : abs >= 1 ? v.toFixed(1).replace(/\.0$/, '') : v.toFixed(2)
  return unit === '°' ? `${n}°` : unit ? `${n} ${unit}` : n
}

/**
 * The metrics on this shot furthest from the golfer's usual for that club,
 * biggest first. `baseline` should NOT include the shot itself. Empty until
 * the club is calibrated.
 */
export function deviations(shot: Shot, baseline: ClubAggs, limit = 3): Deviation[] {
  const metrics = baseline[poolKey(shot.club)]
  if (!metrics || clubShotCount(baseline, shot.club) < CALIBRATED_SHOTS) return []
  const out: Deviation[] = []
  for (const f of METRIC_FIELDS) {
    const v = shot.metrics[f.key]
    const a = metrics[f.key]
    if (typeof v !== 'number' || !a || a.n < CALIBRATED_SHOTS) continue
    const spread = Math.max(sdOf(a), MIN_SPREAD[f.key] ?? 0.0001)
    const z = (v - a.mean) / spread
    if (Math.abs(z) < FLAG_Z) continue
    const diff = v - a.mean
    const [more, less] = WORDS[f.key] ?? ['higher', 'lower']
    out.push({
      metric: f.key, label: f.label, unit: f.unit, value: v, usual: a.mean, z,
      text: `${f.label} ${fmtNum(Math.abs(diff), f.unit)} ${diff > 0 ? more : less} than your usual ${fmtNum(a.mean, f.unit)}`
    })
  }
  return out.sort((x, y) => Math.abs(y.z) - Math.abs(x.z)).slice(0, limit)
}

/** Expected numbers for a club, for the "Your numbers" table. */
export function expectedFor(aggs: ClubAggs, club: string): Array<{ key: keyof ShotMetrics; label: string; unit: string; mean: number; sd: number; n: number }> {
  const metrics = aggs[poolKey(club)] ?? {}
  return METRIC_FIELDS
    .filter((f) => metrics[f.key]?.n)
    .map((f) => ({ key: f.key, label: f.label, unit: f.unit, mean: metrics[f.key].mean, sd: sdOf(metrics[f.key]), n: metrics[f.key].n }))
}

export { fmtNum }
