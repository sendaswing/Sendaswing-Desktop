/**
 * Golf Skill Rating v2 — "graded against a perfect shot".
 * Spec: Brendan's doc "Golf Skill Rating v2" (claude.ai/artifact/8jSgSu9dshdGmnRfcsZD3F),
 * built from the golf-flight-rankings project. Section names below match the doc.
 *
 * 100 = a hypothetical perfect shot for THIS golfer: lands within 1 yd of the
 * target that their own ball speed sets, full strike, good flight.
 *
 * Every tuning number is in TUNING / CLUB_TABLE so it can be calibrated on
 * real sessions (doc assumptions A1–A8, B1).
 *
 * Every club in the bag is graded (Nov 30 2026, decision D19). Clubs are the
 * badge keys from shared/clubs.ts (DR, 3W, 4H, 7i, PW, 52deg …). The 13 rows
 * of CLUB_TABLE are the doc's benchmarks and are used exactly as written
 * (Driver = DR, 7 Iron = 7i, PW, GW, SW …), so the worked examples still come
 * out the same (checked Nov 30: 19,000 random shots, identical grades). A
 * loft badge on a table loft (40°, 45°, 50°, 56°) gets that row's numbers but
 * is still its own club. Every other club gets its starting numbers from those rows by
 * loft (specFor): woods and hybrids along the wood rows, irons, wedges and
 * loft badges along the iron rows. Each club keeps its own shots, baseline
 * and learned numbers, so a 52° is only ever compared with that golfer's 52°.
 *
 * No club (Nov 30 2026): picking a club is optional. Shots with no club, or
 * the OTHER badge, are graded together as "No club" by gradeNoClub() below —
 * a PLACEHOLDER until Brendan's own no-club algorithm. They never touch the
 * per-club grades. The overall session grade covers every shot: each no-club
 * shot counts in the group of the club its flight looks like (Nov 30 2026),
 * so a golfer who never picks a club still gets an overall grade.
 *
 * Three scores run side by side from the first shot, with no calibration:
 * each club on its own, the whole session (overall), and no club.
 */
import type {
  ClubSessionGrade, ScoringEngine, SessionGrade, SessionOptions, Shot, ShotGrade, ShotScore
} from '../types'
import { CLUBS, NO_CLUB, clubLabel, getClub, isNoClub, sortClubs, toClubKey } from '../../../../../shared/clubs'

// ── Tuning (doc assumptions) ────────────────────────────────────────────────
export const TUNING = {
  /** A1: carry model slope change per mph away from tour speed */
  carrySlopePerMph: 0.004,
  /** A3: accuracy = 100 / (1 + (r / k)^2) */
  accuracyK: 2.1,
  /** A shot within this many yards of the target scores 100 accuracy */
  perfectYards: 1,
  /** A5: shot grade split */
  accuracyWeight: 0.7,
  resultWeight: 0.3,
  /** Strike: smash ÷ optimal; >= full → 100, falls to 0 at zero */
  strikeFull: 0.99,
  strikeZero: 0.85,
  /** A2: shots under this strike efficiency are left out of the baseline */
  baselineMinStrike: 0.92,
  /** Warm-up: shots needed before the first grade */
  warmupShots: 3,
  /** Smash above optimal + this = data error (shot dropped) */
  smashErrorMargin: 0.06,
  /** Flight penalties */
  descentPenaltyPerDeg: 10,
  driverLaunchPenaltyPerDeg: 8,
  driverSpinPenaltyPer100: 10,
  driverLaunch: [10, 17] as const,
  driverSpin: [1800, 3200] as const,
  /** A5: session split */
  session: { quality: 0.65, ballSpeed: 0.15, smash: 0.15, distance: 0.05 },
  /** Consistency needs this many shots, else Provisional (quality only) */
  minShotsForConsistency: 5,
  /** Distance check: points lost per 1% outside the club's ball-speed range */
  distancePenaltyPerPct: 10,
  /** A7: Test mode Q = mean − k × downside deviation; consistency on shots grading >= cutoff */
  testDownsideK: 0.5,
  testConsistencyCutoff: 40,
  /** A8: Live mode — EWMA weight of each new shot, rolling window for baseline + consistency */
  liveAlpha: 0.2,
  liveWindow: 10,
  /** A4: overall grade is Provisional until this many groups have this many shots */
  overallMinGroups: 3,
  overallMinShots: 8,
  /** Club check flag (doc recommendation, "needs your call"): keep flagged clubs out of the overall grade */
  holdCheckClubOut: true,
  /** 90% band */
  bandZ: 1.645
}

