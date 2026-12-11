/**
 * Target Grade v3 (Brendan, Nov 30 2026; decision D20).
 *
 * The engine READS each shot (the sim's numbers are never changed), works out
 * the shot's TARGET — the carry a perfect 100 shot would have had — and grades
 * the real shot against it on a fixed scale.
 *
 * Target
 *  - Club picked: what the golfer's USUAL ball speed with that club carries
 *    with the club's ideal launch and spin (physics), × the golfer's learned
 *    carry ratio. Learns fast: the ratio starts at 1 (physics / tour table)
 *    and fades fast as the golfer's own shots come in (V3_TUNING.learnFade). Earlier
 *    sessions (memory) and today's earlier shots both count; each shot is
 *    graded against the target as it stood when it was hit. A thin strike
 *    doesn't lower its own target: the usual ball speed sets it.
 *  - No club: what the shot's OWN ball speed, launch and spin carry straight
 *    (physics, look-alike club's carry fit), × the golfer's learned no-club
 *    ratio. Offline target 0.
 *  - Learned only from shots fit to learn from: real (not filled-in) carry,
 *    within ±20% of the physics target, and no poor strike.
 *  - Baseline (v3/baseline.ts: everyone's shots, condensed from the master at
 *    release time and frozen for the model version): once a club has 20 shots
 *    there, the starting carry ratio takes MASTER_DISTANCE_SHARE (20%) of
 *    everyone's (the golfer's own ball speed sets the rest), launch/spin start
 *    from everyone's usual instead of the tour ideal, and each club's summary
 *    names the numbers costing the most points vs good shots there. Before
 *    3.1 (Dec 5 2026) this read the live master; now the master only collects.
 *  - Grades are history (3.1): a shot that already has its grade saved
 *    (Shot.graded, v3/frozen.ts) keeps it; only its learning is redone.
 *
 * Grade (scale fixed for everyone — learning never makes it easier)
 *  - Shot: 70% accuracy to the target + 30% strike/flight (Golf Skill
 *    Rating v2's zones and strike; flight is v3's landing-angle window,
 *    V3_TUNING.flight*, not graded with no club). Missing strike/flight data
 *    isn't scored as 0: its share goes back to accuracy. The
 *    accuracy zone is tilted: long misses lean left for a right-hander (mirror
 *    for a lefty, birdies-unity's miss tilt).
 *  - Club / no club: average of its shot grades (Test mode: downside-weighted);
 *    Live mode also shows a running grade. Overall: club groups weighted as v2.
 *
 * Also per shot: missing numbers filled in (shown with *), expected roll
 * (supplementary, never graded), and what caused the miss (v3/diagnose.ts).
 * Per club and per session: a summary and the main pattern behind the
 * low-scoring shots, plus target tracking over time. What this session adds
 * to memory comes back in SessionGrade.memory for the store to save.
 */
import type {
  ClubCost, ClubSessionGrade, ScoringEngine, SessionGrade, SessionOptions, SessionPattern, Shot, ShotDiagnosis, ShotGrade, ShotMetrics, ShotScore
} from '../types'
import { CLUBS, NO_CLUB, clubLabel, isNoClub, sortClubs, toClubKey } from '../../../../../shared/clubs'
import { GROUP_WEIGHTS, TUNING as V2, flightPoints, specFor, strikePoints, type ClubSpec, type Group } from './golfSkillRating'
import { TOUR_TABLE, idealFlight, idealLaunch, tourRow, type TourRow } from '../physics/tourTable'
import { missTilt, toOpenSide, type Hand } from '../physics/anatomy'
import { fillIn } from '../v3/fillIn'
import { guessClubs, GUESS_CLUBS, type OwnClub } from '../v3/clubGuess'
import {
  MASTER_DISTANCE_SHARE, MasterBuilder, carryFitsHangTime, costZ, implausible, masterMetrics, masterReady,
  type CostKey, type MasterShotMetrics, type MasterTotals
} from '../v3/master'
import { asBaseline, baselineTotals } from '../v3/baseline'
import { frozenFor, frozenShotGrade } from '../v3/frozen'
import { MODEL_VERSION } from '../../../../../shared/scoringModel'
import { METRIC_KEYS } from '../../../../../shared/launchMonitor'

import { DIAG_TUNING, diagnoseShot, sessionPattern } from '../v3/diagnose'
import {
  addValue, asMemory, combine, priorFor, recurring, targetTrack, type Agg, type PoolMemory, type SessionMemory
} from '../v3/memory'

/** Every number the shot came with, rounded for the master (Dec 7 2026) */
function allNumbers(m: ShotMetrics): ShotMetrics {
  const out: ShotMetrics = {}
  for (const k of METRIC_KEYS) {
    const v = m[k]
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.round(v * 100) / 100
  }
  return out
}

