/**
 * The golfer's Scorecard memory (engine v3, Brendan Nov 30 2026).
 *
 * Saved by main (ipc/scorecard.ts) as <DB>/<Player>/scorecard-memory.json:
 * one entry per session date, so saving the same session again never counts
 * it twice. For every club key — and NOCLUB for shots with no club — a
 * session entry keeps:
 *  - what the target learning needs: carry ÷ physics target (ratio), ball
 *    speed, smash and club speed of the shots fit to learn from, and the
 *    golfer's own launch / spin vs the club's ideal (launchOff, spinRatio);
 *  - the target at the end of the session (TARGET TRACKING over time);
 *  - the session's main pattern ("face closed → misses left"), so the engine
 *    can say when the same thing keeps coming back.
 *
 * Learning moves the TARGET, never the strictness of the grade (D20).
 */
import { addValue, combine, sdOf, type Agg } from '../profile'
import type { SessionPattern } from '../types'

export interface PoolMemory {
  /** Shots graded with this club (or no club) that session */
  shots: number
  /** Carry ÷ physics target at the shot's own ball speed (shots fit to learn from) */
  ratio?: Agg
  ballSpeed?: Agg
  smash?: Agg
  clubSpeed?: Agg
  /**
   * The golfer's own launch and spin with this club (Dec 1 2026), speed-free:
   * launch − the club's ideal launch at that shot's ball speed (°), and
   * spin ÷ the ideal spin at that ball speed. Muscleback vs game-improvement
   * irons show up here (more spin / less) without any setting.
   */
  launchOff?: Agg
  spinRatio?: Agg
  /** Target carry (yd) and the ball speed (mph) it was set for, at the end of the session */
  target?: number
  targetBallSpeed?: number
  /** Session grade for this club */
  grade?: number
  /** The session's main pattern, if there was one */
  pattern?: Pick<SessionPattern, 'key' | 'sign' | 'count' | 'of' | 'avgValue' | 'metric' | 'avgSideYd' | 'avgDepthYd'>
}

export interface SessionMemory {
  date: string
  updatedAt: string
  hand: 'R' | 'L'
  /** Club key or NOCLUB → that session's numbers */
  pools: Record<string, PoolMemory>
  /** The whole session's main pattern */
  pattern?: PoolMemory['pattern']
  overall?: number
}

export interface ScorecardMemory {
  version: 1
  player: string | null
  updatedAt: string
  /** date (YYYY-MM-DD) → that session */
  sessions: Record<string, SessionMemory>
}

export function asMemory(x: unknown): ScorecardMemory | null {
  const m = x as ScorecardMemory | null
  if (!m || typeof m !== 'object' || !m.sessions || typeof m.sessions !== 'object') return null
  return m
}

/** Learning numbers for one pool, all saved sessions combined (except one date). */
export interface PoolPrior {
  ratio?: Agg
  ballSpeed?: Agg
  smash?: Agg
  clubSpeed?: Agg
  launchOff?: Agg
  spinRatio?: Agg
}

/**
 * Recent sessions count more (Dec 4 2026, Brendan: learned targets follow the
 * clubs actually being played — switch to a hotter set for a while and the
 * targets move with it). Each earlier session with this club counts this
 * share of the one after it: the newest earlier session in full, the one
 * before ×0.6, then ×0.36… After 3 sessions with new clubs the old ones are
 * down to about a fifth.
 */
export const SESSION_DECAY = 0.6

/** An Agg counted at weight w (same mean and spread, fewer shots' worth) */
const weigh = (a: Agg | undefined, w: number): Agg | undefined => (a && a.n && w < 1 ? { n: a.n * w, mean: a.mean, m2: a.m2 * w } : a)

export function priorFor(memory: ScorecardMemory | null, pool: string, exceptDate?: string): PoolPrior {
  const out: PoolPrior = {}
  if (!memory) return out
  const list = Object.entries(memory.sessions)
    .filter(([date, s]) => date !== exceptDate && !!s?.pools?.[pool])
    .sort((a, b) => b[0].localeCompare(a[0]))
  list.forEach(([, s], i) => {
    const p = s.pools[pool]
    const w = SESSION_DECAY ** i
    out.ratio = combine(out.ratio, weigh(p.ratio, w))
    out.ballSpeed = combine(out.ballSpeed, weigh(p.ballSpeed, w))
    out.smash = combine(out.smash, weigh(p.smash, w))
    out.clubSpeed = combine(out.clubSpeed, weigh(p.clubSpeed, w))
    out.launchOff = combine(out.launchOff, weigh(p.launchOff, w))
    out.spinRatio = combine(out.spinRatio, weigh(p.spinRatio, w))
  })
  return out
}

/** Target over time for one pool, oldest first (saved sessions except `exceptDate`). */
export function targetTrack(memory: ScorecardMemory | null, pool: string, exceptDate?: string): Array<{ date: string; target: number; ballSpeed: number; shots: number }> {
  if (!memory) return []
  return Object.entries(memory.sessions)
    .filter(([date, s]) => date !== exceptDate && typeof s?.pools?.[pool]?.target === 'number')
    .map(([date, s]) => ({ date, target: s.pools[pool].target!, ballSpeed: s.pools[pool].targetBallSpeed ?? 0, shots: s.pools[pool].shots ?? 0 }))
    .sort((a, b) => a.date.localeCompare(b.date))
}

/** How many of the last `lastN` earlier sessions (with this pool) had the same main pattern. */
export function recurring(
  memory: ScorecardMemory | null, pool: string | null, key: string, sign: number, exceptDate?: string, lastN = 5
): { sessions: number; of: number } | undefined {
  if (!memory) return undefined
  const list = Object.entries(memory.sessions)
    .filter(([date, s]) => date !== exceptDate && (pool ? !!s?.pools?.[pool] : true))
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, lastN)
  if (!list.length) return undefined
  const same = list.filter(([, s]) => {
    const p = pool ? s.pools[pool]?.pattern : s.pattern
    return p?.key === key && p.sign === sign
  }).length
  return { sessions: same, of: list.length }
}

export { addValue, combine, sdOf, type Agg }
