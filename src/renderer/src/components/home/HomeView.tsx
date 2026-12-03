import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  FolderOpen, ChevronRight, ChevronDown, RefreshCw, Film, Scissors,
  User, UserPlus, Crosshair, ArrowLeftRight, CheckCircle2, Activity, PanelRightClose, PanelRightOpen, Check, X, Star
} from 'lucide-react'
import { create } from 'zustand'
import { useFavoritePaths, useSwingDbStore } from '../../store/swingDbStore'
import { MoveGolferMenu } from './MoveGolferMenu'
import { FavoriteStar, AngleClubTags } from '../common/FavoriteStar'
import { videoThumbnail } from '../../lib/utils/videoThumb'
import { useUiStore } from '../../store/uiStore'
import { useAnalysisStore } from '../../store/analysisStore'
import { useImportQueueStore } from '../../store/importQueueStore'
import { usePlayerStore, sameName, NEW_PROFILE } from '../../store/playerStore'
import { useHomeLayoutStore } from '../../store/homeLayoutStore'
import { cn } from '../../lib/utils/cn'
import { groupByPlayer, dayKeyOf, type Day, type Swing } from '../../lib/home/swings'
import { computeStats, playersInRecordings, relativeDay } from '../../lib/home/stats'
import { useRecordings } from '../../lib/home/useRecordings'
import { openSwing } from '../../lib/home/openSwing'
import { ReadyCheck, useReadyStatus, ToneDot } from './ReadyCheck'
import { ActivityCard } from './ActivityCard'
import { Widget } from './Widget'
import { PhoneUploadCard } from './PhoneUploadCard'
import { ArtIcon } from '../common/ArtIcon'
import { capture as captureIcon, importVideos as importIcon, fromPhone as phoneIcon } from '../common/artIcons'
import { PlayerStats } from '../profile/PlayerStats'
import { Avatar } from '../profile/ProfileView'

const api = () => (window as any).electronAPI
const VIDEO_EXTS = /\.(mp4|mov|webm|m4v|avi|mkv)$/i
/** Days listed under "Earlier"; anything older is still in Library / the recordings folder. */
const MAX_EARLIER_DAYS = 30
const NO_PLAYER = '__none'


function dayLabel(d: Date): string {
  const today = new Date()
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)
  if (dayKeyOf(d) === dayKeyOf(yesterday)) return 'Yesterday'
  const opts: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'long', day: 'numeric' }
  if (d.getFullYear() !== today.getFullYear()) opts.year = 'numeric'
  return d.toLocaleDateString(undefined, opts)
}

function timeLabel(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

// ---------------------------------------------------------------------------
// Thumbnail: OS thumbnail cache first, then a decoded frame (same approach as
// Library / ClipBrowser). Only loads once the card scrolls into view.
// ---------------------------------------------------------------------------
function Thumb({ filePath, favorite }: { filePath: string; favorite: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const [src, setSrc] = useState<string | null>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    let cancelled = false

    const load = async () => {
      const url = await videoThumbnail(filePath, { isCancelled: () => cancelled })
      if (url && !cancelled) setSrc(url)
    }

    const obs = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) { obs.disconnect(); load() } },
      { rootMargin: '200px' }
    )
    obs.observe(el)
    return () => { cancelled = true; obs.disconnect() }
  }, [filePath])

  return (
    <div ref={ref} className="relative w-[136px] aspect-[4/5] rounded-lg overflow-hidden bg-black/60">
      {src
        ? <img src={src} className="w-full h-full object-cover" alt="" />
        : <div className="absolute inset-0 flex items-center justify-center"><Film size={20} className="text-white/15" /></div>}
      <FavoriteStar filePath={filePath} favorite={favorite} />
    </div>
  )
}

/** Date folder (YYYY-MM-DD) a clip sits in: <DB>/<Player>/<date>/file */
function dateFolderOf(filePath: string): string {
  return filePath.split(/[\\/]/).slice(-2, -1)[0] ?? ''
}

