/**
 * Generation 3 (layered on generation 2, all from its own random stream): biome identities,
 * level tees, merged water, greenside trouble with a bailout, several pin positions, hole
 * archetypes and island greens. Ported from HoleGenerator3.cs; keep the order of random draws.
 */
import type { Biome } from './biomes'
import { add, cross, distance, distanceToPolyline, dot, fromAngle, headingAt, normalize, pointAlong, projectOnPath, rightOf, scale, sub } from './geometry'
import type { Vec2 } from './geometry'
import { GreenFeatureKind } from './green'
import type { GreenShape } from './green'
import { hypot, smoothstep, sq } from './jsmath'
import { fbm2, hashSeed, noise1, valueNoise2 } from './noise'
import type { Rng } from './rng'
import { DEG, blobValue, ellipseRadius, forBlobCells, forBoxCells, lobesValue, pushClear } from './shapes'
import type { Fairway2 } from './shapes'
import { slopeAt, surfaceAt } from './terrain'
import type { TerrainGrid } from './terrain'
import { BiomeId, Blob, Bunker, BunkerKind, HoleArchetype, PondPlacement, Stakes, Surface, WaterKind, waterFeature } from './types'
import type { ConditionProfile, WaterFeature } from './types'

const R = (rng: Rng, a: number, b: number): number => a + (b - a) * rng.next()

/** Trees are kept this far (yards) from every edge of the tee box. */
export const TEE_TREE_BUFFER = 20
const extraTrouble = (b: BiomeId): number => (b === BiomeId.Parkland ? 3 : 2)
const shoreRockChance = (b: BiomeId): number =>
  b === BiomeId.Mountain ? 0.55 : b === BiomeId.Parkland ? 0.35 : b === BiomeId.Tropical ? 0.3 : 0.25
const lakeGrowth = (b: BiomeId): number => (b === BiomeId.Tropical ? 0.7 : b === BiomeId.Parkland ? 0.25 : 0.15)

/** C# Math.Sign for doubles. */
export const csSign = (x: number): number => (x > 0 ? 1 : x < 0 ? -1 : 0)

/** Remove in place every item the test matches (C# List.RemoveAll), keeping the order. */
export function removeAll<T>(list: T[], test: (x: T) => boolean): number {
  let w = 0
  for (let r = 0; r < list.length; r++) if (!test(list[r])) list[w++] = list[r]
  const removed = list.length - w
  list.length = w
  return removed
}

function findLastIndex<T>(list: readonly T[], test: (x: T) => boolean): number {
  for (let i = list.length - 1; i >= 0; i--) if (test(list[i])) return i
  return -1
}

export function biomeFor(baseBiome: Biome, _par: number, arch: HoleArchetype, safe: boolean): Biome {
  const b: Biome = { ...baseBiome }
  switch (b.id) {
    case BiomeId.Parkland:
      b.reliefFeet = 13
      b.reliefScale = 66
      b.teeToGreen = { min: -24, max: 22 }
      b.greenTilt = { min: 1.6, max: 2.8 }
      b.greensideBunkers = { min: 2, max: 4 }
      break
    case BiomeId.Mountain:
      b.fairwayWidth = { min: 36, max: 48 }
      b.teeToGreen = { min: -70, max: 30 }
      b.reliefFeet = 15
      b.reliefScale = 110
      break
    case BiomeId.Tropical:
      b.waterChance = 0.9
      b.waterLateral = 0.6
      b.waterGreenside = 0.4
      break
  }
  switch (arch) {
    case HoleArchetype.ShortStrategic:
      b.yardsPar4 = { min: 300, max: 345 }
      break
    case HoleArchetype.ThreeShot:
      b.yardsPar5 = { min: 565, max: Math.max(605, b.yardsPar5.max) }
      break
    case HoleArchetype.Island:
      b.yardsPar3 = { min: 128, max: 172 }
      break
    case HoleArchetype.DoglegShortcut:
      b.doglegPar4 = 1
      b.doglegPar5 = 1
      b.doglegAngle = { min: Math.max(20, b.doglegAngle.min), max: b.doglegAngle.max + 6 }
      break
    case HoleArchetype.OpenRunning:
      b.greenPad = { min: b.greenPad.min * 0.4, max: b.greenPad.max * 0.5 }
      break
  }
  if (safe) {
    b.reliefFeet *= 0.6
    b.teeToGreen = { min: b.teeToGreen.min * 0.5, max: b.teeToGreen.max * 0.5 }
    b.waterChance *= 0.5
  }
  return b
}

export const teeLanding = (rng: Rng): number => R(rng, 238, 262)

/** Broad landforms first, smaller contours after (Mountains and Parkland). */
export class Landform {
  private readonly biome: BiomeId
  private readonly sAlong: number
  private readonly sBroad: number
  private readonly sCross: number
  private readonly sRoll: number
  private readonly amp: number
  private readonly benches: number[] = []

  constructor(
    seed: number,
    b: Biome,
    private readonly par: number,
    yards: number,
    private readonly path: Vec2[],
    private readonly fw: Fairway2 | null,
    safe: boolean,
    terrainScale = 1,
  ) {
    this.biome = b.id
    this.sAlong = hashSeed(seed, 30)
    this.sBroad = hashSeed(seed, 31)
    this.sCross = hashSeed(seed, 32)
    this.sRoll = hashSeed(seed, 33)
    this.amp = (safe ? 0.5 : 1) * terrainScale
    if (par !== 3) this.benches.push(Math.min(250, yards - 120))
    if (par === 5) this.benches.push(Math.min(470, yards - 110))
    this.benches.push(yards - 45)
  }

