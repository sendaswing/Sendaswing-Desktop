/**
 * A shot on the course (Dec 11 2026, d20 Quickplay): launch numbers → flight over the hole's
 * ground → trees → bounce and roll → where the ball stops and what it's lying on.
 *
 * Flight = physics/flight.ts (the Scorecard's, fitted to TrackMan carries), turned from the target
 * line onto the hole. The flight runs until it meets the ground of the HOLE (uphill greens stop it
 * early; downhill it keeps falling along its last direction). Trees = trunk cylinder + canopy
 * ellipsoid, the same shapes as shared/course/obstacles.ts. Roll = physics/rollout.ts on the
 * surface it lands on (level ground for now: slopes come with Stage 3).
 *
 * FIRST PASS, for playtesting: a canopy hit drops the ball almost straight down, a trunk hit
 * knocks it back toward the golfer, rocks kick it sideways. No wind yet. All tuning in PLAY.
 *
 * Coordinates: hole grid yards (x, y), z = yards above the grid's zero (feet ÷ 3).
 */
import { Rng } from '../../../../shared/course/rng'
import { Surface } from '../../../../shared/course/types'
import { simulate, type PathPoint } from '../scorecard/physics/flight'
import { rollOut, type RollSurface } from '../scorecard/physics/rollout'
import { carryFit, tourRow } from '../scorecard/physics/tourTable'
import type { HoleView } from './courseTypes'
import type { D20Shot } from './d20Shot'

export interface P2 { x: number; y: number }
export interface P3 { x: number; y: number; z: number }

export const PLAY = {
  trunkRadius: 0.3,
  /** Canopy hit: share of the way back toward the golfer the ball drops, yards */
  canopyDrop: [0.5, 3] as [number, number],
  /** Trunk hit: yards knocked back toward the golfer, per 10 yd/s of speed */
  trunkKick: [2, 5] as [number, number],
  /** Rock: yards kicked sideways */
  rockKick: [3, 12] as [number, number],
  /** How far a ball keeps rolling once it crosses into rough (share of what's left) */
  roughCatch: 0.3,
  /** Downhill: how far past the launch level the flight may keep falling, yards */
  maxFall: 120
}

export type ShotEvent = 'canopy' | 'trunk' | 'rock' | 'water' | 'bunker' | 'out'

export interface CourseShot {
  /** Flight points (hole coords, absolute height) */
  path: P3[]
  /** Where it first touched down (or the tree it hit) */
  landing: P3
  /** Ground path from landing to rest */
  roll: P3[]
  rest: P2
  lie: Surface
  events: ShotEvent[]
  /** Carry along the ground from the start, yards */
  carry: number
  /** Total distance start → rest, yards */
  total: number
  /** Water or out of bounds: replay with a stroke penalty */
  penalty: 'water' | 'out' | null
  /** Last dry point on the way (for a water drop) */
  lastDry: P2
}

const lim = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))

/** Hole ground: elevation feet → yards, bilinear between cell centres (terrain.ts elevationAt). */
export function holeGround(v: HoleView): (x: number, y: number) => number {
  return (x, y) => {
    const fx = x - 0.5
    const fy = y - 0.5
    const x0 = lim(Math.floor(fx), 0, v.width - 1)
    const y0 = lim(Math.floor(fy), 0, v.height - 1)
    const x1 = Math.min(v.width - 1, x0 + 1)
    const y1 = Math.min(v.height - 1, y0 + 1)
    const tx = lim(fx - x0, 0, 1)
    const ty = lim(fy - y0, 0, 1)
    const e = v.elevation
    const w = v.width
    const top = e[y0 * w + x0] * (1 - tx) + e[y0 * w + x1] * tx
    const bottom = e[y1 * w + x0] * (1 - tx) + e[y1 * w + x1] * tx
    return (top * (1 - ty) + bottom * ty) / 3
  }
}

export function surfaceAt(v: HoleView, x: number, y: number): Surface {
  const cx = Math.floor(x)
  const cy = Math.floor(y)
  if (!(cx >= 0 && cy >= 0 && cx < v.width && cy < v.height)) return Surface.OutOfBounds
  return v.surface[cy * v.width + cx] as Surface
}

export const LIE_NAME: Record<number, string> = {
  [Surface.OutOfBounds]: 'Out of bounds', [Surface.Tee]: 'Tee', [Surface.Fairway]: 'Fairway', [Surface.Fringe]: 'Fringe',
  [Surface.Green]: 'Green', [Surface.Rough]: 'Rough', [Surface.DeepRough]: 'Deep rough', [Surface.Bunker]: 'Bunker',
  [Surface.Water]: 'Water', [Surface.Trees]: 'Trees', [Surface.Rock]: 'Rocks'
}

function rollSurface(s: Surface): RollSurface {
  if (s === Surface.Green) return 'green'
  if (s === Surface.Fringe) return 'fringe'
  if (s === Surface.Fairway || s === Surface.Tee) return 'fairway'
  return 'rough'
}

// ── Trees (same shapes as shared/course/obstacles.ts, on the HoleView's packed trees) ──────────
interface TreeHit { t: number; part: 'trunk' | 'canopy' }

