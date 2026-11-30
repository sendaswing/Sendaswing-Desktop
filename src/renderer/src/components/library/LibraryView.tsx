import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react'
import { BookOpen, Search, Settings, Cloud, HardDrive, RefreshCw, CheckCircle2, X, WifiOff, Folder, Star } from 'lucide-react'
import { FavoritesPane } from './FavoritesPane'
import { FavoriteStar, AngleClubTags } from '../common/FavoriteStar'
import { useFavoritePaths } from '../../store/swingDbStore'
import { useSettingsStore, type LibrarySource } from '../../store/settingsStore'
import { useAnalysisStore } from '../../store/analysisStore'
import { useClipStore } from '../../store/clipStore'
import { makeSemaphore } from '../../lib/utils/semaphore'
import type { Clip, CameraAngle, ClubType } from '../../types/clip'
import type { AppRoute } from '../layout/Sidebar'

interface LibraryViewProps {
  onNavigate: (route: AppRoute) => void
}

interface LibraryFile {
  name: string
  filePath: string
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

const CLUBS: Record<string, ClubType> = {
  driver: 'Driver', dr: 'Driver',
  iron: 'Iron', irons: 'Iron',
  wedge: 'Wedge', wedges: 'Wedge',
  fw: 'FW', wood: 'FW', fairway: 'FW',
  hyb: 'Hybrid', hybrid: 'Hybrid',
  putt: 'Putt', putter: 'Putt'
}

/** "Tiger Woods - FO - Driver - 2014.mp4" → player, angle, club, year */
function parseSwingName(fileName: string): { player: string; angle: CameraAngle; club: ClubType; detail: string } {
  const base = fileName.replace(/\.[^.]+$/, '')
  const parts = base.split(/\s+-\s+/).map((p) => p.trim()).filter(Boolean)
  let angle: CameraAngle = ''
  let club: ClubType = ''
  const rest: string[] = []
  for (const p of parts.slice(1)) {
    const up = p.toUpperCase()
    if (!angle && (up === 'FO' || up === 'DL')) { angle = up as CameraAngle; continue }
    const c = CLUBS[p.toLowerCase()]
    if (!club && c) { club = c; continue }
    rest.push(p)
  }
  return { player: parts[0] ?? base, angle, club, detail: [club, ...rest].filter(Boolean).join(' · ') }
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
  semaphore
}: {
  file: LibraryFile
  onClick: () => void
  semaphore: ReturnType<typeof makeSemaphore>
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [thumbUrl, setThumbUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const loadThumbnail = useCallback(async () => {
    if (thumbUrl || loading) return
    setLoading(true)
    try {
      // Fast path: OS shell thumbnail cache (near-instant for MP4)
      const dataUrl: string | null = await api().fs.getThumbnail(file.filePath)
      if (dataUrl) { setThumbUrl(dataUrl); return }

      // Fallback: seek video element
      await semaphore.acquire()
      let objectUrl = ''
      try {
        const buffer: ArrayBuffer = await api().fs.readFileAsBuffer(file.filePath)
        const blob = new Blob([buffer])
        objectUrl = URL.createObjectURL(blob)
        const video = document.createElement('video')
        video.src = objectUrl
        video.muted = true
        video.load()
        await new Promise<void>((res) => {
          video.onloadedmetadata = () => {
            video.currentTime = isFinite(video.duration) && video.duration > 0
              ? Math.min(1, video.duration * 0.1)
              : 0.5
          }
          video.onseeked = () => res()
          video.onerror = () => res()
        })
        const oc = new OffscreenCanvas(320, 180)
        oc.getContext('2d')!.drawImage(video, 0, 0, 320, 180)
        const imgBitmap = oc.transferToImageBitmap()
        const canvas = document.createElement('canvas')
        canvas.width = 320; canvas.height = 180
        canvas.getContext('bitmaprenderer')!.transferFromImageBitmap(imgBitmap)
        setThumbUrl(canvas.toDataURL('image/jpeg', 0.7))
      } catch {
      } finally {
        if (objectUrl) URL.revokeObjectURL(objectUrl)
        semaphore.release()
      }
    } catch {
    } finally {
      setLoading(false)
    }
  }, [file.filePath, thumbUrl, loading, semaphore])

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

  return (
    <button
      onClick={onClick}
      className="group flex flex-col rounded-lg overflow-hidden bg-black/40 border border-white/5 hover:border-accent-500/40 transition-colors text-left"
    >
      <div ref={containerRef} className="relative aspect-video bg-black">
        {thumbUrl
          ? <img src={thumbUrl} className="w-full h-full object-cover" alt="" />
          : <div className="w-full h-full flex items-center justify-center text-white/10 text-xs">
              {loading ? 'Loading…' : ''}
            </div>
        }
      </div>
      <div className="px-2 py-1.5">
        <p className="text-xs text-white/60 group-hover:text-white/90 truncate transition-colors">{file.name}</p>
      </div>
    </button>
  )
}

function FolderPane({ onOpen, onNavigate }: { onOpen: (clip: Clip) => void; onNavigate: (route: AppRoute) => void }) {
  const { libraryDir, setLibraryDir } = useSettingsStore()
  const [files, setFiles] = useState<LibraryFile[]>([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)
  // Stable semaphore for this mount — recreated only when component remounts
  const semaphoreRef = useRef(makeSemaphore(4))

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
  }, [libraryDir])

  const open = (file: LibraryFile): void => {
    const { angle, club } = parseSwingName(file.name)
    onOpen({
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
    })
  }

  const filtered = query
    ? files.filter((f) => f.name.toLowerCase().includes(query.toLowerCase()))
    : files

  if (!libraryDir) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 text-white/30">
        <BookOpen size={40} strokeWidth={1} />
        <div className="text-center">
          <p className="text-sm mb-1">No library folder on this PC</p>
          <p className="text-xs text-white/20">Pick a folder in Settings, or switch to the Pro Library above</p>
        </div>
        <button
          onClick={() => onNavigate('settings')}
          className="flex items-center gap-1.5 px-4 py-2 rounded bg-white/5 hover:bg-white/10 text-sm text-white/50 hover:text-white/80 transition-colors"
        >
          <Settings size={14} /> Configure in Settings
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
          placeholder="Search clips…"
          className="flex-1 bg-transparent text-sm text-white/80 placeholder:text-white/20 outline-none"
        />
        {loading && <span className="text-xs text-white/30">Loading…</span>}
        <span className="text-[11px] text-white/25 font-mono truncate max-w-[40%]" title={libraryDir}>{libraryDir}</span>
      </div>

      {filtered.length === 0 && !loading && (
        <div className="flex-1 flex items-center justify-center text-white/20 text-sm">
          {query ? 'No matches' : 'No video files found in folder'}
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4">
        <div className="grid grid-cols-3 gap-3 xl:grid-cols-4">
          {filtered.map((file) => (
            <VideoThumbnail
              key={file.filePath}
              file={file}
              onClick={() => open(file)}
              semaphore={semaphoreRef.current}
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
  const extra = parseSwingName(item.name).detail.split(' · ').filter((x) => x && x !== club).join(' · ')
  const { ref, url } = useLazyThumbnail(item.cachedPath)
  const pct = progress ? Math.min(100, Math.round(progress.pct * 100)) : 0

  return (
    <div className="relative">
      <button
        onClick={onClick}
        disabled={!!progress}
        className="group w-full flex flex-col rounded-lg overflow-hidden bg-black/40 border border-white/5 hover:border-accent-500/40 disabled:hover:border-white/5 transition-colors text-left"
        title={item.name}
      >
        <div ref={ref} className="relative aspect-video bg-black">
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
            <div className="grid grid-cols-3 gap-3 xl:grid-cols-4">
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
    { id: 'mine', label: 'Favorites', icon: <Star size={13} /> },
    { id: 'pro', label: 'Pro Library', icon: <Cloud size={13} /> },
    { id: 'folder', label: 'My Folder', icon: <HardDrive size={13} /> }
  ]

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center gap-1 px-4 pt-3 pb-2 shrink-0">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setLibrarySource(t.id)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs transition-colors ${
              librarySource === t.id ? 'bg-white/10 text-white/90' : 'text-white/40 hover:text-white/70 hover:bg-white/5'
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
