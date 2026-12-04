/**
 * What the app sends to sendaswing.com for the golfer's member page (/user/, plugin 0.3.0, Dec 3 2026).
 * Numbers only, a few KB: per-club averages, recent sessions, the rating trend and records.
 * Never videos, never raw shots. Built from the same graded days as the rating (useRating).
 */
import { isNoClub, toClubKey } from '../../../../shared/clubs'
import type { Rating } from '../scorecard/rating'
import type { SessionGrade, Shot, ShotMetrics } from '../scorecard/types'

export interface GradedDay { date: string; shots: Shot[]; grades: SessionGrade | null }

export interface OnlineSummary {
  handed: '' | 'Right' | 'Left'
  scoringModel: string
  shots: number
  rating: { overall: number | null; provisional: boolean; clubs: Record<string, number> }
  clubData: Record<string, Partial<Record<'rating' | 'shots' | 'grade' | 'carry' | 'carrySd' | 'bestCarry' | 'total' | 'ballSpeed' | 'clubSpeed' | 'smash' | 'launch' | 'spin' | 'offline' | 'offlineSd', number>>>
  sessions: Array<{ date: string; shots: number; grade: number | null; rating: number | null; clubs: string[] }>
  trend: Array<{ date: string; rating: number }>
  records: {
    fastestBallSpeed?: { mph: number; club: string; date: string }
    longestCarry?: { yards: number; club: string; date: string }
    highestGrade?: { grade: number; club: string; date: string }
    hundreds: number
  }
}

const AVG: Array<[keyof ShotMetrics, 'carry' | 'total' | 'ballSpeed' | 'clubSpeed' | 'smash' | 'launch' | 'spin' | 'offline']> = [
  ['carry', 'carry'], ['total', 'total'], ['ballSpeed', 'ballSpeed'], ['clubSpeed', 'clubSpeed'],
  ['smashFactor', 'smash'], ['launchAngle', 'launch'], ['spinRate', 'spin'], ['offline', 'offline']
]

const r1 = (v: number): number => Math.round(v * 10) / 10
const mean = (a: number[]): number => a.reduce((s, v) => s + v, 0) / a.length
const sd = (a: number[]): number => { const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length) }
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

export function buildSummary(days: GradedDay[], rating: Rating, handed: '' | 'Right' | 'Left', scoringModel: string): OnlineSummary {
  const perClub = new Map<string, { grades: number[]; m: Map<string, number[]> }>()
  const sessions: OnlineSummary['sessions'] = []
  const records: OnlineSummary['records'] = { hundreds: 0 }
  let shotCount = 0
  const trendBy = new Map(rating.trend.map((t) => [t.date, t.rating]))

  for (const d of days) {
    const grades: number[] = []
    const clubs = new Set<string>()
    for (const s of d.shots) {
      const g = d.grades?.shots[s.id]
      const total = (g?.final ?? g?.live)?.total
      if (g?.status !== 'graded' || !num(total)) continue
      shotCount++
      grades.push(total)
      if (Math.round(total) >= 100) records.hundreds++
      const club = isNoClub(s.club) ? '' : (toClubKey(s.club) || '')
      if (club) clubs.add(club)
      const m = s.metrics
      if (club && (!records.highestGrade || total > records.highestGrade.grade)) records.highestGrade = { grade: r1(total), club, date: d.date }
      if (num(m.ballSpeed) && (!records.fastestBallSpeed || m.ballSpeed > records.fastestBallSpeed.mph)) records.fastestBallSpeed = { mph: r1(m.ballSpeed), club, date: d.date }
      if (num(m.carry) && (!records.longestCarry || m.carry > records.longestCarry.yards)) records.longestCarry = { yards: r1(m.carry), club, date: d.date }
      if (!club) continue
      let c = perClub.get(club)
      if (!c) { c = { grades: [], m: new Map() }; perClub.set(club, c) }
      c.grades.push(total)
      for (const [k, out] of AVG) {
        const v = m[k]
        if (!num(v)) continue
        const list = c.m.get(out) ?? []
        list.push(v)
        c.m.set(out, list)
      }
    }
    if (grades.length) sessions.push({ date: d.date, shots: grades.length, grade: r1(mean(grades)), rating: trendBy.get(d.date) ?? null, clubs: [...clubs] })
  }

  const clubData: OnlineSummary['clubData'] = {}
  for (const [club, c] of perClub) {
    const row: OnlineSummary['clubData'][string] = { shots: c.grades.length, grade: r1(mean(c.grades)) }
    for (const [k, list] of c.m) row[k as 'carry'] = k === 'smash' ? Math.round(mean(list) * 100) / 100 : r1(mean(list))
    const carry = c.m.get('carry')
    if (carry && carry.length > 1) row.carrySd = r1(sd(carry))
    if (carry) row.bestCarry = r1(Math.max(...carry))
    const off = c.m.get('offline')
    if (off && off.length > 1) row.offlineSd = r1(sd(off))
    clubData[club] = row
  }
  const clubRatings: Record<string, number> = {}
  for (const c of rating.clubs) {
    clubRatings[c.club] = r1(c.rating)
    if (clubData[c.club]) clubData[c.club].rating = r1(c.rating)
  }

  return {
    handed,
    scoringModel,
    shots: shotCount,
    rating: { overall: rating.overall === undefined ? null : r1(rating.overall), provisional: rating.provisional, clubs: clubRatings },
    clubData,
    sessions: sessions.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 90),
    trend: rating.trend.filter((t) => /^\d{4}-\d{2}-\d{2}$/.test(t.date)).slice(-200).map((t) => ({ date: t.date, rating: r1(t.rating) })),
    records
  }
}
