/** Biome presets: the knobs the hole generator turns (Biomes.cs). */
import { BiomeId, GreenStyle } from './types'

export interface Range {
  min: number
  max: number
}
const R = (min: number, max: number): Range => ({ min, max })

export interface Biome {
  id: BiomeId
  key: string
  name: string
  blurb: string
  yardsPar3: Range
  yardsPar4: Range
  yardsPar5: Range
  doglegPar4: number
  doglegPar5: number
  doglegPar5Second: number
  doglegAngle: Range
  fairwayWidth: Range
  fairwayStart: Range
  roughWidth: Range
  outerBand: Range
  treeDensity: number
  obChance: number
  greenRadius: Range
  greenStyle: GreenStyle
  greenTilt: Range
  greenPad: Range
  greensideBunkers: Range
  fairwayBunkers: Range
  bunkerRadius: Range
  potBunkers: boolean
  waterChance: number
  waterLateral: number
  waterGreenside: number
  waterCreek: number
  reliefFeet: number
  reliefScale: number
  teeToGreen: Range
  stimp: Range
  firmness: Range
  windMph: Range
  grain: boolean
  /** Tree tops above the ground, yards. */
  treeHeight: Range
  /** Canopy base above the ground, yards. */
  canopyBase: number
}

export const yardsFor = (b: Biome, par: number): Range => (par === 3 ? b.yardsPar3 : par === 4 ? b.yardsPar4 : b.yardsPar5)

const PARKLAND: Biome = {
  id: BiomeId.Parkland, key: 'parkland', name: 'Parkland',
  blurb: 'Northeast, Donald Ross. Shorter holes, tree-lined, crowned greens that shed balls into deep bunkers.',
  yardsPar3: R(135, 200), yardsPar4: R(320, 430), yardsPar5: R(500, 555),
  doglegPar4: 0.55, doglegPar5: 0.7, doglegPar5Second: 0.35,
  doglegAngle: R(14, 32), fairwayWidth: R(26, 34), fairwayStart: R(110, 150), roughWidth: R(8, 13), outerBand: R(22, 34),
  treeDensity: 0.85, obChance: 0.35, greenRadius: R(10, 13), greenStyle: GreenStyle.Crowned, greenTilt: R(1.2, 2.5), greenPad: R(2, 3.5),
  greensideBunkers: R(2, 4), fairwayBunkers: R(0, 2), bunkerRadius: R(3, 6), potBunkers: false,
  waterChance: 0.2, waterLateral: 0.4, waterGreenside: 0.3, waterCreek: 0.3,
  reliefFeet: 9, reliefScale: 90, teeToGreen: R(-14, 14), stimp: R(11, 12.5), firmness: R(0.55, 0.7), windMph: R(2, 12),
  grain: false, treeHeight: R(18, 26), canopyBase: 3.5,
}

const MOUNTAIN: Biome = {
  id: BiomeId.Mountain, key: 'mountain', name: 'Mountains',
  blurb: 'Big elevation changes, tight pine corridors, tiered greens, creeks crossing the line of play.',
  yardsPar3: R(150, 235), yardsPar4: R(350, 480), yardsPar5: R(520, 620),
  doglegPar4: 0.6, doglegPar5: 0.75, doglegPar5Second: 0.45,
  doglegAngle: R(16, 38), fairwayWidth: R(28, 38), fairwayStart: R(120, 170), roughWidth: R(6, 10), outerBand: R(20, 30),
  treeDensity: 0.95, obChance: 0.15, greenRadius: R(12, 15), greenStyle: GreenStyle.Tiered, greenTilt: R(1.2, 2.2), greenPad: R(1, 2),
  greensideBunkers: R(1, 3), fairwayBunkers: R(0, 2), bunkerRadius: R(3, 6), potBunkers: false,
  waterChance: 0.25, waterLateral: 0.2, waterGreenside: 0.15, waterCreek: 0.65,
  reliefFeet: 22, reliefScale: 120, teeToGreen: R(-60, 25), stimp: R(10, 11), firmness: R(0.5, 0.65), windMph: R(0, 10),
  grain: false, treeHeight: R(22, 32), canopyBase: 2.5,
}

