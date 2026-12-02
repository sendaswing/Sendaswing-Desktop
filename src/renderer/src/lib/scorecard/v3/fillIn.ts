/**
 * Fill in the numbers the sim screen didn't give (engine v3, Brendan Nov 30 2026).
 *
 * Rule: a number read from the sim is NEVER changed. Only missing numbers are
 * filled, and every filled one is listed in `estimated` so the Scorecard shows
 * it with an asterisk (*). The shot's saved numbers stay exactly as read; the
 * filled set lives only in the grade.
 *
 * What can be filled, best source first:
 *  - Exact arithmetic: smash = ball ÷ club speed (and the other two from it);
 *    face to path = face − path (and the other two from it).
 *  - Face, path and face to path from the start direction + spin axis when
 *    the sim gives no club data (Dec 1 2026, physics/anatomy.ts
 *    estimateFacePath: spin axis → face to path through the spin loft, start
 *    line → face). Shown with *, never saved into the shot.
 *  - Start direction from face angle (+ path): face × share + path × rest
 *    (physics/anatomy.ts faceShare).
 *  - Physics (physics/flight.ts) from ball speed + launch + spin (+ spin axis
 *    and launch direction when known): carry, height, landing angle, and
 *    offline only when both spin axis and launch direction are known.
 *  - Total = carry + expected roll on a level fairway (physics/rollout.ts).
 */
import type { ShotMetrics } from '../types'
import { fittedFlight, type TourRow } from '../physics/tourTable'
import { simulate } from '../physics/flight'
import { rollOfFlight } from '../physics/rollout'
import { ANATOMY_TUNING, estimateFacePath } from '../physics/anatomy'

export interface Filled {
  metrics: ShotMetrics
  /** Keys that were filled in, not read from the sim */
  estimated: Array<keyof ShotMetrics>
  /** Expected roll on a level fairway, yards (supplementary; undefined without launch data) */
  expectedRoll?: number
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/**
 * `row` = the club's tour row (or the look-alike club for no-club shots), so
 * carry uses that club's carry fit; null = raw physics.
 */
export function fillIn(src: ShotMetrics, row: TourRow | null): Filled {
  const m: ShotMetrics = { ...src }
  const estimated: Array<keyof ShotMetrics> = []
  const put = (k: keyof ShotMetrics, v: number): void => {
    if (num(m[k]) || !Number.isFinite(v)) return
    m[k] = v
    estimated.push(k)
  }

  // Exact arithmetic
  if (num(m.ballSpeed) && num(m.clubSpeed) && m.clubSpeed > 0) put('smashFactor', m.ballSpeed / m.clubSpeed)
  if (num(m.ballSpeed) && num(m.smashFactor) && m.smashFactor > 0) put('clubSpeed', m.ballSpeed / m.smashFactor)
  if (num(m.clubSpeed) && num(m.smashFactor)) put('ballSpeed', m.clubSpeed * m.smashFactor)
  if (num(m.faceAngle) && num(m.clubPath)) put('faceToPath', m.faceAngle - m.clubPath)
  if (num(m.faceToPath) && num(m.clubPath)) put('faceAngle', m.faceToPath + m.clubPath)
  if (num(m.faceAngle) && num(m.faceToPath)) put('clubPath', m.faceAngle - m.faceToPath)

  // No club data: face to path from the spin axis, face and path from the start line
  if (!num(m.faceAngle) || !num(m.clubPath) || !num(m.faceToPath)) {
    const fp = estimateFacePath(m, row, {
      faceToPath: num(m.faceToPath) ? m.faceToPath : undefined,
      faceAngle: num(m.faceAngle) ? m.faceAngle : undefined,
      clubPath: num(m.clubPath) ? m.clubPath : undefined
    })
    if (fp.faceToPath !== undefined) put('faceToPath', fp.faceToPath)
    if (fp.faceAngle !== undefined) put('faceAngle', fp.faceAngle)
    if (fp.clubPath !== undefined) put('clubPath', fp.clubPath)
    if (num(m.faceAngle) && num(m.clubPath)) put('faceToPath', m.faceAngle - m.clubPath)
  }

  // Start direction from the face (and path): the ball starts mostly where the face points
  if (num(m.faceAngle)) {
    const share = row?.line === 'wood' ? ANATOMY_TUNING.faceShareWood : ANATOMY_TUNING.faceShareIron
    put('launchDirection', share * m.faceAngle + (1 - share) * (num(m.clubPath) ? m.clubPath : 0))
  }

  // Physics from the launch
  let expectedRoll: number | undefined
  if (num(m.ballSpeed) && num(m.launchAngle) && num(m.spinRate) && m.ballSpeed > 5) {
    const l = {
      ballSpeed: m.ballSpeed,
      launch: m.launchAngle,
      spin: m.spinRate,
      spinAxis: num(m.spinAxis) ? m.spinAxis : 0,
      direction: num(m.launchDirection) ? m.launchDirection : 0
    }
    const tr = row ? fittedFlight(row, l) : simulate(l)
    put('carry', tr.carry)
    put('height', tr.apex * 3)
    put('landingAngle', tr.descent)
    if (num(src.spinAxis) && num(src.launchDirection)) put('offline', tr.offline)
    expectedRoll = rollOfFlight(tr).roll
    if (num(m.carry)) put('total', m.carry + expectedRoll)
  }
  return { metrics: m, estimated, expectedRoll }
}
