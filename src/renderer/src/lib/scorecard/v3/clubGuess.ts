/**
 * Which club was that? (Brendan, Dec 1 2026.) With no club picked, the
 * engine reads each shot and picks the club it most looks like out of the
 * whole bag-list: driver, woods, hybrids, 3–9 irons, then degree wedges from
 * 44° to 60° for anything shorter than a 9 iron (a modern 9 iron is ~40°, so
 * "PW / GW / SW" names mean too many different lofts to guess between).
 *
 * Each club's expected numbers, best source first:
 *  1. this golfer's own shots with that club picked (memory);
 *  2. the master scorecard (every golfer on this PC: v3/master.ts);
 *  3. the tour table (physics/tourTable.ts), with ball speed scaled to the
 *     golfer's speed (from their own clubs, else everyone's, else 85% of tour).
 * A shot's cost against a club = how many "spreads" its ball speed, launch and
 * spin are from that club's expected numbers.
 *
 * Club changes: golfers hit a few in a row with one club. The guesses for a
 * session are smoothed (Viterbi): staying on the same club is free, switching
 * costs SWITCH_COST, so one odd shot doesn't flip the guess, but a real change
 * (ball speed and launch jump together) does. `switched` marks those changes.
 */
import type { ShotMetrics } from '../types'
import { idealLaunch, tourRow, type TourRow } from '../physics/tourTable'
import { sdOf, type Agg } from '../profile'
import { MASTER_MIN_SHOTS, masterFor, type MasterAggs, type MasterTotals } from './master'

export const GUESS_CLUBS = [
  'DR', '3W', '5W', '7W', '3H', '4H', '5H',
  '3i', '4i', '5i', '6i', '7i', '8i', '9i',
  '44deg', '46deg', '48deg', '50deg', '52deg', '54deg', '56deg', '58deg', '60deg'
]

export const GUESS_TUNING = {
  /** Cost of switching club between two no-club shots in a row */
  switchCost: 3,
  /** Speed vs tour when nothing is known about the golfer */
  defaultSpeedFactor: 0.85,
  /** Spread of the speed factor: own data / everyone's / default */
  speedSd: { own: 0.04, master: 0.08, none: 0.15 },
  /** Launch spread (°) and spin spread (log) by source */
  launchSd: { own: 2.5, master: 3, tour: 3.5 },
  spinSd: { own: 0.16, master: 0.2, tour: 0.28 },
  /** Shots needed before a source is trusted */
  ownMin: 3,
  /** Master shots for a club (guessed ones count GUESS_WEIGHT) before it's used: MASTER_MIN_SHOTS (20, Brendan Dec 1 2026) */
  masterMin: MASTER_MIN_SHOTS
}

/** What the guesser knows about the golfer's own clubs (club picked) */
export interface OwnClub { ballSpeed?: Agg; launchOff?: Agg; spinRatio?: Agg }

export interface GuessContext {
  own?: Record<string, OwnClub>
  master?: MasterTotals | null
}

export interface ClubGuess {
  club: string
  /** 0–1 */
  conf: number
  /** The guess differs from the previous no-club shot's */
  switched: boolean
  /** Best few, cheapest first */
  ranked: Array<{ club: string; cost: number }>
}

const ROWS: Array<{ club: string; row: TourRow }> = GUESS_CLUBS
  .map((club) => ({ club, row: tourRow(club) }))
  .filter((x): x is { club: string; row: TourRow } => !!x.row)

/** How fast this golfer swings compared with the tour, and how sure we are */
function speedFactor(ctx: GuessContext): { f: number; sd: number } {
  const T = GUESS_TUNING
  const fromOwn: Array<{ f: number; n: number }> = []
  for (const { club, row } of ROWS) {
    const a = ctx.own?.[club]?.ballSpeed
    if (a && a.n >= T.ownMin) fromOwn.push({ f: a.mean / row.ballSpeed, n: a.n })
  }
  if (fromOwn.length) {
    const n = fromOwn.reduce((s, x) => s + x.n, 0)
    return { f: fromOwn.reduce((s, x) => s + x.f * x.n, 0) / n, sd: T.speedSd.own }
  }
  const fromMaster: Array<{ f: number; n: number }> = []
  for (const { club, row } of ROWS) {
    const a = masterFor(ctx.master, club).aggs.ballSpeed
    if (a && a.n >= T.masterMin) fromMaster.push({ f: a.mean / row.ballSpeed, n: a.n })
  }
  if (fromMaster.length) {
    const n = fromMaster.reduce((s, x) => s + x.n, 0)
    return { f: fromMaster.reduce((s, x) => s + x.f * x.n, 0) / n, sd: T.speedSd.master }
  }
  return { f: T.defaultSpeedFactor, sd: T.speedSd.none }
}

