/**
 * Generation 6 layout pieces (Sendaswing's own generator; generations 1–5 are Birdies' and stay
 * exactly as recorded). Every number comes from the hole's tuning (tuning.ts), so the Sim tab's
 * tuning panel can move it. All random draws here use generation 6's own streams.
 *
 * - layout: rarer doglegs, double doglegs on long holes, a rare near-90° hairpin
 * - Fairway6: fairway styles (classic, landing zones, target fairways in rough, wide open)
 * - corner bunkers (some corners only), the hairpin's risk-reward corner (water or sand)
 * - a lake alongside the hole, in-play features (feature trees, groves, rock formations, swamps)
 */
import type { Biome } from './biomes'
import { add, distance, distanceToPolyline, fromAngle, headingAt, normalize, pointAlong, rightOf, scale, sub } from './geometry'
import type { Vec2 } from './geometry'
import { clamp, sign } from './jsmath'
import { hashSeed, noise1 } from './noise'
import { Rng } from './rng'
import { Fairway2, between, blobValue, chance, lobesValue, signOf } from './shapes'
import { PUNCH_BASE, SPECIES } from './trees'
import type { GenTuning } from './tuning'
import { BiomeId, Blob, Bunker, BunkerKind, CourseAmount, HoleArchetype, PondPlacement, Stakes, WaterKind, waterFeature } from './types'
import type { DesignSettings, PlacedTree, PlayFeature, WaterFeature } from './types'

// ------------------------------------------------------------------ line of play

export interface Layout6 {
  segments: number[]
  turns: number[]
  hairpin: boolean
}

export function layoutSegments6(rng: Rng, biome: Biome, par: number, yards: number, t: GenTuning): Layout6 {
  if (par === 3) return { segments: [yards], turns: [], hairpin: false }
  const angle = (): number => between(rng, biome.doglegAngle.min, biome.doglegAngle.max)
  // The rare near-90° dogleg: one turn where a good drive finishes, a long second leg.
  if (chance(rng, t.hairpinChance) && yards >= 360) {
    const first = par === 4 ? clamp(between(rng, 225, 255), 180, yards - 130) : clamp(between(rng, 250, 285), 200, yards - 170)
    return { segments: [first, yards - first], turns: [signOf(rng) * between(rng, 78, 92)], hairpin: true }
  }
  const turned = chance(rng, Math.min(0.95, (par === 4 ? biome.doglegPar4 : biome.doglegPar5) * t.doglegScale))
  const doubleChance = par === 4 ? (yards >= 420 ? t.doubleDoglegPar4 : 0) : yards >= 500 ? t.doubleDoglegPar5 : 0
  if (turned && chance(rng, doubleChance)) {
    const s1 = par === 4 ? between(rng, 215, 250) : between(rng, 235, 270)
    let s2 = par === 4 ? between(rng, 95, 130) : between(rng, 180, 230)
    let s3 = yards - s1 - s2
    if (s3 < 90) {
      s2 -= 90 - s3
      s3 = 90
    }
    const k = par === 4 ? 0.8 : 1
    const t1 = signOf(rng) * angle() * k
    const t2 = (chance(rng, 0.4) ? sign(t1) : -sign(t1)) * angle() * k
    return { segments: [s1, s2, s3], turns: [t1, t2], hairpin: false }
  }
  if (!turned) return { segments: [yards], turns: [], hairpin: false }
  const first = par === 4 ? clamp(between(rng, 225, 275), yards * 0.5, yards - 110) : chance(rng, 0.5) ? between(rng, 240, 275) : yards - between(rng, 130, 190)
  return { segments: [first, yards - first], turns: [signOf(rng) * angle()], hairpin: false }
}

// ------------------------------------------------------------------ fairway shapes

export const FairwayStyle = { Classic: 0, Landing: 1, Target: 2, Wide: 3 } as const
export type FairwayStyle = (typeof FairwayStyle)[keyof typeof FairwayStyle]
export const FAIRWAY_STYLE_NAMES = ['classic', 'landing zones', 'target fairways', 'wide open'] as const

