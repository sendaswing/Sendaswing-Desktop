import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react'
import { BookOpen, Search, Settings, Cloud, RefreshCw, CheckCircle2, X, WifiOff, Folder, Star, Check, Columns } from 'lucide-react'
import { FavoritesPane } from './FavoritesPane'
import { videoThumbnail } from '../../lib/utils/videoThumb'
import { FavoriteStar, AngleClubTags } from '../common/FavoriteStar'
import { useFavoritePaths } from '../../store/swingDbStore'
import { useSettingsStore, type LibrarySource } from '../../store/settingsStore'
import { useAnalysisStore } from '../../store/analysisStore'
import { useClipStore } from '../../store/clipStore'
import { cn } from '../../lib/utils/cn'
import { PageHeader } from '../common/PageHeader'
import { ArtIcon } from '../common/ArtIcon'
import { importFolder } from '../common/artIcons'
import { openClips } from '../../lib/home/openSwing'
import type { Clip, CameraAngle, ClubType } from '../../types/clip'
import { clubFromText, clubInFileName, clubLabel, sortClubs, toClubKey } from '../../../../shared/clubs'
import type { AppRoute } from '../layout/Sidebar'

interface LibraryViewProps {
  onNavigate: (route: AppRoute) => void
}

interface LibraryFile {
  name: string
  filePath: string
  /** 0 if unknown (older main process) */
  mtimeMs?: number
}

/** Mirrors ProItem / ProListResult in src/main/ipc/proLibrary.ts */
interface ProItem {
  id: string
  name: string
  sizeBytes: number
  modifiedTime: string
  folder: string
  cachedPath: string | null
}
type ProListResult =
  | { ok: true; items: ProItem[]; fetchedAt: string; offline: boolean }
  | { ok: false; code: 'no-key' | 'network' | 'api'; error: string }

const api = (): any => (window as any).electronAPI

// ── Helpers ──────────────────────────────────────────────────────────────────

/** "Tiger Woods - FO - Driver - 2014.mp4" → player, angle, club (DR), year. Club keys: shared/clubs.ts */
function parseSwingName(fileName: string): { player: string; angle: CameraAngle; club: ClubType; detail: string } {
  const base = fileName.replace(/\.[^.]+$/, '')
  const parts = base.split(/\s+-\s+/).map((p) => p.trim()).filter(Boolean)
  let angle: CameraAngle = ''
  let club: ClubType = ''
  const rest: string[] = []
  for (const p of parts.slice(1)) {
    const up = p.toUpperCase()
    if (!angle && (up === 'FO' || up === 'DL')) { angle = up as CameraAngle; continue }
    const c = p.length > 1 ? toClubKey(p) : ''
    if (!club && c) { club = c; continue }
    rest.push(p)
  }
  // App-named files (7i-FO-01.mp4, capture.DL.03.Iron.mp4) or a club anywhere in the name
  if (!club) club = clubInFileName(fileName) || clubFromText(base)
  return { player: parts[0] ?? base, angle, club, detail: [club ? clubLabel(club) : '', ...rest].filter(Boolean).join(' · ') }
}

function formatSize(bytes: number): string {
  if (bytes <= 0) return ''
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
}

/** Lazy OS thumbnail for a local file (fast path only — no video decode). */
function useLazyThumbnail(filePath: string | null) {
  const ref = useRef<HTMLDivElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    setUrl(null)
    const el = ref.current
    if (!el || !filePath) return
    let cancelled = false
    const obs = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      obs.disconnect()
      api()?.fs.getThumbnail(filePath).then((d: string | null) => { if (!cancelled && d) setUrl(d) }).catch(() => {})
    }, { rootMargin: '200px' })
    obs.observe(el)
    return () => { cancelled = true; obs.disconnect() }
  }, [filePath])
  return { ref, url }
}

// ── Folder mode (a folder on this PC) ────────────────────────────────────────

