import React from 'react'
import { Activity, Flame, TrendingUp, TrendingDown, Minus, Trophy, CalendarDays, Camera, Users } from 'lucide-react'
import { cn } from '../../lib/utils/cn'
import { SessionMap } from './SessionMap'
import { WEEKDAY_NAMES, shortDate, relativeDay, type PracticeStats } from '../../lib/home/stats'

/**
 * Home right rail: practice numbers for everything in the recordings folder.
 * Session map + this week vs last week + weekly bars + details.
 */
export function Metric({
  label, value, sub, trend
}: {
  label: string
  value: string | number
  sub?: string
  /** Positive = up vs the comparison, negative = down, 0 = same; undefined hides the arrow. */
  trend?: number
}) {
  return (
    <div className="flex flex-col gap-0.5 p-2.5 rounded-xl bg-forest-950/70 border border-white/[0.07] min-w-0">
      <span className="text-[10px] uppercase tracking-[0.08em] font-semibold text-gold-500/80 truncate">{label}</span>
      <span className="font-serif text-xl font-semibold text-white/90 leading-tight tabular-nums">{value}</span>
      {(sub || trend !== undefined) && (
        <span className={cn(
          'flex items-center gap-1 text-[11px] truncate',
          trend === undefined ? 'text-white/35' : trend > 0 ? 'text-emerald-300/90' : trend < 0 ? 'text-amber-400/90' : 'text-white/40'
        )}>
          {trend !== undefined && (trend > 0 ? <TrendingUp size={11} /> : trend < 0 ? <TrendingDown size={11} /> : <Minus size={11} />)}
          {sub}
        </span>
      )}
    </div>
  )
}

export function WeeklyBars({ weekly }: { weekly: PracticeStats['weekly'] }) {
  const max = Math.max(1, ...weekly.map((w) => w.swings))
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-end gap-1.5 h-16">
        {weekly.map((w, i) => {
          const pct = (w.swings / max) * 100
          const label = `Week of ${w.start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}: ${w.swings} swing${w.swings === 1 ? '' : 's'} in ${w.sessions} session${w.sessions === 1 ? '' : 's'}`
          return (
            <div key={w.weekKey} className="flex-1 h-full flex flex-col justify-end items-center gap-1" title={label}>
              {w.swings > 0 && <span className="text-[10px] leading-none text-white/45 tabular-nums">{w.swings}</span>}
              <div
                className={cn('w-full rounded-sm', i === weekly.length - 1 ? 'bg-gold-400' : 'bg-gold-500/45')}
                style={{ height: w.swings ? `${Math.max(6, pct)}%` : '2px', opacity: w.swings ? 1 : 0.3 }}
              />
            </div>
          )
        })}
      </div>
      <div className="flex justify-between text-[10px] text-white/30">
        <span>{weekly[0]?.start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
        <span>This week</span>
      </div>
    </div>
  )
}

function DetailRow({ icon: Icon, label, value, title }: { icon: React.ComponentType<any>; label: string; value: React.ReactNode; title?: string }) {
  return (
    <div className="flex items-center gap-2 py-1.5 border-t border-white/5 first:border-t-0 text-xs" title={title}>
      <Icon size={13} className="text-white/35 shrink-0" />
      <span className="text-white/50">{label}</span>
      <span className="flex-1" />
      <span className="text-white/80 text-right truncate">{value}</span>
    </div>
  )
}

function delta(now: number, before: number): { trend: number; text: string } {
  const d = now - before
  if (before === 0 && now === 0) return { trend: 0, text: 'same as last week' }
  if (d === 0) return { trend: 0, text: 'same as last week' }
  return { trend: d, text: `${d > 0 ? '+' : ''}${d} vs last week` }
}

