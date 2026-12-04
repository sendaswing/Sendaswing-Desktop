/**
 * Analyze's footer (Brendan, Dec 1 2026), laid out like Capture's: the club
 * picker just left of centre, then the Scorecard strip. When the swing on
 * screen was hit with a launch-monitor shot, the strip is that shot (grade,
 * club, main numbers, shape). Click it for the Scorecard popup above the
 * footer (components/scorecard/ScorecardPopover).
 *
 * Dec 3 2026 (Brendan): Analyze only shows shots tied to the swing(s) open —
 * both panels when two are side by side (FO + DL of one swing share a shot, so
 * it's listed once). No tied shot = a plain "No shot with this swing" note,
 * not today's whole Scorecard.
 *
 * Read-only: it never touches the video, the scrubber or the cameras.
 */
import React, { useMemo, useState } from 'react'
import { Link2, Clock, Info, Target } from 'lucide-react'
import { cn } from '../../lib/utils/cn'
import { useClipShots, type ClipShot } from '../../lib/scorecard/useClipShots'
import { gradeColor } from '../../lib/scorecard/useScorecard'
import { ScorecardPopover, type PopoverItem } from '../scorecard/ScorecardPopover'
import { ClubBadge } from '../common/ClubBadge'
import { ClubSelect } from '../common/ClubSelect'
import { clubLabel, isNoClub } from '../../../../shared/clubs'
import { useRecordingStore } from '../../store/recordingStore'
import { usePlayerStore, useBag } from '../../store/playerStore'
import { selectClub } from '../../lib/clubSelection'
import type { ShotMetrics } from '../../lib/scorecard/types'

const STRIP: Array<{ key: keyof ShotMetrics; label: string; unit: string; digits?: number }> = [
  { key: 'carry', label: 'Carry', unit: 'yd' },
  { key: 'offline', label: 'Offline', unit: 'yd' },
  { key: 'ballSpeed', label: 'Ball', unit: 'mph', digits: 1 },
  { key: 'launchAngle', label: 'Launch', unit: '°', digits: 1 },
  { key: 'spinRate', label: 'Spin', unit: 'rpm' },
  { key: 'faceToPath', label: 'F-to-P', unit: '°', digits: 1 }
]

function fmtValue(key: keyof ShotMetrics, v: number, digits = 0): string {
  if (key === 'offline') return `${Math.abs(v).toFixed(digits)} ${v < 0 ? 'L' : v > 0 ? 'R' : ''}`.trim()
  return v.toFixed(digits)
}

function when(at: string): string {
  const d = new Date(at)
  return Number.isFinite(d.getTime()) ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''
}

/** One number in the strip: read from the sim, or worked out by the Scorecard (*) */
function Num({ item, k }: { item: ClipShot; k: (typeof STRIP)[number] }) {
  const read = item.shot.metrics[k.key]
  const est = read === undefined && !!item.grade?.estimated?.includes(k.key) ? item.grade?.filled?.[k.key] : undefined
  const v = read ?? est
  if (v === undefined) return null
  return (
    <span className="flex items-baseline gap-1 shrink-0" title={est !== undefined ? 'Worked out by the Scorecard, not measured by the sim' : undefined}>
      <span className="text-[10px] text-white/40">{k.label}</span>
      <span className="text-sm font-semibold tabular-nums text-white/90">
        {fmtValue(k.key, v, k.digits)}{est !== undefined && <span className="text-gold-400">*</span>}
      </span>
      <span className="text-[10px] text-white/35">{k.unit}</span>
    </span>
  )
}

