import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FolderOpen, Film, Search, RefreshCw, Library, Scissors, ChevronDown, ChevronRight } from 'lucide-react'
import { useClipStore } from '../../store/clipStore'
import { useAnalysisStore } from '../../store/analysisStore'
import { useSettingsStore } from '../../store/settingsStore'
import { useImportQueueStore } from '../../store/importQueueStore'
import { useSwingDbStore, useFavoritePaths } from '../../store/swingDbStore'
import { FavoriteStar, AngleClubTags } from '../common/FavoriteStar'
import { videoThumbnail } from '../../lib/utils/videoThumb'
import { useUiStore } from '../../store/uiStore'
import { cn } from '../../lib/utils/cn'
import type { Clip, CameraAngle, ClubType } from '../../types/clip'
import { ClubSelect } from '../common/ClubSelect'
import { usePlayerStore, useBag } from '../../store/playerStore'
import { clubLabel, parseTaggedFileName } from '../../../../shared/clubs'


const ANGLES: CameraAngle[] = ['FO', 'DL', 'Other']

type Tab = 'clips' | 'library'

type LibFile = { name: string; filePath: string; folder?: string }

function toLibClip(f: LibFile, label = 'Library'): Clip {
  return {
    id: `lib-${f.filePath}`,
    name: f.name,
    filePath: f.filePath,
    duration: 0, fps: 30, frameCount: 0, thumbnailPath: null,
    recordedAt: '', cameraLabel: label,
    cameraAngle: '', club: '', tags: [], annotations: []
  }
}

/** YYYY-MM-DD of a clip: its Swing Database date folder, else when it was recorded. */
function clipDay(c: Clip): string {
  const m = c.filePath.match(/[\\/](\d{4}-\d{2}-\d{2})[\\/][^\\/]+$/)
  if (m) return m[1]
  const t = c.recordedAt ? new Date(c.recordedAt) : null
  if (!t || isNaN(t.getTime())) return ''
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
}

function clipTime(c: Clip): string {
  const t = c.recordedAt ? new Date(c.recordedAt) : null
  return t && !isNaN(t.getTime()) ? t.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : ''
}

function todayKey(): string {
  const t = new Date()
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
}

function dayTitle(key: string): string {
  if (!key) return 'Other clips'
  if (key === todayKey()) return 'Today'
  const [y, m, d] = key.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  const yest = new Date(); yest.setDate(yest.getDate() - 1)
  if (date.toDateString() === yest.toDateString()) return 'Yesterday'
  return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: y === new Date().getFullYear() ? undefined : 'numeric' })
}

/** Clips by day, newest day first and newest clip first within a day. */
function groupClipsByDay(clips: Clip[]): Array<{ day: string; clips: Clip[] }> {
  const map = new Map<string, Clip[]>()
  for (const c of clips) {
    const k = clipDay(c)
    if (!map.has(k)) map.set(k, [])
    map.get(k)!.push(c)
  }
  const time = (c: Clip) => { const t = Date.parse(c.recordedAt); return isNaN(t) ? 0 : t }
  return [...map.entries()]
    .sort(([a], [b]) => (a === b ? 0 : a === '' ? 1 : b === '' ? -1 : a < b ? 1 : -1))
    .map(([day, list]) => ({ day, clips: [...list].sort((x, y) => time(y) - time(x)) }))
}

