/**
 * The Scorecard shot(s) hit with a saved swing video (Analyze footer, Dec 1 2026).
 *
 * 1. Linked: the swing index says which shots go with this file (written by
 *    lib/scorecard/swingLink.ts when the shot and the swing landed together).
 * 2. Otherwise, matched by time: a captured swing saved a few seconds after a
 *    launch-monitor shot of the same golfer (swings captured before linking
 *    existed, or a link that missed). Shown as "matched by time".
 *
 * Each shot is graded the way the Scorecard grades its day (that day's shots,
 * the golfer's memory and handedness), so the grade matches the Scorecard tab.
 * Today's session for the active golfer comes straight from the live store.
 */
import { useEffect, useMemo, useState } from 'react'
import { useScorecardStore, gradeSessionNow, scoringContext, type SessionFile } from '../../store/scorecardStore'
import { useSwingDbStore } from '../../store/swingDbStore'
import { asMemory, type ScorecardMemory } from './v3/memory'
import type { ScoringMode, SessionGrade, Shot, ShotGrade, ClubSessionGrade } from './types'
import { poolKey } from './profile'

const api = (): any => (window as any).electronAPI

/** Time match for unlinked captures: shot from this long before the file was saved… */
const TIME_BEFORE_MS = 25000
/** …to this long after (screen reading can be 10–15 s behind the strike; the file is saved ~5 s after it) */
const TIME_AFTER_MS = 20000

export interface ClipShot {
  shot: Shot
  grade?: ShotGrade
  /** The club (or no-club) row of that day */
  club?: ClubSessionGrade
  /** Shot n of `of` that day */
  n: number
  of: number
  player: string | null
  date: string
  how: 'linked' | 'time'
}

interface Day { shots: Shot[]; memory: ScorecardMemory | null; mode: ScoringMode; testShots: number }

interface Info {
  kind?: string
  player?: string | null
  date?: string
  createdAt?: string
  duration?: number
  shots: Array<{ id: string; player: string | null; date: string }>
}

export function useClipShots(filePath: string | null | undefined): { loading: boolean; items: ClipShot[] } {
  const version = useSwingDbStore((s) => s.version)
  // The live session: today's shots for the active golfer
  const liveShots = useScorecardStore((s) => s.shots)
  const livePlayer = useScorecardStore((s) => s.player)
  const liveDate = useScorecardStore((s) => s.date)
  const liveMemory = useScorecardStore((s) => s.memory)
  const liveMode = useScorecardStore((s) => s.mode)
  const liveTest = useScorecardStore((s) => s.testShots)

  const [info, setInfo] = useState<Info | null>(null)
  const [days, setDays] = useState<Record<string, Day>>({})
  const [loading, setLoading] = useState(false)

  // Which shots go with this file
  useEffect(() => {
    let cancelled = false
    setInfo(null)
    if (!filePath) return
    setLoading(true)
    void api()?.swings?.get?.(filePath)
      .then((r: Info | null) => { if (!cancelled) setInfo(r ?? null) })
      .catch(() => { if (!cancelled) setInfo(null) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [filePath, version])

  // The days those shots are in (not today's live session: that's in the store)
  const wanted = useMemo(() => {
    if (!info) return [] as Array<{ player: string | null; date: string }>
    const list = info.shots.length
      ? info.shots.map((l) => ({ player: l.player ?? null, date: l.date }))
      : info.kind === 'capture' && info.date ? [{ player: info.player ?? null, date: info.date }] : []
    const seen = new Set<string>()
    return list.filter((d) => {
      const k = `${d.player ?? ''}|${d.date}`
      if (seen.has(k) || (d.date === liveDate && (d.player ?? null) === (livePlayer ?? null))) return false
      seen.add(k)
      return true
    })
  }, [info, liveDate, livePlayer])

  useEffect(() => {
    let cancelled = false
    for (const d of wanted) {
      const k = `${d.player ?? ''}|${d.date}`
      if (days[k]) continue
      void api()?.scorecard?.day?.(d.player, d.date).then((r: { session: unknown; memory: unknown; master?: unknown } | null) => {
        if (cancelled) return
        const s = r?.session as SessionFile | null
        setDays((prev) => ({
          ...prev,
          [k]: {
            shots: Array.isArray(s?.shots) ? s!.shots : [],
            memory: asMemory(r?.memory),
            mode: 'live',
            testShots: 15
          }
        }))
      }).catch(() => { /* no scorecard that day */ })
    }
    return () => { cancelled = true }
  }, [wanted]) // eslint-disable-line react-hooks/exhaustive-deps

  const items = useMemo<ClipShot[]>(() => {
    if (!info) return []
    const dayFor = (player: string | null, date: string): Day | undefined =>
      date === liveDate && (player ?? null) === (livePlayer ?? null)
        ? { shots: liveShots, memory: liveMemory, mode: liveMode, testShots: liveTest }
        : days[`${player ?? ''}|${date}`]
    const graded = new Map<string, SessionGrade | null>()
    const gradeOf = (player: string | null, date: string, d: Day): SessionGrade | null => {
      const k = `${player ?? ''}|${date}`
      if (!graded.has(k)) graded.set(k, gradeSessionNow(d.shots, d.mode, d.testShots, scoringContext(player, d.memory, date)))
      return graded.get(k) ?? null
    }
    const build = (shot: Shot, d: Day, player: string | null, date: string, how: ClipShot['how']): ClipShot => {
      const g = gradeOf(player, date, d)
      return {
        shot,
        grade: g?.shots[shot.id],
        club: g?.clubs.find((c) => c.club === poolKey(shot.club)),
        n: d.shots.findIndex((x) => x.id === shot.id) + 1,
        of: d.shots.length,
        player,
        date,
        how
      }
    }

    // 1. Linked
    if (info.shots.length) {
      const out: ClipShot[] = []
      for (const l of info.shots) {
        const d = dayFor(l.player ?? null, l.date)
        const shot = d?.shots.find((x) => x.id === l.id)
        if (d && shot) out.push(build(shot, d, l.player ?? null, l.date, 'linked'))
      }
      return out
    }

    // 2. Matched by time (captures only)
    if (info.kind !== 'capture' || !info.date || !info.createdAt) return []
    const player = info.player ?? null
    const d = dayFor(player, info.date)
    const saved = Date.parse(info.createdAt)
    if (!d || !Number.isFinite(saved)) return []
    const lenMs = Math.max(0, (info.duration ?? 0) * 1000)
    const from = saved - lenMs - TIME_BEFORE_MS
    const to = saved + TIME_AFTER_MS
    const near = d.shots
      .filter((x) => x.source === 'launch-monitor' || x.source === 'screen-scan')
      .map((x) => ({ x, at: Date.parse(x.at) }))
      .filter((o) => Number.isFinite(o.at) && o.at >= from && o.at <= to)
    if (!near.length) return []
    // A Buffered swing (a few seconds long) is one shot: the closest. A long Standard take can hold several.
    if (lenMs <= 15000) {
      const best = near.sort((a, b) => Math.abs(a.at - saved) - Math.abs(b.at - saved))[0]
      return [build(best.x, d, player, info.date, 'time')]
    }
    return near.sort((a, b) => a.at - b.at).map((o) => build(o.x, d, player, info.date!, 'time'))
  }, [info, days, liveShots, livePlayer, liveDate, liveMemory, liveMode, liveTest])

  return { loading, items }
}