export const V3_TUNING = {
  /**
   * Prior weight of the starting target (tour physics or the master
   * scorecard), in shots. It FADES as shots come in (learnK ÷ (1 + n ÷
   * learnFade)). Dec 1 2026 (Brendan: "once a club has 3 shots it builds off
   * history, learn fast"): 1 shot moves it ~57% of the way, 2 ~80%,
   * 3 ~89%, 5 ~95%. Was 3 / 2 (3 shots ~70%).
   */
  learnK: 1.5,
  learnFade: 1,
  /** Shots whose carry is outside this share of the physics target aren't learned from */
  learnWindow: [0.8, 1.2] as const,
  /** …nor shots under this share of the club's optimal smash */
  learnMinStrike: 0.93,
  /** Shots before a grade is final rather than provisional */
  provisionalUnder: 5,
  /**
   * Flight (Dec 1 2026, replaces v2's 10 points per degree under a fixed
   * minimum, which one worked-out landing angle could swing by 30 points).
   * Landing angle vs the club's ideal at the golfer's usual speed (physics):
   * full points within the window, then a gentle slope. Not graded for
   * no-club shots (warm-ups, club switching: no fair ideal to judge against).
   * A worked-out (*) landing angle counts half.
   */
  flightWindow: [-5, 6] as const,
  flightPerDeg: 3,
  flightEstimatedWeight: 0.5,
  /**
   * Shots from earlier sessions after which a club's launch and spin are the
   * golfer's own (equipment: a muscleback spins more than a game-improvement
   * iron) and no longer listed as costing points vs everyone's good shots.
   */
  ownLaunchKnown: 3,
  /**
   * Smash that can't be real (Dec 3 2026, Brendan: "a high smash never cancels
   * a shot unless it's physically impossible"). A hot cavity back can beat the
   * club's tour-optimal smash by a lot (9i at 1.37–1.43 at GLGC), so only a
   * smash this far over optimal, or over the absolute cap, counts as a misread.
   * Even then the SHOT stays: club speed and smash are dropped and it's graded
   * on the ball (carry, line, flight). Was: optimal + 0.06 threw the shot out.
   */
  smashImpossibleOver: 0.22,
  smashImpossibleCap: 1.6,
  /**
   * Where a club's targets START before the golfer has shots with it (Dec 4
   * 2026, Brendan: "starting targets closer to an 18 handicap than a PGA or
   * scratch"). Carry: an 18 handicap carries about this share of what their
   * ball speed would carry with the ideal launch + spin. Smash: this share of
   * the club's tour-optimal smash. Both are rough first guesses for Brendan
   * to check; the golfer's own shots replace them within a few shots.
   */
  startCarryRatio: 0.93,
  startSmashShare: 0.97,
  /**
   * Accuracy scale (Dec 5 2026, after Brendan's BEEF session: "those grades are
   * wayyyy too low"). Was v2's 100 / (1 + (r / 2.1)²), which lost ~3.4 points
   * per 1% of the target: a normal 15% amateur miss scored ~50. Now a gentler
   * curve over the same tilted miss zone (r = 1 is one zone width: 7% of the
   * target for mid irons, 5–6% for wedges). Points: [r, accuracy], straight
   * lines between.
   *
   * Model 3.2 (Dec 10 2026, Brendan after Granite Links test 1: "make the 90s
   * a little more strict, OK misses still in the 70s and 80s, bigger misses
   * fill out the rest"): the 90s now need a near-perfect miss. For a mid iron:
   * 2% → 100, 4% → 90, 7% → 80, 10.5% → 70, 15% → 58, 20% → 45, 30% → 22,
   * floor 10 (3.1 was 3% → 100, 6% → 92, 10% → 80, 15% → 65, 20% → 50).
   * On that session's 44 shots, with strike + flight unchanged: 90s 24 → 15,
   * 80s 12 → 15, 70s 5 → 9, session 88 → 83.
   */
  accuracyCurve: [[0.3, 100], [0.6, 90], [1.0, 80], [1.5, 70], [2.14, 58], [2.86, 45], [4.29, 22], [5.7, 10]] as ReadonlyArray<readonly [number, number]>,
  /** Within this many yards of the target is full accuracy, whatever the club (was 1) */
  fullYards: 3,
  /** A zone is never narrower than this many yards (short wedges: 6% of 60 yd is only 3.6 yd) */
  minZoneYards: 5,
  /**
   * The target's ball speed (Dec 5 2026). The target is what the golfer's usual
   * ball speed with the club carries, but a usual built from 1–2 shots made the
   * target chase the first swing (LW: a soft first shot set a 60 yd target, the
   * next solid 70 yd shot graded 36; nearly the same shot later graded 89).
   * Now the speed used is a blend of this shot's own ball speed and the learned
   * usual, the usual's share = n ÷ (n + targetSpeedK): 1 shot learned 50%,
   * 3 shots 75%, 9 shots 90%. Early shots are judged partly on whether the
   * ball went as far as its own speed should; the stock distance takes over
   * as the golfer hits more. On Brendan's Dec 5 session (36 shots, GW → 6i)
   * this + the curve + the rating change: session 70 → 87, all-time 57 → 83;
   * the friend's session with tops: 53 → 70.
   */
  targetSpeedK: 1,
  /**
   * Long because of extra ball speed (a solid, hard swing) counts this share
   * of that part of the miss (Dec 5 2026, Form vs Skill: the Skill index
   * against scratch will count it fully). Short is always counted in full.
   */
  longFromSpeedShare: 0.5
}

/** Accuracy (0–100) from r, the miss in zone widths (V3_TUNING.accuracyCurve) */
export function accuracyFromR(r: number): number {
  const pts = V3_TUNING.accuracyCurve
  if (r <= pts[0][0]) return pts[0][1]
  for (let i = 1; i < pts.length; i++) {
    const [r1x, a1] = pts[i]
    if (r <= r1x) {
      const [r0x, a0] = pts[i - 1]
      return a0 + ((r - r0x) / (r1x - r0x)) * (a1 - a0)
    }
  }
  return pts[pts.length - 1][1]
}

/** The strike target a club starts from (≈ 18 handicap), before the golfer's own smash takes over */
export const startSmash = (spec: ClubSpec): number => spec.optimalSmash * V3_TUNING.startSmashShare

/** True when smash is beyond anything a real strike can do for this club (a misread) */
export function smashImpossible(spec: ClubSpec, smash: number): boolean {
  return smash > V3_TUNING.smashImpossibleCap || smash > spec.optimalSmash + V3_TUNING.smashImpossibleOver
}

/** Flight points for a picked club: landing angle vs ideal (v3). Undefined = not graded. */
function flightV3(spec: ClubSpec, row: TourRow, m: ShotMetrics, usualV: number, estimatedLanding: boolean, shot: Shot): { value: number; detail: string; weight: number } | undefined {
  if (spec.flight.kind === 'driver') {
    const f = flightPoints(spec, { ...shot, metrics: m })
    return f ? { ...f, weight: 1 } : undefined
  }
  if (m.landingAngle === undefined) return undefined
  const ideal = idealFlight(row, usualV).descent
  const [lo, hi] = V3_TUNING.flightWindow
  const off = m.landingAngle - ideal
  const out = off < lo ? lo - off : off > hi ? off - hi : 0
  const value = clamp(100 - out * V3_TUNING.flightPerDeg)
  return {
    value,
    weight: estimatedLanding ? V3_TUNING.flightEstimatedWeight : 1,
    detail: `landing ${r1(m.landingAngle)}°${estimatedLanding ? '*' : ''} (ideal ${Math.round(ideal)}°, full points ${Math.round(ideal + lo)}–${Math.round(ideal + hi)}°)`
  }
}

const mean = (a: number[]): number => a.reduce((s, x) => s + x, 0) / a.length
const sdOf = (a: number[]): number => {
  if (a.length < 2) return 0
  const m = mean(a)
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1))
}
const r1 = (v: number): number => Math.round(v * 10) / 10
const clamp = (v: number, lo = 0, hi = 100): number => Math.max(lo, Math.min(hi, v))

/** The tour row a no-club shot looks like, from its ball speed, launch and spin (or carry). */
function lookAlike(m: ShotMetrics): TourRow {
  let best = TOUR_TABLE[0]
  let bestErr = Infinity
  for (const row of TOUR_TABLE) {
    let err = 0
    if (m.ballSpeed !== undefined) err += Math.abs(m.ballSpeed - row.ballSpeed * 0.85) / 12
    if (m.launchAngle !== undefined) err += Math.abs(m.launchAngle - row.launch) / 3
    if (m.spinRate !== undefined) err += Math.abs(m.spinRate - row.spin) / 1200
    if (m.launchAngle === undefined && m.spinRate === undefined && m.carry !== undefined) err += Math.abs(m.carry - row.carry * 0.85) / 15
    if (err < bestErr) { best = row; bestErr = err }
  }
  return best
}

