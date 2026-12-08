/**
 * The golfer's all-time rating (lib/scorecard/rating.ts), from every earlier
 * day (each shot's saved grade, useScorecardHistory) plus today's live session.
 */
import { useEffect, useMemo } from 'react'
import { useScorecardStore } from '../../store/scorecardStore'
import { useScorecardHistory } from './useScorecardHistory'
import { useScorecard } from './useScorecard'
import { buildRating, type RatedShot, type Rating } from './rating'
import { isNoClub, toClubKey } from '../../../../shared/clubs'
import type { SessionGrade, Shot } from './types'
import { usePlayerStore } from '../../store/playerStore'
import { getScoringEngine } from './engine'
import { buildSummary, type GradedDay } from '../online/summary'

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

/**
 * Send the golfer's numbers to their sendaswing.com member page (Dec 3 2026). Only for profiles
 * linked to an account. Waits for a quiet minute after the last shot, then at most every
 * 5 minutes per golfer; the next app run sends again, so nothing is lost if the app closes first.
 * Every push is the whole summary (built from all graded days), a few KB.
 */
const PUSH_QUIET_MS = 60_000
const PUSH_MIN_GAP_MS = 5 * 60_000
const pushTimers = new Map<string, ReturnType<typeof setTimeout>>()
const lastPush = new Map<string, { at: number; sig: string }>()

function schedulePush(player: string, days: GradedDay[], rating: Rating): void {
  const profile = usePlayerStore.getState().players.find((p) => p.name.toLowerCase() === player.toLowerCase())
  const accountId = profile?.onlineAccountId
  if (!accountId) return
  const api = (window as any).electronAPI?.online
  if (!api?.push) return
  const key = player.toLowerCase()
  // Engine + scoring model, e.g. "target-grade 3.1" (Dec 5 2026; grades from older models keep theirs)
  const engine = getScoringEngine()
  const summary = buildSummary(days, rating, profile.handedness, engine ? `${engine.id} ${engine.version}` : '')
  const sig = JSON.stringify(summary)
  const prev = lastPush.get(key)
  if (prev?.sig === sig) return
  const old = pushTimers.get(key)
  if (old) clearTimeout(old)
  const wait = Math.max(PUSH_QUIET_MS, prev ? prev.at + PUSH_MIN_GAP_MS - Date.now() : 0)
  pushTimers.set(key, setTimeout(() => {
    pushTimers.delete(key)
    lastPush.set(key, { at: Date.now(), sig })
    void api.push(accountId, summary).catch(() => null)
  }, wait))
}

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

  // …and the golfer's member page on sendaswing.com, if their profile is linked
  useEffect(() => {
    if (loading || !rating || !player) return
    const days: GradedDay[] = [...graded]
    if (shots.length && date) days.push({ date, shots, grades: session })
    schedulePush(player, days, rating)
  }, [rating, loading, player, graded, shots, session, date])

  return { rating, loading }
}
