/**
 * Scorecard: shared shapes for shot data and the scoring engine.
 *
 * Shot data comes from a launch monitor connection (GSPro OpenConnect, Garmin
 * R10, export files, web inbox: src/shared/launchMonitor.ts), by hand, or
 * later a screen scan of the simulator display. Every metric is optional:
 * the scanner imports whatever tiles it can read.
 */
import type { LmMetrics } from '../../../../shared/launchMonitor'

/** Where a shot's numbers came from. */
export type ShotSource = 'manual' | 'screen-scan' | 'import' | 'launch-monitor'

/**
 * Every number a shot can have, the same list every source converts into
 * (shared/launchMonitor.ts LmMetrics, Dec 7 2026): the 17 core numbers the
 * Scorecard grades with plus everything else a monitor can show (back/side
 * spin, spin loft, lie, impact, swing plane/direction, low point, hang time,
 * curve, total side, roll, from pin). Units: mph, yd, ft (height), rpm,
 * degrees, mm (impact), inches (low point), seconds; + = right / open / in-to-out.
 */
export type ShotMetrics = LmMetrics

export interface Shot {
  id: string
  /** ISO time the shot was hit / entered */
  at: string
  source: ShotSource
  /** Player folder name, null = Guest (same as the Swing Database) */
  player: string | null
  club: string
  /** Target distance in yards, if known (helps scoring) */
  target?: number
  metrics: ShotMetrics
  /** Labeled values the scanner read that aren't in ShotMetrics */
  extra?: Record<string, string | number>
  /** A swing video captured with this shot, if any */
  clipPath?: string
  /**
   * The grade it got when it was hit (Dec 5 2026: "once scored, it is history").
   * Kept as long as the shot's club and numbers are the same; never redone by a
   * newer scoring model. See lib/scorecard/v3/frozen.ts.
   */
  graded?: FrozenGrade
}

/** A shot's grade as it was given (saved with the shot in the day file) */
export interface FrozenGrade {
  /** Scoring model that graded it (shared/scoringModel.ts) */
  model: string
  /** When it was graded */
  at: string
  /** The club + numbers it was graded on; if they change (club fixed, re-read) it's graded again */
  sig: string
  score: ShotScore
  diagnosis?: ShotDiagnosis
  guess?: { club: string; conf: number; switched: boolean }
}

export interface ShotScore {
  /** 0–100 */
  total: number
  /** e.g. [{ label: 'Distance control', value: 82 }, …] */
  /** value undefined = not graded (no data for it), shown as "—" */
  breakdown: Array<{ label: string; value?: number; detail?: string }>
  notes?: string
  /** The carry (yd) this shot was aimed at, if the engine sets one (plots: long/short of target) */
  target?: number
}

export interface ScoringContext {
  /** Earlier shots this session (newest last), for consistency-type scores */
  history: Shot[]
}

/** Live = running grade as shots arrive; Test = a set number of shots per club. */
export type ScoringMode = 'live' | 'test'

export interface SessionOptions {
  mode: ScoringMode
  /** Test mode: shots per club in the test (e.g. 15) */
  testShots?: number
  /**
   * What the engine may know about the golfer (engine v3 uses it; v2 ignores
   * it): handedness and the memory of earlier sessions (learned targets,
   * target history, recurring causes). `date` = the session being graded, so
   * its own earlier save isn't counted twice.
   */
  context?: {
    hand?: 'R' | 'L'
    memory?: unknown
    date?: string
    /** The golfer (player folder, null = Guest): the master scorecard entry is per golfer per day */
    player?: string | null
    /**
     * What everyone's shots taught the model, frozen for this model version
     * (v3/baseline.ts; Dec 5 2026). Left out = the baseline that ships with the app.
     * The live master file is never read for grading: it only collects.
     */
    baseline?: unknown
  }
}

/** One thing that pushed a shot off its target (engine v3). */
export interface ShotCause {
  /** face = clubface to target (start line + the launch/spin it causes), clubPath = the path's share of the start line, path = face to path (curve), strike = smash, speed = swing speed, launchSpin = launch/spin not explained by the face, other = what's left */
  key: 'face' | 'clubPath' | 'path' | 'strike' | 'speed' | 'launchSpin' | 'other'
  /** The number behind it, e.g. 'faceAngle' */
  metric?: keyof ShotMetrics
  /** Golfer-relative value: + = open / slice side, or + = more than usual */
  value?: number
  /** Yards of miss it explains: side (+ = open side) and depth (+ = long) */
  sideYd: number
  depthYd: number
  /** True when the number behind it was filled in (*), not read from the sim */
  estimated?: boolean
  text: string
}

