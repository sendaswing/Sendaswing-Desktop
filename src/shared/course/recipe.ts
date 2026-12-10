/**
 * Saved courses (CourseRecipe.cs): a list of hole recipes plus the day's conditions. Generating
 * is a pure function of (seed, options), so a few hundred bytes rebuild every cell of a course.
 * Stored as plain "key value" text (see parseRecipe). The course editor's "edit" lines are not
 * ported yet: a file with edits is refused rather than built wrong.
 */
import { getBiome } from './biomes'
import { rollConditions } from './conditions'
import { applyConditions, designConditions, parseDesignCode } from './design'
import { generateHole } from './generator'
import { holeOptions } from './hole'
import type { Hole, HoleOptions } from './hole'
import { holeFingerprint } from './identity'
import { csRound } from './jsmath'
import { ARCHETYPE_NAMES, BiomeId, CLEAN_GENERATION, DESIGN_GENERATION, HoleArchetype, LATEST_GENERATION } from './types'
import type { ConditionProfile, DesignSettings } from './types'

export const RECIPE_FORMAT = 1

export interface HoleRecipe {
  number: number
  par: number
  /** The exact generator seed: generateHole(seed, options) rebuilds the hole. */
  seed: number
  archetype: HoleArchetype
  island: boolean
  safe: boolean
  /** Index into the hole's pin candidates; −1 = the generator's pin. */
  pin: number
  handicap: number
  name: string
  note: string
  /** Ground hash when saved (0 = not recorded); see groundFingerprint. */
  fingerprint: number
  attempts: number
  greenFamily: number
  interiorSandRoll: boolean
  playableHash: string
  yards: number
  source: string
}

export interface CourseRecipe {
  id: string
  name: string
  club: string
  location: string
  blurb: string
  career: number
  biome: BiomeId
  design: DesignSettings | null
  generation: number
  conditionsSeed: number
  conditions: ConditionProfile | null
  holes: HoleRecipe[]
}

export const recipePar = (r: CourseRecipe): number => r.holes.reduce((s, h) => s + h.par, 0)
export const recipeYards = (r: CourseRecipe): number => r.holes.reduce((s, h) => s + h.yards, 0)

export const resolveRecipeConditions = (r: CourseRecipe): ConditionProfile =>
  r.conditions
    ? { ...r.conditions }
    : r.design !== null && r.generation >= CLEAN_GENERATION
      ? designConditions(r.design)
      : rollConditions(r.conditionsSeed, r.biome)

export function recipeOptions(r: CourseRecipe, h: HoleRecipe, profile: ConditionProfile): HoleOptions {
  const o = holeOptions(r.biome, h.par, h.number, r.generation)
  o.conditions = profile
  o.design = r.design
  o.greenFamily = h.greenFamily
  o.interiorSandRoll = h.interiorSandRoll
  o.archetype = h.archetype
  o.island = h.island
  o.safe = h.safe
  return o
}

/** One saved hole as the generator makes it, with the saved pin spot. */
export function buildRecipeHole(r: CourseRecipe, index: number, profile: ConditionProfile = resolveRecipeConditions(r)): Hole {
  const h = r.holes[index]
  const hole = generateHole(h.seed, recipeOptions(r, h, profile))
  if (r.design !== null && r.generation >= CLEAN_GENERATION) applyConditions(hole, r.design, profile, h.number - 1)
  hole.number = h.number
  hole.name = h.name
  if (h.pin >= 0 && h.pin < hole.pinCandidates.length) hole.pin = hole.pinCandidates[h.pin]
  return hole
}

/** Hash of a hole's ground: size, par, yards, every cell's surface + penalty area, elevation to a quarter foot. */
export function groundFingerprint(h: Hole): number {
  let f = 2166136261
  const mix = (v: number): void => {
    f = Math.imul((f ^ v) >>> 0, 16777619) >>> 0
  }
  const g = h.grid
  mix(g.width)
  mix(g.height)
  mix(h.par)
  mix(h.yards)
  for (let i = 0; i < g.length; i++) {
    mix(g.surface[i] | ((g.feature[i] + 1) << 8))
    mix(csRound(g.elevation[i] * 4) | 0)
  }
  return f === 0 ? 1 : f
}

/** True when the rebuilt ground no longer matches what was saved (the generator changed). */
export const recipeDrifted = (h: HoleRecipe, hole: Hole): boolean =>
  (h.fingerprint !== 0 && h.fingerprint !== groundFingerprint(hole)) || (h.playableHash !== '' && h.playableHash !== holeFingerprint(hole))

const yes = (v: string): boolean => v === '1' || /^(yes|true)$/i.test(v)

function int(v: string): number {
  if (!/^[+-]?\d+$/.test(v)) throw new Error(`'${v}' is not a whole number`)
  return parseInt(v, 10)
}

function uint(v: string): number {
  const n = int(v)
  if (n < 0 || n > 0xffffffff) throw new Error(`'${v}' is out of range`)
  return n
}

function num(v: string): number {
  const n = Number(v)
  if (v.trim() === '' || !Number.isFinite(n)) throw new Error(`'${v}' is not a number`)
  return n
}

const ALL_BIOMES: BiomeId[] = [BiomeId.Parkland, BiomeId.Mountain, BiomeId.Plains, BiomeId.Tropical, BiomeId.Islands, BiomeId.Desert]
const BIOME_ENUM_NAMES = ['Parkland', 'Mountain', 'Plains', 'Tropical', 'Islands', 'Desert']

function parseBiome(v: string): BiomeId {
  if (/^\d+$/.test(v) && Number(v) < ALL_BIOMES.length) return Number(v) as BiomeId
  const lower = v.toLowerCase()
  for (const id of ALL_BIOMES) {
    const b = getBiome(id)
    if (b.key.toLowerCase() === lower || b.name.toLowerCase() === lower || BIOME_ENUM_NAMES[id].toLowerCase() === lower) return id
  }
  throw new Error(`unknown biome '${v}'`)
}