/** The strip for a swing that has its shot */
function ShotStrip({ item, count, onOpen, open }: { item: ClipShot; count: number; onOpen: () => void; open: boolean }) {
  const g = item.grade
  const total = (g?.live ?? g?.final)?.total
  const club = isNoClub(item.shot.club) ? g?.guess?.club ?? '' : item.shot.club
  return (
    <button
      data-scorecard-strip
      onClick={onOpen}
      className={cn('flex items-center gap-3 min-w-0 max-w-full h-9 pl-1.5 pr-2.5 rounded-full border text-left', open ? 'bg-white/[0.08] border-accent-400/50' : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.07]')}
      title="Scorecard details for this swing"
    >
      <span className={cn('w-7 h-7 rounded-full border flex items-center justify-center text-xs font-bold tabular-nums shrink-0', total === undefined ? 'border-white/15 text-white/30' : cn('border-current', gradeColor(total)))}>
        {total === undefined ? '—' : Math.round(total)}
      </span>
      <Target size={13} className="text-accent-400 shrink-0" />
      <ClubBadge club={club} size={20} />
      <span className="text-xs font-semibold text-white/80 shrink-0">
        {isNoClub(item.shot.club) ? (g?.guess ? `${clubLabel(g.guess.club)}?` : 'No club') : clubLabel(item.shot.club)}
      </span>
      <span className="w-px h-5 bg-white/10 shrink-0" />
      <span className="flex items-center gap-3 min-w-0 overflow-hidden">
        {STRIP.map((k) => <Num key={k.key} item={item} k={k} />)}
      </span>
      {g?.diagnosis?.shape && <span className="text-[11px] text-amber-200/80 truncate min-w-0 max-w-[220px]">{g.diagnosis.shape}</span>}
      <span className="flex items-center gap-1 text-[10px] text-white/35 shrink-0" title={item.how === 'linked' ? 'Hit with this swing' : 'Matched to this swing by time'}>
        {item.how === 'linked' ? <Link2 size={11} /> : <Clock size={11} />} {when(item.shot.at)}{count > 1 ? ` · ${count} shots` : ''}
      </span>
      <Info size={13} className="text-white/40 shrink-0" />
    </button>
  )
}

/** The footer bar under Analyze's video(s). */
export function ShotFooter({ filePath, otherPath }: { filePath: string | null | undefined; otherPath?: string | null }) {
  const { items: mine } = useClipShots(filePath)
  const { items: other } = useClipShots(otherPath && otherPath !== filePath ? otherPath : null)
  // Both panels' shots, each shot once (two angles of one swing share it)
  const items = useMemo(() => {
    const seen = new Set<string>()
    return [...mine, ...other].filter((x) => (seen.has(x.shot.id) ? false : (seen.add(x.shot.id), true)))
  }, [mine, other])
  const [open, setOpen] = useState(false)
  const pendingClub = useRecordingStore((s) => s.pendingClub)
  const activePlayer = usePlayerStore((s) => s.activePlayer)
  const bag = useBag(activePlayer)

  // The popup shows only the shot(s) tied to the swing(s) open
  const popItems = useMemo<PopoverItem[]>(
    () => items.map((x) => ({ shot: x.shot, grade: x.grade, club: x.club, n: x.n, of: x.of, date: x.date, how: x.how })),
    [items]
  )

  return (
    <div className="relative flex items-center justify-center gap-2 px-3 py-1.5 bg-surface-800 border-t border-white/5 shrink-0 min-w-0">
      {open && items.length > 0 && <ScorecardPopover items={popItems} title={otherPath && items.length > 1 ? 'Scorecard · these swings' : 'Scorecard · this swing'} onClose={() => setOpen(false)} />}
      {/* Club for the next shot (same club as Capture and the Scorecard) */}
      <ClubSelect
        value={pendingClub}
        onChange={selectClub}
        bag={bag}
        player={activePlayer}
        size={30}
        up
        caption=""
        prompt
        bagLink
      />
      {items.length
        ? <ShotStrip item={items[0]} count={items.length} onOpen={() => setOpen((x) => !x)} open={open} />
        : (
          <span className="flex items-center gap-2 h-9 px-3 rounded-full border border-white/10 bg-white/[0.03] text-[11px] text-white/40" title="Shots from a launch monitor are tied to the swing saved with them">
            <Target size={13} className="text-white/30" /> {filePath ? 'No launch-monitor shot with this swing' : 'Open a swing to see its shot'}
          </span>
        )}
    </div>
  )
}
