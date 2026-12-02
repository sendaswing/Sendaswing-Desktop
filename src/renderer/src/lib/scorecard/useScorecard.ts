/**
 * Everything the Scorecard screen and the Capture widget derive from the
 * session: engine grades, what's been learned so far (saved sessions + today),
 * and "furthest from usual" for any shot. (No calibration since Nov 30 2026.)
 */
import { useMemo } from 'react'
import { useScorecardStore, gradeSessionNow } from '../../store/scorecardStore'
import { getScoringEngine } from './engine'
import {
  deviations, mergeAggs, savedAggs, summarize, type ClubAggs, type Deviation
} from './profile'
import type { SessionGrade, Shot } from './types'
import { useBag, usePlayerStore } from '../../store/playerStore'
import { handFrom } from './physics/anatomy'

/** Club picker before a player has set up a bag */
const STARTER_CLUBS = ['DR', '3W', '4H', '5i', '7i', '9i', 'PW', 'SW']

export function useScorecard() {
  const shots = useScorecardStore((s) => s.shots)
  const mode = useScorecardStore((s) => s.mode)
  const testShots = useScorecardStore((s) => s.testShots)
  const profile = useScorecardStore((s) => s.profile)
  const noClubProfile = useScorecardStore((s) => s.noClubProfile)
  const date = useScorecardStore((s) => s.date)
  const engine = getScoringEngine()
  const player = useScorecardStore((s) => s.player)
  /** The player's bag (Profile tab), or a starter set until they have one */
  const bag = useBag(player)
  const clubs = bag.length ? bag : STARTER_CLUBS

  // Engine v3 context: handedness (Profile tab) + memory of earlier sessions
  const memory = useScorecardStore((s) => s.memory)
  const handedness = usePlayerStore((s) => s.byName(player)?.handedness)
  const hand = handFrom(handedness)
  const master = useScorecardStore((s) => s.master)
  const session = useMemo<SessionGrade | null>(
    () => gradeSessionNow(shots, mode, testShots, { hand, memory, date: date || undefined, player, master }),
    [shots, mode, testShots, hand, memory, date, player, master]
  )

  const invalid = useMemo(
    () => new Set(Object.entries(session?.shots ?? {}).filter(([, g]) => g.status === 'invalid').map(([id]) => id)),
    [session]
  )
  /** Saved sessions other than today: the clubs + the no-club pattern (NO_CLUB) */
  const saved = useMemo(() => mergeAggs(savedAggs(profile, date), savedAggs(noClubProfile, date)), [profile, noClubProfile, date])
  /** Saved + today's valid shots: the golfer's numbers right now */
  const learned = useMemo<ClubAggs>(() => mergeAggs(saved, summarize(shots, invalid)), [saved, shots, invalid])

  /** The numbers on this shot furthest from the golfer's usual (baseline = everything before it). */
  const deviationsFor = (shot: Shot | null | undefined): Deviation[] => {
    if (!shot || invalid.has(shot.id)) return []
    const idx = shots.findIndex((s) => s.id === shot.id)
    const before = idx >= 0 ? shots.slice(0, idx) : shots
    return deviations(shot, mergeAggs(saved, summarize(before, invalid)))
  }

  return { engine, clubs, bag, player, shots, session, learned, deviationsFor, invalid, hand }
}

export function gradeColor(v: number | undefined): string {
  if (v === undefined) return 'text-white/20'
  if (v >= 90) return 'text-emerald-300'
  if (v >= 75) return 'text-white'
  if (v >= 50) return 'text-amber-300'
  return 'text-red-300'
}
