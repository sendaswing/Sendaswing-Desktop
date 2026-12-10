/**
 * The obstacle plan (Dec 10 2026, Brendan approved): the 2D layout decides WHAT goes WHERE, the
 * tree and rock generators decide what it LOOKS like.
 *
 * Every obstacle that matters for play already comes out of the layout (trees.ts stands each tree
 * with its species, height, canopy and trunk; rocks are the layout's rock blobs). This file adds
 * what the 3D build needs on top, all from the course code so every player gets the same course:
 *  - each tree's ROLE: a feature tree, an edge tree (the rows a ball can reach and play out of),
 *    deep woods, or scenery fill outside the hole (the last two are only ever drawn cheaply);
 *  - each tree's VARIANT: which of the course's few generated shapes of its species it uses;
 *  - each rock's TYPE (from the biome's rock types, long blobs get ledge-like types) and variant.
 * Variant SHAPES come from the layout seed, so a course has its own oaks, the same for everyone.
 * Nothing here changes the layout, the fingerprint or collision.
 */
import { hashSeed } from './noise'
import { openDistance } from './trees'
import { TerrainGrid } from './terrain'
import { BiomeId } from './types'
import type { Blob, PlacedTree } from './types'

export const TreeRole = { Woods: 0, Edge: 1, Feature: 2, Fill: 3 } as const
export type TreeRole = (typeof TreeRole)[keyof typeof TreeRole]

/** Every course has this many shapes of each tree species and rock type to pick from. */
export const VARIANTS = 10

/** Trees within this many yards of open ground are edge trees (the rest is deep woods). */
export const EDGE_DEPTH = 12

/** Rock types per biome (keys of the rock generator's presets); long ones first in LONG_ROCKS. */
export const ROCK_TYPES: Record<number, string[]> = {
  [BiomeId.Parkland]: ['boulder', 'mossy', 'field', 'cluster', 'ledge'],
  [BiomeId.Plains]: ['field', 'slab', 'ledge', 'cluster', 'boulder'],
  [BiomeId.Mountain]: ['alpine', 'crag', 'spire', 'scree', 'slab'],
  [BiomeId.Desert]: ['desertB', 'butte', 'hoodoo', 'sandLedge', 'rubble'],
  [BiomeId.Tropical]: ['lava', 'columns', 'beach', 'coastal'],
  [BiomeId.Islands]: ['lava', 'columns', 'beach', 'coastal'],
}
const LONG_ROCKS = new Set(['ledge', 'slab', 'crag', 'sandLedge', 'butte', 'columns', 'coastal'])

export interface TreePlan {
  role: Uint8Array
  variant: Uint8Array
}

const variantAt = (seed: number, x: number, y: number, salt: number): number =>
  hashSeed(seed, salt, Math.round(x * 4) >>> 0, Math.round(y * 4) >>> 0) % VARIANTS

/** Roles and variants for the hole's own trees. */
export function planTrees(trees: readonly PlacedTree[], grid: TerrainGrid, layoutSeed: number): TreePlan {
  const dist = openDistance(grid, EDGE_DEPTH + 1)
  const role = new Uint8Array(trees.length)
  const variant = new Uint8Array(trees.length)
  trees.forEach((t, k) => {
    const x = Math.max(0, Math.min(grid.width - 1, Math.round(t.center.x)))
    const y = Math.max(0, Math.min(grid.height - 1, Math.round(t.center.y)))
    role[k] = t.feature ? TreeRole.Feature : dist[y * grid.width + x] <= EDGE_DEPTH ? TreeRole.Edge : TreeRole.Woods
    variant[k] = variantAt(layoutSeed, t.center.x, t.center.y, 6901)
  })
  return { role, variant }
}

/** Scenery outside the hole: all fill, variants from the same seed. */
export function planFill(trees: readonly PlacedTree[], layoutSeed: number): TreePlan {
  return {
    role: new Uint8Array(trees.length).fill(TreeRole.Fill),
    variant: Uint8Array.from(trees, (t) => variantAt(layoutSeed, t.center.x, t.center.y, 6902)),
  }
}

export interface PlannedRock {
  type: string
  variant: number
  x: number
  y: number
  /** Half length and half width on the ground, yards; angle of the length, radians (grid xy). */
  ra: number
  rb: number
  angle: number
}

export function planRocks(rocks: readonly Blob[], biome: number, layoutSeed: number): PlannedRock[] {
  const types = ROCK_TYPES[biome] ?? ROCK_TYPES[BiomeId.Parkland]
  const long = types.filter((t) => LONG_ROCKS.has(t))
  const round = types.filter((t) => !LONG_ROCKS.has(t))
  return rocks.map((r) => {
    const h = hashSeed(layoutSeed, 6903, r.seed >>> 0)
    const ra = Math.max(r.ra, r.rb)
    const rb = Math.min(r.ra, r.rb)
    const pool = ra / Math.max(0.5, rb) >= 1.5 && long.length ? long : round.length ? round : types
    return {
      type: pool[h % pool.length],
      variant: (h >>> 8) % VARIANTS,
      x: r.center.x,
      y: r.center.y,
      ra,
      rb,
      angle: r.ra >= r.rb ? r.angle : r.angle + Math.PI / 2,
    }
  })
}
