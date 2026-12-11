/**
 * Generation 6 tuning: every number Brendan can move in the Sim tab's tuning panel. Course codes
 * assume DEFAULT_TUNING; a hole made with other numbers is a preview ("custom tuning") until the
 * numbers are settled and written back here. Change a default = every SAS2 course changes, so do
 * that only while generation 6 is still being tuned (before SAS2 codes are shared).
 */
export interface GenTuning {
  /** Dogleg chance = the biome's own chance × this. */
  doglegScale: number
  /** Double dogleg chance on par 5s of 500 yd or more (once the hole has a dogleg). */
  doubleDoglegPar5: number
  /** Double dogleg chance on par 4s of 420 yd or more (once the hole has a dogleg). */
  doubleDoglegPar4: number
  /** Chance per par 4/5 of a near-90° dogleg with a risk-reward corner (1 in 36 ≈ one per two rounds). */
  hairpinChance: number
  /** Share of hairpin corners that are water (the rest are a bunker complex). */
  hairpinWater: number
  /** Chance of a bunker on the inside of an ordinary dogleg corner. */
  cornerBunker: number
  /** Fairway styles (weights): classic rolling width, landing zones, target fairways in rough, wide open. */
  styleClassic: number
  styleLanding: number
  styleTarget: number
  styleWide: number
  /** Width of a landing zone, yards (smallest and largest). */
  landingMin: number
  landingMax: number
  /** Width of the fairway between landing zones on a landing-zone hole, yards. */
  neckMin: number
  neckMax: number
  /** Chance of a lake running alongside the hole (× the biome's water amount). */
  sideLake: number
  /** In-play features per hole on average (feature trees, groves, rock formations, swamps). */
  featuresPerHole: number
  /** Feature kinds (weights). Swamps only where the biome has them. */
  featureBigTree: number
  featureGrove: number
  featureRocks: number
  featureSwamp: number
  /** Feature tree size × the biome's tallest tree. */
  bigTreeScale: number
  /** Tree spacing × the biome's own (smaller = denser woods). */
  treeSpacing: number
  /** Islands: landing island width, yards (smallest and largest). */
  islandWidthMin: number
  islandWidthMax: number
  /** Islands: chance a long par 5 offers a big safe island or a small shortcut island by the green. */
  islandShortcut: number
  /** Islands: small islets round each hole, on average. */
  isletsPerHole: number
  /** Islands: how much higher the tee box sits, feet. */
  islandTeeLift: number
  /** Islands: share of the scattered islands that are big enough to play to. */
  sideIslandShare: number
  /** Islands: sandy waste areas in the island rough (0 = none). */
  sandyAreas: number
  /** Islands: share of the shoreline that is beach (0 = none). */
  beachAmount: number
  /** Islands: palm clumps on the island edges and islets (0 = none). */
  palmAmount: number
  /** Fairway width × this, every style (Dec 10 2026, design menu). */
  fairwayWidth: number
  /** Green size × this (Dec 10 2026, design menu). */
  greenSize: number
}

export const DEFAULT_TUNING: GenTuning = {
  doglegScale: 0.85,
  doubleDoglegPar5: 0.35,
  doubleDoglegPar4: 0.12,
  hairpinChance: 1 / 36,
  hairpinWater: 0.6,
  cornerBunker: 0.35,
  styleClassic: 0.35,
  styleLanding: 0.3,
  styleTarget: 0.15,
  styleWide: 0.2,
  landingMin: 52,
  landingMax: 74,
  neckMin: 18,
  neckMax: 28,
  sideLake: 0.12,
  featuresPerHole: 0.9,
  featureBigTree: 0.4,
  featureGrove: 0.2,
  featureRocks: 0.25,
  featureSwamp: 0.15,
  bigTreeScale: 1.6,
  treeSpacing: 1,
  islandWidthMin: 24,
  islandWidthMax: 64,
  islandShortcut: 0.6,
  isletsPerHole: 9,
  sideIslandShare: 0.5,
  sandyAreas: 0.5,
  islandTeeLift: 14,
  beachAmount: 0.65,
  palmAmount: 0.5,
  fairwayWidth: 1,
  greenSize: 1,
}

export interface TuningKnob {
  key: keyof GenTuning
  group: string
  label: string
  min: number
  max: number
  step: number
}

