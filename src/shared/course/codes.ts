/**
 * Course design settings and share codes (CourseDesign.cs): SAS1 = generation 5 (Birdies), SAS2 =
 * generation 6. No generator imports here, so any screen can make and read codes cheaply.
 */
import { hashSeed } from './noise'
import {
  BiomeId, CLEAN_GENERATION, CourseAmount, CourseCharacter, CourseIslands, CourseLength, CourseMode, CourseSetup, CourseTerrain, DESIGN_GENERATION,
} from './types'
import type { DesignSettings } from './types'

export const SAS1_PREFIX = 'SAS1-'
/** Generation 6 codes: layout seed + conditions seed + settings. */
export const SAS2_PREFIX = 'SAS2-'

/** Biomes the design menu offers (Tropical lives on as Islands). */
export const DESIGN_BIOMES: readonly BiomeId[] = [BiomeId.Parkland, BiomeId.Mountain, BiomeId.Plains, BiomeId.Islands, BiomeId.Desert]

export type DesignInput = Pick<DesignSettings, 'seed' | 'mode' | 'biome' | 'count'> & Partial<Omit<DesignSettings, 'seed' | 'mode' | 'biome' | 'count'>>

/** Settings that shape the layout (generation 6). Everything else in a design is the day's conditions. */
export const LAYOUT_SETTINGS = ['mode', 'biome', 'count', 'length', 'character', 'terrain', 'water', 'sand', 'trees', 'islands'] as const
/** Settings that are the day's conditions (generation 6): they never change the layout. */
export const CONDITION_SETTINGS = ['firmness', 'speed', 'wind', 'pins', 'grass', 'rough', 'moisture'] as const

/** Build validated design settings (the CourseDesign constructor). Throws on unsupported settings. */
export function makeDesign(input: DesignInput): DesignSettings {
  const mode = input.mode
  const d: DesignSettings = {
    generation: input.generation ?? CLEAN_GENERATION,
    seed: input.seed >>> 0,
    conditionsSeed: (input.conditionsSeed ?? 0) >>> 0,
    mode,
    biome: input.biome,
    count: input.count,
    length: input.length ?? CourseLength.Balanced,
    character: input.character ?? (mode === CourseMode.Championship ? CourseCharacter.Demanding : CourseCharacter.Balanced),
    terrain: input.terrain ?? CourseTerrain.Default,
    water: input.water ?? CourseAmount.Default,
    sand: input.sand ?? CourseAmount.Default,
    trees: input.trees ?? CourseAmount.Default,
    islands: input.islands ?? CourseIslands.Default,
    firmness: input.firmness ?? CourseSetup.Default,
    speed: input.speed ?? CourseSetup.Default,
    wind: input.wind ?? CourseSetup.Default,
    pins: input.pins ?? (mode === CourseMode.Championship ? CourseSetup.High : CourseSetup.Default),
    grass: input.grass ?? CourseSetup.Default,
    rough: input.rough ?? CourseSetup.Default,
    moisture: input.moisture ?? CourseSetup.Default,
  }
  const out = (v: number, max: number): boolean => !(Number.isInteger(v) && v >= 0 && v <= max)
  if (
    (d.generation !== DESIGN_GENERATION && d.generation !== CLEAN_GENERATION) ||
    (d.generation === DESIGN_GENERATION && d.conditionsSeed !== 0) ||
    (d.count !== 9 && d.count !== 18) || !DESIGN_BIOMES.includes(d.biome) ||
    out(d.mode, 2) || out(d.length, 2) || out(d.character, 3) || out(d.terrain, 3) || out(d.water, 3) || out(d.sand, 3) || out(d.trees, 3) ||
    out(d.islands, 2) || out(d.firmness, 2) || out(d.speed, 2) || out(d.wind, 2) || out(d.pins, 2) || out(d.grass, 2) || out(d.rough, 2) || out(d.moisture, 2)
  )
    throw new Error('Unsupported course design settings.')
  if (d.water === CourseAmount.None && (d.biome === BiomeId.Islands || d.islands === CourseIslands.Featured)) throw new Error('Islands require water.')
  if (d.biome === BiomeId.Islands && d.islands !== CourseIslands.Default) throw new Error('Islands courses always use island routing.')
  if (d.water === CourseAmount.None) d.islands = CourseIslands.Off
  return d
}

