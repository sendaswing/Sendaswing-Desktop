/**
 * The validation bot (Validate.cs) and the roll-out it uses for the landing check
 * (Rollout.Simulate in BallPhysics.cs). Every generated hole has to pass before a player sees it.
 *  - Scratch: tee 260, fairway wood 240, approach up to 230. Must reach the green in regulation.
 *  - Short hitter: tee 200, 180, 165. Must reach the green in one shot over regulation.
 * Then the green (size, pin slope, steepness), the tee, and generation 3's extra checks.
 */
import { getBiome } from './biomes'
import { fastestStimp } from './conditions'
import { add, distance, dot, headingAt, normalize, pointAlong, rightOf, scale, sub } from './geometry'
import type { Vec2 } from './geometry'
import { greenLocal, greenSlope } from './green'
import type { Hole } from './hole'
import { hypot, jsRound, smoothstep } from './jsmath'
import { blobValue } from './shapes'
import { SURFACE_INFO, areaStatsAt, cellIndex, slopeAt, surfaceAt } from './terrain'
import { BiomeId, DESIGN_GENERATION, GreenStyle, Surface } from './types'

export interface BotProfile {
  name: string
  carries: number[]
  extraShots: number
}

export interface BotShot {
  from: Vec2
  to: Vec2
  yards: number
  kind: 'approach' | 'layup'
  safe: number
  penalty: number
}

export interface BotRound {
  bot: string
  shots: BotShot[]
  reachedGreen: boolean
  failure: string | null
}

export interface Validation {
  ok: boolean
  reasons: string[]
  scratch: BotRound
  short: BotRound
  greenArea: number
  pinSlope: number
  greenSlope90: number
}

export const SCRATCH_BOT: BotProfile = { name: 'Scratch', carries: [260, 240, 230], extraShots: 0 }
export const SHORT_BOT: BotProfile = { name: 'Short hitter', carries: [200, 180, 165], extraShots: 1 }

const LAYUP_RADIUS = 14
const APPROACH_RADIUS = 8
const F0 = (v: number): string => String(jsRound(v))
const F1 = (v: number): string => v.toFixed(1)

export function playBot(hole: Hole, bot: BotProfile): BotRound {
  const regulation = hole.par - 2
  const allowed = regulation + bot.extraShots
  const shots: BotShot[] = []
  let pos = hole.tee
  let s = 0
  for (let n = 0; n < allowed; n++) {
    const carry = bot.carries[Math.min(n, bot.carries.length - 1)]
    if (distance(pos, hole.pin) <= carry) {
      const at = areaStatsAt(hole.grid, hole.pin, APPROACH_RADIUS)
      const onTarget = at.share[Surface.Green] + at.share[Surface.Fringe]
      if (onTarget >= 0.45 && at.penalty <= 0.15) {
        shots.push({ from: pos, to: hole.pin, yards: jsRound(distance(pos, hole.pin)), kind: 'approach', safe: at.safe, penalty: at.penalty })
        return { bot: bot.name, shots, reachedGreen: true, failure: null }
      }
      if (n === allowed - 1)
        return { bot: bot.name, shots, reachedGreen: false, failure: `the green is too well guarded to hit from ${F0(distance(pos, hole.pin))} yds` }
    }
    const layup = findLayup(hole, pos, s, carry, n === 0)
    if (layup === null) return { bot: bot.name, shots, reachedGreen: false, failure: `no safe landing area within ${carry} yds of shot ${n + 1}` }
    shots.push({ from: pos, to: layup.point, yards: jsRound(distance(pos, layup.point)), kind: 'layup', safe: layup.safe, penalty: layup.penalty })
    pos = layup.point
    s = layup.along
  }
  return { bot: bot.name, shots, reachedGreen: false, failure: `can't reach the green in ${allowed} shot${allowed === 1 ? '' : 's'}` }
}

const LAYUP_OFFSETS = [0, -8, 8, -15, 15]

function findLayup(hole: Hole, pos: Vec2, s: number, carry: number, teeShot: boolean): { point: Vec2; along: number; safe: number; penalty: number } | null {
  const end = hole.yards - 40
  const minAdvance = 60
  for (let target = Math.min(s + carry, end); target >= s + minAdvance; target -= 8) {
    const onLine = pointAlong(hole.path, target)
    const across = rightOf(headingAt(hole.path, target))
    for (const offset of LAYUP_OFFSETS) {
      const p = add(onLine, scale(across, offset))
      if (distance(pos, p) > carry) continue
      const at = areaStatsAt(hole.grid, p, LAYUP_RADIUS)
      const fairwayOk = !teeShot || hole.par === 3 || at.share[Surface.Fairway] >= 0.3
      if (at.safe >= 0.6 && at.penalty <= 0.08 && fairwayOk) return { point: p, along: target, safe: at.safe, penalty: at.penalty }
    }
  }
  return null
}