/** Why a shot scored what it did (engine v3). */
export interface ShotDiagnosis {
  /** Biggest cause first */
  causes: ShotCause[]
  /** One or two sentences for the shot card */
  summary: string
  /** One line, coach's words (Dec 4 2026): "Push hook, missed 20 yd left because the face was 6° closed to the path." */
  line?: string
  /** Miss vs target: + = long / open side (golfer-relative) */
  depthYd: number
  sideYd: number
  /** Coach's name for the shot, e.g. "Push draw that over-curved" (Dec 1 2026) */
  shape?: string
}

/** A pattern across the session's low-scoring shots (engine v3). */
export interface SessionPattern {
  key: ShotCause['key']
  /** Direction: +1 open / more, −1 closed / less */
  sign: 1 | -1
  /** Low-scoring shots it was the main cause of, out of `of` */
  count: number
  of: number
  /** Average of the number behind it on those shots, golfer-relative */
  avgValue?: number
  metric?: keyof ShotMetrics
  /** Average miss on those shots, golfer-relative */
  avgSideYd: number
  avgDepthYd: number
  /** Earlier sessions where this was also the main pattern (from memory) */
  recurring?: { sessions: number; of: number }
  text: string
}

/** What one shot shows in the shot list / score panel. */
export interface ShotGrade {
  /** 'graded' | 'baseline' (waiting for 3 shots) | 'invalid' (data error) | 'unscored' (club not graded, e.g. putter) */
  status: 'graded' | 'baseline' | 'invalid' | 'unscored'
  /** Grade the shot got when it landed (against the baseline at that moment) */
  live?: ShotScore
  /** Same shot regraded against the session's current/final baseline */
  final?: ShotScore
  /** Why it isn't graded, or extra info */
  message?: string
  /**
   * Engine v3: the shot's numbers with any gaps filled in. `estimated` lists
   * the ones that were NOT read from the sim (shown with *). The shot's own
   * saved numbers are never changed.
   */
  filled?: ShotMetrics
  estimated?: Array<keyof ShotMetrics>
  /** Engine v3: what caused the miss */
  diagnosis?: ShotDiagnosis
  /** Engine v3: expected roll (supplementary, never graded) */
  expectedRoll?: number
  /** No club picked: the club the shot looks like (v3/clubGuess.ts) */
  guess?: { club: string; conf: number; switched: boolean }
  /** Set when this is the grade saved with the shot (Shot.graded), not a fresh one */
  frozen?: { model: string; at: string }
}

export interface ClubSessionGrade {
  club: string
  group: string
  /** Valid shots with this club */
  shots: number
  /** 0–100, undefined until there is at least one graded shot (or the test is finished) */
  grade?: number
  /** Fewer than 5 shots: grade is shot quality only */
  provisional: boolean
  /** ± band on the grade (90% interval) */
  band?: number
  breakdown: Array<{ label: string; value: number; weight: number; detail?: string }>
  /** e.g. 'Check club' */
  flags: string[]
  /** Reference ball speed (mph) and expected carry (yd) used for targets */
  vRef?: number
  expectedCarry?: number
  /** Live mode: running (recent-weighted) grade */
  running?: number
  /** Test mode progress */
  test?: { done: number; total: number }
  /** Engine v3: session summary for this club / no club, and its main pattern */
  summary?: string
  pattern?: SessionPattern
  /** Engine v3: the target now and how it has moved over time (oldest first) */
  targetTrack?: Array<{ date: string; target: number; ballSpeed: number; shots: number }>
  /** Master scorecard: the numbers costing the most points vs good shots by everyone on this PC, biggest first */
  costs?: ClubCost[]
}

/** One number costing a golfer points with a club (from the master scorecard, Dec 1 2026) */
export interface ClubCost {
  /** Master metric key (sm, fa, ld, ftp, ax, pa, lo, sr, aa) */
  key: string
  /** e.g. "smash 1.29 vs 1.36" */
  text: string
  /** The golfer's average and good shots' (golfer-relative, + = open side) */
  you: number
  good: number
  /** Estimated points a shot it costs */
  points: number
  shots: number
}