/** Consistency points, straight lines between the values (A3). */
const BALL_CV_POINTS: Array<[number, number]> = [[0, 100], [1, 95], [2.5, 80], [5, 50], [10, 0]]   // CV in %
const SMASH_SD_POINTS: Array<[number, number]> = [[0, 100], [0.01, 95], [0.025, 80], [0.05, 50], [0.1, 0]]

// ── Club tables (B1: benchmark guesses, replace with your own data) ─────────
export interface ClubSpec {
  /** CLUB_TABLE: the doc's row name. From specFor: the club key (7i, 52deg). */
  name: string
  group: Group
  /** Expected ball speed range (mph) — only to catch a mislabelled club */
  range: [number, number]
  /** Carry model: tour ball speed (mph) and carry per mph at that speed */
  tourV: number
  R: number
  optimalSmash: number
  /** Good-shot zone half-widths, fraction of expected carry (lateral, depth) */
  zL: number
  zD: number
  flight: { kind: 'driver' } | { kind: 'descent'; min: number }
}

export type Group = 'Driver' | 'Woods & hybrids' | 'Long irons' | 'Mid irons' | 'Scoring'
export const GROUP_WEIGHTS: Record<Group, number> = {
  Driver: 25, 'Woods & hybrids': 15, 'Long irons': 15, 'Mid irons': 25, Scoring: 20
}

const d = (min: number) => ({ kind: 'descent' as const, min })
export const CLUB_TABLE: ClubSpec[] = [
  { name: 'Driver', group: 'Driver', range: [100, 185], tourV: 167, R: 1.68, optimalSmash: 1.49, zL: 0.10, zD: 0.10, flight: { kind: 'driver' } },
  { name: '3 Wood', group: 'Woods & hybrids', range: [95, 170], tourV: 158, R: 1.56, optimalSmash: 1.47, zL: 0.09, zD: 0.09, flight: d(35) },
  { name: '5 Wood', group: 'Woods & hybrids', range: [90, 163], tourV: 152, R: 1.55, optimalSmash: 1.46, zL: 0.09, zD: 0.09, flight: d(35) },
  { name: 'Hybrid', group: 'Woods & hybrids', range: [88, 160], tourV: 146, R: 1.53, optimalSmash: 1.45, zL: 0.09, zD: 0.09, flight: d(35) },
  { name: '4 Iron', group: 'Long irons', range: [85, 152], tourV: 140, R: 1.47, optimalSmash: 1.41, zL: 0.08, zD: 0.08, flight: d(40) },
  { name: '5 Iron', group: 'Long irons', range: [82, 147], tourV: 135, R: 1.45, optimalSmash: 1.39, zL: 0.08, zD: 0.08, flight: d(40) },
  { name: '6 Iron', group: 'Mid irons', range: [78, 140], tourV: 128, R: 1.44, optimalSmash: 1.37, zL: 0.07, zD: 0.07, flight: d(44) },
  { name: '7 Iron', group: 'Mid irons', range: [72, 132], tourV: 120, R: 1.43, optimalSmash: 1.34, zL: 0.07, zD: 0.07, flight: d(44) },
  { name: '8 Iron', group: 'Mid irons', range: [68, 126], tourV: 115, R: 1.40, optimalSmash: 1.31, zL: 0.07, zD: 0.07, flight: d(44) },
  { name: '9 Iron', group: 'Scoring', range: [64, 120], tourV: 109, R: 1.37, optimalSmash: 1.28, zL: 0.06, zD: 0.05, flight: d(47) },
  { name: 'PW', group: 'Scoring', range: [58, 113], tourV: 102, R: 1.34, optimalSmash: 1.24, zL: 0.06, zD: 0.05, flight: d(47) },
  { name: 'GW', group: 'Scoring', range: [52, 107], tourV: 96, R: 1.30, optimalSmash: 1.20, zL: 0.06, zD: 0.05, flight: d(47) },
  { name: 'SW', group: 'Scoring', range: [46, 100], tourV: 90, R: 1.22, optimalSmash: 1.15, zL: 0.06, zD: 0.05, flight: d(47) }
]

