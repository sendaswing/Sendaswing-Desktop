/** Messages between the Sim tab and its course worker. */
import type { Vec2 } from '../../../../shared/course/geometry'
import type { Dogleg } from '../../../../shared/course/types'

export type CourseRequest = { id: number; kind: 'course'; code: string } | { id: number; kind: 'hole'; code: string; hole: number }

export interface CourseInfo {
  code: string
  name: string
  generation: number
  pars: number[]
  archetypes: string[]
  islandHole: number
  conditions: { name: string; stimp: number; greenFirmness: number; fairwayFirmness: number }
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
  island: boolean
  attempts: number
  fallback: boolean
  ms: number
  width: number
  height: number
  surface: Uint8Array
  elevation: Float32Array
  /** Per tree: x, y, canopy radius, height, canopy base, species index. */
  trees: Float32Array
  species: string[]
  tee: Vec2
  pin: Vec2
  path: Vec2[]
  pinCandidates: Vec2[]
  doglegs: Dogleg[]
  notes: string[]
  elevationChange: number
  conditions: { stimp: number; windMph: number; windFromDeg: number; firmness: number }
}

export type CourseResponse =
  | ({ id: number; kind: 'course' } & CourseInfo)
  | { id: number; kind: 'hole'; hole: HoleView }
  | { id: number; kind: 'error'; message: string }