/** Generation 6 fairway: generation 2's rolling fairway, or one of the new styles on top of it. */
export class Fairway6 extends Fairway2 {
  override readonly maxHalf: number = 46
  readonly style: FairwayStyle
  /** Fairway width × this (tuning.fairwayWidth; 1 = as designed). */
  private readonly wScale: number
  /** Landing zone centres, yards from the tee, and each zone's width. */
  readonly zones: { at: number; width: number; len: number }[] = []
  private readonly neck: number
  private readonly wideMul: number
  private readonly wobbleSeed: number

  constructor(rng2: Rng, biome: Biome, seed: number, rng: Rng, t: GenTuning, par: number, yards: number) {
    super(rng2, biome, seed)
    this.wScale = Math.min(1.8, Math.max(0.5, t.fairwayWidth ?? 1))
    if (this.wScale > 1) this.maxHalf = 46 * this.wScale
    const w = [t.styleClassic, t.styleLanding, t.styleTarget, t.styleWide].map((x) => Math.max(0, x))
    const total = w.reduce((a, b) => a + b, 0)
    let r = rng.next() * (total || 1)
    let style = 0
    while (style < 3 && r > w[style]) r -= w[style++]
    this.style = (total === 0 ? 0 : style) as FairwayStyle
    this.neck = between(rng, Math.min(t.neckMin, t.neckMax), Math.max(t.neckMin, t.neckMax))
    this.wideMul = between(rng, 1.3, 1.55)
    this.wobbleSeed = hashSeed(seed, 6610)
    const zone = (at: number): void => {
      this.zones.push({ at, width: between(rng, Math.min(t.landingMin, t.landingMax), Math.max(t.landingMin, t.landingMax)), len: between(rng, 34, 50) })
    }
    const z1 = Math.min(between(rng, 228, 268), yards - 115)
    const z2 = z1 + between(rng, 200, 235)
    const z3 = yards - between(rng, 60, 85)
    if (par !== 3) zone(z1)
    if (par === 5 && z2 < yards - 85) zone(z2)
    // Target fairways also get a short-approach target on the longer holes.
    if (this.style === FairwayStyle.Target && par !== 3 && z3 - this.zones[this.zones.length - 1].at > 110) zone(z3)
  }

  override width(s: number): number {
    const w = this.styledWidth(s)
    return this.wScale === 1 ? w : w * this.wScale
  }

  private styledWidth(s: number): number {
    if (this.style === FairwayStyle.Classic) return super.width(s)
    if (this.style === FairwayStyle.Wide) return clamp(super.width(s) * this.wideMul, 30, 88)
    const wobble = 1 + 0.07 * noise1(s / 38, this.wobbleSeed)
    if (this.style === FairwayStyle.Landing) {
      let w = this.neck
      for (const z of this.zones) w += (z.width - this.neck) * Math.exp(-(((s - z.at) / z.len) ** 2))
      return clamp(w * wobble, 8, 90)
    }
    let w = 0
    for (const z of this.zones) w = Math.max(w, z.width * Math.exp(-(((s - z.at) / z.len) ** 4)))
    w *= wobble
    return w < 8 ? 0 : Math.min(w, 90)
  }

  /** How far out the rough reaches before the native/trees start (target fairways keep a wide rough corridor). */
  corridorHalf(s: number): number {
    const h = this.halfWidth(s)
    if (this.style !== FairwayStyle.Target) return h
    let widest = 0
    for (const z of this.zones) widest = Math.max(widest, z.width)
    return Math.max(h, widest / 2 + 4)
  }
}

// ------------------------------------------------------------------ corners

