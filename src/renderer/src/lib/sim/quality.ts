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