function SwingCard({ swing, onOpen, favs, className, player }: {
  swing: Swing; onOpen: (s: Swing) => void; favs: Set<string>; className?: string
  /** Whose swing this is (null = Guest); shows the Move button when given */
  player?: string | null
}) {
  const [moveFrom, setMoveFrom] = useState<HTMLElement | null>(null)
  const moveSwing = useSwingDbStore((s) => s.moveSwing)
  const showToast = useUiStore((s) => s.showToast)
  const shown = swing.clips.slice(0, 2)
  const extra = swing.clips.length - shown.length
  const title = swing.clips.map((c) => c.name).join(' + ')
  const angles = [...new Set(swing.clips.map((c) => c.cameraAngle).filter(Boolean))]
  const club = swing.clips.find((c) => c.club)?.club ?? ''
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(swing)}
      onKeyDown={(e) => { if (e.key === 'Enter') onOpen(swing) }}
      title={`Open in Analyze: ${title}`}
      className={cn('group relative flex flex-col gap-2 p-2 rounded-xl bg-surface-800 border border-white/5 hover:border-accent-500/50 transition-colors text-left cursor-pointer', className)}
    >
      {/* Wrong golfer? Move this swing (every angle) to someone else (D23) */}
      {player !== undefined && (
        <button
          onClick={(e) => { e.stopPropagation(); setMoveFrom(moveFrom ? null : e.currentTarget) }}
          onKeyDown={(e) => e.stopPropagation()}
          title="Wrong golfer? Move this swing to someone else"
          className={cn('absolute top-3 right-3 z-10 p-1.5 rounded-md bg-black/60 text-white/70 hover:text-white hover:bg-black/80 transition-opacity',
            moveFrom ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus:opacity-100')}
        >
          <ArrowLeftRight size={13} />
        </button>
      )}
      {moveFrom && player !== undefined && (
        <MoveGolferMenu
          anchor={moveFrom}
          current={player}
          what="this swing"
          onClose={() => setMoveFrom(null)}
          onMove={async (to) => {
            const err = await moveSwing(swing.clips[0].filePath, to)
            if (!err) showToast(`Moved to ${to ?? 'Guest'}`)
            return err
          }}
        />
      )}
      {/* 4:5 thumbnails (FO + DL side by side); the card is as wide as its thumbnails */}
      <div className="flex gap-1.5">
        {shown.map((c) => <Thumb key={c.filePath} filePath={c.filePath} favorite={favs.has(c.filePath.toLowerCase())} />)}
      </div>
      <div className="flex flex-col gap-1 px-0.5 min-w-0">
        <span className="text-sm font-semibold text-white/85 group-hover:text-white truncate">
          {swing.label}{extra > 0 && <span className="ml-1.5 text-xs font-normal text-white/40">+{extra} more</span>}
        </span>
        <span className="flex items-center gap-1.5 min-w-0">
          <AngleClubTags angles={angles} club={club} />
          <span className="flex-1" />
          <span className="text-xs text-white/40 shrink-0">{timeLabel(swing.time)}</span>
        </span>
      </div>
    </div>
  )
}

/**
 * Which golfer rows are open. Kept for this app run only (not saved), so Home
 * starts with every row closed but remembers what you opened while you jump
 * to Analyze and back.
 */
const useOpenRows = create<{ open: Record<string, boolean>; toggle: (k: string) => void }>()((set: any) => ({
  open: {},
  toggle: (k: string) => set((s: { open: Record<string, boolean> }) => ({ open: { ...s.open, [k]: !s.open[k] } }))
}))

/**
 * One collapsible row per golfer; open a row to scroll sideways through that
 * golfer's swings for the day (newest first).
 */
function GolferRows({ dayKey, swings, onOpen, forceOpen = false }: {
  dayKey: string
  swings: Swing[]
  onOpen: (s: Swing) => void
  forceOpen?: boolean
}) {
  const favs = useFavoritePaths()
  const open = useOpenRows((s: any) => s.open as Record<string, boolean>)
  const toggle = useOpenRows((s: any) => s.toggle as (k: string) => void)
  const groups = groupByPlayer(swings)
  return (
    <div className="flex flex-col gap-2">
      {groups.map((g) => {
        const key = `${dayKey}|${g.player ?? NO_PLAYER}`
        const isOpen = forceOpen || !!open[key]
        const clipCount = g.swings.reduce((n, s) => n + s.clips.length, 0)
        const favCount = g.swings.reduce((n, s) => n + s.clips.filter((c) => favs.has(c.filePath.toLowerCase())).length, 0)
        return (
          <section key={key} className="flex flex-col rounded-xl bg-surface-800/60 border border-white/5">
            <div className="group/row flex items-center rounded-xl hover:bg-white/[0.03] transition-colors">
            <button
              onClick={() => toggle(key)}
              aria-expanded={isOpen}
              disabled={forceOpen}
              className="flex-1 min-w-0 flex items-center gap-3 min-h-[52px] px-3 rounded-xl text-left disabled:cursor-default"
            >
              {isOpen ? <ChevronDown size={15} className="text-white/45" /> : <ChevronRight size={15} className="text-white/45" />}
              {g.player ? <Avatar name={g.player} size={30} /> : <span className="w-[30px] h-[30px] rounded-full bg-white/10 flex items-center justify-center"><User size={15} className="text-white/50" /></span>}
              <span className="text-sm font-semibold text-white/85 truncate">{g.player ?? 'Guest'}</span>
              <span className="text-xs text-white/40 shrink-0">{plural(g.swings.length, 'swing')} · {plural(clipCount, 'clip')}</span>
              {favCount > 0 && <span className="flex items-center gap-1 text-xs text-amber-300/80 shrink-0"><Star size={11} fill="currentColor" /> {favCount}</span>}
              <span className="flex-1" />
              <span className="text-xs text-white/35 shrink-0">last {timeLabel(g.swings[0].time)}</span>
            </button>
            <SessionMoveButton player={g.player} date={dateFolderOf(g.swings[0].clips[0].filePath)} count={g.swings.length} />
            </div>
            {isOpen && (
              <div className="flex gap-3 overflow-x-auto px-3 pb-3 pt-1 snap-x scroll-px-3 [scrollbar-width:thin]">
                {g.swings.map((s) => (
                  <SwingCard key={s.key} swing={s} onOpen={onOpen} favs={favs} player={g.player ?? null} className="w-max shrink-0 snap-start" />
                ))}
              </div>
            )}
          </section>
        )
      })}
    </div>
  )
}

