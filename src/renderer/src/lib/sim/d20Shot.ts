/**
 * d20 shot maker (Dec 11 2026, Brendan): a d20 roll stands in for a real
 * swing and becomes LAUNCH NUMBERS (ball speed, launch, spin, spin axis,
 * start direction). The same flight physics as the Scorecard (physics/
 * flight.ts, fitted to TrackMan tour carries) then flies them, so a rolled
 * shot and a launch monitor shot go through exactly the same flight and
 * collision code. Used by the Sim's d20 Quickplay to playtest flight and
 * collision without hitting real balls.
 *
 * How a roll maps (first proposal, numbers in ROLL_TABLE, tune there):
 *   20     perfect: the club's ideal launch and spin, ball speed worked out
 *          so it carries straight onto the target (capped at the club's
 *          full swing for this player's power)
 *   16–19  tour quality       11–15  good amateur
 *   6–10   mid handicap       2–5    high handicap
 *   1      disaster: shank, top, chunk or duck hook
 * Between the anchor rolls every spread is interpolated, so a 14 is a bit
 * better than a 12. A second, seeded draw picks the exact numbers inside
 * the roll's spread: two 14s are not the same shot, but the same seed always
 * gives the same shot.
 *
 * Directions: world signs, + = right of the target line. `hand` mirrors the
 * amateur slice/hook lean for a left-hander.
 */
import { Rng } from '../../../../shared/course/rng'
import type { LaunchData, Trajectory } from '../scorecard/physics/flight'
import { fittedFlight, idealLaunch, tourRow, type TourRow } from '../scorecard/physics/tourTable'

export type D20Band = 'perfect' | 'tour' | 'good' | 'mid' | 'high' | 'disaster'
export type Disaster = 'shank' | 'top' | 'chunk' | 'duck hook'

export const BAND_NAME: Record<D20Band, string> = {
  perfect: 'Perfect',
  tour: 'Tour quality',
  good: 'Good amateur',
  mid: 'Mid handicap',
  high: 'High handicap',
  disaster: 'Disaster'
}

export function bandFor(roll: number): D20Band {
  if (roll >= 20) return 'perfect'
  if (roll >= 16) return 'tour'
  if (roll >= 11) return 'good'
  if (roll >= 6) return 'mid'
  if (roll >= 2) return 'high'
  return 'disaster'
}

/**
 * Spreads at anchor rolls (straight lines between them).
 * loss = ball speed lost to the strike (fraction), lossSd its spread;
 * launchSd = degrees; spinSd = fraction of the club's spin;
 * dirSd = start direction, degrees; axisSd = spin axis, degrees;
 * axisLean = average spin axis toward a slice (right-hander), degrees.
 */
export const ROLL_TABLE: { roll: number; loss: number; lossSd: number; launchSd: number; spinSd: number; dirSd: number; axisSd: number; axisLean: number }[] = [
  { roll: 19, loss: 0.005, lossSd: 0.008, launchSd: 0.5, spinSd: 0.04, dirSd: 0.8, axisSd: 2, axisLean: 0 },
  { roll: 16, loss: 0.012, lossSd: 0.012, launchSd: 0.9, spinSd: 0.06, dirSd: 1.4, axisSd: 3.5, axisLean: 0.5 },
  { roll: 11, loss: 0.03, lossSd: 0.018, launchSd: 1.4, spinSd: 0.09, dirSd: 2.4, axisSd: 6, axisLean: 1.5 },
  { roll: 6, loss: 0.07, lossSd: 0.035, launchSd: 2.2, spinSd: 0.13, dirSd: 3.5, axisSd: 10, axisLean: 3.5 },
  { roll: 2, loss: 0.17, lossSd: 0.07, launchSd: 3.5, spinSd: 0.22, dirSd: 5.5, axisSd: 17, axisLean: 6 }
]

/** A full swing can reach this much over the player's usual ball speed for the club. */
export const MAX_OVER = 1.03

export interface D20ShotInput {
  /** Club key (7i, DR, 52deg …) */
  club: string
  /** Yards to the target, along the target line */
  target: number
  /** 1..20 */
  roll: number
  /** Seed for the hidden draw */
  seed: number
  /** Player's ball speed as a share of tour (1 = tour). Default 1. */
  power?: number
  hand?: 'R' | 'L'
}

export interface D20Shot {
  roll: number
  band: D20Band
  disaster?: Disaster
  club: string
  launch: LaunchData
  /** Carry and offline from the target line (yards), fitted to TrackMan carries */
  flight: Trajectory
  /** The ball speed the player swung for (before strike loss), mph */
  intended: number
  /** The target was further than this club's full swing */
  tooFar: boolean
}

