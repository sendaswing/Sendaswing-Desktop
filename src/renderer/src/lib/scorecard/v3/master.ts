/**
 * The master scorecard (Brendan, Dec 1 2026): one file for the whole Swing
 * Database (<DB>/scorecard-master-<model>.json since 3.1), that quietly takes in EVERY graded shot
 * of EVERY golfer (Guest included). It learns what each club really does on
 * this PC's sims and what separates good shots from bad ones, so a golfer who
 * has never hit here starts from what everyone else taught it.
 *
 * Every shot counts the same (Dec 1 2026, Brendan: "I want all shots to
 * count"; no per-golfer cap): 2,000 of one golfer's shots weigh 2,000 times
 * one shot, so a newcomer's 20 shots barely move a club everyone has hit.
 *
 *  - Club picked: the shot counts fully for that club ("picked").
 *  - No club: the engine guesses the club (v3/clubGuess.ts) and the shot
 *    counts GUESS_WEIGHT of a shot for the guessed club ("guessed").
 *  - Per club, two kinds of numbers: ball speed / launch / spin / carry from
 *    every shot, and what to EXPECT (carry ratio, launch and spin vs ideal)
 *    from solid strikes only, so thin shots don't lower everyone's target.
 *  - Shot log: every shot's measured numbers (left/right ones golfer-relative,
 *    + = open side, so right- and left-handers pool) and its grade. The
 *    engine reads it to learn, per club, what good shots (GOOD_GRADE+) look
 *    like and how many points each number costs when it drifts from that
 *    (MasterProfile) — "what's costing you points" for any golfer.
 *
 * Nothing here is used until a club has MASTER_MIN_SHOTS shots; then club
 * guessing, the starting launch/spin a golfer is judged against, and the
 * cost-of-each-number read all come from the master. Expected DISTANCE only
 * takes MASTER_DISTANCE_SHARE of it: the golfer's own ball speed sets the
 * rest of their target.
 *
 * One entry per golfer per day (`<player>|<date>`), replaced on every save, so
 * a session is never counted twice. Later (D21) the same entries can be
 * uploaded to sendaswing.com and merged across PCs.
 *
 * Collect only (Dec 5 2026, Brendan: update the model in version releases
 * only). The engine no longer reads this file while grading: it reads the
 * baseline that ships with the model version (v3/baseline.ts), condensed from
 * a master at release time. Each version collects into its own file,
 * <DB>/scorecard-master-<version>.json (shared/scoringModel.ts). Every shot is
 * tagged with the model that graded it and where its numbers came from, and
 * numbers that can't be real are flagged (`x`) and kept out of what's learned.
 *
 * Pure TypeScript; main only stores the file.
 */
import { addValue, combine, type Agg } from '../profile'
import { idealFlight, idealLaunch, type TourRow } from '../physics/tourTable'
import { toOpenSide, type Hand } from '../physics/anatomy'
import type { ShotMetrics } from '../types'

/** Shots a club needs in the master (guessed ones count GUESS_WEIGHT) before the Scorecard uses it */
export const MASTER_MIN_SHOTS = 20
/** Share of the master's carry learning that goes into a golfer's expected distance */
export const MASTER_DISTANCE_SHARE = 0.2
/** A guessed-club shot counts this much of a picked one */
export const GUESS_WEIGHT = 0.35
/** Shots graded this or better are "good shots" */
export const GOOD_GRADE = 85

/** What one club's shots look like */
export interface MasterAggs {
  /** Every shot */
  ballSpeed?: Agg
  launch?: Agg
  spin?: Agg
  carry?: Agg
  /** Solid strikes only: carry ÷ the physics ideal at the shot's own ball speed */
  ratio?: Agg
  /** Solid strikes only: launch − ideal launch, spin ÷ ideal spin (at the shot's ball speed) */
  launchOff?: Agg
  spinRatio?: Agg
}

/**
 * One shot's measured numbers, short keys to keep the file small. Left/right
 * numbers are golfer-relative: + = open side (right for a right-hander).
 */
export interface MasterShotMetrics {
  /** ball speed, club speed (mph), smash */
  v?: number; cs?: number; sm?: number
  /** launch (°), launch − ideal (°), spin (rpm), spin ÷ ideal */
  la?: number; lo?: number; sp?: number; sr?: number
  /** carry (yd), offline (yd, + open side) */
  c?: number; off?: number
  /** start line (°), spin axis (°, + fade side), face (°, + open), face to path (°, + open), path (°, + in-to-out), attack (°) */
  ld?: number; ax?: number; fa?: number; ftp?: number; pa?: number; aa?: number
}

