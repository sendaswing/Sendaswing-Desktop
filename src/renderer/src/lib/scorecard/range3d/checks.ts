/**
 * Checks for the 3D range's flight paths (Dec 8 2026). Run:
 *   npx tsx src/renderer/src/lib/scorecard/range3d/checks.ts
 * The drawing must land exactly where the sim said, peak at the sim's height,
 * and fall back to the app's own physics when the sim gave no carry.
 */
import { simulate } from '../physics/flight'
import { pointAt, shotFlight } from './shotFlight'

let failed = 0
let passed = 0
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) passed++
  else failed++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
}
const near = (a: number, b: number, tol: number): boolean => Math.abs(a - b) <= tol

// Collecting the path never changes the physics' numbers
const l = { ballSpeed: 120, launch: 16.3, spin: 7097, spinAxis: 4, direction: 1.5 }
const a = simulate(l)
const b = simulate(l, 0.005, [])
check('path collection leaves the numbers alone', a.carry === b.carry && a.offline === b.offline && a.apex === b.apex, `${a.carry.toFixed(2)} yd`)

// Fitted to the sim: lands at its carry/offline, peaks at its height
const m = { ballSpeed: 120, launchAngle: 16.3, spinRate: 7097, spinAxis: 4, launchDirection: 1.5, carry: 165, offline: 9, height: 96, total: 172 }
const f = shotFlight(m)!
const land = f.points[f.points.length - 1]
check('lands at the sim carry', near(land.x, 165, 0.01), `${land.x.toFixed(2)}`)
check('lands at the sim offline', near(land.y, 9, 0.01), `${land.y.toFixed(2)}`)
check('peaks at the sim height', near(Math.max(...f.points.map((p) => p.z)) * 3, 96, 0.5))
check('starts on the tee', f.points[0].x === 0 && f.points[0].y === 0 && f.points[0].z === 0)
check('roll to the total', !!f.rest && near(f.rest.x, 172, 0.01))
check('fit = sim', f.fit === 'sim')
check('pointAt end = landing', near(pointAt(f, 99).x, 165, 0.01))
check('pointAt middle is in the air', pointAt(f, f.time / 2).z > 10)

// No carry from the sim: drawn from the physics alone
const g = shotFlight({ ballSpeed: 120, launchAngle: 16.3, spinRate: 7097 })!
check('model only: the physics carry', g.fit === 'model' && near(g.carry, simulate({ ballSpeed: 120, launch: 16.3, spin: 7097 }).carry, 0.01), `${g.carry.toFixed(1)} yd`)

// Carry but no speed: still drawn, landing at the carry
const h = shotFlight({ carry: 150, offline: -6 })!
check('carry only: lands at it', !!h && near(h.points[h.points.length - 1].x, 150, 0.01) && near(h.offline, -6, 0.01))

// Nothing to fly
check('nothing to fly = null', shotFlight({}) === null)

console.log(failed ? `${failed} FAILED (${passed} passed)` : `ALL PASSED (${passed})`)
if (failed) process.exit(1)
