/**
 * Screen-fill scenery (Brendan, Dec 10): at the full overhead view a hole fills the whole screen,
 * no black space. The hole keeps its own grid (and its height); the extra width (or height, on a
 * hole wider than the screen) is scenery that is never in play: woods and rough that carry on from
 * the hole's edges, and a "ghost" hole on each side: another generated hole, made from its own
 * seed, that nobody plays. Only the biome and the day's look connect them to the real hole.
 *
 * Nothing here touches the hole, its grid, its validation or its fingerprint.
 */
import { generateHole } from './generator'
import { holeOptions } from './hole'
import type { Hole } from './hole'
import { clamp, lerp, smoothstep } from './jsmath'
import { field, hashSeed } from './noise'
import { Rng } from './rng'
import { getBiome } from './biomes'
import { TerrainGrid } from './terrain'
import { placeTrees } from './trees'
import { BiomeId, CourseAmount, Surface } from './types'
import type { DesignSettings, PlacedTree } from './types'
import type { GenTuning } from './tuning'

export interface SurroundRect {
  x: number
  y: number
  width: number
  height: number
}

export interface Surround {
  width: number
  height: number
  /** Where the hole's own grid sits. */
  hole: SurroundRect
  /** Where the ghost holes were laid (out of play). */
  ghosts: SurroundRect[]
  /** The whole picture: hole grid in the middle, scenery round it. */
  surface: Uint8Array
  elevation: Float32Array
  /** Scenery trees only (the hole's own trees are hole.placedTrees, shifted by hole.x / hole.y). */
  trees: PlacedTree[]
}