/** Golfer row's "Move" button: the whole session (this golfer, this day) → another golfer (D23). */
function SessionMoveButton({ player, date, count }: { player: string | null | undefined; date: string; count: number }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const moveSession = useSwingDbStore((s) => s.moveSession)
  const showToast = useUiStore((s) => s.showToast)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  return (
    <>
      <button
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
        title="Wrong golfer? Move this whole session to someone else"
        className={cn('mr-2 flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-white/45 hover:text-white hover:bg-white/10 transition-opacity',
          anchor ? 'opacity-100' : 'opacity-0 group-hover/row:opacity-100 focus:opacity-100')}
      >
        <ArrowLeftRight size={12} /> Move
      </button>
      {anchor && (
        <MoveGolferMenu
          anchor={anchor}
          current={player ?? null}
          what={count === 1 ? '1 swing' : `${count} swings`}
          onClose={() => setAnchor(null)}
          onMove={async (to) => {
            const err = await moveSession(player ?? null, date, to)
            if (!err) showToast(`Session moved to ${to ?? 'Guest'}`)
            return err
          }}
        />
      )}
    </>
  )
}

/** Every player we know about: recording folders (most recent first), then profiles with no swings yet. */
function usePlayerOptions(days: Day[]): string[] {
  const profiles = usePlayerStore((s) => s.players)
  return useMemo(() => {
    const fromRecordings = playersInRecordings(days)
    const extra = profiles
      .filter((p) => !fromRecordings.some((n) => sameName(n, p.name)))
      .map((p) => p.name)
      .sort((a, b) => a.localeCompare(b))
    return [...fromRecordings.map((n) => profiles.find((p) => sameName(p.name, n))?.name ?? n), ...extra]
  }, [days, profiles])
}

/** "Who's hitting" menu under the header's Switch button. */
function SwitchMenu({ options, onClose }: { options: string[]; onClose: () => void }) {
  const activePlayer = usePlayerStore((s) => s.activePlayer)
  const setActivePlayer = usePlayerStore((s) => s.setActivePlayer)
  const openProfile = usePlayerStore((s) => s.openProfile)
  const setRoute = useUiStore((s) => s.setRoute)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose() }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey) }
  }, [onClose])

  const pick = (name: string | null) => { setActivePlayer(name); onClose() }
  const row = 'w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-sm hover:bg-white/5'

  return (
    <div ref={ref} data-no-global-hotkeys className="absolute left-0 top-full mt-2 z-40 w-64 max-h-80 overflow-y-auto p-1.5 rounded-xl bg-surface-800 border border-white/10 shadow-2xl">
      {options.map((n) => (
        <button key={n} onClick={() => pick(n)} className={row}>
          <Avatar name={n} size={26} />
          <span className="flex-1 truncate text-white/85">{n}</span>
          {sameName(n, activePlayer) && <Check size={14} className="text-accent-400" />}
        </button>
      ))}
      <button onClick={() => pick(null)} className={row}>
        <Avatar name={null} size={26} />
        <span className="flex-1 text-white/70">Guest</span>
        {!activePlayer && <Check size={14} className="text-accent-400" />}
      </button>
      <div className="my-1 border-t border-white/5" />
      <button onClick={() => { openProfile(NEW_PROFILE); setRoute('profile'); onClose() }} className={cn(row, 'text-accent-400')}>
        <UserPlus size={15} className="mx-[5px]" /> New player…
      </button>
    </div>
  )
}