  /** Base ground height (feet, before the tee-to-green trend), given the biome's own relief. */
  at(p: Vec2, s: number, relief: number): number {
    if (this.biome === BiomeId.Parkland) return relief + 3.5 * this.amp * fbm2(p.x / 38, p.y / 38, this.sRoll, 2)
    if (this.biome !== BiomeId.Mountain) return relief
    const proj = projectOnPath(this.path, p)
    const lat = proj.distance * proj.side - (this.fw !== null && this.par !== 3 ? this.fw.drift(s) : 0)
    const along = 58 * this.amp * noise1(s / 150, this.sAlong)
    const broad = 42 * this.amp * fbm2(p.x / 200, p.y / 200, this.sBroad, 2)
    const crossPct = 11 * this.amp * noise1(s / 190 + 3.7, this.sCross)
    const crossSlope = ((lat * crossPct) / 100) * 3
    let w = 0
    const half = this.fw !== null && this.par !== 3 ? this.fw.halfWidth(s) : 18
    for (const L of this.benches)
      w = Math.max(w, Math.exp(-sq((s - L) / 34)) * (1 - smoothstep(half + 8, half + 30, Math.abs(lat))))
    return along + (broad + crossSlope + relief) * (1 - 0.78 * w)
  }
}

export function shapeGreen(rng: Rng, g: GreenShape, b: Biome, arch: HoleArchetype): void {
  if (b.id === BiomeId.Parkland) {
    const kind = rng.next() < 0.5 ? GreenFeatureKind.Ridge : GreenFeatureKind.Swale
    const u = R(rng, -0.4, 0.4) * g.ra
    const v = R(rng, -0.5, 0.5) * g.rb
    const height = (rng.next() < 0.5 ? 1 : -1) * R(rng, 0.35, 0.6)
    const width = R(rng, 4, 6)
    const length = R(rng, 8, 12)
    const angle = R(rng, 0, Math.PI)
    g.features.push({ kind, u, v, height, width, length, angle })
  }
  if (arch === HoleArchetype.OpenRunning || arch === HoleArchetype.Island) g.falseFront *= 0.3
}

export interface Ctx {
  rng: Rng
  biome: Biome
  par: number
  yards: number
  obSide: number
  path: Vec2[]
  tee: Vec2
  teeDirection: Vec2
  forward: Vec2
  green: Blob
  lobes: Blob[]
  fairwayStart: number
  fairway: Fairway2 | null
  archetype: HoleArchetype
  island: boolean
  longApproach: boolean
  safe: boolean
  seed: number
  profile: ConditionProfile | null
  notes: string[]
}

/** What generation 3 adds that the painter and the ground need. */
export class Features {
  readonly collections: Blob[] = []
  readonly collectionDepth: number[] = []
  readonly fescue: Blob[] = []
  /** Mown entrance in front of the green, yards (0 = none). */
  apron = 0
  islandLobes: Blob[] | null = null
  islandApron = 0
  islandSeed = 0
  shoreRocks = 0

  islandApronAt(p: Vec2, centre: Vec2): number {
    const a = Math.atan2(p.y - centre.y, p.x - centre.x)
    return this.islandApron + 2.2 * valueNoise2(Math.cos(a) * 1.4 + 5.1, Math.sin(a) * 1.4 + 2.3, this.islandSeed)
  }
}

const Trouble = { Bunker: 0, Pot: 1, Collection: 2, Fescue: 3, Rocks: 4, Pond: 5 } as const
type Trouble = (typeof Trouble)[keyof typeof Trouble]
const TROUBLE_NAMES = ['bunker', 'pot', 'collection', 'fescue', 'rocks', 'pond']

interface Extra {
  kind: Trouble
  /** Bunker, Blob, Blob[] (rocks) or WaterFeature (pond). */
  thing: Bunker | Blob | Blob[] | WaterFeature
}

function isWaterNear(water: readonly WaterFeature[], p: Vec2, margin: number): boolean {
  for (const w of water) {
    if (w.kind === WaterKind.Pond) {
      const b = w.blob!
      if (blobValue(b, p) <= 1 + margin / Math.max(1, Math.min(b.ra, b.rb))) return true
    } else if (w.line !== null && distanceToPolyline(w.line, p) <= w.width / 2 + 0.9 + margin) return true
  }
  return false
}

/** Does any part of the blob (with a margin) touch water? Returns the touching point. */
function blobHitsWater(water: readonly WaterFeature[], b: Blob, margin: number): Vec2 | null {
  if (isWaterNear(water, b.center, margin)) return b.center
  const rr = Math.max(b.ra, b.rb) * (1 + b.wobble) * 1.1
  for (let k = 0; k < 24; k++) {
    let q = add(b.center, fromAngle((k * Math.PI) / 12, rr))
    for (let step = 0; step < 12 && blobValue(b, q) > 1.1; step++) q = add(q, scale(sub(b.center, q), 0.12))
    if (isWaterNear(water, q, margin)) return q
  }
  return null
}

/** Distance from the green centre to the edge of green + collar in a direction. */
function edgeDistance(lobes: readonly Blob[], c: Vec2, dir: Vec2, collar = 2.6): number {
  for (let d = 1; d < 80; d += 0.5) if (lobesValue(lobes, add(c, scale(dir, d)), collar) > 1) return d
  return 80
}

/** Direction from the green for phi (0 = front, toward the tee; +90 = golfer's right). */
function around(forward: Vec2, phiDeg: number): Vec2 {
  const phi = phiDeg * DEG
  return add(scale(forward, -Math.cos(phi)), scale(rightOf(forward), Math.sin(phi)))
}

