/**
 * Course design settings and SAS1 share codes (CourseDesign.cs), and the course builder
 * (CourseBuilder.cs): pars, archetypes, and the retry loop that keeps only holes the
 * validation bot passes.
 */
import { getBiome } from './biomes'
import { rollConditions } from './conditions'
import { generateHole } from './generator'
import { holeOptions, resolvedGeneration } from './hole'
import type { Hole, HoleOptions } from './hole'
import { clamp } from './jsmath'
import { hashSeed } from './noise'
import { Rng } from './rng'
import {
  BiomeId, CourseAmount, CourseCharacter, CourseIslands, CourseLength, CourseMode, CourseSetup, CourseTerrain, DESIGN_GENERATION, HoleArchetype, adjust,
} from './types'
import type { ConditionProfile, DesignSettings } from './types'
import { landingUsable, validateHole } from './validate'
import type { Validation } from './validate'

export const SAS1_PREFIX = 'SAS1-'

/** Biomes the design menu offers (Tropical lives on as Islands). */
export const DESIGN_BIOMES: readonly BiomeId[] = [BiomeId.Parkland, BiomeId.Mountain, BiomeId.Plains, BiomeId.Islands, BiomeId.Desert]

export type DesignInput = Pick<DesignSettings, 'seed' | 'mode' | 'biome' | 'count'> & Partial<Omit<DesignSettings, 'seed' | 'mode' | 'biome' | 'count'>>

