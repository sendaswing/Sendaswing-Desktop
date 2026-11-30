/**
 * Scorecard: shared shapes for shot data and the scoring engine.
 *
 * Shot data will come from a screen scan of the simulator / launch monitor
 * display (GSPro, Trackman, …; planned) or by hand. Every metric is optional:
 * the scanner imports whatever tiles it can read.
 */

/** Where a shot's numbers came from. */
export type ShotSource = 'manual' | 'screen-scan' | 'import'

/** Known metrics (units in the comments). Anything else goes in `extra`. */
export interface ShotMetrics {
  clubSpeed?: number      // mph
  ballSpeed?: number      // mph
  smashFactor?: number
  launchAngle?: number    // degrees
  launchDirection?: number // degrees, + = right
  spinRate?: number       // rpm
  spinAxis?: number       // degrees, + = right
  attackAngle?: number    // degrees
  clubPath?: number       // degrees, + = in-to-out
  faceAngle?: number      // degrees, + = open
  faceToPath?: number     // degrees
  dynamicLoft?: number    // degrees
  height?: number         // ft
  landingAngle?: number   // degrees
  carry?: number          // yd
  total?: number          // yd
  offline?: number        // yd, + = right
}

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
}

export interface ShotScore {
  /** 0–100 */
  total: number
  /** e.g. [{ label: 'Distance control', value: 82 }, …] */
  breakdown: Array<{ label: string; value: number; detail?: string }>
  notes?: string
}

export interface ScoringContext {
  /** Earlier shots this session (newest last), for consistency-type scores */
  history: Shot[]
}

/**
 * The plug-in point for Brendan's scoring algorithm. Implement this in
 * lib/scorecard/engines/<name>.ts and register it in lib/scorecard/engine.ts.
 */
export interface ScoringEngine {
  id: string
  name: string
  version: string
  /** Metrics the engine needs; the UI flags shots that are missing them */
  requires?: Array<keyof ShotMetrics>
  score: (shot: Shot, ctx: ScoringContext) => ShotScore | Promise<ShotScore>
}

/** Labels + units for the data tiles, in display order. */
export const METRIC_FIELDS: Array<{ key: keyof ShotMetrics; label: string; unit: string }> = [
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
  { key: 'offline', label: 'Offline', unit: 'yd' }
]
