/** 2D helpers for course layout, in yards. Screen convention: x right, y down; holes play "up" (−y). */
import { clamp, hypot } from './jsmath'

export interface Vec2 {
  x: number
  y: number
}

export interface PathProjection {
  /** Distance from the point to the nearest point on the path. */
  distance: number
  /** Arc length along the path to that point (0 at the tee). */
  along: number
  /** +1 right of the line of play, −1 left. */
  side: number
}

export const v = (x: number, y: number): Vec2 => ({ x, y })
export const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, y: a.y + b.y })
export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y })
export const scale = (a: Vec2, k: number): Vec2 => ({ x: a.x * k, y: a.y * k })
export const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y
/** z of the cross product; positive when b is right of a (y-down). */
export const cross = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x
export const length = (a: Vec2): number => hypot(a.x, a.y)
export const distance = (a: Vec2, b: Vec2): number => hypot(a.x - b.x, a.y - b.y)
export const fromAngle = (radians: number, len = 1): Vec2 => ({ x: Math.cos(radians) * len, y: Math.sin(radians) * len })

export function normalize(a: Vec2): Vec2 {
  let l = length(a)
  if (l === 0 || Number.isNaN(l)) l = 1
  return { x: a.x / l, y: a.y / l }
}

/** 90° clockwise on screen: forward → golfer's right. */
export const rightOf = (dir: Vec2): Vec2 => ({ x: -dir.y, y: dir.x })

export function projectOnPath(path: readonly Vec2[], p: Vec2): PathProjection {
  let best: PathProjection = { distance: Infinity, along: 0, side: 1 }
  let walked = 0
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i]
    const ab = sub(path[i + 1], a)
    const segLen = length(ab)
    const t = segLen > 0 ? clamp(dot(sub(p, a), ab) / (segLen * segLen), 0, 1) : 0
    const q = add(a, scale(ab, t))
    const d = distance(p, q)
    if (d < best.distance) {
      const c = cross(ab, sub(p, a))
      best = { distance: d, along: walked + t * segLen, side: c >= 0 ? 1 : -1 }
    }
    walked += segLen
  }
  return best
}

export function pathLength(path: readonly Vec2[]): number {
  let total = 0
  for (let i = 0; i < path.length - 1; i++) total += distance(path[i], path[i + 1])
  return total
}

/** The point s yards along the path (clamped to its ends). */
export function pointAlong(path: readonly Vec2[], s: number): Vec2 {
  let remaining = Math.max(0, s)
  for (let i = 0; i < path.length - 1; i++) {
    const seg = distance(path[i], path[i + 1])
    if (remaining <= seg) return add(path[i], scale(normalize(sub(path[i + 1], path[i])), remaining))
    remaining -= seg
  }
  return path[path.length - 1]
}

/** Unit direction of play s yards along the path. */
export function headingAt(path: readonly Vec2[], s: number): Vec2 {
  let remaining = Math.max(0, s)
  for (let i = 0; i < path.length - 1; i++) {
    const seg = distance(path[i], path[i + 1])
    if (remaining <= seg || i === path.length - 2) return normalize(sub(path[i + 1], path[i]))
    remaining -= seg
  }
  return { x: 0, y: -1 }
}

export function distanceToPolyline(line: readonly Vec2[], p: Vec2): number {
  let best = Infinity
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i]
    const ab = sub(line[i + 1], a)
    const l2 = dot(ab, ab)
    const t = l2 > 0 ? clamp(dot(sub(p, a), ab) / l2, 0, 1) : 0
    best = Math.min(best, distance(p, add(a, scale(ab, t))))
  }
  return best
}
