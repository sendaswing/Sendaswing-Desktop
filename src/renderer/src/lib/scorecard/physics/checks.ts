/**
 * Regression checks for the Scorecard physics (engine v3, Stages 1–2).
 * Re-run after ANY change in this folder:
 *
 *   npx tsx src/renderer/src/lib/scorecard/physics/checks.ts
 *
 * Expected numbers come from birdies-unity's own feel checks
 * (EngineReports/feel.txt, "Green response", Nov 15 2026) and TrackMan's tour
 * carries. All passed Nov 30 2026.
 */
import { simulate } from './flight'
import { TOUR_TABLE, tourRow, idealFlight, idealLaunch } from './tourTable'
import { rollOut, REFERENCE_GREEN } from './rollout'
import { shotAnatomy, faceEffect, missTilt } from './anatomy'

export function runPhysicsChecks(): { passed: number; failed: string[]; lines: string[] } {
  const lines: string[] = []
  const failed: string[] = []
  let passed = 0
  const ok = (cond: boolean, what: string): void => {
    if (cond) passed++
    else failed.push(what)
    lines.push(`${cond ? 'PASS' : 'FAIL'} ${what}`)
  }

  // 1. Tour launch flies to TrackMan carry (fit applied) for every exact row
  for (const r of TOUR_TABLE) {
    const c = idealFlight(r, r.ballSpeed).carry
    ok(Math.abs(c - r.carry) < 0.05, `${r.key} tour launch carries ${r.carry} yd (${c.toFixed(2)})`)
  }

  // 2. birdies green response (reference green, tour speed): first hop yd / ft, roll yd
  const green: Array<[string, number, number, number]> = [
    ['LW', 0.4, 2.3, 0.4], ['SW', 0.8, 2.6, 0.8], ['PW', 1.8, 2.9, 1.8], ['9i', 2.5, 3.0, 2.7], ['7i', 4.0, 3.5, 4.4],
    ['5i', 6.0, 2.9, 7.9], ['4i', 6.7, 2.7, 11.0], ['4H', 7.1, 2.8, 12.0], ['DR', 8.4, 3.3, 15.3]
  ]
  for (const [key, hop, ft, roll] of green) {
    const r = tourRow(key)!
    const t = simulate(idealLaunch(r))
    const ro = rollOut(REFERENCE_GREEN, t.landVh, t.landVv, r.spin)
    const close = (a: number, b: number): boolean => Math.abs(a - b) <= 0.051
    ok(close(ro.firstHopYards, hop) && close(ro.firstHopFeet, ft) && close(ro.roll, roll),
      `${key} green response ${hop}/${ft}ft roll ${roll} (${ro.firstHopYards.toFixed(1)}/${ro.firstHopFeet.toFixed(1)}ft roll ${ro.roll.toFixed(1)})`)
  }

  // 3. Spin axis bends the ball both ways the same, and costs a little carry
  const seven = idealLaunch(tourRow('7i')!)
  const l = simulate({ ...seven, spinAxis: -10 })
  const s = simulate(seven)
  const rt = simulate({ ...seven, spinAxis: 10 })
  ok(Math.abs(l.offline + rt.offline) < 0.01 && rt.offline > 10 && rt.carry < s.carry, `7i ±10° axis curves ±${rt.offline.toFixed(1)} yd, carry ${s.carry.toFixed(1)} → ${rt.carry.toFixed(1)}`)

  // 4. Handedness mirrors: the same world numbers are a pull hook for a righty, a push slice for a lefty
  const m = { carry: 165, offline: -20, launchDirection: -3 }
  const rh = shotAnatomy(m, 'R', tourRow('7i'))
  const lh = shotAnatomy(m, 'L', tourRow('7i'))
  ok(rh.shape === 'Pull hook' && rh.face?.state === 'closed', `RH pull hook, closed (${rh.shape}, ${rh.face?.state})`)
  ok(lh.shape === 'Push slice' && lh.face?.state === 'open', `LH push slice, open (${lh.shape}, ${lh.face?.state})`)
  ok(missTilt(tourRow('7i')!, 'R') === -missTilt(tourRow('7i')!, 'L'), 'miss tilt mirrors for a lefty')

  // 5. Brendan's rule: closed = lower launch + less spin + longer; open = higher + more spin + shorter
  const row7 = tourRow('7i')!
  const fly = (open: number): number => {
    const e = faceEffect(open)
    const il = idealLaunch(row7, 110)
    return simulate({ ...il, launch: il.launch + e.launchDeg, spin: il.spin * e.spin }).carry
  }
  const closed = faceEffect(-3)
  const open = faceEffect(3)
  ok(closed.launchDeg < 0 && closed.spin < 1 && open.launchDeg > 0 && open.spin > 1 && fly(-3) > fly(0) && fly(0) > fly(3),
    `face rule: 3° closed ${fly(-3).toFixed(1)} > square ${fly(0).toFixed(1)} > 3° open ${fly(3).toFixed(1)} yd`)

  return { passed, failed, lines }
}

// Run directly (npx tsx …/checks.ts)
// (no Node types in the renderer build, so process is read off globalThis)
const argv = (globalThis as { process?: { argv?: string[] } }).process?.argv ?? []
const isMain = /checks\.ts$/.test(argv[1] ?? '')
if (isMain) {
  const r = runPhysicsChecks()
  for (const line of r.lines) console.log(line)
  console.log(r.failed.length ? `${r.failed.length} FAILED` : `ALL PASSED (${r.passed})`)
  // npm test stops on a failure (Dec 2 2026)
  const proc = (globalThis as { process?: { exitCode?: number } }).process
  if (r.failed.length && proc) proc.exitCode = 1
}