// ── Every other club, from the table by loft ────────────────────────────────
/** Club key of each CLUB_TABLE row (shared/clubs.ts) */
const TABLE_KEY: Record<string, string> = {
  Driver: 'DR', '3 Wood': '3W', '5 Wood': '5W', Hybrid: 'Hybrid',
  '4 Iron': '4i', '5 Iron': '5i', '6 Iron': '6i', '7 Iron': '7i', '8 Iron': '8i', '9 Iron': '9i',
  PW: 'PW', GW: 'GW', SW: 'SW'
}
const row = (name: string): ClubSpec => CLUB_TABLE.find((c) => c.name === name)!
/** Rows that set the numbers between them, by loft. Woods/hybrids and irons/wedges each have their own line. */
const WOOD_LINE: Array<[number, ClubSpec]> = [[10.5, row('Driver')], [15, row('3 Wood')], [18, row('5 Wood')], [21, row('Hybrid')]]
const IRON_LINE: Array<[number, ClubSpec]> = [
  [22, row('4 Iron')], [25, row('5 Iron')], [28, row('6 Iron')], [31, row('7 Iron')], [35, row('8 Iron')],
  [40, row('9 Iron')], [45, row('PW')], [50, row('GW')], [56, row('SW')]
]
/** Sane limits when a club sits past the end of a line (a 72° or a 9 hybrid) */
const LIMITS = { tourV: [50, 175], R: [0.8, 1.8], optimalSmash: [1.0, 1.5], z: [0.04, 0.12], rangeLo: 25, rangeSpan: 30 } as const

/** Straight line through the two nearest rows (beyond the ends: the end segment, extended). */
function along(line: Array<[number, ClubSpec]>, loft: number, pick: (c: ClubSpec) => number): number {
  let i = 1
  while (i < line.length - 1 && loft > line[i][0]) i++
  const [x0, c0] = line[i - 1]
  const [x1, c1] = line[i]
  if (loft === x0) return pick(c0)
  if (loft === x1) return pick(c1)
  return pick(c0) + ((loft - x0) / (x1 - x0)) * (pick(c1) - pick(c0))
}

const round = (v: number, d: number): number => Math.round(v * 10 ** d) / 10 ** d
const lim = (v: number, [lo, hi]: readonly [number, number]): number => Math.max(lo, Math.min(hi, v))

function groupFor(key: string, kind: string, loft: number): Group {
  if (key === 'DR' || key === '1W' || key === 'MINI') return 'Driver'
  if (kind === 'wood' || kind === 'hybrid') return 'Woods & hybrids'
  if (loft <= 25) return 'Long irons'
  if (loft <= 35) return 'Mid irons'
  return 'Scoring'
}

const specCache = new Map<string, ClubSpec | null>()

/**
 * The grading numbers for a club key. Table clubs use their row exactly;
 * other clubs are worked out along the wood or iron line at their loft.
 * null for clubs that aren't graded (putters, chipper, OTHER, FW/Iron/Wedge
 * tags without a number).
 */
export function specFor(key: string): ClubSpec | null {
  if (specCache.has(key)) return specCache.get(key)!
  const def = getClub(key)
  let spec: ClubSpec | null = null
  if (def && def.scored && def.loft !== null) {
    const tableRow = CLUB_TABLE.find((c) => TABLE_KEY[c.name] === def.key)
    if (tableRow) {
      spec = { ...tableRow, name: def.key }
    } else if (def.key === '1W') {
      spec = { ...row('Driver'), name: def.key }
    } else {
      const woodish = def.kind === 'wood' || def.kind === 'hybrid'
      const line = woodish ? WOOD_LINE : IRON_LINE
      const loft = def.loft
      const at = (pick: (c: ClubSpec) => number): number => along(line, loft, pick)
      const lo = Math.max(LIMITS.rangeLo, Math.round(at((c) => c.range[0])))
      const hi = Math.max(lo + LIMITS.rangeSpan, Math.round(at((c) => c.range[1])))
      const descentMin = (c: ClubSpec): number => (c.flight.kind === 'descent' ? c.flight.min : 35)
      spec = {
        name: def.key,
        group: groupFor(def.key, def.kind, loft),
        range: [lo, hi],
        tourV: round(lim(at((c) => c.tourV), LIMITS.tourV), 1),
        R: round(lim(at((c) => c.R), LIMITS.R), 3),
        optimalSmash: round(lim(at((c) => c.optimalSmash), LIMITS.optimalSmash), 3),
        zL: round(lim(at((c) => c.zL), LIMITS.z), 3),
        zD: round(lim(at((c) => c.zD), LIMITS.z), 3),
        flight: woodish && loft <= 12 ? { kind: 'driver' } : d(Math.round(at(descentMin)))
      }
    }
  }
  specCache.set(key, spec)
  return spec
}

