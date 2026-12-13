/**
 * Graphics quality tiers for the Sim (Dec 10 2026, Brendan): Ultra, High, Medium, Low, Potato.
 * Saved in localStorage 'sas-sim-quality'. The labs in public/sim-labs read the same key
 * (sim-labs/quality.js holds their caps: tree/rock detail, forest size, grass, shadows, textures);
 * keep the two in step. Medium is the mid-range budget (about 1.5–2M triangles, under 500 draws).
 */
export type QualityTier = 'ultra' | 'high' | 'medium' | 'low' | 'potato'

export const QUALITY_KEY = 'sas-sim-quality'

export const QUALITY_TIERS: { id: QualityTier; name: string; blurb: string; pixelRatio: number; antialias: boolean }[] = [
  { id: 'ultra', name: 'Ultra', blurb: 'The best it can look: close-up trees and rocks with moss, wind and real shade. For a high-end graphics card.', pixelRatio: 2, antialias: true },
  { id: 'high', name: 'High', blurb: 'Lots of detail for a good gaming graphics card.', pixelRatio: 1.5, antialias: true },
  { id: 'medium', name: 'Medium', blurb: 'The everyday setting for most PCs, capped at 60 fps.', pixelRatio: 1.25, antialias: true },
  { id: 'low', name: 'Low', blurb: 'Fewer trees and rocks, short grass radius, small shadows.', pixelRatio: 1, antialias: false },
  { id: 'potato', name: 'Potato', blurb: 'Bare minimum: no shadows, no grass blades, 30 fps.', pixelRatio: 0.75, antialias: false },
]

/**
 * What the course build (SimScene) draws per tier: how many shapes of each species/rock type it
 * generates (the plan always picks from VARIANTS; fewer built shapes are reused), how far out edge
 * and feature trees are full detail / lite, impostor tile size, and whether deep woods get real
 * trees near the camera at all.
 */
export interface CourseArt {
  variants: number; full: number; lite: number; tile: number; woodsLite: boolean; density: number; branches: number; sub: number; rockDetail: number
  /** Ground (from the Ground lab): colour / normal texture size, blades per square yard and their
   *  radius round the camera (0 = no blades), terrain mesh spacing in yards. */
  groundTex: number; normalTex: number; blades: number; bladeRadius: number; step: number
  /** Medium and up: far-off trees are pictures lit by the scene's sun (relitImpostor.ts): `grid` x `grid`
   *  directions, `tile` pixels each. `trueDepth`: every pixel sits at its real depth, so trees and hills
   *  cut into each other properly (costs some speed). Without this, `tile` is the old flat cards' size. */
  relit?: { grid: number; tile: number; trueDepth: boolean }
  /** Medium and up: how tall a tree must look (percent of the view's height) to be full detail / lite,
   *  instead of the `full` and `lite` yards above (those still set the rocks). See treeLod.ts. */
  screen?: [number, number]
  /** Medium and up: trees sway in the day's wind (so the view redraws about 30 times a second up close). */
  wind?: boolean
  /** Ultra only: the close-up trees and rocks (45-60k triangles each, light through the leaves, moss,
   *  wind) for rocks within `dist` yards and
   *  the nearest `max` trees in view that look `near` percent of the view tall (feature trees: `feature`); and
   *  the sun's shadow map size. Front-row trees only: the woods behind stay lite. */
  hero?: { dist: number; max: number; near: number; feature: number; shadow: number }
}
export const COURSE_ART: Record<QualityTier, CourseArt> = {
  ultra: { variants: 10, full: 300, lite: 900, tile: 512, woodsLite: true, density: 2.5, branches: 40, sub: 10, rockDetail: 24, groundTex: 1024, normalTex: 512, blades: 100, bladeRadius: 40, step: 1, relit: { grid: 5, tile: 192, trueDepth: true }, wind: true, screen: [7.5, 3.2], hero: { dist: 110, max: 36, near: 14.5, feature: 6, shadow: 4096 } },
  high: { variants: 8, full: 120, lite: 450, tile: 384, woodsLite: true, density: 2, branches: 30, sub: 8, rockDetail: 18, groundTex: 1024, normalTex: 512, blades: 70, bladeRadius: 28, step: 1, relit: { grid: 5, tile: 192, trueDepth: false }, wind: true, screen: [18, 6] },
  medium: { variants: 6, full: 60, lite: 220, tile: 256, woodsLite: false, density: 1.5, branches: 20, sub: 6, rockDetail: 14, groundTex: 512, normalTex: 256, blades: 45, bladeRadius: 18, step: 2, relit: { grid: 5, tile: 128, trueDepth: false }, wind: true, screen: [36, 12] },
  low: { variants: 4, full: 25, lite: 110, tile: 192, woodsLite: false, density: 1.1, branches: 14, sub: 4, rockDetail: 10, groundTex: 512, normalTex: 256, blades: 20, bladeRadius: 10, step: 2 },
  potato: { variants: 2, full: 0, lite: 45, tile: 128, woodsLite: false, density: 0.7, branches: 10, sub: 3, rockDetail: 8, groundTex: 256, normalTex: 256, blades: 0, bladeRadius: 0, step: 3 },
}

export function getQuality(): QualityTier {
  const k = localStorage.getItem(QUALITY_KEY)
  return QUALITY_TIERS.some((t) => t.id === k) ? (k as QualityTier) : 'medium'
}

/** Steps down taken to stay smooth (frameBudget.ts), per tier, until the app closes or a quality is picked. */
export const eased: Partial<Record<QualityTier, number>> = {}

export function setQuality(t: QualityTier): void {
  delete eased[t]
  localStorage.setItem(QUALITY_KEY, t)
}

export function qualitySpec(t: QualityTier = getQuality()): (typeof QUALITY_TIERS)[number] {
  return QUALITY_TIERS.find((x) => x.id === t)!
}
