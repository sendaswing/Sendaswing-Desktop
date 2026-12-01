/**
 * Shot analysis for the Scorecard plot (Brendan, Nov 30 2026: "super well
 * tracked history with math plotting").
 *
 * Every shot becomes a MISS POINT: x = offline (yd, + right), y = carry minus
 * the carry it was aimed at (yd, + long). Clubs with very different carries
 * can share one plot that way. From a set of points:
 *   - spread(): average miss, left/right and long/short spread (SD), how the
 *     two go together (correlation r), and the dispersion ellipse (1 SD and
 *     2 SD; about 39% and 86% of shots fall inside for a normal spread)
 *   - compareSpread(): today vs history (tighter / wider, average moved)
 *   - linearFit(): straight-line trend (used for grade per session)
 * Pure TypeScript, no React: easy to test and to extend.
 */
import type { Shot, ShotScore } from './types'

export interface MissPoint {
  id: string
  /** Offline, yd (+ = right) */
  x: number
  /** Carry minus target, yd (+ = long) */
  y: number
  grade?: number
  club: string
  /** YYYY-MM-DD */
  date: string
  today: boolean
}

/** The miss point for a shot, or null without carry or a target. */
export function missPoint(shot: Shot, score: ShotScore | undefined, date: string, today: boolean): MissPoint | null {
  const carry = shot.metrics.carry
  const target = score?.target ?? shot.target
  if (carry === undefined || target === undefined || !Number.isFinite(carry) || !Number.isFinite(target)) return null
  return { id: shot.id, x: shot.metrics.offline ?? 0, y: carry - target, grade: score?.total, club: shot.club, date, today }
}

export interface Ellipse { cx: number; cy: number; rx: number; ry: number; angleDeg: number }

export interface Spread {
  n: number
  meanX: number
  meanY: number
  sdX: number
  sdY: number
  /** Correlation of offline with long/short (−1 … 1) */
  r: number
  /** 1-SD dispersion ellipse (multiply rx/ry by 2 for 2 SD) */
  ellipse: Ellipse
  /** Area inside the 1-SD ellipse, square yards */
  area: number
}

const MIN_POINTS = 3

/** Average miss, spread and dispersion ellipse; null under 3 points. */
export function spread(points: Array<{ x: number; y: number }>): Spread | null {
  const n = points.length
  if (n < MIN_POINTS) return null
  const mx = points.reduce((s, p) => s + p.x, 0) / n
  const my = points.reduce((s, p) => s + p.y, 0) / n
  let sxx = 0
  let syy = 0
  let sxy = 0
  for (const p of points) {
    sxx += (p.x - mx) ** 2
    syy += (p.y - my) ** 2
    sxy += (p.x - mx) * (p.y - my)
  }
  const a = sxx / (n - 1)
  const c = syy / (n - 1)
  const b = sxy / (n - 1)
  // Eigenvalues of the 2×2 covariance [[a, b], [b, c]]
  const mid = (a + c) / 2
  const diff = Math.sqrt(((a - c) / 2) ** 2 + b * b)
  const l1 = Math.max(0, mid + diff)
  const l2 = Math.max(0, mid - diff)
  const angle = 0.5 * Math.atan2(2 * b, a - c)
  const sdX = Math.sqrt(a)
  const sdY = Math.sqrt(c)
  const r = sdX > 0 && sdY > 0 ? b / (sdX * sdY) : 0
  const rx = Math.sqrt(l1)
  const ry = Math.sqrt(l2)
  return { n, meanX: mx, meanY: my, sdX, sdY, r, ellipse: { cx: mx, cy: my, rx, ry, angleDeg: (angle * 180) / Math.PI }, area: Math.PI * rx * ry }
}

export interface SpreadChange {
  /** Today's 1-SD area vs history's: −0.2 = 20% tighter */
  areaChange: number
  /** How far today's average miss sits from history's, yd */
  meanShift: number
  /** Direction words for that shift ("3 yd left, 5 yd long") */
  shiftText: string
}

export function compareSpread(today: Spread, history: Spread): SpreadChange {
  const dx = today.meanX - history.meanX
  const dy = today.meanY - history.meanY
  const parts: string[] = []
  if (Math.abs(dx) >= 1) parts.push(`${Math.round(Math.abs(dx))} yd ${dx > 0 ? 'right' : 'left'}`)
  if (Math.abs(dy) >= 1) parts.push(`${Math.round(Math.abs(dy))} yd ${dy > 0 ? 'long' : 'short'}`)
  return {
    areaChange: history.area > 0 ? today.area / history.area - 1 : 0,
    meanShift: Math.hypot(dx, dy),
    shiftText: parts.join(', ') || 'about the same spot'
  }
}

export interface LinearFit { slope: number; intercept: number; r2: number }

/** Least-squares straight line through (x, y); null under 2 points. */
export function linearFit(pts: Array<{ x: number; y: number }>): LinearFit | null {
  const n = pts.length
  if (n < 2) return null
  const mx = pts.reduce((s, p) => s + p.x, 0) / n
  const my = pts.reduce((s, p) => s + p.y, 0) / n
  let sxx = 0
  let sxy = 0
  let syy = 0
  for (const p of pts) {
    sxx += (p.x - mx) ** 2
    sxy += (p.x - mx) * (p.y - my)
    syy += (p.y - my) ** 2
  }
  if (sxx === 0) return null
  const slope = sxy / sxx
  return { slope, intercept: my - slope * mx, r2: syy > 0 ? (sxy * sxy) / (sxx * syy) : 0 }
}

export interface SessionPoint { date: string; grade: number; shots: number }

/** Average grade per session date (oldest first) from graded points. */
export function gradeBySession(points: MissPoint[]): SessionPoint[] {
  const by = new Map<string, { sum: number; n: number }>()
  for (const p of points) {
    if (p.grade === undefined) continue
    const g = by.get(p.date) ?? { sum: 0, n: 0 }
    g.sum += p.grade
    g.n++
    by.set(p.date, g)
  }
  return [...by].sort(([a], [b]) => a.localeCompare(b)).map(([date, g]) => ({ date, grade: g.sum / g.n, shots: g.n }))
}

/** "Misses left tend to come up short" style sentence for a correlation, or '' when weak. */
export function correlationText(r: number, n: number): string {
  if (n < 8 || Math.abs(r) < 0.35) return ''
  const how = Math.abs(r) >= 0.65 ? 'usually come up' : 'tend to come up'
  return r > 0
    ? `Misses right ${how} long, misses left short`
    : `Misses left ${how} long, misses right short`
}

/** Share of points within `radius` yd of the target (0–1). */
export function hitRate(points: Array<{ x: number; y: number }>, radius: number): number {
  if (!points.length) return 0
  return points.filter((p) => Math.hypot(p.x, p.y) <= radius).length / points.length
}