export function validateHole(hole: Hole): Validation {
  const reasons: string[] = []
  const scratch = playBot(hole, SCRATCH_BOT)
  const shortRound = playBot(hole, SHORT_BOT)
  if (!scratch.reachedGreen) reasons.push(`Scratch bot: ${scratch.failure}`)
  if (!shortRound.reachedGreen) reasons.push(`Short hitter: ${shortRound.failure}`)

  const grid = hole.grid
  const slopes: number[] = []
  let greenArea = 0
  for (let cy = 0; cy < grid.height; cy++)
    for (let cx = 0; cx < grid.width; cx++) {
      if (grid.surface[cy * grid.width + cx] !== Surface.Green) continue
      greenArea += 1
      const p = { x: cx + 0.5, y: cy + 0.5 }
      if (blobValue(hole.green, p) <= 0.85) slopes.push(slopeAt(grid, p).percent)
    }
  slopes.sort((a, b) => a - b)
  const greenSlope90 = slopes.length > 0 ? slopes[Math.floor(slopes.length * 0.9)] : 0
  const pinSlope = slopeAt(grid, hole.pin).percent
  if (greenArea < 200) reasons.push(`green too small (${greenArea} sq yds)`)
  if (greenArea > (hole.generation >= 2 ? 2000 : 1300)) reasons.push(`green too big (${greenArea} sq yds)`)
  if (pinSlope > 3.5) reasons.push(`pin on a ${F1(pinSlope)}% slope`)
  let steepLimit = getBiome(hole.biome).greenStyle === GreenStyle.Tiered ? 8 : hole.generation >= 3 && hole.biome === BiomeId.Parkland ? 6.5 : 6
  if (hole.generation === DESIGN_GENERATION) steepLimit *= Math.min(1, 11.5 / hole.conditions.stimp)
  // Generation 6: held to the biome's fastest green, whatever today's speed, so the day never changes the layout.
  if (hole.generation > DESIGN_GENERATION) steepLimit *= Math.min(1, 11.5 / fastestStimp(hole.biome))
  if (greenSlope90 > steepLimit) reasons.push(`putting surface too steep (${F1(greenSlope90)}%)`)

  const teeArea = areaStatsAt(grid, hole.tee, 3)
  if (teeArea.share[Surface.Tee] < 0.8) reasons.push('tee box is blocked')
  if (hole.generation >= 3) generation3(hole, reasons)

  return { ok: reasons.length === 0, reasons, scratch, short: shortRound, greenArea, pinSlope, greenSlope90 }
}

/** Most a tee platform may tilt, percent. */
export const TEE_MAX_SLOPE = 2.5

function generation3(hole: Hole, reasons: string[]): void {
  const grid = hole.grid
  const dir = hole.teeDirection
  const right = rightOf(dir)
  let maxTeeSlope = 0
  for (let a = -5; a <= 5; a += 2.5)
    for (let b = -3.5; b <= 3.5; b += 1.75)
      maxTeeSlope = Math.max(maxTeeSlope, slopeAt(grid, add(hole.tee, add(scale(dir, a), scale(right, b)))).percent)
  if (maxTeeSlope > TEE_MAX_SLOPE) reasons.push(`tee platform tilts ${F1(maxTeeSlope)}%`)
  let trees = 0
  let wet = 0
  for (let y = hole.tee.y - 30; y <= hole.tee.y + 30; y++)
    for (let x = hole.tee.x - 30; x <= hole.tee.x + 30; x++) {
      const p = { x: x + 0.5, y: y + 0.5 }
      const rel = sub(p, hole.tee)
      const d = hypot(Math.max(0, Math.abs(dot(rel, dir)) - 6), Math.max(0, Math.abs(dot(rel, right)) - 4.5))
      const s = surfaceAt(grid, p)
      if (d <= 20 && s === Surface.Trees) trees++
      if (d <= 10 && s === Surface.Water) wet++
    }
  if (trees > 0) reasons.push(`${trees} tree cells within 20 yds of the tee`)
  if (wet > 0) reasons.push('water right by the tee')
  const W = grid.width
  const H = grid.height
  const S = grid.surface
  let sandInWater = 0
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x
      if (S[i] !== Surface.Bunker) continue
      if (S[i - 1] === Surface.Water || S[i + 1] === Surface.Water || S[i - W] === Surface.Water || S[i + W] === Surface.Water) sandInWater++
    }
  // Generation 6 island holes have beaches: sand meeting the water is the point there.
  const beaches = hole.generation >= 6 && hole.biome === BiomeId.Islands
  if (sandInWater > 0 && !beaches) reasons.push(`bunker touching water (${sandInWater} cells)`)
  const pinsNeeded = hole.island ? 2 : 3
  if (hole.pinCandidates.length < pinsNeeded) reasons.push(`only ${hole.pinCandidates.length} valid pin positions`)
  if (hole.par !== 3) {
    const { usable, why } = landingUsable(hole)
    if (usable < 0.6) reasons.push(`tee-shot landing area sheds the ball (${why})`)
  }
}