/** Top of Home: who this session is for, made prominent so the right player is always picked. */
function HomeHeader({ days, options }: { days: Day[]; options: string[] }) {
  const activePlayer = usePlayerStore((s) => s.activePlayer)
  const profile = usePlayerStore((s) => s.players.find((p) => sameName(p.name, s.activePlayer)))
  const openProfile = usePlayerStore((s) => s.openProfile)
  const setRoute = useUiStore((s) => s.setRoute)
  const [menuOpen, setMenuOpen] = useState(false)
  const stats = useMemo(() => computeStats(days, activePlayer), [days, activePlayer])
  const todayCount = stats.byDay.get(dayKeyOf(new Date()))?.swings ?? 0
  const name = profile?.name ?? activePlayer
  const sub = [profile?.handedness && `${profile.handedness}-handed`, profile?.homeCourse].filter(Boolean).join(' · ')

  const goProfile = () => { openProfile(activePlayer); setRoute('profile') }

  return (
    <header className={cn(
      'flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4 rounded-xl border',
      name ? 'bg-surface-800 border-accent-500/25' : 'bg-amber-500/[0.06] border-amber-500/30'
    )}>
      <div className="flex items-center gap-4 min-w-0 flex-[1_1_380px]">
        <button onClick={name ? goProfile : () => setMenuOpen(true)} title={name ? 'Open profile' : 'Pick a player'}>
          <Avatar name={name} size={56} />
        </button>
        <div className="min-w-0 flex flex-col gap-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-semibold text-white/90 truncate">{name ?? 'Guest session'}</h1>
            {profile?.handicap && (
              <span className="px-2 py-0.5 rounded bg-accent-500/15 text-xs font-semibold text-accent-400 tabular-nums">HCP {profile.handicap}</span>
            )}
            <div className="relative">
              <button
                onClick={() => setMenuOpen((v) => !v)}
                aria-expanded={menuOpen}
                className={cn(
                  'flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs transition-colors',
                  name ? 'border-white/10 text-white/60 hover:text-white hover:border-white/30' : 'border-amber-400/50 text-amber-300 hover:bg-amber-400/10'
                )}
              >
                <ArrowLeftRight size={12} /> {name ? 'Switch' : 'Pick a player'}
              </button>
              {menuOpen && <SwitchMenu options={options} onClose={() => setMenuOpen(false)} />}
            </div>
            {name && (
              <button onClick={goProfile} className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs text-white/45 hover:text-white hover:bg-white/5">
                <User size={12} /> Profile
              </button>
            )}
          </div>
          {!name ? (
            <p className="text-xs text-amber-300/80">Swings save to the Guest folder. Pick a player to keep their swings together.</p>
          ) : profile?.focus ? (
            <p className="flex items-center gap-1.5 text-xs text-white/60 truncate">
              <Crosshair size={12} className="text-accent-400 shrink-0" /> <span className="text-white/40">Working on:</span> <span className="truncate">{profile.focus}</span>
            </p>
          ) : (
            <p className="text-xs text-white/45 truncate">{sub || (profile ? 'Add what they’re working on in their profile' : 'No profile yet')}</p>
          )}
        </div>
      </div>

      <div className="flex items-stretch gap-2">
        {[
          { label: 'Today', value: todayCount, sub: todayCount === 1 ? 'swing' : 'swings' },
          { label: 'This week', value: stats.thisWeekSwings, sub: `${stats.thisWeekSessions} session${stats.thisWeekSessions === 1 ? '' : 's'}` },
          { label: 'Last seen', value: stats.lastDayKey ? relativeDay(stats.lastDayKey) : '—', sub: stats.weekStreak > 1 ? `${stats.weekStreak}-week streak` : '' }
        ].map((m) => (
          <div key={m.label} className="flex flex-col justify-center min-w-[92px] px-3 py-2 rounded-lg bg-white/[0.04]">
            <span className="text-[11px] text-white/40">{m.label}</span>
            <span className="text-lg font-semibold text-white/90 leading-tight tabular-nums">{m.value}</span>
            {m.sub && <span className="text-[11px] text-white/40">{m.sub}</span>}
          </div>
        ))}
      </div>
    </header>
  )
}

/**
 * The three ways a session starts, always side by side across the full width:
 * Capture · Import from this PC (the whole page is also a drop zone) · From phone (QR).
 */
/** Golfers in a day (Guest included when mixed with named players). */
function dayGolfers(swings: Swing[]): string[] {
  const names: string[] = []
  let guest = false
  for (const s of swings) {
    if (!s.player) { guest = true; continue }
    if (!names.some((n) => sameName(n, s.player))) names.push(s.player)
  }
  if (guest && names.length) names.push('Guest')
  return names
}

function swingMatches(s: Swing, filter: string | null): boolean {
  if (filter === null) return true
  if (filter === NO_PLAYER) return s.player === null
  return sameName(s.player, filter)
}