/** Accepts club keys and common spellings: "7i", "7 Iron", "3W", "P", "Pitching wedge", "56°", "52deg" … */
export function findClub(name: string): ClubSpec | undefined {
  const key = toClubKey(name)
  return (key && specFor(key)) || undefined
}

// ── Small math helpers ──────────────────────────────────────────────────────
const clamp = (v: number, lo = 0, hi = 100): number => Math.max(lo, Math.min(hi, v))
const mean = (a: number[]): number => a.reduce((s, x) => s + x, 0) / a.length
function median(a: number[]): number {
  const s = [...a].sort((x, y) => x - y)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
/** Sample standard deviation (n − 1), as in the doc's worked examples */
function sd(a: number[]): number {
  if (a.length < 2) return 0
  const m = mean(a)
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1))
}
function interp(x: number, pts: Array<[number, number]>): number {
  if (x <= pts[0][0]) return pts[0][1]
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i]
    const [x0, y0] = pts[i - 1]
    if (x <= x1) return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0)
  }
  return pts[pts.length - 1][1]
}
const r1 = (v: number): number => Math.round(v * 10) / 10

// ── Per-shot grade ──────────────────────────────────────────────────────────
/** 1. The target: expected carry E from the reference ball speed */
export function expectedCarry(club: ClubSpec, vRef: number): number {
  return vRef * (club.R - TUNING.carrySlopePerMph * (club.tourV - vRef))
}

export function smashOf(shot: Shot): number | undefined {
  const m = shot.metrics
  if (m.smashFactor !== undefined) return m.smashFactor
  if (m.ballSpeed !== undefined && m.clubSpeed) return m.ballSpeed / m.clubSpeed
  return undefined
}

/** 3a. Strike: smash ÷ optimal smash */
export function strikePoints(club: ClubSpec, smash: number): number {
  const eff = smash / club.optimalSmash
  if (eff >= TUNING.strikeFull) return 100
  return clamp(((eff - TUNING.strikeZero) / (TUNING.strikeFull - TUNING.strikeZero)) * 100)
}

/** 3b. Flight window. Returns undefined when the needed data is missing. */
export function flightPoints(club: ClubSpec, shot: Shot): { value: number; detail: string } | undefined {
  const m = shot.metrics
  if (club.flight.kind === 'driver') {
    if (m.launchAngle === undefined && m.spinRate === undefined) return undefined
    let pts = 100
    const parts: string[] = []
    if (m.launchAngle !== undefined) {
      const [lo, hi] = TUNING.driverLaunch
      const out = m.launchAngle < lo ? lo - m.launchAngle : m.launchAngle > hi ? m.launchAngle - hi : 0
      pts -= out * TUNING.driverLaunchPenaltyPerDeg
      parts.push(`launch ${r1(m.launchAngle)}° (window ${lo}–${hi}°)`)
    }
    if (m.spinRate !== undefined) {
      const [lo, hi] = TUNING.driverSpin
      const out = m.spinRate < lo ? lo - m.spinRate : m.spinRate > hi ? m.spinRate - hi : 0
      pts -= (out / 100) * TUNING.driverSpinPenaltyPer100
      parts.push(`spin ${Math.round(m.spinRate)} rpm (window ${lo}–${hi})`)
    }
    return { value: clamp(pts), detail: parts.join(', ') }
  }
  if (m.landingAngle === undefined) return undefined
  const short = Math.max(0, club.flight.min - m.landingAngle)
  return { value: clamp(100 - short * TUNING.descentPenaltyPerDeg), detail: `descent ${r1(m.landingAngle)}° (min ${club.flight.min}°)` }
}