/**
 * The driver the landing check flies (Birdies BallFlight.For(driver, 0.95) and LaunchFor): landing
 * speeds along the ground and downward (yd/s) and launch spin (rpm), exported from the engine.
 */
export const LANDING_DRIVER = { landVh: 25.760660276558177, landVv: 19.991205282360493, spin: 2686 }

/** Share of driver tee shots, landed across the fairway where a good drive comes down, that finish on safe ground. */
export function landingUsable(hole: Hole): { usable: number; why: string } {
  const s = Math.min(255, hole.yards - 120)
  if (s < hole.fairwayStart) return { usable: 1, why: 'no fairway' }
  const centre = pointAlong(hole.path, s)
  const across = rightOf(headingAt(hole.path, s))
  let lo = NaN
  let hi = NaN
  for (let o = -60; o <= 60; o += 1)
    if (surfaceAt(hole.grid, add(centre, scale(across, o))) === Surface.Fairway) {
      if (Number.isNaN(lo)) lo = o
      hi = o
    }
  if (Number.isNaN(lo) || hi - lo < 6) return { usable: hole.generation >= DESIGN_GENERATION ? 0 : 1, why: 'fairway pinched here' }
  const ground = new HoleGround(hole)
  const heading = headingAt(hole.path, s)
  let ok = 0
  let n = 0
  for (let t = 0.1; t <= 0.91; t += 0.2) {
    const land = add(centre, scale(across, lo + (hi - lo) * t))
    const stopped = rollStop(ground, land, heading, LANDING_DRIVER.landVh, LANDING_DRIVER.landVv, LANDING_DRIVER.spin)
    n++
    if (SURFACE_INFO[stopped].safe && stopped !== Surface.Bunker) ok++
  }
  return { usable: n === 0 ? 1 : ok / n, why: `${ok} of ${n} drives stay on safe ground` }
}

// ------------------------------------------------------------------ roll-out (Rollout.Simulate)

export interface RollGround {
  surfaceAt(p: Vec2): Surface
  firmAt(p: Vec2): number
  /** Uphill gradient at p as rise/run, x and y. */
  gradient(p: Vec2): [number, number]
  readonly stimp: number
  readonly fairwaySpeed: number
  readonly spinGrip: number
}

export class HoleGround implements RollGround {
  constructor(private readonly hole: Hole) {}
  surfaceAt(p: Vec2): Surface {
    const i = cellIndex(this.hole.grid, p)
    return i < 0 ? Surface.OutOfBounds : (this.hole.grid.surface[i] as Surface)
  }
  firmAt(p: Vec2): number {
    const i = cellIndex(this.hole.grid, p)
    return i < 0 ? 0.5 : this.hole.grid.firmness[i]
  }
  gradient(p: Vec2): [number, number] {
    return gradientAt(this.hole, p)
  }
  get stimp(): number {
    return this.hole.conditions.stimp
  }
  get fairwaySpeed(): number {
    return this.hole.conditions.fairwaySpeed
  }
  get spinGrip(): number {
    return this.hole.conditions.spinGrip
  }
}

/** Uphill gradient: the green's own surface on its main oval, the terrain grid elsewhere. */
export function gradientAt(hole: Hole, p: Vec2): [number, number] {
  if (surfaceAt(hole.grid, p) === Surface.Green && greenLocal(hole.greenShape, p).e <= 1) {
    const g = greenSlope(hole.greenShape, p)
    return [g.gx / 3, g.gy / 3]
  }
  const s = slopeAt(hole.grid, p)
  return [(-s.downhill.x * s.percent) / 100, (-s.downhill.y * s.percent) / 100]
}