/** Session history filter: "All golfers" or one golfer picked from a dropdown. */
function GolferFilter({ options, value, last, onChange }: {
  options: Array<{ key: string; label: string }>
  value: string | null
  last: string | null
  onChange: (v: string | null) => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey) }
  }, [open])

  const shownKey = value ?? last
  const shown = options.find((o) => o.key === shownKey)
  const label = shown?.label ?? 'Select golfer'
  return (
    <div ref={ref} role="group" aria-label="Show swings for" className="relative flex items-center h-9 rounded-full border border-white/10 bg-surface-800 p-0.5 text-sm">
      <button
        aria-pressed={value === null}
        onClick={() => { onChange(null); setOpen(false) }}
        className={cn('h-full px-3.5 rounded-full transition-colors', value === null ? 'bg-accent-500/15 text-white font-semibold' : 'text-white/55 hover:text-white/90')}
      >
        All golfers
      </button>
      <button
        aria-pressed={value !== null}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={cn('h-full flex items-center gap-1.5 pl-2 pr-2.5 rounded-full transition-colors', value !== null ? 'bg-accent-500/15 text-white font-semibold' : 'text-white/55 hover:text-white/90')}
      >
        {shown && shown.key !== NO_PLAYER ? <Avatar name={shown.label} size={20} /> : <User size={14} className="ml-1" />}
        <span className="max-w-[140px] truncate">{label}</span>
        <ChevronDown size={13} className="text-white/45" />
      </button>
      {open && (
        <div role="listbox" className="absolute right-0 top-full mt-1.5 z-30 min-w-[200px] max-h-80 overflow-y-auto py-1 rounded-lg bg-surface-700 border border-white/10 shadow-xl">
          {options.length === 0 && <p className="px-3 py-2 text-xs text-white/40">No golfers in your swings yet</p>}
          {options.map((o) => (
            <button
              key={o.key}
              role="option"
              aria-selected={value === o.key}
              onClick={() => { onChange(o.key); setOpen(false) }}
              className={cn('w-full flex items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-white/10', value === o.key ? 'text-white' : 'text-white/75')}
            >
              {o.key === NO_PLAYER ? <span className="w-[22px] h-[22px] rounded-full bg-white/10 flex items-center justify-center"><User size={12} className="text-white/50" /></span> : <Avatar name={o.label} size={22} />}
              <span className="flex-1 truncate">{o.label}</span>
              {value === o.key && <Check size={13} className="text-accent-400" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function StartStrip({ dragOver, onImport, onTrimImport }: { dragOver: boolean; onImport: () => void; onTrimImport: () => void }) {
  const setRoute = useUiStore((s) => s.setRoute)
  const [phoneOpen, setPhoneOpen] = useState(false)
  const seg = 'flex items-center gap-3 px-5 py-4 text-left transition-colors min-w-0'

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 rounded-xl border border-white/10 overflow-hidden bg-surface-800/60">
        <button onClick={() => setRoute('capture')} className={cn(seg, 'bg-accent-500/15 hover:bg-accent-500/25')}>
          <ArtIcon src={captureIcon} size={48} className="text-accent-500" />
          <span className="min-w-0">
            <span className="block text-base font-semibold text-white/90">Capture</span>
            <span className="block text-xs text-white/50 truncate">Live cameras, buffered or standard</span>
          </span>
        </button>

        <div className={cn(
          'relative border-x border-white/10 transition-colors',
          dragOver && 'bg-accent-500/10 outline outline-2 outline-dashed outline-accent-500 -outline-offset-4'
        )}>
          <button onClick={onImport} className={cn(seg, 'w-full h-full hover:bg-white/[0.04] pr-28')}>
            <ArtIcon src={importIcon} size={48} className={dragOver ? 'text-accent-500' : 'text-white/80'} />
            <span className="min-w-0">
              <span className="block text-base font-semibold text-white/90">{dragOver ? 'Drop to import' : 'Import'}</span>
              <span className="block text-xs text-white/50 truncate">Drop videos anywhere, or choose them</span>
            </span>
          </button>
          <button
            onClick={onTrimImport}
            title="Trim & import one video"
            className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-white/45 hover:text-white hover:bg-white/10"
          >
            <Scissors size={12} /> Trim first
          </button>
        </div>

        <button
          onClick={() => setPhoneOpen((v) => !v)}
          aria-expanded={phoneOpen}
          className={cn(seg, phoneOpen ? 'bg-white/[0.06]' : 'hover:bg-white/[0.04]')}
        >
          <ArtIcon src={phoneIcon} size={48} className={phoneOpen ? 'text-accent-500' : 'text-white/80'} />
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold text-white/90">From phone</span>
            <span className="block text-xs text-white/50 truncate">{phoneOpen ? 'Scan the code below' : 'Make a QR code to scan'}</span>
          </span>
          {phoneOpen ? <ChevronDown size={16} className="text-white/40 shrink-0" /> : <ChevronRight size={16} className="text-white/40 shrink-0" />}
        </button>
      </div>

      {phoneOpen && (
        <div className="relative flex justify-center rounded-xl border border-white/10 bg-surface-800/60 p-5">
          <button
            onClick={() => setPhoneOpen(false)}
            aria-label="Hide phone upload"
            className="absolute right-3 top-3 w-7 h-7 flex items-center justify-center rounded-md text-white/40 hover:text-white hover:bg-white/10"
          >
            <X size={15} />
          </button>
          <PhoneUploadCard onClose={() => setPhoneOpen(false)} />
        </div>
      )}
    </div>
  )
}

const RAIL_WIDGETS = [
  { id: 'ready', icon: CheckCircle2, title: 'System Check' },
  { id: 'player', icon: User, title: 'Player' },
  { id: 'activity', icon: Activity, title: 'Activity' }
] as const

export function HomeView() {
  const setRoute = useUiStore((s) => s.setRoute)
  const showToast = useUiStore((s) => s.showToast)
  const playersLoaded = usePlayerStore((s) => s.loaded)
  const activePlayer = usePlayerStore((s) => s.activePlayer)
  const setActivePlayer = usePlayerStore((s) => s.setActivePlayer)
  const openProfile = usePlayerStore((s) => s.openProfile)
  const railMinimized = useHomeLayoutStore((s) => s.railMinimized)
  const setRailMinimized = useHomeLayoutStore((s) => s.setRailMinimized)
  const reveal = useHomeLayoutStore((s) => s.reveal)
  const { files, days, loading, reload } = useRecordings()
  const [refreshKey, setRefreshKey] = useState(0)
  const storedFilter = useHomeLayoutStore((s) => s.golferFilter)
  const lastGolfer = useHomeLayoutStore((s) => s.lastGolfer)
  const setGolferFilter = useHomeLayoutStore((s) => s.setGolferFilter)
  const [openDays, setOpenDays] = useState<Set<string>>(new Set())
  const [dragOver, setDragOver] = useState(false)
  const dragDepth = useRef(0)
  const topRef = useRef<HTMLDivElement>(null)
  const ready = useReadyStatus(refreshKey)

  useEffect(() => { if (!playersLoaded) void usePlayerStore.getState().load() }, [playersLoaded])

  const refresh = () => { void reload(); setRefreshKey((k) => k + 1) }

  const options = usePlayerOptions(days)
  const todayKey = dayKeyOf(new Date())
  const today = days.find((d) => d.dayKey === todayKey)
  const earlier = days.filter((d) => d.dayKey !== todayKey)
  const stats = useMemo(() => computeStats(days), [days])
  const playerStats = useMemo(() => computeStats(days, activePlayer), [days, activePlayer])

  // Session history filter: all golfers, or one picked from the dropdown
  const golferOptions = useMemo(() => {
    const opts = playersInRecordings(days).map((n) => ({ key: n, label: n }))
      .sort((a, b) => a.label.localeCompare(b.label))
    if (days.some((d) => d.swings.some((s) => s.player === null))) opts.push({ key: NO_PLAYER, label: 'Guest' })
    return opts
  }, [days])
  // A filter for a golfer who no longer has swings falls back to everyone
  const golferFilter = storedFilter !== null && files !== null && !golferOptions.some((o) => o.key === NO_PLAYER ? storedFilter === NO_PLAYER : sameName(o.key, storedFilter))
    ? null
    : storedFilter
  const filterLabel = golferFilter === NO_PLAYER ? 'Guest' : golferFilter
  const filterDay = (d: Day): Day => {
    if (golferFilter === null) return d
    const swings = d.swings.filter((s) => swingMatches(s, golferFilter))
    return { ...d, swings, clipCount: swings.reduce((n, s) => n + s.clips.length, 0) }
  }
  const todayShown = today ? filterDay(today) : undefined
  const todaySwings = todayShown?.swings ?? []
  const earlierShown = useMemo(
    () => earlier.map(filterDay).filter((d) => d.swings.length > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [earlier, golferFilter]
  )

  // Quick Import: every dropped/picked video is converted in a row; the first opens in Analyze
  const startImport = (paths: string[]) => { useImportQueueStore.getState().quickImport(paths) }

  const pickFile = async () => {
    const paths: string[] = (await api()?.fs.openVideo()) ?? []
    startImport(paths)
  }

  // Trim & Import: one video through Analyze's trim + convert screen
  const pickFileToTrim = async () => {
    const paths: string[] = ((await api()?.fs.openVideo()) ?? []).filter((p: string) => VIDEO_EXTS.test(p))
    if (!paths.length) return
    if (paths.length > 1) showToast('Trim & import takes one video at a time. Opening the first.')
    useAnalysisStore.getState().setPendingImportPath(paths[0])
    setRoute('analyze')
  }

  // The whole page is a drop target. Count enter/leave so child elements don't make it flicker.
  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes('Files')
  const onDragEnter = (e: React.DragEvent) => {
    if (!hasFiles(e)) return
    e.preventDefault()
    dragDepth.current++
    setDragOver(true)
  }
  const onDragOver = (e: React.DragEvent) => {
    if (!hasFiles(e)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }
  const onDragLeave = (e: React.DragEvent) => {
    if (!hasFiles(e)) return
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDragOver(false)
  }
  const onDrop = (e: React.DragEvent) => {
    if (!hasFiles(e)) return
    e.preventDefault()
    dragDepth.current = 0
    setDragOver(false)
    const paths = Array.from(e.dataTransfer.files).map((f) => api()?.fs.getPathForFile(f) ?? '')
    startImport(paths)
  }

  const toggleDay = (key: string) => {
    setOpenDays((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  // Session map / "biggest session" click: open that day in the list and scroll to it
  const jumpToDay = (key: string) => {
    if (key === todayKey) {
      topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      return
    }
    let idx = earlierShown.findIndex((d) => d.dayKey === key)
    if (idx < 0 && golferFilter !== null) {
      // That day has no swings for the golfer being shown: show everyone
      idx = earlier.findIndex((d) => d.dayKey === key)
      if (idx >= 0) setGolferFilter(null)
    }
    if (idx < 0) return
    if (idx >= MAX_EARLIER_DAYS) {
      showToast('That day is older than the list here. Opening the recordings folder.')
      api()?.settings.openRecordingsDir()
      return
    }
    setOpenDays((prev) => new Set(prev).add(key))
    requestAnimationFrame(() => {
      document.getElementById(`home-day-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  const goProfile = (name: string | null) => { openProfile(name); setRoute('profile') }

  const todayDate = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
  const firstName = activePlayer?.split(/\s+/)[0]

  return (
    <div
      className="relative h-full overflow-y-auto"
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <div className="flex flex-col gap-4 p-6 max-w-[1700px] mx-auto">
        <HomeHeader days={days} options={options} />
        <StartStrip dragOver={dragOver} onImport={pickFile} onTrimImport={pickFileToTrim} />

        <div className="flex items-start gap-6 mt-2">
          {/* ---------------- Session history ---------------- */}
          <div className="flex-1 min-w-0 flex flex-col gap-5">
            <div ref={topRef} className="flex items-baseline gap-3 flex-wrap scroll-mt-6">
              <h2 className="text-2xl font-semibold text-white/90">Today</h2>
              <span className="text-sm text-white/45">
                {todayDate}{todayShown && todayShown.swings.length ? ` · ${plural(todayShown.swings.length, 'swing')} · ${plural(todayShown.clipCount, 'clip')}` : ''}
              </span>
              <div className="flex-1" />
              {golferOptions.length > 0 && (
                <GolferFilter options={golferOptions} value={golferFilter} last={lastGolfer} onChange={setGolferFilter} />
              )}
              <button
                onClick={refresh}
                disabled={loading}
                title="Look for new recordings"
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs text-white/45 hover:text-white/85 hover:bg-white/5 transition-colors disabled:opacity-40"
              >
                <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
              </button>
            </div>

            {files === null ? (
              <div className="h-32 flex items-center justify-center"><RefreshCw size={18} className="text-white/20 animate-spin" /></div>
            ) : !today ? (
              <p className="px-4 py-6 rounded-xl border border-dashed border-white/10 text-sm text-white/40 text-center">
                No swings yet today. Capture, import or send from a phone to get started.
              </p>
            ) : todaySwings.length === 0 ? (
              <p className="px-4 py-6 rounded-xl border border-dashed border-white/10 text-sm text-white/40 text-center">
                No swings for {filterLabel} today.{' '}
                <button onClick={() => setGolferFilter(null)} className="text-accent-400 hover:underline">Show all golfers</button>
              </p>
            ) : null}

            {todaySwings.length > 0 && <GolferRows dayKey={todayKey} swings={todaySwings} onOpen={openSwing} forceOpen={golferFilter !== null} />}

            {earlierShown.length > 0 && (
              <section className="flex flex-col gap-2 mt-2">
                <h2 className="text-base font-semibold text-white/80 mb-1">
                  Earlier{filterLabel && <span className="ml-2 text-sm font-normal text-white/40">· {filterLabel}</span>}
                </h2>
                {earlierShown.slice(0, MAX_EARLIER_DAYS).map((d) => {
                  const open = openDays.has(d.dayKey)
                  const golfers = golferFilter === null ? dayGolfers(d.swings) : []
                  return (
                    <div key={d.dayKey} id={`home-day-${d.dayKey}`} className="flex flex-col gap-3 scroll-mt-6">
                      <button
                        onClick={() => toggleDay(d.dayKey)}
                        aria-expanded={open}
                        className="flex items-center gap-3 min-h-[48px] px-4 rounded-lg bg-surface-800/60 border border-white/5 hover:border-white/15 text-left transition-colors"
                      >
                        {open ? <ChevronDown size={15} className="text-white/45" /> : <ChevronRight size={15} className="text-white/45" />}
                        <span className="text-sm font-medium text-white/80 shrink-0">{dayLabel(d.date)}</span>
                        <span className="flex-1 min-w-0 flex items-center gap-1.5 overflow-hidden">
                          {golfers.length >= 4 ? (
                            <span className="px-2 py-0.5 rounded-full bg-white/[0.07] text-[11px] text-white/60 shrink-0" title={golfers.join(', ')}>4+ users</span>
                          ) : golfers.map((g) => (
                            <span key={g} className="px-2 py-0.5 rounded-full bg-white/[0.07] text-[11px] text-white/60 truncate max-w-[140px]">{g}</span>
                          ))}
                        </span>
                        <span className="text-xs text-white/40 shrink-0">{plural(d.swings.length, 'swing')} · {plural(d.clipCount, 'clip')}</span>
                      </button>
                      {open && <div className="pl-4 pb-2"><GolferRows dayKey={d.dayKey} swings={d.swings} onOpen={openSwing} forceOpen={golferFilter !== null} /></div>}
                    </div>
                  )
                })}
                {earlierShown.length > MAX_EARLIER_DAYS && (
                  <button
                    onClick={() => api()?.settings.openRecordingsDir()}
                    className="self-start flex items-center gap-1.5 mt-1 px-2 py-1.5 rounded text-xs text-white/45 hover:text-white/85 hover:bg-white/5 transition-colors"
                  >
                    <FolderOpen size={13} /> Older days are in the recordings folder
                  </button>
                )}
              </section>
            )}
          </div>

          {/* ---------------- Right panel: collapsible widgets ---------------- */}
          {railMinimized ? (
            <aside aria-label="Home panels (minimized)" className="sticky top-0 w-12 shrink-0 flex flex-col items-center gap-1 py-2 rounded-xl bg-surface-800 border border-white/5">
              <button onClick={() => setRailMinimized(false)} title="Show panels" aria-label="Show panels" className="w-9 h-9 flex items-center justify-center rounded-md text-white/55 hover:text-white hover:bg-white/10">
                <PanelRightOpen size={16} />
              </button>
              <div className="w-6 border-t border-white/10 my-1" />
              {RAIL_WIDGETS.map(({ id, icon: Icon, title }) => (
                <button
                  key={id}
                  onClick={() => reveal(id)}
                  title={id === 'ready' ? `${title}: ${ready.verdict.text}` : title}
                  aria-label={title}
                  className="relative w-9 h-9 flex items-center justify-center rounded-md text-white/55 hover:text-white hover:bg-white/10"
                >
                  <Icon size={16} />
                  {id === 'ready' && <span className="absolute top-1.5 right-1.5"><ToneDot tone={ready.verdict.tone} /></span>}
                </button>
              ))}
            </aside>
          ) : (
            <aside aria-label="Home panels" className="w-[380px] shrink-0 flex flex-col gap-3">
              <div className="flex items-center justify-end -mb-1">
                <button
                  onClick={() => setRailMinimized(true)}
                  className="flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] text-white/40 hover:text-white/80 hover:bg-white/5"
                >
                  <PanelRightClose size={13} /> Minimize panel
                </button>
              </div>

              <Widget
                id="ready"
                icon={CheckCircle2}
                title="System Check"
                summary={<><ToneDot tone={ready.verdict.tone} /> {ready.verdict.text}</>}
              >
                <ReadyCheck status={ready} />
              </Widget>

              <Widget
                id="player"
                icon={User}
                title={firstName ? `${firstName}’s practice` : 'Guest practice'}
                summary={`${playerStats.thisWeekSwings} swings this week`}
                action={activePlayer ? (
                  <button onClick={() => goProfile(activePlayer)} className="px-2 py-1 rounded-md text-[11px] text-white/45 hover:text-white hover:bg-white/10">
                    Profile
                  </button>
                ) : undefined}
              >
                {activePlayer ? (
                  <PlayerStats days={days} name={activePlayer} weeks={12} onDayClick={jumpToDay} showDetails={false} />
                ) : (
                  <div className="flex flex-col gap-3">
                    <p className="text-xs text-white/50">No player picked, so swings save to the Guest folder.</p>
                    <div className="flex flex-wrap gap-2">
                      {options.slice(0, 4).map((n) => (
                        <button key={n} onClick={() => setActivePlayer(n)} className="flex items-center gap-2 pl-1 pr-3 py-1 rounded-full bg-white/[0.05] hover:bg-white/10 text-xs text-white/75">
                          <Avatar name={n} size={22} /> {n}
                        </button>
                      ))}
                      <button onClick={() => goProfile(NEW_PROFILE)} className="flex items-center gap-1.5 px-3 py-1 rounded-full border border-accent-500/40 text-xs text-accent-400 hover:bg-accent-500/10">
                        <UserPlus size={12} /> New player
                      </button>
                    </div>
                  </div>
                )}
              </Widget>

              <Widget
                id="activity"
                icon={Activity}
                title="Activity"
                summary={`${stats.thisWeekSwings} swings this week · everyone`}
              >
                <ActivityCard stats={stats} onDayClick={jumpToDay} onPlayerClick={(n) => goProfile(n)} bare />
              </Widget>
            </aside>
          )}
        </div>
      </div>
    </div>
  )
}
