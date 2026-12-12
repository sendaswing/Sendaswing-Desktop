/**
 * Grass and ground sliders for Test → Course (Dec 10 2026, Brendan: "in test mode, i want to be able
 * to include the grass selector or whatever sliders go into grass as well"). The same knobs as the
 * Ground lab, applied to the course 3D view by lib/sim/courseGround.ts. They are part of the course
 * code (courseCode.ts look.ground: only what differs from the defaults). Blade density and radius
 * are capped by the quality tier (COURSE_ART), which changes detail only.
 *
 * No three.js here, so the panel can use it without loading the 3D chunk.
 */
import type { Bag } from '../../../../shared/course/courseCode'
import { BIOME_TEXTURES } from './kit/groundBiomes'

export interface GroundSettings {
  /** Fairway pattern: 0 straight stripes, 1 diamonds, 2 checkerboard, 3 none. */
  pattern: number
  stripeW: number
  stripeK: number
  greenW: number
  /** Stripe strength on greens and tees. */
  greenK: number
  /** First cut of rough: same patterns as the fairway. */
  roughPattern: number
  roughW: number
  roughK: number
  blades: boolean
  density: number
  radius: number
  bladeScale: number
  sway: number
  sharp: number
  warp: number
  normalK: number
  bunkerDepth: number
  waterDepth: number
  /** Texture picked per surface slot (slot index → library id); missing = the biome's own. */
  textures: Record<number, string>
}

export const DEFAULT_GROUND: GroundSettings = {
  pattern: 0, stripeW: 6, stripeK: 0.16, greenW: 1.2, greenK: 0.16, roughPattern: 0, roughW: 3, roughK: 0.056, blades: true, density: 70, radius: 22, bladeScale: 1, sway: 0.6,
  sharp: 5, warp: 0.6, normalK: 1, bunkerDepth: 0.45, waterDepth: 1.4, textures: {},
}

export const PATTERNS = ['Stripes', 'Diamonds', 'Checkerboard', 'None']

/** Sections with a mowing pattern → the setting that holds it. */
export const PATTERN_OF: Record<string, 'pattern' | 'roughPattern'> = { Fairway: 'pattern', Rough: 'roughPattern' }

/** The ground's surface slots, in the lab's order (mask channel = index). */
export const GROUND_SLOTS = ['Fairway', 'Green', 'Fringe (collar)', 'Tee', 'Rough (first cut)', 'Deep rough / native', 'Bunker sand', 'Woods (under trees)', 'Rock', 'Out of bounds', 'Lake bed']

/** The generator's surface id for each slot (the kit's SLOTS), so a spot on a hole names its slot. */
export const SLOT_SURFACE = [2, 4, 3, 1, 5, 6, 7, 9, 10, 0, 8]

/** Library groups that suit each slot best, shown first in the texture tiles. */
export const SLOT_GROUPS: string[][] = [
  ['Turf grass', 'Old Birdies set'], ['Turf grass', 'Old Birdies set'], ['Turf grass', 'Old Birdies set'], ['Turf grass', 'Old Birdies set'],
  ['Turf grass', 'Wild grass'], ['Wild grass', 'Turf grass', 'Old Birdies set'], ['Sand'], ['Woods floor', 'Wild grass'],
  ['Desert and rock'], ['Wild grass', 'Desert and rock', 'Sand'], ['Lake bed', 'Sand'],
]

/** Course biome id → the Ground lab's biome preset (Tropical uses Islands). */
export const LAB_BIOME: Record<number, number> = { 0: 0, 1: 1, 2: 2, 3: 4, 4: 4, 5: 5 }
/** The biome's own texture per slot. */
export const biomeTextures = (biome: number): string[] => BIOME_TEXTURES[LAB_BIOME[biome] ?? 0] ?? BIOME_TEXTURES[0]
/** A texture's small picture (tools/sim-labs/bake_thumbs.py). */
export const textureThumb = (id: string): string => new URL(`sim-labs/ground/thumb/${id}.jpg`, document.baseURI).href

type NumKey = Exclude<keyof GroundSettings, 'blades' | 'textures' | 'pattern' | 'roughPattern'>
export interface GroundKnob {
  key: NumKey
  group: string
  label: string
  min: number
  max: number
  step: number
  unit: string
}

