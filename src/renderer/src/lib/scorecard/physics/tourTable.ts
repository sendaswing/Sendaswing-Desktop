/**
 * Tour flight table + ideal launch for every club (engine v3, Stage 1).
 *
 * Rows are birdies-unity's bag (Assets/Scripts/Engine/Clubs.cs): TrackMan's
 * published PGA Tour averages from driver to PW. TrackMan stops at the PW, so
 * GW / SW / LW launch and spin are birdies' estimates (BallFlight.TourLaunch).
 *
 * Also from birdies, per club: the hit-ellipse size at tour carry (width and
 * depth, yards) and its TILT — long misses lean left, short misses right for a
 * right-hander (mirrored for a lefty in anatomy.ts). Engine v3 uses these as
 * the starting shape of the accuracy zone.
 *
 * Every other club key (2W, 3H, 52deg, DI …) gets its row from these by loft,
 * the same way golfSkillRating's specFor works: woods/hybrids along the wood
 * line, irons/wedges/loft badges along the iron line.
 *
 * `carryFit` = TrackMan carry ÷ simulated carry at tour launch, per club. The
 * physics is within a few % of TrackMan; this small factor makes the target
 * land exactly on the published carry at tour speed. It is applied the same
 * way to the ideal flight and to the shot's own launch, so the launch/spin
 * cost isn't changed by it.
 *
 * These are STARTING numbers (layer 0). The scratch baseline (Brendan's own
 * test sessions), the master model and each golfer's history adjust them later.
 */
import { getClub, toClubKey } from '../../../../../shared/clubs'
import { simulate, type LaunchData, type Trajectory } from './flight'

export interface TourRow {
  key: string
  /** Yards */
  carry: number
  /** mph */
  ballSpeed: number
  /** degrees */
  launch: number
  /** rpm */
  spin: number
  /** Apex, yards */
  apex: number
  /** Descent angle, degrees */
  landAngle: number
  /** Hit ellipse at tour carry: full width (left–right) and depth (short–long), yards */
  width: number
  depth: number
  /** Ellipse tilt, degrees, right-hander: long misses lean left */
  tilt: number
  /** Loft used to place the row on its line */
  loft: number
  /** True when every number came straight from the table (not worked out by loft) */
  exact: boolean
  /** Which line a worked-out row sits on (exact rows: their own) */
  line: 'wood' | 'iron'
}

const R = (key: string, loft: number, carry: number, ballSpeed: number, launch: number, spin: number, apex: number, landAngle: number, width: number, depth: number, tilt: number): TourRow =>
  ({ key, loft, carry, ballSpeed, launch, spin, apex, landAngle, width, depth, tilt, exact: true, line: /^(DR|\dW|\dH)$/.test(key) ? 'wood' : 'iron' })

/** birdies Clubs.Bag (GW/SW/LW speed, launch, spin: birdies TourLaunch estimates) */
export const TOUR_TABLE: TourRow[] = [
  R('DR', 10.5, 275, 167, 10.9, 2686, 32, 38, 36, 24, 0),
  R('3W', 15, 243, 158, 9.2, 3655, 30, 43, 32, 22, 5),
  R('5W', 18, 230, 152, 9.4, 4350, 31, 47, 30, 21, 5),
  R('4H', 22, 225, 146, 10.2, 4437, 29, 47, 28, 20, 8),
  R('4i', 22, 203, 137, 11.0, 4836, 28, 48, 25, 19, 15),
  R('5i', 25, 194, 132, 12.1, 5361, 31, 49, 23, 18, 15),
  R('6i', 28, 183, 127, 14.1, 6231, 30, 50, 21, 17, 15),
  R('7i', 31, 172, 120, 16.3, 7097, 32, 50, 19, 16, 15),
  R('8i', 35, 160, 115, 18.1, 7998, 31, 50, 17, 15, 14),
  R('9i', 40, 148, 109, 20.4, 8647, 30, 51, 15.5, 14, 13),
  R('PW', 45, 136, 102, 24.2, 9304, 29, 52, 14, 13, 12),
  R('GW', 50, 120, 95, 27.5, 9800, 28, 52, 13, 12, 10),
  R('SW', 56, 100, 86, 31, 10200, 27, 53, 12, 11, 10),
  R('LW', 60, 80, 75, 35, 10500, 25, 54, 11, 10, 10)
]