/** Cost of this shot being hit with each club (lower = more alike) */
export function clubCosts(m: ShotMetrics, ctx: GuessContext): Array<{ club: string; cost: number }> {
  const T = GUESS_TUNING
  const sf = speedFactor(ctx)
  const out: Array<{ club: string; cost: number }> = []
  for (const { club, row } of ROWS) {
    let cost = 0
    const own = ctx.own?.[club]
    // Everyone's numbers for this club, once it has enough shots
    const mx = masterFor(ctx.master, club)
    const mas: MasterAggs = mx.n >= T.masterMin ? mx.aggs : {}
    // Ball speed
    let vExp = row.ballSpeed * sf.f
    let vSd = Math.max(3, vExp * sf.sd)
    if (own?.ballSpeed && own.ballSpeed.n >= T.ownMin) {
      vExp = own.ballSpeed.mean
      vSd = Math.max(3, sdOf(own.ballSpeed), vExp * 0.04)
    }
    const v = m.ballSpeed ?? vExp
    if (m.ballSpeed !== undefined) cost += ((m.ballSpeed - vExp) / vSd) ** 2
    // Launch
    if (m.launchAngle !== undefined) {
      const ideal = idealLaunch(row, v)
      let lExp = ideal.launch
      let lSd = T.launchSd.tour
      if (own?.launchOff && own.launchOff.n >= T.ownMin) { lExp = ideal.launch + own.launchOff.mean; lSd = T.launchSd.own }
      else if (mas.launchOff?.n) { lExp = ideal.launch + mas.launchOff.mean; lSd = T.launchSd.master }
      else if (mas.launch?.n) { lExp = mas.launch.mean; lSd = T.launchSd.master }
      cost += ((m.launchAngle - lExp) / lSd) ** 2
    }
    // Spin (in log: 10% off is the same miss for a driver as a wedge)
    if (m.spinRate !== undefined && m.spinRate > 0) {
      const ideal = idealLaunch(row, v)
      let sExp = ideal.spin
      let sSd = T.spinSd.tour
      if (own?.spinRatio && own.spinRatio.n >= T.ownMin) { sExp = ideal.spin * own.spinRatio.mean; sSd = T.spinSd.own }
      else if (mas.spinRatio?.n) { sExp = ideal.spin * mas.spinRatio.mean; sSd = T.spinSd.master }
      else if (mas.spin?.n) { sExp = mas.spin.mean; sSd = T.spinSd.master }
      cost += (Math.log(m.spinRate / sExp) / sSd) ** 2
    }
    out.push({ club, cost })
  }
  return out
}

/** Guess every no-club shot of a session, in order, smoothing out one-off flips. */
export function guessClubs(seq: ShotMetrics[], ctx: GuessContext): ClubGuess[] {
  if (!seq.length) return []
  const T = GUESS_TUNING
  const costs = seq.map((m) => clubCosts(m, ctx))
  const K = ROWS.length
  // Viterbi
  const best: number[][] = []
  const back: number[][] = []
  for (let t = 0; t < seq.length; t++) {
    best.push(new Array(K).fill(Infinity))
    back.push(new Array(K).fill(0))
    for (let k = 0; k < K; k++) {
      const c = costs[t][k].cost
      if (t === 0) { best[t][k] = c; continue }
      let bv = Infinity
      let bi = 0
      for (let j = 0; j < K; j++) {
        const v = best[t - 1][j] + (j === k ? 0 : T.switchCost)
        if (v < bv) { bv = v; bi = j }
      }
      best[t][k] = bv + c
      back[t][k] = bi
    }
  }
  const path = new Array<number>(seq.length)
  let last = 0
  for (let k = 1; k < K; k++) if (best[seq.length - 1][k] < best[seq.length - 1][last]) last = k
  path[seq.length - 1] = last
  for (let t = seq.length - 1; t > 0; t--) path[t - 1] = back[t][path[t]]

  return seq.map((_, t) => {
    const ranked = [...costs[t]].sort((a, b) => a.cost - b.cost)
    // How sure: this shot's own evidence for the chosen club vs everything else
    const w = costs[t].map((x) => Math.exp(-(x.cost - ranked[0].cost) / 2))
    const sum = w.reduce((a, b) => a + b, 0)
    const k = path[t]
    return {
      club: ROWS[k].club,
      conf: sum ? w[k] / sum : 0,
      switched: t > 0 && path[t - 1] !== k,
      ranked: ranked.slice(0, 4)
    }
  })
}