/** What the tuning panel shows, in order. */
export const TUNING_KNOBS: readonly TuningKnob[] = [
  { key: 'fairwayWidth', group: 'Hole shape', label: 'Fairway width (×)', min: 0.5, max: 1.8, step: 0.05 },
  { key: 'greenSize', group: 'Hole shape', label: 'Green size (×)', min: 0.6, max: 1.6, step: 0.05 },
  { key: 'doglegScale', group: 'Doglegs', label: 'Dogleg amount (× biome)', min: 0, max: 2, step: 0.05 },
  { key: 'doubleDoglegPar5', group: 'Doglegs', label: 'Double dogleg, long par 5', min: 0, max: 1, step: 0.01 },
  { key: 'doubleDoglegPar4', group: 'Doglegs', label: 'Double dogleg, long par 4', min: 0, max: 1, step: 0.01 },
  { key: 'hairpinChance', group: 'Doglegs', label: 'Near-90° dogleg chance per hole', min: 0, max: 0.5, step: 0.005 },
  { key: 'hairpinWater', group: 'Doglegs', label: 'Near-90° corner is water (else sand)', min: 0, max: 1, step: 0.05 },
  { key: 'cornerBunker', group: 'Doglegs', label: 'Bunker in a dogleg corner', min: 0, max: 1, step: 0.05 },
  { key: 'styleClassic', group: 'Fairway shapes', label: 'Classic rolling width', min: 0, max: 1, step: 0.05 },
  { key: 'styleLanding', group: 'Fairway shapes', label: 'Landing zones (wide, then narrow)', min: 0, max: 1, step: 0.05 },
  { key: 'styleTarget', group: 'Fairway shapes', label: 'Target fairways in rough', min: 0, max: 1, step: 0.05 },
  { key: 'styleWide', group: 'Fairway shapes', label: 'Wide open', min: 0, max: 1, step: 0.05 },
  { key: 'landingMin', group: 'Fairway shapes', label: 'Landing zone width, min (yd)', min: 25, max: 90, step: 1 },
  { key: 'landingMax', group: 'Fairway shapes', label: 'Landing zone width, max (yd)', min: 25, max: 90, step: 1 },
  { key: 'neckMin', group: 'Fairway shapes', label: 'Narrow neck, min (yd)', min: 8, max: 40, step: 1 },
  { key: 'neckMax', group: 'Fairway shapes', label: 'Narrow neck, max (yd)', min: 8, max: 40, step: 1 },
  { key: 'sideLake', group: 'Water', label: 'Lake along the hole', min: 0, max: 1, step: 0.01 },
  { key: 'featuresPerHole', group: 'In-play features', label: 'Features per hole', min: 0, max: 4, step: 0.1 },
  { key: 'featureBigTree', group: 'In-play features', label: 'Feature tree', min: 0, max: 1, step: 0.05 },
  { key: 'featureGrove', group: 'In-play features', label: 'Grove (tree island)', min: 0, max: 1, step: 0.05 },
  { key: 'featureRocks', group: 'In-play features', label: 'Rock formation', min: 0, max: 1, step: 0.05 },
  { key: 'featureSwamp', group: 'In-play features', label: 'Swamp', min: 0, max: 1, step: 0.05 },
  { key: 'bigTreeScale', group: 'In-play features', label: 'Feature tree size', min: 1, max: 2.5, step: 0.05 },
  { key: 'treeSpacing', group: 'Trees', label: 'Tree spacing (× biome)', min: 0.6, max: 2, step: 0.05 },
  { key: 'islandWidthMin', group: 'Islands', label: 'Landing island width, min (yd)', min: 16, max: 90, step: 1 },
  { key: 'islandWidthMax', group: 'Islands', label: 'Landing island width, max (yd)', min: 16, max: 90, step: 1 },
  { key: 'islandShortcut', group: 'Islands', label: 'Par 5 safe island or shortcut island', min: 0, max: 1, step: 0.05 },
  { key: 'isletsPerHole', group: 'Islands', label: 'Scattered islands per hole', min: 0, max: 20, step: 1 },
  { key: 'sideIslandShare', group: 'Islands', label: 'Share of them big enough to play', min: 0, max: 1, step: 0.05 },
  { key: 'sandyAreas', group: 'Islands', label: 'Sandy waste areas', min: 0, max: 1, step: 0.05 },
  { key: 'islandTeeLift', group: 'Islands', label: 'Raised tee (ft)', min: 0, max: 30, step: 1 },
  { key: 'beachAmount', group: 'Islands', label: 'Beaches', min: 0, max: 1, step: 0.05 },
  { key: 'palmAmount', group: 'Islands', label: 'Palm clumps', min: 0, max: 1, step: 0.05 },
]

export const isDefaultTuning = (t: GenTuning): boolean => (Object.keys(DEFAULT_TUNING) as (keyof GenTuning)[]).every((k) => t[k] === DEFAULT_TUNING[k])

/** Only the numbers that differ from the defaults (what a course code carries). */
export function tuningDiff(t: Partial<GenTuning>): Partial<GenTuning> {
  const out: Partial<GenTuning> = {}
  for (const k of Object.keys(DEFAULT_TUNING) as (keyof GenTuning)[]) {
    const v = t[k]
    if (typeof v === 'number' && Number.isFinite(v) && Math.abs(v - DEFAULT_TUNING[k]) > 1e-9) out[k] = v
  }
  return out
}

/** The defaults with a code's tuning laid on top. */
export const withTuning = (t: Partial<GenTuning> | undefined): GenTuning => ({ ...DEFAULT_TUNING, ...tuningDiff(t ?? {}) })