/** Accuracy (0–100) over v2's zone, with the tilted zone and v3's gentler curve (Dec 5 2026). */
function accuracyPoints(spec: ClubSpec, row: TourRow, hand: Hand, target: number, depth: number, offline: number): number {
  if (Math.hypot(depth, offline) <= V3_TUNING.fullYards) return 100
  // Same area as v2's zone, shaped like birdies' miss ellipse (wider than deep)
  const shape = Math.sqrt(row.width / row.depth)
  const zL = Math.max(spec.zL * shape * target, V3_TUNING.minZoneYards)
  const zD = Math.max((spec.zD / shape) * target, V3_TUNING.minZoneYards)
  const th = (missTilt(row, hand) * Math.PI) / 180 // + = long misses lean right
  const u = depth * Math.cos(th) + offline * Math.sin(th)
  const w = offline * Math.cos(th) - depth * Math.sin(th)
  return accuracyFromR(Math.hypot(w / zL, u / zD))
}

interface Learn { ratio?: Agg; ballSpeed?: Agg; smash?: Agg; clubSpeed?: Agg; launchOff?: Agg; spinRatio?: Agg }
/** How much of a learned number is the golfer's own (0–1): the physics prior fades as shots come in */
const ownShare = (n: number): number => (n ? n / (V3_TUNING.learnK / (1 + n / V3_TUNING.learnFade) + n) : 0)
/**
 * The golfer's carry ratio, starting from `base` (1 = the physics; or what
 * every golfer on this PC carries with this club, from the master scorecard)
 * and moving to their own fast.
 */
const ratioHat = (a: Agg | undefined, base = V3_TUNING.startCarryRatio): number => {
  const n = a?.n ?? 0
  if (!n) return base
  const k = V3_TUNING.learnK / (1 + n / V3_TUNING.learnFade)
  return (k * base + n * a!.mean) / (k + n)
}

/**
 * Where a club's target starts before the golfer has shots: an 18 handicap's
 * share of the physics (V3_TUNING.startCarryRatio, Dec 4 2026), plus a small
 * share (MASTER_DISTANCE_SHARE) of the way to everyone's carry ratio once the
 * club has 20 shots in the master scorecard (Brendan, Dec 1 2026: distance
 * from the master only nudges; the golfer's own ball speed sets the target).
 * The ratio is speed-free, so a slower swinger still gets a shorter target.
 */
function baseRatio(master: MasterTotals | null, club: string, noClub = false): number {
  // No club: the target is what the ball's own flight carries straight, so no handicap discount
  const start = noClub ? 1 : V3_TUNING.startCarryRatio
  const r = masterReady(master, club)?.ratio
  return r && r.n >= 5 ? start + MASTER_DISTANCE_SHARE * (r.mean - start) : start
}

/**
 * The golfer's strike target with a club (Dec 4 2026, Brendan: "always judge
 * against your learned normal"): starts at an 18 handicap's smash and moves to
 * the golfer's own usual smash on solid strikes as fast as the carry target
 * does. A hot cavity back that runs 1.40 with a 9i soon expects 1.40.
 */
function smashTarget(spec: ClubSpec, learned: Agg | undefined): number {
  const start = startSmash(spec)
  return learned?.n ? start + ownShare(learned.n) * (learned.mean - start) : start
}

/**
 * A club's target before the next swing (Dec 5 2026, Brendan: "when I pick a new
 * club, show that club's fresh data on the map, as well as what the target
 * distance is"): the stock target (the golfer's usual ball speed with the club ×
 * ideal launch/spin × learned carry ratio), from earlier sessions plus today's
 * shots. A club never hit yet: the golfer's speed with their other clubs scaled
 * to this club (tour ball speeds), marked as a starting guess. null = no clue yet
 * (first swing of a brand-new golfer), or a club that isn't graded.
 */
export function clubTarget(club: string, context: SessionOptions['context'], today: Shot[] = []): { target: number; ballSpeed: number; from: 'yours' | 'guess'; shots: number } | null {
  const key = toClubKey(club) || club
  if (!key || isNoClub(key)) return null
  const row = tourRow(key)
  if (!row || !specFor(key)) return null
  const memory = asMemory(context?.memory)
  const date = context?.date
  const master = baselineTotals(asBaseline(context?.baseline))
  const prior = priorFor(memory, key, date)
  let speed = prior.ballSpeed
  let ratio = prior.ratio
  for (const sh of today) {
    if ((toClubKey(sh.club) || sh.club) !== key || sh.metrics.ballSpeed === undefined) continue
    speed = addValue(speed, sh.metrics.ballSpeed)
    if (sh.metrics.carry !== undefined) {
      const sample = sh.metrics.carry / idealFlight(row, sh.metrics.ballSpeed).carry
      if (sample >= V3_TUNING.learnWindow[0] && sample <= V3_TUNING.learnWindow[1]) ratio = addValue(ratio, sample)
    }
  }
  const r = ratioHat(ratio, baseRatio(master, key))
  if (speed?.n) return { target: idealFlight(row, speed.mean).carry * r, ballSpeed: speed.mean, from: 'yours', shots: speed.n }
  // Never hit: the golfer's speed factor from their other clubs (vs tour), applied to this club
  // (and their carry ratio with those clubs, so a long hitter's guess isn't an 18-handicap's)
  const factors: number[] = []
  const ratios: number[] = []
  const seen = new Set<string>()
  for (const c of CLUBS) {
    const k = c.key
    if (seen.has(k) || k === key) continue
    seen.add(k)
    const t = tourRow(k)
    if (!t) continue
    const mine = today.filter((sh) => (toClubKey(sh.club) || sh.club) === k && sh.metrics.ballSpeed !== undefined)
    const pr = priorFor(memory, k, date)
    const own = combine(pr.ballSpeed, mine.reduce<Agg | undefined>((a, sh) => addValue(a, sh.metrics.ballSpeed!), undefined))
    if (!own?.n) continue
    factors.push(own.mean / t.ballSpeed)
    let ra = pr.ratio
    for (const sh of mine) {
      if (sh.metrics.carry === undefined) continue
      const sample = sh.metrics.carry / idealFlight(t, sh.metrics.ballSpeed!).carry
      if (sample >= V3_TUNING.learnWindow[0] && sample <= V3_TUNING.learnWindow[1]) ra = addValue(ra, sample)
    }
    if (ra?.n) ratios.push(ratioHat(ra, baseRatio(master, k)))
  }
  if (!factors.length) return null
  const v = row.ballSpeed * mean(factors)
  return { target: idealFlight(row, v).carry * (ratios.length ? mean(ratios) : r), ballSpeed: v, from: 'guess', shots: 0 }
}