export function compose(c: Ctx, bunkers: Bunker[], water: WaterFeature[], rocks: Blob[], f: Features): void {
  const rng = c.rng
  if (c.island) {
    composeIsland(c, bunkers, water, rocks, f)
    return
  }

  switch (c.archetype) {
    case HoleArchetype.OpenRunning: {
      f.apron = R(rng, 22, 32)
      const before = bunkers.length
      removeAll(bunkers, (b) => b.kind === BunkerKind.Greenside && dot(normalize(sub(b.center, c.green.center)), scale(c.forward, -1)) > 0.55)
      removeAll(water, (w) => (w.kind === WaterKind.Pond && w.placement === PondPlacement.Front) || (w.kind === WaterKind.Creek && w.at > c.yards - 110))
      if (bunkers.length < before) c.notes.push('running approach: front bunkers removed')
      break
    }
    case HoleArchetype.ForcedCarry: {
      const hasCarry = water.some((w) => (w.kind === WaterKind.Pond && w.placement === PondPlacement.Front) || (w.kind === WaterKind.Creek && w.at > c.yards - 150))
      if (!hasCarry) {
        const at = c.par === 5 ? c.yards - R(rng, 95, 135) : c.yards - c.green.ra - R(rng, 16, 34)
        if (at > 90) {
          const h = headingAt(c.path, at)
          const acrossR = R(rng, 24, 40)
          const alongR = R(rng, 8, 13)
          const center = add(pointAlong(c.path, at), scale(rightOf(h), R(rng, -0.3, 0.3) * acrossR))
          const angle = Math.atan2(h.y, h.x) + Math.PI / 2 + R(rng, -0.25, 0.25)
          water.push(
            waterFeature({
              kind: WaterKind.Pond, placement: PondPlacement.Front, side: 0, stakes: Stakes.Red,
              blob: new Blob({ center, ra: acrossR, rb: alongR, angle, wobble: 0.2, seed: hashSeed(c.seed, 360) }),
            }),
          )
          c.notes.push('forced carry')
        }
      }
      const dry = rng.next() < 0.5 ? -1 : 1
      removeAll(
        water,
        (w) => w.kind === WaterKind.Pond && w.placement === PondPlacement.Greenside && csSign(dot(sub(w.blob!.center, c.green.center), rightOf(c.forward))) === dry,
      )
      break
    }
    case HoleArchetype.DoglegShortcut: {
      if (c.par !== 3) {
        const corner = cornerBunker(c)
        if (corner !== null) bunkers.push(corner)
      }
      break
    }
    case HoleArchetype.ShortStrategic: {
      const s = Math.min(c.yards - 70, R(rng, 215, 250))
      const h = headingAt(c.path, s)
      const half = c.fairway !== null ? c.fairway.halfWidth(s) : 15
      for (let k = 0; k < 2; k++) {
        const off = (k === 0 ? -1 : 1) * R(rng, 0.15, 0.6) * half + (c.fairway?.drift(s) ?? 0)
        const r = R(rng, 2.2, 3.2)
        const center = add(pointAlong(c.path, s + R(rng, -12, 12)), scale(rightOf(h), off))
        bunkers.push(new Bunker({ kind: BunkerKind.Pot, center, ra: r, rb: r, angle: Math.atan2(h.y, h.x), wobble: 0.08, seed: hashSeed(c.seed, 520 + k), depth: 4 }))
      }
      break
    }
    case HoleArchetype.ThreeShot: {
      const s = c.yards - R(rng, 95, 125)
      const h = headingAt(c.path, s)
      const r = R(rng, 3, 4.5)
      const center = add(pointAlong(c.path, s), scale(rightOf(h), (c.fairway?.drift(s) ?? 0) + R(rng, -6, 6)))
      const ra = r * R(rng, 2.4, 3.4)
      bunkers.push(new Bunker({ kind: BunkerKind.Fairway, center, ra, rb: r, angle: Math.atan2(h.y, h.x) + Math.PI / 2, wobble: 0.2, seed: hashSeed(c.seed, 530), depth: 3 }))
      break
    }
  }

  growLakes(c, water)

  // ---- greenside trouble, varied
  const extras: Extra[] = []
  let budget = c.safe ? 0 : extraTrouble(c.biome.id) - (c.longApproach ? 1 : 0) - (rng.next() < 0.3 ? 1 : 0)
  const veryFirm = c.profile !== null && c.profile.greenFirmness >= 0.8
  if (veryFirm && c.longApproach) budget--
  const used: number[] = []
  for (const b of bunkers) if (b.kind === BunkerKind.Greenside) used.push(phiOf(c, b.center))
  for (const w of water) if (w.kind === WaterKind.Pond && distance(w.blob!.center, c.green.center) < 60) used.push(phiOf(c, w.blob!.center))
  for (let n = 0; n < budget; n++) {
    const kind = pickTrouble(rng, c.biome.id)
    let phi = 0
    let found = false
    for (let tries = 0; tries < 12 && !found; tries++) {
      phi = R(rng, -180, 180)
      if (Math.abs(phi) < 40 && (c.archetype === HoleArchetype.OpenRunning || rng.next() < 0.45)) continue
      const p = phi
      found = used.every((u) => Math.abs(angleDiff(u, p)) > 38)
    }
    if (!found) continue
    used.push(phi)
    const e = makeTrouble(c, kind, phi, n)
    if (e !== null) extras.push(e)
  }
  if (veryFirm && c.longApproach) {
    removeAll(bunkers, (b) => b.kind === BunkerKind.Greenside && dot(normalize(sub(b.center, c.green.center)), c.forward) > 0.6)
    removeAll(
      water,
      (w) => w.kind === WaterKind.Pond && w.placement === PondPlacement.Greenside && dot(normalize(sub(w.blob!.center, c.green.center)), c.forward) > 0.6,
    )
    // C# `x.Thing is Blob`: bunkers, collections and fescue are Blobs; rock lists and ponds are not.
    removeAll(extras, (x) => x.thing instanceof Blob && dot(normalize(sub(x.thing.center, c.green.center)), c.forward) > 0.6)
  }
  for (const e of extras) {
    switch (e.kind) {
      case Trouble.Bunker:
      case Trouble.Pot:
        bunkers.push(e.thing as Bunker)
        break
      case Trouble.Pond:
        water.push(e.thing as WaterFeature)
        break
      case Trouble.Rocks:
        rocks.push(...(e.thing as Blob[]))
        break
      case Trouble.Collection:
        f.collections.push(e.thing as Blob)
        f.collectionDepth.push(R(rng, 2, 3.5))
        break
      case Trouble.Fescue:
        f.fescue.push(e.thing as Blob)
        break
    }
  }
  if (extras.length > 0) c.notes.push('greenside: ' + extras.map((x) => TROUBLE_NAMES[x.kind]).join(', '))

  keepBailout(c, bunkers, water, rocks, f)
  resolveWater(c, bunkers, water, rocks, f)
}

