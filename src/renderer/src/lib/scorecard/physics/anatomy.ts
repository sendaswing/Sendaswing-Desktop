/**
 * Shot anatomy (engine v3, Stage 2 — Nov 30 2026): start line, curve, face
 * and what the face does to launch and spin, for right- AND left-handers.
 *
 * Brendan's rule: for a right-hander a ball that starts left usually has a
 * closed face and launches and spins LOWER than optimal; started right with an
 * open face it launches and spins HIGHER. A lefty is the mirror image.
 *
 * Signs. Metrics from the launch monitor are WORLD signs (+ = right of the
 * target line), as ShotMetrics says. Everything named "…Open" here is
 * GOLFER-relative: + = toward the open / slice side (right for a right-hander,
 * left for a left-hander). So "+2° face" means 2° open for either hand.
 * NOTE for the screen scan: if a sim shows a lefty's face angle as open/closed
 * instead of left/right, convert it to world signs before it gets here.
 *
 * Face, best source first:
 *  1. faceAngle (measured)
 *  2. launchDirection ÷ FACE_SHARE (the ball starts mostly where the face points)
 *  3. start line worked out from offline minus the curve the spin axis makes
 *     (physics: flight.ts), then ÷ FACE_SHARE
 *  4. offline alone — weak, only when nothing else is known
 * Pulls (path and face both left, face square to the path) start left without
 * the delofting a closed face to the path gives. The face-to-path and spin
 * axis are kept beside the face so later stages can tell them apart.
 *
 * Launch/spin effect: birdies-unity's draw/fade numbers (ShotShape.cs): closed
 * −1.0° launch, 88% spin; open +1.5° launch, 112% spin. Here they're the
 * effect of faceRefDeg of face, scaled by how open/closed it is (capped).
 * birdies also multiplied carry (×1.015 / ×0.985); NOT used here, because the
 * physics already turns the launch/spin change into carry (a 7i at 110 mph:
 * 3° closed 159 yd, square 155, 3° open 151). STARTING numbers: the master model
 * learns the real ones from everyone's shots (Stage 5).
 */
import type { ShotMetrics } from '../types'
import { simulate, type LaunchData } from './flight'
import { idealLaunch, type TourRow } from './tourTable'

export type Hand = 'R' | 'L'

/** Profile handedness ('Right' | 'Left' | '') → hand. Unknown = right-handed. */
export function handFrom(handedness: string | null | undefined): Hand {
  return /^l/i.test(handedness ?? '') ? 'L' : 'R'
}

/** +1 right-handed, −1 left-handed: world value × handSign = golfer-relative ("open side") value. */
export function handSign(hand: Hand): 1 | -1 {
  return hand === 'L' ? -1 : 1
}

/** World (+ right) → golfer-relative (+ open/slice side). Works both ways. */
export function toOpenSide(world: number, hand: Hand): number {
  return world * handSign(hand)
}

// ── Tuning (starting numbers; Stage 5 learns them) ──────────────────────────
export const ANATOMY_TUNING = {
  /** Start direction as a share of face angle (rest follows the path). Woods/driver vs irons/wedges. */
  faceShareWood: 0.85,
  faceShareIron: 0.75,
  /** Face within ± this many degrees counts as square */
  squareDeg: 1,
  /** Degrees of face the birdies draw/fade numbers stand for, and the most they scale up to */
  faceRefDeg: 3,
  faceMaxScale: 2,
  closed: { launchDeg: -1.0, spin: 0.88 },
  open: { launchDeg: 1.5, spin: 1.12 },
  /** Shape names: start counts as pushed/pulled beyond max(yd, share × carry); curve likewise; hook/slice above curveBigShare */
  startYd: 2, startShare: 0.015,
  curveYd: 3, curveShare: 0.02,
  curveBigShare: 0.06
}

export type FaceState = 'closed' | 'square' | 'open'
export type FaceSource = 'faceAngle' | 'launchDirection' | 'spinAxis' | 'offline'

export interface FaceRead {
  state: FaceState
  /** Face to target, degrees, golfer-relative (+ open) */
  openDeg: number
  source: FaceSource
  /** 'measured' (face angle), 'good' (start direction), 'fair' (worked out), 'weak' (offline only) */
  confidence: 'measured' | 'good' | 'fair' | 'weak'
}

export interface ShotAnatomy {
  hand: Hand
  /** Start line at the carry distance, yards. World (+ right) and golfer-relative (+ open side). */
  startYards?: number
  startOpen?: number
  /** Curve = offline − start line, yards. World and golfer-relative. */
  curveYards?: number
  curveOpen?: number
  /** Offline, golfer-relative */
  offlineOpen?: number
  face?: FaceRead
  /** Face to path and club path, golfer-relative (+ open / + in-to-out stays as the monitor gives it) */
  faceToPathOpen?: number
  /** "Push draw", "Pull hook", "Straight", "Fade" … (golfer's view, so a lefty's hook is a hook too) */
  shape?: string
}

function isWoodRow(row: TourRow | null | undefined): boolean {
  return !!row && row.line === 'wood'
}

/** The curve (world yards) the spin axis alone gives this launch, from the physics. */
function curveFromAxis(m: ShotMetrics): number | undefined {
  if (m.spinAxis === undefined || m.ballSpeed === undefined || m.launchAngle === undefined || m.spinRate === undefined) return undefined
  return simulate({ ballSpeed: m.ballSpeed, launch: m.launchAngle, spin: m.spinRate, spinAxis: m.spinAxis }).offline
}