const GYD = 9.81 / 0.9144
const LANDING_SPIN_SHARE = 0.75
const STOP_SPEED = 0.06
const DT = 0.02
const IMPACT_A0 = 1.246
const IMPACT_A1 = 0.288
const IMPACT_A2 = 0.183
const SPIN_CHECK = 0.869
const SPIN_FLOOR = 5110
const SPRING0 = 0.375
const SPRING1 = 0.47
const SPIN_KEPT_PER_BOUNCE = 0.788
const SKID_RATIO = 0.853
const SKID_LOSS = 1.5
const MAX_KEEP = 0.97
const MIN_KEEP = 0.02
const DOWNHILL_SHARE = 0.15
const MIN_FAIRWAY_DECEL = 0.95
const V_FREE = 5
const V_BITE = 5
const ROUGH_RESIST = 2.5
const MAX_ROLL_YARDS = 70
const ROCK_RESTITUTION = 0.35
const ROCK_SCRUB = 0.8

interface SurfaceRoll {
  grip: number
  spring: number
  decel: number
  spin: number
}

function rollFor(s: Surface, stimp: number): SurfaceRoll {
  switch (s) {
    case Surface.Green:
      return { grip: 0.884, spring: 0.345, decel: (2.0 * 2.0) / ((2 * Math.max(6, stimp)) / 3.0), spin: 1.0 }
    case Surface.Fringe:
      return { grip: 0.86, spring: 0.3, decel: 1.97, spin: 0.8 }
    case Surface.Tee:
    case Surface.Fairway:
      return { grip: 0.855, spring: 0.33, decel: 1.37, spin: 0.75 }
    case Surface.Rough:
      return { grip: 1.07, spring: 0.15, decel: 2.84, spin: 0.35 }
    case Surface.DeepRough:
      return { grip: 1.6, spring: 0.08, decel: 6.5, spin: 0.2 }
    case Surface.Trees:
      return { grip: 1.3, spring: 0.12, decel: 5.0, spin: 0.3 }
    case Surface.Bunker:
      return { grip: 3.0, spring: 0.04, decel: 14, spin: 0.5 }
    case Surface.Rock:
      return { grip: 0.4, spring: 0.5, decel: 1.5, spin: 0.1 }
    default:
      return { grip: 0.9, spring: 0.3, decel: 1.5, spin: 0.5 }
  }
}

const stops = (s: Surface): boolean => s === Surface.Water || s === Surface.OutOfBounds

function rockNormal(ground: RollGround, p: Vec2, travel: Vec2): Vec2 {
  for (const radius of [1.0, 2.0, 3.5, 6.0, 10.0]) {
    let sx = 0
    let sy = 0
    let open = 0
    let rock = 0
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8
      const q = { x: p.x + Math.cos(a) * radius, y: p.y + Math.sin(a) * radius }
      if (ground.surfaceAt(q) === Surface.Rock) {
        rock++
        sx -= Math.cos(a)
        sy -= Math.sin(a)
      } else {
        open++
        sx += Math.cos(a)
        sy += Math.sin(a)
      }
    }
    if (open > 0 && rock > 0 && sx * sx + sy * sy > 1e-9) return normalize({ x: sx, y: sy })
  }
  const l = Math.sqrt(travel.x * travel.x + travel.y * travel.y)
  return l > 1e-9 ? { x: -travel.x / l, y: -travel.y / l } : { x: 0, y: 1 }
}