function hitCylinder(a: P3, b: P3, cx: number, cy: number, r: number, z0: number, z1: number): number | null {
  const dx = b.x - a.x, dy = b.y - a.y, fx = a.x - cx, fy = a.y - cy
  const qa = dx * dx + dy * dy
  const qc = fx * fx + fy * fy - r * r
  const qb = 2 * (fx * dx + fy * dy)
  let t: number
  if (qc <= 0) t = 0
  else {
    if (qa < 1e-12) return null
    const disc = qb * qb - 4 * qa * qc
    if (disc < 0) return null
    t = (-qb - Math.sqrt(disc)) / (2 * qa)
    if (t < 0 || t > 1) return null
  }
  const tOut = qa < 1e-12 ? 1 : Math.min(1, (-qb + Math.sqrt(Math.max(0, qb * qb - 4 * qa * qc))) / (2 * qa))
  const za = a.z + (b.z - a.z) * t
  if (za >= z0 && za <= z1) return t
  const dz = b.z - a.z
  if (Math.abs(dz) < 1e-12) return null
  const tz = (za < z0 ? z0 - a.z : z1 - a.z) / dz
  return tz >= t && tz <= tOut ? tz : null
}

function hitEllipsoid(a: P3, b: P3, c: P3, rx: number, rz: number): number | null {
  const ax = (a.x - c.x) / rx, ay = (a.y - c.y) / rx, az = (a.z - c.z) / rz
  const dx = (b.x - a.x) / rx, dy = (b.y - a.y) / rx, dz = (b.z - a.z) / rz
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

function firstTree(v: HoleView, ground: (x: number, y: number) => number, a: P3, b: P3, skip: P2): TreeHit | null {
  const tr = v.trees
  let best: TreeHit | null = null
  const minX = Math.min(a.x, b.x), maxX = Math.max(a.x, b.x), minY = Math.min(a.y, b.y), maxY = Math.max(a.y, b.y)
  for (let k = 0; k < tr.length; k += 6) {
    const x = tr[k], y = tr[k + 1], r = tr[k + 2], h = tr[k + 3], base = tr[k + 4]
    if (x + r < minX || x - r > maxX || y + r < minY || y - r > maxY) continue
    // A ball sitting under a tree isn't stopped by that tree's own canopy on the way out of it.
    if (Math.hypot(x - skip.x, y - skip.y) < r) continue
    const z0 = ground(x, y)
    const solid = base <= 0 && r <= PLAY.trunkRadius + 1e-9
    const trunkTop = solid ? z0 + h : z0 + base + (h - base) * 0.5
    const tt = hitCylinder(a, b, x, y, solid ? r : PLAY.trunkRadius, z0, trunkTop)
    if (tt !== null && (!best || tt < best.t)) best = { t: tt, part: 'trunk' }
    if (!solid && h > base) {
      const tc = hitEllipsoid(a, b, { x, y, z: z0 + (base + h) / 2 }, r, (h - base) / 2)
      if (tc !== null && (!best || tc < best.t)) best = { t: tc, part: 'canopy' }
    }
  }
  return best
}

const lerp3 = (a: P3, b: P3, t: number): P3 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t })

/**
 * Plays one shot from `from` toward `aim` (the target line). `ground` = height in yards at a hole
 * point (use the drawn ground so the ball sits on what you see).
 */