function readFace(m: ShotMetrics, hand: Hand, row: TourRow | null | undefined, startWorldYd: number | undefined, carry: number | undefined): FaceRead | undefined {
  const T = ANATOMY_TUNING
  const share = isWoodRow(row) ? T.faceShareWood : T.faceShareIron
  let openDeg: number | undefined
  let source: FaceSource | undefined
  let confidence: FaceRead['confidence'] = 'weak'
  if (m.faceAngle !== undefined) {
    openDeg = toOpenSide(m.faceAngle, hand); source = 'faceAngle'; confidence = 'measured'
  } else if (m.launchDirection !== undefined) {
    openDeg = toOpenSide(m.launchDirection, hand) / share; source = 'launchDirection'; confidence = 'good'
  } else if (startWorldYd !== undefined && carry) {
    openDeg = toOpenSide(Math.atan2(startWorldYd, carry) * 180 / Math.PI, hand) / share; source = 'spinAxis'; confidence = 'fair'
  } else if (m.offline !== undefined && carry) {
    openDeg = toOpenSide(Math.atan2(m.offline, carry) * 180 / Math.PI, hand) / share; source = 'offline'; confidence = 'weak'
  }
  if (openDeg === undefined || source === undefined) return undefined
  const state: FaceState = openDeg > T.squareDeg ? 'open' : openDeg < -T.squareDeg ? 'closed' : 'square'
  return { state, openDeg, source, confidence }
}

function shapeName(startOpen: number | undefined, curveOpen: number | undefined, carry: number): string | undefined {
  const T = ANATOMY_TUNING
  if (startOpen === undefined && curveOpen === undefined) return undefined
  const sLim = Math.max(T.startYd, T.startShare * carry)
  const cLim = Math.max(T.curveYd, T.curveShare * carry)
  const start = startOpen === undefined ? '' : startOpen > sLim ? 'Push' : startOpen < -sLim ? 'Pull' : ''
  let curve = ''
  if (curveOpen !== undefined && Math.abs(curveOpen) > cLim) {
    const big = Math.abs(curveOpen) > T.curveBigShare * carry
    curve = curveOpen > 0 ? (big ? 'slice' : 'fade') : (big ? 'hook' : 'draw')
  }
  if (!start && !curve) return 'Straight'
  if (!start) return curve[0].toUpperCase() + curve.slice(1)
  return curve ? `${start} ${curve}` : start
}

/**
 * Start line, curve, face and shape name for one shot. `row` (the club's tour
 * row) sets how much of the start comes from the face; pass null for no club.
 */
export function shotAnatomy(m: ShotMetrics, hand: Hand, row?: TourRow | null): ShotAnatomy {
  const out: ShotAnatomy = { hand }
  const carry = m.carry
  let startWorld: number | undefined
  if (carry !== undefined && m.launchDirection !== undefined) {
    startWorld = carry * Math.tan((m.launchDirection * Math.PI) / 180)
  } else if (m.offline !== undefined) {
    const c = curveFromAxis(m)
    if (c !== undefined) startWorld = m.offline - c
  }
  if (startWorld !== undefined) {
    out.startYards = startWorld
    out.startOpen = toOpenSide(startWorld, hand)
    if (m.offline !== undefined) {
      out.curveYards = m.offline - startWorld
      out.curveOpen = toOpenSide(out.curveYards, hand)
    }
  }
  if (m.offline !== undefined) out.offlineOpen = toOpenSide(m.offline, hand)
  if (m.faceToPath !== undefined) out.faceToPathOpen = toOpenSide(m.faceToPath, hand)
  out.face = readFace(m, hand, row, m.launchDirection === undefined ? startWorld : undefined, carry)
  if (carry !== undefined) out.shape = shapeName(out.startOpen, out.curveOpen, carry)
  return out
}

export interface FaceEffect {
  /** Degrees added to the ideal launch */
  launchDeg: number
  /** Ideal spin × this */
  spin: number
}

/** What a face this open (+) or closed (−) does to launch and spin (birdies draw/fade, scaled). */
export function faceEffect(openDeg: number): FaceEffect {
  const T = ANATOMY_TUNING
  if (Math.abs(openDeg) <= T.squareDeg) return { launchDeg: 0, spin: 1 }
  // 0 at the edge of square, 1 at faceRefDeg, capped (no jump at the square edge)
  const k = Math.min(T.faceMaxScale, (Math.abs(openDeg) - T.squareDeg) / (T.faceRefDeg - T.squareDeg))
  const e = openDeg > 0 ? T.open : T.closed
  return { launchDeg: e.launchDeg * k, spin: 1 + (e.spin - 1) * k }
}

/**
 * The launch this golfer should expect from this club and ball speed with
 * this face: the ideal launch moved by faceEffect. Brendan's rule in numbers —
 * a closed face expects lower launch and less spin, an open face higher and
 * more. Fly it with fittedFlight() for the carry that goes with it.
 */
export function expectedLaunchWithFace(row: TourRow, ballSpeed: number, openDeg: number): LaunchData {
  const ideal = idealLaunch(row, ballSpeed)
  const e = faceEffect(openDeg)
  return { ...ideal, launch: ideal.launch + e.launchDeg, spin: ideal.spin * e.spin }
}

/**
 * Tilt of the miss ellipse, WORLD degrees, + = long misses lean right.
 * birdies: long misses lean left for a right-hander (closed = low spin = long
 * and left; open = short and right); mirrored for a lefty.
 */
export function missTilt(row: TourRow, hand: Hand): number {
  return -row.tilt * handSign(hand)
}