const turnAt = (path: readonly Vec2[], i: number): { corner: Vec2; inside: number; h0: Vec2; h1: Vec2; along: number } => {
  let along = 0
  for (let k = 0; k <= i; k++) along += distance(path[k], path[k + 1])
  const h0 = normalize(sub(path[i + 1], path[i]))
  const h1 = normalize(sub(path[i + 2], path[i + 1]))
  return { corner: path[i + 1], inside: h0.x * h1.y - h0.y * h1.x > 0 ? 1 : -1, h0, h1, along }
}

/**
 * Bunkers on the inside of some dogleg corners (the short, risky line over them; the fairway
 * outside is the safe line). A DoglegShortcut hole already has its first one from compose.
 */
export function cornerBunkers(rng: Rng, path: Vec2[], fw: Fairway2, arch: HoleArchetype, seed: number, t: GenTuning, skipFirst: boolean): Bunker[] {
  const out: Bunker[] = []
  for (let i = 0; i < path.length - 2; i++) {
    const take = chance(rng, t.cornerBunker)
    const back = between(rng, 8, 28)
    const r = between(rng, 3.5, 5.5)
    const stretch = between(rng, 1.6, 2.4)
    if (!take || (i === 0 && (skipFirst || arch === HoleArchetype.DoglegShortcut))) continue
    const { inside, h0, along } = turnAt(path, i)
    const s = along - back
    const center = add(pointAlong(path, s), scale(rightOf(headingAt(path, s)), inside * (fw.halfWidth(s) + r * 0.4) + fw.drift(s)))
    out.push(new Bunker({ kind: BunkerKind.Fairway, center, ra: r * stretch, rb: r, angle: Math.atan2(h0.y, h0.x), wobble: 0.22, seed: hashSeed(seed, 6540 + i), depth: 3 }))
  }
  return out
}

export interface CornerFeature {
  water: WaterFeature[]
  bunkers: Bunker[]
  /** Areas cleared to rough so the shortcut line can be seen. */
  clearings: Blob[]
  features: PlayFeature[]
}

/**
 * The hairpin's risk-reward corner: a lake (or a big bunker complex) filling the inside of the
 * corner. Cutting the corner flies over it; the safe line plays round on the fairway.
 */
export function hairpinCorner(rng: Rng, path: Vec2[], fw: Fairway2, seed: number, t: GenTuning, sandOnly: boolean, waterOk: boolean): CornerFeature {
  const out: CornerFeature = { water: [], bunkers: [], clearings: [], features: [] }
  const { corner, h0, h1, along } = turnAt(path, 0)
  const bis = normalize(add(scale(h0, -1), h1))
  // Half the angle between the two legs, seen from the corner.
  const half = Math.acos(clamp(-(h0.x * h1.x + h0.y * h1.y), -1, 1)) / 2
  const hw = fw.halfWidth(along) + Math.abs(fw.drift(along)) + 7
  const useWater = !sandOnly && waterOk && chance(rng, t.hairpinWater)
  const ra = between(rng, 26, 40)
  const rb = between(rng, 18, 28)
  const reach = Math.max(ra, rb)
  const dist = reach + hw / Math.max(0.35, Math.sin(half))
  const center = add(corner, scale(bis, dist))
  const angle = Math.atan2(bis.y, bis.x)
  out.clearings.push(new Blob({ center, ra: ra * 1.5, rb: rb * 1.7, angle, wobble: 0.15, seed: hashSeed(seed, 6560) }))
  if (useWater) {
    const blob = new Blob({ center, ra, rb, angle, wobble: 0.2, seed: hashSeed(seed, 6561) })
    out.water.push(waterFeature({ kind: WaterKind.Pond, placement: PondPlacement.Lateral, side: 0, blob, stakes: Stakes.Red }))
    out.features.push({ kind: 'hairpinWater', center, radius: reach })
  } else {
    const n = 4 + (rng.next() < 0.5 ? 1 : 0) + (rng.next() < 0.3 ? 1 : 0)
    for (let k = 0; k < n; k++) {
      const d = dist - reach + (k / Math.max(1, n - 1)) * reach * 1.6
      const off = between(rng, -0.6, 0.6) * rb
      const c = add(add(corner, scale(bis, d)), scale(rightOf(bis), off))
      const r = between(rng, 4, 7.5)
      out.bunkers.push(new Bunker({ kind: BunkerKind.Fairway, center: c, ra: r * between(rng, 1.3, 2), rb: r, angle: angle + between(rng, -0.6, 0.6), wobble: 0.25, seed: hashSeed(seed, 6570 + k), depth: between(rng, 2.5, 4) }))
    }
    out.features.push({ kind: 'hairpinSand', center, radius: reach })
  }
  return out
}

