/**
 * Course data types, ported from the Birdies engine (birdies-unity Engine/Course: Hole.cs,
 * Terrain.cs, Biomes.cs, CourseDesign.cs). Numeric enums keep the C# numbers, because the hole
 * fingerprint and the SAS1 share codes write them.
 */
import type { Vec2 } from './geometry'

/** Surface (lie) of a grid cell, stored as a byte. */
export const Surface = {
  OutOfBounds: 0,
  Tee: 1,
  Fairway: 2,
  Fringe: 3,
  Green: 4,
  Rough: 5,
  DeepRough: 6,
  Bunker: 7,
  Water: 8,
  Trees: 9,
  /** Boulders: playable, but a ball landing on one kicks away. */
  Rock: 10,
} as const
export type Surface = (typeof Surface)[keyof typeof Surface]
export const SURFACE_COUNT = 11

export const Penalty = { None: 0, Water: 1, Ob: 2 } as const
export type Penalty = (typeof Penalty)[keyof typeof Penalty]

export const BiomeId = { Parkland: 0, Mountain: 1, Plains: 2, Tropical: 3, Islands: 4, Desert: 5 } as const
export type BiomeId = (typeof BiomeId)[keyof typeof BiomeId]
export const BIOME_NAMES = ['Parkland', 'Mountain', 'Plains', 'Tropical', 'Islands', 'Desert'] as const

export const GreenStyle = { Crowned: 0, Tiered: 1, Flat: 2 } as const
export type GreenStyle = (typeof GreenStyle)[keyof typeof GreenStyle]

export const BunkerKind = { Greenside: 0, Fairway: 1, Pot: 2 } as const
export type BunkerKind = (typeof BunkerKind)[keyof typeof BunkerKind]
export const BUNKER_KIND_NAMES = ['Greenside', 'Fairway', 'Pot'] as const

export const WaterKind = { Pond: 0, Creek: 1 } as const
export type WaterKind = (typeof WaterKind)[keyof typeof WaterKind]

/** What golf decision a hole is built around (generation 3). */
export const HoleArchetype = {
  Standard: 0,
  OpenRunning: 1,
  ForcedCarry: 2,
  DoglegShortcut: 3,
  ShortStrategic: 4,
  ThreeShot: 5,
  Elevated: 6,
  Island: 7,
} as const
export type HoleArchetype = (typeof HoleArchetype)[keyof typeof HoleArchetype]
export const ARCHETYPE_NAMES = ['Standard', 'OpenRunning', 'ForcedCarry', 'DoglegShortcut', 'ShortStrategic', 'ThreeShot', 'Elevated', 'Island'] as const

export const PondPlacement = { None: 0, Lateral: 1, Greenside: 2, Front: 3 } as const
export type PondPlacement = (typeof PondPlacement)[keyof typeof PondPlacement]

/** Penalty area stakes: red = lateral relief, yellow = creeks across the line. */
export const Stakes = { Red: 0, Yellow: 1 } as const
export type Stakes = (typeof Stakes)[keyof typeof Stakes]

// ---- course design settings (generation 5, SAS1 codes)
export const CourseMode = { Normal: 0, ParThree: 1, Championship: 2 } as const
export type CourseMode = (typeof CourseMode)[keyof typeof CourseMode]
export const CourseLength = { Balanced: 0, Shorter: 1, Longer: 2 } as const
export type CourseLength = (typeof CourseLength)[keyof typeof CourseLength]
export const CourseCharacter = { Balanced: 0, OpenRunning: 1, Strategic: 2, Demanding: 3 } as const
export type CourseCharacter = (typeof CourseCharacter)[keyof typeof CourseCharacter]
export const CourseTerrain = { Default: 0, Gentle: 1, Rolling: 2, Dramatic: 3 } as const
export type CourseTerrain = (typeof CourseTerrain)[keyof typeof CourseTerrain]
export const CourseAmount = { Default: 0, Less: 1, More: 2, None: 3 } as const
export type CourseAmount = (typeof CourseAmount)[keyof typeof CourseAmount]
export const CourseSetup = { Default: 0, Low: 1, High: 2 } as const
export type CourseSetup = (typeof CourseSetup)[keyof typeof CourseSetup]
export const CourseIslands = { Default: 0, Off: 1, Featured: 2 } as const
export type CourseIslands = (typeof CourseIslands)[keyof typeof CourseIslands]

/** The design-menu generator's number (SAS1 codes, Birdies' last generator, frozen). */
export const DESIGN_GENERATION = 5
/**
 * Sendaswing's own generator (SAS2 codes, Dec 2026): the layout comes only from the layout seed and
 * the layout settings; conditions (firmness, speeds, wind, grass, rough, moisture, pins) sit on top
 * and never change a yard of the course. Also more doglegs, corner shortcuts, real tree objects.
 */
