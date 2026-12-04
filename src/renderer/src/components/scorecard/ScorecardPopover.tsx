/**
 * The Scorecard popup above the footer of Capture and Analyze (Brendan,
 * Dec 1 2026): centred over the footer strip, it shows everything the
 * Scorecard knows about one shot — grade, shape, what happened, every number
 * (* = worked out), the grade breakdown — plus that club today, the session
 * and the golfer's all-time rating. ‹ › steps through the shots.
 *
 * Capture: today's shots, newest first. Analyze: the shot(s) hit with the
 * swing on screen, else today's shots. Read-only: it never touches cameras,
 * capture buffers or the video.
 */
import React, { useEffect, useMemo, useState } from 'react'
import { X, ExternalLink, ChevronLeft, ChevronRight, Link2, Clock } from 'lucide-react'
import { cn } from '../../lib/utils/cn'
import { useScorecard, gradeColor } from '../../lib/scorecard/useScorecard'
import { useRating } from '../../lib/scorecard/useRating'
import type { ClipShot } from '../../lib/scorecard/useClipShots'
import { MetricTiles, ScoreBreakdown, GradeRing, WhatHappened } from './ScorecardView'
import { HandednessPrompt } from './HandednessPrompt'
import { ClubBadge } from '../common/ClubBadge'
import { clubLabel, clubName, isNoClub, toClubKey } from '../../../../shared/clubs'
import { poolKey } from '../../lib/scorecard/profile'
import { useUiStore } from '../../store/uiStore'
import type { ClubSessionGrade, Shot, ShotGrade } from '../../lib/scorecard/types'

export interface PopoverItem {
  shot: Shot
  grade?: ShotGrade
  club?: ClubSessionGrade
  n: number
  of: number
  date: string
  how?: ClipShot['how']
}

function when(at: string): string {
  const d = new Date(at)
  return Number.isFinite(d.getTime()) ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''
}

function Stat({ label, value, sub, title }: { label: string; value: number | undefined; sub?: string; title?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-white/[0.03] border border-white/[0.06] px-3 py-2" title={title}>
      <span className="flex flex-col min-w-0">
        <span className="text-[11px] text-white/55 truncate">{label}</span>
        {sub && <span className="text-[10px] text-white/35 truncate">{sub}</span>}
      </span>
      <span className={cn('font-serif text-xl font-bold tabular-nums', gradeColor(value))}>{value === undefined ? '—' : Math.round(value)}</span>
    </div>
  )
}

/** The two scores that lead the popup (Dec 4 2026): all-time rating, then the session */
function BigScore({ kicker, value, sub, title }: { kicker: string; value: number | undefined; sub?: string; title?: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-forest-850 border border-gold-500/30 px-3 py-2.5 min-w-0" title={title}>
      <GradeRing value={value} size={72} />
      <span className="flex flex-col min-w-0">
        <span className="text-[11px] uppercase tracking-[0.08em] font-semibold text-gold-500">{kicker}</span>
        {sub && <span className="text-[11px] text-white/45 leading-snug">{sub}</span>}
      </span>
    </div>
  )
}

/** Today's shots as popover items, newest first */
export function useTodayItems(): PopoverItem[] {
  const { shots, session } = useScorecard()
  return useMemo(() => {
    const out: PopoverItem[] = []
    shots.forEach((shot, i) => {
      out.push({
        shot,
        grade: session?.shots[shot.id],
        club: session?.clubs.find((c) => c.club === poolKey(shot.club)),
        n: i + 1,
        of: shots.length,
        date: ''
      })
    })
    return out.reverse()
  }, [shots, session])
}

