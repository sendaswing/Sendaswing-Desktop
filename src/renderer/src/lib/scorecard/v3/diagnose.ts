/**
 * What caused the miss (engine v3, Brendan Nov 30 2026).
 *
 * Every graded shot misses its target by some yards long/short and left/right.
 * This splits that miss into the numbers behind it, in yards, so the biggest
 * one can be named:
 *
 *   SIDE  (golfer-relative: + = open / slice side)
 *     face  — the clubface to the target sets most of the start line (face
 *             angle, or launch direction when the face isn't known)
 *     clubPath — when face AND path are known (read, or worked out from start
 *             line + spin axis, Dec 1 2026), the path's share of the start line
 *     path  — face to path (or spin axis) bends it: the curve
 *   DEPTH (+ = long)
 *     strike — smash below the golfer's usual: ball speed lost on the face
 *     speed  — club speed above/below the golfer's usual
 *     face   — Brendan's rule: a closed face launches lower with less spin
 *              (longer), an open face higher with more (shorter). When launch
 *              and spin move the way the face says, those yards go to the FACE
 *     launchSpin — launch/spin away from the golfer's usual for this club
 *              (learned; the club's ideal until they have shots) that the
 *              face doesn't explain
 *     other — whatever is left
 *
 * Yards come from the physics (physics/flight.ts): e.g. the carry at the
 * shot's launch and spin minus the carry at the ideal launch and spin, same
 * ball speed. Filled-in numbers (*) are marked so the text can say so.
 *
 * Session: the main cause of each LOW-scoring shot is tallied; if one cause
 * in one direction runs through enough of them, that's the session's pattern
 * ("Clubface closed on 7 of 9 low-scoring shots → misses left"). The engine
 * saves it to memory and says when it keeps coming back.
 */
import type { ShotCause, ShotDiagnosis, ShotMetrics, SessionPattern } from '../types'
import { ANATOMY_TUNING, shotAnatomy, shotShape, faceEffect, toOpenSide, type Hand } from '../physics/anatomy'
import { fittedFlight, idealFlight, idealLaunch, type TourRow } from '../physics/tourTable'

export const DIAG_TUNING = {
  /** Causes smaller than this (yards) aren't listed */
  minYd: 1,
  /** "On target" when within max(onTargetYd, onTargetShare × target) both ways */
  onTargetYd: 3,
  onTargetShare: 0.03,
  /** A second cause is mentioned when it's at least this share of the first */
  secondShare: 0.4,
  /**
   * Shots under this grade are "low-scoring" for the session pattern. 82 since
   * the gentler accuracy curve (Dec 5 2026): a 15% miss now grades ~75–80, which
   * is still a miss worth finding the pattern in (old scale 75 ≈ new ~84).
   */
  lowGrade: 82,
  /** A pattern needs at least this many low shots and this share of them */
  patternMin: 2,
  patternShare: 0.4,
  /** Smash this far under the golfer's usual counts as a strike loss */
  strikeTolerance: 0.01,
  /** Face + curve count as one clubface problem only when the face's start line is at least this share of the curve */
  faceMergeShare: 0.3
}

const r0 = (v: number): string => String(Math.round(Math.abs(v)))
const r1 = (v: number): string => (Math.round(Math.abs(v) * 10) / 10).toFixed(1).replace(/\.0$/, '')
const star = (est: boolean): string => (est ? '*' : '')
const sideWord = (sideOpen: number, hand: Hand): string => (toOpenSide(sideOpen, hand) >= 0 ? 'right' : 'left')
const depthWord = (d: number): string => (d >= 0 ? 'long' : 'short')

export interface DiagnoseInput {
  hand: Hand
  /** Filled metrics + which were filled */
  m: ShotMetrics
  estimated: Set<keyof ShotMetrics>
  row: TourRow
  /** True for no-club shots: the target came from the shot's own launch and spin */
  noClub: boolean
  target: number
  /** Learned carry ratio and usual numbers used for the target */
  ratio: number
  usualBallSpeed: number
  usualSmash?: number
  usualClubSpeed?: number
  /**
   * The golfer's own launch / spin with this club (learned, faded in from the
   * ideal): launch = ideal + launchOff, spin = ideal × spinRatio. Launch and
   * spin are judged against THIS, not the tour ideal (Dec 1 2026): a
   * muscleback spins more than a game-improvement iron, and that's not a miss.
   */
  usualLaunch?: { launchOff: number; spinRatio: number; shots: number; from?: 'master' }
}