function angleDiff(a: number, b: number): number {
  let d = (a - b) % 360
  if (d > 180) d -= 360
  if (d < -180) d += 360
  return d
}

function phiOf(c: Ctx, p: Vec2): number {
  const d = normalize(sub(p, c.green.center))
  return Math.atan2(dot(d, rightOf(c.forward)), -dot(d, c.forward)) / DEG
}

function pickTrouble(rng: Rng, b: BiomeId): Trouble {
  const r = rng.next()
  switch (b) {
    case BiomeId.Parkland:
      return r < 0.25 ? Trouble.Bunker : r < 0.6 ? Trouble.Collection : r < 0.8 ? Trouble.Fescue : Trouble.Pot
    case BiomeId.Mountain:
      return r < 0.35 ? Trouble.Collection : r < 0.65 ? Trouble.Rocks : r < 0.9 ? Trouble.Bunker : Trouble.Fescue
    case BiomeId.Plains:
      return r < 0.4 ? Trouble.Pot : r < 0.75 ? Trouble.Fescue : Trouble.Collection
    default:
      return r < 0.5 ? Trouble.Bunker : r < 0.8 ? Trouble.Collection : Trouble.Pond
  }
}

function makeTrouble(c: Ctx, kind: Trouble, phi: number, n: number): Extra | null {
  const rng = c.rng
  const dir = around(c.forward, phi)
  const edge = edgeDistance(c.lobes, c.green.center, dir)
  const seed = hashSeed(c.seed, 600 + n)
  switch (kind) {
    case Trouble.Bunker:
    case Trouble.Pot: {
      const pot = kind === Trouble.Pot
      const br = pot ? R(rng, 2, 3) : R(rng, c.biome.bunkerRadius.min, c.biome.bunkerRadius.max)
      const center = add(c.green.center, scale(dir, edge + br * 0.7 + 0.5))
      const ra = pot ? br : br * R(rng, 1.2, 1.8)
      const angle = Math.atan2(dir.y, dir.x) + Math.PI / 2
      const depth = pot ? 4 : R(rng, 2.5, 4)
      const b = new Bunker({ kind: pot ? BunkerKind.Pot : BunkerKind.Greenside, center, ra, rb: br, angle, wobble: pot ? 0.08 : 0.22, seed, depth })
      pushClear(c.lobes, c.green.center, b, Math.min(b.ra, b.rb))
      return { kind, thing: b }
    }
    case Trouble.Collection: {
      const r = R(rng, 5, 8)
      const center = add(c.green.center, scale(dir, edge + r * 0.75))
      const ra = r * R(rng, 1.1, 1.5)
      return { kind, thing: new Blob({ center, ra, rb: r, angle: Math.atan2(dir.y, dir.x) + Math.PI / 2, wobble: 0.15, seed }) }
    }
    case Trouble.Fescue: {
      const r = R(rng, 5, 9)
      const center = add(c.green.center, scale(dir, edge + 4 + r))
      const ra = r * R(rng, 1.2, 1.8)
      return { kind, thing: new Blob({ center, ra, rb: r, angle: Math.atan2(dir.y, dir.x) + Math.PI / 2, wobble: 0.3, seed }) }
    }
    case Trouble.Rocks: {
      const list: Blob[] = []
      const count = rng.int(1, 3)
      const at = add(c.green.center, scale(dir, edge + R(rng, 6, 11)))
      for (let k = 0; k < count; k++) {
        const r = R(rng, 1, 2.1)
        const center = add(at, fromAngle(rng.next() * Math.PI * 2, k === 0 ? 0 : R(rng, 2.5, 4.5)))
        const ra = r * R(rng, 1, 1.5)
        const angle = rng.next() * Math.PI
        list.push(new Blob({ center, ra, rb: r, angle, wobble: 0.25, seed: hashSeed(seed, k) }))
      }
      return { kind, thing: list }
    }
    default: {
      const r = R(rng, 9, 15)
      const blob = new Blob({ center: add(c.green.center, scale(dir, edge + r + 3)), ra: r * 1.4, rb: r, angle: Math.atan2(dir.y, dir.x) + Math.PI / 2, wobble: 0.2, seed })
      pushClear(c.lobes, c.green.center, blob, r * 0.95)
      return { kind, thing: waterFeature({ kind: WaterKind.Pond, placement: PondPlacement.Greenside, side: csSign(phi), blob, stakes: Stakes.Red }) }
    }
  }
}

function cornerBunker(c: Ctx): Bunker | null {
  if (c.fairway === null) return null
  let walked = 0
  for (let i = 0; i < c.path.length - 2; i++) {
    walked += distance(c.path[i], c.path[i + 1])
    const h0 = normalize(sub(c.path[i + 1], c.path[i]))
    const h1 = normalize(sub(c.path[i + 2], c.path[i + 1]))
    const turn = cross(h0, h1)
    if (Math.abs(turn) < 0.1) continue
    const inside = csSign(turn)
    const s = walked - R(c.rng, 10, 30)
    const half = c.fairway.halfWidth(s)
    const r = R(c.rng, 3.5, 5.5)
    const center = add(pointAlong(c.path, s), scale(rightOf(headingAt(c.path, s)), inside * (half + r * 0.4) + c.fairway.drift(s)))
    const ra = r * R(c.rng, 1.6, 2.4)
    return new Bunker({ kind: BunkerKind.Fairway, center, ra, rb: r, angle: Math.atan2(h0.y, h0.x), wobble: 0.22, seed: hashSeed(c.seed, 540), depth: 3 })
  }
  return null
}

