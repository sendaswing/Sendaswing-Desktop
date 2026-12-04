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
import { targetGrade, V3_TUNING } from '../engines/targetGrade'
import { buildRating } from '../rating'
import { masterFor, masterTotals, type MasterFile } from './master'
import { asMemory, priorFor } from './memory'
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

  // Right-hander: good shots ~150, closed-face shots long-left (misses widened Dec 1 2026:
  // without v2's flight cliff, −14 to −19 yd misses graded just over 75 on day 2)
  const good = (carry: number, off: number): ShotMetrics => ({ ballSpeed: 108, clubSpeed: 81.2, smashFactor: 1.33, launchAngle: 17, spinRate: 7000, carry, offline: off, faceAngle: (off / carry) * 63, clubPath: 0 })
  const closed = (carry: number, off: number, face: number, hand: 1 | -1): ShotMetrics => ({ ballSpeed: 108, clubSpeed: 81.2, smashFactor: 1.33, launchAngle: 15, spinRate: 6000, carry, offline: off * hand, faceAngle: face * hand, clubPath: hand })
  const session = (hand: 1 | -1): Shot[] => [
    S('7i', good(151, 1)), S('7i', closed(158, -22, -3.5, hand)), S('7i', good(150, -2)),
    S('7i', closed(160, -25, -4, hand)), S('7i', good(152, 0)), S('7i', closed(157, -20, -3, hand))
  ]
  const rh = session(1)
  const g = grade(rh, 'R', null, '2026-12-01')
  const c = g.clubs.find((x) => x.club === '7i')!
  ok(c.pattern?.key === 'face' && c.pattern.sign === -1, `RH: clubface closed is the 7i pattern (${c.pattern?.text})`)
  ok(/misses \d+ yd left/.test(c.pattern?.text ?? ''), 'RH: closed face → misses left')
  const d = g.shots[rh[1].id].diagnosis!
  ok(d.causes[0].key === 'face' && /closed/.test(d.causes[0].text), `RH shot: main cause clubface closed (${d.causes[0].text})`)
  ok(/^Pull .*missed \d+ yd left.* because the clubface was [\d.]+°\*? closed\.$/.test(d.line ?? ''), `one-line summary: shape, miss, reason (${d.line})`)
  ok(g.shots[rh[2].id].live!.total > 90 && g.shots[rh[1].id].live!.total < 80, 'good shot grades high, closed-face shot low')
  // Dec 4 2026: targets START at an 18 handicap and the golfer's own shots take over fast
  const t0 = g.shots[rh[0].id].live!.target!
  const t2 = g.shots[rh[2].id].live!.target!
  ok(t0 < 145 && t2 > 149, `first shot judged vs an 18-handicap carry (${t0.toFixed(1)} yd), then the golfer's own (${t2.toFixed(1)} yd)`)
  ok(!!g.memory && !!(g.memory as { pools: Record<string, unknown> }).pools['7i'], 'session memory has the 7i entry')

  // Smash (Dec 3 2026, GLGC): a hot cavity-back 9i at 1.37–1.43 is a real shot and gets graded;
  // only an impossible smash (club speed misread) is dropped, and the shot is still graded on the ball
  const nine = (smash: number): ShotMetrics => ({ ballSpeed: 104, clubSpeed: 104 / smash, smashFactor: smash, launchAngle: 18.5, spinRate: 5788, carry: 141, offline: 9.3 })
  const gSmash = grade([S('9i', nine(1.40)), S('9i', nine(1.43)), S('9i', nine(1.37)), S('9i', nine(10.4))], 'R', null, '2026-12-03')
  const nineIds = Object.keys(gSmash.shots).filter((id) => gSmash.shots[id].filled?.carry === 141)
  ok(nineIds.length === 4 && nineIds.every((id) => gSmash.shots[id].status === 'graded'), 'high-smash 9i shots (1.37–1.43) and a misread (10.4) are all graded')
  const mis = gSmash.shots[nineIds[3]]
  ok(mis.filled?.smashFactor === undefined && mis.filled?.clubSpeed === undefined && /can't be real/.test(mis.live?.breakdown[1].detail ?? ''), 'impossible smash: club speed + smash left out, strike not graded')
  ok(gSmash.shots[nineIds[0]].live!.breakdown[1].value === 100, 'smash 1.40 on a 9i scores full strike')
  {
    // Dec 4 2026: the strike target follows the golfer's own smash with this club
    const hot = Array.from({ length: 6 }, () => S('9i', { ballSpeed: 112, clubSpeed: 80, smashFactor: 1.40, launchAngle: 21, spinRate: 8200, carry: 150, offline: 0 }))
    const gh9 = grade(hot, 'R', null, '2026-12-05')
    const aim = (id: string): number => Number(/vs (\d\.\d\d)/.exec(gh9.shots[id].live!.breakdown[1].detail ?? '')?.[1] ?? 0)
    ok(aim(hot[0].id) < 1.26 && aim(hot[5].id) > 1.38, `strike target moves to the golfer's own smash (${aim(hot[0].id)} → ${aim(hot[5].id)})`)
    // …and recent sessions count more: 60 old shots at 1.30, then 3 sessions of 15 at 1.40 (a hotter set)
    const ses = (date: string, n: number, sm: number) => ({ date, updatedAt: '', hand: 'R', pools: { '9i': { shots: n, smash: { n, mean: sm, m2: 0 } } } })
    const mem = { version: 1, player: 'T', updatedAt: '', sessions: { '2026-11-01': ses('2026-11-01', 60, 1.30), '2026-12-01': ses('2026-12-01', 15, 1.40), '2026-12-02': ses('2026-12-02', 15, 1.40), '2026-12-03': ses('2026-12-03', 15, 1.40) } }
    const pr = priorFor(asMemory(mem), '9i', '2026-12-04').smash!
    ok(pr.mean > 1.36, `recent sessions count more: usual smash ${pr.mean.toFixed(3)} after 3 sessions with new clubs (plain average 1.32)`)
  }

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

  // Dec 1 2026 (BEEF, GSPro with a ball-only monitor): no club data at all
  const gs = S('8i', { ballSpeed: 102.8, launchAngle: 16.1, launchDirection: 2.1, spinRate: 5399, spinAxis: -15.9, height: 58.1, carry: 138.4, total: 147.8, offline: -10.6 })
  const gg = grade([gs], 'R', null, '2026-12-04').shots[gs.id]
  const f = gg.filled!
  ok(['faceToPath', 'faceAngle', 'clubPath'].every((k) => gg.estimated!.includes(k as keyof ShotMetrics)) && gs.metrics.faceAngle === undefined,
    `face, path, face to path worked out (*) from start line + spin axis (${f.faceAngle?.toFixed(1)} / ${f.clubPath?.toFixed(1)} / ${f.faceToPath?.toFixed(1)})`)
  ok(f.faceToPath! < -5 && f.faceToPath! > -10 && f.clubPath! > 5, 'push-draw: path in-to-out, face 5–10° closed to it (not the 16° spin axis)')
  ok(/over-curved/i.test(gg.diagnosis?.shape ?? ''), `shape named (${gg.diagnosis?.shape})`)
  ok(/closed to the path/.test(gg.diagnosis!.causes[0].text) && /\*/.test(gg.diagnosis!.causes[0].text), `main cause says face to path, starred (${gg.diagnosis!.causes[0].text})`)
  const brk = gg.live!.breakdown
  ok(brk.find((b) => b.label === 'Strike')!.value === undefined, 'no smash: strike not graded (—), not 0')
  const ncF = grade([S('', { ballSpeed: 115, launchAngle: 16, launchDirection: 2.4, spinRate: 4400, spinAxis: 7.8, carry: 167.7, offline: 17.3 })], 'R', null, '2026-12-04')
  const ncG = Object.values(ncF.shots)[0]
  ok(ncG.live!.breakdown.find((b) => b.label === 'Flight')!.value === undefined && Math.abs(ncG.live!.total - ncG.live!.breakdown[0].value!) < 1e-9,
    'no club: flight not graded, grade = accuracy')

  // Dec 1 2026: no club picked → guess the club (whole list, degree wedges under a 9i), spot the change
  {
    const gs7 = (v: number, l: number, sp: number, c: number): ShotMetrics => ({ ballSpeed: v, launchAngle: l, spinRate: sp, carry: c, offline: 0, launchDirection: 0, spinAxis: 0 })
    const seq = [
      S('', gs7(106, 16.5, 6900, 151)), S('', gs7(105, 16, 7100, 149)), S('', gs7(107, 16.8, 6800, 153)),
      S('', gs7(88, 25, 9300, 113)), S('', gs7(87, 25.5, 9500, 111)), S('', gs7(89, 24.6, 9200, 115))
    ]
    const gg2 = grade(seq, 'R', null, '2026-12-05')
    const gs = seq.map((x) => gg2.shots[x.id].guess)
    const firstThree = new Set(gs.slice(0, 3).map((x) => x?.club))
    const lastThree = new Set(gs.slice(3).map((x) => x?.club))
    ok(gs.every(Boolean) && firstThree.size === 1 && lastThree.size === 1 && [...firstThree][0] !== [...lastThree][0],
      `club guessed per shot, steady within a club, change spotted (${gs.map((x) => x?.club).join(' ')})`)
    ok(!!gs[3]?.switched && !gs[1]?.switched, 'the club change is flagged on the first shot after it')
    ok(/deg$|9i/.test([...lastThree][0] ?? '') && /^[5-8]i$/.test([...firstThree][0] ?? ''), 'short shots → a degree wedge (or 9i), longer → a mid iron')
    const mEntry = gg2.master as { shots?: Array<{ guess?: number }>; clubs?: Record<string, { guessed?: unknown }> } | undefined
    ok(!!mEntry && (mEntry.shots ?? []).filter((x) => x.guess !== undefined).length === 6 && Object.values(mEntry.clubs ?? {}).some((c) => !!c.guessed), 'every no-club shot logged in the master scorecard with its guess')
  }

  // Dec 1 2026: master scorecard — every shot counts the same, used from 20 shots, distance only nudged
  {
    const agg = (n: number, mean: number) => ({ n, mean, m2: 0 })
    const entry = (player: string, n: number, ratio: number, extra: Record<string, unknown> = {}) => ({
      player, date: 'd', hand: 'R' as const, updatedAt: '',
      clubs: { '7i': { picked: { ballSpeed: agg(n, 120), ratio: agg(n, ratio), ...extra } } }
    })
    const file = (sessions: Record<string, ReturnType<typeof entry>>): MasterFile => ({ version: 1, updatedAt: '', sessions })
    const both = masterFor(masterTotals(file({ a: entry('Me', 2000, 0.9), b: entry('New', 20, 1.1) })), '7i').aggs.ratio!.mean
    ok(Math.abs(both - (2000 * 0.9 + 20 * 1.1) / 2020) < 1e-9, `every shot counts the same: 2000 shots at 0.90 + 20 at 1.10 → ${both.toFixed(3)}`)

    const first = S('7i', { ballSpeed: 120, launchAngle: 16.5, spinRate: 7000, carry: 160, offline: 0 })
    const gm = (master: MasterFile | null): SessionGrade =>
      targetGrade.gradeSession!([first], { mode: 'live', context: { hand: 'R', memory: null, date: '2026-12-07', player: 'New', master } })
    const t0 = gm(null).shots[first.id]?.live?.target ?? 0
    const t19 = gm(file({ a: entry('Me', 19, 1.2) })).shots[first.id]?.live?.target ?? 0
    const t25 = gm(file({ a: entry('Me', 25, 1.2) })).shots[first.id]?.live?.target ?? 0
    const st = V3_TUNING.startCarryRatio
    ok(Math.abs(t19 - t0) < 0.01 && Math.abs(t25 / t0 - (st + 0.2 * (1.2 - st)) / st) < 0.001,
      `master unused under 20 shots; at 20+ it nudges a new golfer's target 20% of the way (${t0.toFixed(1)} → 19 shots ${t19.toFixed(1)} → 25 shots ${t25.toFixed(1)})`)

    // Launch/spin judged against the usual here once the master knows the club
    const highLaunch = S('7i', { ballSpeed: 120, launchAngle: 22, spinRate: 8200, carry: 150, offline: 0, launchDirection: 0 })
    const gl = targetGrade.gradeSession!([highLaunch], {
      mode: 'live', context: { hand: 'R', memory: null, date: '2026-12-07', player: 'New', master: file({ a: entry('Me', 30, 1, { launchOff: agg(30, 3), spinRatio: agg(30, 1.1) }) }) }
    }).shots[highLaunch.id]
    ok(/the usual here/.test(JSON.stringify(gl?.diagnosis ?? {})), 'a new golfer\'s launch/spin is judged against the usual on this PC once the master has 20 shots')
  }

  // Dec 1 2026: master shot log → "what's costing you points" for a new golfer
  {
    const logged = Array.from({ length: 80 }, (_, i) => {
      const sm = 1.25 + (i % 16) * 0.01
      const fa = (((i * 7) % 9) - 4) * 0.8
      return { id: `m${i}`, club: '7i', grade: 65 + (sm - 1.25) * 180 - 2.5 * Math.abs(fa), m: { sm, fa } }
    })
    const master: MasterFile = {
      version: 1, updatedAt: '',
      sessions: {
        'A|d1': { player: 'A', date: 'd1', hand: 'R', updatedAt: '', clubs: { '7i': { picked: { ballSpeed: { n: 30, mean: 118, m2: 0 } } } }, shots: logged.slice(0, 40) },
        'B|d1': { player: 'B', date: 'd1', hand: 'L', updatedAt: '', clubs: { '7i': { picked: { ballSpeed: { n: 30, mean: 118, m2: 0 } } } }, shots: logged.slice(40) }
      }
    }
    const newbie = (face: number) => Array.from({ length: 4 }, () =>
      S('7i', { ballSpeed: 118, clubSpeed: 92.2, smashFactor: 1.28, launchAngle: 17, spinRate: 7000, carry: 150, offline: 4, faceAngle: face }))
    const costs = (hand: 'R' | 'L', face: number) =>
      targetGrade.gradeSession!(newbie(face), { mode: 'live', context: { hand, memory: null, date: '2026-12-07', player: 'New', master } }).clubs.find((c) => c.club === '7i')?.costs ?? []
    const rh = costs('R', 4)
    const lh = costs('L', -4)
    ok(rh.length >= 2 && rh.some((c) => c.key === 'sm' && /smash 1\.28 vs/.test(c.text)) && rh.some((c) => c.key === 'fa' && /4° open/.test(c.text)),
      `new golfer's costly numbers named from the master (${rh.map((c) => `${c.text} ~${Math.round(c.points)}`).join(' · ')})`)
    ok(lh.some((c) => c.key === 'fa' && /4° open/.test(c.text)), 'left-hander\'s open face reads as open (master pools both hands)')
  }

  // Dec 1 2026: learn fast — by 3 shots the target is mostly the golfer's own
  {
    const long = (c: number) => S('7i', { ballSpeed: 120, launchAngle: 16.5, spinRate: 7000, carry: c, offline: 0, clubSpeed: 87 })
    const g0 = grade([long(150)], 'R', null, '2026-12-06').shots
    const ids = [long(150), long(150), long(150), long(150)]
    const g4 = grade(ids, 'R', null, '2026-12-06').shots
    const t1 = g0[Object.keys(g0)[0]]?.live?.target
    const t4 = g4[ids[3].id]?.live?.target
    ok(typeof t1 === 'number' && typeof t4 === 'number' && Math.abs(t4 - 150) < Math.abs(t1 - 150) * 0.2, `after 3 shots the target sits on the golfer's own carry (${t1?.toFixed(1)} → ${t4?.toFixed(1)}, own 150)`)
  }

  // Dec 1 2026: all-time rating — harder to climb than to fall, consistency counts
  {
    const run = (a: number, na: number, b: number, nb: number) => {
      const shots = [...Array(na).fill({ club: '7i', grade: a }), ...Array(nb).fill({ club: '7i', grade: b })]
      return buildRating([{ date: 'x', shots }]).overall ?? 0
    }
    const up = run(65, 30, 95, 30) - 65
    const down = 95 - run(95, 30, 65, 30)
    ok(up > 0 && down > up * 1.5, `climbing is slower than falling (+${up.toFixed(1)} vs −${down.toFixed(1)} over 30 shots)`)
    const steady = buildRating([{ date: 'x', shots: Array.from({ length: 40 }, () => ({ club: '7i', grade: 80 })) }]).overall ?? 0
    const wild = buildRating([{ date: 'x', shots: Array.from({ length: 40 }, (_, i) => ({ club: '7i', grade: i % 2 ? 95 : 65 })) }]).overall ?? 0
    ok(steady > wild + 3, `steady 80s beat an up-and-down 80 average (${steady.toFixed(1)} vs ${wild.toFixed(1)})`)
  }

  return { passed, failed, lines }
}

const argv = (globalThis as { process?: { argv?: string[] } }).process?.argv ?? []
if (/v3[\\/]checks\.ts$/.test(argv[1] ?? '')) {
  const r = runV3Checks()
  for (const line of r.lines) console.log(line)
  console.log(r.failed.length ? `${r.failed.length} FAILED` : `ALL PASSED (${r.passed})`)
  // npm test stops on a failure (Dec 2 2026)
  const proc = (globalThis as { process?: { exitCode?: number } }).process
  if (r.failed.length && proc) proc.exitCode = 1
}