export function ClipBrowser() {
  const clips = useClipStore((s) => s.clips)
  const addClip = useClipStore((s) => s.addClip)
  const activeClip = useAnalysisStore((s) => s.activeClip)
  const setActiveClip = useAnalysisStore((s) => s.setActiveClip)
  const setPendingImportPath = useAnalysisStore((s) => s.setPendingImportPath)
  const { libraryDir } = useSettingsStore()

  const [tab, setTab] = useState<Tab>('clips')
  const [query, setQuery] = useState('')
  const [libFiles, setLibFiles] = useState<LibFile[]>([])
  // Downloaded tour swings (Pro Library → Tour Library folder), Dec 4 2026
  const [tourFiles, setTourFiles] = useState<LibFile[]>([])
  const [libLoading, setLibLoading] = useState(false)

  const scanLibrary = useCallback(async () => {
    setLibLoading(true)
    const api = (window as any).electronAPI.fs
    try {
      const [tour, mine] = await Promise.all([
        api.listTourSwings().catch(() => []),
        libraryDir ? api.scanDirectory(libraryDir).catch(() => null) : Promise.resolve(null)
      ])
      setTourFiles(tour ?? [])
      setLibFiles(mine?.files ?? [])
    } finally {
      setLibLoading(false)
    }
  }, [libraryDir])

  useEffect(() => {
    if (tab === 'library') scanLibrary()
  }, [tab, libraryDir])

  const switchTab = (t: Tab) => {
    setTab(t)
    setQuery('')
  }

  // Open = Quick Import: each picked video is converted to the studio format
  // (so it scrubs properly) and added here; the first one opens.
  const openFile = async () => {
    const paths: string[] = await (window as any).electronAPI?.fs.openVideo(libraryDir || undefined)
    if (!paths?.length) return
    useImportQueueStore.getState().quickImport(paths)
  }

  // Trim & Import: one video through the Import screen (in/out points, options)
  const trimFile = async () => {
    const paths: string[] = await (window as any).electronAPI?.fs.openVideo(libraryDir || undefined)
    if (!paths?.length) return
    setPendingImportPath(paths[0])
  }

  const q = query.toLowerCase()
  const filteredClips = q ? clips.filter(c => c.name.toLowerCase().includes(q)) : clips
  const dayGroups = useMemo(() => groupClipsByDay(filteredClips), [filteredClips])
  // Today starts open, past days closed; the day of the clip on screen opens too
  const [openDays, setOpenDays] = useState<Set<string>>(() => new Set([todayKey()]))
  const activeDay = activeClip ? clipDay(activeClip) : null
  useEffect(() => {
    if (activeDay !== null) setOpenDays((prev) => (prev.has(activeDay) ? prev : new Set(prev).add(activeDay)))
  }, [activeDay])
  const toggleDay = (day: string) => setOpenDays((prev) => {
    const next = new Set(prev)
    if (next.has(day)) next.delete(day)
    else next.add(day)
    return next
  })
  const filteredLib = q ? libFiles.filter(f => f.name.toLowerCase().includes(q)) : libFiles
  const filteredTour = q ? tourFiles.filter(f => `${f.folder ?? ''} ${f.name}`.toLowerCase().includes(q)) : tourFiles

  return (
    <div className="flex flex-col h-full w-52 shrink-0 bg-surface-800 border-r border-white/5">
      {/* Header — tab toggle + action button */}
      <div className="flex items-center gap-1 px-2 py-1.5 border-b border-white/5">
        <button
          onClick={() => switchTab('clips')}
          className={cn(
            'flex-1 text-xs font-semibold py-1 rounded transition-colors',
            tab === 'clips'
              ? 'bg-white/10 text-white/90'
              : 'text-white/35 hover:text-white/60 hover:bg-white/5'
          )}
        >
          Clips
        </button>
        <button
          onClick={() => switchTab('library')}
          className={cn(
            'flex-1 text-xs font-semibold py-1 rounded transition-colors flex items-center justify-center gap-1',
            tab === 'library'
              ? 'bg-white/10 text-white/90'
              : 'text-white/35 hover:text-white/60 hover:bg-white/5'
          )}
        >
          <Library size={10} />
          Library
        </button>
        {tab === 'clips' ? (
          <>
            <button
              onClick={openFile}
              title="Import videos (converted for instant scrubbing)"
              className="p-1 rounded text-white/40 hover:text-white/80 hover:bg-white/10 transition-colors"
            >
              <FolderOpen size={13} />
            </button>
            <button
              onClick={trimFile}
              title="Trim & import one video"
              className="p-1 rounded text-white/40 hover:text-white/80 hover:bg-white/10 transition-colors"
            >
              <Scissors size={13} />
            </button>
          </>
        ) : (
          <button
            onClick={scanLibrary}
            title="Refresh library"
            disabled={libLoading}
            className="p-1 rounded text-white/40 hover:text-white/80 hover:bg-white/10 transition-colors disabled:opacity-30"
          >
            <RefreshCw size={13} className={libLoading ? 'animate-spin' : ''} />
          </button>
        )}
      </div>

      {/* Search bar */}
      <div className="px-2 py-1.5 border-b border-white/5">
        <div className="flex items-center gap-1.5 bg-white/5 rounded px-2 py-1">
          <Search size={11} className="text-white/30 shrink-0" />
          <input
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search…"
            className="flex-1 bg-transparent text-xs text-white/70 placeholder-white/25 outline-none min-w-0"
          />
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        {tab === 'clips' ? (
          filteredClips.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-32 gap-2 text-white/20">
              <Film size={24} />
              <span className="text-xs text-center px-4">
                {query ? 'No matching clips' : 'Open a video file to begin'}
              </span>
            </div>
          ) : (
            dayGroups.map((g) => {
              const open = !!q || openDays.has(g.day)
              return (
                <div key={g.day || '_other'}>
                  <button
                    onClick={() => toggleDay(g.day)}
                    aria-expanded={open}
                    className="sticky top-0 z-10 w-full flex items-center gap-1.5 px-2 py-1.5 bg-surface-800/95 border-b border-white/5 text-left text-[11px] font-semibold text-white/55 hover:text-white/85"
                  >
                    {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                    <span className="flex-1 truncate">{dayTitle(g.day)}</span>
                    <span className="font-normal text-white/30">{g.clips.length}</span>
                  </button>
                  {open && (
                    <div className="grid grid-cols-2 gap-1.5 p-1.5">
                      {g.clips.map((clip) => (
                        <ClipItem key={clip.id} clip={clip} isActive={activeClip?.id === clip.id} />
                      ))}
                    </div>
                  )}
                </div>
              )
            })
          )
        ) : (
          <LibraryPane
            files={filteredLib}
            tourFiles={filteredTour}
            loading={libLoading}
            libraryDir={libraryDir}
            hasQuery={!!query}
            activeClipId={activeClip?.id}
            onLoad={(f, label) => {
              const clip = toLibClip(f, label)
              addClip(clip)
              setActiveClip(clip)
            }}
          />
        )}
      </div>

      {tab === 'clips' && activeClip && <TagEditor clipId={activeClip.id} />}
    </div>
  )
}