function VideoThumbnail({
  file,
  onClick,
  selected,
  onSelect
}: {
  file: LibraryFile
  onClick: () => void
  selected: boolean
  onSelect: () => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [thumbUrl, setThumbUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const loadThumbnail = useCallback(async () => {
    if (thumbUrl || loading) return
    setLoading(true)
    try {
      const url = await videoThumbnail(file.filePath)
      if (url) setThumbUrl(url)
    } catch {
    } finally {
      setLoading(false)
    }
  }, [file.filePath, thumbUrl, loading])

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const obs = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) { obs.disconnect(); loadThumbnail() } },
      { rootMargin: '200px' }
    )
    obs.observe(el)
    return () => obs.disconnect()
  }, [loadThumbnail])

  const { angle, club } = parseSwingName(file.name)
  const when = file.mtimeMs ? new Date(file.mtimeMs) : null
  return (
    <div
      className={cn(
        'group relative flex flex-col rounded-lg overflow-hidden bg-black/40 border transition-colors',
        selected ? 'border-gold-500 ring-1 ring-gold-500/50' : 'border-white/5 hover:border-gold-500/40'
      )}
    >
      <button onClick={onClick} title={`Open in Analyze: ${file.name}`} className="text-left">
        <div ref={containerRef} className="relative aspect-[4/5] bg-black">
          {thumbUrl
            ? <img src={thumbUrl} className="w-full h-full object-cover" alt="" />
            : <div className="w-full h-full flex items-center justify-center text-white/10 text-xs">
                {loading ? 'Loading…' : ''}
              </div>
          }
        </div>
      </button>
      <button
        onClick={onSelect}
        title={selected ? 'Unselect' : 'Select to compare'}
        aria-pressed={selected}
        className={cn(
          'absolute top-1.5 right-1.5 w-6 h-6 rounded-full border flex items-center justify-center transition-opacity',
          selected ? 'bg-gold-500 border-gold-500 text-black opacity-100' : 'bg-black/60 border-white/30 text-transparent opacity-0 group-hover:opacity-100'
        )}
      >
        <Check size={13} strokeWidth={3} />
      </button>
      <div className="px-2 py-1.5 flex flex-col gap-1 min-w-0">
        <p className="text-xs text-white/60 group-hover:text-white/90 truncate transition-colors">{file.name}</p>
        {(angle || club || when) && (
          <div className="flex items-center gap-1.5 min-w-0">
            <AngleClubTags angles={[angle]} club={club} />
            {when && (
              <span className="text-[11px] text-white/30 truncate">
                {when.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: when.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

type FolderSort = 'newest' | 'oldest' | 'name'

function FolderPane({ onOpen, onNavigate }: { onOpen: (clip: Clip) => void; onNavigate: (route: AppRoute) => void }) {
  const { libraryDir, setLibraryDir } = useSettingsStore()
  const [files, setFiles] = useState<LibraryFile[]>([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [angleFilter, setAngleFilter] = useState<string>('all')
  const [clubFilter, setClubFilter] = useState<string>('all')
  const [sort, setSort] = useState<FolderSort>('newest')
  const [selected, setSelected] = useState<string[]>([])

  const scan = useCallback(async (dir: string) => {
    if (!dir) return
    setLoading(true)
    try {
      const result = await api()?.fs.scanDirectory(dir)
      setFiles(result?.files ?? [])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const load = async () => {
      const dir: string = await api()?.settings.getLibraryDir() ?? ''
      if (dir) { setLibraryDir(dir); scan(dir) }
    }
    load()
  }, [])

  useEffect(() => {
    if (libraryDir) scan(libraryDir)
    setSelected([])
  }, [libraryDir])

  const toClip = (file: LibraryFile): Clip => {
    const { angle, club } = parseSwingName(file.name)
    return {
      // Same id as Analyze's Library tab, so a clip is only listed once
      id: `lib-${file.filePath}`,
      name: file.name,
      filePath: file.filePath,
      duration: 0,
      fps: 30,
      frameCount: 0,
      thumbnailPath: null,
      recordedAt: new Date().toISOString(),
      cameraLabel: 'Library',
      cameraAngle: angle,
      club,
      tags: [],
      annotations: []
    }
  }
  const open = (file: LibraryFile): void => onOpen(toClip(file))

  // Angle/club come from the file name ("Tiger - FO - Driver.mp4", "capture.DL.03.Iron.mp4")
  const parsed = useMemo(() => files.map((f) => ({ f, ...parseSwingName(f.name) })), [files])
  const clubsInFolder = useMemo(() => sortClubs([...new Set(parsed.map((p) => p.club).filter(Boolean))]), [parsed])
  const filtered = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    const out = parsed.filter((p) => {
      if (angleFilter !== 'all' && (p.angle || 'none') !== angleFilter) return false
      if (clubFilter !== 'all' && (p.club || 'none') !== clubFilter) return false
      if (words.length) {
        const hay = `${p.f.name} ${p.angle} ${p.club} ${p.player}`.toLowerCase()
        if (!words.every((w) => hay.includes(w))) return false
      }
      return true
    })
    out.sort((a, b) => {
      if (sort === 'name') return a.f.name.localeCompare(b.f.name, undefined, { numeric: true })
      const d = (a.f.mtimeMs ?? 0) - (b.f.mtimeMs ?? 0)
      return sort === 'newest' ? -d : d
    })
    return out.map((p) => p.f)
  }, [parsed, query, angleFilter, clubFilter, sort])
  const filtersOn = !!query || angleFilter !== 'all' || clubFilter !== 'all'
  const clearFilters = () => { setQuery(''); setAngleFilter('all'); setClubFilter('all') }

  const toggleSelect = (path: string) =>
    setSelected((prev) => (prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path].slice(-2)))
  const compare = () => {
    const [a, b] = selected.map((p) => files.find((f) => f.filePath === p))
    if (a && b) openClips(toClip(a), toClip(b))
  }
  const chooseFolder = async () => {
    const dir: string | null = await api()?.settings.setLibraryDir()
    if (dir) setLibraryDir(dir)
  }

  if (!libraryDir) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 text-white/30">
        <BookOpen size={40} strokeWidth={1} />
        <div className="text-center">
          <p className="text-sm mb-1 text-white/50">Pick a folder of swing videos</p>
          <p className="text-xs text-white/30 max-w-sm">
            Any folder on this PC or a drive (for example <span className="font-mono">G:\My Drive\Swing Database</span>).
            Your own captures and imports show up in Favorites once you star them.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={chooseFolder}
            className="flex items-center gap-1.5 px-4 py-2 rounded bg-accent-500 text-black text-sm font-semibold hover:bg-accent-400 transition-colors"
          >
            <Folder size={14} /> Choose folder…
          </button>
          <button
            onClick={() => onNavigate('settings')}
            className="flex items-center gap-1.5 px-4 py-2 rounded bg-white/5 hover:bg-white/10 text-sm text-white/50 hover:text-white/80 transition-colors"
          >
            <Settings size={14} /> Settings
          </button>
        </div>
      </div>
    )
  }

  return (
    <>
      <div className="flex items-center gap-2 px-4 py-1.5 text-[11px] text-white/45 bg-white/[0.02] border-b border-white/5 shrink-0">
        <Cloud size={12} className="text-white/30 shrink-0" />
        Click any tour swing to download it and open it in Analyze.
      </div>
      <div className="flex items-center gap-2 px-4 py-2 border-b border-white/5 shrink-0">
        <Search size={14} className="text-white/30 shrink-0" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name, angle or club…"
          className="flex-1 bg-transparent text-sm text-white/80 placeholder:text-white/20 outline-none"
        />
        {loading && <span className="text-xs text-white/30">Loading…</span>}
        <button
          onClick={chooseFolder}
          title={`Change folder (${libraryDir})`}
          className="flex items-center gap-1.5 max-w-[40%] px-2 py-1 rounded text-[11px] text-white/35 hover:text-white/80 hover:bg-white/5"
        >
          <Folder size={12} className="shrink-0" /><span className="font-mono truncate">{libraryDir}</span>
        </button>
        <button onClick={() => scan(libraryDir)} title="Refresh" className="p-1.5 rounded text-white/40 hover:text-white/80 hover:bg-white/5">
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 px-4 py-2 border-b border-white/5 shrink-0">
        <div className="flex rounded overflow-hidden border border-white/10">
          {['all', 'FO', 'DL', 'none'].map((a) => (
            <button
              key={a}
              onClick={() => setAngleFilter(a)}
              className={cn('h-8 px-2.5 text-[11px] transition-colors', angleFilter === a ? 'bg-white/15 text-white/90' : 'text-white/40 hover:text-white/70')}
            >
              {a === 'all' ? 'All angles' : a === 'none' ? 'No angle' : a}
            </button>
          ))}
        </div>
        <select value={clubFilter} onChange={(e) => setClubFilter(e.target.value)} className="h-8 px-2 rounded bg-white/5 border border-white/10 text-xs text-white/75 outline-none">
          <option value="all">Any club</option>
          {clubsInFolder.map((c) => <option key={c} value={c}>{clubLabel(c)}</option>)}
          <option value="none">No club</option>
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value as FolderSort)} className="h-8 px-2 rounded bg-white/5 border border-white/10 text-xs text-white/75 outline-none">
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="name">Name A–Z</option>
        </select>
        {filtersOn && (
          <button onClick={clearFilters} className="h-8 px-2.5 rounded text-[11px] text-white/45 hover:text-white/85 hover:bg-white/5">Clear</button>
        )}
        <span className="ml-auto text-[11px] text-white/30">
          {filtered.length === files.length ? `${files.length} videos` : `${filtered.length} of ${files.length} videos`}
        </span>
      </div>

      {selected.length > 0 && (
        <div className="flex items-center gap-3 px-4 py-2 border-b border-gold-500/20 bg-gold-500/[0.06] text-xs shrink-0">
          <span className="text-white/70">{selected.length === 1 ? '1 video selected. Pick one more to compare.' : '2 videos selected'}</span>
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

      {filtered.length === 0 && !loading && (
        <div className="flex-1 flex flex-col items-center justify-center gap-2 text-white/30 text-sm">
          {files.length ? 'No videos match these filters.' : 'No videos in this folder.'}
          {files.length
            ? <button onClick={clearFilters} className="text-xs text-gold-400 hover:underline">Clear filters</button>
            : <button onClick={chooseFolder} className="text-xs text-gold-400 hover:underline">Choose a different folder</button>}
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4">
        <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(160px,1fr))]">
          {filtered.map((file) => (
            <VideoThumbnail
              key={file.filePath}
              file={file}
              onClick={() => open(file)}
              selected={selected.includes(file.filePath)}
              onSelect={() => toggleSelect(file.filePath)}
            />
          ))}
        </div>
      </div>
    </>
  )
}

// ── Pro mode (public Google Drive "Swing Database") ──────────────────────────

function ProCard({
  item,
  progress,
  error,
  favorite,
  onClick,
  onCancel
}: {
  item: ProItem
  progress: ProProgress | undefined
  error: string | undefined
  favorite: boolean
  onClick: () => void
  onCancel: () => void
}) {
  const { player, angle, club } = parseSwingName(item.name)
  const extra = parseSwingName(item.name).detail.split(' · ').filter((x) => x && x !== clubLabel(club)).join(' · ')
  const { ref, url } = useLazyThumbnail(item.cachedPath)
  const pct = progress ? Math.min(100, Math.round(progress.pct * 100)) : 0

  return (
    <div className="relative">
      <button
        onClick={onClick}
        disabled={!!progress}
        className="group w-full flex flex-col rounded-lg overflow-hidden bg-black/40 border border-white/5 hover:border-gold-500/40 disabled:hover:border-white/5 transition-colors text-left"
        title={item.name}
      >
        <div ref={ref} className="relative aspect-[4/5] bg-black">
          {url
            ? <img src={url} className="w-full h-full object-cover" alt="" />
            : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-1 bg-gradient-to-br from-white/[0.04] to-transparent">
                <span className="text-2xl font-semibold tracking-wide text-white/25">{angle || '—'}</span>
                {!item.cachedPath && <Cloud size={14} className="text-white/15" />}
              </div>
            )}
          {item.cachedPath && (
            <span className="absolute top-1.5 right-1.5 flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/70 text-[10px] text-emerald-300/90">
              <CheckCircle2 size={10} /> Saved
            </span>
          )}
          {progress && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70">
              <span className="text-xs text-white/80">
                {progress.phase === 'optimize' ? 'Optimizing for scrubbing…' : 'Downloading…'} {pct}%
              </span>
              <div className="w-3/4 h-1.5 rounded bg-white/10 overflow-hidden">
                <div className="h-full bg-accent-500 transition-[width] duration-150" style={{ width: `${pct}%` }} />
              </div>
            </div>
          )}
        </div>
        <div className="px-2 py-1.5">
          <p className="text-xs text-white/70 group-hover:text-white/95 truncate transition-colors">{player}</p>
          <div className="flex items-center gap-1.5 mt-0.5">
            <AngleClubTags angles={[angle]} club={club} />
            <span className="text-[11px] text-white/30 truncate">{[extra, formatSize(item.sizeBytes)].filter(Boolean).join(' · ')}</span>
          </div>
          {error && <p className="text-[11px] text-red-400/90 truncate" title={error}>{error}</p>}
        </div>
      </button>
      {/* Favorites work once the swing is saved in the Tour Library */}
      {item.cachedPath && !progress && <FavoriteStar filePath={item.cachedPath} favorite={favorite} />}
      {progress && (
        <button
          onClick={onCancel}
          className="absolute top-1.5 right-1.5 p-1 rounded bg-black/70 text-white/60 hover:text-white"
          title="Cancel download"
        >
          <X size={12} />
        </button>
      )}
    </div>
  )
}

type AngleFilter = 'all' | 'FO' | 'DL'

/** Download, then convert to the studio format (see proLibrary.ts). */
interface ProProgress { phase: 'download' | 'optimize'; pct: number }

function ProPane({ onOpen }: { onOpen: (clip: Clip) => void }) {
  const [result, setResult] = useState<ProListResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState('')
  const [angleFilter, setAngleFilter] = useState<AngleFilter>('all')
  const [progress, setProgress] = useState<Record<string, ProProgress>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [cache, setCache] = useState<{ count: number; bytes: number } | null>(null)
  /** Only the swing clicked last opens in Analyze when its download finishes. */
  const lastClickedRef = useRef<string | null>(null)

  const refreshCache = useCallback(() => {
    api()?.proLibrary.cacheInfo().then((c: { count: number; bytes: number }) => setCache(c)).catch(() => {})
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const r = (await api()?.proLibrary.list()) as ProListResult | undefined
      setResult(r ?? { ok: false, code: 'api', error: 'Pro Library is not available in this build.' })
    } catch (err) {
      setResult({ ok: false, code: 'api', error: String(err) })
    } finally {
      setLoading(false)
      refreshCache()
    }
  }, [refreshCache])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    const off = api()?.proLibrary.onProgress((p: { id: string; phase: 'download' | 'optimize'; pct: number }) => {
      setProgress((prev) => (prev[p.id] ? { ...prev, [p.id]: { phase: p.phase, pct: p.pct } } : prev))
    })
    return () => { off?.() }
  }, [])

  const setItemCached = (id: string, filePath: string): void => {
    setResult((r) => (r && r.ok ? { ...r, items: r.items.map((it) => (it.id === id ? { ...it, cachedPath: filePath } : it)) } : r))
  }

  const open = async (item: ProItem): Promise<void> => {
    lastClickedRef.current = item.id
    setErrors((e) => { const n = { ...e }; delete n[item.id]; return n })
    // Not in the Tour Library yet: show download → optimize progress
    if (!item.cachedPath) setProgress((p) => ({ ...p, [item.id]: { phase: 'download', pct: 0 } }))

    const r = await api().proLibrary.download({ id: item.id, name: item.name, folder: item.folder, sizeBytes: item.sizeBytes })
    setProgress((p) => { const n = { ...p }; delete n[item.id]; return n })

    if (!r?.ok) {
      if (!r?.cancelled) setErrors((e) => ({ ...e, [item.id]: r?.error ?? 'Download failed' }))
      return
    }
    setItemCached(item.id, r.filePath)
    refreshCache()
    if (lastClickedRef.current !== item.id) return

    const { angle, club } = parseSwingName(item.name)
    onOpen({
      id: `pro-${item.id}`,
      name: item.name,
      filePath: r.filePath,
      duration: 0,
      fps: 30,
      frameCount: 0,
      thumbnailPath: null,
      recordedAt: item.modifiedTime || new Date().toISOString(),
      cameraLabel: 'Pro Library',
      cameraAngle: angle,
      club,
      tags: [],
      annotations: []
    })
  }

  const cancel = (id: string): void => {
    if (lastClickedRef.current === id) lastClickedRef.current = null
    api()?.proLibrary.cancel(id)
  }

  const clearCache = async (): Promise<void> => {
    if (!window.confirm('Delete the downloaded tour swings from the Tour Library folder? They download again the next time you open them.')) return
    await api()?.proLibrary.clearCache()
    setResult((r) => (r && r.ok ? { ...r, items: r.items.map((it) => ({ ...it, cachedPath: null })) } : r))
    refreshCache()
  }

  const favs = useFavoritePaths()
  const items = result && result.ok ? result.items : []
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const shown = items.filter((it) => {
      if (q && !`${it.name} ${it.folder}`.toLowerCase().includes(q)) return false
      if (angleFilter !== 'all' && parseSwingName(it.name).angle !== angleFilter) return false
      return true
    })
    const byFolder = new Map<string, ProItem[]>()
    for (const it of shown) {
      const list = byFolder.get(it.folder) ?? []
      list.push(it)
      byFolder.set(it.folder, list)
    }
    return Array.from(byFolder.entries())
      .sort(([a], [b]) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b)))
      .map(([folder, list]) => ({ folder, list: list.sort((a, b) => a.name.localeCompare(b.name)) }))
  }, [items, query, angleFilter])
  const shownCount = groups.reduce((n, g) => n + g.list.length, 0)
  const hasFolders = groups.some((g) => g.folder !== '')

  if (result && !result.ok) {
    const title = result.code === 'no-key'
      ? 'Pro Library isn\'t set up on this PC'
      : result.code === 'network' ? 'Can\'t reach Google Drive' : 'Pro Library couldn\'t load'
    const hint = result.code === 'no-key'
      ? 'The Google Drive key is missing (MAIN_VITE_GDRIVE_API_KEY in .env). Add it and restart the app.'
      : result.code === 'network' ? 'Check this PC\'s internet connection, then try again.' : result.error
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 text-white/30 px-8 text-center">
        {result.code === 'network' ? <WifiOff size={36} strokeWidth={1} /> : <Cloud size={36} strokeWidth={1} />}
        <p className="text-sm text-white/50">{title}</p>
        <p className="text-xs text-white/25 max-w-md">{hint}</p>
        <button
          onClick={load}
          disabled={loading}
          className="flex items-center gap-1.5 px-4 py-2 rounded bg-white/5 hover:bg-white/10 text-sm text-white/50 hover:text-white/80 transition-colors disabled:opacity-50"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Try again
        </button>
      </div>
    )
  }

  return (
    <>
      <div className="flex items-center gap-2 px-4 py-2 border-b border-white/5 shrink-0">
        <Search size={14} className="text-white/30 shrink-0" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search players, clubs, years…"
          className="flex-1 bg-transparent text-sm text-white/80 placeholder:text-white/20 outline-none"
        />
        <div className="flex rounded overflow-hidden border border-white/10">
          {(['all', 'FO', 'DL'] as AngleFilter[]).map((a) => (
            <button
              key={a}
              onClick={() => setAngleFilter(a)}
              className={`px-2.5 py-1 text-[11px] transition-colors ${angleFilter === a ? 'bg-white/15 text-white/90' : 'text-white/40 hover:text-white/70'}`}
            >
              {a === 'all' ? 'All' : a}
            </button>
          ))}
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="p-1.5 rounded text-white/40 hover:text-white/80 hover:bg-white/5 disabled:opacity-50"
          title="Check Drive for new swings"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {result?.ok && result.offline && (
        <div className="flex items-center gap-2 px-4 py-1.5 text-[11px] text-amber-300/80 bg-amber-500/5 border-b border-amber-500/10 shrink-0">
          <WifiOff size={12} /> Offline — showing the last list from Google Drive. Saved swings still open; others need internet.
        </div>
      )}

      {!result && loading && (
        <div className="flex-1 flex items-center justify-center text-white/25 text-sm">Loading the Pro Library…</div>
      )}

      {result?.ok && shownCount === 0 && !loading && (
        <div className="flex-1 flex items-center justify-center text-white/20 text-sm">
          {items.length === 0 ? 'No swings in the Swing Database yet' : 'No matches'}
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {groups.map((g) => (
          <section key={g.folder || '_root'}>
            {hasFolders && (
              <h3 className="flex items-center gap-1.5 mb-2 text-[11px] uppercase tracking-wider text-white/35">
                <Folder size={12} /> {g.folder || 'Swing Database'} <span className="text-white/20 normal-case tracking-normal">({g.list.length})</span>
              </h3>
            )}
            <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(160px,1fr))]">
              {g.list.map((it) => (
                <ProCard
                  key={it.id}
                  item={it}
                  progress={progress[it.id]}
                  error={errors[it.id]}
                  favorite={!!it.cachedPath && favs.has(it.cachedPath.toLowerCase())}
                  onClick={() => { void open(it) }}
                  onCancel={() => cancel(it.id)}
                />
              ))}
            </div>
          </section>
        ))}
      </div>

      {result?.ok && (
        <div className="flex items-center gap-3 px-4 py-1.5 border-t border-white/5 text-[11px] text-white/30 shrink-0">
          <span>{items.length} swings in the Swing Database</span>
          {cache && (
            <span>· {cache.count} saved in your Tour Library folder{cache.bytes > 0 ? ` (${formatSize(cache.bytes)})` : ''}</span>
          )}
          {cache && cache.count > 0 && (
            <button onClick={clearCache} className="ml-auto text-white/30 hover:text-white/70 underline-offset-2 hover:underline">
              Remove downloaded swings
            </button>
          )}
        </div>
      )}
    </>
  )
}