/** Ponds grow satellite lobes that overlap them: bigger lakes, inlets, irregular shores. */
function growLakes(c: Ctx, water: WaterFeature[]): void {
  const rng = c.rng
  const p = lakeGrowth(c.biome.id) * (c.safe ? 0.3 : 1)
  const ponds = water.filter((w) => w.kind === WaterKind.Pond)
  let k = 0
  for (const w of ponds) {
    if (rng.next() >= p) continue
    const lobes = rng.next() < 0.5 ? 1 : 2
    for (let j = 0; j < lobes; j++) {
      const b = w.blob!
      const proj = projectOnPath(c.path, b.center)
      let away = rightOf(headingAt(c.path, proj.along))
      if (proj.side < 0) away = scale(away, -1)
      const a = Math.atan2(away.y, away.x) + R(rng, -1.3, 1.3)
      const reach = ellipseRadius(b.ra, b.rb, a - b.angle) * R(rng, 0.7, 1.0)
      const r = Math.min(b.ra, b.rb) * R(rng, 0.5, 0.85)
      const center = add(b.center, fromAngle(a, reach))
      const ra = r * R(rng, 1.1, 1.7)
      const angle = a + R(rng, -0.5, 0.5)
      const sat = new Blob({ center, ra, rb: r, angle, wobble: 0.22, seed: hashSeed(c.seed, 380 + k++) })
      if (lobesValue(c.lobes, sat.center, 0) < 1 + (r + 6) / Math.min(c.green.ra, c.green.rb)) continue
      if (distance(sat.center, c.tee) < r * 1.7 + 30) continue
      water.push(waterFeature({ kind: WaterKind.Pond, placement: w.placement, side: w.side, blob: sat, stakes: Stakes.Red }))
    }
  }
  // Florida: water on nearly every hole.
  if (c.biome.id === BiomeId.Tropical && !c.safe && !water.some((w) => w.kind === WaterKind.Pond)) {
    const at = c.par === 3 ? c.yards * R(rng, 0.45, 0.7) : R(rng, Math.min(c.fairwayStart + 30, c.yards - 170), c.yards - 70)
    const h = headingAt(c.path, at)
    const side = c.obSide !== 0 ? -c.obSide : rng.next() < 0.5 ? -1 : 1
    const r = R(rng, 18, 30)
    const half = c.par === 3 || c.fairway === null ? Math.max(c.green.ra, c.green.rb) : c.fairway.halfWidth(at)
    const center = add(pointAlong(c.path, at), scale(rightOf(h), side * (half + r * R(rng, 0.4, 0.8))))
    const ra = r * R(rng, 2, 3.2)
    water.push(
      waterFeature({
        kind: WaterKind.Pond, placement: PondPlacement.Lateral, side, stakes: Stakes.Red,
        blob: new Blob({ center, ra, rb: r, angle: Math.atan2(h.y, h.x), wobble: 0.24, seed: hashSeed(c.seed, 395) }),
      }),
    )
  }
}

function hazardAt(bunkers: readonly Bunker[], water: readonly WaterFeature[], rocks: readonly Blob[], f: Features, p: Vec2): boolean {
  for (const b of bunkers) if (blobValue(b, p) <= 1.1) return true
  if (isWaterNear(water, p, 0.5)) return true
  for (const r of rocks) if (blobValue(r, p) <= 1.3) return true
  for (const x of f.fescue) if (blobValue(x, p) <= 1) return true
  return false
}

/** At least 5 of 16 directions just off the green stay free of hazards. */
function keepBailout(c: Ctx, bunkers: Bunker[], water: WaterFeature[], rocks: Blob[], f: Features): void {
  const open = (): number => {
    let n = 0
    for (let k = 0; k < 16; k++) {
      const d = fromAngle((k * Math.PI) / 8)
      const e = edgeDistance(c.lobes, c.green.center, d)
      if (!hazardAt(bunkers, water, rocks, f, add(c.green.center, scale(d, e + 4)))) n++
    }
    return n
  }
  let removed = 0
  for (let guard = 0; guard < 12 && open() < 5; guard++) {
    if (f.fescue.length > 0) {
      f.fescue.pop()
      removed++
      continue
    }
    const gi = findLastIndex(bunkers, (b) => b.kind !== BunkerKind.Fairway && distance(b.center, c.green.center) < 45)
    if (gi >= 0) {
      bunkers.splice(gi, 1)
      removed++
      continue
    }
    const wi = findLastIndex(water, (w) => w.kind === WaterKind.Pond && w.placement === PondPlacement.Greenside)
    if (wi >= 0) {
      water.splice(wi, 1)
      removed++
      continue
    }
    break
  }
  if (removed > 0) c.notes.push(`bailout kept open (${removed} greenside hazard${removed === 1 ? '' : 's'} removed)`)
}

function distanceToTee(c: Ctx, p: Vec2): number {
  const rel = sub(p, c.tee)
  const along = Math.max(0, Math.abs(dot(rel, c.teeDirection)) - 6)
  const across = Math.max(0, Math.abs(dot(rel, rightOf(c.teeDirection))) - 4.5)
  return hypot(along, across)
}