function LibraryPane({
  files, tourFiles, loading, libraryDir, hasQuery, activeClipId, onLoad
}: {
  files: LibFile[]
  tourFiles: LibFile[]
  loading: boolean
  libraryDir: string
  hasQuery: boolean
  activeClipId: string | undefined
  onLoad: (f: LibFile, label: string) => void
}) {
  // Tour swings start open, My folder too; both fold away
  const [open, setOpen] = useState<Record<'tour' | 'mine', boolean>>({ tour: true, mine: true })

  if (loading) {
    return (
      <div className="flex items-center justify-center h-20">
        <RefreshCw size={16} className="text-white/20 animate-spin" />
      </div>
    )
  }

  const section = (key: 'tour' | 'mine', title: string, list: LibFile[], label: string, empty: React.ReactNode) => (
    <div key={key}>
      <button
        onClick={() => setOpen((o) => ({ ...o, [key]: !o[key] }))}
        aria-expanded={open[key] || hasQuery}
        className="sticky top-0 z-10 w-full flex items-center gap-1.5 px-2 py-1.5 bg-surface-800/95 border-b border-white/5 text-left text-[11px] font-semibold text-white/55 hover:text-white/85"
      >
        {open[key] || hasQuery ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        <span className="flex-1 truncate">{title}</span>
        <span className="font-normal text-white/30">{list.length}</span>
      </button>
      {(open[key] || hasQuery) && (list.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-5 gap-1.5 text-white/20 px-3">
          {empty}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-1.5 p-1.5">
          {list.map((f) => {
            const clip = toLibClip(f, label)
            return (
              <ClipItem
                key={f.filePath}
                clip={clip}
                isActive={activeClipId === clip.id}
                onClick={() => onLoad(f, label)}
              />
            )
          })}
        </div>
      ))}
    </div>
  )

  return (
    <div>
      {section('tour', 'Tour swings', tourFiles, 'Tour', (
        <>
          <Film size={20} />
          <span className="text-[11px] text-center">
            {hasQuery ? 'No matching tour swings' : 'No tour swings yet. Download them in Library → Pro Library.'}
          </span>
        </>
      ))}
      {section('mine', 'My folder', files, 'Library', libraryDir ? (
        <>
          <Film size={20} />
          <span className="text-[11px] text-center">{hasQuery ? 'No matching videos' : 'No videos in this folder'}</span>
        </>
      ) : (
        <>
          <Library size={20} />
          <span className="text-[11px] text-center">Choose a folder in Library → My Folder</span>
        </>
      ))}
    </div>
  )
}

