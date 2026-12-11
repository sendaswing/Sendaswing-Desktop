/** A generated hole and the options that make it (Hole.cs). */
import { getBiome } from './biomes'
import type { Vec2 } from './geometry'
import type { GreenShape } from './green'
import { lerp, clamp } from './jsmath'
import { hashSeed, valueNoise2 } from './noise'
import { cellIndex } from './terrain'
import type { TerrainGrid } from './terrain'
import { HoleArchetype, LATEST_GENERATION, Surface } from './types'
import type { BiomeId, Blob, Bunker, ConditionProfile, DesignSettings, Dogleg, HoleConditions, PlacedTree, PlayFeature, TreeAt, WaterFeature } from './types'
import type { GenTuning } from './tuning'

export interface Hole {
  /** The exact seed that rebuilds this hole with generateHole(). */
  seed: number
  biome: BiomeId
  par: number
  number: number
  name: string
  /** Scorecard yards: tee to green centre along the line of play. */
  yards: number
  /** Line of play, tee to green centre, grid yards. */
  path: Vec2[]
  doglegs: Dogleg[]
  tee: Vec2
  teeDirection: Vec2
  green: Blob
  greenFamily: number
  interiorSandRoll: boolean
  /** The green is the soft union of these lobes (the first is green itself). */
  greenLobes: Blob[]
  rocks: Blob[]
  generation: number
  greenShape: GreenShape
  pin: Vec2
  fairwayWidth: number
  /** Yards from the tee where the fairway begins (Infinity on a par 3). */
  fairwayStart: number
  bunkers: Bunker[]
  water: WaterFeature[]
  /** −1 OB left, +1 OB right, 0 none. */
  obSide: number
  conditions: HoleConditions
  /** Pin elevation minus tee elevation, feet. */
  elevationChange: number
  grid: TerrainGrid
  archetype: HoleArchetype
  island: boolean
  islandShape: string | null
  /** Valid pin positions; the pin is one of them. */
  pinCandidates: Vec2[]
  /** Mown collection areas just off the green. */
  collections: Blob[]
  /** How many of the rocks are shoreline rocks (the last ones). */
  shoreRocks: number
  /** Built by the safe fallback. */
  fallback: boolean
  notes: string[]
  placedTrees: PlacedTree[]
  /** Tree heights per cell for placed trees (null on generated holes). */
  treeHeights: Map<number, TreeAt> | null
  /** Generation 6: fairway style, in-play features (feature trees, groves, rocks, swamps, lakes, the hairpin corner). */
  fairwayStyle: string
  features: PlayFeature[]
}

export interface HoleOptions {
  biome: BiomeId
  par: number
  number: number
  /** 0 = latest (4); 5 = the design-menu generator (needs design). */
  generation: number
  conditions: ConditionProfile | null
  archetype: HoleArchetype
  island: boolean
  /** The known-playable fallback. */
  safe: boolean
  design: DesignSettings | null
  greenFamily: number
  interiorSandRoll: boolean
  /** Generation 6, internal: leave the trees out (the retry loop plants them once a layout passes). */
  noTrees?: boolean
  /** Generation 6: tuning numbers (DEFAULT_TUNING when left out). */
  tuning?: GenTuning
}

export function holeOptions(biome: BiomeId, par: number, number = 1, generation = 0): HoleOptions {
  return {
    biome, par, number, generation,
    conditions: null, archetype: HoleArchetype.Standard, island: false, safe: false, design: null, greenFamily: -1, interiorSandRoll: false,
  }
}

export const resolvedGeneration = (o: HoleOptions): number => (o.generation === 0 ? LATEST_GENERATION : o.generation)

/** The tree over a point (yards above the ground), or null (Flight.TreeOver). Heights vary tree to tree. */
export function treeOver(hole: Hole, p: Vec2): TreeAt | null {
  const i = cellIndex(hole.grid, p)
  if (i < 0) return null
  // Generation 6 feature trees stand over rough and fairway too.
  const placed = hole.treeHeights?.get(i)
  if (placed && hole.generation >= 6) return placed
  if (hole.grid.surface[i] !== Surface.Trees) return null
  if (placed) return placed
  // Generation 6: only real trees have a canopy; a tree-area cell outside every canopy is open above.
  if (hole.generation >= 6) return null
  const biome = getBiome(hole.biome)
  const h = hashSeed(hole.seed, 501, i) / 4294967296
  if (hole.generation >= 2) {
    // Mixed stands: groves of big old trees and patches of young ones.
    const grove = valueNoise2(p.x / 38, p.y / 38, hole.seed + 503)
    const t = clamp(0.5 + 0.42 * grove + (h - 0.5) * 0.6, 0, 1)
    const top = lerp(biome.treeHeight.min * 0.6, biome.treeHeight.max * 1.25, t)
    return { top, base: Math.min(biome.canopyBase, top * 0.25) }
  }
  return { top: biome.treeHeight.min + (biome.treeHeight.max - biome.treeHeight.min) * h, base: biome.canopyBase }
}
