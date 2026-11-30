/**
 * Everything the Scorecard screen and the Capture widget derive from the
 * session: engine grades, what's been learned so far (saved sessions + today),
 * calibration progress, and "furthest from usual" for any shot.
 */
import { useMemo } from 'react'
import { useScorecardStore, gradeSessionNow } from '../../store/scorecardStore'
import { getScoringEngine } from './engine'
import {
  CALIBRATED_SHOTS, CALIBRATION_CLUB, clubShotCount, deviations, mergeAggs, savedAggs, summarize, type ClubAggs, type Deviation
} from './profile'
import type { SessionGrade, Shot } from './types'

const FALLBACK_CLUBS = ['Driver', '3 Wood', 'Hybrid', '5 Iron', '7 Iron', '9 Iron', 'PW', 'SW']

export function useScorecard() {
  const shots = useScorecardStore((s) => s.shots)
  const mode = useScorecardStore((s) => s.mode)
  const testShots = useScorecardStore((s) => s.testShots)
  const profile = useScorecardStore((s) => s.profile)
  const date = useScorecardStore((s) => s.date)
  const engine = getScoringEngine()
  const clubs = engine?.clubs ?? FALLBACK_CLUBS

  const session = useMemo<SessionGrade | null>(() => gradeSessionNow(shots, mode, testShots), [shots, mode, testShots])

  const invalid = useMemo(
    () => new Set(Object.entries(session?.shots ?? {}).filter(([, g]) => g.status === 'invalid').map(([id]) => id)),
    [session]
  )
  /** Saved sessions other than today */
  const saved = useMemo(() => savedAggs(profile, date), [profile, date])
  /** Saved + today's valid shots: the golfer's numbers right now */
  const learned = useMemo<ClubAggs>(() => mergeAggs(saved, summarize(shots, invalid)), [saved, shots, invalid])

  const calibration = useMemo(() => {
    const done = Math.min(CALIBRATED_SHOTS, clubShotCount(learned, CALIBRATION_CLUB))
    return { club: CALIBRATION_CLUB, done, needed: CALIBRATED_SHOTS, complete: done >= CALIBRATED_SHOTS }
  }, [learned])

  /** The numbers on this shot furthest from the golfer's usual (baseline = everything before it). */
  const deviationsFor = (shot: Shot | null | undefined): Deviation[] => {
    if (!shot || invalid.has(shot.id)) return []
    const idx = shots.findIndex((s) => s.id === shot.id)
    const before = idx >= 0 ? shots.slice(0, idx) : shots
    return deviations(shot, mergeAggs(saved, summarize(before, invalid)))
  }

  return { engine, clubs, shots, session, learned, calibration, deviationsFor, invalid }
}

export function gradeColor(v: number | undefined): string {
  if (v === undefined) return 'text-white/20'
  if (v >= 90) return 'text-emerald-300'
  if (v >= 75) return 'text-white'
  if (v >= 50) return 'text-amber-300'
  return 'text-red-300'
}