/** What this golfer usually launches and spins with this club at ball speed v */
function refLaunch(row: TourRow, v: number, u: DiagnoseInput['usualLaunch']): { ballSpeed: number; launch: number; spin: number; label: string } {
  const ideal = idealLaunch(row, v)
  if (!u) return { ...ideal, label: 'ideal' }
  // Starts from everyone's usual on this PC (master scorecard) once the club has 20 shots there
  const label = u.shots > 0 ? 'your usual' : u.from === 'master' ? 'the usual here' : 'ideal'
  return { ...ideal, launch: ideal.launch + u.launchOff, spin: ideal.spin * u.spinRatio, label }
}

export function diagnoseShot(x: DiagnoseInput): ShotDiagnosis {
  const T = DIAG_TUNING
  const { m, hand, row, estimated } = x
  const est = (k: keyof ShotMetrics): boolean => estimated.has(k)
  const carry = m.carry ?? x.target
  const depth = carry - x.target
  const side = m.offline !== undefined ? toOpenSide(m.offline, hand) : 0
  const causes: ShotCause[] = []
  const anat = shotAnatomy(m, hand, row)

  // ── Side: start line (face) + curve (path) ──
  let faceSide = 0
  let pathStartSide = 0
  let pathSide = 0
  const faceMetric: keyof ShotMetrics | undefined = m.faceAngle !== undefined ? 'faceAngle' : m.launchDirection !== undefined ? 'launchDirection' : m.spinAxis !== undefined ? 'spinAxis' : undefined
  if (anat.startOpen !== undefined) {
    faceSide = anat.startOpen
    pathSide = anat.curveOpen ?? 0
    // Face and path both known: the face starts it share × face, the path the rest
    if (m.faceAngle !== undefined && m.clubPath !== undefined && carry > 0) {
      const share = row.line === 'wood' ? ANATOMY_TUNING.faceShareWood : ANATOMY_TUNING.faceShareIron
      faceSide = toOpenSide(carry * Math.tan((share * m.faceAngle * Math.PI) / 180), hand)
      pathStartSide = anat.startOpen - faceSide
    }
  }
  let otherSide = side - faceSide - pathStartSide - pathSide

  // ── Depth: ball speed (strike + swing speed), launch/spin (face or not), rest ──
  const v = m.ballSpeed ?? x.usualBallSpeed
  let strikeDepth = 0
  let speedDepth = 0
  if (!x.noClub && Math.abs(v - x.usualBallSpeed) > 0.05) {
    const speedYd = (idealFlight(row, v).carry - idealFlight(row, x.usualBallSpeed).carry) * x.ratio
    const smash = m.smashFactor
    const cs = m.clubSpeed
    if (smash !== undefined && cs !== undefined && x.usualSmash !== undefined) {
      // Ball speed change = club speed × smash change (strike) + smash × club speed change (swing)
      const strikeMph = cs * (smash - x.usualSmash)
      const share = Math.max(-1.5, Math.min(1.5, strikeMph / (v - x.usualBallSpeed)))
      strikeDepth = speedYd * share
      speedDepth = speedYd - strikeDepth
    } else if (smash !== undefined && x.usualSmash !== undefined && smash < x.usualSmash - T.strikeTolerance) {
      strikeDepth = speedYd
    } else {
      speedDepth = speedYd
    }
  }
  let launchSpinDepth = 0
  const ref = refLaunch(row, v, x.usualLaunch)
  const refCarry = fittedFlight(row, ref).carry
  if (!x.noClub && m.launchAngle !== undefined && m.spinRate !== undefined) {
    const at = fittedFlight(row, { ballSpeed: v, launch: m.launchAngle, spin: m.spinRate }).carry
    launchSpinDepth = (at - refCarry) * x.ratio
  }
  // Brendan's rule: launch and spin moving the way the face says → the face
  let faceDepth = 0
  const face = anat.face
  if (launchSpinDepth !== 0 && face && face.state !== 'square' && m.launchAngle !== undefined && m.spinRate !== undefined) {
    const e = faceEffect(face.openDeg)
    const lowAndLess = m.launchAngle < ref.launch && m.spinRate < ref.spin
    const highAndMore = m.launchAngle > ref.launch && m.spinRate > ref.spin
    if ((face.state === 'closed' && lowAndLess) || (face.state === 'open' && highAndMore)) {
      // The share the face explains: its expected carry change, capped at what happened
      const expected = (fittedFlight(row, { ballSpeed: v, launch: ref.launch + e.launchDeg, spin: ref.spin * e.spin }).carry - refCarry) * x.ratio
      faceDepth = Math.sign(launchSpinDepth) === Math.sign(expected) ? (Math.abs(expected) >= Math.abs(launchSpinDepth) ? launchSpinDepth : expected) : 0
      launchSpinDepth -= faceDepth
    }
  }
  const otherDepth = depth - strikeDepth - speedDepth - launchSpinDepth - faceDepth

  // ── Build the causes ──
  const faceVal = face?.openDeg
  const faceEst = faceMetric ? est(faceMetric) || face?.confidence === 'fair' || face?.confidence === 'weak' : true
  if (Math.hypot(faceSide, faceDepth) >= T.minYd && faceVal !== undefined) {
    const closed = faceVal < 0
    const parts: string[] = []
    if (Math.abs(faceSide) >= T.minYd) parts.push(`started ${r0(faceSide)} yd ${sideWord(faceSide, hand)}`)
    if (Math.abs(faceDepth) >= T.minYd) parts.push(`${closed ? 'lower launch, less spin' : 'higher launch, more spin'}: ${r0(faceDepth)} yd ${depthWord(faceDepth)}`)
    causes.push({
      key: 'face', metric: faceMetric, value: faceVal, sideYd: faceSide, depthYd: faceDepth, estimated: faceEst,
      text: `Clubface ${r1(faceVal)}°${star(faceEst)} ${closed ? 'closed' : 'open'}${faceMetric === 'faceAngle' ? '' : ' (from start line)'} → ${parts.join('; ')}`
    })
  }
  if (Math.abs(pathStartSide) >= T.minYd && m.clubPath !== undefined) {
    const e = est('clubPath')
    const pv = toOpenSide(m.clubPath, hand) // + = in-to-out for either hand
    causes.push({
      key: 'clubPath', metric: 'clubPath', value: pv, sideYd: pathStartSide, depthYd: 0, estimated: e,
      text: `Club path ${r1(pv)}°${star(e)} ${pv >= 0 ? 'in-to-out' : 'out-to-in'} → started ${r0(pathStartSide)} yd ${sideWord(pathStartSide, hand)}`
    })
  }
  const ftp = m.faceToPath !== undefined ? toOpenSide(m.faceToPath, hand) : m.spinAxis !== undefined ? toOpenSide(m.spinAxis, hand) : undefined
  const ftpMetric: keyof ShotMetrics = m.faceToPath !== undefined ? 'faceToPath' : 'spinAxis'
  // One clubface problem: face closed (or open) to the target AND to the path
  // the same way → the start line and the curve are both the face's doing
  // (Brendan: "always misses left because the clubface was closed").
  const faceCause = causes.find((c) => c.key === 'face')
  // Only when the face's own start line is a real part of it (Dec 1 2026: a
  // 2°* closed face with a 16 yd hook is a face-to-path problem, not a face one)
  const sameWay = faceCause && faceVal !== undefined && ftp !== undefined && Math.abs(pathSide) >= T.minYd &&
    Math.sign(faceVal) === Math.sign(ftp) && Math.sign(faceSide || pathSide) === Math.sign(pathSide) &&
    Math.abs(faceSide) >= T.faceMergeShare * Math.abs(pathSide)
  if (faceCause && sameWay) {
    const closed = faceVal! < 0
    const e = est(ftpMetric)
    faceCause.sideYd += pathSide
    faceCause.estimated = faceCause.estimated || e
    const toPath = ftpMetric === 'faceToPath' ? `, ${r1(ftp!)}°${star(e)} ${closed ? 'closed' : 'open'} to the path` : ''
    const parts: string[] = []
    if (Math.abs(faceSide) >= T.minYd) parts.push(`started ${r0(faceSide)} yd ${sideWord(faceSide, hand)}`)
    parts.push(`curved ${r0(pathSide)} yd more ${sideWord(pathSide, hand)}`)
    if (Math.abs(faceDepth) >= T.minYd) parts.push(`${closed ? 'lower launch, less spin' : 'higher launch, more spin'}: ${r0(faceDepth)} yd ${depthWord(faceDepth)}`)
    faceCause.text = `Clubface ${r1(faceVal!)}°${star(faceEst)} ${closed ? 'closed' : 'open'}${faceMetric === 'faceAngle' ? '' : ' (from start line)'}${toPath} → ${parts.join('; ')}`
  } else if (Math.abs(pathSide) >= T.minYd) {
    const metric = ftpMetric
    const e = est(metric)
    const what = metric === 'faceToPath' && ftp !== undefined
      ? `Face ${r1(ftp)}°${star(e)} ${ftp < 0 ? 'closed' : 'open'} to the path`
      : ftp !== undefined ? `Spin axis ${r1(ftp)}°${star(e)} toward the ${pathSide < 0 ? 'hook' : 'slice'} side` : 'Curve'
    causes.push({
      key: 'path', metric, value: ftp, sideYd: pathSide, depthYd: 0, estimated: e,
      text: `${what} → curved ${r0(pathSide)} yd ${sideWord(pathSide, hand)} (${pathSide < 0 ? 'draw/hook' : 'fade/slice'})`
    })
  }
  if (Math.abs(strikeDepth) >= T.minYd && m.smashFactor !== undefined) {
    const e = est('smashFactor')
    causes.push({
      key: 'strike', metric: 'smashFactor', value: x.usualSmash !== undefined ? m.smashFactor - x.usualSmash : undefined, sideYd: 0, depthYd: strikeDepth, estimated: e,
      text: strikeDepth < 0
        ? `Strike: smash ${m.smashFactor.toFixed(2)}${star(e)} vs your usual ${x.usualSmash?.toFixed(2) ?? '—'} → ${r0(strikeDepth)} yd short`
        : `Strike: smash ${m.smashFactor.toFixed(2)}${star(e)}, better than usual → ${r0(strikeDepth)} yd long`
    })
  }
  if (Math.abs(speedDepth) >= T.minYd) {
    const cs = m.clubSpeed
    const e = est('clubSpeed')
    causes.push({
      key: 'speed', metric: cs !== undefined ? 'clubSpeed' : 'ballSpeed', value: cs !== undefined && x.usualClubSpeed !== undefined ? cs - x.usualClubSpeed : v - x.usualBallSpeed, sideYd: 0, depthYd: speedDepth, estimated: e,
      text: cs !== undefined && x.usualClubSpeed !== undefined
        ? `Swing speed ${r1(cs)}${star(e)} mph vs your usual ${r1(x.usualClubSpeed)} → ${r0(speedDepth)} yd ${depthWord(speedDepth)}`
        : `Ball speed ${r1(v)} mph vs your usual ${r1(x.usualBallSpeed)} → ${r0(speedDepth)} yd ${depthWord(speedDepth)}`
    })
  }
  if (Math.abs(launchSpinDepth) >= T.minYd && m.launchAngle !== undefined && m.spinRate !== undefined) {
    const e = est('launchAngle') || est('spinRate')
    causes.push({
      key: 'launchSpin', metric: Math.abs(m.spinRate / ref.spin - 1) > Math.abs(m.launchAngle / ref.launch - 1) ? 'spinRate' : 'launchAngle',
      value: m.spinRate - ref.spin, sideYd: 0, depthYd: launchSpinDepth, estimated: e,
      text: `Launch ${r1(m.launchAngle)}°${star(est('launchAngle'))} / spin ${Math.round(m.spinRate)}${star(est('spinRate'))} vs ${ref.label} ${r1(ref.launch)}° / ${Math.round(ref.spin)} → ${r0(launchSpinDepth)} yd ${depthWord(launchSpinDepth)}${loftWhy(m)}`
    })
  }
  if (anat.startOpen === undefined && Math.abs(side) >= T.minYd) otherSide = side
  if (Math.hypot(otherSide, otherDepth) >= Math.max(T.minYd, 2)) {
    const parts: string[] = []
    if (Math.abs(otherDepth) >= 2) parts.push(`${r0(otherDepth)} yd ${depthWord(otherDepth)}`)
    if (Math.abs(otherSide) >= 2) parts.push(`${r0(otherSide)} yd ${sideWord(otherSide, hand)}`)
    causes.push({
      key: 'other', sideYd: Math.abs(otherSide) >= 2 ? otherSide : 0, depthYd: Math.abs(otherDepth) >= 2 ? otherDepth : 0,
      text: anat.startOpen === undefined && Math.abs(otherSide) >= 2
        ? `${parts.join(', ')} — no face or start-line data to say why`
        : `${parts.join(', ')} not explained by the numbers`
    })
  }
  causes.sort((a, b) => Math.hypot(b.sideYd, b.depthYd) - Math.hypot(a.sideYd, a.depthYd))

  // ── Shot shape (coach's words) ──
  const launchOff = !x.noClub && m.launchAngle !== undefined ? m.launchAngle - ref.launch : undefined
  const shape = shotShape(anat, m.carry, launchOff)

  // ── Shot summary ──
  const tol = Math.max(T.onTargetYd, T.onTargetShare * x.target)
  const missText = `${r0(depth)} yd ${depthWord(depth)}${m.offline !== undefined ? `, ${r0(side)} yd ${sideWord(side, hand)}` : ''} of the ${Math.round(x.target)} yd target`
  let summary: string
  const lead = shape ? `${shape}: ` : ''
  if (Math.abs(depth) <= tol && Math.abs(side) <= tol) {
    summary = `On target${shape ? ` (${shape.toLowerCase()})` : ''}: ${missText}.`
  } else if (!causes.length) {
    summary = `${lead}${lead ? missText : missText[0].toUpperCase() + missText.slice(1)}.`
  } else {
    const [a, b] = causes
    summary = `${lead}${lead ? missText : missText[0].toUpperCase() + missText.slice(1)}. Main cause: ${a.text}.`
    const showB = !!b && Math.hypot(b.sideYd, b.depthYd) >= T.secondShare * Math.hypot(a.sideYd, a.depthYd)
    if (showB) summary += ` Also: ${b.text}.`
    if (a.estimated || (showB && b.estimated)) summary += ' (* = worked out by the Scorecard, not measured by the sim.)'
  }
  // ── One line (Dec 4 2026, Brendan: "Push hook missed 20 yards left because the
  // path was too many degrees inside-out") — shape, the miss, the main reason ──
  const onTarget = Math.abs(depth) <= tol && Math.abs(side) <= tol
  const misses: string[] = []
  const bigSide = m.offline !== undefined && Math.abs(side) > tol
  const bigDepth = Math.abs(depth) > tol
  if (bigSide && (!bigDepth || Math.abs(side) >= Math.abs(depth))) misses.push(`${r0(side)} yd ${sideWord(side, hand)}`, ...(bigDepth ? [`${r0(depth)} yd ${depthWord(depth)}`] : []))
  else if (bigDepth) misses.push(`${r0(depth)} yd ${depthWord(depth)}`, ...(bigSide ? [`${r0(side)} yd ${sideWord(side, hand)}`] : []))
  const head = shape ?? (onTarget ? 'On target' : 'Missed')
  let line: string
  if (onTarget) {
    line = `${shape ? `${shape}, on target` : 'On target'}: ${Math.round(Math.hypot(depth, m.offline !== undefined ? side : 0))} yd from the ${Math.round(x.target)} yd target.`
  } else {
    const reason = causes[0] ? shortReason(causes[0], m, ref, x) : ''
    line = `${head}${shape ? ', missed' : ''} ${misses.join(' and ')}${reason ? ` because ${reason}` : ''}.`
  }
  return { causes, summary, line, depthYd: depth, sideYd: side, shape }
}