// ------------------------------------------------------------------ lake alongside the hole

const LAKE_BIOME: Record<number, number> = {
  [BiomeId.Parkland]: 1, [BiomeId.Mountain]: 0.6, [BiomeId.Plains]: 1, [BiomeId.Tropical]: 1.3, [BiomeId.Islands]: 0, [BiomeId.Desert]: 0.3,
}
const amountScale = (a: CourseAmount): number => (a === CourseAmount.None ? 0 : a === CourseAmount.Less ? 0.5 : a === CourseAmount.More ? 1.5 : 1)

/** A chain of lakes running down one side of the hole, tee shot to green, kept off the fairway. */
export function sideLake(
  rng: Rng, biome: Biome, design: DesignSettings, par: number, yards: number, path: Vec2[], fw: Fairway2, roughW: number, obSide: number, seed: number, t: GenTuning,
): { water: WaterFeature[]; feature: PlayFeature | null } {
  const p = t.sideLake * (LAKE_BIOME[biome.id] ?? 0) * amountScale(design.water)
  const roll = chance(rng, p)
  const side = obSide !== 0 ? -obSide : signOf(rng)
  const start = between(rng, 50, 90)
  const end = yards - between(rng, 25, 45)
  const water: WaterFeature[] = []
  if (!roll || par === 3 || end - start < 150) return { water, feature: null }
  const pieces = Math.max(2, Math.round((end - start) / 115))
  const step = (end - start) / pieces
  for (let k = 0; k < pieces; k++) {
    const sMid = start + step * (k + 0.5)
    const h = headingAt(path, sMid)
    const rb = between(rng, 13, 24)
    const ra = step / 2 - between(rng, 3, 6)
    let widest = 0
    for (let s = sMid - step / 2; s <= sMid + step / 2; s += 10) widest = Math.max(widest, fw.halfWidth(s) + side * fw.drift(s))
    const blob = new Blob({ center: { x: 0, y: 0 }, ra, rb, angle: Math.atan2(h.y, h.x), wobble: 0.2, seed: hashSeed(seed, 6580 + k) })
    // Push it out until no part of it comes within the fairway (+ a little rough) of the line of play.
    let off = widest + roughW * 0.5 + rb
    let ok = false
    for (let tries = 0; tries < 8 && !ok; tries++) {
      blob.center = add(pointAlong(path, sMid), scale(rightOf(h), side * off))
      ok = true
      for (let a = 0; a < 20 && ok; a++) {
        const e = blobEdge(blob, (a / 20) * Math.PI * 2)
        const proj = distanceToPolyline(path, e)
        if (proj < widest + 4) ok = false
      }
      if (!ok) off += 6
    }
    if (ok) water.push(waterFeature({ kind: WaterKind.Pond, placement: PondPlacement.Lateral, side, blob, stakes: Stakes.Red }))
  }
  if (water.length < 2) return { water: [], feature: null }
  return { water, feature: { kind: 'sideLake', center: pointAlong(path, (start + end) / 2), radius: (end - start) / 2 } }
}

/** A point on a blob's (un-wobbled, slightly padded) outline. */
function blobEdge(b: Blob, theta: number): Vec2 {
  const local = { x: Math.cos(theta) * b.ra * (1 + b.wobble), y: Math.sin(theta) * b.rb * (1 + b.wobble) }
  const c = Math.cos(b.angle)
  const s = Math.sin(b.angle)
  return { x: b.center.x + local.x * c - local.y * s, y: b.center.y + local.x * s + local.y * c }
}

