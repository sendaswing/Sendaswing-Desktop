/**
 * The golfer's shot history for the Scorecard plot: every earlier day's
 * session file (main: scorecard:history), run through the engine so each shot
 * has its grade and the carry it was aimed at, then turned into miss points
 * (lib/scorecard/analysis.ts). Reloads when the player or the day changes;
 * today's shots come from the live session instead.
 *
 * Scoring model 3.1 (Dec 5 2026): shots keep the grade saved with them when
 * they were hit (v3/frozen.ts), so old days are no longer regraded by today's
 * engine, and they're worked out once per load, not again after every shot.
 * Only shots saved before 3.1 (no saved grade) get a fresh grade.
 */
import { useEffect, useMemo, useState } from 'react'
import { useScorecardStore, scoringContext } from '../../store/scorecardStore'
import { getScoringEngine } from './engine'
import { canonicalClub } from './profile'
import { missPoint, type MissPoint } from './analysis'
import type { SessionGrade, Shot } from './types'

const api = (): any => (window as any).electronAPI

interface HistoryDay { date: string; shots: Shot[] }

function isShot(x: any): x is Shot {
  return !!x && typeof x.id === 'string' && !!x.metrics && typeof x.metrics === 'object'
}

export function useScorecardHistory(): { points: MissPoint[]; days: number; loading: boolean; graded: Array<{ date: string; shots: Shot[]; grades: SessionGrade | null }> } {
  const player = useScorecardStore((s) => s.player)
  const date = useScorecardStore((s) => s.date)
  const loaded = useScorecardStore((s) => s.loaded)
  const memory = useScorecardStore((s) => s.memory)
  const [days, setDays] = useState<HistoryDay[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!loaded) return
    let cancelled = false
    setLoading(true)
    Promise.resolve(api()?.scorecard?.history?.(player ?? null))
      .then((r: unknown) => {
        if (cancelled) return
        const list = Array.isArray(r) ? r : []
        setDays(list.map((d: any) => ({
          date: String(d?.date ?? ''),
          shots: (Array.isArray(d?.shots) ? d.shots : []).filter(isShot).map((s: Shot) => ({ ...s, club: s.club ? canonicalClub(s.club) : '' }))
        })))
      })
      .catch(() => { if (!cancelled) setDays([]) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [player, date, loaded])

  // Every earlier day through the engine: saved grades stand, only pre-3.1 shots get a fresh one.
  // The memory at load time is enough (saved grades don't depend on it), so this runs once per
  // load, not after every shot (Scorecard audit #2)
  const graded = useMemo(() => {
    const engine = getScoringEngine()
    const mem = useScorecardStore.getState().memory ?? memory
    return days.map((d) => {
      let grades: SessionGrade | null = null
      try {
        grades = engine?.gradeSession?.(d.shots, { mode: 'live', context: scoringContext(player, mem, d.date) }) ?? null
      } catch {
        grades = null
      }
      return { date: d.date, shots: d.shots, grades }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, player])

  const points = useMemo(() => {
    const out: MissPoint[] = []
    for (const d of graded) {
      for (const s of d.shots) {
        const g = d.grades?.shots[s.id]
        const p = missPoint(s, g?.final ?? g?.live, d.date, false)
        if (p) out.push(p)
      }
    }
    return out
  }, [graded])

  return { points, days: days.length, loading, graded }
}