/** The main cause in a few words, for the one-line shot summary */
/**
 * What the club delivered, when the monitor measured it (Dec 7 2026: the extra
 * numbers at work): spin loft drives spin, delivered loft drives launch.
 * Never worked out (*) here: only what the monitor showed.
 */
function loftWhy(m: ShotMetrics): string {
  const bits: string[] = []
  if (m.dynamicLoft !== undefined) bits.push(`delivered loft ${r1(m.dynamicLoft)}°`)
  if (m.spinLoft !== undefined) bits.push(`spin loft ${r1(m.spinLoft)}°`)
  else if (m.dynamicLoft !== undefined && m.attackAngle !== undefined) bits.push(`spin loft ${r1(m.dynamicLoft - m.attackAngle)}°`)
  return bits.length ? ` (${bits.join(', ')})` : ''
}

function shortReason(c: ShotCause, m: ShotMetrics, ref: { launch: number; spin: number; label: string }, x: { usualSmash?: number; usualClubSpeed?: number; usualBallSpeed: number }): string {
  const v = c.value
  const s = star(!!c.estimated)
  switch (c.key) {
    case 'face':
      return v === undefined ? 'of the clubface' : `the clubface was ${r1(v)}°${s} ${v < 0 ? 'closed' : 'open'}`
    case 'clubPath':
      return v === undefined ? 'of the club path' : `the path was ${r1(v)}°${s} ${v >= 0 ? 'in-to-out' : 'out-to-in'}`
    case 'path':
      if (v === undefined) return 'of the curve'
      return c.metric === 'faceToPath'
        ? `the face was ${r1(v)}°${s} ${v < 0 ? 'closed' : 'open'} to the path`
        : `the spin axis tilted ${r1(v)}°${s} to the ${v < 0 ? 'hook' : 'slice'} side`
    case 'strike':
      return c.depthYd < 0
        ? `of the strike (smash ${m.smashFactor?.toFixed(2) ?? '—'}${s} vs your usual ${x.usualSmash?.toFixed(2) ?? '—'})`
        : `of a better strike than usual (smash ${m.smashFactor?.toFixed(2) ?? '—'}${s})`
    case 'speed':
      // Club speed only when the sim showed it; otherwise it's the ball speed (Dec 5 2026: GSPro
      // with a ball-only monitor said "swing speed" for a ball-speed number)
      if (c.metric === 'clubSpeed') return v === undefined ? 'of swing speed' : `swing speed was ${r1(Math.abs(v))} mph ${v < 0 ? 'slower' : 'faster'} than usual`
      return v === undefined ? 'of ball speed' : `ball speed was ${r1(Math.abs(v))} mph ${v < 0 ? 'slower' : 'faster'} than usual`
    case 'launchSpin': {
      if (c.metric === 'spinRate' && m.spinRate !== undefined) {
        const d = m.spinRate - ref.spin
        return `spin was ${Math.round(Math.abs(d))} rpm ${d < 0 ? 'less' : 'more'} than ${ref.label}${loftWhy(m)}`
      }
      if (m.launchAngle !== undefined) {
        const d = m.launchAngle - ref.launch
        return `launch was ${r1(Math.abs(d))}° ${d < 0 ? 'lower' : 'higher'} than ${ref.label}${loftWhy(m)}`
      }
      return ''
    }
    default:
      return ''
  }
}