export const GROUND_KNOBS: readonly GroundKnob[] = [
  { key: 'stripeW', group: 'Fairway', label: 'Stripe width', min: 2, max: 12, step: 0.5, unit: 'yd' },
  { key: 'stripeK', group: 'Fairway', label: 'Stripe strength', min: 0, max: 0.4, step: 0.01, unit: '' },
  { key: 'roughW', group: 'Rough', label: 'Stripe width', min: 1, max: 12, step: 0.5, unit: 'yd' },
  { key: 'roughK', group: 'Rough', label: 'Stripe strength', min: 0, max: 0.4, step: 0.01, unit: '' },
  { key: 'greenW', group: 'Greens and tees', label: 'Green cut width', min: 0.5, max: 3, step: 0.1, unit: 'yd' },
  { key: 'greenK', group: 'Greens and tees', label: 'Stripe strength', min: 0, max: 0.4, step: 0.01, unit: '' },
  { key: 'density', group: 'Grass blades', label: 'Blades per square yard', min: 5, max: 150, step: 5, unit: '' },
  { key: 'radius', group: 'Grass blades', label: 'Draw radius', min: 8, max: 60, step: 1, unit: 'yd' },
  { key: 'bladeScale', group: 'Grass blades', label: 'Blade height', min: 0.3, max: 2.5, step: 0.05, unit: '×' },
  { key: 'sway', group: 'Grass blades', label: 'Sway at 10 mph', min: 0, max: 2, step: 0.05, unit: '' },
  { key: 'sharp', group: 'Edges and depth', label: 'Edge sharpness', min: 1.5, max: 12, step: 0.5, unit: '' },
  { key: 'warp', group: 'Edges and depth', label: 'Edge wobble', min: 0, max: 2, step: 0.05, unit: 'yd' },
  { key: 'normalK', group: 'Edges and depth', label: 'Surface bumps', min: 0, max: 2.5, step: 0.05, unit: '' },
  { key: 'bunkerDepth', group: 'Edges and depth', label: 'Bunker depth', min: 0, max: 1.2, step: 0.05, unit: 'yd' },
  { key: 'waterDepth', group: 'Edges and depth', label: 'Lake depth at the middle', min: 0, max: 3, step: 0.1, unit: 'yd' },
]

/**
 * Codes made before rough and greens had their own strength took both from the fairway's, so when a
 * code doesn't say, they still do: an old code keeps its exact look.
 */
const strengthsFrom = (stripeK: number): { roughK: number; greenK: number } => ({ roughK: Math.round(stripeK * 350) / 1000, greenK: stripeK })

/** Grass settings from a course code's look (only what differs from the defaults is in a code). */
export function groundFromBag(bag: Bag): GroundSettings {
  const g: GroundSettings = { ...DEFAULT_GROUND, textures: {} }
  for (const [k, v] of Object.entries(bag)) {
    if (/^tex\d+$/.test(k)) {
      if (typeof v === 'string' && v) g.textures[Number(k.slice(3))] = v
    } else if (k === 'blades') g.blades = v !== 0
    else if (k in DEFAULT_GROUND && typeof v === 'number') (g as unknown as Record<string, number>)[k] = v
  }
  const from = strengthsFrom(g.stripeK)
  if (!('roughK' in bag)) g.roughK = from.roughK
  if (!('greenK' in bag)) g.greenK = from.greenK
  return g
}

/** Grass settings for a course code: only what differs from the defaults. */
export function groundToBag(g: GroundSettings): Bag {
  const bag: Bag = {}
  const def = { ...DEFAULT_GROUND, ...strengthsFrom(g.stripeK) }
  for (const k of Object.keys(DEFAULT_GROUND) as (keyof GroundSettings)[]) {
    if (k === 'textures') continue
    const v = g[k]
    if (v !== def[k]) bag[k] = typeof v === 'boolean' ? (v ? 1 : 0) : (v as number)
  }
  for (const [i, id] of Object.entries(g.textures)) if (id) bag['tex' + i] = id
  return bag
}

export interface GroundTexture {
  id: string
  name: string
  group: string
  avg: string
}

let library: Promise<GroundTexture[]> | null = null
/** The Ground lab's texture list (sim-labs/ground/library.json). */
export function groundLibrary(): Promise<GroundTexture[]> {
  library ??= fetch(new URL('sim-labs/ground/library.json', document.baseURI).href).then((r) => r.json() as Promise<GroundTexture[]>)
  return library
}