/** Land-only features never sit in water; nothing in the tee's camera space. */
function resolveWater(c: Ctx, bunkers: Bunker[], water: WaterFeature[], rocks: Blob[], f: Features): void {
  let moved = 0
  let dropped = 0
  for (let i = bunkers.length - 1; i >= 0; i--) {
    const b = bunkers[i]
    let ok = false
    for (let step = 0; step < 8; step++) {
      const hit = blobHitsWater(water, b, 2)
      if (hit === null) {
        ok = true
        break
      }
      let away = normalize(sub(b.center, hit))
      if (away.x === 0 && away.y === 0) away = fromAngle(step)
      b.center = add(b.center, scale(away, 1.6))
      if (step === 0) moved++
    }
    if (!ok || lobesValue(c.lobes, b.center, 2.6) <= 1.05) {
      bunkers.splice(i, 1)
      dropped++
    }
  }
  removeAll(rocks, (r) => blobHitsWater(water, r, 1) !== null || distanceToTee(c, r.center) < 26 || lobesValue(c.lobes, r.center, 4) <= 1)
  removeAll(f.collections, (x) => isWaterNear(water, x.center, 1))
  removeAll(f.fescue, (x) => isWaterNear(water, x.center, 1))
  removeAll(water, (w) => w.kind === WaterKind.Pond && blobValue(w.blob!, c.tee) <= 1 + 12 / Math.max(1, Math.min(w.blob!.ra, w.blob!.rb)))
  if (moved + dropped > 0) c.notes.push(`water: ${moved} feature(s) slid clear, ${dropped} dropped`)
}

// ============================================================ island greens

/** Gives the green a featured outline. Returns the family name. */
export function islandGreen(rng: Rng, green: Blob, lobes: Blob[], seed: number): string {
  const mean = ((green.ra + green.rb) / 2) * R(rng, 1.0, 1.12)
  const baseAngle = green.angle
  const kinds = ['kidney', 'crescent', 'angled', 'lobed', 'elongated']
  const kind = kinds[rng.int(0, kinds.length - 1)]
  const lobe = (ang: number, reach: number, r: number, stretch: number, k: number): Blob => {
    const center = add(green.center, fromAngle(ang, reach))
    const ra = r * Math.sqrt(stretch)
    const rb = r / Math.sqrt(stretch)
    const angle = ang + Math.PI / 2 + R(rng, -0.3, 0.3)
    return new Blob({ center, ra, rb, angle, wobble: 0.07, seed: hashSeed(seed, 70 + k) })
  }
  switch (kind) {
    case 'kidney': {
      const side = rng.next() < 0.5 ? -1 : 1
      const bend = side * R(rng, 0.5, 0.8)
      green.ra = mean * 0.8
      green.rb = mean * 0.72
      green.angle = baseAngle + R(rng, -0.4, 0.4)
      lobes.push(lobe(baseAngle + (Math.PI / 2) * side + bend, mean * 0.95, mean * 0.68, 1.2, 1))
      lobes.push(lobe(baseAngle - (Math.PI / 2) * side + bend, mean * 0.85, mean * 0.62, 1.1, 2))
      break
    }
    case 'crescent': {
      const side = rng.next() < 0.5 ? -1 : 1
      green.ra = mean * 0.62
      green.rb = mean * 0.62
      const arc = R(rng, 0.7, 1.0)
      for (let k = 0; k < 3; k++) {
        const a = baseAngle + Math.PI + side * (k - 1) * arc
        const r = mean * R(rng, 0.5, 0.62)
        lobes.push(lobe(a, mean * 0.95, r, 1.3, 3 + k))
      }
      break
    }
    case 'angled': {
      const tilt = (rng.next() < 0.5 ? -1 : 1) * R(rng, 0.45, 0.9)
      green.angle = baseAngle + tilt
      green.ra = mean * R(rng, 1.25, 1.45)
      green.rb = mean * R(rng, 0.62, 0.72)
      lobes.push(lobe(baseAngle + R(rng, -0.6, 0.6), mean * 0.85, mean * 0.5, 1, 6))
      break
    }
    case 'elongated': {
      green.angle = baseAngle + R(rng, -0.3, 0.3)
      green.ra = mean * R(rng, 1.45, 1.7)
      green.rb = mean * R(rng, 0.6, 0.7)
      break
    }
    default: {
      green.ra = mean * 0.85
      green.rb = mean * 0.8
      const count = rng.next() < 0.5 ? 2 : 3
      const start = R(rng, 0, Math.PI * 2)
      for (let k = 0; k < count; k++) {
        const ang = start + (k * Math.PI * 2) / count + R(rng, -0.4, 0.4)
        const r = mean * R(rng, 0.45, 0.6)
        const stretch = R(rng, 1, 1.4)
        lobes.push(lobe(ang, mean * 0.8, r, stretch, 8 + k))
      }
      break
    }
  }
  return kind
}

function composeIsland(c: Ctx, bunkers: Bunker[], water: WaterFeature[], rocks: Blob[], f: Features): void {
  const rng = c.rng
  water.length = 0
  removeAll(bunkers, (b) => b.kind === BunkerKind.Greenside)
  f.islandLobes = c.lobes
  f.islandApron = R(rng, 3.5, 6)
  f.islandSeed = hashSeed(c.seed, 77)
  const ring = R(rng, 15, 24)
  for (let k = 0; k < 14; k++) {
    const a = (k * Math.PI * 2) / 14
    const d = fromAngle(a)
    const e = edgeDistance(c.lobes, c.green.center, d) + f.islandApron
    const blob = new Blob({ center: add(c.green.center, scale(d, e + ring * 0.45)), ra: ring * 0.95, rb: ring * 0.72, angle: a + Math.PI / 2, wobble: 0.15, seed: hashSeed(c.seed, 700 + k) })
    water.push(waterFeature({ kind: WaterKind.Pond, placement: PondPlacement.Greenside, side: 0, blob, stakes: Stakes.Red }))
  }
  const front = edgeDistance(c.lobes, c.green.center, scale(c.forward, -1)) + f.islandApron
  const lakeLen = Math.min(R(rng, 32, 56), c.yards - front - 70)
  if (lakeLen > 12) {
    const at = c.yards - front - lakeLen * 0.5
    const h = headingAt(c.path, at)
    const center = add(pointAlong(c.path, at), scale(rightOf(h), R(rng, -8, 8)))
    const ra = R(rng, 38, 58)
    const angle = Math.atan2(h.y, h.x) + Math.PI / 2 + R(rng, -0.2, 0.2)
    water.push(
      waterFeature({
        kind: WaterKind.Pond, placement: PondPlacement.Front, side: 0, stakes: Stakes.Red,
        blob: new Blob({ center, ra, rb: lakeLen * 0.62, angle, wobble: 0.2, seed: hashSeed(c.seed, 720) }),
      }),
    )
  }
  if (rng.next() < 0.4) {
    const phi = R(rng, 110, 250) * (rng.next() < 0.5 ? 1 : -1)
    const d = around(c.forward, phi)
    const e = edgeDistance(c.lobes, c.green.center, d)
    const r = R(rng, 1.8, 2.5)
    const b = new Bunker({ kind: BunkerKind.Greenside, center: add(c.green.center, scale(d, e + r * 0.6)), ra: r * 1.5, rb: r, angle: Math.atan2(d.y, d.x) + Math.PI / 2, wobble: 0.12, seed: hashSeed(c.seed, 730), depth: 2.5 })
    let fits = true
    for (let k = 0; k < 16 && fits; k++) {
      const q = add(b.center, fromAngle((k * Math.PI) / 8, Math.max(b.ra, b.rb) * 1.2))
      fits = lobesValue(c.lobes, q, 2.6 + f.islandApronAt(q, c.green.center) - 0.8) <= 1
    }
    if (fits) bunkers.push(b)
  }
  removeAll(rocks, (r) => distance(r.center, c.green.center) < front + ring + 30 || blobHitsWater(water, r, 1) !== null)
  c.notes.push(`island: apron ${f.islandApron.toFixed(1)} yds, water ring ${ring.toFixed(0)} yds, carry lake ${Math.max(0, lakeLen).toFixed(0)} yds`)
}

