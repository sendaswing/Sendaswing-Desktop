/** The day's playing conditions for a round (Conditions.cs). */
import type { Range } from './biomes'
import { csRound } from './jsmath'
import { hashSeed } from './noise'
import { Rng } from './rng'
import { SURFACE_INFO } from './terrain'
import { BiomeId, Surface } from './types'
import type { ConditionProfile } from './types'

interface Band {
  upTo: number
  name: string
  firm: number
  speed: number
  grip: number
}

/** Condition d20: 1–4 soft, 5–13 normal, 14–18 firm, 19–20 very firm. */
const TABLE: readonly Band[] = [
  { upTo: 4, name: 'Soft', firm: -0.2, speed: 0.88, grip: 1.08 },
  { upTo: 13, name: 'Normal', firm: 0, speed: 1, grip: 1 },
  { upTo: 18, name: 'Firm', firm: 0.15, speed: 1.06, grip: 0.95 },
  { upTo: 20, name: 'Very firm', firm: 0.26, speed: 1.12, grip: 0.9 },
]

interface BiomeConditions {
  greenFirmness: number
  fairwayFirmness: number
  fairwaySpeed: number
  spinGrip: number
  stimp: Range
  neverSoft: boolean
  preset: string
}

function forBiome(id: BiomeId): BiomeConditions {
  const base = { fairwaySpeed: 1, spinGrip: 1, neverSoft: false, preset: '' }
  switch (id) {
    case BiomeId.Mountain:
      return { ...base, greenFirmness: 0.58, fairwayFirmness: 0.52, stimp: { min: 10, max: 11.5 } }
    case BiomeId.Plains:
      return { ...base, greenFirmness: 0.72, fairwayFirmness: 0.8, fairwaySpeed: 1.3, stimp: { min: 12.5, max: 14 }, neverSoft: true, preset: 'Super-fast prairie' }
    case BiomeId.Islands:
    case BiomeId.Tropical:
      return { ...base, greenFirmness: 0.5, fairwayFirmness: 0.48, fairwaySpeed: 0.92, stimp: { min: 9.5, max: 10.5 }, spinGrip: 1.05 }
    default:
      return { ...base, greenFirmness: 0.62, fairwayFirmness: 0.56, stimp: { min: 11, max: 12.5 } }
  }
}

const clamp01 = (v: number): number => Math.max(0.15, Math.min(0.97, v))

/** The round's conditions for a course seed and biome (its own random stream). */
export function rollConditions(courseSeed: number, biome: BiomeId): ConditionProfile {
  const rng = new Rng(hashSeed(courseSeed, 7001))
  const b = forBiome(biome)
  const d20 = rng.int(1, 20)
  let band = TABLE[TABLE.length - 1]
  for (const row of TABLE)
    if (d20 <= row.upTo) {
      band = row
      break
    }
  if (b.neverSoft && band.firm < 0) band = TABLE[1]
  const stimp = b.stimp.min + (b.stimp.max - b.stimp.min) * rng.next()
  return {
    name: band.name,
    roll: d20,
    greenFirmness: clamp01(b.greenFirmness + band.firm),
    fairwayFirmness: clamp01(b.fairwayFirmness + band.firm),
    fairwaySpeed: b.fairwaySpeed * band.speed,
    spinGrip: b.spinGrip * band.grip,
    stimp: csRound(stimp * 2) / 2,
    roughResistance: 1,
    preset: b.preset,
  }
}

/** Firmness of a cell for roll-out. */
export function cellFirmness(c: ConditionProfile, s: Surface): number {
  switch (s) {
    case Surface.Green:
      return c.greenFirmness
    case Surface.Fringe:
      return c.greenFirmness * 0.92
    case Surface.Fairway:
      return c.fairwayFirmness
    case Surface.Tee:
      return c.fairwayFirmness * 0.95
    case Surface.Rough:
    case Surface.DeepRough:
      return (c.fairwayFirmness / (0.9 * c.roughResistance)) * SURFACE_INFO[s].firmness
    default:
      return (c.fairwayFirmness / 0.9) * SURFACE_INFO[s].firmness
  }
}

export const describeFirmness = (f: number): string => (f >= 0.82 ? 'very firm' : f >= 0.68 ? 'firm' : f >= 0.45 ? 'normal' : 'soft')


/** Generation 6: the biome's default day (a Normal day, mid green speed). Layouts are built and checked on this. */
export function defaultConditions(biome: BiomeId): ConditionProfile {
  const b = forBiome(biome)
  return {
    name: 'Normal',
    roll: 0,
    greenFirmness: clamp01(b.greenFirmness),
    fairwayFirmness: clamp01(b.fairwayFirmness),
    fairwaySpeed: b.fairwaySpeed,
    spinGrip: b.spinGrip,
    stimp: csRound((b.stimp.min + b.stimp.max)) / 2,
    roughResistance: 1,
    preset: b.preset,
  }
}

/** Generation 6: the fastest green this biome rolls (the layout check holds greens to it). */
export const fastestStimp = (biome: BiomeId): number => forBiome(biome).stimp.max
