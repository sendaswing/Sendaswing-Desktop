/**
 * Practice stats for the Home screen, worked out from the recordings folder
 * (the Day/Swing groups from swings.ts). Nothing is stored: every number comes
 * from the files that are there right now.
 *
 *  - A "session" is a day with at least one swing (for one player, a day with
 *    at least one of their swings).
 *  - Weeks start on Monday.
 *  - Pass a player name to get that player's numbers only (matched like the
 *    player folders: case-insensitive).
 */
import { dayKeyOf, type Day, type Swing } from './swings'

export interface DayCount {
  swings: number
  clips: number
}

export interface WeekCount {
  /** Monday of that week (local, YYYY-MM-DD). */
  weekKey: string
  start: Date
  swings: number
  sessions: number
}

export interface PlayerCount {
  player: string
  swings: number
  sessions: number
  lastDayKey: string
}

export interface PracticeStats {
  byDay: Map<string, DayCount>
  totalSwings: number
  totalClips: number
  sessions: number
  firstDayKey: string | null
  lastDayKey: string | null

  thisWeekSwings: number
  thisWeekSessions: number
  lastWeekSwings: number
  lastWeekSessions: number
  last30Swings: number
  last30Sessions: number

  /** Days in a row with a session, ending today (or yesterday if nothing yet today). */
  dayStreak: number
  longestDayStreak: number
  /** Weeks in a row with at least one session, ending this week (or last week). */
  weekStreak: number

  avgSwingsPerSession: number
  /** 0 = Monday … 6 = Sunday; null when there are no sessions. */
  busiestWeekday: number | null
  busiestWeekdaySessions: number
  bestDayKey: string | null
  bestDaySwings: number

  angles: { FO: number; DL: number; other: number }
  /** Oldest → newest, ending with this week. */
  weekly: WeekCount[]
  /** Last 30 days, most swings first (only when no player filter). */
  topPlayers: PlayerCount[]
}

export const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

const DAY_MS = 86_400_000

export function parseDayKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
}

/** Monday of the week containing d (local midnight). */
export function startOfWeek(d: Date): Date {
  const day = (d.getDay() + 6) % 7 // Monday = 0
  return addDays(d, -day)
}

/** Whole days from a to b (local dates, DST-safe). */
export function daysBetween(a: Date, b: Date): number {
  const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())
  const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())
  return Math.round((ub - ua) / DAY_MS)
}

const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase()

/** Swings for one player (or all swings when player is undefined). */
export function swingsFor(day: Day, player?: string | null): Swing[] {
  if (player === undefined) return day.swings
  const p = norm(player)
  return day.swings.filter((s) => norm(s.player) === p)
}