// ------------------------------------------------------------------ in-play features

const SWAMP_BIOME: Record<number, number> = {
  [BiomeId.Parkland]: 1, [BiomeId.Mountain]: 0.5, [BiomeId.Plains]: 1, [BiomeId.Tropical]: 1.4, [BiomeId.Islands]: 0, [BiomeId.Desert]: 0,
}
const ROCK_BIOME: Record<number, number> = {
  [BiomeId.Parkland]: 0.6, [BiomeId.Mountain]: 2, [BiomeId.Plains]: 0.8, [BiomeId.Tropical]: 0.6, [BiomeId.Islands]: 0.8, [BiomeId.Desert]: 2.2,
}

export interface InPlay {
  features: PlayFeature[]
  /** Feature trees (also in features), planted with the woods. */
  trees: PlacedTree[]
  groves: Blob[]
  rocks: Blob[]
  water: WaterFeature[]
  /** Swamp edges painted deep rough. */
  marshRings: Blob[]
}

/**
 * Feature obstacles in and around the landing zones and the green: a big feature tree, a small
 * grove (an island of trees in the rough), a rock formation, a swamp (where the biome has them).
 */
export function inPlayFeatures(
  rng: Rng, biome: Biome, design: DesignSettings, par: number, yards: number, path: Vec2[], fw: Fairway2 | null, fairwayStart: number,
  green: Blob, lobes: readonly Blob[], seed: number, t: GenTuning,
): InPlay {
  const out: InPlay = { features: [], trees: [], groves: [], rocks: [], water: [], marshRings: [] }
  const count = Math.floor(t.featuresPerHole) + (chance(rng, t.featuresPerHole - Math.floor(t.featuresPerHole)) ? 1 : 0)
  const weights = [
    t.featureBigTree * (design.trees === CourseAmount.None ? 0 : 1),
    t.featureGrove * (design.trees === CourseAmount.None || biome.id === BiomeId.Desert ? 0 : 1),
    t.featureRocks * (ROCK_BIOME[biome.id] ?? 1),
    t.featureSwamp * (SWAMP_BIOME[biome.id] ?? 0) * (design.water === CourseAmount.None ? 0 : 1),
  ]
  const total = weights.reduce((a, b) => a + b, 0)
  const species = SPECIES[biome.id]
  const tallest = Math.max(...species.map((s) => s.height[1]))
  const half = (s: number): number => (fw !== null && par !== 3 ? fw.halfWidth(s) : Math.max(green.ra, green.rb))
  const drift = (s: number): number => (fw !== null && par !== 3 ? fw.drift(s) : 0)
  for (let n = 0; n < count && total > 0; n++) {
    // Draw everything first so a skipped feature never shifts the next one.
    let r = rng.next() * total
    let kind = 0
    while (kind < 3 && r > weights[kind]) r -= weights[kind++]
    const zone = rng.next()
    const along = rng.next()
    const sideR = rng.next()
    const offR = rng.next()
    const sizeR = rng.next()
    const pickR = rng.next()
    const extra = rng.next()
    // Where: the tee-shot landing line, the second landing line (par 5), or around the green.
    const landing = Math.min(250, yards - 120)
    let s: number
    if (par === 3 || zone > 0.72) s = yards - 35 - along * 55
    else if (par === 5 && zone > 0.42) s = Math.min(yards - 90, landing + 190 + along * 50)
    else s = landing - 70 + along * 95
    if (par !== 3 && s < fairwayStart - 40) s = fairwayStart - 40 + along * 30
    if (s < 60 || s > yards - 20) continue
    const side = sideR < 0.5 ? -1 : 1
    const h = headingAt(path, s)
    const base = pointAlong(path, s)
    const place = (off: number): Vec2 => add(base, scale(rightOf(h), side * off + drift(s)))
    const nearGreen = (c: Vec2, rad: number): boolean => lobesValue(lobes, c, rad + 6) < 1.15
    if (kind === 0) {
      const sp = species[Math.floor(pickR * species.length)]
      const height = Math.min(sp.height[1] * t.bigTreeScale, tallest * t.bigTreeScale) * (0.9 + 0.2 * sizeR)
      const radius = sp.solid ? sp.trunk * 1.6 : height * sp.spread * 1.15
      const center = place(half(s) * (0.55 + offR * 0.9) + radius * 0.3)
      if (nearGreen(center, radius)) continue
      const tree: PlacedTree = {
        center, height, radius, species: sp.key, trunk: sp.trunk * 1.6, feature: true,
        base: sp.solid ? 0 : Math.max(PUNCH_BASE + 0.5, height * sp.base),
      }
      out.trees.push(tree)
      out.features.push({ kind: 'bigTree', center, radius, species: sp.key, height })
    } else if (kind === 1) {
      const rad = 6 + sizeR * 8
      const center = place(half(s) + rad * (0.9 + offR * 0.7))
      if (nearGreen(center, rad)) continue
      out.groves.push(new Blob({ center, ra: rad * (1 + extra * 0.6), rb: rad, angle: Math.atan2(h.y, h.x) + (pickR - 0.5), wobble: 0.3, seed: hashSeed(seed, 6620 + n) }))
      out.features.push({ kind: 'grove', center, radius: rad })
    } else if (kind === 2) {
      const center = place(half(s) * (0.7 + offR * 0.9) + 3)
      const main = 2.5 + sizeR * 3
      if (nearGreen(center, main * 3)) continue
      out.rocks.push(new Blob({ center, ra: main * (1.1 + extra * 0.6), rb: main, angle: pickR * Math.PI, wobble: 0.3, detail: 2.6, seed: hashSeed(seed, 6630 + n * 8) }))
      const satellites = 2 + Math.floor(extra * 4)
      for (let k = 0; k < satellites; k++) {
        const a = pickR * 6.283 + k * 2.1 + extra
        const rr = main * (0.35 + ((k * 0.37 + sizeR) % 1) * 0.45)
        const c = add(center, fromAngle(a, main * (0.9 + ((k * 0.61 + offR) % 1) * 0.9)))
        out.rocks.push(new Blob({ center: c, ra: rr * 1.3, rb: rr, angle: a, wobble: 0.3, detail: 2.6, seed: hashSeed(seed, 6631 + n * 8 + k) }))
      }
      out.features.push({ kind: 'rocks', center, radius: main * 2.2 })
    } else {
      const rad = 7 + sizeR * 8
      const center = place(half(s) + rad * (1.1 + offR * 0.6) + 2)
      if (nearGreen(center, rad * 1.4)) continue
      const blob = new Blob({ center, ra: rad * (1.2 + extra * 0.6), rb: rad, angle: Math.atan2(h.y, h.x) + (pickR - 0.5), wobble: 0.35, seed: hashSeed(seed, 6640 + n) })
      out.marshRings.push(new Blob({ center, ra: blob.ra * 1.35, rb: blob.rb * 1.45, angle: blob.angle, wobble: 0.3, seed: hashSeed(seed, 6645 + n) }))
      out.water.push(waterFeature({ kind: WaterKind.Pond, placement: PondPlacement.Lateral, side, blob, stakes: Stakes.Red, marsh: true }))
      out.features.push({ kind: 'swamp', center, radius: rad })
    }
  }
  return out
}

