/** Messages between the Sim tab and its course worker. */
import type { Vec2 } from '../../../../shared/course/geometry'
import type { SurroundRect } from '../../../../shared/course/surround'
import type { GenTuning } from '../../../../shared/course/tuning'
import type { Dogleg, PlayFeature } from '../../../../shared/course/types'

export type CourseRequest =
  | { id: number; kind: 'course'; code: string; tuning: GenTuning | null }
  | { id: number; kind: 'hole'; code: string; hole: number; aspect: number; tuning: GenTuning | null }

export interface CourseInfo {
  code: string
  name: string
  generation: number
  pars: number[]
  archetypes: string[]
  islandHole: number
  conditions: { name: string; stimp: number; greenFirmness: number; fairwayFirmness: number; fairwaySpeed: number; spinGrip: number }
}

export interface HoleView {
  code: string
  index: number
  number: number
  par: number
  yards: number
  biome: number
  generation: number
  archetype: string
  fairwayStyle: string
  island: boolean
  attempts: number
  fallback: boolean
  rejected: string[]
  ms: number
  width: number
  height: number
  surface: Uint8Array
  elevation: Float32Array
  /** Per tree: x, y, canopy radius, height, canopy base, species index (+ 10 for a feature tree). */
  trees: Float32Array
  species: string[]
  /** Obstacle plan (shared/course/obstaclePlan.ts): per tree, its role (TreeRole) and variant. */
  treeRole: Uint8Array
  treeVariant: Uint8Array
  /** Per rock: x, y, half length, half width, angle (radians, grid xy), variant. Types in rockTypes. */
  rocks: Float32Array
  rockTypes: string[]
  /** The course's layout seed: tree and rock shapes come from it, so every hole shares them and every player sees the same course. */
  courseSeed: number
  tee: Vec2
  teeDirection: Vec2
  pin: Vec2
  path: Vec2[]
  pinCandidates: Vec2[]
  doglegs: Dogleg[]
  features: PlayFeature[]
  notes: string[]
  elevationChange: number
  conditions: {
    stimp: number; windMph: number; windFromDeg: number; firmness: number; fairwaySpeed: number; spinGrip: number; grainDeg: number | null
    grassMm: number; roughMm: number; moisture: number; greenFirmness: number; fairwayFirmness: number
  }
  /** Screen-fill scenery round the hole (out of play). Hole coordinates + surround.hole.x/y = surround coordinates. */
  surround: {
    width: number
    height: number
    hole: SurroundRect
    surface: Uint8Array
    elevation: Float32Array
    /** Scenery trees, same layout as `trees`, in surround coordinates. */
    trees: Float32Array
    treeVariant: Uint8Array
  }
}

export type CourseResponse =
  | ({ id: number; kind: 'course' } & CourseInfo)
  | { id: number; kind: 'hole'; hole: HoleView }
  | { id: number; kind: 'error'; message: string }