/** The level of an island's lake: the lowest ground round the island. */
export function basinLevel(lobes: readonly Blob[], green: Blob, baseAt: (p: Vec2) => number): number {
  let lo = Infinity
  for (let k = 0; k < 24; k++) {
    const d = fromAngle((k * Math.PI) / 12)
    const e = edgeDistance(lobes, green.center, d)
    lo = Math.min(lo, baseAt(add(green.center, scale(d, e + 18))))
  }
  return lo
}

export function basinWeight(lobes: readonly Blob[], p: Vec2): number {
  let reach = 0
  for (const l of lobes) reach = Math.max(reach, distance(l.center, lobes[0].center) + Math.max(l.ra, l.rb))
  return 1 - smoothstep(reach + 32, reach + 75, distance(p, lobes[0].center))
}

// ============================================================ painting

export function paintPatches(grid: TerrainGrid, f: Features): void {
  for (const b of f.collections)
    forBlobCells(grid, b, 1, (i, p) => {
      const s = grid.surface[i]
      if (blobValue(b, p) <= 1 && (s === Surface.Rough || s === Surface.DeepRough || s === Surface.Trees || s === Surface.Fairway)) grid.surface[i] = Surface.Fairway
    })
  for (const b of f.fescue)
    forBlobCells(grid, b, 1, (i, p) => {
      if (blobValue(b, p) <= 1 && grid.surface[i] === Surface.Rough) grid.surface[i] = Surface.DeepRough
    })
  if (f.islandLobes !== null) {
    const lobes = f.islandLobes
    const centre = lobes[0].center
    let reach = 0
    for (const l of lobes) reach = Math.max(reach, distance(l.center, centre) + Math.max(l.ra, l.rb))
    reach += 2.6 + f.islandApron + 4
    forBoxCells(grid, centre.x - reach, centre.y - reach, centre.x + reach, centre.y + reach, (i, p) => {
      if (lobesValue(lobes, p, 2.6 + f.islandApronAt(p, centre)) <= 1) grid.surface[i] = Surface.Rough
    })
  }
}

export function clearTeeTrees(grid: TerrainGrid, tee: Vec2, dir: Vec2): void {
  const right = rightOf(dir)
  const r = TEE_TREE_BUFFER + 8
  forBoxCells(grid, tee.x - r, tee.y - r, tee.x + r, tee.y + r, (i, p) => {
    if (grid.surface[i] !== Surface.Trees) return
    const rel = sub(p, tee)
    const along = Math.max(0, Math.abs(dot(rel, dir)) - 6)
    const across = Math.max(0, Math.abs(dot(rel, right)) - 4.5)
    if (hypot(along, across) <= TEE_TREE_BUFFER + 0.7) grid.surface[i] = Surface.Rough
  })
}

/** Now and then a broken run of rocks along a bank. */
export function shoreRocks(rng: Rng, grid: TerrainGrid, biome: Biome, path: Vec2[], tee: Vec2, island: boolean, seed: number): Blob[] {
  const output: Blob[] = []
  if (rng.next() >= (island ? 0.5 : shoreRockChance(biome.id))) return output
  const shore: Vec2[] = []
  const W = grid.width
  const H = grid.height
  const S = grid.surface
  for (let y = 1; y < H - 1; y += 1)
    for (let x = 1; x < W - 1; x += 1) {
      const i = y * W + x
      const s = S[i]
      if (s !== Surface.Rough && s !== Surface.DeepRough && s !== Surface.Trees) continue
      if (S[i - 1] !== Surface.Water && S[i + 1] !== Surface.Water && S[i - W] !== Surface.Water && S[i + W] !== Surface.Water) continue
      const p = { x: x + 0.5, y: y + 0.5 }
      if (distance(p, tee) < 35) continue
      if (!island && projectOnPath(path, p).distance < 24) continue
      shore.push(p)
    }
  if (shore.length < 6) return output
  const runs = rng.next() < 0.35 ? 2 : 1
  for (let run = 0; run < runs; run++) {
    const start = shore[rng.int(0, shore.length - 1)]
    const near = shore
      .filter((q) => distance(q, start) < 16)
      .map((q) => ({ q, d: distance(q, start) }))
      .sort((a, b) => a.d - b.d)
      .map((x) => x.q)
    const want = rng.int(3, 6)
    const picked: Vec2[] = []
    for (const q of near) {
      if (picked.length >= want) break
      if (picked.every((o) => distance(o, q) > 2.6) && rng.next() < 0.7) picked.push(q)
    }
    for (const q of picked) {
      const r = R(rng, 0.9, 1.8)
      const ra = r * R(rng, 1, 1.5)
      const angle = rng.next() * Math.PI
      output.push(new Blob({ center: q, ra, rb: r, angle, wobble: 0.25, seed: hashSeed(seed, 470 + output.length) }))
    }
  }
  return output
}

