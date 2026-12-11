/**
 * Checks for shots on the course (playShot.ts) on a real generated hole.
 * Run: npx tsx src/renderer/src/lib/sim/playChecks.ts (also in npm test).
 */
import { makeDesign } from '../../../../shared/course/codes'
import { planCourse } from '../../../../shared/course/design'
import { BiomeId, CourseMode, Surface } from '../../../../shared/course/types'
import type { HoleView } from './courseTypes'
import { makeD20Shot } from './d20Shot'
import { holeGround, playShot, surfaceAt } from './playShot'

let fails = 0
const check = (ok: boolean, what: string): void => {
  if (!ok) {
    fails++
    console.log('FAIL ' + what)
  }
}

const plan = planCourse(makeDesign({ seed: 12345, biome: BiomeId.Parkland, mode: CourseMode.Normal, count: 9 }))
const h = plan.make(0).hole
const base: HoleView = {
  width: h.grid.width, height: h.grid.height, surface: h.grid.surface.slice(), elevation: h.grid.elevation.slice(),
  trees: new Float32Array(0), tee: h.tee, teeDirection: h.teeDirection, pin: h.pin, path: h.path,
  conditions: { stimp: 11, windMph: 0, windFromDeg: 0, firmness: 0.55, fairwaySpeed: 1, spinGrip: 1, grainDeg: null, grassMm: 10, roughMm: 40, moisture: 0.5, greenFirmness: 0.6, fairwayFirmness: 0.55 }
} as unknown as HoleView

// Flat copy of the hole: no hills, all fairway, no trees.
const flat: HoleView = { ...base, elevation: new Float32Array(base.elevation.length), surface: new Uint8Array(base.surface.length).fill(Surface.Fairway) }
const from = { ...h.tee }
const d = h.teeDirection
const aim = { x: from.x + d.x * 172, y: from.y + d.y * 172 }
const right = { x: -d.y, y: d.x }
const along = (p: { x: number; y: number }): number => (p.x - from.x) * d.x + (p.y - from.y) * d.y
const side = (p: { x: number; y: number }): number => (p.x - from.x) * right.x + (p.y - from.y) * right.y

// 1. A perfect 7i carries onto the target, then rolls forward.
const perfect = makeD20Shot({ club: '7i', target: 172, roll: 20, seed: 1 })!
const s1 = playShot(flat, holeGround(flat), from, aim, perfect, 1)
check(Math.abs(along(s1.landing) - 172) < 1.5 && Math.abs(side(s1.landing)) < 0.5, `perfect lands on target (${along(s1.landing).toFixed(1)}, ${side(s1.landing).toFixed(1)})`)
check(along(s1.rest) > along(s1.landing) && along(s1.rest) - along(s1.landing) < 25, `rolls forward a little (${(along(s1.rest) - along(s1.landing)).toFixed(1)})`)
check(s1.events.length === 0 && s1.penalty === null && s1.lie === Surface.Fairway, 'clean shot')

// 2. Starting right sends the ball right of the line.
const pushed = { ...perfect, launch: { ...perfect.launch, direction: 8 } }
check(side(playShot(flat, holeGround(flat), from, aim, pushed, 1).landing) > 10, 'direction + = right of the target line')

// 3. A tall tree in the way: canopy hit, ball comes down near it.
const tx = from.x + d.x * 40, ty = from.y + d.y * 40
const wooded: HoleView = { ...flat, trees: new Float32Array([tx, ty, 6, 30, 4, 0]) }
const s3 = playShot(wooded, holeGround(wooded), from, aim, perfect, 3)
check(s3.events[0] === 'canopy' && Math.hypot(s3.rest.x - tx, s3.rest.y - ty) < 12, `canopy stops it (${s3.events.join(',')} at ${along(s3.rest).toFixed(1)})`)
// A ball starting under that tree isn't blocked by it.
const under = { x: tx, y: ty }
const s3b = playShot(wooded, holeGround(wooded), under, { x: tx + d.x * 100, y: ty + d.y * 100 }, makeD20Shot({ club: '9i', target: 100, roll: 20, seed: 1 })!, 3)
check(!s3b.events.includes('canopy') || along(s3b.landing) > 120, 'own tree does not block')

// 4. Water where it lands: penalty.
const wet: HoleView = { ...flat, surface: flat.surface.slice() }
for (let k = 165; k <= 200; k++) for (let w = -6; w <= 6; w++) {
  const x = Math.floor(from.x + d.x * k + right.x * w), y = Math.floor(from.y + d.y * k + right.y * w)
  if (x >= 0 && y >= 0 && x < wet.width && y < wet.height) wet.surface[y * wet.width + x] = Surface.Water
}
const s4 = playShot(wet, holeGround(wet), from, aim, perfect, 4)
check(s4.penalty === 'water' && along(s4.lastDry) < 166, 'water: penalty, last dry point before it')

// 5. Uphill: a raised target stops the flight early (shorter carry along the ground).
const hill: HoleView = { ...flat, elevation: flat.elevation.map((_, i) => { const x = i % flat.width, y = Math.floor(i / flat.width); return Math.max(0, along({ x, y }) - 100) * 0.6 }) }
const s5 = playShot(hill, holeGround(hill), from, aim, perfect, 5)
check(along(s5.landing) < 168, `uphill lands short of flat (${along(s5.landing).toFixed(1)})`)

// 6. The real hole, a driver off the tee: lands somewhere on the map with a lie.
const dr = makeD20Shot({ club: 'DR', target: 260, roll: 14, seed: 9 })!
const real = playShot(base, holeGround(base), from, { x: from.x + d.x * 260, y: from.y + d.y * 260 }, dr, 6)
check(Number.isFinite(real.rest.x) && surfaceAt(base, real.rest.x, real.rest.y) === real.lie, `real hole: ${real.carry.toFixed(0)} carry, ${real.total.toFixed(0)} total`)

console.log(fails ? `course shots: ${fails} failed` : 'course shots: all passed')
if (fails) process.exit(1)
