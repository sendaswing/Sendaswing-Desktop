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
  /** 0 straight stripes, 1 diamonds, 2 checkerboard, 3 none. */
  pattern: number
  stripeW: number
  stripeK: number
  greenW: number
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
  pattern: 0, stripeW: 6, stripeK: 0.16, greenW: 1.2, blades: true, density: 70, radius: 22, bladeScale: 1, sway: 0.6,
  sharp: 5, warp: 0.6, normalK: 1, bunkerDepth: 0.45, waterDepth: 1.4, textures: {},
}

export const PATTERNS = ['Straight stripes', 'Diamonds (cross cut)', 'Checkerboard', 'None']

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

type NumKey = Exclude<keyof GroundSettings, 'blades' | 'textures' | 'pattern'>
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
  { key: 'stripeW', group: 'Mowing', label: 'Fairway stripe width', min: 2, max: 12, step: 0.5, unit: 'yd' },
  { key: 'stripeK', group: 'Mowing', label: 'Stripe contrast', min: 0, max: 0.4, step: 0.01, unit: '' },
  { key: 'greenW', group: 'Mowing', label: 'Green cut width', min: 0.5, max: 3, step: 0.1, unit: 'yd' },
  { key: 'density', group: 'Grass blades', label: 'Blades per square yard', min: 5, max: 150, step: 5, unit: '' },
  { key: 'radius', group: 'Grass blades', label: 'Draw radius', min: 8, max: 60, step: 1, unit: 'yd' },
  { key: 'bladeScale', group: 'Grass blades', label: 'Height', min: 0.3, max: 2.5, step: 0.05, unit: '×' },
  { key: 'sway', group: 'Grass blades', label: 'Sway at 10 mph', min: 0, max: 2, step: 0.05, unit: '' },
  { key: 'sharp', group: 'Ground', label: 'Edge sharpness', min: 1.5, max: 12, step: 0.5, unit: '' },
  { key: 'warp', group: 'Ground', label: 'Edge wobble', min: 0, max: 2, step: 0.05, unit: 'yd' },
  { key: 'normalK', group: 'Ground', label: 'Normal map strength', min: 0, max: 2.5, step: 0.05, unit: '' },
  { key: 'bunkerDepth', group: 'Ground', label: 'Bunker depth', min: 0, max: 1.2, step: 0.05, unit: 'yd' },
  { key: 'waterDepth', group: 'Ground', label: 'Lake depth at the middle', min: 0, max: 3, step: 0.1, unit: 'yd' },
]

/** Grass settings from a course code's look (only what differs from the defaults is in a code). */
export function groundFromBag(bag: Bag): GroundSettings {
  const g: GroundSettings = { ...DEFAULT_GROUND, textures: {} }
  for (const [k, v] of Object.entries(bag)) {
    if (/^tex\d+$/.test(k)) {
      if (typeof v === 'string' && v) g.textures[Number(k.slice(3))] = v
    } else if (k === 'blades') g.blades = v !== 0
    else if (k in DEFAULT_GROUND && typeof v === 'number') (g as unknown as Record<string, number>)[k] = v
  }
  return g
}

/** Grass settings for a course code: only what differs from the defaults. */
export function groundToBag(g: GroundSettings): Bag {
  const bag: Bag = {}
  for (const k of Object.keys(DEFAULT_GROUND) as (keyof GroundSettings)[]) {
    if (k === 'textures') continue
    const v = g[k]
    if (v !== DEFAULT_GROUND[k]) bag[k] = typeof v === 'boolean' ? (v ? 1 : 0) : (v as number)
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