/** Build validated design settings (the CourseDesign constructor). Throws on unsupported settings. */
export function makeDesign(input: DesignInput): DesignSettings {
  const mode = input.mode
  const d: DesignSettings = {
    seed: input.seed >>> 0,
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

function checksum(payload: string): string {
  let hash = 2166136261
  for (let i = 0; i < payload.length; i++) hash = Math.imul((hash ^ payload.charCodeAt(i)) >>> 0, 16777619) >>> 0
  return hex8(hash)
}

/** The SAS1 share code for a design. */
export function designCode(d: DesignSettings): string {
  const settings = [
    d.mode, d.biome, d.count === 9 ? 0 : 1, d.length, d.character, d.terrain, d.water, d.sand, d.trees, d.islands, d.firmness, d.speed, d.wind, d.pins, d.grass, d.rough, d.moisture,
  ]
  const payload = hex8(d.seed) + settings.map((v) => String.fromCharCode(48 + v)).join('')
  return SAS1_PREFIX + payload + '-' + checksum(payload)
}

/** Read a SAS1 share code. Throws with a message a player can read. */
export function parseDesignCode(code: string): DesignSettings {
  code = (code ?? '').trim().toUpperCase()
  if (!code.startsWith(SAS1_PREFIX)) throw new Error('Unsupported course seed version. Enter a SAS1 course seed.')
  const parts = code.split('-')
  if (parts.length !== 3 || parts[1].length !== 25 || parts[2] !== checksum(parts[1]) || !/^[0-9A-F]{8}$/.test(parts[1].substring(0, 8)))
    throw new Error('Damaged course seed. Copy the full code and try again.')
  const seed = parseInt(parts[1].substring(0, 8), 16)
  const s = [...parts[1].substring(8)].map((c) => c.charCodeAt(0) - 48)
  if (s.some((v) => v < 0 || v > 9) || s[2] > 1) throw new Error('Invalid settings in course seed.')
  return makeDesign({
    seed, mode: s[0] as CourseMode, biome: s[1] as BiomeId, count: s[2] === 0 ? 9 : 18, length: s[3] as CourseLength, character: s[4] as CourseCharacter,
    terrain: s[5] as CourseTerrain, water: s[6] as CourseAmount, sand: s[7] as CourseAmount, trees: s[8] as CourseAmount, islands: s[9] as CourseIslands,
    firmness: s[10] as CourseSetup, speed: s[11] as CourseSetup, wind: s[12] as CourseSetup, pins: s[13] as CourseSetup, grass: s[14] as CourseSetup,
    rough: s[15] as CourseSetup, moisture: s[16] as CourseSetup,
  })
}

/** The round's conditions for a design: rolled from the seed, then the setup knobs. */
export function designConditions(d: DesignSettings): ConditionProfile {
  const profile = rollConditions(d.seed, d.biome)
  const moisture = adjust(d.moisture, 0.08)
  const firmness = adjust(d.firmness, 0.13) - moisture
  profile.greenFirmness = clamp(profile.greenFirmness + firmness, 0.15, 0.97)
  profile.fairwayFirmness = clamp(profile.fairwayFirmness + firmness, 0.15, 0.97)
  profile.stimp += adjust(d.speed, 1) - moisture * 3
  profile.fairwaySpeed *= 1 - adjust(d.grass, 0.14) - moisture
  profile.spinGrip *= 1 + moisture
  profile.roughResistance = 1 + adjust(d.rough, 0.25)
  return profile
}

// ============================================================ course builder

export interface GeneratedHole {
  hole: Hole
  validation: Validation
  /** Candidates generated before one passed (1 = first try). */
  attempts: number
  rejected: string[]
  /** Built by the known-playable fallback. */
  fallback: boolean
}

/** Attempts before the known-playable fallback takes over. */
export const FALLBACK_AFTER = 30

export function generateValidHole(seed: number, options: HoleOptions, maxAttempts = 40): GeneratedHole {
  const rejected: string[] = []
  let last: GeneratedHole | null = null
  const v3 = resolvedGeneration(options) >= 3
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const opt: HoleOptions = { ...options }
    if (v3 && attempt >= FALLBACK_AFTER) {
      opt.safe = true
      opt.island = false
      opt.archetype = HoleArchetype.Standard
    }
    const hole = generateHole(hashSeed(seed, attempt), opt)
    const validation = validateHole(hole)
    last = { hole, validation, attempts: attempt + 1, rejected, fallback: opt.safe }
    if (validation.ok && options.design?.mode === CourseMode.Championship && !opt.safe && !hole.island) {
      if (hole.pinCandidates.length < 4) validation.reasons.push('championship green needs four positions')
      if (hole.par > 3 && landingUsable(hole).usable < 0.8) validation.reasons.push('championship landing area needs four usable lines')
      validation.ok = validation.reasons.length === 0
    }
    if (validation.ok) return last
    rejected.push(...validation.reasons)
  }
  return last!
}

const ARCHETYPE_WEIGHTS: Record<number, [HoleArchetype[], number[]]> = {
  3: [[HoleArchetype.Standard, HoleArchetype.OpenRunning, HoleArchetype.ForcedCarry, HoleArchetype.Elevated], [0.45, 0.2, 0.2, 0.15]],
  4: [
    [HoleArchetype.Standard, HoleArchetype.OpenRunning, HoleArchetype.DoglegShortcut, HoleArchetype.ShortStrategic, HoleArchetype.ForcedCarry, HoleArchetype.Elevated],
    [0.35, 0.15, 0.2, 0.12, 0.08, 0.1],
  ],
  5: [[HoleArchetype.Standard, HoleArchetype.ThreeShot, HoleArchetype.DoglegShortcut, HoleArchetype.ForcedCarry, HoleArchetype.OpenRunning], [0.35, 0.3, 0.15, 0.1, 0.1]],
}

/** An archetype per hole: no archetype twice in a row; the front nine doesn't depend on the back. */
export function archetypes(seed: number, pars: readonly number[], character: CourseCharacter = CourseCharacter.Balanced): HoleArchetype[] {
  const output: HoleArchetype[] = []
  let rng: Rng | null = null
  for (let i = 0; i < pars.length; i++) {
    if (i === 0) rng = new Rng(hashSeed(seed, 7200))
    if (i === 9) rng = new Rng(hashSeed(seed, 7218))
    const [kinds, base] = ARCHETYPE_WEIGHTS[pars[i] === 3 ? 3 : pars[i] === 4 ? 4 : 5]
    const weights = [...base]
    for (let k = 0; k < kinds.length; k++) {
      if (character === CourseCharacter.OpenRunning && kinds[k] === HoleArchetype.OpenRunning) weights[k] *= 4
      if (character === CourseCharacter.Strategic && (kinds[k] === HoleArchetype.DoglegShortcut || kinds[k] === HoleArchetype.ShortStrategic)) weights[k] *= 3
      if (character === CourseCharacter.Demanding && (kinds[k] === HoleArchetype.Elevated || kinds[k] === HoleArchetype.ForcedCarry || kinds[k] === HoleArchetype.ThreeShot))
        weights[k] *= 3
    }
    let pick: HoleArchetype = HoleArchetype.Standard
    for (let tries = 0; tries < 8; tries++) {
      let total = 0
      for (const w of weights) total += w
      let r = rng!.next() * total
      let k = 0
      while (k < kinds.length - 1 && (r -= weights[k]) > 0) k++
      pick = kinds[k]
      const repeat = i > 0 && output[i - 1] === pick && pick !== HoleArchetype.Standard
      const threeStandard = pick === HoleArchetype.Standard && i > 1 && output[i - 1] === pick && output[i - 2] === pick
      if (!repeat && !threeStandard) break
    }
    output.push(pick)
  }
  return output
}

/** Two par 3s, five par 4s, two par 5s = 36. No par 3 to start, no back-to-back par 3s. */
export function nineHolePars(seed: number): number[] {
  const rng = new Rng(hashSeed(seed, 9))
  const pars = [3, 3, 4, 4, 4, 4, 4, 5, 5]
  for (let tries = 0; tries < 200; tries++) {
    for (let i = pars.length - 1; i > 0; i--) {
      const j = rng.int(0, i)
      const t = pars[i]
      pars[i] = pars[j]
      pars[j] = t
    }
    let backToBack = false
    for (let i = 0; i < pars.length - 1; i++) if (pars[i] === 3 && pars[i + 1] === 3) backToBack = true
    if (pars[0] !== 3 && !backToBack) return pars
  }
  return [4, 5, 3, 4, 4, 3, 4, 5, 4]
}

/** A designed course whose holes are made on demand (CourseDesign.Plan). */
export interface CoursePlan {
  design: DesignSettings
  name: string
  pars: number[]
  archetypes: HoleArchetype[]
  conditions: ConditionProfile
  /** Index of the island-green hole, −1 for none. */
  islandHole: number
  /** The options and seed hole i (from 0) is generated with. */
  optionsFor(i: number): { seed: number; options: HoleOptions }
  /** Makes hole i. Pure: same result in any order. Throws if the hole can't be validated. */
  make(i: number): GeneratedHole
}

export function planCourse(d: DesignSettings): CoursePlan {
  const pars =
    d.mode === CourseMode.ParThree ? new Array<number>(d.count).fill(3) : [...nineHolePars(d.seed), ...(d.count === 18 ? nineHolePars(hashSeed(d.seed, 18)) : [])]
  const arch = archetypes(d.seed, pars, d.character)
  const islandRandom = new Rng(hashSeed(d.seed, 5102))
  const threes = pars.map((p, i) => (p === 3 ? i : -1)).filter((i) => i >= 0)
  const island =
    d.islands !== CourseIslands.Off && d.biome !== BiomeId.Islands && (d.islands === CourseIslands.Featured || islandRandom.next() < d.count / 45.0)
      ? threes[islandRandom.int(0, threes.length - 1)]
      : -1
  const profile = designConditions(d)
  const firstGreen = hashSeed(d.seed, 5104) % 6
  const greenStep = (hashSeed(d.seed, 5105) & 1) === 0 ? 1 : 5
  const optionsFor = (i: number): { seed: number; options: HoleOptions } => {
    const options = holeOptions(d.biome, pars[i], i + 1, DESIGN_GENERATION)
    options.design = d
    options.conditions = { ...profile }
    options.archetype = arch[i]
    options.island = i === island
    options.greenFamily = (firstGreen + i * greenStep) % 6
    options.interiorSandRoll = new Rng(hashSeed(d.seed, 5106, i)).next() < 0.01
    return { seed: hashSeed(hashSeed(d.seed, 5103), i), options }
  }
  return {
    design: d,
    name: getBiome(d.biome).name + ' ' + modeName(d),
    pars,
    archetypes: arch,
    conditions: profile,
    islandHole: island,
    optionsFor,
    make(i: number): GeneratedHole {
      const { seed, options } = optionsFor(i)
      const result = generateValidHole(seed, options)
      if (!result.validation.ok || (options.island && d.islands === CourseIslands.Featured && !result.hole.island))
        throw new Error(
          result.validation.ok
            ? `Hole ${i + 1} could not retain its featured island green. Try another seed.`
            : `Hole ${i + 1} could not be validated. ${[...new Set(result.validation.reasons)].slice(0, 3).join(', ')}`,
        )
      return result
    },
  }
}