/** Roll the ball out from where it lands (runScale 1, the default limit); returns the surface it stops on. */
export function rollStop(ground: RollGround, landing: Vec2, dir: Vec2, landVh: number, landVv: number, spin: number): Surface {
  const here = ground.surfaceAt(landing)
  if (stops(here)) return here
  const stimp = ground.stimp
  const run = 1
  const hopRun = 1
  let p = landing
  let d = normalize(dir)
  let vh = landVh
  let vv = landVv
  let rpm = spin * LANDING_SPIN_SHARE
  let t = 0

  for (let b = 0; b < 8 && vv > 0.65; b++) {
    const surf = ground.surfaceAt(p)
    if (stops(surf)) return surf
    const sr = rollFor(surf, stimp)
    const firm = ground.firmAt(p)
    if (surf === Surface.Rock) {
      const n = rockNormal(ground, p, d)
      const into = dot(d, n)
      d = into < 0 ? normalize(sub(d, scale(n, 2 * into))) : normalize(add(d, scale(n, 0.6)))
    }
    const [gx, gy] = ground.gradient(p)
    const up = gx * d.x + gy * d.y
    const angle = Math.atan2(vv, Math.max(1e-6, vh)) + Math.atan(up)
    const sinA = Math.sin(Math.max((2 * Math.PI) / 180, Math.min((89 * Math.PI) / 180, angle)))
    const soft = 1 - firm
    let impact = sr.grip * sinA * (IMPACT_A0 - IMPACT_A1 * firm + IMPACT_A2 * soft * soft * (vh / 20))
    if (b > 0) {
      const w = smoothstep(SKID_RATIO * 0.5, SKID_RATIO * 1.5, vv / Math.max(1e-6, vh))
      impact = impact * w + SKID_LOSS * sr.grip * sinA * (1.2 - 0.4 * firm) * (1 - w)
    }
    const spinResponse = sr.spin * (surf === Surface.Green ? ground.spinGrip : 1)
    const check = (SPIN_CHECK * spinResponse * sinA * Math.max(0, rpm - SPIN_FLOOR)) / 10000
    const keep = Math.min(MAX_KEEP, Math.max(MIN_KEEP, 1 - impact - check))
    vh *= keep
    vv *= sr.spring * (SPRING0 + SPRING1 * firm)
    rpm *= SPIN_KEPT_PER_BOUNCE
    if (vv <= 0.65) break
    const hopT = (2 * vv) / GYD
    const from = p
    for (let k = 1; k <= 8; k++) {
      const tt = (hopT * k) / 8
      const q = add(from, scale(d, vh * tt * hopRun))
      const qs = ground.surfaceAt(q)
      if (stops(qs) && k === 8) return qs
    }
    t += hopT
    p = add(from, scale(d, vh * hopT * hopRun))
  }

  let vxv = d.x * vh
  let vyv = d.y * vh
  for (let step = 0; step < 6000; step++) {
    const surf = ground.surfaceAt(p)
    if (stops(surf)) return surf
    const sr = rollFor(surf, stimp)
    const [gx, gy] = ground.gradient(p)
    let ax = -GYD * 0.714 * gx
    let ay = -GYD * 0.714 * gy
    const speed = Math.sqrt(vxv * vxv + vyv * vyv)
    const slopeAcc = Math.sqrt(ax * ax + ay * ay)
    let decel = surf === Surface.Green ? sr.decel : sr.decel * (1.2 - 0.4 * ground.firmAt(p))
    if (surf === Surface.Fairway || surf === Surface.Tee) decel = Math.max(MIN_FAIRWAY_DECEL, decel / Math.max(0.3, ground.fairwaySpeed))
    if (surf === Surface.Rough || surf === Surface.DeepRough) decel *= ROUGH_RESIST
    decel *= 1 + Math.max(0, speed - V_FREE) / V_BITE
    decel /= run
    if (surf !== Surface.Green && speed >= STOP_SPEED && ax * vxv + ay * vyv > 0) {
      const alongV = (ax * vxv + ay * vyv) / speed
      const cap = DOWNHILL_SHARE * decel
      if (alongV > cap) {
        const cut = (alongV - cap) / speed
        ax -= vxv * cut
        ay -= vyv * cut
      }
    }
    if (distance(landing, p) >= MAX_ROLL_YARDS) break
    if (speed < STOP_SPEED) {
      if (slopeAcc <= decel * 1.05) break
      vxv += ax * DT
      vyv += ay * DT
    } else {
      const fx = (-vxv / speed) * decel
      const fy = (-vyv / speed) * decel
      const nvx = vxv + (ax + fx) * DT
      const nvy = vyv + (ay + fy) * DT
      if (nvx * vxv + nvy * vyv < 0 && slopeAcc <= decel) {
        vxv = 0
        vyv = 0
        break
      }
      vxv = nvx
      vyv = nvy
    }
    const next = { x: p.x + vxv * DT, y: p.y + vyv * DT }
    if (surf !== Surface.Rock && ground.surfaceAt(next) === Surface.Rock) {
      const n = rockNormal(ground, next, normalize({ x: vxv, y: vyv }))
      const vn = vxv * n.x + vyv * n.y
      if (vn < 0) {
        vxv = (vxv - (1 + ROCK_RESTITUTION) * vn * n.x) * ROCK_SCRUB
        vyv = (vyv - (1 + ROCK_RESTITUTION) * vn * n.y) * ROCK_SCRUB
        continue
      }
    }
    p = next
    t += DT
    if (t > 40) break
  }
  if (ground.surfaceAt(p) === Surface.Rock) {
    const n = rockNormal(ground, p, d)
    for (let k = 0; k < 16 && ground.surfaceAt(p) === Surface.Rock; k++) p = add(p, scale(n, 0.75))
  }
  return ground.surfaceAt(p)
}