/** True when a blob lies inside any of these (for keeping features off each other). */
export const overlapsAny = (c: Vec2, list: readonly Blob[], k = 1): boolean => list.some((b) => blobValue(b, c) <= k)

// ------------------------------------------------------------------ islands

/** What each island blob is (generation 6 Islands holes). */
export const IslandRole = { Tee: 0, Landing: 1, Green: 2, Islet: 3, Shortcut: 4, Side: 5 } as const
export type IslandRole = (typeof IslandRole)[keyof typeof IslandRole]

export interface IslandLayout {
  blobs: Blob[]
  roles: IslandRole[]
  shortcut: boolean
  link: 'carry' | 'linked' | 'short'
}

/**
 * Generation 6 island holes (Brendan, Dec 10): islands of every size and wild shape (each one a
 * main blob plus lobes), sometimes linked to the tee by a chain of small islands or starting just
 * off the tee, a par 5 choice between a big safe island and a small shortcut island near the
 * green, and small islets scattered round the hole (rough, beach, palms). The bot only looks along
 * the line of play, so every landing island sits on it.
 */
export function islandLayout6(seed: number, par: number, yards: number, path: Vec2[], green: Blob, water: CourseAmount, t: GenTuning): IslandLayout {
  const rng = new Rng(hashSeed(seed, 6700))
  const blobs: Blob[] = []
  const roles: IslandRole[] = []
  const widthScale = water === CourseAmount.More ? 0.92 : water === CourseAmount.Less ? 1.12 : 1
  const place = (s: number, ra: number, rb: number, role: IslandRole, lateral = 0, turn = 0, wobble = 0.12): Blob => {
    const h = headingAt(path, s)
    const b = new Blob({
      center: add(pointAlong(path, s), scale(rightOf(h), lateral)), ra, rb: rb * widthScale, angle: Math.atan2(h.y, h.x) + turn, wobble,
      seed: hashSeed(seed, 6710 + blobs.length),
    })
    blobs.push(b)
    roles.push(role)
    return b
  }
  /** One landing island: a main shape plus 1–3 lobes for a wilder outline. */
  const island = (s: number, half: number, width: number, role: IslandRole): void => {
    place(s, half, width / 2, role, 0, between(rng, -0.12, 0.12), between(rng, 0.08, 0.16))
    const lobes = 1 + Math.floor(rng.next() * 3)
    for (let k = 0; k < lobes; k++) {
      const along = s + between(rng, -0.7, 0.7) * half
      const lateral = signOf(rng) * between(rng, 0.25, 0.75) * width / 2
      // Lobes are near-round so the outline bulges rather than spikes.
      const r = Math.min(half * between(rng, 0.35, 0.7), (width / 2) * between(rng, 0.6, 0.95))
      place(along, r, r * between(rng, 0.75, 1), role, lateral, between(rng, -0.9, 0.9), between(rng, 0.08, 0.16))
    }
  }

  place(0, between(rng, 22, 30), between(rng, 20, 27) / widthScale, IslandRole.Tee, 0, 0, 0.06)
  let link: IslandLayout['link'] = 'carry'
  let shortcut = false
  if (par === 3) {
    if (yards > 175 && chance(rng, 0.5)) place(yards - between(rng, 70, 90), between(rng, 14, 22), between(rng, 12, 18), IslandRole.Landing, signOf(rng) * between(rng, 0, 14), 0, 0.12)
  } else {
    const r = rng.next()
    link = r < 0.4 ? 'carry' : r < 0.7 ? 'linked' : 'short'
    const aim = Math.min(240, yards - 110)
    const width = between(rng, Math.min(t.islandWidthMin, t.islandWidthMax), Math.max(t.islandWidthMin, t.islandWidthMax))
    let start = aim - between(rng, 95, 125)
    if (link === 'short') start = between(rng, 60, 95)
    const end = Math.min(yards - 65, aim + between(rng, 40, 75))
    island((start + end) / 2, (end - start) / 2, width, IslandRole.Landing)
    if (link === 'linked') {
      // A loose scatter of islands between the tee and the fairway, off to either side with water
      // between them: not a literal chain (Brendan, Dec 10).
      let s = between(rng, 40, 60)
      while (s < start - 15) {
        const ra = between(rng, 9, 18)
        place(s, ra, ra * between(rng, 0.7, 1), IslandRole.Side, signOf(rng) * between(rng, 8, 30), rng.next() * Math.PI, 0.14)
        s += ra * 2 + between(rng, 12, 30)
      }
    }
    if (yards - aim > 218) {
      const second = aim + between(rng, 185, 210)
      if (par === 5 && chance(rng, t.islandShortcut)) {
        // The choice: lay up on a big safe island, or carry a small one close to the green.
        shortcut = true
        const safeEnd = Math.min(yards - 110, second)
        const safeStart = end + between(rng, 15, 30)
        if (safeEnd - safeStart > 30) island((safeStart + safeEnd) / 2, (safeEnd - safeStart) / 2, between(rng, 55, 70), IslandRole.Landing)
        place(yards - between(rng, 68, 85), between(rng, 11, 16), between(rng, 9, 13), IslandRole.Shortcut, signOf(rng) * between(rng, 0, 8), between(rng, -0.5, 0.5), 0.12)
      } else {
        const s2 = end + between(rng, 15, 30)
        const e2 = Math.min(yards - 64, second)
        if (e2 - s2 > 20) island((s2 + e2) / 2, (e2 - s2) / 2, between(rng, Math.min(t.islandWidthMin, t.islandWidthMax), Math.max(t.islandWidthMin, t.islandWidthMax)) * 0.85, IslandRole.Landing)
      }
    }
  }
  const len = Math.max(green.ra * 1.4 + 8, between(rng, 30, 46))
  const w = Math.max(green.rb * 1.4 + 8, between(rng, 26, 40))
  place(yards, len, w, IslandRole.Green, 0, 0, 0.1)
  if (chance(rng, 0.5)) place(yards + between(rng, -15, 10), len * between(rng, 0.4, 0.7), w * between(rng, 0.4, 0.7), IslandRole.Green, signOf(rng) * w * between(rng, 0.5, 0.9), between(rng, -1, 1), 0.12)

  // Islands scattered either side of the main path: pick-your-route golf. The bigger ones are
  // playable (fairway with sand and rough round it), the small ones are rough, sand and palms.
  const islets = Math.round(t.isletsPerHole * between(rng, 0.6, 1.4))
  for (let k = 0; k < islets; k++) {
    const s = between(rng, 40, yards + 20)
    const big = chance(rng, t.sideIslandShare)
    const ra = big ? between(rng, 16, 34) : between(rng, 5, 14)
    const lateral = signOf(rng) * between(rng, big ? 45 : 38, big ? 110 : 100)
    const b = place(s, ra, ra * between(rng, 0.6, 0.95), big ? IslandRole.Side : IslandRole.Islet, lateral, rng.next() * Math.PI, 0.16)
    if (big && chance(rng, 0.6)) {
      const r = ra * between(rng, 0.45, 0.7)
      const off = fromAngle(rng.next() * Math.PI * 2, ra * 0.75)
      blobs.push(new Blob({ center: add(b.center, off), ra: r, rb: r * between(rng, 0.75, 1), angle: rng.next() * Math.PI, wobble: 0.14, seed: hashSeed(seed, 6760 + k) }))
      roles.push(IslandRole.Side)
    }
  }
  return { blobs, roles, shortcut, link }
}

/**
 * The island field: below 1 is land. A smooth minimum of the blobs, so where two islands or lobes
 * meet the shore curves round instead of making a sharp notch (Brendan: "round but random").
 */
export function islandSmooth(blobs: readonly Blob[], p: Vec2, k = 0.35): number {
  let m = Infinity
  for (const b of blobs) {
    const v = blobValue(b, p)
    if (v >= 50) continue
    if (m === Infinity) {
      m = v
      continue
    }
    const h = Math.max(k - Math.abs(m - v), 0) / k
    m = Math.min(m, v) - h * h * k * 0.25
  }
  return m === Infinity ? 99 : m
}