const PLAINS: Biome = {
  id: BiomeId.Plains, key: 'plains', name: 'Plains',
  blurb: 'Wide open prairie. Long holes, wide fairways, native fescue, pot bunkers and wind.',
  yardsPar3: R(160, 240), yardsPar4: R(380, 495), yardsPar5: R(540, 620),
  doglegPar4: 0.35, doglegPar5: 0.55, doglegPar5Second: 0.25,
  doglegAngle: R(10, 25), fairwayWidth: R(40, 55), fairwayStart: R(130, 180), roughWidth: R(10, 16), outerBand: R(30, 45),
  treeDensity: 0.08, obChance: 0.1, greenRadius: R(14, 18), greenStyle: GreenStyle.Flat, greenTilt: R(1, 2.5), greenPad: R(0, 1),
  greensideBunkers: R(1, 3), fairwayBunkers: R(1, 4), bunkerRadius: R(2.5, 4.5), potBunkers: true,
  waterChance: 0.15, waterLateral: 0.6, waterGreenside: 0.2, waterCreek: 0.2,
  reliefFeet: 4, reliefScale: 140, teeToGreen: R(-6, 6), stimp: R(10, 11.5), firmness: R(0.7, 0.85), windMph: R(10, 25),
  grain: false, treeHeight: R(8, 14), canopyBase: 2.5,
}

const TROPICAL: Biome = {
  id: BiomeId.Tropical, key: 'tropical', name: 'Florida tropical',
  blurb: 'Flat, water everywhere, big sweeping bunkers, raised Bermuda greens with grain.',
  yardsPar3: R(140, 215), yardsPar4: R(350, 450), yardsPar5: R(510, 585),
  doglegPar4: 0.5, doglegPar5: 0.6, doglegPar5Second: 0.3,
  doglegAngle: R(12, 30), fairwayWidth: R(34, 44), fairwayStart: R(120, 160), roughWidth: R(8, 14), outerBand: R(24, 36),
  treeDensity: 0.4, obChance: 0.3, greenRadius: R(13, 17), greenStyle: GreenStyle.Crowned, greenTilt: R(1, 2), greenPad: R(2.5, 4),
  greensideBunkers: R(2, 4), fairwayBunkers: R(1, 3), bunkerRadius: R(4, 8), potBunkers: false,
  waterChance: 0.65, waterLateral: 0.55, waterGreenside: 0.35, waterCreek: 0.1,
  reliefFeet: 3, reliefScale: 120, teeToGreen: R(-4, 4), stimp: R(9.5, 10.5), firmness: R(0.45, 0.6), windMph: R(5, 18),
  grain: true, treeHeight: R(14, 22), canopyBase: 5,
}

const ISLANDS: Biome = {
  ...TROPICAL,
  id: BiomeId.Islands, key: 'islands', name: 'Islands',
  blurb: 'Separated landing islands and greens surrounded by water.',
}

const DESERT: Biome = {
  ...PLAINS,
  id: BiomeId.Desert, key: 'desert', name: 'Desert',
  blurb: 'Grassy landing corridors between rocky washes and sparse cactus.',
  treeDensity: 0.03, treeHeight: R(3, 6), canopyBase: 0, obChance: 0, waterChance: 0.08,
  reliefFeet: 9, reliefScale: 78, windMph: R(3, 18),
}

const BY_ID: readonly Biome[] = [PARKLAND, MOUNTAIN, PLAINS, TROPICAL, ISLANDS, DESERT]

/** The preset for a biome. Treat it as read-only: clone it ({ ...b }) before changing anything. */
export const getBiome = (id: BiomeId): Biome => BY_ID[id]

export function biomeFromKey(key: string): Biome {
  const b = BY_ID.find((x) => x.key === key)
  if (!b) throw new Error(`Unknown biome '${key}'`)
  return b
}
