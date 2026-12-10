/** Hole fingerprints (CourseIdentity.cs): the same hash the Birdies engine wrote for every hole. */
import { getBiome } from './biomes'
import type { Hole } from './hole'
import { treeOver } from './hole'
import { csRound } from './jsmath'
import { worldHash } from './sha256'
import { Surface } from './types'

const SIMULATOR_MATERIALS_VERSION = 'sim-materials-2-provisional'
const GRASS_CONDITIONS_VERSION = 'grass-response-1-provisional'

export function holeFingerprint(hole: Hole): string {
  return worldHash((w) => {
    const num = (value: number): void => w.int64(csRound(value * 100000))
    const point = (p: { x: number; y: number }): void => {
      num(p.x)
      num(p.y)
    }
    w.int32(1)
    w.string(SIMULATOR_MATERIALS_VERSION)
    w.string(GRASS_CONDITIONS_VERSION)
    w.int32(hole.generation)
    w.int32(hole.biome)
    w.int32(hole.par)
    w.int32(hole.yards)
    point(hole.tee)
    point(hole.teeDirection)
    point(hole.pin)
    const g = hole.grid
    w.int32(g.width)
    w.int32(g.height)
    w.int32(g.cellYards)
    for (let i = 0; i < g.length; i++) {
      w.byte(g.surface[i])
      w.byte(g.feature[i])
      num(g.elevation[i])
      num(g.firmness[i])
      if (g.surface[i] === Surface.Trees) {
        const centre = { x: ((i % g.width) + 0.5) * g.cellYards, y: (Math.floor(i / g.width) + 0.5) * g.cellYards }
        const tree = treeOver(hole, centre) ?? { top: 0, base: 0 }
        num(tree.base)
        num(tree.top)
      }
    }
    const c = hole.conditions
    num(c.stimp)
    num(c.windMph)
    num(c.windFromDeg)
    num(c.grainDeg ?? -1)
    num(c.firmness)
    num(c.fairwaySpeed)
    num(c.spinGrip)
    num(c.grassHeightMm)
    num(c.roughHeightMm)
    num(c.moisture)
    const biome = getBiome(hole.biome)
    num(biome.canopyBase)
    num(biome.treeHeight.min)
    num(biome.treeHeight.max)
    w.int32(hole.water.length)
    for (const hazard of hole.water) w.int32(hazard.stakes)
    w.int32(hole.placedTrees.length)
    for (const tree of hole.placedTrees) {
      point(tree.center)
      num(tree.radius)
      num(tree.height)
      // Generation 6 trees carry their species, canopy base and trunk too.
      if (hole.generation >= 6) {
        w.string(tree.species ?? '')
        num(tree.base ?? 0)
        num(tree.trunk ?? 0)
      }
    }
    // Generation 6: which pin the day uses is a condition, so it's part of the key.
    if (hole.generation >= 6) point(hole.pin)
  })
}
