/** Green topography: the putting surface as a function (Green.cs). */
import type { Biome } from './biomes'
import { hypot, clamp, smoothstep, sq } from './jsmath'
import { field, hashSeed } from './noise'
import type { Rng } from './rng'
import type { Vec2 } from './geometry'
import { BiomeId, GreenStyle } from './types'

export const GreenFeatureKind = { Ridge: 0, Swale: 1, Knob: 2, Bowl: 3 } as const
export type GreenFeatureKind = (typeof GreenFeatureKind)[keyof typeof GreenFeatureKind]

export interface GreenFeature {
  kind: GreenFeatureKind
  /** Green-local yards: u toward the back, v to the golfer's right. */
  u: number
  v: number
  /** Feet. */
  height: number
  width: number
  length: number
  angle: number
}

export interface GreenTier {
  height: number
  skew: number
  offset: number
}

export class GreenShape {
  center: Vec2 = { x: 0, y: 0 }
  /** Direction of play into the green, radians (u axis). */
  angle = 0
  ra = 0
  rb = 0
  /** Surface height at the centre, feet (pad included). */
  base = 0
  /** Back-to-front tilt, percent. */
  tilt = 0
  crown = 0
  tier: GreenTier | null = null
  features: GreenFeature[] = []
  falseFront = 0
  undulationSeed = 0
  undulationFeet = 0
  /** The crown stops falling beyond this normalised radius (generation 2). */
  crownCap = Infinity
  private und: ((x: number, y: number) => number) | null = null
  undulation(x: number, y: number): number {
    if (!this.und) this.und = field(this.undulationSeed, 12, 2)
    return this.und(x, y)
  }
}

const R = (rng: Rng, a: number, b: number): number => a + (b - a) * rng.next()

export function makeGreenShape(rng: Rng, biome: Biome, center: Vec2, angle: number, ra: number, rb: number, baseHeight: number, seed: number): GreenShape {
  const style = biome.greenStyle
  const features: GreenFeature[] = []
  const count =
    style === GreenStyle.Crowned && biome.id === BiomeId.Parkland
      ? rng.int(1, 2)
      : style === GreenStyle.Tiered
        ? rng.int(0, 1)
        : style === GreenStyle.Flat
          ? rng.int(2, 3)
          : rng.int(1, 2)
  for (let i = 0; i < count; i++) {
    const kind = rng.int(0, 3) as GreenFeatureKind
    const up = kind === GreenFeatureKind.Ridge || kind === GreenFeatureKind.Knob
    const elongated = kind === GreenFeatureKind.Ridge || kind === GreenFeatureKind.Swale
    const u = R(rng, -0.5, 0.5) * ra
    const v = R(rng, -0.6, 0.6) * rb
    const height = (up ? 1 : -1) * R(rng, 0.3, 0.6)
    const width = R(rng, 3.5, 5.5)
    const length = elongated ? R(rng, 7, 12) : R(rng, 3, 5)
    const a = R(rng, 0, Math.PI)
    features.push({ kind, u, v, height, width, length, angle: a })
  }
  const g = new GreenShape()
  g.center = center
  g.angle = angle
  g.ra = ra
  g.rb = rb
  g.base = baseHeight
  g.features = features
  g.tilt = R(rng, biome.greenTilt.min, biome.greenTilt.max)
  g.crown = style === GreenStyle.Crowned ? R(rng, 0.35, 0.7) : 0
  if (style === GreenStyle.Tiered) {
    const height = R(rng, 0.8, 1.2)
    const skew = R(rng, -0.5, 0.5)
    const offset = R(rng, -0.25, 0.25)
    g.tier = { height, skew, offset }
  }
  g.falseFront = biome.id === BiomeId.Parkland || biome.id === BiomeId.Mountain ? R(rng, 0.6, 1.4) : R(rng, 0, 0.5)
  g.undulationSeed = hashSeed(seed, 21)
  g.undulationFeet = style === GreenStyle.Flat ? 0.3 : 0.15
  return g
}

export interface GreenLocalPoint {
  u: number
  v: number
  /** Normalised ellipse distance (≤ 1 on the green). */
  e: number
}

export function greenLocal(g: GreenShape, p: Vec2): GreenLocalPoint {
  const dx = p.x - g.center.x
  const dy = p.y - g.center.y
  const c = Math.cos(g.angle)
  const s = Math.sin(g.angle)
  const u = dx * c + dy * s
  const v = -dx * s + dy * c
  return { u, v, e: hypot(u / g.ra, v / g.rb) }
}

/** Height of the putting surface at p, feet. */
export function greenHeight(g: GreenShape, p: Vec2): number {
  const { u, v, e } = greenLocal(g, p)
  let h = g.base + (g.tilt / 100) * u * 3
  if (g.crown !== 0) {
    const ec = Math.min(e, g.crownCap)
    h -= g.crown * ec * ec
  }
  if (g.tier) {
    const t = (u * Math.cos(g.tier.skew) + v * Math.sin(g.tier.skew)) / g.ra - g.tier.offset
    h += g.tier.height * (smoothstep(-0.4, 0.4, t) - 0.5)
  }
  for (const f of g.features) {
    const du = u - f.u
    const dv = v - f.v
    const a = du * Math.cos(f.angle) + dv * Math.sin(f.angle)
    const b = -du * Math.sin(f.angle) + dv * Math.cos(f.angle)
    h += f.height * Math.exp(-0.5 * (sq(a / f.length) + sq(b / f.width)))
  }
  const front = clamp(-u / g.ra, 0, 1)
  h -= g.falseFront * smoothstep(0.85, 1.1, Math.min(e, g.crownCap * 1.1)) * front
  h += g.undulation(p.x, p.y) * g.undulationFeet
  return h
}

export interface GreenSlope {
  percent: number
  downhill: Vec2
  /** Feet of rise per yard along x and y. */
  gx: number
  gy: number
}

export function greenSlope(g: GreenShape, p: Vec2): GreenSlope {
  const d = 0.25
  const gx = (greenHeight(g, { x: p.x + d, y: p.y }) - greenHeight(g, { x: p.x - d, y: p.y })) / (2 * d)
  const gy = (greenHeight(g, { x: p.x, y: p.y + d }) - greenHeight(g, { x: p.x, y: p.y - d })) / (2 * d)
  const rise = hypot(gx, gy)
  return { percent: (rise / 3) * 100, downhill: rise > 1e-9 ? { x: -gx / rise, y: -gy / rise } : { x: 0, y: 0 }, gx, gy }
}