// ── Session pattern ─────────────────────────────────────────────────────────
const CAUSE_NAME: Record<ShotCause['key'], string> = {
  face: 'Clubface', clubPath: 'Club path', path: 'Face to path', strike: 'Strike', speed: 'Swing speed', launchSpin: 'Launch and spin', other: 'Distance/direction control'
}
/** With no face-to-path number the curve cause is the spin axis itself: call it that (Dec 1 2026) */
const causeName = (key: ShotCause['key'], metric?: keyof ShotMetrics): string =>
  key === 'path' && metric === 'spinAxis' ? 'Curve' : key === 'speed' && metric === 'ballSpeed' ? 'Ball speed' : CAUSE_NAME[key]

function causeSign(c: ShotCause): 1 | -1 {
  if (c.value !== undefined && c.value !== 0) return c.value > 0 ? 1 : -1
  const main = Math.abs(c.sideYd) >= Math.abs(c.depthYd) ? c.sideYd : c.depthYd
  return main >= 0 ? 1 : -1
}

function directionWords(key: ShotCause['key'], sign: 1 | -1, metric?: keyof ShotMetrics): string {
  switch (key) {
    case 'face': return sign < 0 ? 'closed' : 'open'
    case 'clubPath': return sign < 0 ? 'out-to-in' : 'in-to-out'
    case 'path':
      if (metric === 'spinAxis') return sign < 0 ? 'hook spin' : 'slice spin'
      return sign < 0 ? 'closed to the path' : 'open to the path'
    case 'strike': return sign < 0 ? 'off-centre (smash below usual)' : 'better than usual'
    case 'speed': return sign < 0 ? 'slower than usual' : 'faster than usual'
    case 'launchSpin': return sign < 0 ? 'less spin than ideal' : 'more spin than ideal'
    default: return ''
  }
}

