/**
 * Ball flight physics for the Scorecard (engine v3, Stage 1 — Nov 30 2026).
 *
 * Ported from birdies-unity (Assets/Scripts/Engine/BallPhysics.cs, BallFlight):
 * a point-mass ball with spin-dependent drag and lift and spin that decays in
 * flight. Its coefficients were fitted to TrackMan's PGA Tour carry, apex and
 * descent from driver to pitching wedge. With spin axis 0 and launch direction
 * 0 this file gives exactly the birdies numbers (checked Nov 30 2026).
 *
 * Added here (birdies flies in 2D): spin axis and launch direction, so the
 * same model also predicts how far the ball curves. A tilted spin axis turns
 * part of the lift sideways: the ball bends that way and flies a little lower
 * and shorter. Spin axis + = curves right, launch direction + = starts right
 * (the same signs as ShotMetrics).
 *
 * What the engine uses this for (Brendan, Nov 30 2026): ONLY to work out the
 * TARGET — the carry a perfect (100) shot would have had: what this ball
 * speed carries with the ideal launch and spin for the club
 * (tourTable.ts: idealLaunch / idealFlight), later adjusted by learning.
 * The shot itself is NEVER simulated over: carry, offline, total, launch,
 * spin and every other number come from the sim screen as read, and the
 * grade compares those real numbers with the target. The physics never fills
 * in or replaces a measured value. Expected roll (rollout.ts) is shown next
 * to the sim's real roll as information only.
 *
 * Units in/out: mph, degrees, rpm, yards, seconds.
 */

export interface LaunchData {
  /** mph */
  ballSpeed: number
  /** Vertical launch angle, degrees */
  launch: number
  /** Total spin, rpm */
  spin: number
  /** Spin axis tilt, degrees; + = ball curves right. Default 0. */
  spinAxis?: number
  /** Horizontal launch direction, degrees; + = starts right. Default 0. */
  direction?: number
}

export interface Trajectory {
  launch: LaunchData
  /** Yards along the target line */
  carry: number
  /** Yards right (+) or left (−) of the target line where it lands */
  offline: number
  /** Highest point, yards (× 3 for feet) */
  apex: number
  /** Descent (landing) angle, degrees */
  descent: number
  /** Hang time, seconds */
  time: number
  /** Landing speed along the ground and downward, yards per second */
  landVh: number
  landVv: number
  /** Spin left at landing, rpm */
  landSpin: number
}

// Fitted constants (birdies BallFlight). Cd = Cd0 + Cd1·S, Cl = Cl0 + Cl1·S, S = rω/v.
const MASS = 0.04593
const RADIUS = 0.021335
const RHO = 1.194
const G = 9.81
const AREA = Math.PI * RADIUS * RADIUS
const CD0 = 0.2132
const CD1 = 0.4164
const CL0 = 0.1105
const CL1 = 0.8478
const CL_MAX = 0.4
const SPIN_TAU = 4.2
const MPH_TO_MS = 0.44704
const M_TO_YD = 1 / 0.9144
const DEG = Math.PI / 180

/** One point of the flight path (yards; seconds): x along the line, y right, z up. */
export interface PathPoint { t: number; x: number; y: number; z: number }

/**
 * Flies one ball. x = along the target line, y = right, z = up (metres
 * inside, yards out). Same time step and integration as birdies so the
 * straight-shot numbers match it exactly.
 *
 * `path` (Dec 8 2026, 3D range view): pass an array to also get the flight
 * path, one point every `pathEvery` steps plus the landing point. Collecting
 * it never changes the numbers returned.
 */
export function simulate(l: LaunchData, dt = 0.005, path?: PathPoint[], pathEvery = 4): Trajectory {
  const v0 = Math.max(0, l.ballSpeed) * MPH_TO_MS
  const la = l.launch * DEG
  const psi = (l.direction ?? 0) * DEG
  const tilt = (l.spinAxis ?? 0) * DEG
  let vx = v0 * Math.cos(la) * Math.cos(psi)
  let vy = v0 * Math.cos(la) * Math.sin(psi)
  let vz = v0 * Math.sin(la)
  // Unit spin axis: pure backspin points to the golfer's left of the launch
  // heading; tilting it puts part of the lift sideways (+ tilt = right).
  const wx = Math.cos(tilt) * Math.sin(psi)
  const wy = -Math.cos(tilt) * Math.cos(psi)
  const wz = Math.sin(tilt)
  let x = 0, y = 0, z = 0, t = 0, apex = 0
  let w = (Math.max(0, l.spin) * 2 * Math.PI) / 60
  let step = 0
  path?.push({ t: 0, x: 0, y: 0, z: 0 })

  while (t < 20) {
    const v = Math.sqrt(vx * vx + vy * vy + vz * vz)
    const s = (RADIUS * w) / Math.max(0.1, v)
    const cd = CD0 + CD1 * s
    const cl = Math.min(CL_MAX, CL0 + CL1 * s)
    const k = ((0.5 * RHO * AREA) / MASS) * v
    // Lift along (spin axis × velocity); with no tilt and no direction this is
    // exactly birdies' (−vz, 0, vx).
    const lx = wy * vz - wz * vy
    const ly = wz * vx - wx * vz
    const lz = wx * vy - wy * vx
    const ax = -k * (cd * vx - cl * lx)
    const ay = -k * (cd * vy - cl * ly)
    const az = -G - k * (cd * vz - cl * lz)
    vx += ax * dt
    vy += ay * dt
    vz += az * dt
    x += vx * dt
    y += vy * dt
    z += vz * dt
    t += dt
    w *= Math.exp(-dt / SPIN_TAU)
    if (z > apex) apex = z
    if (z < 0 && vz < 0) {
      path?.push({ t, x: x * M_TO_YD, y: y * M_TO_YD, z: 0 })
      break
    }
    if (path && ++step % pathEvery === 0) path.push({ t, x: x * M_TO_YD, y: y * M_TO_YD, z: z * M_TO_YD })
  }

  const vh = Math.sqrt(vx * vx + vy * vy)
  return {
    launch: l,
    carry: x * M_TO_YD,
    offline: y * M_TO_YD,
    apex: apex * M_TO_YD,
    descent: (Math.atan2(-vz, vh) * 180) / Math.PI,
    time: t,
    landVh: vh * M_TO_YD,
    landVv: -vz * M_TO_YD,
    landSpin: (w * 60) / (2 * Math.PI)
  }
}

/** Ball speed (mph) that carries `carry` yards at this launch and spin (spin scaled with speed). */
export function ballSpeedForCarry(carry: number, launch: number, spinAtRef: number, refSpeed: number): number {
  let lo = 1
  let hi = Math.max(refSpeed, 1) * 2
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2
    const c = simulate({ ballSpeed: m, launch, spin: (spinAtRef * m) / Math.max(1, refSpeed) }).carry
    if (c < carry) lo = m
    else hi = m
  }
  return (lo + hi) / 2
}
