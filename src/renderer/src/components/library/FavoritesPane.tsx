/**
 * Library → Favorites: every swing that's been starred (captures, imports and
 * Tour Library swings). Star a swing anywhere (Home, Analyze's star or F key,
 * any thumbnail) to put it here. Filters, search, sort, tags/notes, renaming
 * when the angle, club or player changes. Click a card to open it in Analyze;
 * tick two to compare them side by side.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Search, Star, RefreshCw, Pencil, X, Check, Columns, FolderOpen, Tag, StickyNote, Loader2, SlidersHorizontal, Film
} from 'lucide-react'
import { FavoriteStar, AngleClubTags } from '../common/FavoriteStar'
import { useSwingDbStore, type SwingRecord } from '../../store/swingDbStore'
import { usePlayerStore, sameName } from '../../store/playerStore'
import { useUiStore } from '../../store/uiStore'
import { openClips } from '../../lib/home/openSwing'
import { cn } from '../../lib/utils/cn'
import type { CameraAngle, Clip } from '../../types/clip'
import { ClubSelect } from '../common/ClubSelect'
import { useBag } from '../../store/playerStore'
import { clubLabel, parseTaggedFileName, sortClubs } from '../../../../shared/clubs'

const api = (): any => (window as any).electronAPI

const ANGLES = ['FO', 'DL', 'Other'] as const
const ALL = '__all'
const GUEST = '__guest'
/** Cards drawn at once; "Show more" adds this many again. */
const PAGE = 120

type KindFilter = 'all' | 'capture' | 'import' | 'tour'
type SortOrder = 'newest' | 'oldest'

function toClip(r: SwingRecord): Clip {
  const angle: CameraAngle = r.angle === 'FO' || r.angle === 'DL' || r.angle === 'Other' ? r.angle : ''
  return {
    id: `rec-${r.filePath}`,
    name: r.name,
    filePath: r.filePath,
    duration: 0,
    fps: 30,
    frameCount: 0,
    thumbnailPath: null,
    recordedAt: new Date(r.mtimeMs).toISOString(),
    cameraLabel: r.kind === 'tour' ? 'Tour Library' : r.player ?? 'Guest',
    cameraAngle: angle,
    club: r.club,
    tags: r.tags,
    annotations: []
  }
}

function who(r: SwingRecord): string {
  return r.kind === 'tour' ? 'Tour' : r.player ?? 'Guest'
}

function timeOf(ms: number): string {
  return new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

function swingLabel(r: SwingRecord): string {
  const n = r.number !== null ? String(r.number).padStart(2, '0') : ''
  // Tagged names (7i-FO-01): the club and its number
  if (r.club && r.number !== null && parseTaggedFileName(r.name)) return `${clubLabel(r.club)} ${n}`
  if (r.kind === 'capture') return `Swing ${r.number ?? ''}`.trim()
  if (r.kind === 'import') return `Import ${n}`.trim()
  return r.name.replace(/\.[^.]+$/, '')
}

function dateHeading(key: string): string {
  const [y, m, d] = key.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  const today = new Date()
  const yest = new Date(); yest.setDate(today.getDate() - 1)
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString()
  if (same(date, today)) return 'Today'
  if (same(date, yest)) return 'Yesterday'
  return date.toLocaleDateString(undefined, {
    weekday: 'short', month: 'short', day: 'numeric', year: y === today.getFullYear() ? undefined : 'numeric'
  })
}

// ── Card ─────────────────────────────────────────────────────────────────────

function Thumb({ filePath }: { filePath: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    setUrl(null)
    const el = ref.current
    if (!el) return
    let cancelled = false
    const obs = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      obs.disconnect()
      api()?.fs.getThumbnail(filePath).then((d: string | null) => { if (!cancelled && d) setUrl(d) }).catch(() => {})
    }, { rootMargin: '200px' })
    obs.observe(el)
    return () => { cancelled = true; obs.disconnect() }
  }, [filePath])
  return (
    <div ref={ref} className="absolute inset-0">
      {url
        ? <img src={url} className="w-full h-full object-cover" alt="" />
        : <div className="w-full h-full flex items-center justify-center"><Film size={18} className="text-white/15" /></div>}
    </div>
  )
}