function TagEditor({ clipId }: { clipId: string }) {
  const { clips, updateClipMeta } = useClipStore()
  const retag = useSwingDbStore((s) => s.retag)
  const [busy, setBusy] = useState(false)
  const activePlayer = usePlayerStore((s) => s.activePlayer)
  const bag = useBag(activePlayer)
  const clip = clips.find((c) => c.id === clipId)
  if (!clip) return null

  // Clips saved by the app (capture.FO.01.mp4, 7i-FO-01.mp4 …) are renamed so the
  // angle/club stick; anything else only changes here, for this session.
  const change = async (meta: { cameraAngle?: CameraAngle; club?: ClubType }) => {
    if (busy) return
    const named = (/^(capture|import)\./i.test(clip.name) || !!parseTaggedFileName(clip.name)) && !/[\\/]Tour Library[\\/]/i.test(clip.filePath)
    const inDb = named && (await (window as any).electronAPI?.swings?.get?.(clip.filePath)) != null
    if (!inDb) { updateClipMeta(clipId, meta); return }
    setBusy(true)
    const err = await retag(clip.filePath, {
      ...(meta.cameraAngle !== undefined ? { angle: meta.cameraAngle } : {}),
      ...(meta.club !== undefined ? { club: meta.club } : {})
    })
    setBusy(false)
    const toast = useUiStore.getState().showToast
    if (err) { toast(err, 'error'); return }
    useClipStore.getState().updateClipMeta(clipId, meta)
    if (meta.club !== undefined) toast(meta.club ? `Tagged ${clubLabel(meta.club)}: renamed to ${meta.club}-${clip.cameraAngle ? clip.cameraAngle + '-' : ''}NN` : 'Club removed: renamed back to an untagged name')
  }

  return (
    <div className="border-t border-white/10 p-2 space-y-1.5 shrink-0">
      <p className="text-xs text-white/25 uppercase tracking-wider font-semibold">Tags</p>
      <div className="flex flex-wrap gap-1">
        {ANGLES.map((angle) => (
          <button
            key={angle}
            disabled={busy}
            onClick={() => { void change({ cameraAngle: clip.cameraAngle === angle ? '' : angle }) }}
            className={cn(
              'px-2 py-0.5 rounded text-xs font-mono transition-colors',
              clip.cameraAngle === angle
                ? 'bg-accent-500 text-black font-bold'
                : 'bg-white/5 text-white/35 hover:text-white/70 hover:bg-white/10'
            )}
          >
            {angle}
          </button>
        ))}
      </div>
      <ClubSelect
        value={clip.club}
        onChange={(club) => { if (club !== clip.club) void change({ club }) }}
        bag={bag}
        player={activePlayer}
        disabled={busy}
        size={28}
        caption=""
      />
    </div>
  )
}

function ClipItem({ clip, isActive, onClick }: { clip: Clip; isActive: boolean; onClick?: () => void }) {
  const favs = useFavoritePaths()
  const containerRef = useRef<HTMLDivElement>(null)
  const [thumbSrc, setThumbSrc] = useState<string | null>(null)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    let cancelled = false

    const load = async () => {
      const url = await videoThumbnail(clip.filePath, { width: 240, height: 240, isCancelled: () => cancelled })
      if (url && !cancelled) setThumbSrc(url)
    }

    const obs = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) { obs.disconnect(); load() } },
      { rootMargin: '100px' }
    )
    obs.observe(el)
    return () => { cancelled = true; obs.disconnect() }
  }, [clip.filePath])

  return (
    <div
      ref={containerRef}
      draggable
      onDragStart={(e) => e.dataTransfer.setData('text/plain', `${clip.filePath}\n${clip.name}`)}
      onContextMenu={(e) => e.preventDefault()}
      onClick={onClick}
      title={onClick ? 'Click to load, or drag to a player' : 'Drag to load into a player'}
      className={cn(
        'w-full min-w-0 text-left rounded-md border transition-colors overflow-hidden select-none',
        onClick ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing',
        isActive ? 'bg-accent-500/15 border-accent-500' : 'border-white/5 hover:bg-white/5'
      )}
    >
      <div className="relative w-full aspect-[4/5] bg-black/60">
        {thumbSrc
          ? <img src={thumbSrc} className="w-full h-full object-cover" alt="" />
          : <div className="absolute inset-0 flex items-center justify-center">
              <Film size={18} className="text-white/20" />
            </div>
        }
        <FavoriteStar filePath={clip.filePath} favorite={favs.has(clip.filePath.toLowerCase())} size="xs" />
      </div>
      <div className="px-1.5 py-1">
        <p className="text-[11px] text-white/80 truncate font-medium" title={clip.name}>{clip.name}</p>
        <div className="flex items-center gap-1 mt-0.5 min-w-0">
          <AngleClubTags angles={[clip.cameraAngle]} club={clip.club} />
          <span className="text-[10px] text-white/30 truncate">{clipTime(clip) || clip.cameraLabel}</span>
        </div>
      </div>
    </div>
  )
}