export interface MasterShot {
  id: string
  /** Club picked, or the club guessed */
  club: string
  /** Set when the club was guessed: how sure (0–1) */
  guess?: number
  /** Looked like a club change from the shot before */
  switched?: boolean
  /** Grade on the day (0–100) */
  grade: number
  m: MasterShotMetrics
  /** Scoring model that graded it (Dec 5 2026) */
  v?: string
  /** Where the numbers came from: screen-scan, launch-monitor, import, manual */
  src?: string
  /** Numbers that can't be real (implausible()): kept for study, left out of what's learned */
  x?: string[]
  /**
   * Every number the shot came with, as measured/read (standard names + units,
   * shared/launchMonitor.ts; Dec 7 2026), so a later model can learn from the
   * ones 3.1 doesn't use yet (Trackman's full list). Nothing about the source.
   */
  n?: ShotMetrics
}

/** Older entries (Dec 1 2026, first build) logged guesses on their own */
export interface MasterGuess {
  id: string
  guess: string
  conf: number
  switched?: boolean
  v?: number
  launch?: number
  spin?: number
  carry?: number
}

export interface MasterSession {
  player: string | null
  date: string
  hand: 'R' | 'L'
  updatedAt: string
  /** Scoring model of the app that wrote it (Dec 5 2026) */
  model?: string
  /** This PC's name (added by main) */
  pc?: string
  /** Club key → picked (club selected) and guessed (no club) numbers */
  clubs: Record<string, { picked?: MasterAggs; guessed?: MasterAggs }>
  /** Every graded shot */
  shots?: MasterShot[]
  guesses?: MasterGuess[]
}

export interface MasterFile {
  version: 1
  /** Scoring model this file collected for */
  model?: string
  updatedAt: string
  /** `<player folder or Guest>|<YYYY-MM-DD>` → that session */
  sessions: Record<string, MasterSession>
}

/** The numbers "what's costing you points" looks at, grouped so one cause isn't counted twice */
export type CostKey = 'sm' | 'fa' | 'ld' | 'ftp' | 'ax' | 'pa' | 'lo' | 'sr' | 'aa'
export const COST_KEYS: CostKey[] = ['sm', 'fa', 'ld', 'ftp', 'ax', 'pa', 'lo', 'sr', 'aa']
/** Smallest spread used, so a tight set of good shots doesn't make tiny misses look huge */
export const COST_MIN_SD: Record<CostKey, number> = { sm: 0.02, fa: 1, ld: 1, ftp: 1, ax: 2, pa: 1.5, lo: 1.5, sr: 0.08, aa: 1 }

/** How good shots look on one number, and what drifting from it costs */
export interface MetricProfile {
  /** Mean and spread of good shots */
  goodMean: number
  goodSd: number
  /** Points lost per spread-width away from good shots, learned from every shot */
  slope: number
  /** How far good shots themselves sit from their mean (spread-widths) */
  goodZ: number
  /** Shots (weighted) behind it */
  n: number
}

export interface MasterProfile {
  shots: number
  good: number
  golfers: number
  metrics: Partial<Record<CostKey, MetricProfile>>
}

/** All sessions added up (except the one being graded) */
export interface MasterTotals {
  clubs: Record<string, { picked: MasterAggs; guessed: MasterAggs }>
  /** Distinct golfers (Guest counts as one) and shots */
  golfers: number
  shots: number
  /** What good shots look like with this club, once it has MASTER_MIN_SHOTS (memoized) */
  profile: (club: string) => MasterProfile | undefined
}

export function masterKey(player: string | null | undefined, date: string): string {
  return `${player || 'Guest'}|${date}`
}

export function asMasterFile(x: unknown): MasterFile | null {
  const m = x as MasterFile | null
  if (!m || typeof m !== 'object' || !m.sessions || typeof m.sessions !== 'object') return null
  return m
}

const KEYS: Array<keyof MasterAggs> = ['ballSpeed', 'launch', 'spin', 'carry', 'ratio', 'launchOff', 'spinRatio']

function addAggs(a: MasterAggs, b: MasterAggs | undefined): MasterAggs {
  if (!b) return a
  const out: MasterAggs = { ...a }
  for (const k of KEYS) out[k] = combine(out[k], b[k])
  return out
}