/** Grades one shot against a reference ball speed. */
export function gradeShot(club: ClubSpec, shot: Shot, vRef: number): ShotScore {
  const m = shot.metrics
  const E = expectedCarry(club, vRef)
  const offline = m.offline ?? 0
  const depth = (m.carry ?? 0) - E
  const miss = Math.hypot(offline, depth)
  let accuracy: number
  if (miss <= TUNING.perfectYards) accuracy = 100
  else {
    const r = Math.hypot(offline / (club.zL * E), depth / (club.zD * E))
    accuracy = 100 / (1 + (r / TUNING.accuracyK) ** 2)
  }

  const smash = smashOf(shot)
  const strike = smash !== undefined ? strikePoints(club, smash) : undefined
  const flight = flightPoints(club, shot)
  const resultParts = [strike, flight?.value].filter((v): v is number => v !== undefined)
  const result = resultParts.length ? mean(resultParts) : undefined
  const total = result !== undefined
    ? TUNING.accuracyWeight * accuracy + TUNING.resultWeight * result
    : accuracy

  const side = offline > 0.05 ? `${r1(offline)} R` : offline < -0.05 ? `${r1(-offline)} L` : 'on line'
  const deep = depth >= 0 ? `${r1(depth)} long` : `${r1(-depth)} short`
  const breakdown: ShotScore['breakdown'] = [
    { label: 'Accuracy (70%)', value: accuracy, detail: `Target ${Math.round(E)} yd · ${deep}, ${side}${m.offline === undefined ? ' (no offline data)' : ''}` },
    { label: 'Strike', value: strike ?? 0, detail: smash !== undefined ? `Smash ${smash.toFixed(2)} of ${club.optimalSmash.toFixed(2)} optimal` : 'No smash / club speed data' },
    { label: 'Flight', value: flight?.value ?? 0, detail: flight?.detail ?? 'No flight data' }
  ]
  const fp = m.faceToPath
  return {
    total,
    target: E,
    breakdown,
    notes: [
      result === undefined ? 'No strike or flight data: graded on accuracy alone.' : '',
      fp !== undefined ? `Face to path ${r1(fp)}° (shown only, no weight).` : ''
    ].filter(Boolean).join(' ') || undefined
  }
}

// ── Session ─────────────────────────────────────────────────────────────────
interface ShotRow { shot: Shot; smash?: number; eligible: boolean }

// ── No club (PLACEHOLDER — replace with Brendan's no-club algorithm) ────────
/** Typical launch angle (°) per CLUB_TABLE row, only for guessing a no-club shot's club */
const TYPICAL_LAUNCH: Record<string, number> = {
  Driver: 12, '3 Wood': 11, '5 Wood': 12, Hybrid: 13, '4 Iron': 14, '5 Iron': 15, '6 Iron': 17,
  '7 Iron': 19, '8 Iron': 21, '9 Iron': 24, PW: 27, GW: 29, SW: 32
}

/**
 * "What club the ball flight looks like": the CLUB_TABLE row that best fits
 * the shot's ball speed (middle of the row's range), its carry for that speed,
 * and its launch angle when there is one. Each part is measured in its own
 * rough unit (half the speed range, 8% of carry, 3° of launch) and added up.
 */
export function flightLikeSpec(ballSpeed: number, carry: number, launch?: number): ClubSpec {
  let best = CLUB_TABLE[0]
  let bestErr = Infinity
  for (const row of CLUB_TABLE) {
    const [lo, hi] = row.range
    const E = expectedCarry(row, ballSpeed)
    let err = Math.abs(ballSpeed - (lo + hi) / 2) / ((hi - lo) / 2) + Math.abs(carry - E) / (0.08 * Math.max(E, 1))
    if (launch !== undefined) err += Math.abs(launch - TYPICAL_LAUNCH[row.name]) / 3
    if (err < bestErr) { best = row; bestErr = err }
  }
  return best
}

/**
 * Grades every no-club shot on its own (no baseline needed): the target is
 * set from the shot's own ball speed and the club its flight looks like, so
 * the grade is mostly direction (offline) + strike + flight. The session row
 * is the average of those grades (Live: plus a running grade).
 *
 * To plug in a new no-club algorithm, replace this function: it gets the
 * no-club shots in the order they were hit and fills `out` / returns the row.
 */