function SwingCard({
  r, selected, onOpen, onSelect, onEdit
}: {
  r: SwingRecord
  selected: boolean
  onOpen: () => void
  onSelect: () => void
  onEdit: () => void
}) {
  return (
    <div
      className={cn(
        'group relative flex flex-col rounded-lg overflow-hidden bg-black/40 border transition-colors',
        selected ? 'border-accent-500 ring-1 ring-accent-500/50' : 'border-white/5 hover:border-accent-500/40'
      )}
    >
      <button onClick={onOpen} title={`Open in Analyze: ${r.name}`} className="relative aspect-[4/5] bg-black text-left">
        <Thumb filePath={r.filePath} />
      </button>

      {/* Corner controls: favorite (top left), compare (top right) */}
      <FavoriteStar filePath={r.filePath} favorite={r.favorite} />
      <button
        onClick={onSelect}
        title={selected ? 'Unselect' : 'Select to compare'}
        aria-pressed={selected}
        className={cn(
          'absolute top-1.5 right-1.5 w-6 h-6 rounded-full border flex items-center justify-center transition-opacity',
          selected ? 'bg-accent-500 border-accent-500 text-black opacity-100' : 'bg-black/60 border-white/30 text-transparent opacity-0 group-hover:opacity-100'
        )}
      >
        <Check size={13} strokeWidth={3} />
      </button>

      <div className="flex items-start gap-1 px-2 py-1.5">
        <div className="flex-1 min-w-0">
          <p className="text-xs text-white/80 truncate">
            <span className="font-semibold">{who(r)}</span>
            <span className="text-white/40"> · {swingLabel(r)}</span>
          </p>
          <div className="flex items-center gap-1.5 mt-1">
            <AngleClubTags angles={[r.angle]} club={r.club} />
            <span className="text-[11px] text-white/35 truncate">{timeOf(r.mtimeMs)}</span>
          </div>
          {(r.tags.length > 0 || r.notes) && (
            <div className="flex items-center gap-1 mt-1 overflow-hidden">
              {r.notes && <StickyNote size={11} className="text-white/35 shrink-0" />}
              {r.tags.slice(0, 3).map((t) => (
                <span key={t} className="px-1.5 py-0.5 rounded-full bg-white/[0.07] text-[10px] text-white/60 truncate max-w-[90px]">{t}</span>
              ))}
              {r.tags.length > 3 && <span className="text-[10px] text-white/35">+{r.tags.length - 3}</span>}
            </div>
          )}
        </div>
        <button onClick={onEdit} title="Edit tags, notes, angle, club, player" className="p-1 rounded text-white/30 hover:text-white/85 hover:bg-white/10">
          <Pencil size={12} />
        </button>
      </div>
    </div>
  )
}

// ── Editor drawer ────────────────────────────────────────────────────────────

