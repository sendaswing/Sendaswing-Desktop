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
 *
 * Grade (scale fixed for everyone — learning never makes it easier)
 *  - Shot: 70% accuracy to the target + 30% strike/flight (Golf Skill
 *    Rating v2's zones, strike and flight, so the scale is the same). The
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
  ClubSessionGrade, ScoringEngine, SessionGrade, SessionOptions, SessionPattern, Shot, ShotDiagnosis, ShotGrade, ShotMetrics, ShotScore
} from '../types'
import { CLUBS, NO_CLUB, clubLabel, isNoClub, sortClubs, toClubKey } from '../../../../../shared/clubs'
import { GROUP_WEIGHTS, TUNING as V2, flightPoints, specFor, strikePoints, type ClubSpec, type Group } from './golfSkillRating'
import { TOUR_TABLE, fittedFlight, idealFlight, tourRow, type TourRow } from '../physics/tourTable'
import { missTilt, type Hand } from '../physics/anatomy'
import { fillIn } from '../v3/fillIn'
import { diagnoseShot, sessionPattern } from '../v3/diagnose'
import {
  addValue, asMemory, combine, priorFor, recurring, targetTrack, type Agg, type PoolMemory, type SessionMemory
} from '../v3/memory'

export const V3_TUNING = {
  /**
   * Prior weight of the physics target, in shots. It FADES as the golfer's
   * shots come in (learnK ÷ (1 + n ÷ learnFade)), so the target learns fast:
   * 1 shot moves it a third of the way, 3 shots ~70%, 7 shots ~90%.
   */
  learnK: 3,
  learnFade: 2,
  /** Shots whose carry is outside this share of the physics target aren't learned from */
  learnWindow: [0.8, 1.2] as const,
  /** …nor shots under this share of the club's optimal smash */
  learnMinStrike: 0.93,
  /** Shots before a grade is final rather than provisional */
  provisionalUnder: 5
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

/** Accuracy (0–100) on the v2 scale, with the tilted zone. */
function accuracyPoints(spec: ClubSpec, row: TourRow, hand: Hand, target: number, depth: number, offline: number): number {
  if (Math.hypot(depth, offline) <= V2.perfectYards) return 100
  // Same area as v2's zone, shaped like birdies' miss ellipse (wider than deep)
  const shape = Math.sqrt(row.width / row.depth)
  const zL = spec.zL * shape
  const zD = spec.zD / shape
  const th = (missTilt(row, hand) * Math.PI) / 180 // + = long misses lean right
  const u = depth * Math.cos(th) + offline * Math.sin(th)
  const w = offline * Math.cos(th) - depth * Math.sin(th)
  const r = Math.hypot(w / (zL * target), u / (zD * target))
  return 100 / (1 + (r / V2.accuracyK) ** 2)
}

interface Learn { ratio?: Agg; ballSpeed?: Agg; smash?: Agg; clubSpeed?: Agg }
const ratioHat = (a: Agg | undefined): number => {
  const n = a?.n ?? 0
  if (!n) return 1
  const k = V3_TUNING.learnK / (1 + n / V3_TUNING.learnFade)
  return (k + n * a!.mean) / (k + n)
}

interface GradedRow {
  shot: Shot
  grade: number
  group: Group
  diagnosis?: ShotDiagnosis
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

  for (const shot of shots) {
    const noClub = isNoClub(shot.club)
    const key = noClub ? NO_CLUB : toClubKey(shot.club) || shot.club
    const spec0 = noClub ? null : specFor(key)
    const row0 = noClub ? null : tourRow(key)
    if (!noClub && (!spec0 || !row0)) {
      out[shot.id] = { status: 'unscored', message: `${clubLabel(key)} isn't graded.` }
      continue
    }
    const raw = shot.metrics
    const row = row0 ?? lookAlike(raw)
    const spec = spec0 ?? specFor(row.key)!
    const f = fillIn(raw, row)
    const m = f.metrics
    const estimated = new Set(f.estimated)
    const base: ShotGrade = { status: 'invalid', filled: m, estimated: f.estimated, expectedRoll: f.expectedRoll }
    if (m.ballSpeed === undefined || m.carry === undefined) {
      out[shot.id] = { ...base, message: 'Needs ball speed and carry (or launch + spin to work out carry) to grade.' }
      continue
    }
    const smash = m.smashFactor
    if (smash !== undefined && smash > spec.optimalSmash + V2.smashErrorMargin) {
      out[shot.id] = { ...base, message: `Smash ${smash.toFixed(2)} is above what a ${noClub ? 'club' : clubLabel(key)} can do — likely a misread.` }
      continue
    }

    const p = poolFor(key)
    if (!noClub) { p.spec = spec; p.row = row }
    const learnRatio = combine(p.prior.ratio, p.today.ratio)
    const learnSpeed = combine(p.prior.ballSpeed, p.today.ballSpeed)
    const learnSmash = combine(p.prior.smash, p.today.smash)
    const learnClub = combine(p.prior.clubSpeed, p.today.clubSpeed)
    const ratio = ratioHat(learnRatio)

    // ── The target ──
    let physics: number
    let sampleBase: number
    let usualV: number
    if (noClub) {
      usualV = m.ballSpeed
      physics = m.launchAngle !== undefined && m.spinRate !== undefined
        ? fittedFlight(row, { ballSpeed: m.ballSpeed, launch: m.launchAngle, spin: m.spinRate }).carry
        : idealFlight(row, m.ballSpeed).carry
      sampleBase = physics
    } else {
      usualV = learnSpeed?.n ? learnSpeed.mean : m.ballSpeed
      physics = idealFlight(row, usualV).carry
      sampleBase = idealFlight(row, m.ballSpeed).carry
    }
    const target = physics * ratio
    p.lastTarget = target
    p.lastBallSpeed = usualV

    // ── The grade ──
    const offline = m.offline ?? 0
    const depth = m.carry - target
    const accuracy = accuracyPoints(spec, row, hand, target, depth, offline)
    const strike = smash !== undefined ? strikePoints(spec, smash) : undefined
    const flight = flightPoints(spec, { ...shot, metrics: m })
    const resultParts = [strike, flight?.value].filter((v): v is number => v !== undefined)
    const result = resultParts.length ? mean(resultParts) : undefined
    const total = result !== undefined ? V2.accuracyWeight * accuracy + V2.resultWeight * result : accuracy

    const diagnosis = diagnoseShot({
      hand, m, estimated, row, noClub, target, ratio,
      usualBallSpeed: usualV,
      usualSmash: learnSmash?.n ? learnSmash.mean : spec.optimalSmash,
      usualClubSpeed: learnClub?.n ? learnClub.mean : undefined
    })
    const s = (k: keyof ShotMetrics): string => (estimated.has(k) ? '*' : '')
    const side = offline > 0.05 ? `${r1(offline)} R` : offline < -0.05 ? `${r1(-offline)} L` : 'on line'
    const deep = depth >= 0 ? `${r1(depth)} long` : `${r1(-depth)} short`
    const score: ShotScore = {
      total,
      target,
      breakdown: [
        {
          label: 'Accuracy (70%)', value: accuracy,
          detail: `Target ${Math.round(target)} yd${noClub ? ' (from this shot’s launch + spin)' : ` (your usual ${r1(usualV)} mph)`} · ${deep}${s('carry')}, ${side}${raw.offline === undefined ? ' (no offline data)' : s('offline')}`
        },
        { label: 'Strike', value: strike ?? 0, detail: smash !== undefined ? `Smash ${smash.toFixed(2)}${s('smashFactor')} of ${spec.optimalSmash.toFixed(2)} optimal` : 'No smash / club speed data' },
        { label: 'Flight', value: flight?.value ?? 0, detail: flight ? `${flight.detail}${estimated.has('landingAngle') ? '*' : ''}` : 'No flight data' }
      ],
      notes: [
        noClub ? `No club: graded as a ${clubLabel(row.key)}-like flight.` : '',
        result === undefined ? 'No strike or flight data: graded on accuracy alone.' : '',
        estimated.has('carry') ? 'Carry was filled in (*) from launch + spin.' : ''
      ].filter(Boolean).join(' ') || undefined
    }
    out[shot.id] = { ...base, status: 'graded', live: score, final: score, diagnosis }
    p.graded.push({ shot, grade: total, group: spec.group, diagnosis })

    // ── Learn from it (after grading: a shot never sets its own target) ──
    const sample = m.carry / sampleBase
    const fit = !estimated.has('carry') && sample >= V3_TUNING.learnWindow[0] && sample <= V3_TUNING.learnWindow[1] &&
      (smash === undefined || smash / spec.optimalSmash >= V3_TUNING.learnMinStrike)
    if (fit) {
      p.today.ratio = addValue(p.today.ratio, sample)
      if (!estimated.has('ballSpeed')) p.today.ballSpeed = addValue(p.today.ballSpeed, m.ballSpeed)
      if (smash !== undefined && !estimated.has('smashFactor')) p.today.smash = addValue(p.today.smash, smash)
      if (m.clubSpeed !== undefined && !estimated.has('clubSpeed')) p.today.clubSpeed = addValue(p.today.clubSpeed, m.clubSpeed)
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
    const summary = poolSummary(p, n, quality, pattern, track)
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
      targetTrack: track.length ? track : undefined
    })
    memPools[p.pool] = {
      shots: n,
      ratio: p.today.ratio, ballSpeed: p.today.ballSpeed, smash: p.today.smash, clubSpeed: p.today.clubSpeed,
      target: isNo || p.lastTarget === undefined ? undefined : Math.round(p.lastTarget * 10) / 10,
      targetBallSpeed: isNo || p.lastBallSpeed === undefined ? undefined : Math.round(p.lastBallSpeed * 10) / 10,
      grade: quality,
      pattern: pattern ? strip(pattern) : undefined
    }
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
  const summaryText = sessionSummary(all.length, overall?.grade, sessionPat)

  const mem: SessionMemory | undefined = date
    ? { date, updatedAt: new Date().toISOString(), hand, pools: memPools, pattern: sessionPat ? strip(sessionPat) : undefined, overall: overall?.grade }
    : undefined

  return { shots: out, clubs, overall, summary: all.length ? { text: summaryText, pattern: sessionPat } : undefined, memory: mem }
}

function strip(p: NonNullable<ClubSessionGrade['pattern']>): NonNullable<PoolMemory['pattern']> {
  return { key: p.key, sign: p.sign, count: p.count, of: p.of, avgValue: p.avgValue, metric: p.metric, avgSideYd: p.avgSideYd, avgDepthYd: p.avgDepthYd }
}

function recurringText(r: { sessions: number; of: number } | undefined): string {
  if (!r || r.sessions < 1) return ''
  return ` Same as ${r.sessions} of your last ${r.of} session${r.of === 1 ? '' : 's'}.`
}

function poolSummary(p: PoolState, n: number, grade: number, pattern: ClubSessionGrade['pattern'], track: NonNullable<ClubSessionGrade['targetTrack']>): string {
  const parts: string[] = [`${n} shot${n === 1 ? '' : 's'}, grade ${Math.round(clamp(grade))}.`]
  if (p.pool !== NO_CLUB && p.lastTarget !== undefined) {
    const prev = track.length >= 2 ? track[track.length - 2] : undefined
    parts.push(`Target ${Math.round(p.lastTarget)} yd at your usual ${r1(p.lastBallSpeed ?? 0)} mph${prev ? ` (last session ${Math.round(prev.target)} yd)` : ''}.`)
  } else if (p.pool === NO_CLUB) {
    parts.push('Each target set from that shot’s own launch and spin.')
  }
  const low = p.graded.filter((g) => g.grade < 75).length
  if (pattern) parts.push(pattern.text + recurringText(pattern.recurring))
  else if (low >= 2) parts.push(`${low} low-scoring shots with no single number behind them.`)
  else if (low === 0) parts.push('No low-scoring shots.')
  return parts.join(' ')
}

function sessionSummary(n: number, grade: number | undefined, pattern: SessionPattern | undefined): string {
  const parts = [`${n} graded shot${n === 1 ? '' : 's'}${grade !== undefined ? `, overall ${Math.round(grade)}` : ''}.`]
  if (pattern) parts.push(pattern.text + recurringText(pattern.recurring))
  else parts.push('No single number stood out behind the low-scoring shots.')
  return parts.join(' ')
}

export const targetGrade: ScoringEngine = {
  id: 'target-grade',
  name: 'Target Grade',
  version: '3.0-beta',
  requires: ['ballSpeed', 'carry', 'offline'],
  clubs: sortClubs(CLUBS.filter((c) => c.scored).map((c) => c.key)),
  gradeSession
}
