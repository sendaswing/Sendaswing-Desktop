/**
 * The all-time rating (Brendan, Dec 1 2026: "our scorecard is a replacement
 * of the handicap system"). One number per club and one overall, built from
 * EVERY graded shot the golfer has ever hit, in order:
 *
 *  - Each shot moves the club's rating toward its grade. Early on a shot moves
 *    it a lot; after ~60 shots each one is 1/60th (a rolling all-time memory,
 *    so it can still change).
 *  - Like golf, it gets harder to go up the better you are: a shot above the
 *    rating only counts fully while the rating is under 60, 60% at 80, 40% at
 *    90 and a quarter past 97. Shots below always count in full.
 *  - "How consistent are you really?" The rating is the average MINUS half
 *    the spread of your grades: two golfers who average 80, one steady and
 *    one all over the place, don't get the same number.
 *  - No-club shots count for the club they look like, at half weight.
 *  - Overall = the club ratings weighted like the Scorecard's overall grade
 *    (driver, woods, irons, scoring clubs), each club counting fully once it
 *    has 20 shots. Provisional until 20 shots in all.
 *
 * Pure TypeScript.
 */
import { GROUP_WEIGHTS, specFor, type Group } from './engines/golfSkillRating'

export const RATING = {
  window: 60,
  climbFrom: 60,
  climbSpan: 50,
  climbMin: 0.25,
  consistencyK: 0.5,
  guessWeight: 0.5,
  clubMinShots: 5,
  clubFullShots: 20,
  provisionalShots: 20
}

export interface ClubRating {
  club: string
  /** The all-time rating, 0–100 */
  rating: number
  /** Average grade (rolling) and spread of grades */
  mean: number
  spread: number
  /** Shots counted (guessed no-club shots count half) */
  shots: number
  group?: Group
}

export interface Rating {
  overall?: number
  provisional: boolean
  /** Shots counted in all */
  shots: number
  /** Spread of all grades (how consistent overall) */
  spread?: number
  clubs: ClubRating[]
  /** The overall rating after each day, oldest first (for a trend) */
  trend: Array<{ date: string; rating: number }>
}

interface State { n: number; mu: number; v: number }

const clamp = (x: number, lo = 0, hi = 100): number => Math.max(lo, Math.min(hi, x))

function step(st: State | undefined, g: number, w: number): State {
  if (!st || st.n <= 0) return { n: w, mu: g, v: 0 }
  const n = st.n + w
  let a = w / Math.min(n, RATING.window)
  if (g > st.mu) a *= clamp(1 - (st.mu - RATING.climbFrom) / RATING.climbSpan, RATING.climbMin, 1)
  const d = g - st.mu
  return { n, mu: st.mu + a * d, v: (1 - a) * (st.v + a * d * d) }
}

const rate = (st: State): number => clamp(st.mu - RATING.consistencyK * Math.sqrt(st.v))

export interface RatedShot { club: string; grade: number; guessed?: boolean }

/** Build the rating from every day's graded shots, oldest day first. */
export function buildRating(days: Array<{ date: string; shots: RatedShot[] }>): Rating {
  const clubs = new Map<string, State>()
  let all: State | undefined
  const trend: Rating['trend'] = []
  const overallOf = (): { overall?: number; shots: number } => {
    let wSum = 0
    let sum = 0
    let shots = 0
    for (const [club, st] of clubs) {
      shots += st.n
      if (st.n < RATING.clubMinShots) continue
      const group = specFor(club)?.group
      const w = (group ? GROUP_WEIGHTS[group] : 0.1) * Math.min(1, st.n / RATING.clubFullShots)
      wSum += w
      sum += w * rate(st)
    }
    return { overall: wSum ? sum / wSum : undefined, shots }
  }
  for (const day of days) {
    for (const s of day.shots) {
      if (!Number.isFinite(s.grade) || !s.club) continue
      const w = s.guessed ? RATING.guessWeight : 1
      clubs.set(s.club, step(clubs.get(s.club), s.grade, w))
      all = step(all, s.grade, w)
    }
    const o = overallOf()
    if (o.overall !== undefined) trend.push({ date: day.date, rating: Math.round(o.overall * 10) / 10 })
  }
  const o = overallOf()
  return {
    overall: o.overall,
    provisional: o.shots < RATING.provisionalShots,
    shots: Math.round(o.shots * 10) / 10,
    spread: all ? Math.sqrt(all.v) : undefined,
    clubs: [...clubs.entries()]
      .map(([club, st]) => ({ club, rating: rate(st), mean: st.mu, spread: Math.sqrt(st.v), shots: Math.round(st.n * 10) / 10, group: specFor(club)?.group }))
      .sort((a, b) => b.shots - a.shots),
    trend
  }
}