/** Depth (feet) of the collection hollows at p; nothing on the green itself. */
export function hollows(f: Features, p: Vec2, greenValue: number): number {
  if (f.collections.length === 0) return 0
  const off = smoothstep(1.0, 1.35, greenValue)
  if (off <= 0) return 0
  let sum = 0
  for (let k = 0; k < f.collections.length; k++) {
    const v = blobValue(f.collections[k], p)
    if (v < 1.4) sum = Math.max(sum, f.collectionDepth[k] * (1 - smoothstep(0.3, 1.35, v)))
  }
  return sum * off
}

/** Overlapping water is one hazard: one level, one penalty area (red if any pond is in it). */
export function mergeWater(grid: TerrainGrid, water: WaterFeature[], waterId: Int8Array, notes: string[]): void {
  if (water.length === 0) return
  const W = grid.width
  const H = grid.height
  const n = W * H
  const comp = new Int32Array(n).fill(-1)
  const queue = new Int32Array(n)
  let compCount = 0
  let merged = 0
  const S = grid.surface
  const E = grid.elevation
  for (let start = 0; start < n; start++) {
    if (comp[start] >= 0 || S[start] !== Surface.Water) continue
    const cells: number[] = []
    const features = new Set<number>()
    comp[start] = compCount
    let head = 0
    let tail = 0
    queue[tail++] = start
    while (head < tail) {
      const i = queue[head++]
      cells.push(i)
      if (waterId[i] >= 0) features.add(waterId[i])
      const x = i % W
      const y = (i / W) | 0
      if (x > 0 && comp[i - 1] < 0 && S[i - 1] === Surface.Water) {
        comp[i - 1] = compCount
        queue[tail++] = i - 1
      }
      if (x < W - 1 && comp[i + 1] < 0 && S[i + 1] === Surface.Water) {
        comp[i + 1] = compCount
        queue[tail++] = i + 1
      }
      if (y > 0 && comp[i - W] < 0 && S[i - W] === Surface.Water) {
        comp[i - W] = compCount
        queue[tail++] = i - W
      }
      if (y < H - 1 && comp[i + W] < 0 && S[i + W] === Surface.Water) {
        comp[i + W] = compCount
        queue[tail++] = i + W
      }
    }
    compCount++
    if (features.size === 0) continue
    const ponds = [...features].filter((k) => water[k].kind === WaterKind.Pond).sort((a, b) => a - b)
    const rep = ponds.length > 0 ? ponds[0] : Math.min(...features)
    if (features.size > 1) merged += features.size - 1
    water[rep].stakes = ponds.length > 0 ? Stakes.Red : Stakes.Yellow
    let level = Infinity
    for (const i of cells) if (waterId[i] >= 0 && water[waterId[i]].kind === WaterKind.Pond) level = Math.min(level, E[i])
    level -= 0.8
    for (const i of cells) {
      const creek = waterId[i] >= 0 && water[waterId[i]].kind === WaterKind.Creek
      if (!creek || ponds.length === 0) {
        E[i] = creek ? E[i] - 2.5 : level
      } else {
        const cut = E[i] - 2.5
        E[i] = cut - level < 4 ? level : cut
      }
      waterId[i] = rep
    }
  }
  if (merged > 0) notes.push(`water: ${merged} overlapping feature(s) merged into larger hazards`)
}

/** Several valid pin positions, spread round the green. */
export function pinCandidates(rng: Rng, grid: TerrainGrid, _lobes: readonly Blob[], green: Blob, reach: number, minWater: number): Vec2[] {
  let pool: Vec2[] = []
  const isGreen = (p: Vec2): boolean => surfaceAt(grid, p) === Surface.Green
  const r0 = Math.ceil(reach)
  for (let y = Math.floor(green.center.y - r0); y <= green.center.y + r0; y++)
    for (let x = Math.floor(green.center.x - r0); x <= green.center.x + r0; x++) {
      const p = { x: x + 0.5, y: y + 0.5 }
      if (!isGreen(p)) continue
      let clear = true
      for (let a = 0; a < 12 && clear; a++) clear = isGreen(add(p, fromAngle((a / 12) * Math.PI * 2, 4)))
      if (!clear || slopeAt(grid, p).percent > 3) continue
      let aroundSum = 0
      for (let a = 0; a < 4; a++) aroundSum += slopeAt(grid, add(p, fromAngle((a * Math.PI) / 2, 1.5))).percent
      if (aroundSum / 4 > 3.3) continue
      if (minWater > 0) {
        let dry = true
        for (let a = 0; a < 16 && dry; a++) dry = surfaceAt(grid, add(p, fromAngle((a * Math.PI) / 8, minWater))) !== Surface.Water
        if (!dry) continue
      }
      pool.push(p)
    }
  const output: Vec2[] = []
  if (pool.length === 0) return output
  const far = pool.filter((p) => distance(p, green.center) > Math.min(green.ra, green.rb) * 0.35)
  if (far.length >= 3) pool = far
  output.push(pool[rng.int(0, pool.length - 1)])
  while (output.length < 6) {
    let best: Vec2 = { x: 0, y: 0 }
    let bestD = -1
    for (const p of pool) {
      let d = Infinity
      for (const o of output) d = Math.min(d, distance(o, p))
      if (d > bestD) {
        bestD = d
        best = p
      }
    }
    if (bestD < 5) break
    output.push(best)
  }
  return output
}