function Editor({ r, players, onClose }: { r: SwingRecord; players: string[]; onClose: () => void }) {
  const retag = useSwingDbStore((s) => s.retag)
  const saveTagsNotes = useSwingDbStore((s) => s.saveTagsNotes)
  const setFavorite = useSwingDbStore((s) => s.setFavorite)
  const showToast = useUiStore((s) => s.showToast)

  const [angle, setAngle] = useState(r.angle)
  const [club, setClub] = useState(r.club)
  const [player, setPlayer] = useState<string>(r.player ?? GUEST)
  const [tags, setTags] = useState<string[]>(r.tags)
  const [tagInput, setTagInput] = useState('')
  const [notes, setNotes] = useState(r.notes)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Badges from the bag of the player this swing belongs to (after any change above)
  const bag = useBag(player === GUEST ? null : player)

  const renamable = r.kind === 'capture' || r.kind === 'import'
  const playerChanged = (player === GUEST ? null : player) !== r.player &&
    !(player !== GUEST && r.player && sameName(player, r.player))
  const nameChanged = angle !== r.angle || club !== r.club || playerChanged
  const pendingTags = tagInput.trim() && !tags.some((t) => t.toLowerCase() === tagInput.trim().toLowerCase())
    ? [...tags, tagInput.replace(/,/g, ' ').replace(/\s+/g, ' ').trim()]
    : tags
  const indexChanged = notes !== r.notes || pendingTags.join('\n') !== r.tags.join('\n')

  const addTag = () => {
    const v = tagInput.replace(/,/g, ' ').replace(/\s+/g, ' ').trim()
    if (v && !tags.some((t) => t.toLowerCase() === v.toLowerCase())) setTags([...tags, v])
    setTagInput('')
  }

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      let path = r.filePath
      if (indexChanged) {
        if (!(await saveTagsNotes(path, { tags: pendingTags, notes }))) throw new Error('Couldn’t save tags and notes.')
      }
      if (nameChanged && renamable) {
        const changes: { angle?: string; club?: string; player?: string | null } = {}
        if (angle !== r.angle) changes.angle = angle
        if (club !== r.club) changes.club = club
        if (playerChanged) changes.player = player === GUEST ? null : player
        const err = await retag(path, changes)
        if (err) throw new Error(err)
        showToast(r.kind === 'capture' && (changes.club !== undefined || changes.player !== undefined)
          ? 'Saved. Both angles of this swing were renamed.'
          : 'Saved and renamed.')
      } else {
        showToast('Saved')
      }
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const chip = (on: boolean) => cn(
    'px-2.5 py-1 rounded text-xs transition-colors',
    on ? 'bg-accent-500 text-black font-semibold' : 'bg-white/5 text-white/50 hover:text-white/85 hover:bg-white/10'
  )

  return (
    <aside
      data-no-global-hotkeys
      className="w-[320px] shrink-0 flex flex-col border-l border-white/5 bg-surface-800 min-h-0"
    >
      <div className="flex items-center gap-2 px-4 py-3 border-b border-white/5">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-white/90 truncate">{who(r)} · {swingLabel(r)}</p>
          <p className="text-[11px] text-white/35 truncate font-mono" title={r.relPath}>{r.name}</p>
        </div>
        <button
          onClick={async () => { await setFavorite(r.filePath) }}
          title={r.favorite ? 'Remove from favorites' : 'Add to favorites'}
          className={cn('p-1.5 rounded hover:bg-white/10', r.favorite ? 'text-amber-300' : 'text-white/40 hover:text-amber-200')}
        >
          <Star size={15} fill={r.favorite ? 'currentColor' : 'none'} />
        </button>
        <button onClick={onClose} className="p-1.5 rounded text-white/40 hover:text-white hover:bg-white/10" title="Close"><X size={15} /></button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
        {r.originalName && (
          <p className="text-[11px] text-white/35">Imported from <span className="text-white/55">{r.originalName}</span></p>
        )}

        <section className="flex flex-col gap-1.5">
          <h4 className="text-[11px] uppercase tracking-wider text-white/35 font-semibold">Player</h4>
          <select
            value={player}
            onChange={(e) => setPlayer(e.target.value)}
            disabled={!renamable}
            className="h-8 px-2 rounded bg-white/5 border border-white/10 text-sm text-white/85 outline-none focus:border-accent-500/60 disabled:opacity-40"
          >
            <option value={GUEST}>Guest</option>
            {players.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </section>

        <section className="flex flex-col gap-1.5">
          <h4 className="text-[11px] uppercase tracking-wider text-white/35 font-semibold">Angle</h4>
          <div className="flex flex-wrap gap-1.5">
            {ANGLES.map((a) => (
              <button key={a} disabled={!renamable} onClick={() => setAngle(angle === a ? '' : a)} className={cn(chip(angle === a), 'font-mono disabled:opacity-40')}>{a}</button>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-1.5">
          <h4 className="text-[11px] uppercase tracking-wider text-white/35 font-semibold">Club</h4>
          <ClubSelect
            value={club}
            onChange={setClub}
            bag={bag}
            player={player === GUEST ? null : player}
            disabled={!renamable}
            size={34}
            caption=""
          />
          {renamable && nameChanged && (
            <p className="text-[11px] text-amber-300/80">
              Saving renames the file{r.kind === 'capture' && (club !== r.club || playerChanged) ? ' (both angles of this swing move together)' : ''}.
            </p>
          )}
          {!renamable && (
            <p className="text-[11px] text-white/35">
              {r.kind === 'tour' ? 'Tour Library swings keep their own names.' : 'This file wasn’t named by the app, so angle, club and player can’t be changed here.'}
            </p>
          )}
        </section>

        <section className="flex flex-col gap-1.5">
          <h4 className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-white/35 font-semibold"><Tag size={11} /> Tags</h4>
          <div className="flex flex-wrap gap-1.5">
            {tags.map((t) => (
              <span key={t} className="flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-full bg-white/[0.08] text-xs text-white/75">
                {t}
                <button onClick={() => setTags(tags.filter((x) => x !== t))} className="p-0.5 rounded-full hover:bg-white/15 text-white/45 hover:text-white" title="Remove tag"><X size={10} /></button>
              </span>
            ))}
          </div>
          <input
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag() }
              else if (e.key === 'Backspace' && !tagInput && tags.length) setTags(tags.slice(0, -1))
            }}
            onBlur={addTag}
            placeholder="Add a tag and press Enter (e.g. over the top, lesson 3)"
            className="h-8 px-2 rounded bg-white/5 border border-white/10 text-sm text-white/85 placeholder:text-white/25 outline-none focus:border-accent-500/60"
          />
        </section>

        <section className="flex flex-col gap-1.5">
          <h4 className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-white/35 font-semibold"><StickyNote size={11} /> Notes</h4>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={5}
            placeholder="What you saw, what to work on…"
            className="px-2 py-1.5 rounded bg-white/5 border border-white/10 text-sm text-white/85 placeholder:text-white/25 outline-none focus:border-accent-500/60 resize-y"
          />
        </section>

        {error && <p className="text-xs text-red-400">{error}</p>}
      </div>

      <div className="flex items-center gap-2 px-4 py-3 border-t border-white/5">
        <button onClick={onClose} className="px-3 py-1.5 rounded text-xs text-white/50 hover:text-white hover:bg-white/5">Cancel</button>
        <div className="flex-1" />
        <button
          onClick={save}
          disabled={busy || (!nameChanged && !indexChanged)}
          className="flex items-center gap-1.5 px-4 py-1.5 rounded bg-accent-500 text-black text-xs font-semibold hover:bg-accent-400 disabled:opacity-40"
        >
          {busy && <Loader2 size={12} className="animate-spin" />} Save
        </button>
      </div>
    </aside>
  )
}

// ── Pane ─────────────────────────────────────────────────────────────────────

export function FavoritesPane() {
  const records = useSwingDbStore((s) => s.records)
  const loading = useSwingDbStore((s) => s.loading)
  const load = useSwingDbStore((s) => s.load)
  const rescan = useSwingDbStore((s) => s.rescan)
  const profiles = usePlayerStore((s) => s.players)
  const playersLoaded = usePlayerStore((s) => s.loaded)
  const showToast = useUiStore((s) => s.showToast)

  const [query, setQuery] = useState('')
  const [player, setPlayer] = useState<string>(ALL)
  const [angle, setAngle] = useState<string>(ALL)
  const [club, setClub] = useState<string>(ALL)
  const [kind, setKind] = useState<KindFilter>('all')
  const [tag, setTag] = useState<string>(ALL)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [sort, setSort] = useState<SortOrder>('newest')
  const [showFilters, setShowFilters] = useState(true)
  const [selected, setSelected] = useState<string[]>([])
  const [editing, setEditing] = useState<string | null>(null)
  const [limit, setLimit] = useState(PAGE)
  const [rescanning, setRescanning] = useState(false)

  useEffect(() => { void load() }, [load])
  useEffect(() => { if (!playersLoaded) void usePlayerStore.getState().load() }, [playersLoaded])
  // New swings from Capture / imports while the app was in the background
  useEffect(() => {
    const onFocus = () => { void load() }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [load])

  // Only starred swings live here
  const all = useMemo(() => (records ?? []).filter((r) => r.favorite), [records])
  /** Clubs on these swings, longest first (for the club filter) */
  const clubsInData = useMemo(() => sortClubs([...new Set(all.map((r) => r.club).filter(Boolean))]), [all])

  // Players: profiles + anyone with a folder, A–Z
  const playerNames = useMemo(() => {
    const names: string[] = []
    for (const n of all.map((r) => r.player).filter(Boolean) as string[]) {
      if (!names.some((x) => sameName(x, n))) names.push(n)
    }
    return names.sort((a, b) => a.localeCompare(b))
  }, [all])
  // Every golfer (for the editor's Player list), not just those with favorites
  const editorPlayers = useMemo(() => {
    const names: string[] = []
    for (const n of [...profiles.map((p) => p.name), ...(records ?? []).map((r) => r.player).filter(Boolean) as string[]]) {
      if (!names.some((x) => sameName(x, n))) names.push(n)
    }
    return names.sort((a, b) => a.localeCompare(b))
  }, [profiles, records])
  const hasGuest = all.some((r) => r.player === null && r.kind !== 'tour')
  const hasTour = all.some((r) => r.kind === 'tour')
  const allTags = useMemo(() => {
    const m = new Map<string, string>()
    for (const r of all) for (const t of r.tags) if (!m.has(t.toLowerCase())) m.set(t.toLowerCase(), t)
    return [...m.values()].sort((a, b) => a.localeCompare(b))
  }, [all])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    const out = all.filter((r) => {
      if (player !== ALL) {
        if (player === GUEST ? (r.player !== null || r.kind === 'tour') : !sameName(r.player, player)) return false
      }
      if (angle !== ALL && (r.angle || 'none') !== angle) return false
      if (club !== ALL && (r.club || 'none') !== club) return false
      if (kind !== 'all' && r.kind !== kind) return false
      if (tag !== ALL && !r.tags.some((t) => t.toLowerCase() === tag.toLowerCase())) return false
      if (from && r.date < from) return false
      if (to && r.date > to) return false
      if (q) {
        const hay = [r.name, who(r), r.date, r.angle, r.club, r.notes, r.originalName ?? '', ...r.tags].join(' ').toLowerCase()
        if (!q.split(/\s+/).every((w) => hay.includes(w))) return false
      }
      return true
    })
    out.sort((a, b) => {
      const d = a.date === b.date ? a.mtimeMs - b.mtimeMs : a.date < b.date ? -1 : 1
      return sort === 'newest' ? -d : d
    })
    return out
  }, [all, query, player, angle, club, kind, tag, from, to, sort])

  useEffect(() => { setLimit(PAGE) }, [query, player, angle, club, kind, tag, from, to, sort])

  // Group the visible cards by date
  const groups = useMemo(() => {
    const out: Array<{ date: string; items: SwingRecord[] }> = []
    for (const r of shown.slice(0, limit)) {
      const last = out[out.length - 1]
      if (last && last.date === r.date) last.items.push(r)
      else out.push({ date: r.date, items: [r] })
    }
    return out
  }, [shown, limit])

  const filtersOn = player !== ALL || angle !== ALL || club !== ALL || kind !== 'all' || tag !== ALL || !!from || !!to || !!query
  const clearFilters = () => {
    setQuery(''); setPlayer(ALL); setAngle(ALL); setClub(ALL); setKind('all'); setTag(ALL); setFrom(''); setTo('')
  }

  const toggleSelect = (path: string) => {
    setSelected((prev) => prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path].slice(-2))
  }
  const byPath = (p: string) => all.find((r) => r.filePath === p)
  const editingRec = editing ? byPath(editing) : undefined

  // Drop a selection / editor whose file was renamed, removed or un-starred
  useEffect(() => {
    if (!records) return
    setSelected((prev) => prev.filter((p) => all.some((r) => r.filePath === p)))
    if (editing && !all.some((r) => r.filePath === editing)) setEditing(null)
  }, [records, all])

  const compare = () => {
    const [a, b] = selected.map(byPath)
    if (!a || !b) return
    openClips(toClip(a), toClip(b))
  }

  const doRescan = async () => {
    setRescanning(true)
    try {
      const r = await rescan()
      if (r) showToast(`Rescan done: ${r.total} videos${r.renamed ? `, ${r.renamed} renamed to Club-Angle-NN` : ''}${r.added ? `, ${r.added} added` : ''}${r.removed ? `, ${r.removed} missing removed` : ''}.`)
    } finally {
      setRescanning(false)
    }
  }

  const sel = 'h-8 px-2 rounded bg-white/5 border border-white/10 text-xs text-white/75 outline-none focus:border-accent-500/60'

  return (
    <div className="flex-1 flex min-h-0">
      <div className="flex-1 flex flex-col min-w-0">
        {/* Search + main actions */}
        <div className="flex items-center gap-2 px-4 py-2 border-b border-white/5 shrink-0">
          <Search size={14} className="text-white/30 shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search favorites: players, tags, notes, file names…"
            className="flex-1 bg-transparent text-sm text-white/80 placeholder:text-white/20 outline-none"
          />
          <button
            onClick={() => setShowFilters(!showFilters)}
            aria-pressed={showFilters}
            className={cn('flex items-center gap-1.5 h-8 px-2.5 rounded text-xs transition-colors', showFilters ? 'bg-white/10 text-white/85' : 'text-white/45 hover:text-white/85 hover:bg-white/5')}
          >
            <SlidersHorizontal size={13} /> Filters
          </button>
          <select value={sort} onChange={(e) => setSort(e.target.value as SortOrder)} className={sel} title="Sort">
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
          <button
            onClick={doRescan}
            disabled={rescanning || loading}
            title="Rescan the Swing Database folder (keeps favorites right after moving or renaming files in Explorer)"
            className="flex items-center gap-1.5 h-8 px-2.5 rounded text-xs text-white/45 hover:text-white/85 hover:bg-white/5 disabled:opacity-40"
          >
            <RefreshCw size={13} className={rescanning || loading ? 'animate-spin' : ''} /> Rescan
          </button>
          <button
            onClick={() => api()?.swings.openRoot()}
            title="Open the Swing Database folder"
            className="p-1.5 rounded text-white/40 hover:text-white/80 hover:bg-white/5"
          >
            <FolderOpen size={14} />
          </button>
        </div>

        {showFilters && (
          <div className="flex flex-wrap items-center gap-2 px-4 py-2 border-b border-white/5 shrink-0">
            <select value={player} onChange={(e) => setPlayer(e.target.value)} className={sel} title="Player">
              <option value={ALL}>All golfers</option>
              {playerNames.map((p) => <option key={p} value={p}>{p}</option>)}
              {hasGuest && <option value={GUEST}>Guest</option>}
            </select>
            <div className="flex rounded overflow-hidden border border-white/10">
              {[ALL, 'FO', 'DL', 'Other'].map((a) => (
                <button
                  key={a}
                  onClick={() => setAngle(a)}
                  className={cn('h-8 px-2.5 text-[11px] transition-colors', angle === a ? 'bg-white/15 text-white/90' : 'text-white/40 hover:text-white/70')}
                >
                  {a === ALL ? 'All angles' : a}
                </button>
              ))}
            </div>
            <select value={club} onChange={(e) => setClub(e.target.value)} className={sel} title="Club">
              <option value={ALL}>Any club</option>
              {clubsInData.map((c) => <option key={c} value={c}>{clubLabel(c)}</option>)}
              <option value="none">No club</option>
            </select>
            <select value={kind} onChange={(e) => setKind(e.target.value as KindFilter)} className={sel} title="Captures or imports">
              <option value="all">All kinds</option>
              <option value="capture">Captures</option>
              <option value="import">Imports</option>
              {hasTour && <option value="tour">Tour Library</option>}
            </select>
            <select value={tag} onChange={(e) => setTag(e.target.value)} className={sel} title="Tag" disabled={!allTags.length}>
              <option value={ALL}>{allTags.length ? 'Any tag' : 'No tags yet'}</option>
              {allTags.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <label className="flex items-center gap-1.5 text-[11px] text-white/40">
              From <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className={cn(sel, '[color-scheme:dark]')} />
            </label>
            <label className="flex items-center gap-1.5 text-[11px] text-white/40">
              to <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className={cn(sel, '[color-scheme:dark]')} />
            </label>
            {filtersOn && (
              <button onClick={clearFilters} className="h-8 px-2.5 rounded text-[11px] text-white/45 hover:text-white/85 hover:bg-white/5">Clear</button>
            )}
          </div>
        )}

        {/* Compare bar */}
        {selected.length > 0 && (
          <div className="flex items-center gap-3 px-4 py-2 border-b border-accent-500/20 bg-accent-500/[0.06] text-xs shrink-0">
            <span className="text-white/70">
              {selected.length === 1 ? '1 swing selected. Pick one more to compare.' : '2 swings selected'}
            </span>
            <div className="flex-1" />
            <button onClick={() => setSelected([])} className="px-2.5 py-1 rounded text-white/50 hover:text-white hover:bg-white/5">Clear</button>
            <button
              onClick={compare}
              disabled={selected.length !== 2}
              className="flex items-center gap-1.5 px-3 py-1 rounded bg-accent-500 text-black font-semibold hover:bg-accent-400 disabled:opacity-40"
            >
              <Columns size={13} /> Compare side by side
            </button>
          </div>
        )}

        {/* Grid */}
        <div className="flex-1 overflow-y-auto p-4">
          {records === null ? (
            <div className="h-32 flex items-center justify-center"><RefreshCw size={18} className="text-white/20 animate-spin" /></div>
          ) : all.length === 0 ? (
            <div className="h-56 flex flex-col items-center justify-center gap-2 text-white/30 text-sm text-center px-8">
              <Star size={32} strokeWidth={1} />
              <p className="text-white/50">No favorites yet</p>
              <p className="text-xs text-white/30 max-w-md">
                Tap the star in the corner of any swing on Home, in Analyze’s clip panel or the Pro Library,
                or press <kbd className="px-1 rounded bg-white/10 font-mono">F</kbd> while watching a swing in Analyze.
              </p>
            </div>
          ) : shown.length === 0 ? (
            <div className="h-32 flex flex-col items-center justify-center gap-2 text-white/30 text-sm">
              No swings match these filters.
              <button onClick={clearFilters} className="text-xs text-accent-400 hover:underline">Clear filters</button>
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              {groups.map((g) => (
                <section key={g.date}>
                  <h3 className="mb-2 text-[11px] uppercase tracking-wider text-white/40">
                    {dateHeading(g.date)} <span className="text-white/20 normal-case tracking-normal">· {g.date}</span>
                  </h3>
                  <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(160px,1fr))]">
                    {g.items.map((r) => (
                      <SwingCard
                        key={r.filePath}
                        r={r}
                        selected={selected.includes(r.filePath)}
                        onOpen={() => openClips(toClip(r), null)}
                        onSelect={() => toggleSelect(r.filePath)}
                        onEdit={() => setEditing(r.filePath)}
                      />
                    ))}
                  </div>
                </section>
              ))}
              {shown.length > limit && (
                <button onClick={() => setLimit(limit + PAGE)} className="self-center px-4 py-2 rounded bg-white/5 hover:bg-white/10 text-xs text-white/60">
                  Show more ({shown.length - limit} left)
                </button>
              )}
            </div>
          )}
        </div>

        {records && all.length > 0 && (
          <div className="flex items-center gap-3 px-4 py-1.5 border-t border-white/5 text-[11px] text-white/30 shrink-0">
            <span>{shown.length === all.length ? `${all.length} favorites` : `${shown.length} of ${all.length} favorites`}</span>
            <span className="ml-auto">Press <kbd className="px-1 rounded bg-white/10 font-mono">F</kbd> in Analyze to favorite the swing you’re watching</span>
          </div>
        )}
      </div>

      {editingRec && (
        <Editor key={editingRec.filePath} r={editingRec} players={editorPlayers} onClose={() => setEditing(null)} />
      )}
    </div>
  )
}
