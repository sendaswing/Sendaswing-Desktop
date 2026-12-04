/**
 * The Scorecard strip in the middle of Capture's footer (Brendan, Nov 30
 * 2026: it used to float over the cameras and covered them). One line: the
 * last shot's grade, the running grade for the club being hit (or No club),
 * the overall session grade, and what was furthest from usual. The club
 * itself is picked with Capture's club button on the left of the footer.
 *
 * It only reads the Scorecard store — it never touches the cameras or the
 * capture buffers (cameras always come first). Screen-scan import of sim
 * data will feed the same store later.
 */
import React from 'react'
import { Target, X, ExternalLink, PictureInPicture2 } from 'lucide-react'
import { toggleMiniWindow } from './mini/miniWindow'
import { cn } from '../../lib/utils/cn'
import { useScorecardStore } from '../../store/scorecardStore'
import { useUiStore } from '../../store/uiStore'
import { useScorecard, gradeColor } from '../../lib/scorecard/useScorecard'
import { clubLabel } from '../../../../shared/clubs'
import { poolKey } from '../../lib/scorecard/profile'
import { useRating } from '../../lib/scorecard/useRating'

function Score({ label, value, big = false, title }: { label: string; value: number | undefined; big?: boolean; title?: string }) {
  return (
    <span className="flex items-baseline gap-1.5 shrink-0" title={title}>
      <span className="text-[10px] text-white/40 whitespace-nowrap">{label}</span>
      <span className={cn('font-bold tabular-nums leading-none', big ? 'text-xl' : 'text-sm', gradeColor(value))}>
        {value === undefined ? '—' : Math.round(value)}
      </span>
    </span>
  )
}

/**
 * `onOpen` (Dec 1 2026): clicking the strip opens the Scorecard popup above the
 * footer (Capture / Analyze give it); without it the strip opens the tab.
 * `popupOpen` highlights the strip while its popup shows.
 */
export function ScorecardWidget({ onOpen, popupOpen = false }: { onOpen?: () => void; popupOpen?: boolean } = {}) {
  const open = useScorecardStore((s) => s.widgetOpen)
  const setOpen = useScorecardStore((s) => s.setWidgetOpen)
  const currentClub = useScorecardStore((s) => s.currentClub)
  const setRoute = useUiStore((s) => s.setRoute)
  const { shots, session, deviationsFor } = useScorecard()
  const { rating } = useRating()
  const openDetails = onOpen ?? (() => setRoute('scorecard'))

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        title="Show the Scorecard"
        className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs text-white/45 hover:text-white hover:bg-white/5"
      >
        <Target size={13} className="text-accent-400" /> Scorecard
      </button>
    )
  }

  const last = shots[shots.length - 1]
  const lastGrade = last ? session?.shots[last.id] : undefined
  // The club being hit now (no club / OTHER → the No club row)
  const pool = poolKey(currentClub)
  const clubGrade = session?.clubs.find((c) => c.club === pool)
  const overall = session?.overall?.grade
  const dev = last ? deviationsFor(last)[0] : undefined
  // Engine v3: the main cause of the last shot's miss (when it wasn't on target)
  const cause = lastGrade?.diagnosis && !/^On target/.test(lastGrade.diagnosis.summary) ? lastGrade.diagnosis.causes[0] : undefined
  const lastText = lastGrade?.status === 'baseline' ? 'Setting baseline' : lastGrade?.message

  return (
    <div data-scorecard-strip className={cn('flex items-center gap-3 min-w-0 max-w-full h-9 pl-2.5 pr-1 rounded-full border', popupOpen ? 'bg-white/[0.08] border-accent-400/50' : 'bg-white/[0.04] border-white/10')}>
      <button onClick={openDetails} title="Scorecard details" className="flex items-center gap-3 min-w-0 text-left">
      <span className="flex items-center gap-1.5 shrink-0 text-xs font-semibold text-white/70 hover:text-white">
        <Target size={14} className="text-accent-400" /> Scorecard
      </span>
      <span className="w-px h-5 bg-white/10 shrink-0" />
      {last ? (
        <>
          <Score
            label="Shot"
            big
            value={lastGrade?.live?.total}
            title={[`${clubLabel(last.club) || 'No club'}${last.metrics.carry !== undefined ? ` · ${Math.round(last.metrics.carry)} yd` : ''}`, lastText].filter(Boolean).join(' · ')}
          />
          <Score label={clubLabel(pool)} value={clubGrade?.running ?? clubGrade?.grade} title={`Running grade: ${clubLabel(pool)}`} />
          <Score label="Session" value={overall} title={session?.overall?.note ?? 'Overall grade for the session'} />
          {cause
            ? <span className="text-[11px] text-amber-200/80 truncate min-w-0 max-w-[340px]" title={lastGrade?.diagnosis?.summary}>{lastGrade?.diagnosis?.line ?? cause.text}</span>
            : dev && <span className="text-[11px] text-amber-200/80 truncate min-w-0 max-w-[260px]" title={dev.text}>{dev.text}</span>}
          <span className="text-[10px] text-white/30 shrink-0">{shots.length} shot{shots.length === 1 ? '' : 's'}</span>
        </>
      ) : (
        <span className="text-[11px] text-white/40 truncate">No shots yet today · grades show here as shots come in</span>
      )}
      {rating?.overall !== undefined && (
        <Score label="All-time" value={rating.overall} title={`All-time rating: every shot you've hit${rating.provisional ? ' (provisional)' : ''}`} />
      )}
      </button>
      <span className="flex items-center shrink-0">
        <button onClick={toggleMiniWindow} className="p-1.5 rounded-full text-white/35 hover:text-white hover:bg-white/10" title="Scorecard mini window (stays on top of the sim)">
          <PictureInPicture2 size={12} />
        </button>
        <button onClick={() => setRoute('scorecard')} className="p-1.5 rounded-full text-white/35 hover:text-white hover:bg-white/10" title="Open the Scorecard">
          <ExternalLink size={12} />
        </button>
        <button onClick={() => setOpen(false)} className="p-1.5 rounded-full text-white/35 hover:text-white hover:bg-white/10" title="Hide the Scorecard strip">
          <X size={12} />
        </button>
      </span>
    </div>
  )
}
