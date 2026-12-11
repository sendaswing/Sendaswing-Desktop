/**
 * Course conditions and the course builder (CourseDesign.cs; the codes live in codes.ts)
 * (CourseBuilder.cs): pars, archetypes, and the retry loop that keeps only holes the
 * validation bot passes.
 */
import { getBiome } from './biomes'
import { cellFirmness, defaultConditions, rollConditions } from './conditions'
import { generateHole, plantTrees } from './generator'
import { holeOptions, resolvedGeneration } from './hole'
import type { Hole, HoleOptions } from './hole'
import { clamp, jsRound } from './jsmath'
import { distance } from './geometry'
import { rangeOf } from './shapes'
import { hashSeed } from './noise'
import { Rng } from './rng'
import {
  BiomeId, CLEAN_GENERATION, Surface, CourseCharacter, CourseIslands, CourseMode, CourseSetup, DESIGN_GENERATION, HoleArchetype, adjust,
} from './types'
import type { ConditionProfile, DesignSettings } from './types'
import { landingUsable, validateHole } from './validate'
import type { Validation } from './validate'
import type { GenTuning } from './tuning'
import { modeName } from './codes'

export * from './codes'


/** The round's conditions for a design: rolled from the seed, then the setup knobs. */
export function designConditions(d: DesignSettings): ConditionProfile {
  // Generation 5 rolls the day from the layout seed; generation 6 from its own conditions seed (0 = the default day).
  const profile =
    d.generation === DESIGN_GENERATION ? rollConditions(d.seed, d.biome) : d.conditionsSeed === 0 ? defaultConditions(d.biome) : rollConditions(d.conditionsSeed, d.biome)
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
    // Generation 6 plants its trees only on the layout that passes (the validator doesn't read them).
    if (opt.generation >= CLEAN_GENERATION) opt.noTrees = true
    const hole = generateHole(hashSeed(seed, attempt), opt)
    const validation = validateHole(hole)
    last = { hole, validation, attempts: attempt + 1, rejected, fallback: opt.safe }
    if (validation.ok && options.design?.mode === CourseMode.Championship && !opt.safe && !hole.island) {
      if (hole.pinCandidates.length < 4) validation.reasons.push('championship green needs four positions')
      if (hole.par > 3 && landingUsable(hole).usable < 0.8) validation.reasons.push('championship landing area needs four usable lines')
      validation.ok = validation.reasons.length === 0
    }
    if (validation.ok) {
      if (opt.noTrees) plantTrees(hole, opt.design!, opt.tuning)
      return last
    }
    rejected.push(...validation.reasons)
  }
  if (last!.hole.generation >= CLEAN_GENERATION) plantTrees(last!.hole, options.design!, options.tuning)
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

/** tuning: generation 6 preview numbers (the Sim tab's tuning panel); course codes use DEFAULT_TUNING. */
export function planCourse(d: DesignSettings, tuning?: GenTuning): CoursePlan {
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
    const options = holeOptions(d.biome, pars[i], i + 1, d.generation)
    options.design = d
    if (tuning && d.generation >= CLEAN_GENERATION) options.tuning = tuning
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
      if (d.generation >= CLEAN_GENERATION) applyConditions(result.hole, d, profile, i)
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

/**
 * Generation 6: put the day's conditions on a finished layout. Only the conditions change: the
 * cells' firmness, green speed, wind, grain, grass and the pin the day uses (from the layout's own
 * pin spots). Wind and grain per hole come from the layout seed + the conditions seed.
 */
export function applyConditions(hole: Hole, d: DesignSettings, profile: ConditionProfile, index: number): void {
  const biome = getBiome(d.biome)
  const rng = new Rng(hashSeed(d.seed, d.conditionsSeed, 6100, index))
  const grid = hole.grid
  for (let i = 0; i < grid.length; i++) grid.firmness[i] = cellFirmness(profile, grid.surface[i] as Surface)
  const c = hole.conditions
  c.profile = { ...profile }
  c.stimp = profile.stimp
  c.firmness = jsRound((profile.fairwayFirmness / 0.9) * 100) / 100
  c.fairwaySpeed = profile.fairwaySpeed
  c.spinGrip = profile.spinGrip
  c.windMph = Math.max(0, jsRound(rangeOf(rng, biome.windMph)) + adjust(d.wind, 5))
  c.windFromDeg = rng.int(0, 359)
  const grain = rng.int(0, 359)
  c.grainDeg = biome.grain ? grain : null
  c.grassHeightMm = 12 + adjust(d.grass, 5)
  c.roughHeightMm = 50 + adjust(d.rough, 18)
  c.moisture = 0.25 + adjust(d.moisture, 0.2)
  if (d.pins !== CourseSetup.Default && hole.pinCandidates.length > 0) {
    const dir = d.pins === CourseSetup.Low ? 1 : -1
    let best = hole.pinCandidates[0]
    for (const p of hole.pinCandidates) if (distance(p, hole.green.center) * dir < distance(best, hole.green.center) * dir) best = p
    hole.pin = best
  }
}