/**
 * The main pattern behind the low-scoring shots, if there is one. `shots` =
 * every graded shot of the pool (or the session) with its grade + diagnosis.
 */
export function sessionPattern(shots: Array<{ grade: number; diagnosis?: ShotDiagnosis }>, hand: Hand): SessionPattern | undefined {
  const T = DIAG_TUNING
  const low = shots.filter((s) => s.grade < T.lowGrade && s.diagnosis?.causes.length)
  if (low.length < T.patternMin) return undefined
  const tally = new Map<string, { key: ShotCause['key']; sign: 1 | -1; list: Array<{ c: ShotCause; d: ShotDiagnosis }> }>()
  for (const s of low) {
    const c = s.diagnosis!.causes[0]
    const sign = causeSign(c)
    const id = `${c.key}:${sign}`
    const t = tally.get(id) ?? { key: c.key, sign, list: [] }
    t.list.push({ c, d: s.diagnosis! })
    tally.set(id, t)
  }
  const best = [...tally.values()].sort((a, b) => b.list.length - a.list.length)[0]
  if (!best || best.list.length < T.patternMin || best.list.length / low.length < T.patternShare) return undefined
  const n = best.list.length
  const vals = best.list.map((x) => x.c.value).filter((v): v is number => v !== undefined)
  const avgValue = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : undefined
  const avgSideYd = best.list.reduce((a, x) => a + x.d.sideYd, 0) / n
  const avgDepthYd = best.list.reduce((a, x) => a + x.d.depthYd, 0) / n
  // The most common number behind it (face to path read or worked out, or the spin axis)
  const metricCount = new Map<string, number>()
  for (const x of best.list) if (x.c.metric) metricCount.set(x.c.metric, (metricCount.get(x.c.metric) ?? 0) + 1)
  const metric = ([...metricCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? best.list[0].c.metric) as keyof ShotMetrics | undefined
  const unit = best.key === 'face' || best.key === 'path' || best.key === 'clubPath' ? '°' : best.key === 'speed' ? ' mph' : best.key === 'launchSpin' ? ' rpm' : ''
  const estStar = best.list.some((x) => x.c.estimated) ? '*' : ''
  const valText = avgValue !== undefined
    ? best.key === 'strike' ? ` (avg smash ${avgValue >= 0 ? '+' : '−'}${Math.abs(avgValue).toFixed(2)} vs usual)`
      : best.key === 'path' && metric === 'spinAxis' ? ` (avg spin axis ${r1(avgValue)}°${estStar})`
      : ` (avg ${r1(avgValue)}${unit}${unit === '°' ? estStar : ''} ${directionWords(best.key, best.sign, metric).split(' ')[0]})`
    : ''
  const missParts: string[] = []
  if (Math.abs(avgSideYd) >= 2) missParts.push(`${r0(avgSideYd)} yd ${sideWord(avgSideYd, hand)}`)
  if (Math.abs(avgDepthYd) >= 2) missParts.push(`${r0(avgDepthYd)} yd ${depthWord(avgDepthYd)}`)
  const estimated = best.list.some((x) => x.c.estimated)
  const dir = directionWords(best.key, best.sign, metric)
  const text = `${causeName(best.key, metric)} was the problem: ${dir ? `${dir} on` : 'no single number behind'} ${n} of ${low.length} low-scoring shots${valText}${missParts.length ? ` → misses ${missParts.join(', ')} on average` : ''}.${estimated ? ' (* = worked out by the Scorecard, not measured by the sim.)' : ''}`
  return { key: best.key, sign: best.sign, count: n, of: low.length, avgValue, metric, avgSideYd, avgDepthYd, text }
}