const r = (x: number, d: number): number => Math.round(x * 10 ** d) / 10 ** d

/**
 * A shot's numbers as the master keeps them: measured values only (never the
 * Scorecard's * fill-ins), left/right made golfer-relative. `row` = the club
 * picked or guessed (for launch/spin vs ideal).
 */
export function masterMetrics(raw: ShotMetrics, row: TourRow | null | undefined, hand: Hand): MasterShotMetrics {
  const o: MasterShotMetrics = {}
  const side = (x: number | undefined): number | undefined => (x === undefined ? undefined : r(toOpenSide(x, hand), 1))
  if (raw.ballSpeed !== undefined) o.v = r(raw.ballSpeed, 1)
  if (raw.clubSpeed !== undefined) o.cs = r(raw.clubSpeed, 1)
  const sm = raw.smashFactor ?? (raw.ballSpeed !== undefined && raw.clubSpeed ? raw.ballSpeed / raw.clubSpeed : undefined)
  if (sm !== undefined && Number.isFinite(sm)) o.sm = r(sm, 3)
  if (raw.launchAngle !== undefined) o.la = r(raw.launchAngle, 1)
  if (raw.spinRate !== undefined) o.sp = Math.round(raw.spinRate)
  if (row && raw.ballSpeed !== undefined) {
    const ideal = idealLaunch(row, raw.ballSpeed)
    if (raw.launchAngle !== undefined) o.lo = r(raw.launchAngle - ideal.launch, 1)
    if (raw.spinRate !== undefined && ideal.spin > 0) o.sr = r(raw.spinRate / ideal.spin, 3)
  }
  if (raw.carry !== undefined) o.c = r(raw.carry, 1)
  o.off = side(raw.offline)
  o.ld = side(raw.launchDirection)
  o.ax = side(raw.spinAxis)
  o.fa = side(raw.faceAngle)
  o.ftp = side(raw.faceToPath)
  o.pa = side(raw.clubPath)
  if (raw.attackAngle !== undefined) o.aa = r(raw.attackAngle, 1)
  for (const k of Object.keys(o) as Array<keyof MasterShotMetrics>) if (o[k] === undefined) delete o[k]
  return o
}

// ── Numbers that can't be real (Dec 5 2026, first pass) ─────────────────────
//
// Brendan's notes (Scorecard audit #6): block extreme ball speeds; launch
// monitors sometimes throw crazy spin, but a driver can knuckle to a few hundred
// rpm or pass 7k on a big slice, so no driver spin is tossed under ~10k; low iron
// spin (2k) is watched, not tossed; some golfers spin wedges past 10k; speed
// drives spin, so spin is judged with ball speed. A flagged shot is still graded
// as usual; it's only kept out of what the master learns. Tune at the next release.

export const PLAUSIBLE = {
  ballSpeed: [20, 200] as const,
  launch: [-10, 60] as const,
  /** Driver: spin over this is a misread */
  driverSpinMax: 10000,
  /** Other clubs: spin over this, or over spinPerMph × ball speed, is a misread */
  spinMax: 15000,
  spinPerMph: 200,
  /** Carry under this share of the ball speed (yd per mph): a misread, not a top (a top at 89 mph still carries 14 yd) */
  minCarryPerMph: 0.1,
  /** Carry over this share of what the ball speed carries with the club's ideal launch + spin */
  maxCarryShare: 1.3,
  /**
   * Carry ÷ hang time = the ball's average speed downrange. Real flights average
   * about 45–60% of the launch's horizontal speed (drag); outside these shares the
   * carry and hang time can't both be right (Dec 7 2026)
   */
  hangShare: [0.2, 0.9] as const,
  landing: [0, 85] as const
}

/**
 * Does the carry fit the hang time? true / false, or undefined when the shot
 * doesn't have ball speed, carry and hang time.
 */
export function carryFitsHangTime(m: ShotMetrics): boolean | undefined {
  if (m.carry === undefined || m.hangTime === undefined || m.ballSpeed === undefined || m.hangTime <= 0 || m.ballSpeed <= 0) return undefined
  const launchCos = Math.cos(((m.launchAngle ?? 15) * Math.PI) / 180)
  const across = m.ballSpeed * 0.488889 * launchCos // yd/s downrange at launch
  const share = m.carry / m.hangTime / across
  return share >= PLAUSIBLE.hangShare[0] && share <= PLAUSIBLE.hangShare[1]
}

