/**
 * Solid shapes the ball can hit (generation 6 trees). Each tree is a trunk (an upright cylinder)
 * and a canopy (an upright ellipsoid from its canopy base to its top); a desert plant with no
 * canopy is all trunk. Rocks and boulders are part of the ground's height, so the ground test
 * covers them. Drawings never decide collision: these numbers do.
 *
 * Units: x, y in yards on the hole's grid; z in yards above the grid's zero (ground height =
 * elevation in feet / 3).
 */
import type { Hole } from './hole'
import { elevationAt } from './terrain'
import type { PlacedTree } from './types'

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface ObstacleHit {
  /** Share of the way from a to b where the ball meets it (0–1). */
  t: number
  point: Vec3
  tree: PlacedTree
  part: 'trunk' | 'canopy'
}

const BUCKET = 16
const buckets = new WeakMap<Hole, Map<number, PlacedTree[]>>()

function bucketsOf(hole: Hole): Map<number, PlacedTree[]> {
  let map = buckets.get(hole)
  if (map) return map
  map = new Map()
  for (const tree of hole.placedTrees) {
    const r = tree.radius
    for (let by = Math.floor((tree.center.y - r) / BUCKET); by <= Math.floor((tree.center.y + r) / BUCKET); by++)
      for (let bx = Math.floor((tree.center.x - r) / BUCKET); bx <= Math.floor((tree.center.x + r) / BUCKET); bx++) {
        const key = by * 4096 + bx
        const list = map.get(key)
        if (list) list.push(tree)
        else map.set(key, [tree])
      }
  }
  buckets.set(hole, map)
  return map
}

/** Ground height under a point, yards. */
export const groundZ = (hole: Hole, x: number, y: number): number => elevationAt(hole.grid, { x, y }) / 3

/** Where the segment a→b enters an upright cylinder (0–1), or null. */
function hitCylinder(a: Vec3, b: Vec3, cx: number, cy: number, r: number, z0: number, z1: number): number | null {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const fx = a.x - cx
  const fy = a.y - cy
  const qa = dx * dx + dy * dy
  const qc = fx * fx + fy * fy - r * r
  let t: number
  if (qc <= 0) t = 0
  else {
    if (qa < 1e-12) return null
    const qb = 2 * (fx * dx + fy * dy)
    const disc = qb * qb - 4 * qa * qc
    if (disc < 0) return null
    t = (-qb - Math.sqrt(disc)) / (2 * qa)
    if (t < 0 || t > 1) return null
  }
  // Inside the circle from t until it leaves; the ball hits if its height is inside [z0, z1] somewhere there.
  const qb = 2 * (fx * dx + fy * dy)
  const tOut = qa < 1e-12 ? 1 : Math.min(1, (-qb + Math.sqrt(Math.max(0, qb * qb - 4 * qa * qc))) / (2 * qa))
  const za = a.z + (b.z - a.z) * t
  if (za >= z0 && za <= z1) return t
  const dz = b.z - a.z
  if (Math.abs(dz) < 1e-12) return null
  const tz = (za < z0 ? z0 - a.z : z1 - a.z) / dz
  return tz >= t && tz <= tOut ? tz : null
}

/** Where the segment a→b enters an upright ellipsoid (0–1), or null. */
function hitEllipsoid(a: Vec3, b: Vec3, c: Vec3, rx: number, rz: number): number | null {
  const ax = (a.x - c.x) / rx
  const ay = (a.y - c.y) / rx
  const az = (a.z - c.z) / rz
  const dx = (b.x - a.x) / rx
  const dy = (b.y - a.y) / rx
  const dz = (b.z - a.z) / rz
  const qa = dx * dx + dy * dy + dz * dz
  const qc = ax * ax + ay * ay + az * az - 1
  if (qc <= 0) return 0
  if (qa < 1e-12) return null
  const qb = 2 * (ax * dx + ay * dy + az * dz)
  const disc = qb * qb - 4 * qa * qc
  if (disc < 0) return null
  const t = (-qb - Math.sqrt(disc)) / (2 * qa)
  return t >= 0 && t <= 1 ? t : null
}

/** The first tree part the ball meets flying straight from a to b, or null. */
export function firstTreeHit(hole: Hole, a: Vec3, b: Vec3): ObstacleHit | null {
  const map = bucketsOf(hole)
  const seen = new Set<PlacedTree>()
  let best: ObstacleHit | null = null
  const x0 = Math.floor(Math.min(a.x, b.x) / BUCKET)
  const x1 = Math.floor(Math.max(a.x, b.x) / BUCKET)
  const y0 = Math.floor(Math.min(a.y, b.y) / BUCKET)
  const y1 = Math.floor(Math.max(a.y, b.y) / BUCKET)
  for (let by = y0; by <= y1; by++)
    for (let bx = x0; bx <= x1; bx++)
      for (const tree of map.get(by * 4096 + bx) ?? []) {
        if (seen.has(tree)) continue
        seen.add(tree)
        const z0 = groundZ(hole, tree.center.x, tree.center.y)
        const base = tree.base ?? 0
        const solid = base <= 0 && tree.radius <= (tree.trunk ?? 0) + 1e-9
        const trunkTop = solid ? z0 + tree.height : z0 + base + (tree.height - base) * 0.5
        const tTrunk = hitCylinder(a, b, tree.center.x, tree.center.y, tree.trunk ?? 0.3, z0, trunkTop)
        if (tTrunk !== null && (best === null || tTrunk < best.t)) best = { t: tTrunk, point: lerp3(a, b, tTrunk), tree, part: 'trunk' }
        if (!solid && tree.height > base) {
          const centre = { x: tree.center.x, y: tree.center.y, z: z0 + (base + tree.height) / 2 }
          const tCanopy = hitEllipsoid(a, b, centre, tree.radius, (tree.height - base) / 2)
          if (tCanopy !== null && (best === null || tCanopy < best.t)) best = { t: tCanopy, point: lerp3(a, b, tCanopy), tree, part: 'canopy' }
        }
      }
  return best
}

/** The first obstacle along a flight path (points in order), with the index of the segment it's on. */
export function firstHitOnPath(hole: Hole, path: readonly Vec3[]): (ObstacleHit & { segment: number }) | null {
  for (let i = 0; i < path.length - 1; i++) {
    const hit = firstTreeHit(hole, path[i], path[i + 1])
    if (hit) return { ...hit, segment: i }
  }
  return null
}

const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t })