interface GradedRow {
  shot: Shot
  grade: number
  group: Group
  diagnosis?: ShotDiagnosis
  /** No club: the club it looked like */
  guess?: string
  /** Club the master scorecard files it under, and its numbers as the master keeps them */
  mClub?: string
  mm?: MasterShotMetrics
  /** Earlier sessions already taught the golfer's own launch/spin with this club (then those aren't costs: equipment) */
  lsOwn?: boolean
}

interface PoolState {
  pool: string
  spec?: ClubSpec
  row?: TourRow
  prior: Learn
  today: Learn
  graded: GradedRow[]
  lastTarget?: number
  lastBallSpeed?: number
}

function gradeSession(shots: Shot[], opts: SessionOptions): SessionGrade {
  const hand: Hand = opts.context?.hand === 'L' ? 'L' : 'R'
  const memory = asMemory(opts.context?.memory)
  const date = opts.context?.date
  const player = opts.context?.player ?? null
  // What everyone's shots taught the model, frozen for this version (never the live master)
  const master = baselineTotals(asBaseline(opts.context?.baseline))
  const masterOut = new MasterBuilder()
  const out: Record<string, ShotGrade> = {}
  const pools = new Map<string, PoolState>()
  const poolFor = (pool: string): PoolState => {
    let p = pools.get(pool)
    if (!p) {
      p = { pool, prior: priorFor(memory, pool, date), today: {}, graded: [] }
      pools.set(pool, p)
    }
    return p
  }
  // No club: each guessed club learns on its own ("~8i"), apart from the club picked
  const guessPools = new Map<string, PoolState>()
  const guessPoolFor = (club: string): PoolState => {
    let p = guessPools.get(club)
    if (!p) {
      p = { pool: `~${club}`, prior: priorFor(memory, `~${club}`, date), today: {}, graded: [] }
      guessPools.set(club, p)
    }
    return p
  }

  // ── Guess the club of every no-club shot (whole session, smoothed) ──
  const own: Record<string, OwnClub> = {}
  for (const club of GUESS_CLUBS) {
    const pr = priorFor(memory, club, date)
    own[club] = { ballSpeed: pr.ballSpeed, launchOff: pr.launchOff, spinRatio: pr.spinRatio }
  }
  for (const sh of shots) {
    if (isNoClub(sh.club) || sh.metrics.ballSpeed === undefined) continue
    const k = toClubKey(sh.club) || sh.club
    if (own[k]) own[k] = { ...own[k], ballSpeed: addValue(own[k].ballSpeed, sh.metrics.ballSpeed) }
  }
  const noClubShots = shots.filter((sh) => isNoClub(sh.club) && sh.metrics.ballSpeed !== undefined)
  const guesses = new Map(guessClubs(noClubShots.map((sh) => sh.metrics), { own, master }).map((g, i) => [noClubShots[i].id, g]))

  for (const shot of shots) {
    const noClub = isNoClub(shot.club)
    const key = noClub ? NO_CLUB : toClubKey(shot.club) || shot.club
    const spec0 = noClub ? null : specFor(key)
    const row0 = noClub ? null : tourRow(key)
    const frozen = frozenFor(shot)
    if (!noClub && (!spec0 || !row0)) {
      out[shot.id] = frozen ? frozenShotGrade(frozen) : { status: 'unscored', message: `${clubLabel(key)} isn't graded.` }
      continue
    }
    let raw = shot.metrics
    const guess = noClub ? guesses.get(shot.id) : undefined
    const row = row0 ?? (guess ? tourRow(guess.club) : null) ?? lookAlike(raw)
    const spec = spec0 ?? specFor(guess?.club ?? row.key) ?? specFor(row.key)!
    let f = fillIn(raw, row)
    // A smash that can't be real: the club speed (or smash) was misread. Keep the
    // shot, drop those two, grade it on the ball (Dec 3 2026)
    let smashDropped: number | undefined
    if (f.metrics.smashFactor !== undefined && smashImpossible(spec, f.metrics.smashFactor)) {
      smashDropped = f.metrics.smashFactor
      raw = { ...raw, smashFactor: undefined, clubSpeed: undefined }
      f = fillIn(raw, row)
    }
    // A carry the hang time says can't be right (Dec 7 2026, the extra numbers at work): the
    // carry was misread. Keep the shot, work carry out from launch + spin instead (*)
    let carryDropped: number | undefined
    if (carryFitsHangTime(raw) === false && raw.launchAngle !== undefined && raw.spinRate !== undefined) {
      carryDropped = raw.carry
      raw = { ...raw, carry: undefined }
      f = fillIn(raw, row)
    }
    const m = f.metrics
    const estimated = new Set(f.estimated)
    const base: ShotGrade = { status: 'invalid', filled: m, estimated: f.estimated, expectedRoll: f.expectedRoll }
    if (m.ballSpeed === undefined || m.carry === undefined) {
      out[shot.id] = frozen ? frozenShotGrade(frozen, base) : { ...base, message: 'Needs ball speed and carry (or launch + spin to work out carry) to grade.' }
      continue
    }
    const smash = m.smashFactor

    const p = poolFor(key)
    if (!noClub) { p.spec = spec; p.row = row }
    // No club: learning comes from the guessed club's own pool ("~8i"), starting from
    // the golfer's picked-club ratio for that club, else everyone's, else the physics
    const gp = guess ? guessPoolFor(guess.club) : null
    const lp = gp ?? p
    const learnRatio = combine(lp.prior.ratio, lp.today.ratio)
    const learnSpeed = combine(p.prior.ballSpeed, p.today.ballSpeed)
    const learnSmash = combine(p.prior.smash, p.today.smash)
    const learnClub = combine(p.prior.clubSpeed, p.today.clubSpeed)
    let startRatio = baseRatio(master, noClub ? (guess?.club ?? row.key) : key, noClub)
    if (gp && guess) {
      const picked = combine(priorFor(memory, guess.club, date).ratio, pools.get(guess.club)?.today.ratio)
      if (picked?.n) startRatio = startRatio + ownShare(picked.n) * (picked.mean - startRatio)
    }
    const ratio = ratioHat(learnRatio, startRatio)
    // The golfer's usual launch / spin with this club (Dec 1 2026), faded in like the target,
    // starting from everyone's usual on this PC once the club has 20 master shots, else the ideal
    const mClub = noClub ? guess?.club : key
    const mBase = mClub ? masterReady(master, mClub) : undefined
    const baseLO = mBase?.launchOff?.n ? mBase.launchOff.mean : 0
    const baseSR = mBase?.spinRatio?.n ? mBase.spinRatio.mean : 1
    const fromMaster = !!(mBase?.launchOff?.n || mBase?.spinRatio?.n)
    const learnLO = combine(lp.prior.launchOff, lp.today.launchOff)
    const learnSR = combine(lp.prior.spinRatio, lp.today.spinRatio)
    const usualLaunch = learnLO?.n || learnSR?.n || fromMaster
      ? {
          launchOff: baseLO + (learnLO?.n ? ownShare(learnLO.n) * (learnLO.mean - baseLO) : 0),
          spinRatio: baseSR + (learnSR?.n ? ownShare(learnSR.n) * (learnSR.mean - baseSR) : 0),
          shots: Math.max(learnLO?.n ?? 0, learnSR?.n ?? 0),
          ...(fromMaster ? { from: 'master' as const } : {})
        }
      : undefined

    // ── The target ──
    let physics: number
    let sampleBase: number
    let usualV: number
    if (noClub) {
      // The guessed club's ideal launch + spin at this shot's own ball speed (Dec 1 2026:
      // a no-club shot is now graded on distance too, not just left/right)
      usualV = m.ballSpeed
      physics = idealFlight(row, m.ballSpeed).carry
      sampleBase = physics
    } else {
      // This shot's own ball speed blended with the learned usual (V3_TUNING.targetSpeedK):
      // a usual from 1–2 shots doesn't set the target on its own
      const n = learnSpeed?.n ?? 0
      const own = n ? n / (n + V3_TUNING.targetSpeedK) : 0
      usualV = n ? own * learnSpeed!.mean + (1 - own) * m.ballSpeed : m.ballSpeed
      physics = idealFlight(row, usualV).carry
      sampleBase = idealFlight(row, m.ballSpeed).carry
    }
    const target = physics * ratio
    p.lastTarget = target
    p.lastBallSpeed = usualV
    // The stock target (learned usual alone) for the club's summary and the "target" shown before a shot
    if (!noClub) {
      const stockV = learnSpeed?.n ? learnSpeed.mean : m.ballSpeed
      p.lastTarget = idealFlight(row, stockV).carry * ratio
      p.lastBallSpeed = stockV
    }

    // ── The grade ──
    const offline = m.offline ?? 0
    const rawDepth = m.carry - target
    // Long because the ball came off faster than the target's speed (a solid, hard swing):
    // that part of the miss counts V3_TUNING.longFromSpeedShare
    let depth = rawDepth
    let fromSpeed = 0
    if (!noClub && rawDepth > 0 && m.ballSpeed > usualV) {
      fromSpeed = Math.min(rawDepth, Math.max(0, (sampleBase - physics) * ratio))
      depth = rawDepth - (1 - V3_TUNING.longFromSpeedShare) * fromSpeed
    }
    const accuracy = accuracyPoints(spec, row, hand, target, depth, offline)
    // Strike vs the golfer's own usual smash with this club (18-handicap start; no club: the start)
    const smashAim = noClub ? startSmash(spec) : smashTarget(spec, learnSmash)
    const strike = smash !== undefined ? strikePoints({ ...spec, optimalSmash: smashAim }, smash) : undefined
    const flight = noClub ? undefined : flightV3(spec, row, m, usualV, estimated.has('landingAngle'), shot)
    // Strike/flight share (30%): weighted mean of what's there; a worked-out
    // landing angle counts half, and only that half of the 30% is used
    const parts: Array<{ v: number; w: number }> = []
    if (strike !== undefined) parts.push({ v: strike, w: 1 })
    if (flight) parts.push({ v: flight.value, w: flight.weight })
    const wSum = parts.reduce((a, x) => a + x.w, 0)
    const result = wSum ? parts.reduce((a, x) => a + x.v * x.w, 0) / wSum : undefined
    const resultShare = result === undefined ? 0 : V2.resultWeight * Math.min(1, wSum)
    const total = result !== undefined ? (1 - resultShare) * accuracy + resultShare * result : accuracy
    const pct = Math.round((1 - resultShare) * 100)

    const diagnosis = diagnoseShot({
      hand, m, estimated, row, noClub: noClub && !guess, target, ratio,
      usualBallSpeed: usualV,
      usualSmash: smashAim,
      usualClubSpeed: learnClub?.n ? learnClub.mean : undefined,
      usualLaunch
    })
    const s = (k: keyof ShotMetrics): string => (estimated.has(k) ? '*' : '')
    const side = offline > 0.05 ? `${r1(offline)} R` : offline < -0.05 ? `${r1(-offline)} L` : 'on line'
    const deep = rawDepth >= 0 ? `${r1(rawDepth)} long` : `${r1(-rawDepth)} short`
    const score: ShotScore = {
      total,
      target,
      breakdown: [
        {
          label: `Accuracy (${pct}%)`, value: accuracy,
          detail: `Target ${Math.round(target)} yd${noClub ? ` (a ${clubLabel(row.key)} hit right at this ball speed)` : ` (your usual ${r1(usualV)} mph)`} · ${deep}${s('carry')}, ${side}${raw.offline === undefined ? ' (no offline data)' : s('offline')}`
        },
        { label: 'Strike', value: strike, detail: smash !== undefined ? `Smash ${smash.toFixed(2)}${s('smashFactor')} vs ${smashAim.toFixed(2)} ${noClub || !learnSmash?.n ? 'to start (18 handicap)' : 'your usual'}` : smashDropped !== undefined ? `Smash ${smashDropped.toFixed(2)} can't be real (club speed misread?). Not graded.` : 'No data: the sim showed no club speed / smash. Not graded.' },
        { label: 'Flight', value: flight?.value, detail: flight ? flight.detail : noClub ? 'Not graded with no club picked.' : 'No landing angle data. Not graded.' }
      ],
      notes: [
        noClub && guess ? `No club picked: this looks like a ${clubLabel(guess.club)} (${Math.round(guess.conf * 100)}% sure${guess.switched ? ', looks like a club change' : ''}).` : noClub ? `No club: target set as a ${clubLabel(row.key)}-like flight.` : '',
        smashDropped !== undefined ? `Smash ${smashDropped.toFixed(2)} is beyond what a ${noClub ? 'club' : clubLabel(key)} can do, so club speed and smash were left out; graded on the ball.` : '',
        result === undefined ? 'No strike or flight to grade: graded on accuracy alone.' : '',
        flight && flight.weight < 1 ? 'Landing angle was worked out (*), so flight counts half.' : '',
        fromSpeed >= 1 ? `${Math.round(fromSpeed)} yd of the long came from ${r1(m.ballSpeed - usualV)} mph more ball speed: that part counts half.` : '',
        carryDropped !== undefined ? `The sim's carry (${Math.round(carryDropped)} yd) can't match a ${r1(shot.metrics.hangTime ?? 0)} s hang time, so carry was worked out (*) from launch + spin.`
          : estimated.has('carry') ? 'Carry was filled in (*) from launch + spin.' : ''
      ].filter(Boolean).join(' ') || undefined
    }
    const fresh: ShotGrade = { ...base, status: 'graded', live: score, final: score, diagnosis, ...(guess ? { guess: { club: guess.club, conf: guess.conf, switched: guess.switched } } : {}) }
    // Already graded (and saved) when it was hit: that grade stands (Dec 5 2026, "it is history")
    out[shot.id] = frozen ? frozenShotGrade(frozen, fresh) : fresh
    const gradeNow = frozen ? frozen.score.total : total
    const mRow = noClub ? (guess ? tourRow(guess.club) : null) : row
    const mm = mClub ? masterMetrics(raw, mRow, hand) : undefined
    const lsOwn = Math.max(lp.prior.launchOff?.n ?? 0, lp.prior.spinRatio?.n ?? 0) >= V3_TUNING.ownLaunchKnown
    p.graded.push({
      shot, grade: gradeNow, group: spec.group, diagnosis: frozen?.diagnosis ?? diagnosis,
      guess: frozen ? frozen.guess?.club ?? guess?.club : guess?.club, mClub, mm, lsOwn
    })

    // ── Learn from it (after grading: a shot never sets its own target) ──
    const sample = m.carry / sampleBase
    const fit = !estimated.has('carry') && sample >= V3_TUNING.learnWindow[0] && sample <= V3_TUNING.learnWindow[1] &&
      (smash === undefined || smash / spec.optimalSmash >= V3_TUNING.learnMinStrike)
    // Master scorecard: EVERY shot, quietly (picked = full weight, guessed = soft). What to
    // expect (carry ratio, launch/spin vs ideal) only from solid strikes.
    if (mClub && mm) {
      // Numbers that can't be real: logged for study, kept out of what's learned (Dec 5 2026)
      const bad = implausible(raw, mRow, mClub)
      masterOut.shot({
        id: shot.id, club: mClub, grade: Math.round(gradeNow * 10) / 10, m: mm,
        v: frozen?.model ?? MODEL_VERSION, src: shot.source,
        ...(bad.length ? { x: bad } : {}),
        n: allNumbers(shot.metrics),
        ...(guess ? { guess: Math.round(guess.conf * 1000) / 1000, ...(guess.switched ? { switched: true } : {}) } : {})
      })
      if (!bad.length) {
        masterOut.add(mClub, noClub ? 'guessed' : 'picked', {
          ballSpeed: raw.ballSpeed, launch: raw.launchAngle, spin: raw.spinRate, carry: raw.carry,
          ...(fit ? { ratio: sample, launchOff: mm.lo, spinRatio: mm.sr } : {})
        })
      }
    }
    if (fit) {
      lp.today.ratio = addValue(lp.today.ratio, sample)
      if (!estimated.has('ballSpeed')) p.today.ballSpeed = addValue(p.today.ballSpeed, m.ballSpeed)
      if (smash !== undefined && !estimated.has('smashFactor')) p.today.smash = addValue(p.today.smash, smash)
      if (m.clubSpeed !== undefined && !estimated.has('clubSpeed')) p.today.clubSpeed = addValue(p.today.clubSpeed, m.clubSpeed)
      const ls = m.launchAngle !== undefined && m.spinRate !== undefined && !estimated.has('launchAngle') && !estimated.has('spinRate')
      if ((!noClub || gp) && ls) {
        const ideal = idealLaunch(row, m.ballSpeed)
        lp.today.launchOff = addValue(lp.today.launchOff, m.launchAngle! - ideal.launch)
        lp.today.spinRatio = addValue(lp.today.spinRatio, m.spinRate! / ideal.spin)
      }
    }
  }

  // ── Club / no-club rows ──
  const live = opts.mode === 'live'
  const clubs: ClubSessionGrade[] = []
  const memPools: Record<string, PoolMemory> = {}
  for (const p of pools.values()) {
    const n = p.graded.length
    if (!n) continue
    const grades = p.graded.map((g) => g.grade)
    const avg = mean(grades)
    let quality = avg
    let detail = `Average of ${n} shot grade${n === 1 ? '' : 's'}`
    if (!live) {
      const down = Math.sqrt(grades.reduce((s, x) => s + Math.min(0, x - avg) ** 2, 0) / n)
      quality = avg - V2.testDownsideK * down
      detail = `Mean ${r1(avg)} − ${V2.testDownsideK} × downside ${r1(down)}`
    }
    let running: number | undefined
    if (live) for (const x of grades) running = running === undefined ? x : V2.liveAlpha * x + (1 - V2.liveAlpha) * running
    const testTotal = !live ? Math.max(1, opts.testShots ?? 15) : undefined
    const testDone = testTotal !== undefined && n >= testTotal
    const isNo = p.pool === NO_CLUB
    const pattern = sessionPattern(p.graded, hand)
    if (pattern) pattern.recurring = recurring(memory, p.pool, pattern.key, pattern.sign, date)
    const track = isNo ? [] : targetTrack(memory, p.pool, date)
    if (!isNo && p.lastTarget !== undefined) track.push({ date: date ?? 'today', target: Math.round(p.lastTarget * 10) / 10, ballSpeed: Math.round((p.lastBallSpeed ?? 0) * 10) / 10, shots: n })
    const flags: string[] = []
    if (!isNo && p.spec && p.lastBallSpeed !== undefined) {
      const [lo, hi] = p.spec.range
      if (p.lastBallSpeed < lo || p.lastBallSpeed > hi) flags.push(`Check club: ${r1(p.lastBallSpeed)} mph is outside the ${clubLabel(p.pool)} range`)
    }
    const costs = costsFor(p.graded, master, hand)
    const summary = [poolSummary(p, n, quality, pattern, track), costLine(costs)].filter(Boolean).join(' ')
    clubs.push({
      club: p.pool,
      group: isNo ? 'No club' : p.spec?.group ?? '',
      shots: n,
      grade: testTotal !== undefined && !testDone ? undefined : quality,
      provisional: n < V3_TUNING.provisionalUnder,
      band: n >= 2 ? V2.bandZ * 0.65 * sdOf(grades) / Math.sqrt(n) : undefined,
      breakdown: [{ label: 'Shot quality', value: quality, weight: 1, detail }],
      flags,
      vRef: isNo ? undefined : p.lastBallSpeed,
      expectedCarry: isNo ? undefined : p.lastTarget,
      running,
      test: testTotal !== undefined ? { done: Math.min(n, testTotal), total: testTotal } : undefined,
      summary,
      pattern,
      targetTrack: track.length ? track : undefined,
      costs: costs.length ? costs : undefined
    })
    memPools[p.pool] = {
      shots: n,
      ratio: p.today.ratio, ballSpeed: p.today.ballSpeed, smash: p.today.smash, clubSpeed: p.today.clubSpeed,
      launchOff: p.today.launchOff, spinRatio: p.today.spinRatio,
      target: isNo || p.lastTarget === undefined ? undefined : Math.round(p.lastTarget * 10) / 10,
      targetBallSpeed: isNo || p.lastBallSpeed === undefined ? undefined : Math.round(p.lastBallSpeed * 10) / 10,
      grade: quality,
      pattern: pattern ? strip(pattern) : undefined
    }
  }
  // The guessed clubs' learning ("~8i") goes in memory beside the picked clubs
  for (const gp of guessPools.values()) {
    if (!gp.today.ratio?.n && !gp.today.launchOff?.n) continue
    memPools[gp.pool] = { shots: gp.today.ratio?.n ?? 0, ratio: gp.today.ratio, launchOff: gp.today.launchOff, spinRatio: gp.today.spinRatio }
  }
  const order = sortClubs(clubs.filter((c) => c.club !== NO_CLUB).map((c) => c.club))
  clubs.sort((a, b) => (a.club === NO_CLUB ? 1 : b.club === NO_CLUB ? -1 : order.indexOf(a.club) - order.indexOf(b.club)))

  // ── Overall: club groups weighted as v2 (no-club shots in their look-alike group) ──
  const groups = new Map<Group, { sum: number; shots: number }>()
  for (const p of pools.values()) {
    const c = clubs.find((x) => x.club === p.pool)
    if (!c || c.grade === undefined || c.flags.length) continue
    for (const g of p.graded) {
      const x = groups.get(g.group) ?? { sum: 0, shots: 0 }
      x.sum += g.grade
      x.shots++
      groups.set(g.group, x)
    }
  }
  let overall: SessionGrade['overall']
  if (groups.size) {
    const rows = [...groups].map(([group, g]) => ({ group, weight: GROUP_WEIGHTS[group], grade: g.sum / g.shots, shots: g.shots }))
    const wSum = rows.reduce((s, r) => s + r.weight, 0)
    overall = {
      grade: rows.reduce((s, r) => s + r.grade * r.weight, 0) / wSum,
      provisional: rows.filter((r) => r.shots >= V2.overallMinShots).length < V2.overallMinGroups,
      groups: rows
    }
  }

  // ── Whole-session summary ──
  const all = [...pools.values()].flatMap((p) => p.graded)
  const sessionPat = sessionPattern(all, hand)
  if (sessionPat) sessionPat.recurring = recurring(memory, null, sessionPat.key, sessionPat.sign, date)
  const summaryText = sessionSummary(all.length, overall?.grade, sessionPat, shapeLine(all))

  const mem: SessionMemory | undefined = date
    ? { date, updatedAt: new Date().toISOString(), hand, pools: memPools, pattern: sessionPat ? strip(sessionPat) : undefined, overall: overall?.grade }
    : undefined

  const masterEntry = date ? masterOut.build(player, date, hand, MODEL_VERSION) : undefined
  return { shots: out, clubs, overall, summary: all.length ? { text: summaryText, pattern: sessionPat } : undefined, memory: mem, master: masterEntry }
}

