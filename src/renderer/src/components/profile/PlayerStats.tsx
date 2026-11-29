import React, { useMemo } from 'react'
import { Columns, Play } from 'lucide-react'
import { SessionMap } from '../home/SessionMap'
import { Metric } from '../home/ActivityCard'
import {
  computeStats, latestAndPrevious, relativeDay, shortDate, parseDayKey, addDays, daysBetween, WEEKDAY_NAMES
} from '../../lib/home/stats'
import { dayKeyOf, type Day } from '../../lib/home/swings'
import { openSwing, compareSwings } from '../../lib/home/openSwing'

/**
 * One player's practice numbers, worked out live from their recordings
 * (matched by player folder name). Used on the Profile tab and in Home's
 * player widget.
 */
function KV({ k, v }: { k: string; v: string }) {
  if (!v.trim()) return null
  return (
    <div className="flex gap-3 text-xs py-1 border-t border-white/5 first:border-t-0">
      <span className="text-white/45 w-28 shrink-0">{k}</span>
      <span className="text-white/80 min-w-0 break-words">{v}</span>
    </div>
  )
}

export function PlayerStats({
  days, name, clientSince, weeks = 12, onDayClick, showDetails = true
}: {
  days: Day[]
  name: string
  /** Profile's "client since" (YYYY-MM-DD); falls back to the first recording. */
  clientSince?: string
  weeks?: number
  onDayClick?: (dayKey: string) => void
  showDetails?: boolean
}) {
  const s = useMemo(() => computeStats(days, name), [days, name])
  const pair = useMemo(() => latestAndPrevious(days, name), [days, name])

  const last30Start = dayKeyOf(addDays(new Date(), -29))
  const in30 = [...s.byDay.keys()].filter((k) => k >= last30Start).length
  const daysSince = s.lastDayKey ? daysBetween(parseDayKey(s.lastDayKey), new Date()) : null
  const sinceKey = clientSince || s.firstDayKey

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-2">
        <Metric label="Sessions" value={s.sessions} sub={`${in30} in 30 days`} />
        <Metric label="Swings" value={s.totalSwings} sub={s.sessions ? `${s.avgSwingsPerSession.toFixed(1)} / session` : undefined} />
        <Metric
          label="Last seen"
          value={daysSince === null ? '—' : daysSince === 0 ? 'Today' : `${daysSince} day${daysSince === 1 ? '' : 's'}`}
          sub={daysSince === null ? 'no swings yet' : daysSince === 0 ? 'in today' : `ago · ${shortDate(s.lastDayKey!)}`}
        />
      </div>

      {s.sessions === 0 ? (
        <p className="text-xs text-white/40">No swings yet. Pick {name} as the player before capturing or importing and their sessions show up here.</p>
      ) : (
        <>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between">
              <h3 className="text-xs font-semibold text-white/70">Sessions</h3>
              <span className="text-[11px] text-white/35">last {weeks} weeks</span>
            </div>
            <SessionMap byDay={s.byDay} weeks={weeks} onDayClick={onDayClick} compact />
          </div>

          <div className="flex gap-2">
            {pair.latest && (
              <button
                onClick={() => openSwing(pair.latest!)}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-white/10 text-xs text-white/75 hover:text-white hover:border-white/30"
                title={`${pair.latest.label} · ${shortDate(pair.latest.dayKey)}`}
              >
                <Play size={13} /> Latest swing
              </button>
            )}
            <button
              onClick={() => pair.latest && pair.previous && compareSwings(pair.latest, pair.previous)}
              disabled={!pair.previous}
              className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-accent-500/15 border border-accent-500/30 text-xs font-semibold text-accent-400 hover:bg-accent-500/25 disabled:opacity-40 disabled:hover:bg-accent-500/15"
              title={pair.previous
                ? `${pair.latest!.label} (${shortDate(pair.latest!.dayKey)}) next to ${pair.previous.label} (${shortDate(pair.previous.dayKey)})`
                : 'Needs swings from two different days'}
            >
              <Columns size={13} /> Compare to last session
            </button>
          </div>

          {showDetails && (
            <div className="flex flex-col">
              {sinceKey && <KV k="Client since" v={`${shortDate(sinceKey, true)} · ${relativeDay(sinceKey)}`} />}
              <KV k="This week" v={`${s.thisWeekSwings} swings · ${s.thisWeekSessions} sessions`} />
              {s.busiestWeekday !== null && <KV k="Usually in on" v={`${WEEKDAY_NAMES[s.busiestWeekday]}s`} />}
              {s.bestDayKey && <KV k="Biggest session" v={`${s.bestDaySwings} swings · ${shortDate(s.bestDayKey)}`} />}
              {s.weekStreak > 1 && <KV k="Streak" v={`${s.weekStreak} weeks in a row`} />}
              {(s.angles.FO > 0 || s.angles.DL > 0) && <KV k="Angles" v={`FO ${s.angles.FO} · DL ${s.angles.DL}`} />}
            </div>
          )}
        </>
      )}
    </div>
  )
}
