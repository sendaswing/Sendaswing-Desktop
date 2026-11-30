/**
 * Small Scorecard panel on the Capture screen, so scoring runs alongside the
 * cameras: club for the next shots, the latest shot's grade, the running
 * grade for that club, and what was furthest from usual.
 *
 * It only reads the Scorecard store — it never touches the cameras or the
 * capture buffers (cameras always come first). Screen-scan import of sim
 * data will feed the same store later.
 */
import React from 'react'
import { Target, ChevronDown, ChevronUp, X, ExternalLink } from 'lucide-react'
import { cn } from '../../lib/utils/cn'
import { useScorecardStore } from '../../store/scorecardStore'
import { useUiStore } from '../../store/uiStore'
import { useScorecard, gradeColor } from '../../lib/scorecard/useScorecard'
import { ClubPicker } from './ClubPicker'

export function ScorecardWidget() {
  const open = useScorecardStore((s) => s.widgetOpen)
  const collapsed = useScorecardStore((s) => s.widgetCollapsed)
  const setOpen = useScorecardStore((s) => s.setWidgetOpen)
  const setCollapsed = useScorecardStore((s) => s.setWidgetCollapsed)
  const currentClub = useScorecardStore((s) => s.currentClub)
  const setClub = useScorecardStore((s) => s.setClub)
  const setRoute = useUiStore((s) => s.setRoute)
  const { clubs, shots, session, learned, calibration, deviationsFor } = useScorecard()

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        title="Show the Scorecard panel"
        className="absolute bottom-3 right-3 z-20 flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-black/70 border border-white/10 text-xs text-white/70 hover:text-white"
      >
        <Target size={13} className="text-accent-400" /> Scorecard
      </button>
    )
  }

  const last = shots[shots.length - 1]
  const lastGrade = last ? session?.shots[last.id] : undefined
  const clubGrade = session?.clubs.find((c) => c.club === currentClub)
  const devs = last ? deviationsFor(last) : []

  return (
    <div className="absolute bottom-3 right-3 z-20 w-64 rounded-xl bg-surface-900/90 backdrop-blur border border-white/10 shadow-xl text-white/80">
      <div className="flex items-center gap-1.5 px-3 py-2">
        <Target size={14} className="text-accent-400" />
        <span className="text-xs font-semibold">Scorecard</span>
        {collapsed && last && (
          <span className={cn('ml-1 text-xs font-semibold', gradeColor(lastGrade?.live?.total))}>
            {lastGrade?.live ? Math.round(lastGrade.live.total) : '—'}
          </span>
        )}
        <span className="flex-1" />
        <button onClick={() => setCollapsed(!collapsed)} className="p-1 rounded text-white/40 hover:text-white hover:bg-white/10" title={collapsed ? 'Expand' : 'Collapse'}>
          {collapsed ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>
        <button onClick={() => setOpen(false)} className="p-1 rounded text-white/40 hover:text-white hover:bg-white/10" title="Hide (a Scorecard button stays in the corner)">
          <X size={13} />
        </button>
      </div>

      {!collapsed && (
        <div className="px-3 pb-3 flex flex-col gap-2.5">
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-white/40">Club</span>
            <ClubPicker compact clubs={clubs} value={currentClub} onChange={setClub} learned={learned} />
          </div>

          {!calibration.complete && (
            <p className="text-[11px] text-amber-200/80">Calibrating: {calibration.done} of {calibration.needed} {calibration.club} shots</p>
          )}

          {last ? (
            <div className="flex items-end gap-3">
              <div className="flex flex-col">
                <span className="text-[10px] uppercase tracking-wider text-white/35">Last shot</span>
                <span className={cn('text-3xl font-bold leading-none', gradeColor(lastGrade?.live?.total))}>
                  {lastGrade?.live ? Math.round(lastGrade.live.total) : lastGrade?.status === 'baseline' ? '…' : '—'}
                </span>
              </div>
              <div className="flex flex-col text-[11px] text-white/45 min-w-0">
                <span className="truncate">{last.club}{last.metrics.carry !== undefined ? ` · ${Math.round(last.metrics.carry)} yd` : ''}</span>
                {clubGrade?.running !== undefined && <span>Running <span className="text-white/75">{Math.round(clubGrade.running)}</span></span>}
                <span>{shots.length} shot{shots.length === 1 ? '' : 's'} today</span>
              </div>
            </div>
          ) : (
            <p className="text-[11px] text-white/40">No shots yet today. Shots show up here as they come in.</p>
          )}

          {devs.length > 0 && (
            <ul className="flex flex-col gap-0.5">
              {devs.map((d) => <li key={d.metric} className="text-[11px] text-amber-200/80 leading-snug">• {d.text}</li>)}
            </ul>
          )}

          <div className="flex items-center justify-between text-[10px] text-white/30">
            <span>Screen scan coming soon</span>
            <button onClick={() => setRoute('scorecard')} className="flex items-center gap-1 text-white/50 hover:text-white">
              Open Scorecard <ExternalLink size={10} />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
