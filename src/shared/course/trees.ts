/**
 * Generation 6 trees as real objects. Birdies painted tree AREAS (cells marked Trees, with a top
 * and canopy-base height made up per cell); generation 6 stands individual trees in those areas,
 * each with a species (which ties it to its art), height, canopy radius, canopy base and trunk.
 * Those are the solid shapes the ball hits (obstacles.ts). Cells under a canopy take that tree's
 * heights, so treeOver() and the fingerprint read the real trees.
 *
 * Punch-out room: trees within PUNCH_EDGE yards of open ground keep their canopy at least
 * PUNCH_BASE yards up and their trunks at least PUNCH_GAP apart, so a low punch always has a way
 * out (Brendan's tree-escape rule, Dec 9: about 28° from 5 yd deep, 15° from 30 yd deep).
 * Desert plants have no canopy to go under; their trunk is the whole plant.
 */
import { valueNoise2, hashSeed } from './noise'
import { Rng } from './rng'
import { TerrainGrid } from './terrain'
import { BiomeId, CourseAmount, Surface } from './types'
import type { PlacedTree, TreeAt } from './types'

export interface Species {
  key: string
  name: string
  /** Height to the top of the canopy, yards. */
  height: [number, number]
  /** Canopy radius as a share of the height. */
  spread: number
  /** Canopy base as a share of the height (0 = foliage to the ground). */
  base: number
  /** Trunk radius, yards. */
  trunk: number
  /** True for plants with no canopy to pass under (cacti): the trunk is the whole plant. */
  solid?: boolean
}

/** Species per biome. The keys name the art subjects the Sim tab will draw. */
export const SPECIES: Record<number, Species[]> = {
  [BiomeId.Parkland]: [
    { key: 'oak', name: 'Oak', height: [18, 26], spread: 0.3, base: 0.16, trunk: 0.45 },
    { key: 'maple', name: 'Maple', height: [16, 24], spread: 0.28, base: 0.18, trunk: 0.35 },
    { key: 'pine', name: 'White pine', height: [20, 28], spread: 0.17, base: 0.3, trunk: 0.35 },
  ],
  [BiomeId.Mountain]: [
    { key: 'spruce', name: 'Spruce', height: [22, 32], spread: 0.15, base: 0.1, trunk: 0.35 },
    { key: 'fir', name: 'Fir', height: [20, 30], spread: 0.16, base: 0.12, trunk: 0.35 },
    { key: 'aspen', name: 'Aspen', height: [14, 22], spread: 0.2, base: 0.3, trunk: 0.2 },
  ],
  [BiomeId.Plains]: [
    { key: 'cottonwood', name: 'Cottonwood', height: [10, 14], spread: 0.38, base: 0.25, trunk: 0.4 },
    { key: 'elm', name: 'Elm', height: [8, 12], spread: 0.36, base: 0.25, trunk: 0.3 },
    { key: 'cedar', name: 'Red cedar', height: [6, 10], spread: 0.24, base: 0.08, trunk: 0.2 },
  ],
  [BiomeId.Tropical]: [
    { key: 'palm', name: 'Palm', height: [14, 22], spread: 0.2, base: 0.75, trunk: 0.2 },
    { key: 'seagrape', name: 'Sea grape', height: [6, 10], spread: 0.5, base: 0.15, trunk: 0.2 },
    { key: 'banyan', name: 'Banyan', height: [14, 20], spread: 0.42, base: 0.25, trunk: 0.8 },
  ],
  [BiomeId.Desert]: [
    { key: 'saguaro', name: 'Saguaro', height: [3, 6], spread: 0.12, base: 0, trunk: 0.4, solid: true },
    { key: 'mesquite', name: 'Mesquite', height: [3, 5], spread: 0.6, base: 0.25, trunk: 0.2 },
    { key: 'joshua', name: 'Joshua tree', height: [3, 6], spread: 0.35, base: 0.4, trunk: 0.25 },
  ],
}
// Island courses (Dec 10, Brendan): mostly smaller palms.
SPECIES[BiomeId.Islands] = [
  { key: 'palm', name: 'Palm', height: [8, 13], spread: 0.22, base: 0.72, trunk: 0.18 },
  { key: 'coconut', name: 'Coconut palm', height: [11, 17], spread: 0.2, base: 0.75, trunk: 0.2 },
  { key: 'seagrape', name: 'Sea grape', height: [5, 8], spread: 0.5, base: 0.15, trunk: 0.2 },
]

/** Trees this close to open ground (yards) keep punch-out room under them. */
export const PUNCH_EDGE = 8
/** The lowest canopy base an edge tree may have, yards (9 ft). */
export const PUNCH_BASE = 3
/** The narrowest gap between edge-tree trunks, yards. */
export const PUNCH_GAP = 3

/** Spacing of the planting grid per biome, yards (about a canopy across). */
const SPACING: Record<number, number> = {
  [BiomeId.Parkland]: 7, [BiomeId.Mountain]: 6, [BiomeId.Plains]: 8, [BiomeId.Tropical]: 7, [BiomeId.Islands]: 5, [BiomeId.Desert]: 9,
}

