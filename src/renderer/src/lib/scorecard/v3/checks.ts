/**
 * Regression checks for Target Grade v3. Re-run after any change to
 * engines/targetGrade.ts or lib/scorecard/v3/:
 *
 *   npx tsx src/renderer/src/lib/scorecard/v3/checks.ts
 *
 * Scenarios (Nov 30 2026): a right-hander whose bad 7-irons come from a closed
 * face; the same faults for a left-hander (mirror); a second session reading
 * the first from memory; a no-club shot with no carry (filled in *).
 */
import { targetGrade } from '../engines/targetGrade'
import type { SessionGrade, Shot, ShotMetrics } from '../types'

export function runV3Checks(): { passed: number; failed: string[]; lines: string[] } {
  const lines: string[] = []
  const failed: string[] = []
  let passed = 0
  const ok = (cond: boolean, what: string): void => {
    if (cond) passed++
    else failed.push(what)
    lines.push(`${cond ? 'PASS' : 'FAIL'} ${what}`)
  }
  let n = 0
  const S = (club: string, m: ShotMetrics): Shot => ({ id: `c${++n}`, at: '', source: 'manual', player: 'T', club, metrics: m })
  const grade = (shots: Shot[], hand: 'R' | 'L', memory: unknown, date: string): SessionGrade =>
    targetGrade.gradeSession!(shots, { mode: 'live', context: { hand, memory, date } })

  // Right-hander: good shots ~150, closed-face shots long-left
  const good = (carry: number, off: number): ShotMetrics => ({ ballSpeed: 108, clubSpeed: 81.2, smashFactor: 1.33, launchAngle: 17, spinRate: 7000, carry, offline: off, faceAngle: (off / carry) * 63, clubPath: 0 })
  const closed = (carry: number, off: number, face: number, hand: 1 | -1): ShotMetrics => ({ ballSpeed: 108, clubSpeed: 81.2, smashFactor: 1.33, launchAngle: 15, spinRate: 6000, carry, offline: off * hand, faceAngle: face * hand, clubPath: hand })
  const session = (hand: 1 | -1): Shot[] => [
    S('7i', good(151, 1)), S('7i', closed(158, -16, -3.5, hand)), S('7i', good(150, -2)),
    S('7i', closed(160, -19, -4, hand)), S('7i', good(152, 0)), S('7i', closed(157, -14, -3, hand))
  ]
  const rh = session(1)
  const g = grade(rh, 'R', null, '2026-12-01')
  const c = g.clubs.find((x) => x.club === '7i')!
  ok(c.pattern?.key === 'face' && c.pattern.sign === -1, `RH: clubface closed is the 7i pattern (${c.pattern?.text})`)
  ok(/misses \d+ yd left/.test(c.pattern?.text ?? ''), 'RH: closed face → misses left')
  const d = g.shots[rh[1].id].diagnosis!
  ok(d.causes[0].key === 'face' && /closed/.test(d.causes[0].text), `RH shot: main cause clubface closed (${d.causes[0].text})`)
  ok(g.shots[rh[0].id].live!.total > 90 && g.shots[rh[1].id].live!.total < 80, 'good shot grades high, closed-face shot low')
  ok(!!g.memory && !!(g.memory as { pools: Record<string, unknown> }).pools['7i'], 'session memory has the 7i entry')

  // Left-hander: same faults mirrored → closed face misses RIGHT
  const lh = session(-1)
  const gl = grade(lh, 'L', null, '2026-12-01')
  const cl = gl.clubs.find((x) => x.club === '7i')!
  ok(cl.pattern?.key === 'face' && cl.pattern.sign === -1 && /yd right/.test(cl.pattern.text), `LH: clubface closed → misses right (${cl.pattern?.text})`)
  ok(Math.abs((gl.shots[lh[1].id].live!.total) - (g.shots[rh[1].id].live!.total)) < 0.01, 'LH grade = RH grade for the mirrored shot')

  // Second session reads the first from memory: recurring + target track
  const memory = { version: 1, player: 'T', updatedAt: '', sessions: { '2026-12-01': g.memory } }
  const g2 = grade(session(1), 'R', memory, '2026-12-02')
  const c2 = g2.clubs.find((x) => x.club === '7i')!
  ok(c2.pattern?.recurring?.sessions === 1, `memory: same pattern as last session (${c2.summary})`)
  ok((c2.targetTrack?.length ?? 0) === 2, 'target tracked over 2 sessions')
  ok(Math.abs(g2.shots[`c${n - 5}`].live!.target! - c.expectedCarry!) < 2, 'session 2 starts from the learned target')

  // Target learns fast: a golfer who carries 8% past the physics target
  const longHitter = Array.from({ length: 8 }, () => S('7i', { ballSpeed: 108, launchAngle: 16.3, spinRate: 7097, carry: 164, offline: 0 }))
  const gh = grade(longHitter, 'R', null, '2026-12-03')
  const t1 = gh.shots[longHitter[0].id].live!.target!
  const t8 = gh.shots[longHitter[7].id].live!.target!
  ok(t8 > t1 + 8 && Math.abs(164 - t8) < 3, `target learns fast: ${t1.toFixed(1)} → ${t8.toFixed(1)} yd after 7 shots (carry 164)`)

  // No club, no carry: carry filled in (*) from launch + spin, target from its own launch + spin
  const nc = S('', { ballSpeed: 140, launchAngle: 11, spinRate: 3000, launchDirection: -1, spinAxis: -4 })
  const gn = grade([nc], 'R', null, '2026-12-03')
  const sg = gn.shots[nc.id]
  ok(sg.status === 'graded' && !!sg.estimated?.includes('carry') && nc.metrics.carry === undefined, 'no club: carry filled in (*), saved shot untouched')
  ok(sg.diagnosis!.causes[0]?.key === 'face', `no club: start line + curve read (${sg.diagnosis!.summary})`)

  return { passed, failed, lines }
}

const argv = (globalThis as { process?: { argv?: string[] } }).process?.argv ?? []
if (/v3[\\/]checks\.ts$/.test(argv[1] ?? '')) {
  const r = runV3Checks()
  for (const line of r.lines) console.log(line)
  console.log(r.failed.length ? `${r.failed.length} FAILED` : `ALL PASSED (${r.passed})`)
}
