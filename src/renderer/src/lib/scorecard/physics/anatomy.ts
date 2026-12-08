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
  curveBigShare: 0.06,
  /**
   * Face / path worked out from start line + spin axis (Dec 1 2026, for sims
   * that show no club data, e.g. GSPro with a ball-only monitor). Spin loft
   * (dynamic loft − attack) starts from the club's loft: irons × 0.85, woods
   * + 3°, then moves 1° per degree the launch is above/below the tour launch.
   */
  spinLoftIron: 0.85,
  spinLoftWoodAdd: 3,
  spinLoftPerLaunch: 1,
  spinLoftRange: [8, 55] as const,
  /** shotShape(): hook / slice once the curve is over this share of carry (a coach's "hook" is bigger than the old shape names') */
  hookShare: 0.1,
  /** Over-curved / under-curved: the finish is past the start-side limit the other way */
  overCurveShare: 0.03,
  /** Launch this far off the ideal (°) adds "High" / "Low" to the shape */
  highLowDeg: 3.5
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

// ── Face and path worked out from the ball (Dec 1 2026) ─────────────────────
export interface FacePathEstimate {
  /** World degrees, + = right / in-to-out for a right-hander (same signs as the monitor's) */
  faceToPath?: number
  faceAngle?: number
  clubPath?: number
  /** The spin loft used, degrees */
  spinLoft: number
}

/** Spin loft guess for this club and launch (degrees). */
export function spinLoftGuess(row: TourRow | null | undefined, launchAngle?: number): number {
  const T = ANATOMY_TUNING
  if (!row) return 25
  let sl = row.line === 'wood' ? row.loft + T.spinLoftWoodAdd : row.loft * T.spinLoftIron
  if (launchAngle !== undefined) sl += (launchAngle - row.launch) * T.spinLoftPerLaunch
  return Math.max(T.spinLoftRange[0], Math.min(T.spinLoftRange[1], sl))
}

/**
 * Face, path and face to path from the start direction and the spin axis
 * (D-plane, Brendan Dec 1: "starting direction is close to face angle on
 * centred strikes; use it with spin axis to guess face and path").
 *  - Face to path from spin axis: tan(axis) ≈ tan(face to path) ÷ sin(spin loft),
 *    so the same axis means more face to path with a driver than a wedge.
 *  - Start direction = share × face + (1 − share) × path (share 0.75 irons,
 *    0.85 woods), and path = face − face to path, so
 *    face = start + (1 − share) × face to path.
 * Pass any measured value in `known` and it's used instead of the guess; a
 * measured spin loft (or delivered loft + attack angle) replaces the guessed one.
 * World signs in and out; works the same for a lefty.
 */
export function estimateFacePath(
  m: { launchDirection?: number; spinAxis?: number; launchAngle?: number; spinLoft?: number; dynamicLoft?: number; attackAngle?: number },
  row: TourRow | null | undefined,
  known: { faceToPath?: number; faceAngle?: number; clubPath?: number } = {}
): FacePathEstimate {
  const T = ANATOMY_TUNING
  // The monitor's own spin loft (or delivered loft − attack) beats the guess (Dec 7 2026)
  const measured = m.spinLoft ?? (m.dynamicLoft !== undefined && m.attackAngle !== undefined ? m.dynamicLoft - m.attackAngle : undefined)
  const spinLoft = measured !== undefined && measured >= T.spinLoftRange[0] && measured <= T.spinLoftRange[1] ? measured : spinLoftGuess(row, m.launchAngle)
  const share = isWoodRow(row) ? T.faceShareWood : T.faceShareIron
  const rad = Math.PI / 180
  const out: FacePathEstimate = { spinLoft }
  let ftp = known.faceToPath
  if (ftp === undefined && known.faceAngle !== undefined && known.clubPath !== undefined) ftp = known.faceAngle - known.clubPath
  if (ftp === undefined && m.spinAxis !== undefined) {
    const axis = Math.max(-60, Math.min(60, m.spinAxis))
    ftp = Math.atan(Math.tan(axis * rad) * Math.sin(spinLoft * rad)) / rad
    out.faceToPath = ftp
  }
  const ld = m.launchDirection
  if (ld === undefined) return out
  if (known.faceAngle === undefined) {
    if (known.clubPath !== undefined) out.faceAngle = (ld - (1 - share) * known.clubPath) / share
    else if (ftp !== undefined) out.faceAngle = ld + (1 - share) * ftp
  }
  const face = known.faceAngle ?? out.faceAngle
  if (known.clubPath === undefined && face !== undefined && ftp !== undefined) out.clubPath = face - ftp
  return out
}

// ── Shot shape words (Dec 1 2026) ───────────────────────────────────────────
/**
 * A coach's name for the shot, golfer's view: start (push / pull / on line)
 * × curve (draw, fade, hook, slice) × where it finished. A ball that starts
 * one way and curves back past the target line "over-curved"; one that curves
 * back but stays out "held out"; one that curves back on line is just a
 * draw / fade; "High" / "Low" when the launch is well
 * off the club's ideal. E.g. "Push draw that over-curved", "Pull hook",
 * "Push slice", "Straight", "Low pull".
 */
export function shotShape(a: ShotAnatomy, carry: number | undefined, launchOff?: number): string | undefined {
  const T = ANATOMY_TUNING
  if (carry === undefined || (a.startOpen === undefined && a.curveOpen === undefined)) return undefined
  const sLim = Math.max(T.startYd, T.startShare * carry)
  const cLim = Math.max(T.curveYd, T.curveShare * carry)
  const fLim = Math.max(T.startYd, T.overCurveShare * carry)
  const s = a.startOpen ?? 0
  const c = a.curveOpen ?? 0
  const fin = a.offlineOpen ?? s + c
  const start = s > sLim ? 'push' : s < -sLim ? 'pull' : ''
  let curve = ''
  const big = Math.abs(c) > T.hookShare * carry
  if (Math.abs(c) > cLim) curve = c > 0 ? (big ? 'slice' : 'fade') : (big ? 'hook' : 'draw')
  let name: string
  if (!start && !curve) name = 'straight'
  else if (!start) name = curve
  else if (!curve) name = start
  else name = `${start} ${curve}`
  // Started out one side and curved back toward the target
  if (start && curve && Math.sign(s) !== Math.sign(c)) {
    if (Math.sign(fin) === Math.sign(c) && Math.abs(fin) > fLim) name += ' that over-curved'
    else if (Math.abs(fin) <= fLim) name = c > 0 ? (big ? 'big fade' : 'fade') : (big ? 'big draw' : 'draw') // curved back on line
    else name += ' that held out'
  }
  if (launchOff !== undefined && Math.abs(launchOff) > T.highLowDeg) name = `${launchOff > 0 ? 'high' : 'low'} ${name}`
  return name[0].toUpperCase() + name.slice(1)
}
