/** Checks for frameBudget.ts: npx tsx src/renderer/src/lib/sim/frameBudgetChecks.ts (in npm test). */
import { EASE_STEPS, FrameBudget } from './frameBudget'

let failed = 0
const check = (ok: boolean, what: string): void => {
  if (ok) return
  failed++
  console.error('FAIL ' + what)
}
const run = (b: FrameBudget, ms: (i: number) => number, n = 2000): number => {
  let steps = 0
  for (let i = 0; i < n; i++) if (b.add(ms(i))) steps++
  return steps
}
check(run(new FrameBudget(), () => 10) === 0, 'inside the budget nothing changes')
check(run(new FrameBudget(), (i) => (i % 10 ? 10 : 60)) === 0, 'a hitch now and then changes nothing')
const slow = new FrameBudget()
check(run(slow, () => 40) === EASE_STEPS.length - 1 && slow.step === EASE_STEPS.length - 1, 'a slow card goes to the last step and stays')
// Each step makes the frames cheaper; it stops at the first one that fits and never comes back up.
const fits = new FrameBudget()
let last = 0
for (let i = 0; i < 3000; i++) {
  fits.add(17 * EASE_STEPS[fits.step].sharp ** 2)
  check(fits.step >= last, 'never goes back up')
  last = fits.step
}
check(fits.step === 1, 'stops at the first step that fits')
if (failed) process.exit(1)
console.log('frame budget: all passed')