function gradeNoClub(
  shots: Shot[], opts: SessionOptions, out: Record<string, ShotGrade>
): { row: ClubSessionGrade; byGroup: Map<Group, { sum: number; shots: number }> } | null {
  const graded: Array<{ shot: Shot; score: ShotScore; group: Group }> = []
  for (const shot of shots) {
    const m = shot.metrics
    if (m.ballSpeed === undefined || m.carry === undefined) {
      out[shot.id] = { status: 'invalid', message: 'Needs ball speed and carry to grade.' }; continue
    }
    const spec = flightLikeSpec(m.ballSpeed, m.carry, m.launchAngle)
    const smash = smashOf(shot)
    if (smash !== undefined && smash > CLUB_TABLE[0].optimalSmash + TUNING.smashErrorMargin) {
      out[shot.id] = { status: 'invalid', message: `Smash ${smash.toFixed(2)} is above what any club can do — likely a misread.` }; continue
    }
    const g = gradeShot(spec, shot, m.ballSpeed)
    const note = `No club picked: graded as a ${clubLabel(TABLE_KEY[spec.name] ?? spec.name)} by its flight.`
    const score: ShotScore = { ...g, notes: [note, g.notes].filter(Boolean).join(' ') }
    out[shot.id] = { status: 'graded', live: score, final: score }
    graded.push({ shot, score, group: spec.group })
  }
  if (!graded.length) return null

  const n = graded.length
  const grades = graded.map((x) => x.score.total)
  const live = opts.mode === 'live'
  const m = mean(grades)
  let quality = m
  let detail = `Average of ${n} shot grade${n === 1 ? '' : 's'} (each graded as the club its flight looks like)`
  if (!live) {
    const down = Math.sqrt(grades.reduce((s, x) => s + Math.min(0, x - m) ** 2, 0) / n)
    quality = m - TUNING.testDownsideK * down
    detail = `Mean ${r1(m)} − ${TUNING.testDownsideK} × downside ${r1(down)}`
  }
  let running: number | undefined
  if (live) for (const x of grades) running = running === undefined ? x : TUNING.liveAlpha * x + (1 - TUNING.liveAlpha) * running
  const testTotal = !live ? Math.max(1, opts.testShots ?? 15) : undefined
  const testDone = testTotal !== undefined && n >= testTotal
  // For the overall grade: each shot in the group of the club its flight looks like
  const byGroup = new Map<Group, { sum: number; shots: number }>()
  for (const x of graded) {
    const g = byGroup.get(x.group) ?? { sum: 0, shots: 0 }
    g.sum += x.score.total
    g.shots++
    byGroup.set(x.group, g)
  }
  const row: ClubSessionGrade = {
    club: NO_CLUB,
    group: 'No club',
    shots: n,
    grade: testTotal !== undefined && !testDone ? undefined : quality,
    provisional: n < TUNING.minShotsForConsistency,
    band: n >= 2 ? TUNING.bandZ * 0.65 * sd(grades) / Math.sqrt(n) : undefined,
    breakdown: [{ label: 'Shot quality', value: quality, weight: 1, detail }],
    flags: [],
    running,
    test: testTotal !== undefined ? { done: Math.min(n, testTotal), total: testTotal } : undefined
  }
  return { row, byGroup }
}

/** Reference speed from the shots so far: median of baseline-eligible shots (fallback: all). */
function refSpeed(rows: ShotRow[]): number {
  const el = rows.filter((r) => r.eligible).map((r) => r.shot.metrics.ballSpeed!)
  return median(el.length ? el : rows.map((r) => r.shot.metrics.ballSpeed!))
}

function distanceCheck(club: ClubSpec, medSpeed: number): { points: number; pctOut: number } {
  const [lo, hi] = club.range
  const pctOut = medSpeed < lo ? ((lo - medSpeed) / lo) * 100 : medSpeed > hi ? ((medSpeed - hi) / hi) * 100 : 0
  return { points: clamp(100 - pctOut * TUNING.distancePenaltyPerPct), pctOut }
}