function strip(p: NonNullable<ClubSessionGrade['pattern']>): NonNullable<PoolMemory['pattern']> {
  return { key: p.key, sign: p.sign, count: p.count, of: p.of, avgValue: p.avgValue, metric: p.metric, avgSideYd: p.avgSideYd, avgDepthYd: p.avgDepthYd }
}

function recurringText(r: { sessions: number; of: number } | undefined): string {
  if (!r || r.sessions < 1) return ''
  return ` Same as ${r.sessions} of your last ${r.of} session${r.of === 1 ? '' : 's'}.`
}

/**
 * How much the target and the usual launch/spin are the golfer's own yet (Dec 1 2026):
 * "Learning: 22 of your shots so far (15 earlier) — the target is 93% yours, 7% physics."
 */
function learningLine(p: PoolState): string {
  if (p.pool === NO_CLUB) return ''
  const before = p.prior.ratio?.n ?? 0
  const all = before + (p.today.ratio?.n ?? 0)
  if (!all) return 'Learning: no shots fit to learn from yet — the target is the physics for this club.'
  const ls = (p.prior.spinRatio?.n ?? 0) + (p.today.spinRatio?.n ?? 0)
  return `Learning: ${all} of your shots so far${before ? ` (${before} from earlier sessions)` : ''} — the target is ${Math.round(ownShare(all) * 100)}% yours${ls ? `, usual launch/spin ${Math.round(ownShare(ls) * 100)}% yours` : ''}.`
}