/** A random design biome for a seed (CourseDesign.ResolveRandom). */
export function resolveRandomBiome(seed: number, water: CourseAmount = CourseAmount.Default, islands: CourseIslands = CourseIslands.Default): BiomeId {
  const eligible = DESIGN_BIOMES.filter((b) => b !== BiomeId.Islands || (water !== CourseAmount.None && islands === CourseIslands.Default))
  return eligible[hashSeed(seed, 5101) % eligible.length]
}

export const designPar = (d: DesignSettings): number => d.count * (d.mode === CourseMode.ParThree ? 3 : 4)
export const modeName = (d: DesignSettings): string => (d.mode === CourseMode.ParThree ? 'Par 3' : d.mode === CourseMode.Championship ? 'Championship' : 'Normal')

const hex8 = (n: number): string => (n >>> 0).toString(16).toUpperCase().padStart(8, '0')

/** FNV-1a of a code's payload, 8 hex digits. */
export function codeChecksum(payload: string): string {
  let hash = 2166136261
  for (let i = 0; i < payload.length; i++) hash = Math.imul((hash ^ payload.charCodeAt(i)) >>> 0, 16777619) >>> 0
  return hex8(hash)
}

const settingDigits = (d: DesignSettings): string =>
  [d.mode, d.biome, d.count === 9 ? 0 : 1, d.length, d.character, d.terrain, d.water, d.sand, d.trees, d.islands, d.firmness, d.speed, d.wind, d.pins, d.grass, d.rough, d.moisture]
    .map((v) => String.fromCharCode(48 + v))
    .join('')

/**
 * The share code for a design: SAS1 (generation 5, Birdies) or SAS2 (generation 6: layout seed,
 * conditions seed, settings). A SAS2 code is the course key for records: change any condition and
 * it's a new code with its own records, while the layout stays the same.
 */
export function designCode(d: DesignSettings): string {
  if (d.generation === DESIGN_GENERATION) {
    const payload = hex8(d.seed) + settingDigits(d)
    return SAS1_PREFIX + payload + '-' + codeChecksum(payload)
  }
  const payload = hex8(d.seed) + hex8(d.conditionsSeed) + settingDigits(d)
  return SAS2_PREFIX + payload + '-' + codeChecksum(payload)
}

/** Generation 6: a key that's the same for every set of conditions on one layout (for "same course, other days"). */
export function layoutKey(d: DesignSettings): string {
  return 'L' + d.generation + '-' + hex8(d.seed) + settingDigits(d).substring(0, 10)
}

/** Read a SAS1 share code. Throws with a message a player can read. */
export function parseDesignCode(code: string): DesignSettings {
  code = (code ?? '').trim().toUpperCase()
  const v2 = code.startsWith(SAS2_PREFIX)
  if (!v2 && !code.startsWith(SAS1_PREFIX)) throw new Error('Unsupported course code. Enter a SAS1 or SAS2 course code.')
  const parts = code.split('-')
  const head = v2 ? 16 : 8
  if (parts.length !== 3 || parts[1].length !== head + 17 || parts[2] !== codeChecksum(parts[1]) || !/^[0-9A-F]+$/.test(parts[1].substring(0, head)))
    throw new Error('Damaged course code. Copy the full code and try again.')
  const seed = parseInt(parts[1].substring(0, 8), 16)
  const conditionsSeed = v2 ? parseInt(parts[1].substring(8, 16), 16) : 0
  const s = [...parts[1].substring(head)].map((c) => c.charCodeAt(0) - 48)
  if (s.some((v) => v < 0 || v > 9) || s[2] > 1) throw new Error('Invalid settings in course seed.')
  return makeDesign({
    generation: v2 ? CLEAN_GENERATION : DESIGN_GENERATION, conditionsSeed,
    seed, mode: s[0] as CourseMode, biome: s[1] as BiomeId, count: s[2] === 0 ? 9 : 18, length: s[3] as CourseLength, character: s[4] as CourseCharacter,
    terrain: s[5] as CourseTerrain, water: s[6] as CourseAmount, sand: s[7] as CourseAmount, trees: s[8] as CourseAmount, islands: s[9] as CourseIslands,
    firmness: s[10] as CourseSetup, speed: s[11] as CourseSetup, wind: s[12] as CourseSetup, pins: s[13] as CourseSetup, grass: s[14] as CourseSetup,
    rough: s[15] as CourseSetup, moisture: s[16] as CourseSetup,
  })
}