export const CLEAN_GENERATION = 6
/** Generations built from design settings. */
export const isDesignGeneration = (g: number): boolean => g >= DESIGN_GENERATION
/** Latest generator when no design is given (generation 4). */
export const LATEST_GENERATION = 4

export interface DesignSettings {
  /** 5 = SAS1 (Birdies), 6 = SAS2 (layout and conditions apart). */
  generation: number
  /** The layout seed. */
  seed: number
  /** Generation 6: the conditions seed; 0 = the biome's default day. Not used by generation 5. */
  conditionsSeed: number
  mode: CourseMode
  biome: BiomeId
  count: number
  length: CourseLength
  character: CourseCharacter
  terrain: CourseTerrain
  water: CourseAmount
  sand: CourseAmount
  trees: CourseAmount
  islands: CourseIslands
  firmness: CourseSetup
  speed: CourseSetup
  wind: CourseSetup
  pins: CourseSetup
  grass: CourseSetup
  rough: CourseSetup
  moisture: CourseSetup
}

/** A setup knob as a ± amount (Low = −, High = +). */
export const adjust = (setting: CourseSetup, amount: number): number =>
  setting === CourseSetup.Low ? -amount : setting === CourseSetup.High ? amount : 0

/** An organic oval: bunkers, ponds, greens, rocks. Angle points along ra. */
export class Blob {
  center: Vec2 = { x: 0, y: 0 }
  ra = 0
  rb = 0
  angle = 0
  /** How lumpy the outline is (0 = clean ellipse). */
  wobble = 0
  /** Outline detail: 0 = soft lumps; above 0 (generation 4 rocks) craggier. */
  detail = 0
  seed = 0
  private cachedAngle = NaN
  private c = 0
  private s = 0

  constructor(init?: Partial<Pick<Blob, 'center' | 'ra' | 'rb' | 'angle' | 'wobble' | 'detail' | 'seed'>>) {
    if (init) Object.assign(this, init)
  }

  /** cos and sin of the angle, cached. */
  cosSin(): [number, number] {
    if (!(this.cachedAngle === this.angle)) {
      this.cachedAngle = this.angle
      this.c = Math.cos(this.angle)
      this.s = Math.sin(this.angle)
    }
    return [this.c, this.s]
  }
}

export class Bunker extends Blob {
  kind: BunkerKind = BunkerKind.Greenside
  /** Floor depth below the surrounding ground, feet. */
  depth = 0

  constructor(init?: Partial<Pick<Bunker, 'center' | 'ra' | 'rb' | 'angle' | 'wobble' | 'detail' | 'seed' | 'kind' | 'depth'>>) {
    super()
    if (init) Object.assign(this, init)
  }
}

export interface WaterFeature {
  kind: WaterKind
  stakes: Stakes
  placement: PondPlacement
  side: number
  blob: Blob | null
  /** Creeks: yards from the tee where it crosses. */
  at: number
  line: Vec2[] | null
  width: number
  /** Generation 6: a swamp (shallow water with reeds) rather than open water. */
  marsh?: boolean
}

export function waterFeature(init: Partial<WaterFeature>): WaterFeature {
  return { kind: WaterKind.Pond, stakes: Stakes.Red, placement: PondPlacement.None, side: 0, blob: null, at: 0, line: null, width: 0, ...init }
}

export interface Dogleg {
  /** Yards from the tee where the line of play turns. */
  at: number
  /** Degrees; + right, − left. */
  turn: number
}

/** The day's conditions for a round (rolled once per course). */
export interface ConditionProfile {
  name: string
  roll: number
  greenFirmness: number
  fairwayFirmness: number
  stimp: number
  fairwaySpeed: number
  spinGrip: number
  roughResistance: number
  preset: string
}

export interface HoleConditions {
  grassHeightMm: number
  roughHeightMm: number
  moisture: number
  stimp: number
  windMph: number
  /** Direction the wind blows FROM, degrees clockwise from the top of the map. */
  windFromDeg: number
  firmness: number
  /** Bermuda grain direction, degrees, or null. */
  grainDeg: number | null
  fairwaySpeed: number
  spinGrip: number
  profile: ConditionProfile | null
}

export interface PlacedTree {
  center: Vec2
  /** Top of the canopy above the ground, yards. */
  height: number
  /** Canopy radius, yards. */
  radius: number
  /** Generation 6: species key (ties the tree to its art), canopy base and trunk radius (yards). */
  species?: string
  base?: number
  trunk?: number
  /** Generation 6: an in-play feature tree (bigger than the woods around it). */
  feature?: boolean
}

/** Generation 6: something special on the hole, for the map, notes and art. */
export interface PlayFeature {
  kind: 'bigTree' | 'grove' | 'rocks' | 'swamp' | 'hairpinWater' | 'hairpinSand' | 'sideLake'
  center: Vec2
  radius: number
  species?: string
  height?: number
}

export interface TreeAt {
  top: number
  base: number
}