export function playShot(v: HoleView, ground: (x: number, y: number) => number, from: P2, aim: P2, shot: D20Shot, seed: number): CourseShot {
  const rng = new Rng(seed >>> 0)
  const u = (r: [number, number]): number => r[0] + rng.next() * (r[1] - r[0])
  const row = tourRow(shot.club)
  const f = row ? carryFit(row) : 1
  const dl = Math.hypot(aim.x - from.x, aim.y - from.y) || 1
  const d = { x: (aim.x - from.x) / dl, y: (aim.y - from.y) / dl }
  // Right of the line, seen from above with grid y = world z (see the header of SimScene).
  const right = { x: -d.y, y: d.x }
  const z0 = ground(from.x, from.y)
  const toHole = (p: PathPoint): P3 => ({ x: from.x + d.x * p.x * f + right.x * p.y * f, y: from.y + d.y * p.x * f + right.y * p.y * f, z: z0 + p.z })

  const raw: PathPoint[] = []
  simulate(shot.launch, 0.005, raw, 4)
  const pts = raw.map(toHole)
  // Downhill: keep falling along the last direction until it meets the ground.
  if (pts.length >= 2) {
    const a = pts[pts.length - 2], b = pts[pts.length - 1]
    const step = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1
    const dir = { x: (b.x - a.x) / step, y: (b.y - a.y) / step, z: (b.z - a.z) / step }
    if (dir.z < -1e-3) for (let s = 1; s * 1 <= PLAY.maxFall / Math.max(0.05, -dir.z); s++) {
      const last = pts[pts.length - 1]
      const next = { x: last.x + dir.x, y: last.y + dir.y, z: last.z + dir.z }
      pts.push(next)
      if (next.z < ground(next.x, next.y) - 1) break
    }
  }

  const events: ShotEvent[] = []
  const path: P3[] = [pts[0]]
  let landing: P3 = pts[pts.length - 1]
  let hitTree: TreeHit | null = null
  let lastDry: P2 = { ...from }
  let flightDir = d
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1]
    const tree = firstTree(v, ground, a, b, from)
    // Ground crossing on this segment (ignore the first few yards, the ball starts on the ground)
    let tg: number | null = null
    if (i > 2) {
      const ga = a.z - ground(a.x, a.y), gb = b.z - ground(b.x, b.y)
      if (ga >= 0 && gb < 0) tg = ga / (ga - gb)
    }
    if (tree && (tg === null || tree.t <= tg)) {
      hitTree = tree
      landing = lerp3(a, b, tree.t)
      path.push(landing)
      events.push(tree.part)
      break
    }
    if (tg !== null) {
      landing = lerp3(a, b, tg)
      landing.z = ground(landing.x, landing.y)
      path.push(landing)
      const hl = Math.hypot(b.x - a.x, b.y - a.y) || 1
      flightDir = { x: (b.x - a.x) / hl, y: (b.y - a.y) / hl }
      break
    }
    path.push(b)
    if (surfaceAt(v, b.x, b.y) !== Surface.Water) lastDry = { x: b.x, y: b.y }
  }

  // Off the tree: where the ball comes down.
  let start: P2 = { x: landing.x, y: landing.y }
  let speed = shot.flight.landVh
  let vv = shot.flight.landVv
  const roll: P3[] = []
  if (hitTree) {
    const back = { x: from.x - landing.x, y: from.y - landing.y }
    const bl = Math.hypot(back.x, back.y) || 1
    const k = hitTree.part === 'canopy' ? u(PLAY.canopyDrop) : (u(PLAY.trunkKick) * Math.max(10, speed)) / 10
    const side = (rng.next() - 0.5) * (hitTree.part === 'canopy' ? 2 : 4)
    start = { x: landing.x + (back.x / bl) * k - (back.y / bl) * side, y: landing.y + (back.y / bl) * k + (back.x / bl) * side }
    path.push({ ...start, z: ground(start.x, start.y) })
    speed = hitTree.part === 'canopy' ? 1.5 : 3
    vv = 2
    flightDir = { x: back.x / bl, y: back.y / bl }
  }

  let lie = surfaceAt(v, start.x, start.y)
  let rest: P2 = start
  let penalty: CourseShot['penalty'] = null
  if (lie === Surface.Rock) {
    events.push('rock')
    const s = rng.next() < 0.5 ? -1 : 1
    const k = u(PLAY.rockKick)
    rest = { x: start.x + (-flightDir.y * s + flightDir.x * 0.5) * k, y: start.y + (flightDir.x * s + flightDir.y * 0.5) * k }
    roll.push({ ...start, z: ground(start.x, start.y) }, { ...rest, z: ground(rest.x, rest.y) })
    lie = surfaceAt(v, rest.x, rest.y)
  } else if (lie !== Surface.Water && lie !== Surface.OutOfBounds && lie !== Surface.Bunker) {
    const c = v.conditions
    const s = rollSurface(lie)
    const r = rollOut(
      { surface: s, firmness: s === 'green' ? c.greenFirmness : c.fairwayFirmness, stimp: c.stimp, fairwaySpeed: c.fairwaySpeed },
      speed, vv, hitTree ? 500 : shot.launch.spin
    )
    let left = r.roll
    let p = { ...start }
    roll.push({ ...p, z: ground(p.x, p.y) })
    let onRough = rollSurface(lie) === 'rough'
    let steps = 0
    while (left > 0) {
      const stepLen = Math.min(0.5, left)
      const n = { x: p.x + flightDir.x * stepLen, y: p.y + flightDir.y * stepLen }
      const sn = surfaceAt(v, n.x, n.y)
      if (sn === Surface.Water || sn === Surface.OutOfBounds || sn === Surface.Bunker) { p = n; lie = sn; break }
      if (sn === Surface.Trees && firstTree(v, ground, { ...p, z: ground(p.x, p.y) + 0.05 }, { ...n, z: ground(n.x, n.y) + 0.05 }, { x: -1e9, y: -1e9 })) break
      if (!onRough && rollSurface(sn) === 'rough') { onRough = true; left *= PLAY.roughCatch }
      p = n
      lie = sn
      left -= stepLen
      lastDry = { ...p }
      if (++steps % 4 === 0) roll.push({ ...p, z: ground(p.x, p.y) })
    }
    roll.push({ ...p, z: ground(p.x, p.y) })
    rest = p
  } else {
    roll.push({ ...start, z: ground(start.x, start.y) })
  }

  if (lie === Surface.Water) { events.push('water'); penalty = 'water' }
  else if (lie === Surface.OutOfBounds) { events.push('out'); penalty = 'out' }
  else if (lie === Surface.Bunker) events.push('bunker')

  return {
    path, landing, roll, rest, lie, events,
    carry: Math.hypot(landing.x - from.x, landing.y - from.y),
    total: Math.hypot(rest.x - from.x, rest.y - from.y),
    penalty, lastDry
  }
}