/** "Usual shape: push draw (16 of 25, 7 over-curved)." when one shape stands out (Dec 1 2026). */
function shapeLine(graded: GradedRow[]): string {
  const base = (s: string): string => s.toLowerCase().replace(/^(high|low) /, '').replace(/ (that over-curved|back to the target|that held out)$/, '')
  const tally = new Map<string, { n: number; over: number }>()
  let total = 0
  for (const g of graded) {
    const sh = g.diagnosis?.shape
    if (!sh) continue
    total++
    const k = base(sh)
    const t = tally.get(k) ?? { n: 0, over: 0 }
    t.n++
    if (/over-curved$/i.test(sh)) t.over++
    tally.set(k, t)
  }
  if (total < 3) return ''
  const out: string[] = []
  // Curve family first: draws + hooks vs fades + slices (golfer's view)
  const fam = (re: RegExp): { n: number; over: number } => {
    let n = 0; let over = 0
    for (const [k, t] of tally) if (re.test(k)) { n += t.n; over += t.over }
    return { n, over }
  }
  const left = fam(/draw|hook/)
  const right = fam(/fade|slice/)
  const main = left.n >= right.n ? { ...left, words: 'draw or hook' } : { ...right, words: 'fade or slice' }
  if (main.n >= 3 && main.n / total >= 0.6) {
    out.push(`Ball curved as a ${main.words} on ${main.n} of ${total}${main.over ? ` (${main.over} over-curved past the target)` : ''}.`)
  }
  const best = [...tally.entries()].sort((a, b) => b[1].n - a[1].n)[0]
  if (best && best[1].n >= 3 && best[1].n / total >= 0.3) {
    const [name, t] = best
    out.push(`Most common shape: ${name} (${t.n} of ${total}${t.over && !main.over ? `, ${t.over} over-curved` : ''}).`)
  }
  return out.join(' ')
}

