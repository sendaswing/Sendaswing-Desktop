/**
 * Grass and ground sliders for Test → Course (Dec 10 2026, Brendan: "in test mode, i want to be able
 * to include the grass selector or whatever sliders go into grass as well"). The same knobs as the
 * Ground lab, applied to the course 3D view by lib/sim/courseGround.ts. Saved in localStorage
 * `sas-sim-ground`. Blade density and radius are capped by the quality tier (COURSE_ART).
 *
 * No three.js here, so the panel can use it without loading the 3D chunk.
 */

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
export const GROUND_SLOTS = ['Fairway', 'Green', 'Fringe (collar)', 'Tee', 'Rough (first cut)', 'Deep rough / native', 'Bunker sand', 'Under trees', 'Rock', 'Out of bounds', 'Lake bed']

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

export const GROUND_KEY = 'sas-sim-ground'

export function loadGround(): GroundSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(GROUND_KEY) ?? 'null') as Partial<GroundSettings> | null
    return { ...DEFAULT_GROUND, ...(saved ?? {}), textures: { ...(saved?.textures ?? {}) } }
  } catch {
    return { ...DEFAULT_GROUND, textures: {} }
  }
}

export function saveGround(g: GroundSettings): void {
  localStorage.setItem(GROUND_KEY, JSON.stringify(g))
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
