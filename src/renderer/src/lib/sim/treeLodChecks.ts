/** Checks for treeLod.ts: npx tsx src/renderer/src/lib/sim/treeLodChecks.ts (in npm test). */
import { HYSTERESIS, pickLevel, screenPercent } from './treeLod'

let failed = 0
const check = (ok: boolean, what: string): void => {
  if (ok) return
  failed++
  console.error('FAIL ' + what)
}
const L = [26, 7]
check(Math.abs(screenPercent(15, 100, 2.1445) - 16.08) < 0.01, '15 yd tree at 100 yd is 16% of a 50 degree view')
check(pickLevel(L, 50, 0) === 0 && pickLevel(L, 50, 2) === 0, 'a tall tree gets full detail from any level')
check(pickLevel(L, 10, 0) === 1 && pickLevel(L, 1, 0) === 2, 'smaller on screen drops levels, two at once if need be')
check(pickLevel(L, 26.5, 0) === 0 && pickLevel(L, 26.5, 1) === 1, 'just over a limit it keeps what it has')
check(pickLevel(L, 26 * (1 + HYSTERESIS) + 0.01, 1) === 0, 'well over the limit it goes back up')
// A camera drifting back and forth over a limit changes the tree once, not every time.
let level = 0
let changes = 0
for (let i = 0; i < 200; i++) {
  const next = pickLevel(L, 26 + Math.sin(i) * 0.9, level)
  if (next !== level) changes++
  level = next
}
check(changes === 1, `no flicker at a limit (${changes} changes)`)
if (failed) process.exit(1)
console.log('tree detail levels: all passed')
