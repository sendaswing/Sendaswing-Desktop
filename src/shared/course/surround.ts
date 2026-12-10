/**
 * Screen-fill scenery (Brendan, Dec 10): at the full overhead view a hole fills the whole screen,
 * no black space. The hole keeps its own grid (and its height); the extra width (or height, on a
 * hole wider than the screen) is plain scenery that is never in play: woods and rough that carry on
 * from the hole's edges, or open sea on Islands courses. (Dec 10, Brendan: no made-up holes on the
 * sides; what lies beyond the playing area barely matters.)
 *
 * Nothing here touches the hole, its grid, its validation or its fingerprint.
 */
import type { Hole } from './hole'
import { clamp, smoothstep } from './jsmath'
import { field, hashSeed } from './noise'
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

  // 2. Trees in the scenery (the hole keeps its own).
  const grid = new TerrainGrid(W, H, 1)
  grid.surface.set(surface)
  for (let y = 0; y < H0; y++) grid.surface.fill(Surface.Rough, (y + oy) * W + ox, (y + oy) * W + ox + W0)
  const trees = placeTrees(hashSeed(seed, 6900), hole.biome, grid, design.trees, tuning?.treeSpacing ?? 1).trees
  return { width: W, height: H, hole: { x: ox, y: oy, width: W0, height: H0 }, surface, elevation, trees }
}
