/**
 * Checks for the d20 shot maker. Run: npx tsx src/renderer/src/lib/sim/d20Checks.ts
 * (also in npm test). `--table` prints the typical miss per roll and club.
 */
import { makeD20Shot } from './d20Shot'
import { tourRow } from '../scorecard/physics/tourTable'

let fails = 0
const check = (ok: boolean, what: string): void => {
  if (!ok) {
    fails++
    console.log('FAIL ' + what)
  }
}

const CLUBS = ['DR', '3W', '4H', '5i', '7i', '9i', 'PW', 'SW', '52deg', '3H']

// A natural 20 lands on the target, at full distance and at a shorter one.
for (const club of CLUBS) {
  const row = tourRow(club)!
  for (const target of [row.carry, Math.round(row.carry * 0.75)]) {
    const s = makeD20Shot({ club, target, roll: 20, seed: 1 })!
    check(Math.abs(s.flight.carry - target) < 0.5 && Math.abs(s.flight.offline) < 0.01, `${club} 20 at ${target}: carry ${s.flight.carry.toFixed(1)}`)
    check(!s.tooFar, `${club} ${target} not too far`)
  }
  // Past the club's full swing: flagged, and it lands short
  const far = makeD20Shot({ club, target: row.carry * 1.2, roll: 20, seed: 1 })!
  check(far.tooFar && far.flight.carry < row.carry * 1.2, `${club} too far flagged`)
}

// Same seed + roll → same shot; another seed → another shot.
const a = makeD20Shot({ club: '7i', target: 160, roll: 13, seed: 42 })!
const b = makeD20Shot({ club: '7i', target: 160, roll: 13, seed: 42 })!
const c = makeD20Shot({ club: '7i', target: 160, roll: 13, seed: 43 })!
check(JSON.stringify(a) === JSON.stringify(b), 'same seed, same shot')
check(a.flight.carry !== c.flight.carry, 'other seed, other shot')

// Higher rolls miss less, on average (distance from the target, many seeds).
function meanMiss(club: string, roll: number): { miss: number; offline: number; short: number } {
  const row = tourRow(club)!
  const target = row.carry
  let miss = 0, off = 0, short = 0
  const n = 400
  for (let i = 0; i < n; i++) {
    const s = makeD20Shot({ club, target, roll, seed: i * 7919 + 1 })!
    miss += Math.hypot(s.flight.carry - target, s.flight.offline)
    off += Math.abs(s.flight.offline)
    short += target - s.flight.carry
  }
  return { miss: miss / n, offline: off / n, short: short / n }
}
for (const club of ['DR', '7i', 'PW']) {
  let last = Infinity
  for (const roll of [2, 5, 8, 11, 14, 17, 19]) {
    const m = meanMiss(club, roll).miss
    check(m < last, `${club} roll ${roll} misses less than the roll below (${m.toFixed(1)})`)
    last = m
  }
  check(meanMiss(club, 1).miss > meanMiss(club, 2).miss, `${club} a 1 is worse than a 2`)
}

// Left-hander: the amateur lean mirrors.
let rSum = 0, lSum = 0
for (let i = 0; i < 300; i++) {
  rSum += makeD20Shot({ club: '7i', target: 172, roll: 4, seed: i })!.flight.offline
  lSum += makeD20Shot({ club: '7i', target: 172, roll: 4, seed: i, hand: 'L' })!.flight.offline
}
check(rSum > 0 && lSum < 0, 'slice lean right for a right-hander, left for a lefty')

check(makeD20Shot({ club: 'PT', target: 10, roll: 10, seed: 1 }) === null, 'putter: no full-shot numbers')

if (process.argv.includes('--table')) {
  for (const club of ['DR', '7i', 'PW']) {
    console.log(`\n${club} at ${tourRow(club)!.carry} yd: roll  avg miss  avg offline  avg short`)
    for (let roll = 1; roll <= 20; roll++) {
      const m = meanMiss(club, roll)
      console.log(`  ${String(roll).padStart(2)}   ${m.miss.toFixed(1).padStart(6)}   ${m.offline.toFixed(1).padStart(8)}   ${m.short.toFixed(1).padStart(8)}`)
    }
  }
}

console.log(fails ? `d20 shots: ${fails} failed` : 'd20 shots: all passed')
if (fails) process.exit(1)
