/**
 * Graphics quality tiers for the Sim (Dec 10 2026, Brendan): Ultra, High, Medium, Low, Potato.
 * Saved in localStorage 'sas-sim-quality'. The labs in public/sim-labs read the same key
 * (sim-labs/quality.js holds their caps: tree/rock detail, forest size, grass, shadows, textures);
 * keep the two in step. Medium is the mid-range budget (about 1.5–2M triangles, under 500 draws).
 */
export type QualityTier = 'ultra' | 'high' | 'medium' | 'low' | 'potato'

export const QUALITY_KEY = 'sas-sim-quality'

export const QUALITY_TIERS: { id: QualityTier; name: string; blurb: string; pixelRatio: number; antialias: boolean }[] = [
  { id: 'ultra', name: 'Ultra', blurb: 'No limits: big forests of full-detail trees. For a high-end graphics card.', pixelRatio: 2, antialias: true },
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
export interface CourseArt { variants: number; full: number; lite: number; tile: number; woodsLite: boolean; density: number; rockDetail: number }
export const COURSE_ART: Record<QualityTier, CourseArt> = {
  ultra: { variants: 10, full: 300, lite: 900, tile: 512, woodsLite: true, density: 2.5, rockDetail: 24 },
  high: { variants: 8, full: 120, lite: 450, tile: 384, woodsLite: true, density: 2, rockDetail: 18 },
  medium: { variants: 6, full: 60, lite: 220, tile: 256, woodsLite: false, density: 1.5, rockDetail: 14 },
  low: { variants: 4, full: 25, lite: 110, tile: 192, woodsLite: false, density: 1.1, rockDetail: 10 },
  potato: { variants: 2, full: 0, lite: 45, tile: 128, woodsLite: false, density: 0.7, rockDetail: 8 },
}

export function getQuality(): QualityTier {
  const k = localStorage.getItem(QUALITY_KEY)
  return QUALITY_TIERS.some((t) => t.id === k) ? (k as QualityTier) : 'medium'
}

export function setQuality(t: QualityTier): void {
  localStorage.setItem(QUALITY_KEY, t)
}

export function qualitySpec(t: QualityTier = getQuality()): (typeof QUALITY_TIERS)[number] {
  return QUALITY_TIERS.find((x) => x.id === t)!
}