const byKey = new Map(TOUR_TABLE.map((r) => [r.key, r]))
const WOOD_LINE = ['DR', '3W', '5W', '4H'].map((k) => byKey.get(k)!)
const IRON_LINE = ['4i', '5i', '6i', '7i', '8i', '9i', 'PW', 'GW', 'SW', 'LW'].map((k) => byKey.get(k)!)

/** Straight line through the two nearest rows by loft (past the ends: the end segment, extended). */
function along(line: TourRow[], loft: number, pick: (r: TourRow) => number): number {
  let i = 1
  while (i < line.length - 1 && loft > line[i].loft) i++
  const a = line[i - 1]
  const b = line[i]
  if (b.loft === a.loft) return pick(a)
  return pick(a) + ((loft - a.loft) / (b.loft - a.loft)) * (pick(b) - pick(a))
}

const lim = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))
const cache = new Map<string, TourRow | null>()

/**
 * The tour row for a club key ("7i", "52deg", "3H"; old names like "7 Iron"
 * work too). null for putters, chipper, OTHER and broad legacy tags.
 */
export function tourRow(club: string): TourRow | null {
  const key = toClubKey(club) || club
  if (cache.has(key)) return cache.get(key)!
  // The old engine's broad "Hybrid" row = the 4H
  let row: TourRow | null = byKey.get(key === 'Hybrid' ? '4H' : key) ?? null
  const def = getClub(key)
  if (!row && def && def.scored && def.loft !== null) {
    if (key === '1W' || key === 'MINI') {
      row = { ...byKey.get('DR')!, key, loft: def.loft, exact: false, line: 'wood' }
    } else {
      const woodish = def.kind === 'wood' || def.kind === 'hybrid'
      const line = woodish ? WOOD_LINE : IRON_LINE
      const at = (pick: (r: TourRow) => number): number => along(line, def.loft!, pick)
      row = {
        key,
        loft: def.loft,
        carry: lim(at((r) => r.carry), 40, 290),
        ballSpeed: lim(at((r) => r.ballSpeed), 55, 175),
        launch: lim(at((r) => r.launch), 8, 45),
        spin: lim(at((r) => r.spin), 2000, 11500),
        apex: lim(at((r) => r.apex), 20, 35),
        landAngle: lim(at((r) => r.landAngle), 35, 58),
        width: lim(at((r) => r.width), 9, 38),
        depth: lim(at((r) => r.depth), 8, 25),
        tilt: lim(at((r) => r.tilt), 0, 15),
        exact: false,
        line: woodish ? 'wood' : 'iron'
      }
    }
  }
  cache.set(key, row)
  return row
}

// ── Tuning: how the ideal launch moves with ball speed ──────────────────────
export const IDEAL_TUNING = {
  /**
   * birdies keeps tour launch and spin at every swing speed (only ball speed
   * scales). Exponents here let the scratch baseline change that later:
   * spin × (v / tourV)^spinExp, launch × (v / tourV)^launchExp. 0 = birdies.
   */
  spinExp: 0,
  launchExp: 0
}

/** The ideal launch for this club at this ball speed (default: the club's tour ball speed). */
export function idealLaunch(row: TourRow, ballSpeed = row.ballSpeed): LaunchData {
  const ratio = Math.max(0.2, ballSpeed / row.ballSpeed)
  return {
    ballSpeed,
    launch: row.launch * ratio ** IDEAL_TUNING.launchExp,
    spin: row.spin * ratio ** IDEAL_TUNING.spinExp
  }
}

const fitCache = new Map<string, number>()
/** TrackMan carry ÷ simulated carry at tour launch (see the header). */
export function carryFit(row: TourRow): number {
  const hit = fitCache.get(row.key)
  if (hit !== undefined) return hit
  const f = row.exact
    ? row.carry / simulate(idealLaunch(row)).carry
    : row.key === '1W' || row.key === 'MINI'
      ? carryFit(byKey.get('DR')!)
      : along(row.line === 'wood' ? WOOD_LINE : IRON_LINE, row.loft, carryFit)
  fitCache.set(row.key, f)
  return f
}

/** Simulated flight for launch numbers, with the club's carry fit applied to carry and offline. */
export function fittedFlight(row: TourRow, l: LaunchData): Trajectory {
  const tr = simulate(l)
  const f = carryFit(row)
  return { ...tr, carry: tr.carry * f, offline: tr.offline * f }
}

/** The ideal flight for this club at this ball speed: its carry is the shot's TARGET. */
export function idealFlight(row: TourRow, ballSpeed: number): Trajectory {
  return fittedFlight(row, idealLaunch(row, ballSpeed))
}