export interface SessionGrade {
  shots: Record<string, ShotGrade>
  clubs: ClubSessionGrade[]
  overall?: { grade: number; provisional: boolean; groups: Array<{ group: string; weight: number; grade: number; shots: number }>; note?: string }
  /** Engine v3: the whole session in a few sentences + its main pattern */
  summary?: { text: string; pattern?: SessionPattern }
  /** Engine v3: what this session adds to the golfer's memory (saved by the store) */
  memory?: unknown
  /** Engine v3: this session's entry in the master scorecard (saved by the store) */
  master?: unknown
}

/**
 * The plug-in point for Brendan's scoring algorithm. Implement this in
 * lib/scorecard/engines/<name>.ts and register it in lib/scorecard/engine.ts.
 * An engine provides `score` (each shot on its own) or `gradeSession` (the
 * whole session at once: baselines, regrading, club and overall grades).
 */
export interface ScoringEngine {
  id: string
  name: string
  version: string
  /** Metrics the engine needs; the UI flags shots that are missing them */
  requires?: Array<keyof ShotMetrics>
  /** Clubs the engine knows, in bag order (the UI offers these) */
  clubs?: string[]
  score?: (shot: Shot, ctx: ScoringContext) => ShotScore | Promise<ShotScore>
  gradeSession?: (shots: Shot[], opts: SessionOptions) => SessionGrade
}

/** Labels + units for the data tiles, in display order. `more` = shown only when the shot has it, not in the hand-entry form (Dec 7 2026). */
export const METRIC_FIELDS: Array<{ key: keyof ShotMetrics; label: string; unit: string; more?: true }> = [
  { key: 'clubSpeed', label: 'Club speed', unit: 'mph' },
  { key: 'ballSpeed', label: 'Ball speed', unit: 'mph' },
  { key: 'smashFactor', label: 'Smash', unit: '' },
  { key: 'launchAngle', label: 'Launch', unit: '°' },
  { key: 'launchDirection', label: 'Launch dir', unit: '°' },
  { key: 'spinRate', label: 'Spin', unit: 'rpm' },
  { key: 'spinAxis', label: 'Spin axis', unit: '°' },
  { key: 'attackAngle', label: 'Attack', unit: '°' },
  { key: 'clubPath', label: 'Club path', unit: '°' },
  { key: 'faceAngle', label: 'Face angle', unit: '°' },
  { key: 'faceToPath', label: 'Face to path', unit: '°' },
  { key: 'dynamicLoft', label: 'Dyn. loft', unit: '°' },
  { key: 'height', label: 'Height', unit: 'ft' },
  { key: 'landingAngle', label: 'Land angle', unit: '°' },
  { key: 'carry', label: 'Carry', unit: 'yd' },
  { key: 'total', label: 'Total', unit: 'yd' },
  { key: 'offline', label: 'Offline', unit: 'yd' },
  { key: 'backSpin', label: 'Back spin', unit: 'rpm', more: true },
  { key: 'sideSpin', label: 'Side spin', unit: 'rpm', more: true },
  { key: 'spinLoft', label: 'Spin loft', unit: '°', more: true },
  { key: 'dynamicLie', label: 'Lie', unit: '°', more: true },
  { key: 'closureRate', label: 'Closure rate', unit: '°/s', more: true },
  { key: 'impactHeight', label: 'Impact height', unit: 'mm', more: true },
  { key: 'impactOffset', label: 'Impact offset', unit: 'mm', more: true },
  { key: 'swingPlane', label: 'Swing plane', unit: '°', more: true },
  { key: 'swingDirection', label: 'Swing dir', unit: '°', more: true },
  { key: 'lowPoint', label: 'Low point', unit: 'in', more: true },
  { key: 'hangTime', label: 'Hang time', unit: 's', more: true },
  { key: 'curve', label: 'Curve', unit: 'yd', more: true },
  { key: 'sideTotal', label: 'Total side', unit: 'yd', more: true },
  { key: 'roll', label: 'Roll', unit: 'yd', more: true },
  { key: 'fromPin', label: 'From pin', unit: 'yd', more: true }
]