export interface PlacedTrees {
  trees: PlacedTree[]
  /** Cell index → the heights of the tree over it. */
  cells: Map<number, TreeAt>
}

const OPEN = new Set<number>([Surface.Tee, Surface.Fairway, Surface.Fringe, Surface.Green, Surface.Rough, Surface.DeepRough, Surface.Bunker])

/** Distance (yards, up to `max`) from each cell to the nearest open, playable cell. */
export function openDistance(grid: TerrainGrid, max: number): Float32Array {
  const W = grid.width
  const H = grid.height
  const d = new Float32Array(W * H).fill(max)
  const queue = new Int32Array(W * H)
  let head = 0
  let tail = 0
  for (let i = 0; i < W * H; i++)
    if (OPEN.has(grid.surface[i])) {
      d[i] = 0
      queue[tail++] = i
    }
  while (head < tail) {
    const i = queue[head++]
    const x = i % W
    const y = (i - x) / W
    const next = d[i] + 1
    if (next >= max) continue
    const visit = (j: number): void => {
      if (d[j] > next) {
        d[j] = next
        queue[tail++] = j
      }
    }
    if (x > 0) visit(i - 1)
    if (x < W - 1) visit(i + 1)
    if (y > 0) visit(i - W)
    if (y < H - 1) visit(i + W)
  }
  return d
}

/** Stand individual trees in the hole's tree areas. Pure: same seed, same grid → same trees. */
export function placeTrees(seed: number, biome: BiomeId, grid: TerrainGrid, amount: CourseAmount, spacing = 1, extra: readonly PlacedTree[] = []): PlacedTrees {
  const rng = new Rng(hashSeed(seed, 6600))
  const species = SPECIES[biome]
  const step = SPACING[biome] * (amount === CourseAmount.Less ? 1.25 : amount === CourseAmount.More ? 0.85 : 1) * spacing
  const W = grid.width
  const H = grid.height
  const edge = openDistance(grid, PUNCH_EDGE + 1)
  const trees: PlacedTree[] = []
  const edgeTrunks: PlacedTree[] = []
  const groveSeed = hashSeed(seed, 6601)
  const kindSeed = hashSeed(seed, 6602)
  for (let gy = 0; gy * step < H; gy++)
    for (let gx = 0; gx * step < W; gx++) {
      // Every draw happens for every grid point, planted or not, so the stream never shifts.
      const jx = rng.next()
      const jy = rng.next()
      const pick = rng.next()
      const size = rng.next()
      const x = (gx + 0.15 + 0.7 * jx) * step
      const y = (gy + 0.15 + 0.7 * jy) * step
      if (x >= W || y >= H) continue
      const i = Math.floor(y) * W + Math.floor(x)
      if (grid.surface[i] !== Surface.Trees) continue
      // Stands of one species with a few mixed in; groves of big old trees and patches of young ones.
      const kindNoise = (valueNoise2(x / 45, y / 45, kindSeed) + 1) / 2
      const k = Math.min(species.length - 1, Math.floor((pick < 0.75 ? kindNoise : pick) * species.length))
      const sp = species[k]
      const grove = (valueNoise2(x / 38, y / 38, groveSeed) + 1) / 2
      const t = Math.max(0, Math.min(1, 0.5 + 0.5 * (grove - 0.5) + (size - 0.5) * 0.6))
      const height = sp.height[0] + (sp.height[1] - sp.height[0]) * t
      const tree: PlacedTree = {
        center: { x, y },
        height,
        radius: sp.solid ? sp.trunk : height * sp.spread,
        species: sp.key,
        base: height * sp.base,
        trunk: sp.trunk,
      }
      if (edge[i] <= PUNCH_EDGE && !sp.solid) {
        tree.base = Math.max(tree.base!, PUNCH_BASE)
        if (edgeTrunks.some((o) => Math.hypot(o.center.x - x, o.center.y - y) < PUNCH_GAP + o.trunk! + tree.trunk!)) continue
        edgeTrunks.push(tree)
      }
      trees.push(tree)
    }
  // In-play feature trees stand wherever the generator put them (rough or fairway).
  for (const tree of extra) trees.push({ ...tree, center: { ...tree.center } })
  // Each tree-area cell takes the heights of the tree whose canopy covers it (the tallest if several);
  // a feature tree covers whatever ground it stands over.
  const cells = new Map<number, TreeAt>()
  for (const tree of trees) {
    const reach = tree.radius + 0.5
    const x0 = Math.max(0, Math.floor(tree.center.x - reach))
    const x1 = Math.min(W - 1, Math.floor(tree.center.x + reach))
    const y0 = Math.max(0, Math.floor(tree.center.y - reach))
    const y1 = Math.min(H - 1, Math.floor(tree.center.y + reach))
    for (let cy = y0; cy <= y1; cy++)
      for (let cx = x0; cx <= x1; cx++) {
        const i = cy * W + cx
        if (grid.surface[i] !== Surface.Trees && !tree.feature) continue
        if (Math.hypot(cx + 0.5 - tree.center.x, cy + 0.5 - tree.center.y) > reach) continue
        const have = cells.get(i)
        if (!have || have.top < tree.height) cells.set(i, { top: tree.height, base: tree.base! })
      }
  }
  return { trees, cells }
}