function gradeSession(shots: Shot[], opts: SessionOptions): SessionGrade {
  const out: Record<string, ShotGrade> = {}
  const byClub = new Map<ClubSpec, ShotRow[]>()
  const noClub: Shot[] = []

  // Sort out what can be graded; data errors are dropped before anything is computed.
  for (const shot of shots) {
    if (isNoClub(shot.club)) { noClub.push(shot); continue }
    const club = findClub(shot.club)
    if (!club) { out[shot.id] = { status: 'unscored', message: `${clubLabel(toClubKey(shot.club) || shot.club)} isn't graded.` }; continue }
    const m = shot.metrics
    const smash = smashOf(shot)
    if (m.ballSpeed === undefined || m.carry === undefined) {
      out[shot.id] = { status: 'invalid', message: 'Needs ball speed and carry to grade.' }; continue
    }
    if (smash !== undefined && smash > club.optimalSmash + TUNING.smashErrorMargin) {
      out[shot.id] = { status: 'invalid', message: `Smash ${smash.toFixed(2)} is above what a ${clubLabel(club.name)} can do — likely a misread.` }; continue
    }
    const eligible = smash === undefined || smash / club.optimalSmash >= TUNING.baselineMinStrike
    const list = byClub.get(club) ?? []
    list.push({ shot, smash, eligible })
    byClub.set(club, list)
  }

  const live = opts.mode === 'live'
  const clubs: ClubSessionGrade[] = []
  const medians = new Map<ClubSpec, number>()

  for (const [club, rows] of byClub) {
    const n = rows.length
    // Live grades: graded when they land against the baseline at that moment.
    // Shots 1–2 wait; at shot 3 the first three get graded together.
    const liveGrades: Array<number | undefined> = []
    for (let i = 0; i < n; i++) {
      if (i + 1 < TUNING.warmupShots) {
        // graded later, when shot 3 lands (if it has)
        liveGrades.push(undefined)
        continue
      }
      const upTo = rows.slice(0, i + 1)
      const window = live ? upTo.slice(-TUNING.liveWindow) : upTo
      const v = refSpeed(window)
      const g = gradeShot(club, rows[i].shot, v)
      out[rows[i].shot.id] = { status: 'graded', live: g }
      liveGrades[i] = g.total
      if (i + 1 === TUNING.warmupShots) {
        for (let j = 0; j < i; j++) {
          const gj = gradeShot(club, rows[j].shot, v)
          out[rows[j].shot.id] = { status: 'graded', live: gj }
          liveGrades[j] = gj.total
        }
      }
    }
    if (n < TUNING.warmupShots) {
      for (const r of rows) out[r.shot.id] = { status: 'baseline', message: `Setting baseline (${n} of ${TUNING.warmupShots} shots with this club).` }
      clubs.push({ club: club.name, group: club.group, shots: n, provisional: true, breakdown: [], flags: [] })
      continue
    }

    // Final grades: every shot regraded against the session median.
    const vFinal = refSpeed(rows)
    const finals = rows.map((r) => gradeShot(club, r.shot, vFinal))
    rows.forEach((r, i) => { out[r.shot.id] = { ...out[r.shot.id], final: finals[i] } })
    const grades = finals.map((g) => g.total)
    const medSpeed = median(rows.map((r) => r.shot.metrics.ballSpeed!))
    medians.set(club, medSpeed)

    // Shot quality
    const m = mean(grades)
    let quality = m
    let qDetail = `Average of ${n} shot grades`
    if (!live) {
      const down = Math.sqrt(grades.reduce((s, g) => s + Math.min(0, g - m) ** 2, 0) / n)
      quality = m - TUNING.testDownsideK * down
      qDetail = `Mean ${r1(m)} − ${TUNING.testDownsideK} × downside ${r1(down)}`
    }

    // Consistency set: shots grading >= cutoff (a shank is punished once, through
    // quality); Live mode also only looks at the last 10 shots.
    const keep = rows.filter((_, i) => grades[i] >= TUNING.testConsistencyCutoff)
    const consRows = live ? keep.slice(-TUNING.liveWindow) : keep
    const speeds = consRows.map((r) => r.shot.metrics.ballSpeed!)
    const smashes = consRows.map((r) => r.smash).filter((s): s is number => s !== undefined)
    const cv = speeds.length >= 2 ? (sd(speeds) / mean(speeds)) * 100 : 0
    const smashSd = sd(smashes)
    const bsPts = interp(cv, BALL_CV_POINTS)
    const smPts = interp(smashSd, SMASH_SD_POINTS)
    const dc = distanceCheck(club, medSpeed)

    const W = TUNING.session
    const provisional = n < TUNING.minShotsForConsistency
    const smashOk = smashes.length >= 2
    let grade: number
    const breakdown: ClubSessionGrade['breakdown'] = [{ label: 'Shot quality', value: quality, weight: provisional ? 1 : W.quality, detail: qDetail }]
    if (provisional) {
      grade = quality
    } else {
      // No smash data → its 15% is shared out over the other parts
      const wSm = smashOk ? W.smash : 0
      const wSum = W.quality + W.ballSpeed + wSm + W.distance
      grade = (W.quality * quality + W.ballSpeed * bsPts + wSm * smPts + W.distance * dc.points) / wSum
      breakdown.push(
        { label: 'Ball speed consistency', value: bsPts, weight: W.ballSpeed, detail: `CV ${cv.toFixed(2)}%` },
        { label: 'Smash consistency', value: smashOk ? smPts : 0, weight: wSm, detail: smashOk ? `SD ${smashSd.toFixed(3)}` : 'No smash data' },
        { label: 'Distance check', value: dc.points, weight: W.distance, detail: `Median ${r1(medSpeed)} mph (range ${club.range[0]}–${club.range[1]})` }
      )
    }

    const flags: string[] = []
    if (dc.pctOut > 0) flags.push(`Check club: ${r1(medSpeed)} mph is outside the ${clubLabel(club.name)} range`)

    // Live mode running grade (recent shots count most)
    let running: number | undefined
    if (live) {
      for (const g of liveGrades) if (g !== undefined) running = running === undefined ? g : TUNING.liveAlpha * g + (1 - TUNING.liveAlpha) * running
    }

    const testTotal = !live ? Math.max(1, opts.testShots ?? 15) : undefined
    const testDone = testTotal !== undefined && n >= testTotal
    clubs.push({
      club: club.name,
      group: club.group,
      shots: n,
      grade: testTotal !== undefined && !testDone ? undefined : grade,
      provisional,
      band: n >= 2 ? TUNING.bandZ * 0.65 * sd(grades) / Math.sqrt(n) : undefined,
      breakdown,
      flags,
      vRef: vFinal,
      expectedCarry: expectedCarry(club, vFinal),
      running,
      test: testTotal !== undefined ? { done: Math.min(n, testTotal), total: testTotal } : undefined
    })
  }

  // Club check: ball speed out of order with the golfer's other clubs
  // (longest first by benchmark speed; clubs that share one, like GW and AW, aren't compared)
  const ordered = [...medians.keys()].sort((a, b) => b.tourV - a.tourV)
  for (let i = 0; i < ordered.length; i++) {
    for (let j = i + 1; j < ordered.length; j++) {
      const longer = ordered[i]; const shorter = ordered[j]
      if (longer.tourV - shorter.tourV < 0.5) continue
      if (medians.get(shorter)! > medians.get(longer)!) {
        for (const c of [longer, shorter]) {
          const cg = clubs.find((x) => x.club === c.name)
          const msg = `Check club: ${clubLabel(shorter.name)} (${r1(medians.get(shorter)!)} mph) is faster than ${clubLabel(longer.name)} (${r1(medians.get(longer)!)} mph)`
          if (cg && !cg.flags.includes(msg)) cg.flags.push(msg)
        }
      }
    }
  }

  // Sort clubs in bag order
  const order = sortClubs(clubs.map((c) => c.club))
  clubs.sort((a, b) => order.indexOf(a.club) - order.indexOf(b.club))

  // No club: its own row, after the clubs
  const nc = gradeNoClub(noClub, opts, out)

  // Overall grade: club groups, weighted, missing groups rescaled. No-club
  // shots count in the group their flight looks like (once their row has a grade).
  const groups = new Map<string, { sum: number; shots: number }>()
  if (nc && nc.row.grade !== undefined) {
    for (const [group, x] of nc.byGroup) groups.set(group, { sum: x.sum, shots: x.shots })
  }
  for (const c of clubs) {
    if (c.grade === undefined) continue
    if (TUNING.holdCheckClubOut && c.flags.length) continue
    const g = groups.get(c.group) ?? { sum: 0, shots: 0 }
    g.sum += c.grade * c.shots
    g.shots += c.shots
    groups.set(c.group, g)
  }
  let overall: SessionGrade['overall']
  if (groups.size) {
    const rows = [...groups].map(([group, g]) => ({ group, weight: GROUP_WEIGHTS[group as Group], grade: g.sum / g.shots, shots: g.shots }))
    const wSum = rows.reduce((s, r) => s + r.weight, 0)
    const grade = rows.reduce((s, r) => s + r.grade * r.weight, 0) / wSum
    const full = rows.filter((r) => r.shots >= TUNING.overallMinShots).length
    const held = clubs.filter((c) => c.grade !== undefined && c.flags.length).length
    overall = {
      grade,
      provisional: full < TUNING.overallMinGroups,
      groups: rows,
      note: held && TUNING.holdCheckClubOut ? `${held} club${held > 1 ? 's' : ''} held out until the club is checked.` : undefined
    }
  }

  if (nc) {
    clubs.push(nc.row)
    if (overall && nc.row.grade !== undefined) {
      const note = `Includes ${nc.row.shots} no-club shot${nc.row.shots === 1 ? '' : 's'}, each counted as the club its flight looks like.`
      overall.note = overall.note ? `${overall.note} ${note}` : note
    }
  }

  return { shots: out, clubs, overall }
}

export const golfSkillRating: ScoringEngine = {
  id: 'golf-skill-rating',
  name: 'Golf Skill Rating',
  version: '2.0-beta',
  requires: ['ballSpeed', 'carry', 'offline'],
  /** Every graded club key, longest first (the UI shows the player's bag instead when there is one) */
  clubs: sortClubs(CLUBS.filter((c) => c.scored).map((c) => c.key)),
  gradeSession
}