function parseArchetype(v: string): HoleArchetype {
  const i = ARCHETYPE_NAMES.findIndex((n) => n.toLowerCase() === v.toLowerCase())
  if (i < 0) {
    if (/^\d+$/.test(v)) return Number(v) as HoleArchetype
    throw new Error(`unknown archetype '${v}'`)
  }
  return i as HoleArchetype
}

function newHole(n: number): HoleRecipe {
  return {
    number: n, par: 0, seed: 0, archetype: HoleArchetype.Standard, island: false, safe: false, pin: -1, handicap: 0, name: '', note: '',
    fingerprint: 0, attempts: 0, greenFamily: -1, interiorSandRoll: false, playableHash: '', yards: 0, source: '',
  }
}

/** Read a course file. Throws with the line that's wrong. */
export function parseRecipe(text: string): CourseRecipe {
  const r: CourseRecipe = {
    id: '', name: '', club: '', location: '', blurb: '', career: 0, biome: BiomeId.Parkland, design: null, generation: LATEST_GENERATION,
    conditionsSeed: 0, conditions: null, holes: [],
  }
  let hole: HoleRecipe | null = null
  const overrides = new Map<string, string>()
  let lineNo = 0
  for (const raw of (text ?? '').split('\n')) {
    lineNo++
    const line = raw.trim()
    if (line.length === 0 || line.startsWith('#')) continue
    const sp = line.search(/[ \t]/)
    const key = (sp < 0 ? line : line.substring(0, sp)).toLowerCase()
    const val = sp < 0 ? '' : line.substring(sp + 1).trim()
    try {
      if (key === 'hole') {
        hole = newHole(int(val))
        r.holes.push(hole)
        continue
      }
      if (hole !== null) {
        switch (key) {
          case 'name': hole.name = val; break
          case 'par': hole.par = int(val); break
          case 'yards': hole.yards = int(val); break
          case 'handicap': hole.handicap = int(val); break
          case 'seed': hole.seed = uint(val); break
          case 'archetype': hole.archetype = parseArchetype(val); break
          case 'island': hole.island = yes(val); break
          case 'safe': hole.safe = yes(val); break
          case 'pin': hole.pin = int(val); break
          case 'note': hole.note = val; break
          case 'fingerprint':
            if (!/^[0-9a-fA-F]{1,8}$/.test(val)) throw new Error(`'${val}' is not a fingerprint`)
            hole.fingerprint = parseInt(val, 16) >>> 0
            break
          case 'interior_sand_roll': hole.interiorSandRoll = yes(val); break
          case 'green_family': hole.greenFamily = int(val); break
          case 'attempts': hole.attempts = int(val); break
          case 'playable_hash': hole.playableHash = val; break
          case 'source': hole.source = val; break
          case 'edit': throw new Error('course editor changes are not supported yet')
          default: throw new Error(`unknown hole key '${key}'`)
        }
        continue
      }
      switch (key) {
        case 'format':
          if (int(val) > RECIPE_FORMAT) throw new Error(`course file format ${val} is newer than this app (${RECIPE_FORMAT})`)
          break
        case 'id': r.id = val; break
        case 'name': r.name = val; break
        case 'club': r.club = val; break
        case 'location': r.location = val; break
        case 'blurb': r.blurb = val; break
        case 'career': r.career = int(val); break
        case 'biome': r.biome = parseBiome(val); break
        case 'design': r.design = parseDesignCode(val); break
        case 'generation': r.generation = int(val); break
        case 'conditions_seed': r.conditionsSeed = uint(val); break
        case 'conditions': case 'green_firmness': case 'fairway_firmness': case 'stimp': case 'fairway_speed': case 'spin_grip': case 'rough_resistance': case 'preset':
          overrides.set(key, val)
          break
        default: throw new Error(`unknown course key '${key}'`)
      }
    } catch (e) {
      throw new Error(`line ${lineNo} ("${line}"): ${(e as Error).message}`)
    }
  }
  if (r.generation <= 0) r.generation = LATEST_GENERATION
  if (
    r.generation > CLEAN_GENERATION ||
    (r.design === null && (r.generation >= DESIGN_GENERATION || r.biome === BiomeId.Islands || r.biome === BiomeId.Desert)) ||
    (r.design !== null && (r.generation !== r.design.generation || r.design.biome !== r.biome))
  )
    throw new Error('Unsupported course generator or mismatched design.')
  if (overrides.size > 0) {
    const c = rollConditions(r.conditionsSeed, r.biome)
    for (const [k, v] of overrides) {
      switch (k) {
        case 'conditions': c.name = v; break
        case 'green_firmness': c.greenFirmness = num(v); break
        case 'fairway_firmness': c.fairwayFirmness = num(v); break
        case 'stimp': c.stimp = num(v); break
        case 'fairway_speed': c.fairwaySpeed = num(v); break
        case 'rough_resistance': c.roughResistance = num(v); break
        case 'spin_grip': c.spinGrip = num(v); break
        case 'preset': c.preset = v; break
      }
    }
    r.conditions = c
  }
  if (!r.id) throw new Error('course file has no id')
  if (r.holes.length === 0) throw new Error(`course '${r.id}' has no holes`)
  for (const h of r.holes) {
    if (h.greenFamily < -1 || h.greenFamily > 5) throw new Error('Unsupported green family.')
    if (h.par < 3 || h.par > 5) throw new Error(`course '${r.id}' hole ${h.number}: par must be 3, 4 or 5`)
  }
  return r
}
