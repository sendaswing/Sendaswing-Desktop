/**
 * Expected roll-out on level ground (engine v3 — SUPPLEMENTARY ONLY).
 *
 * Brendan, Nov 30 2026: grades are built on carry. Roll is shown next to the
 * shot as information ("rolled 18 yd, expected 15") and never counts in a
 * grade.
 *
 * Ported from birdies-unity (BallPhysics.cs, Rollout.Simulate) for one level
 * surface: the bounces (impact loss, spin check, hop height) then the roll
 * (rolling resistance, fast-ball grab). Slopes, rocks and course hazards are
 * left out — a range or sim bay is flat. Same tuning numbers as birdies; with
 * its reference green (firmness 0.6, Stimp 11) a tour driver rolls 15.3 yd and
 * a tour 7-iron 4.4 yd, as in birdies' feel checks.
 */
import { simulate, type LaunchData, type Trajectory } from './flight'

export type RollSurface = 'fairway' | 'green' | 'fringe' | 'rough'

export interface RollGround {
  surface: RollSurface
  /** 0 soft … 1 firm. Birdies' level fairway is 0.55, reference green 0.6. */
  firmness: number
  /** Green speed (feet) */
  stimp: number
  /** Fairway speed multiplier (1 = normal) */
  fairwaySpeed: number
}

/** The level reference fairway (birdies FlatGround defaults). */
export const REFERENCE_FAIRWAY: RollGround = { surface: 'fairway', firmness: 0.55, stimp: 11, fairwaySpeed: 1 }
/** Birdies' reference green (chips and the green-response check). */
export const REFERENCE_GREEN: RollGround = { surface: 'green', firmness: 0.6, stimp: 11, fairwaySpeed: 1 }

export interface RollResult {
  /** Yards from landing to rest (hops + roll) */
  roll: number
  /** First hop: yards forward and height in feet (0 when it didn't hop) */
  firstHopYards: number
  firstHopFeet: number
  bounces: number
}

// Tuning (birdies Rollout)
const GYD = 9.81 / 0.9144
const LANDING_SPIN_SHARE = 0.75
const STOP_SPEED = 0.06
const DT = 0.02
const IMPACT_A0 = 1.246, IMPACT_A1 = 0.288, IMPACT_A2 = 0.183
const SPIN_CHECK = 0.869, SPIN_FLOOR = 5110
const SPRING0 = 0.375, SPRING1 = 0.47
const SPIN_KEPT_PER_BOUNCE = 0.788
const SKID_RATIO = 0.853, SKID_LOSS = 1.5
const MAX_KEEP = 0.97, MIN_KEEP = 0.02
const MIN_FAIRWAY_DECEL = 0.95
const V_FREE = 5, V_BITE = 5
const ROUGH_RESIST = 2.5
const MAX_ROLL = 2000

interface SurfaceRoll { grip: number; spring: number; decel: number; spin: number }

function surfaceRoll(s: RollSurface, stimp: number): SurfaceRoll {
  switch (s) {
    case 'green': return { grip: 0.884, spring: 0.345, decel: (2 * 2) / ((2 * Math.max(6, stimp)) / 3), spin: 1 }
    case 'fringe': return { grip: 0.86, spring: 0.3, decel: 1.97, spin: 0.8 }
    case 'rough': return { grip: 1.07, spring: 0.15, decel: 2.84, spin: 0.35 }
    default: return { grip: 0.855, spring: 0.33, decel: 1.37, spin: 0.75 }
  }
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/**
 * Rolls a ball out from its landing. vh / vv: landing speed along the ground
 * and downward (yd/s); spin: LAUNCH spin in rpm (birdies uses 75% of it at
 * landing, not the simulated spin left).
 */
export function rollOut(ground: RollGround, vh: number, vv: number, spin: number): RollResult {
  const r: RollResult = { roll: 0, firstHopYards: 0, firstHopFeet: 0, bounces: 0 }
  const sr = surfaceRoll(ground.surface, ground.stimp)
  const firm = ground.firmness
  let rpm = spin * LANDING_SPIN_SHARE
  let pos = 0

  // Bounces
  for (let b = 0; b < 8 && vv > 0.65; b++) {
    const angle = Math.atan2(vv, Math.max(1e-6, vh))
    const sinA = Math.sin(Math.max((2 * Math.PI) / 180, Math.min((89 * Math.PI) / 180, angle)))
    const soft = 1 - firm
    let impact = sr.grip * sinA * (IMPACT_A0 - IMPACT_A1 * firm + IMPACT_A2 * soft * soft * (vh / 20))
    if (b > 0) {
      const w = smoothstep(SKID_RATIO * 0.5, SKID_RATIO * 1.5, vv / Math.max(1e-6, vh))
      impact = impact * w + SKID_LOSS * sr.grip * sinA * (1.2 - 0.4 * firm) * (1 - w)
    }
    const check = (SPIN_CHECK * sr.spin * sinA * Math.max(0, rpm - SPIN_FLOOR)) / 10000
    const keep = Math.min(MAX_KEEP, Math.max(MIN_KEEP, 1 - impact - check))
    vh *= keep
    vv *= sr.spring * (SPRING0 + SPRING1 * firm)
    rpm *= SPIN_KEPT_PER_BOUNCE
    r.bounces++
    if (vv <= 0.65) break
    const hopT = (2 * vv) / GYD
    if (b === 0) {
      r.firstHopYards = vh * hopT
      r.firstHopFeet = ((vv * vv) / (2 * GYD)) * 3
    }
    pos += vh * hopT
  }

  // Rolling (level ground: no slope pull)
  let v = vh
  let t = 0
  for (let step = 0; step < 6000 && v >= STOP_SPEED; step++) {
    let decel = ground.surface === 'green' ? sr.decel : sr.decel * (1.2 - 0.4 * firm)
    if (ground.surface === 'fairway') decel = Math.max(MIN_FAIRWAY_DECEL, decel / Math.max(0.3, ground.fairwaySpeed))
    if (ground.surface === 'rough') decel *= ROUGH_RESIST
    decel *= 1 + Math.max(0, v - V_FREE) / V_BITE
    const nv = v - decel * DT
    if (nv <= 0) break
    v = nv
    pos += v * DT
    t += DT
    if (pos >= MAX_ROLL || t > 40) break
  }
  r.roll = pos
  return r
}

/** Expected roll-out of a simulated flight (launch spin from the trajectory). */
export function rollOfFlight(tr: Trajectory, ground: RollGround = REFERENCE_FAIRWAY): RollResult {
  return rollOut(ground, tr.landVh, tr.landVv, tr.launch.spin)
}

/** Expected roll-out for launch numbers. */
export function expectedRoll(l: LaunchData, ground: RollGround = REFERENCE_FAIRWAY): RollResult & { carry: number } {
  const tr = simulate(l)
  return { ...rollOfFlight(tr, ground), carry: tr.carry }
}
