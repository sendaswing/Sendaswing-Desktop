/**
 * The all-time rating (Brendan, Dec 1 2026: "our scorecard is a replacement
 * of the handicap system"). One number per club and one overall, built from
 * EVERY graded shot the golfer has ever hit, in order:
 *
 *  - Each shot moves the club's rating toward its grade. Early on a shot moves
 *    it a lot; later each one counts 1/window, and the window GROWS with the
 *    shots hit (Brendan, Dec 5 2026: "the more shots a player has hit, the
 *    bigger the fade"): 60 shots at the start, 160 at 400 shots, 300 from 960.
 *  - It gets harder to go up the better you are, but gently (Dec 5 2026: higher
 *    but not perfect scores are encouraging, no "skill-based matchmaking"
 *    pinning everyone near 60): a shot above the rating counts fully while the
 *    rating is under 80, 80% at 90, 60% at 100. Shots below always count in full.
 *  - "How consistent are you really?" The rating is the average MINUS a
 *    quarter of the spread of your grades: two golfers who average 80, one
 *    steady and one all over the place, don't get the same number.
 *  - No-club shots count for the club they look like, at half weight.
 *  - Overall = the club ratings averaged within each group (driver, woods &
 *    hybrids, long irons, mid irons, scoring clubs), then the groups weighted
 *    like the Scorecard's session grade, so a bag of wedges doesn't outweigh
 *    the driver. A club counts fully once it has 20 shots. Provisional until
 *    20 shots in all.
 *
 * Pure TypeScript.
 */
import { GROUP_WEIGHTS, specFor, type Group } from './engines/golfSkillRating'

export const RATING = {
  /** Fade window: min(windowMax, window + shots ÷ windowGrowth) (Dec 5 2026, was a fixed 60) */
  window: 60,
  windowGrowth: 4,
  windowMax: 300,
  /** Climbing above the rating counts fully under 80, 80% at 90, 60% at 100 (was 60 / floor 0.25) */
  climbFrom: 80,
  climbSpan: 50,
  climbMin: 0.6,
  /** Rating = average − this × spread (was 0.5) */
  consistencyK: 0.25,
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
  const window = Math.min(RATING.windowMax, RATING.window + n / RATING.windowGrowth)
  let a = w / Math.min(n, window)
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
    let shots = 0
    // Clubs averaged within their group first (each weighted by how settled it is),
    // then the group weight counted ONCE per group, like the session's overall grade
    const groups = new Map<string, { weight: number; sum: number; w: number }>()
    for (const [club, st] of clubs) {
      shots += st.n
      if (st.n < RATING.clubMinShots) continue
      const group = specFor(club)?.group
      const key = group ?? 'Other'
      const g = groups.get(key) ?? { weight: group ? GROUP_WEIGHTS[group] : 0.1, sum: 0, w: 0 }
      const w = Math.min(1, st.n / RATING.clubFullShots)
      g.sum += w * rate(st)
      g.w += w
      groups.set(key, g)
    }
    let wSum = 0
    let sum = 0
    for (const g of groups.values()) {
      if (!g.w) continue
      // A group whose clubs are all still settling counts less (as before, per club)
      const settled = Math.min(1, g.w)
      wSum += g.weight * settled
      sum += g.weight * settled * (g.sum / g.w)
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
