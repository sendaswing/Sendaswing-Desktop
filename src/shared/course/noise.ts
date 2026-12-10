/** Seeded value noise and seed hashing, identical to the Birdies engine's Noise. */

/** Hash a list of numbers into a 32-bit seed (per-hole and per-feature seeds). */
export function hashSeed(...parts: number[]): number {
  let h = 0x811c9dc5
  for (const part of parts) {
    h = (h ^ (part >>> 0)) >>> 0
    h = Math.imul(h, 0x01000193) >>> 0
    h = (h ^ (h >>> 15)) >>> 0
    h = Math.imul(h, 0x2c1b3c6d) >>> 0
    h = (h ^ (h >>> 12)) >>> 0
  }
  return h
}

function lattice(ix: number, iy: number, seedPart: number): number {
  let h = (Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ seedPart) >>> 0
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0
  h = (h ^ (h >>> 16)) >>> 0
  return h / 4294967296
}

const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10)

/** Smooth value noise in [−1, 1]. One feature per unit. */
export function valueNoise2(x: number, y: number, seed: number): number {
  const fix = Math.floor(x)
  const fiy = Math.floor(y)
  const fx = fade(x - fix)
  const fy = fade(y - fiy)
  const ix = fix | 0
  const iy = fiy | 0
  const seedPart = Math.imul(seed | 0, 0x27d4eb2d) >>> 0
  const a = lattice(ix, iy, seedPart)
  const b = lattice((ix + 1) | 0, iy, seedPart)
  const c = lattice(ix, (iy + 1) | 0, seedPart)
  const d = lattice((ix + 1) | 0, (iy + 1) | 0, seedPart)
  const top = a + (b - a) * fx
  const bottom = c + (d - c) * fx
  return (top + (bottom - top) * fy) * 2 - 1
}

/** Fractal noise, roughly [−1, 1]. */
export function fbm2(x: number, y: number, seed: number, octaves = 4): number {
  let sum = 0
  let amp = 1
  let norm = 0
  let freq = 1
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise2(x * freq, y * freq, seed + o * 1013) * amp
    norm += amp
    amp *= 0.5
    freq *= 2
  }
  return sum / norm
}

/** A noise field in world units: one feature every featureSize yards. */
export const field =
  (seed: number, featureSize: number, octaves = 4) =>
  (x: number, y: number): number =>
    fbm2(x / featureSize, y / featureSize, seed, octaves)

/** 1D noise along a line. */
export const noise1 = (t: number, seed: number): number => valueNoise2(t, 0.5, seed)