export function ActivityCard({
  stats, onDayClick, onPlayerClick, bare = false
}: {
  stats: PracticeStats
  onDayClick: (dayKey: string) => void
  onPlayerClick: (player: string) => void
  /** No frame or title (inside a Home widget, which has its own). */
  bare?: boolean
}) {
  const s = stats
  const swingDelta = delta(s.thisWeekSwings, s.lastWeekSwings)
  const sessionDelta = delta(s.thisWeekSessions, s.lastWeekSessions)
  const angleTotal = s.angles.FO + s.angles.DL + s.angles.other

  return (
    <section aria-label="Practice activity" className={cn('flex flex-col gap-3', !bare && 'p-4 rounded-2xl bg-forest-850 border border-white/[0.07]')}>
      {!bare && <header className="flex items-center gap-2">
        <Activity size={15} className="text-gold-400" />
        <h2 className="text-sm font-semibold text-white/85">Activity</h2>
        <span className="flex-1" />
        <span className="text-[11px] text-white/35">All players</span>
      </header>}

      {s.sessions === 0 ? (
        <p className="text-xs text-white/45 py-4 text-center">Your practice calendar fills in as you record swings.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Metric label="Swings this week" value={s.thisWeekSwings} sub={swingDelta.text} trend={swingDelta.trend} />
            <Metric label="Sessions this week" value={s.thisWeekSessions} sub={sessionDelta.text} trend={sessionDelta.trend} />
            <Metric
              label="Day streak"
              value={s.dayStreak}
              sub={`best ${s.longestDayStreak} day${s.longestDayStreak === 1 ? '' : 's'}`}
            />
            <Metric
              label="Week streak"
              value={s.weekStreak}
              sub={s.weekStreak ? 'weeks in a row' : 'record this week'}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between">
              <h3 className="text-xs font-semibold text-white/70">Session map</h3>
              <span className="text-[11px] text-white/35">last 18 weeks · click a day</span>
            </div>
            <SessionMap byDay={s.byDay} weeks={18} onDayClick={onDayClick} />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between">
              <h3 className="text-xs font-semibold text-white/70">Swings per week</h3>
              <span className="text-[11px] text-white/35">last 8 weeks</span>
            </div>
            <WeeklyBars weekly={s.weekly} />
          </div>

          <div className="flex flex-col">
            <DetailRow icon={Flame} label="Last 30 days" value={`${s.last30Swings} swings · ${s.last30Sessions} sessions`} />
            <DetailRow
              icon={Activity}
              label="All time"
              value={`${s.totalSwings} swings · ${s.sessions} sessions`}
              title={s.firstDayKey ? `Since ${shortDate(s.firstDayKey, true)} · ${s.totalClips} clips` : undefined}
            />
            <DetailRow icon={TrendingUp} label="Average session" value={`${s.avgSwingsPerSession.toFixed(1)} swings`} />
            {s.busiestWeekday !== null && (
              <DetailRow
                icon={CalendarDays}
                label="Busiest day"
                value={`${WEEKDAY_NAMES[s.busiestWeekday]}s · ${s.busiestWeekdaySessions} sessions`}
              />
            )}
            {s.bestDayKey && (
              <DetailRow
                icon={Trophy}
                label="Biggest session"
                value={
                  <button onClick={() => onDayClick(s.bestDayKey!)} className="hover:text-white underline-offset-2 hover:underline">
                    {s.bestDaySwings} swings · {shortDate(s.bestDayKey)}
                  </button>
                }
              />
            )}
            {angleTotal > 0 && (
              <DetailRow
                icon={Camera}
                label="Camera angles"
                value={
                  <span className="flex items-center gap-2">
                    <span className="flex h-1.5 w-16 rounded-full overflow-hidden bg-white/5">
                      <span className="bg-gold-400" style={{ width: `${(s.angles.FO / angleTotal) * 100}%` }} />
                      <span className="bg-sky-400" style={{ width: `${(s.angles.DL / angleTotal) * 100}%` }} />
                    </span>
                    FO {s.angles.FO} · DL {s.angles.DL}{s.angles.other ? ` · other ${s.angles.other}` : ''}
                  </span>
                }
              />
            )}
          </div>

          {s.topPlayers.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <Users size={13} className="text-white/35" />
                <h3 className="text-xs font-semibold text-white/70">Players, last 30 days</h3>
              </div>
              {s.topPlayers.slice(0, 5).map((p) => {
                const pct = (p.swings / s.topPlayers[0].swings) * 100
                return (
                  <button
                    key={p.player}
                    onClick={() => onPlayerClick(p.player)}
                    title={`Show ${p.player}'s profile`}
                    className="group flex flex-col gap-1 text-left"
                  >
                    <span className="flex items-baseline gap-2 text-xs">
                      <span className="text-white/80 group-hover:text-white truncate">{p.player}</span>
                      <span className="flex-1" />
                      <span className="text-white/40 tabular-nums shrink-0">
                        {p.swings} swings · {p.sessions} sess · {relativeDay(p.lastDayKey)}
                      </span>
                    </span>
                    <span className="h-1 rounded-full bg-white/5 overflow-hidden">
                      <span className="block h-full bg-gold-500/60 group-hover:bg-gold-400" style={{ width: `${pct}%` }} />
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </>
      )}
    </section>
  )
}