const lim = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))

function spreadAt(roll: number): (typeof ROLL_TABLE)[number] {
  const t = ROLL_TABLE
  if (roll >= t[0].roll) return t[0]
  for (let i = 1; i < t.length; i++) {
    const a = t[i - 1], b = t[i]
    if (roll >= b.roll) {
      const f = (a.roll - roll) / (a.roll - b.roll)
      const mix = (k: keyof typeof a): number => a[k] + f * (b[k] - a[k])
      return { roll, loss: mix('loss'), lossSd: mix('lossSd'), launchSd: mix('launchSd'), spinSd: mix('spinSd'), dirSd: mix('dirSd'), axisSd: mix('axisSd'), axisLean: mix('axisLean') }
    }
  }
  return t[t.length - 1]
}

/** Ball speed that carries `target` yards with this club's ideal launch (bisection). */
export function speedForCarry(row: TourRow, target: number): number {
  let lo = 5
  let hi = row.ballSpeed * 2
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2
    if (fittedFlight(row, idealLaunch(row, m)).carry < target) lo = m
    else hi = m
  }
  return (lo + hi) / 2
}

/** Gaussian kept inside ±2.2 SD, so one draw can't run away. */
const g = (rng: Rng): number => lim(rng.gaussian(), -2.2, 2.2)

export function makeD20Shot(input: D20ShotInput): D20Shot | null {
  const row = tourRow(input.club)
  if (!row) return null
  const roll = Math.round(lim(input.roll, 1, 20))
  const rng = new Rng((input.seed ^ Math.imul(roll, 0x9e3779b1)) >>> 0)
  const side = input.hand === 'L' ? -1 : 1
  const power = lim(input.power ?? 1, 0.4, 1.3)
  const maxSpeed = row.ballSpeed * power * MAX_OVER
  const want = speedForCarry(row, Math.max(1, input.target))
  const intended = Math.min(want, maxSpeed)
  const ideal = idealLaunch(row, intended)
  const band = bandFor(roll)
  let launch: LaunchData
  let disaster: Disaster | undefined

  if (roll === 20) {
    launch = { ...ideal, spinAxis: 0, direction: 0 }
  } else if (roll === 1) {
    const kinds: Disaster[] = ['shank', 'top', 'chunk', 'duck hook']
    disaster = kinds[rng.int(0, 3)]
    const u = (a: number, b: number): number => a + rng.next() * (b - a)
    if (disaster === 'shank') {
      launch = { ballSpeed: intended * u(0.45, 0.6), launch: ideal.launch * u(1.0, 1.2), spin: ideal.spin * u(1.0, 1.2), spinAxis: side * u(5, 15), direction: side * u(30, 42) }
    } else if (disaster === 'top') {
      launch = { ballSpeed: intended * u(0.45, 0.65), launch: u(1, 4), spin: ideal.spin * u(0.2, 0.35), spinAxis: side * u(-5, 5), direction: side * u(-4, 4) }
    } else if (disaster === 'chunk') {
      launch = { ballSpeed: intended * u(0.35, 0.55), launch: ideal.launch * u(1.0, 1.25), spin: ideal.spin * u(1.0, 1.25), spinAxis: side * u(-4, 4), direction: side * u(-3, 3) }
    } else {
      launch = { ballSpeed: intended * u(0.9, 0.98), launch: ideal.launch * u(0.7, 0.85), spin: ideal.spin * u(0.7, 0.85), spinAxis: -side * u(22, 32), direction: -side * u(5, 10) }
    }
  } else {
    const s = spreadAt(roll)
    const loss = Math.max(-0.01, s.loss + s.lossSd * g(rng))
    launch = {
      ballSpeed: intended * (1 - loss),
      launch: Math.max(1, ideal.launch + s.launchSd * g(rng)),
      spin: Math.max(300, ideal.spin * (1 + s.spinSd * g(rng))),
      spinAxis: side * (s.axisLean + s.axisSd * g(rng)),
      direction: s.dirSd * g(rng)
    }
  }

  return {
    roll,
    band,
    disaster,
    club: row.key,
    launch,
    flight: fittedFlight(row, launch),
    intended,
    tooFar: want > maxSpeed + 0.01
  }
}

/** A fair d20. */
export const rollD20 = (rng: () => number = Math.random): number => 1 + Math.floor(rng() * 20)