/** Which of a shot's measured numbers can't be real (empty = all fine). `row` = the club picked or guessed. */
export function implausible(raw: ShotMetrics, row: TourRow | null | undefined, club?: string): string[] {
  const out: string[] = []
  const v = raw.ballSpeed
  if (v !== undefined && (v < PLAUSIBLE.ballSpeed[0] || v > PLAUSIBLE.ballSpeed[1])) out.push('ballSpeed')
  if (raw.launchAngle !== undefined && (raw.launchAngle < PLAUSIBLE.launch[0] || raw.launchAngle > PLAUSIBLE.launch[1])) out.push('launch')
  if (raw.spinRate !== undefined) {
    const max = club === 'DR' ? PLAUSIBLE.driverSpinMax : Math.min(PLAUSIBLE.spinMax, v !== undefined ? Math.max(4000, v * PLAUSIBLE.spinPerMph) : PLAUSIBLE.spinMax)
    if (raw.spinRate < 0 || raw.spinRate > max) out.push('spin')
  }
  if (raw.carry !== undefined && v !== undefined && !out.includes('ballSpeed')) {
    if (raw.carry < v * PLAUSIBLE.minCarryPerMph) out.push('carry')
    else if (row && raw.carry > idealFlight(row, v).carry * PLAUSIBLE.maxCarryShare) out.push('carry')
    else if (carryFitsHangTime(raw) === false) out.push('carry')
  }
  if (raw.landingAngle !== undefined && (raw.landingAngle < PLAUSIBLE.landing[0] || raw.landingAngle > PLAUSIBLE.landing[1])) out.push('landingAngle')
  return out
}

// ── Profiles: what good shots look like, and what each number costs ─────────

interface Logged { key: string; golfer: string; s: MasterShot }
interface ShotIndex { byClub: Map<string, Logged[]> }
const indexCache = new WeakMap<MasterFile, ShotIndex>()

function shotIndex(file: MasterFile): ShotIndex {
  let ix = indexCache.get(file)
  if (ix) return ix
  ix = { byClub: new Map() }
  for (const [key, s] of Object.entries(file.sessions)) {
    for (const sh of s?.shots ?? []) {
      if (!sh || typeof sh.grade !== 'number' || !sh.club || !sh.m || sh.x?.length) continue
      const list = ix.byClub.get(sh.club) ?? []
      list.push({ key, golfer: s.player || 'Guest', s: sh })
      ix.byClub.set(sh.club, list)
    }
  }
  indexCache.set(file, ix)
  return ix
}

/** Spread-widths away from good shots (smash only counts below good: a better strike is never a cost) */
export function costZ(k: CostKey, x: number, p: MetricProfile): number {
  const d = (x - p.goodMean) / p.goodSd
  return k === 'sm' ? Math.max(0, -d) : Math.abs(d)
}

function buildProfile(list: Logged[], exceptKey: string | undefined): MasterProfile | undefined {
  const rows = list.filter((x) => x.key !== exceptKey)
  const w = (x: Logged): number => (x.s.guess !== undefined ? GUESS_WEIGHT : 1)
  const shots = rows.reduce((a, x) => a + w(x), 0)
  if (shots < MASTER_MIN_SHOTS) return undefined
  const good = rows.filter((x) => x.s.grade >= GOOD_GRADE)
  const out: MasterProfile = {
    shots,
    good: good.reduce((a, x) => a + w(x), 0),
    golfers: new Set(rows.map((x) => x.golfer)).size,
    metrics: {}
  }
  for (const k of COST_KEYS) {
    const have = rows.filter((x) => x.s.m[k] !== undefined)
    const n = have.reduce((a, x) => a + w(x), 0)
    const g = have.filter((x) => x.s.grade >= GOOD_GRADE)
    const gn = g.reduce((a, x) => a + w(x), 0)
    if (n < MASTER_MIN_SHOTS || gn < 5) continue
    const goodMean = g.reduce((a, x) => a + w(x) * x.s.m[k]!, 0) / gn
    const goodVar = g.reduce((a, x) => a + w(x) * (x.s.m[k]! - goodMean) ** 2, 0) / gn
    const p: MetricProfile = { goodMean, goodSd: Math.max(COST_MIN_SD[k], Math.sqrt(goodVar)), slope: 0, goodZ: 0, n }
    // Grade vs distance from good shots, every shot (weighted least squares)
    let sw = 0, sz = 0, sg = 0
    for (const x of have) { const z = costZ(k, x.s.m[k]!, p); sw += w(x); sz += w(x) * z; sg += w(x) * x.s.grade }
    const zb = sz / sw, gb = sg / sw
    let num = 0, den = 0
    for (const x of have) { const z = costZ(k, x.s.m[k]!, p) - zb; num += w(x) * z * (x.s.grade - gb); den += w(x) * z * z }
    if (den <= 1e-9) continue
    p.slope = -num / den
    p.goodZ = g.reduce((a, x) => a + w(x) * costZ(k, x.s.m[k]!, p), 0) / gn
    if (p.slope > 0.5) out.metrics[k] = p
  }
  return out
}

