/**
 * 3D range view (Dec 8 2026): the flight path drawn for one shot.
 *
 * The SHAPE of the flight comes from the app's own physics (physics/flight.ts,
 * the same model the Scorecard grades with), flown with the shot's launch
 * numbers. Where the sim gave its own numbers, the drawing is fitted to them:
 * the ball lands at the sim's carry and offline and peaks at the sim's height.
 * So the picture always agrees with the numbers on screen, and the physics
 * never replaces a measured value (the Scorecard rule).
 *
 * Units: yards (x along the target line, y right of it, z up) and seconds.
 */
import { ballSpeedForCarry, simulate, type PathPoint } from '../physics/flight'
import type { ShotMetrics } from '../types'

export interface ShotFlight {
  /** Flight from the tee to where it lands */
  points: PathPoint[]
  carry: number
  /** + = right */
  offline: number
  /** yards */
  apex: number
  /** seconds in the air */
  time: number
  /** Where it finished after the roll, when the sim gave a total */
  rest?: { x: number; y: number }
  /** 'sim' = fitted to the sim's carry/offline; 'model' = physics only */
  fit: 'sim' | 'model'
}

const DEFAULT_LAUNCH = 14
const DEFAULT_SPIN = 5000

/** Flight path for a shot, or null when there's nothing to fly (no speed and no carry). */
export function shotFlight(m: ShotMetrics): ShotFlight | null {
  const launch = m.launchAngle ?? DEFAULT_LAUNCH
  const spin = m.spinRate ?? DEFAULT_SPIN
  let ballSpeed = m.ballSpeed
  if (!ballSpeed || ballSpeed <= 0) {
    if (!m.carry || m.carry <= 0) return null
    ballSpeed = ballSpeedForCarry(m.carry, launch, spin, 120)
  }
  const pts: PathPoint[] = []
  const tr = simulate({ ballSpeed, launch, spin, spinAxis: m.spinAxis ?? 0, direction: m.launchDirection ?? 0 }, 0.005, pts)
  if (pts.length < 2 || tr.carry <= 0.5) return null

  // Fit to the sim's own numbers
  const carry = m.carry && m.carry > 0 ? m.carry : tr.carry
  const offline = m.offline ?? tr.offline
  const apex = m.height && m.height > 0 ? m.height / 3 : tr.apex
  const sx = carry / tr.carry
  const sz = tr.apex > 0 ? apex / tr.apex : 1
  const dOff = offline - tr.offline
  const time = m.hangTime && m.hangTime > 0 ? m.hangTime : tr.time
  const st = tr.time > 0 ? time / tr.time : 1
  const points = pts.map((p) => {
    const f = Math.max(0, Math.min(1, p.x / tr.carry))
    return { t: p.t * st, x: p.x * sx, y: p.y + dOff * f, z: p.z * sz }
  })

  let rest: ShotFlight['rest']
  if (m.total && m.total > carry + 0.5) {
    const side = m.sideTotal ?? offline + (offline / Math.max(1, carry)) * (m.total - carry)
    rest = { x: m.total, y: side }
  }
  const fit = m.carry && m.carry > 0 ? 'sim' : 'model'
  return { points, carry, offline, apex, time, rest, fit }
}

/** Where the ball is `t` seconds into the flight (clamped to the landing point). */
export function pointAt(f: ShotFlight, t: number): PathPoint {
  const p = f.points
  if (t <= 0) return p[0]
  for (let i = 1; i < p.length; i++) {
    if (p[i].t >= t) {
      const a = p[i - 1]
      const b = p[i]
      const k = b.t > a.t ? (t - a.t) / (b.t - a.t) : 1
      return { t, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k }
    }
  }
  return p[p.length - 1]
}