export function ScorecardPopover({ items, title, onClose }: { items: PopoverItem[]; title?: string; onClose: () => void }) {
  const [i, setI] = useState(0)
  const { session, player } = useScorecard()
  const { rating } = useRating()
  const setRoute = useUiStore((s) => s.setRoute)
  // Stay on the newest when a new shot lands (unless you stepped back)
  const firstId = items[0]?.shot.id
  useEffect(() => { setI(0) }, [firstId])
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') onClose() }
    // A click anywhere else closes it (the strip toggles it itself)
    const onDown = (e: MouseEvent): void => {
      if ((e.target as HTMLElement | null)?.closest?.('[data-scorecard-strip]')) return
      onClose()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onDown)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('mousedown', onDown) }
  }, [onClose])

  const item = items[Math.min(i, Math.max(0, items.length - 1))]
  const g = item?.grade
  const score = g?.live ?? g?.final
  const d = g?.diagnosis
  const clubKey = item ? (isNoClub(item.shot.club) ? g?.guess?.club : toClubKey(item.shot.club) || item.shot.club) : undefined
  const clubRating = clubKey ? rating?.clubs.find((c) => c.club === clubKey) : undefined

  return (
    <div
      className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-40 w-[min(940px,calc(100vw-140px))] max-h-[min(72vh,760px)] overflow-y-auto rounded-2xl bg-forest-900/[0.98] border border-white/10 shadow-2xl p-4 flex flex-col gap-3"
      data-no-global-hotkeys
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="flex items-center gap-2">
        <span className="text-[11px] uppercase tracking-[0.08em] font-semibold text-gold-500">{title ?? 'Scorecard'}</span>
        {player !== undefined && <span className="text-[11px] text-white/35">{player ?? 'Guest'}</span>}
        <span className="flex-1" />
        {items.length > 1 && (
          <span className="flex items-center gap-1 text-[11px] text-white/50">
            <button onClick={() => setI((x) => Math.min(items.length - 1, x + 1))} disabled={i >= items.length - 1} className="p-1 rounded hover:bg-white/10 disabled:opacity-30" title="Older shot"><ChevronLeft size={14} /></button>
            {item ? `shot ${item.n} of ${item.of}` : ''}
            <button onClick={() => setI((x) => Math.max(0, x - 1))} disabled={i === 0} className="p-1 rounded hover:bg-white/10 disabled:opacity-30" title="Newer shot"><ChevronRight size={14} /></button>
          </span>
        )}
        <button onClick={() => { onClose(); setRoute('scorecard') }} className="flex items-center gap-1 px-2 py-1 rounded text-[11px] text-white/55 hover:text-white hover:bg-white/10" title="Open the Scorecard tab">
          <ExternalLink size={12} /> Scorecard
        </button>
        <button onClick={onClose} className="p-1.5 rounded-full text-white/40 hover:text-white hover:bg-white/10" title="Close (Esc)"><X size={15} /></button>
      </div>

      <HandednessPrompt player={player} />

      {/* Master score first (Brendan, Dec 4 2026): all-time rating, with the session beside it */}
      <div className="grid gap-2 grid-cols-2">
        <BigScore
          kicker="All-time rating"
          value={rating?.overall}
          sub={rating ? `${Math.round(rating.shots)} shots${rating.provisional ? ' · provisional' : ''}${rating.spread !== undefined ? ` · ±${Math.round(rating.spread)} spread` : ''}` : 'builds with every shot'}
          title="One number for your game: every shot you've hit, how good and how consistent. It gets harder to raise the better you are."
        />
        {!item?.date
          ? <BigScore kicker="Session" value={session?.overall?.grade} sub={session?.overall ? `${session.overall.provisional ? 'provisional · ' : ''}today` : 'grades as shots come in'} />
          : <BigScore kicker={`Session ${item.date}`} value={undefined} sub="open the Scorecard tab for that day" />}
      </div>

      {!item ? (
        <p className="text-xs text-white/45 py-6 text-center">No shots yet today. Grades show here as shots come in.</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-[1fr_250px]">
          {/* The shot */}
          <div className="flex flex-col gap-3 min-w-0">
            <div className="flex items-center gap-3">
              <GradeRing value={score?.total} size={64} />
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <ClubBadge club={item.shot.club || g?.guess?.club || ''} size={24} />
                  <span className="text-sm font-semibold text-white/90">
                    {isNoClub(item.shot.club)
                      ? g?.guess ? `No club · looks like a ${clubName(g.guess.club) || clubLabel(g.guess.club)}` : 'No club'
                      : clubName(item.shot.club) || clubLabel(item.shot.club)}
                  </span>
                  {g?.guess && <span className="text-[10px] text-white/35">{Math.round(g.guess.conf * 100)}% sure{g.guess.switched ? ' · club change?' : ''}</span>}
                  {d?.shape && <span className="px-2 py-0.5 rounded-full bg-white/[0.06] text-[11px] text-white/70">{d.shape}</span>}
                </div>
                <p className="text-[11px] text-white/40 mt-0.5 flex items-center gap-1">
                  {item.how === 'linked' && <Link2 size={11} />}{item.how === 'time' && <Clock size={11} />}
                  {item.date ? `${item.date} ` : ''}{when(item.shot.at)}
                  {item.shot.extra?.device ? ` · ${String(item.shot.extra.device)}` : ''}
                  {item.how === 'linked' ? ' · hit with this swing' : item.how === 'time' ? ' · matched to this swing by time' : ''}
                </p>
              </div>
            </div>
            {d && <WhatHappened d={d} compact />}
            {!score && g?.message && <p className="text-xs text-white/50">{g.message}</p>}
            <MetricTiles shot={item.shot} devs={[]} filled={g?.filled} estimated={g?.estimated} expectedRoll={g?.expectedRoll} />
          </div>

          {/* Grades */}
          <div className="flex flex-col gap-2">
            {score && <ScoreBreakdown score={score} />}
            <div className="h-px bg-white/[0.06] my-1" />
            <Stat
              label={`${clubLabel(item.club?.club ?? '') || 'No club'} today`}
              value={item.club?.running ?? item.club?.grade}
              sub={item.club ? `${item.club.shots} shot${item.club.shots === 1 ? '' : 's'}` : undefined}
            />
            {item.club?.costs?.length ? (
              <div
                className="flex flex-col gap-1 rounded-lg bg-amber-400/[0.06] border border-amber-400/20 px-3 py-2"
                title="From the master scorecard: what good shots with this club look like for everyone on this PC, and how many points each number costs when it drifts"
              >
                <span className="text-[11px] text-white/55">Costing you the most</span>
                {item.club.costs.map((c) => (
                  <span key={c.key} className="flex items-baseline justify-between gap-3 text-[11px] leading-snug">
                    <span className="text-white/80">{c.text[0].toUpperCase() + c.text.slice(1)}</span>
                    <span className="shrink-0 font-semibold tabular-nums text-amber-300">−{Math.round(c.points)}</span>
                  </span>
                ))}
                <span className="text-[10px] text-white/35">points a shot, vs good shots by everyone here</span>
              </div>
            ) : null}
            {clubKey && (
              <Stat
                label={`${clubLabel(clubKey)} all-time`}
                value={clubRating?.rating}
                sub={clubRating ? `${Math.round(clubRating.shots)} shots · avg ${Math.round(clubRating.mean)} ±${Math.round(clubRating.spread)}` : undefined}
              />
            )}
          </div>
        </div>
      )}
    </div>
  )
}
