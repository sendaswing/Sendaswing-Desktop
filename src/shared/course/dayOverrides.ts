/**
 * Day sliders (Dec 10 2026, Brendan: "new day … what's it changing? wind? temp? these need to be
 * able to be adjusted via slider as well").
 *
 * "New day" picks a new conditions seed, which rolls: how firm the course is (Soft / Normal / Firm /
 * Very firm), green and fairway firmness, green speed, fairway roll, spin grip, and per hole the wind
 * speed and direction and the green's grain. Each of those can be set exactly here instead; a value
 * left out keeps what the seed rolled. Temperature is new: the seed doesn't roll it, so it starts at
 * the biome's usual day.
 *
 * The overrides go on top of the finished hole's conditions: they never touch the layout, its
 * checks or its fingerprint. Plain data, no generator imports, so main, renderer or a worker can
 * use it.
 */

export interface DayConditions {
  stimp: number
  windMph: number
  windFromDeg: number
  firmness: number
  fairwaySpeed: number
  spinGrip: number
  grainDeg: number | null
  grassMm: number
  roughMm: number
  moisture: number
  greenFirmness: number
  fairwayFirmness: number
  tempF: number
}

export type DayKey = Exclude<keyof DayConditions, 'firmness'>
export type DayOverrides = Partial<Record<DayKey, number>>

export interface DayKnob {
  key: DayKey
  label: string
  min: number
  max: number
  step: number
  unit: string
}

export const DAY_KNOBS: readonly DayKnob[] = [
  { key: 'windMph', label: 'Wind speed', min: 0, max: 35, step: 1, unit: 'mph' },
  { key: 'windFromDeg', label: 'Wind from', min: 0, max: 359, step: 1, unit: '°' },
  { key: 'tempF', label: 'Temperature', min: 30, max: 110, step: 1, unit: '°F' },
  { key: 'stimp', label: 'Green speed', min: 7, max: 15, step: 0.5, unit: 'stimp' },
  { key: 'greenFirmness', label: 'Green firmness', min: 0.15, max: 0.97, step: 0.01, unit: '' },
  { key: 'fairwayFirmness', label: 'Fairway firmness', min: 0.15, max: 0.97, step: 0.01, unit: '' },
  { key: 'fairwaySpeed', label: 'Fairway roll', min: 0.6, max: 1.6, step: 0.01, unit: '×' },
  { key: 'spinGrip', label: 'Spin grip', min: 0.7, max: 1.3, step: 0.01, unit: '×' },
  { key: 'moisture', label: 'Moisture', min: 0, max: 0.6, step: 0.01, unit: '' },
  { key: 'grassMm', label: 'Fairway grass', min: 5, max: 25, step: 1, unit: 'mm' },
  { key: 'roughMm', label: 'Rough height', min: 20, max: 110, step: 1, unit: 'mm' },
  { key: 'grainDeg', label: 'Green grain toward', min: 0, max: 359, step: 1, unit: '°' },
]

/** A usual day's temperature per biome id (Parkland, Mountain, Plains, Tropical, Islands, Desert). */
export const BIOME_TEMP_F = [72, 62, 78, 84, 84, 92]

/** The day the seed rolled, plus a temperature. */
export function rolledDay(c: Omit<DayConditions, 'tempF'>, biome: number): DayConditions {
  return { ...c, tempF: BIOME_TEMP_F[biome] ?? 72 }
}

/** The rolled day with any overrides laid on top. */
export function withDay(c: DayConditions, o: DayOverrides | null | undefined): DayConditions {
  if (!o) return c
  const out = { ...c }
  for (const k of Object.keys(o) as DayKey[]) {
    const v = o[k]
    if (typeof v === 'number' && Number.isFinite(v)) (out as Record<DayKey, number | null>)[k] = v
  }
  // The headline "firmness" number follows the fairway, as the generator works it out.
  out.firmness = Math.round((out.fairwayFirmness / 0.9) * 100) / 100
  return out
}
