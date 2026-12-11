/** Shape helpers shared by every generator generation (from HoleGenerator.cs). */
import type { Biome, Range } from './biomes'
import { add, normalize, scale, sub } from './geometry'
import type { Vec2 } from './geometry'
import { clamp, hypot, jsRound, lerp, sq } from './jsmath'
import { hashSeed, noise1, valueNoise2 } from './noise'
import type { Rng } from './rng'
import type { TerrainGrid } from './terrain'
import type { Blob } from './types'

export const DEG = Math.PI / 180

export const rangeOf = (rng: Rng, r: Range): number => r.min + (r.max - r.min) * rng.next()
export const between = (rng: Rng, a: number, b: number): number => a + (b - a) * rng.next()
export const intRange = (rng: Rng, r: Range): number => rng.int(jsRound(r.min), jsRound(r.max))
export const chance = (rng: Rng, p: number): boolean => rng.next() < p
export const signOf = (rng: Rng): number => (rng.next() < 0.5 ? -1 : 1)

/** Normalised distance from a blob's centre: ≤ 1 inside, 1 on the edge, > 1 outside. */
export function blobValue(b: Blob, p: Vec2): number {
  const dx = p.x - b.center.x
  const dy = p.y - b.center.y
  const reach = Math.max(b.ra, b.rb) * (1 + b.wobble) * 2
  if (Math.abs(dx) > reach || Math.abs(dy) > reach) return 99
  const [c, s] = b.cosSin()
  const u = (dx * c + dy * s) / b.ra
  const v = (-dx * s + dy * c) / b.rb
  const th = Math.atan2(v, u)
  let wob: number
  if (b.detail > 0) {
    const f = b.detail
    wob =
      1 +
      b.wobble *
        (valueNoise2(Math.cos(th) * f + 7.3, Math.sin(th) * f + 3.1, b.seed) +
          0.35 * valueNoise2(Math.cos(th) * f * 2.7 + 1.9, Math.sin(th) * f * 2.7 + 5.7, b.seed + 17))
  } else wob = 1 + b.wobble * valueNoise2(Math.cos(th) * 1.6 + 7.3, Math.sin(th) * 1.6 + 3.1, b.seed)
  return hypot(u, v) / wob
}

/** Radius of an (un-wobbled) ellipse in a direction given as an angle from its ra axis. */
export function ellipseRadius(ra: number, rb: number, angleFromA: number): number {
  const c = Math.cos(angleFromA) / ra
  const s = Math.sin(angleFromA) / rb
  return 1 / hypot(c, s)
}

/** Smooth minimum (no creases where two shapes meet). */
function softMin(a: number, b: number, k: number): number {
  const m = Math.min(a, b)
  return m - k * Math.log(1 + Math.exp(-Math.abs(a - b) / k))
}

/** The lobed green as one smooth field (≤ 1 inside); collar > 0 moves the edge out by about that many yards. */
export function lobesValue(lobes: readonly Blob[], p: Vec2, collar: number): number {
  let v = Infinity
  for (const l of lobes) {
    let b = blobValue(l, p)
    if (collar > 0) b /= 1 + collar / Math.min(l.ra, l.rb)
    v = v === Infinity ? b : softMin(v, b, 0.12)
  }
  return v
}

/** Slide a blob straight away from the green until it clears the green and collar. */
export function pushClear(lobes: readonly Blob[], from: Vec2, b: Blob, inner: number): void {
  const dir = normalize(sub(b.center, from))
  for (let step = 0; step < 50; step++) {
    const innerEdge = sub(b.center, scale(dir, inner))
    if (lobesValue(lobes, innerEdge, 3.5) > 1) return
    b.center = add(b.center, dir)
  }
}

/** Visit every cell whose centre lies in a box (yards). */
export function forBoxCells(grid: TerrainGrid, x0: number, y0: number, x1: number, y1: number, fn: (i: number, p: Vec2) => void): void {
  const cx0 = Math.max(0, Math.floor(x0))
  const cy0 = Math.max(0, Math.floor(y0))
  const cx1 = Math.min(grid.width - 1, Math.ceil(x1))
  const cy1 = Math.min(grid.height - 1, Math.ceil(y1))
  for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) fn(cy * grid.width + cx, { x: cx + 0.5, y: cy + 0.5 })
}

/** Visit every cell that could fall inside a blob scaled by k. */
export function forBlobCells(grid: TerrainGrid, b: Blob, k: number, fn: (i: number, p: Vec2) => void): void {
  const r = Math.max(b.ra, b.rb) * (1 + b.wobble) * k + 1
  forBoxCells(grid, b.center.x - r, b.center.y - r, b.center.x + r, b.center.y + r, fn)
}

/** Generation 2 fairway: rolling width (10–80 yards) and a drifting centre line. */
export class Fairway2 {
  private readonly baseWidth: number
  private readonly amp: number
  private readonly driftAmp: number
  private readonly s1: number
  private readonly s2: number
  private readonly s3: number
  private pinchAt: number
  private readonly pinchWidth: number
  private wideAt: number
  private wideWidth: number
  readonly maxHalf: number = 40

  constructor(rng: Rng, biome: Biome, seed: number) {
    const mid = (biome.fairwayWidth.min + biome.fairwayWidth.max) / 2
    this.baseWidth = mid * between(rng, 0.65, 1.3)
    this.amp = between(rng, 0.2, 0.55)
    this.driftAmp = between(rng, 0.04, 0.14)
    this.s1 = hashSeed(seed, 14)
    this.s2 = hashSeed(seed, 15)
    this.s3 = hashSeed(seed, 16)
    this.pinchAt = rng.next() < 0.35 ? between(rng, 150, 420) : -1
    this.pinchWidth = between(rng, 10, 15)
    this.wideAt = rng.next() < 0.3 ? between(rng, 200, 300) : -1
    this.wideWidth = between(rng, 62, 80)
  }

  width(s: number): number {
    let w = this.baseWidth * (1 + this.amp * noise1(s / 115, this.s1) + 0.14 * noise1(s / 40, this.s2))
    if (this.pinchAt >= 0) w = lerp(w, this.pinchWidth, Math.exp(-sq((s - this.pinchAt) / 22)))
    if (this.wideAt >= 0) w = lerp(w, this.wideWidth, Math.exp(-sq((s - this.wideAt) / 45)))
    return clamp(w, 10, 80)
  }

  halfWidth(s: number): number {
    return this.width(s) / 2
  }

  /** Generation 3: a wide landing area here (and no pinch point on top of it). */
  forceWide(at: number, width: number): void {
    this.wideAt = at
    this.wideWidth = width
    if (this.pinchAt >= 0 && Math.abs(this.pinchAt - at) < 90) this.pinchAt = -1
  }

  /** Signed offset of the fairway's centre from the line of play (+ = right). */
  drift(s: number): number {
    return this.baseWidth * this.driftAmp * 2 * noise1(s / 140, this.s3)
  }
}