/** Scenery round a hole so it fills a screen of this shape (width ÷ height). */
export function buildSurround(hole: Hole, design: DesignSettings, aspect: number, tuning?: GenTuning): Surround {
  const g = hole.grid
  const W0 = g.width
  const H0 = g.height
  aspect = clamp(aspect, 0.3, 4)
  const W = W0 / H0 < aspect ? Math.ceil(H0 * aspect) : W0
  const H = W0 / H0 < aspect ? H0 : Math.ceil(W0 / aspect)
  const ox = Math.floor((W - W0) / 2)
  const oy = Math.floor((H - H0) / 2)
  const biome = getBiome(hole.biome)
  const surface = new Uint8Array(W * H)
  const elevation = new Float32Array(W * H)
  const seed = hashSeed(hole.seed, 6800)
  const treeField = field(hashSeed(seed, 1), 26, 3)
  const relief = field(hashSeed(seed, 2), biome.reliefScale, 4)
  const roughPatch = field(hashSeed(seed, 3), 60, 2)
  const threshold = 0.25 - (design.trees === CourseAmount.None ? -2 : biome.treeDensity * 0.6)

  // 1. Carry the hole's edges outward: woods and rough, ground that rolls away from the edge height.
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x
      const hx = x - ox
      const hy = y - oy
      if (hx >= 0 && hy >= 0 && hx < W0 && hy < H0) {
        surface[i] = g.surface[hy * W0 + hx]
        elevation[i] = g.elevation[hy * W0 + hx]
        continue
      }
      const cx = clamp(hx, 0, W0 - 1)
      const cy = clamp(hy, 0, H0 - 1)
      const edge = g.elevation[cy * W0 + cx]
      const away = Math.hypot(hx - cx, hy - cy)
      elevation[i] = edge + relief(x, y) * biome.reliefFeet * smoothstep(0, 80, away)
      if (biome.id === BiomeId.Islands) {
        // Island courses sit in the sea: open water beyond the hole.
        elevation[i] = edge - 1.5
        surface[i] = Surface.Water
        continue
      }
      const t = treeField(x, y)
      surface[i] = t > threshold ? Surface.Trees : roughPatch(x, y) > 0.35 ? Surface.Rough : Surface.DeepRough
    }

  // 2. A ghost hole each side (or above and below), from its own seed: never played, never validated.
  const ghosts: SurroundRect[] = []
  const sides = W > W0 ? [0, 1] : [2, 3]
  const rng = new Rng(seed)
  for (const side of sides) {
    const room = side < 2 ? (side === 0 ? ox : W - ox - W0) : side === 2 ? oy : H - oy - H0
    const par = [3, 4, 4, 5][rng.int(0, 3)]
    const ghostSeed = hashSeed(seed, 10 + side)
    if (room < 110) continue
    let ghost: Hole
    try {
      const opt = holeOptions(design.biome, par, 1, design.generation)
      opt.design = design
      opt.noTrees = true
      if (tuning) opt.tuning = tuning
      ghost = generateHole(ghostSeed, opt)
    } catch {
      continue
    }
    const gw = ghost.grid.width
    const gh = ghost.grid.height
    // Centre it in its strip; the strip may crop it.
    const gx = side === 0 ? Math.floor((ox - gw) / 2) : side === 1 ? ox + W0 + Math.floor((W - ox - W0 - gw) / 2) : Math.floor((W - gw) / 2)
    const gy = side === 2 ? Math.floor((oy - gh) / 2) : side === 3 ? oy + H0 + Math.floor((H - oy - H0 - gh) / 2) : Math.floor((H - gh) / 2)
    // Ghost ground sits at the scenery's own level, blended in over its outer 30 yards.
    let sumG = 0
    let sumB = 0
    let n = 0
    for (let y = 0; y < gh; y += 4)
      for (let x = 0; x < gw; x += 4) {
        const sx = gx + x
        const sy = gy + y
        if (sx < 0 || sy < 0 || sx >= W || sy >= H || inHole(sx, sy, ox, oy, W0, H0)) continue
        sumG += ghost.grid.elevation[y * gw + x]
        sumB += elevation[sy * W + sx]
        n++
      }
    if (n === 0) continue
    const shift = (sumB - sumG) / n
    for (let y = 0; y < gh; y++)
      for (let x = 0; x < gw; x++) {
        const sx = gx + x
        const sy = gy + y
        if (sx < 0 || sy < 0 || sx >= W || sy >= H || inHole(sx, sy, ox, oy, W0, H0)) continue
        const k = y * gw + x
        const su = ghost.grid.surface[k]
        if (su === Surface.OutOfBounds) continue
        const border = Math.min(x, y, gw - 1 - x, gh - 1 - y, distToRect(sx, sy, ox, oy, W0, H0))
        const w = smoothstep(0, 30, border)
        const i = sy * W + sx
        elevation[i] = lerp(elevation[i], ghost.grid.elevation[k] + shift, w)
        if (w > 0.5 || (su !== Surface.Trees && su !== Surface.DeepRough && su !== Surface.Rough)) surface[i] = su
      }
    ghosts.push({ x: gx, y: gy, width: gw, height: gh })
  }

  // 3. Trees in the scenery (the hole keeps its own).
  const grid = new TerrainGrid(W, H, 1)
  grid.surface.set(surface)
  for (let y = 0; y < H0; y++) grid.surface.fill(Surface.Rough, (y + oy) * W + ox, (y + oy) * W + ox + W0)
  const trees = placeTrees(hashSeed(seed, 6900), hole.biome, grid, design.trees, tuning?.treeSpacing ?? 1).trees
  return { width: W, height: H, hole: { x: ox, y: oy, width: W0, height: H0 }, ghosts, surface, elevation, trees }
}

const inHole = (x: number, y: number, ox: number, oy: number, w: number, h: number): boolean => x >= ox && y >= oy && x < ox + w && y < oy + h

function distToRect(x: number, y: number, ox: number, oy: number, w: number, h: number): number {
  const dx = Math.max(ox - x, 0, x - (ox + w - 1))
  const dy = Math.max(oy - y, 0, y - (oy + h - 1))
  return Math.hypot(dx, dy)
}