function poolSummary(p: PoolState, n: number, grade: number, pattern: ClubSessionGrade['pattern'], track: NonNullable<ClubSessionGrade['targetTrack']>): string {
  const parts: string[] = [`${n} shot${n === 1 ? '' : 's'}, grade ${Math.round(clamp(grade))}.`]
  if (p.pool !== NO_CLUB && p.lastTarget !== undefined) {
    const prev = track.length >= 2 ? track[track.length - 2] : undefined
    parts.push(`Target ${Math.round(p.lastTarget)} yd at your usual ${r1(p.lastBallSpeed ?? 0)} mph${prev ? ` (last session ${Math.round(prev.target)} yd)` : ''}.`)
  } else if (p.pool === NO_CLUB) {
    const counts = new Map<string, number>()
    for (const g of p.graded) {
      const k = g.guess
      if (k) counts.set(k, (counts.get(k) ?? 0) + 1)
    }
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${clubLabel(k)} ×${n}`)
    parts.push(top.length ? `Clubs it looks like: ${top.join(', ')}. Each target is that club hit right at the shot’s ball speed.` : 'Each target set from that shot’s own ball speed.')
  }
  const learn = learningLine(p)
  if (learn) parts.push(learn)
  const shape = shapeLine(p.graded)
  if (shape) parts.push(shape)
  const low = p.graded.filter((g) => g.grade < DIAG_TUNING.lowGrade).length
  if (pattern) parts.push(pattern.text + recurringText(pattern.recurring))
  else if (low >= 2) parts.push(`${low} low-scoring shots with no single number behind them.`)
  else if (low === 0) parts.push('No low-scoring shots.')
  return parts.join(' ')
}

// ── What's costing you points (master scorecard) ────────────────────────────

/** One number per cause, so a cause isn't counted twice: face OR start line, face-to-path OR spin axis */
const COST_GROUPS: CostKey[][] = [['sm'], ['fa', 'ld'], ['ftp', 'ax'], ['pa'], ['lo'], ['sr'], ['aa']]
export const COST_TUNING = {
  /** Shown when a number costs at least this many points a shot, on at least minShots shots */
  minPoints: 1.5,
  minShots: 3,
  top: 3,
  /** The golfer's numbers lean one way when their average is this share of their spread from good shots, else "scattered" */
  biasShare: 0.6
}

function costsFor(rows: GradedRow[], master: MasterTotals, hand: Hand): ClubCost[] {
  const acc = new Map<CostKey, { cost: number; you: number; good: number; dev: number; goodDev: number; n: number }>()
  for (const g of rows) {
    if (!g.mClub || !g.mm) continue
    const prof = master.profile(g.mClub)
    if (!prof) continue
    for (const group of COST_GROUPS) {
      const k = group.find((x) => g.mm![x] !== undefined && prof.metrics[x] && !(g.lsOwn && (x === 'lo' || x === 'sr')))
      if (!k) continue
      const mp = prof.metrics[k]!
      const x = g.mm[k]!
      const a = acc.get(k) ?? { cost: 0, you: 0, good: 0, dev: 0, goodDev: 0, n: 0 }
      a.cost += mp.slope * (costZ(k, x, mp) - mp.goodZ)
      a.you += x
      a.good += mp.goodMean
      a.dev += Math.abs(x - mp.goodMean)
      a.goodDev += mp.goodZ * mp.goodSd
      a.n++
      acc.set(k, a)
    }
  }
  const out: ClubCost[] = []
  for (const group of COST_GROUPS) {
    const best = group
      .map((k) => ({ k, a: acc.get(k) }))
      .filter((x) => x.a && x.a.n >= COST_TUNING.minShots)
      .sort((x, y) => y.a!.n - x.a!.n)[0]
    if (!best) continue
    const a = best.a!
    const points = a.cost / a.n
    if (points < COST_TUNING.minPoints) continue
    const you = a.you / a.n
    const good = a.good / a.n
    out.push({ key: best.k, text: costText(best.k, you, good, a.dev / a.n, a.goodDev / a.n, hand), you, good, points: Math.min(40, points), shots: a.n })
  }
  return out.sort((x, y) => y.points - x.points).slice(0, COST_TUNING.top)
}

const COST_NAMES: Record<CostKey, string> = {
  sm: 'smash', fa: 'face', ld: 'start line', ftp: 'face to path', ax: 'spin axis', pa: 'path', lo: 'launch', sr: 'spin', aa: 'attack angle'
}

/** A golfer-relative value in words ("2.4° open", "1.5° left", "92% of ideal"); `short` drops "ideal" the second time */
function costWord(k: CostKey, v: number, hand: Hand, short = false): string {
  const a = r1(Math.abs(v))
  const sq = Math.abs(v) < 0.25
  switch (k) {
    case 'sm': return v.toFixed(2)
    case 'fa': return sq ? 'square' : `${a}° ${v > 0 ? 'open' : 'closed'}`
    case 'ftp': return sq ? 'square to the path' : `${a}° ${v > 0 ? 'open' : 'closed'} to the path`
    case 'pa': return sq ? 'neutral' : `${a}° ${v > 0 ? 'in-to-out' : 'out-to-in'}`
    case 'ld': return sq ? 'straight' : `${a}° ${toOpenSide(v, hand) > 0 ? 'right' : 'left'}`
    case 'ax': return sq ? 'level' : `${a}° ${v > 0 ? 'fade' : 'draw'} side`
    case 'lo': return sq ? (short ? 'at it' : 'at ideal') : `${a}° ${v > 0 ? 'above' : 'below'}${short ? '' : ' ideal'}`
    case 'sr': return `${Math.round(v * 100)}%${short ? '' : ' of ideal'}`
    case 'aa': return sq ? 'level' : `${a}° ${v < 0 ? 'down' : 'up'}`
  }
}

function costText(k: CostKey, you: number, good: number, dev: number, goodDev: number, hand: Hand): string {
  const name = COST_NAMES[k]
  // Smash only costs below good; everything else: leaning one way, or scattered both ways
  if (k === 'sm' || Math.abs(you - good) >= COST_TUNING.biasShare * dev) {
    return `${name} ${costWord(k, you, hand)} vs ${costWord(k, good, hand, true)} on good shots`
  }
  const unit = k === 'sr' ? '%' : '°'
  const f = (x: number): string => (k === 'sr' ? `${Math.round(x * 100)}` : `${r1(x)}`)
  return `${name} scattered ±${f(dev)}${unit} vs ±${f(goodDev)}${unit} on good shots`
}

function costLine(costs: ClubCost[]): string {
  if (!costs.length) return ''
  return `Costing you the most (vs good shots by everyone on this PC): ${costs.map((c) => `${c.text} (~${Math.round(c.points)} pts a shot)`).join(' · ')}.`
}

function sessionSummary(n: number, grade: number | undefined, pattern: SessionPattern | undefined, shape: string): string {
  const parts = [`${n} graded shot${n === 1 ? '' : 's'}${grade !== undefined ? `, overall ${Math.round(grade)}` : ''}.`]
  if (shape) parts.push(shape)
  if (pattern) parts.push(pattern.text + recurringText(pattern.recurring))
  else parts.push('No single number stood out behind the low-scoring shots.')
  return parts.join(' ')
}

export const targetGrade: ScoringEngine = {
  id: 'target-grade',
  name: 'Target Grade',
  // The scoring model (shared/scoringModel.ts): changes only in releases, saved on every grade
  version: MODEL_VERSION,
  requires: ['ballSpeed', 'carry', 'offline'],
  clubs: sortClubs(CLUBS.filter((c) => c.scored).map((c) => c.key)),
  gradeSession
}