// ── Screen ───────────────────────────────────────────────────────────────────

export function LibraryView({ onNavigate }: LibraryViewProps) {
  const librarySource = useSettingsStore((s) => s.librarySource)
  const setLibrarySource = useSettingsStore((s) => s.setLibrarySource)
  const setActiveClip = useAnalysisStore((s) => s.setActiveClip)
  const addClip = useClipStore((s) => s.addClip)

  const openClip = useCallback((clip: Clip) => {
    // Add it to Analyze's clip panel so it stays easy to get back to
    addClip(clip)
    const added = useClipStore.getState().clips.find((c) => c.id === clip.id) ?? clip
    setActiveClip(added)
    onNavigate('analyze')
  }, [setActiveClip, addClip, onNavigate])

  const tabs: Array<{ id: LibrarySource; label: string; icon: React.ReactNode }> = [
    { id: 'pro', label: 'Pro Library', icon: <Cloud size={13} /> },
    { id: 'mine', label: 'Favorites', icon: <Star size={13} /> },
    { id: 'folder', label: 'My Folder', icon: <ArtIcon src={importFolder} size={15} /> }
  ]

  return (
    <div className="h-full flex flex-col">
      <PageHeader kicker="Swings" title="Library" sub="Tour swings, your favorites and any folder of videos" className="mx-4 mt-4" />
      <div className="flex items-center gap-1 px-4 pt-3 pb-2 shrink-0">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setLibrarySource(t.id)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs transition-colors ${
              librarySource === t.id ? 'bg-gold-500/15 text-gold-200 ring-1 ring-gold-500/30' : 'text-white/40 hover:text-white/70 hover:bg-white/5'
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>
      {librarySource === 'folder'
        ? <FolderPane onOpen={openClip} onNavigate={onNavigate} />
        : librarySource === 'pro'
          ? <ProPane onOpen={openClip} />
          : <FavoritesPane />}
    </div>
  )
}