export function computeStats(days: Day[], player?: string | null, now: Date = new Date()): PracticeStats {
  const byDay = new Map<string, DayCount>()
  const weekdaySessions = [0, 0, 0, 0, 0, 0, 0]
  const angles = { FO: 0, DL: 0, other: 0 }
  const players = new Map<string, PlayerCount & { days: Set<string> }>()
  let totalSwings = 0
  let totalClips = 0
  let bestDayKey: string | null = null
  let bestDaySwings = 0

  const todayKey = dayKeyOf(now)
  const thisWeek = startOfWeek(now)
  const lastWeek = addDays(thisWeek, -7)
  const thisWeekKey = dayKeyOf(thisWeek)
  const lastWeekKey = dayKeyOf(lastWeek)
  const cutoff30Key = dayKeyOf(addDays(now, -29))

  let thisWeekSwings = 0, thisWeekSessions = 0, lastWeekSwings = 0, lastWeekSessions = 0
  let last30Swings = 0, last30Sessions = 0

  for (const day of days) {
    const swings = swingsFor(day, player)
    if (swings.length === 0) continue
    const clips = swings.reduce((n, s) => n + s.clips.length, 0)
    byDay.set(day.dayKey, { swings: swings.length, clips })
    totalSwings += swings.length
    totalClips += clips
    weekdaySessions[(day.date.getDay() + 6) % 7]++
    if (swings.length > bestDaySwings) { bestDaySwings = swings.length; bestDayKey = day.dayKey }

    for (const s of swings) {
      for (const c of s.clips) {
        if (c.cameraAngle === 'FO') angles.FO++
        else if (c.cameraAngle === 'DL') angles.DL++
        else angles.other++
      }
    }

    const wk = dayKeyOf(startOfWeek(day.date))
    if (wk === thisWeekKey && day.dayKey <= todayKey) { thisWeekSwings += swings.length; thisWeekSessions++ }
    else if (wk === lastWeekKey) { lastWeekSwings += swings.length; lastWeekSessions++ }
    const in30 = day.dayKey >= cutoff30Key && day.dayKey <= todayKey
    if (in30) { last30Swings += swings.length; last30Sessions++ }

    if (player === undefined && in30) {
      for (const s of swings) {
        if (!s.player) continue
        const k = norm(s.player)
        let pc = players.get(k)
        if (!pc) {
          pc = { player: s.player, swings: 0, sessions: 0, lastDayKey: '', days: new Set<string>() }
          players.set(k, pc)
        }
        pc.swings++
        pc.days.add(day.dayKey)
        if (day.dayKey > pc.lastDayKey) pc.lastDayKey = day.dayKey
      }
    }
  }

  const topPlayers: PlayerCount[] = [...players.values()]
    .map(({ days: d, ...pc }) => ({ ...pc, sessions: d.size }))
    .sort((a, b) => b.swings - a.swings)

  const keys = [...byDay.keys()].sort() // oldest → newest
  const sessions = keys.length

  // Day streaks
  let longestDayStreak = 0
  let run = 0
  let prev: Date | null = null
  for (const k of keys) {
    const d = parseDayKey(k)
    run = prev && daysBetween(prev, d) === 1 ? run + 1 : 1
    longestDayStreak = Math.max(longestDayStreak, run)
    prev = d
  }
  let dayStreak = 0
  {
    let cursor = byDay.has(todayKey) ? new Date(now) : addDays(now, -1)
    while (byDay.has(dayKeyOf(cursor))) { dayStreak++; cursor = addDays(cursor, -1) }
  }

  // Week streak
  const weeksWithSessions = new Set(keys.map((k) => dayKeyOf(startOfWeek(parseDayKey(k)))))
  let weekStreak = 0
  {
    let cursor = weeksWithSessions.has(thisWeekKey) ? thisWeek : lastWeek
    while (weeksWithSessions.has(dayKeyOf(cursor))) { weekStreak++; cursor = addDays(cursor, -7) }
  }

  // Last 8 weeks
  const weekly: WeekCount[] = []
  for (let i = 7; i >= 0; i--) {
    const start = addDays(thisWeek, -7 * i)
    const weekKey = dayKeyOf(start)
    let swings = 0, sess = 0
    for (let d = 0; d < 7; d++) {
      const c = byDay.get(dayKeyOf(addDays(start, d)))
      if (c) { swings += c.swings; sess++ }
    }
    weekly.push({ weekKey, start, swings, sessions: sess })
  }

  let busiestWeekday: number | null = null
  let busiestWeekdaySessions = 0
  weekdaySessions.forEach((n, i) => {
    if (n > busiestWeekdaySessions) { busiestWeekdaySessions = n; busiestWeekday = i }
  })

  return {
    byDay,
    totalSwings,
    totalClips,
    sessions,
    firstDayKey: keys[0] ?? null,
    lastDayKey: keys[keys.length - 1] ?? null,
    thisWeekSwings,
    thisWeekSessions,
    lastWeekSwings,
    lastWeekSessions,
    last30Swings,
    last30Sessions,
    dayStreak,
    longestDayStreak,
    weekStreak,
    avgSwingsPerSession: sessions ? totalSwings / sessions : 0,
    busiestWeekday,
    busiestWeekdaySessions,
    bestDayKey,
    bestDaySwings,
    angles,
    weekly,
    topPlayers
  }
}

/** Newest swing for a player, and their newest swing from an EARLIER day (for "compare to last session"). */
export function latestAndPrevious(days: Day[], player: string): { latest: Swing | null; previous: Swing | null } {
  let latest: Swing | null = null
  for (const day of days) { // newest day first
    const swings = swingsFor(day, player) // newest swing first
    if (swings.length === 0) continue
    if (!latest) { latest = swings[0]; continue }
    return { latest, previous: swings[0] }
  }
  return { latest, previous: null }
}

/** Player names that appear in the recordings, most recently seen first. */
export function playersInRecordings(days: Day[]): string[] {
  const seen = new Map<string, string>()
  for (const day of days) {
    for (const s of day.swings) {
      if (s.player && !seen.has(norm(s.player))) seen.set(norm(s.player), s.player)
    }
  }
  return [...seen.values()]
}

/** "today", "yesterday", "3 days ago", "2 weeks ago", "4 months ago". */
export function relativeDay(key: string, now: Date = new Date()): string {
  const n = daysBetween(parseDayKey(key), now)
  if (n <= 0) return 'today'
  if (n === 1) return 'yesterday'
  if (n < 14) return `${n} days ago`
  if (n < 60) return `${Math.round(n / 7)} weeks ago`
  if (n < 730) return `${Math.round(n / 30)} months ago`
  return `${Math.round(n / 365)} years ago`
}

export function shortDate(key: string, withYear = false): string {
  const d = parseDayKey(key)
  const opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }
  if (withYear || d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric'
  return d.toLocaleDateString(undefined, opts)
}
