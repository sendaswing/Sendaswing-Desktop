/**
 * Number helpers that match the Birdies C# engine exactly (src/shared/course is a
 * port of birdies-unity Assets/Scripts/Engine/Course, generation 5). The C# was
 * itself written to match JavaScript, so most of these are plain JS; the ones
 * that are not (C#'s Math.Round rounds halves to EVEN) are named for it.
 */

/** JavaScript Math.round (the C# engine's JsMath.Round): halves round up. */
export function jsRound(x: number): number {
  if (!Number.isFinite(x)) return x
  const f = Math.floor(x)
  return x - f >= 0.5 ? f + 1 : f
}

/** C# Math.Round(x): halves round to the even neighbour (banker's rounding). */
export function csRound(x: number): number {
  if (!Number.isFinite(x)) return x
  const f = Math.floor(x)
  const d = x - f
  if (d > 0.5) return f + 1
  if (d < 0.5) return f
  return f % 2 === 0 ? f : f + 1
}

/** C# Math.Round(x, digits) (midpoint to even), as .NET does it for small digit counts. */
export function csRoundDigits(x: number, digits: number): number {
  const p = Math.pow(10, digits)
  return csRound(x * p) / p
}

/** C# (int)x: truncate toward zero. */
export function trunc(x: number): number {
  return x < 0 ? Math.ceil(x) : Math.floor(x)
}

/** V8's Math.hypot for two values (scaled, Kahan-compensated), written out so every JS engine agrees. */
export function hypot(a: number, b: number): number {
  let nan = false
  let max = 0
  if (Number.isNaN(a)) nan = true
  else {
    a = Math.abs(a)
    if (a > max) max = a
  }
  if (Number.isNaN(b)) nan = true
  else {
    b = Math.abs(b)
    if (b > max) max = b
  }
  if (max === Infinity) return Infinity
  if (nan) return NaN
  if (max === 0) return 0
  let sum = 0
  let compensation = 0
  let n = a / max
  let summand = n * n - compensation
  let preliminary = sum + summand
  compensation = preliminary - sum - summand
  sum = preliminary
  n = b / max
  summand = n * n - compensation
  preliminary = sum + summand
  sum = preliminary
  return Math.sqrt(sum) * max
}

export const sign = (x: number): number => (x > 0 ? 1 : x < 0 ? -1 : 0)
export const sq = (x: number): number => x * x
export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}
/** C# float arithmetic: round to single precision. */
export const f32 = Math.fround
