/**
 * The golfer's all-time rating (lib/scorecard/rating.ts), from every earlier
 * day (regraded, useScorecardHistory) plus today's live session.
 */
import { useEffect, useMemo } from 'react'
import { useScorecardStore } from '../../store/scorecardStore'
import { useScorecardHistory } from './useScorecardHistory'
import { useScorecard } from './useScorecard'
import { buildRating, type RatedShot, type Rating } from './rating'
import { isNoClub, toClubKey } from '../../../../shared/clubs'
import type { SessionGrade, Shot } from './types'

function rated(shots: Shot[], grades: SessionGrade | null): RatedShot[] {
  const out: RatedShot[] = []
  for (const s of shots) {
    const g = grades?.shots[s.id]
    const total = (g?.final ?? g?.live)?.total
    if (g?.status !== 'graded' || total === undefined) continue
    if (isNoClub(s.club)) {
      if (g.guess?.club) out.push({ club: g.guess.club, grade: total, guessed: true })
    } else {
      out.push({ club: toClubKey(s.club) || s.club, grade: total })
    }
  }
  return out
}

/** Last rating saved per golfer this run, so several screens using the hook don't all write */
const lastSaved = new Map<string, string>()

export function useRating(): { rating: Rating | null; loading: boolean } {
  const player = useScorecardStore((s) => s.player)
  const { graded, loading } = useScorecardHistory()
  const { shots, session } = useScorecard()
  const date = useScorecardStore((s) => s.date)
  const rating = useMemo(() => {
    const days = graded.map((d) => ({ date: d.date, shots: rated(d.shots, d.grades) }))
    if (shots.length) days.push({ date: date || 'today', shots: rated(shots, session) })
    const r = buildRating(days)
    return r.clubs.length ? r : null
  }, [graded, shots, session, date])

  // Keep the login list's score up to date (scorecard-ratings.json, Dec 2 2026)
  useEffect(() => {
    if (loading || !rating) return
    const key = (player ?? '').toLowerCase()
    const r = { overall: rating.overall, provisional: rating.provisional, shots: rating.shots }
    const sig = JSON.stringify(r)
    if (lastSaved.get(key) === sig) return
    lastSaved.set(key, sig)
    void (window as any).electronAPI?.scorecard?.saveRating?.(player ?? null, r)
  }, [rating, loading, player])

  return { rating, loading }
}