// ── Totals ──────────────────────────────────────────────────────────────────

const totalsCache = new WeakMap<MasterFile, Map<string, MasterTotals>>()

/** Totals of every session except `exceptKey` (the one being graded). Every shot counts the same. */
export function masterTotals(file: MasterFile | null | undefined, exceptKey?: string): MasterTotals {
  const profiles = new Map<string, MasterProfile | undefined>()
  const empty: MasterTotals = { clubs: {}, golfers: 0, shots: 0, profile: () => undefined }
  if (!file) return empty
  const byKey = totalsCache.get(file) ?? new Map<string, MasterTotals>()
  totalsCache.set(file, byKey)
  const cached = byKey.get(exceptKey ?? '')
  if (cached) return cached
  const out: MasterTotals = {
    clubs: {},
    golfers: 0,
    shots: 0,
    profile: (club) => {
      if (!profiles.has(club)) profiles.set(club, buildProfile(shotIndex(file).byClub.get(club) ?? [], exceptKey))
      return profiles.get(club)
    }
  }
  const golfers = new Set<string>()
  for (const [key, s] of Object.entries(file.sessions)) {
    if (key === exceptKey || !s?.clubs) continue
    golfers.add(s.player || 'Guest')
    for (const [club, c] of Object.entries(s.clubs)) {
      const t = out.clubs[club] ?? { picked: {}, guessed: {} }
      t.picked = addAggs(t.picked, c.picked)
      t.guessed = addAggs(t.guessed, c.guessed)
      out.clubs[club] = t
      out.shots += (c.picked?.ballSpeed?.n ?? 0) + (c.guessed?.ballSpeed?.n ?? 0)
    }
  }
  out.golfers = golfers.size
  byKey.set(exceptKey ?? '', out)
  return out
}

/** One club's numbers, picked + (down-weighted) guessed. `n` = weighted shots. */
export function masterFor(t: MasterTotals | null | undefined, club: string): { aggs: MasterAggs; n: number } {
  const c = t?.clubs[club]
  if (!c) return { aggs: {}, n: 0 }
  const scale = (a: Agg | undefined): Agg | undefined => (a && a.n ? { n: a.n * GUESS_WEIGHT, mean: a.mean, m2: a.m2 * GUESS_WEIGHT } : undefined)
  const aggs: MasterAggs = {}
  for (const k of KEYS) aggs[k] = combine(c.picked[k], scale(c.guessed[k]))
  return { aggs, n: aggs.ballSpeed?.n ?? 0 }
}

/** The club's master numbers once it has MASTER_MIN_SHOTS, else nothing */
export function masterReady(t: MasterTotals | null | undefined, club: string): MasterAggs | undefined {
  const x = masterFor(t, club)
  return x.n >= MASTER_MIN_SHOTS ? x.aggs : undefined
}

/** Builds one session's entry while the engine grades it */
export class MasterBuilder {
  private clubs: MasterSession['clubs'] = {}
  private shots: MasterShot[] = []
  add(club: string, kind: 'picked' | 'guessed', v: Partial<Record<keyof MasterAggs, number>>): void {
    const c = this.clubs[club] ?? {}
    const a: MasterAggs = { ...(c[kind] ?? {}) }
    for (const k of KEYS) {
      const x = v[k]
      if (typeof x === 'number' && Number.isFinite(x)) a[k] = addValue(a[k], x)
    }
    c[kind] = a
    this.clubs[club] = c
  }
  shot(s: MasterShot): void {
    this.shots.push(s)
  }
  build(player: string | null, date: string, hand: 'R' | 'L', model?: string): MasterSession {
    return { player, date, hand, updatedAt: new Date().toISOString(), ...(model ? { model } : {}), clubs: this.clubs, shots: this.shots }
  }
}
