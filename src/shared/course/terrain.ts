/** The terrain grid (one cell per yard) and ground lookups, ported from Terrain.cs. */
import { hypot } from './jsmath'
import type { Vec2 } from './geometry'
import { Penalty, Surface, SURFACE_COUNT } from './types'

export interface SurfaceInfo {
  name: string
  penalty: Penalty
  /** Multiplier on the day's firmness for roll-out. */
  firmness: number
  /** Safe for the validation bot's landing checks. */
  safe: boolean
  lieModifier: number
}

export const SURFACE_INFO: readonly SurfaceInfo[] = [
  { name: 'Out of bounds', penalty: Penalty.Ob, firmness: 0.5, safe: false, lieModifier: 0 },
  { name: 'Tee box', penalty: Penalty.None, firmness: 0.85, safe: true, lieModifier: 0 },
  { name: 'Fairway', penalty: Penalty.None, firmness: 0.9, safe: true, lieModifier: 0 },
  { name: 'Fringe', penalty: Penalty.None, firmness: 0.85, safe: true, lieModifier: 0 },
  { name: 'Green', penalty: Penalty.None, firmness: 1, safe: true, lieModifier: 0 },
  { name: 'Rough', penalty: Penalty.None, firmness: 0.5, safe: true, lieModifier: -2 },
  { name: 'Deep rough', penalty: Penalty.None, firmness: 0.3, safe: false, lieModifier: -4 },
  { name: 'Bunker', penalty: Penalty.None, firmness: 0.1, safe: false, lieModifier: -3 },
  { name: 'Water', penalty: Penalty.Water, firmness: 0, safe: false, lieModifier: 0 },
  { name: 'Trees', penalty: Penalty.None, firmness: 0.4, safe: false, lieModifier: -5 },
  { name: 'Rock', penalty: Penalty.None, firmness: 1.6, safe: false, lieModifier: -4 },
]

export class TerrainGrid {
  readonly width: number
  readonly height: number
  readonly cellYards: number
  readonly surface: Uint8Array
  /** Feet above an arbitrary datum, at the cell centre (single precision, as in the C# engine). */
  readonly elevation: Float32Array
  /** 0 (soft) to 1 (firm). */
  readonly firmness: Float32Array
  /** Which water feature owns a cell (index into hole.water); −1 = none. */
  readonly feature: Int8Array

  constructor(width: number, height: number, cellYards = 1) {
    this.width = width
    this.height = height
    this.cellYards = cellYards
    const n = width * height
    this.surface = new Uint8Array(n)
    this.elevation = new Float32Array(n)
    this.firmness = new Float32Array(n)
    this.feature = new Int8Array(n).fill(-1)
  }

  get length(): number {
    return this.width * this.height
  }
}

export interface Slope {
  /** Rise over run, percent. */
  percent: number
  /** Unit vector downhill, or zero on flat ground. */
  downhill: Vec2
}

export interface AreaStats {
  cells: number
  share: number[]
  safe: number
  penalty: number
}

export function cellIndex(grid: TerrainGrid, p: Vec2): number {
  const cx = Math.floor(p.x / grid.cellYards)
  const cy = Math.floor(p.y / grid.cellYards)
  if (!(cx >= 0) || !(cy >= 0) || cx >= grid.width || cy >= grid.height) return -1
  return cy * grid.width + cx
}

export function surfaceAt(grid: TerrainGrid, p: Vec2): Surface {
  const i = cellIndex(grid, p)
  return i < 0 ? Surface.OutOfBounds : (grid.surface[i] as Surface)
}

/** Elevation in feet, bilinear between cell centres. */
export function elevationAt(grid: TerrainGrid, p: Vec2): number {
  const fx = p.x / grid.cellYards - 0.5
  const fy = p.y / grid.cellYards - 0.5
  const x0 = Math.max(0, Math.min(grid.width - 1, Math.floor(fx)))
  const y0 = Math.max(0, Math.min(grid.height - 1, Math.floor(fy)))
  const x1 = Math.min(grid.width - 1, x0 + 1)
  const y1 = Math.min(grid.height - 1, y0 + 1)
  const tx = Math.max(0, Math.min(1, fx - x0))
  const ty = Math.max(0, Math.min(1, fy - y0))
  const e = grid.elevation
  const w = grid.width
  const top = e[y0 * w + x0] * (1 - tx) + e[y0 * w + x1] * tx
  const bottom = e[y1 * w + x0] * (1 - tx) + e[y1 * w + x1] * tx
  return top * (1 - ty) + bottom * ty
}

export function slopeAt(grid: TerrainGrid, p: Vec2): Slope {
  const h = grid.cellYards
  const dx = (elevationAt(grid, { x: p.x + h, y: p.y }) - elevationAt(grid, { x: p.x - h, y: p.y })) / (2 * h)
  const dy = (elevationAt(grid, { x: p.x, y: p.y + h }) - elevationAt(grid, { x: p.x, y: p.y - h })) / (2 * h)
  const rise = hypot(dx, dy)
  const percent = (rise / 3) * 100
  const downhill = rise > 1e-6 ? { x: -dx / rise, y: -dy / rise } : { x: 0, y: 0 }
  return { percent, downhill }
}

/** What a circle of ground is made of (the validation bot). */
export function areaStatsAt(grid: TerrainGrid, center: Vec2, radius: number): AreaStats {
  const share = new Array<number>(SURFACE_COUNT).fill(0)
  let cells = 0
  const step = grid.cellYards
  for (let y = center.y - radius; y <= center.y + radius; y += step) {
    for (let x = center.x - radius; x <= center.x + radius; x += step) {
      if ((x - center.x) * (x - center.x) + (y - center.y) * (y - center.y) > radius * radius) continue
      share[surfaceAt(grid, { x, y })] += 1
      cells += 1
    }
  }
  let safe = 0
  let penalty = 0
  for (let k = 0; k < SURFACE_COUNT; k++) {
    share[k] = cells !== 0 ? share[k] / cells : 0
    if (SURFACE_INFO[k].safe) safe += share[k]
    if (SURFACE_INFO[k].penalty !== Penalty.None) penalty += share[k]
  }
  return { cells, share, safe, penalty }
}
