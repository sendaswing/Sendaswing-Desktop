import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FolderOpen, Film, Search, RefreshCw, Library, Scissors, ChevronDown, ChevronRight } from 'lucide-react'
import { useClipStore } from '../../store/clipStore'
import { useAnalysisStore } from '../../store/analysisStore'
import { useSettingsStore } from '../../store/settingsStore'
import { useImportQueueStore } from '../../store/importQueueStore'
import { useSwingDbStore, useFavoritePaths } from '../../store/swingDbStore'
import { FavoriteStar, AngleClubTags } from '../common/FavoriteStar'
import { useUiStore } from '../../store/uiStore'
import { cn } from '../../lib/utils/cn'
import { makeSemaphore } from '../../lib/utils/semaphore'
import type { Clip, CameraAngle, ClubType } from '../../types/clip'

const thumbSemaphore = makeSemaphore(3)

const ANGLES: CameraAngle[] = ['FO', 'DL', 'Other']
const CLUBS: ClubType[] = ['Driver', 'Iron', 'Wedge', 'FW', 'Hybrid', 'Putt']

type Tab = 'clips' | 'library'

function toLibClip(f: { name: string; filePath: string }): Clip {
  return {
    id: `lib-${f.filePath}`,
    name: f.name,
    filePath: f.filePath,
    duration: 0, fps: 30, frameCount: 0, thumbnailPath: null,
    recordedAt: '', cameraLabel: 'Library',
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
  const [libFiles, setLibFiles] = useState<Array<{ name: string; filePath: string }>>([])
  const [libLoading, setLibLoading] = useState(false)

  const scanLibrary = useCallback(async () => {
    if (!libraryDir) return
    setLibLoading(true)
    try {
      const result = await (window as any).electronAPI.fs.scanDirectory(libraryDir)
      setLibFiles(result?.files ?? [])
    } catch {
      setLibFiles([])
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
                  {open && g.clips.map((clip) => (
                    <ClipItem key={clip.id} clip={clip} isActive={activeClip?.id === clip.id} />
                  ))}
                </div>
              )
            })
          )
        ) : (
          <LibraryPane
            files={filteredLib}
            loading={libLoading}
            libraryDir={libraryDir}
            hasQuery={!!query}
            activeClipId={activeClip?.id}
            onLoad={(f) => {
              const clip = toLibClip(f)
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
  files, loading, libraryDir, hasQuery, activeClipId, onLoad
}: {
  files: Array<{ name: string; filePath: string }>
  loading: boolean
  libraryDir: string
  hasQuery: boolean
  activeClipId: string | undefined
  onLoad: (f: { name: string; filePath: string }) => void
}) {
  if (!libraryDir) {
    return (
      <div className="flex flex-col items-center justify-center h-32 gap-2 text-white/20 px-4">
        <Library size={24} />
        <span className="text-xs text-center">Set a library folder in Settings</span>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-20">
        <RefreshCw size={16} className="text-white/20 animate-spin" />
      </div>
    )
  }

  if (files.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-32 gap-2 text-white/20">
        <Film size={24} />
        <span className="text-xs text-center px-4">
          {hasQuery ? 'No matching videos' : 'No videos in library folder'}
        </span>
      </div>
    )
  }

  return (
    <>
      {files.map((f) => {
        const clip = toLibClip(f)
        return (
          <ClipItem
            key={f.filePath}
            clip={clip}
            isActive={activeClipId === clip.id}
            onClick={() => onLoad(f)}
          />
        )
      })}
    </>
  )
}

function TagEditor({ clipId }: { clipId: string }) {
  const { clips, updateClipMeta } = useClipStore()
  const retag = useSwingDbStore((s) => s.retag)
  const [busy, setBusy] = useState(false)
  const clip = clips.find((c) => c.id === clipId)
  if (!clip) return null

  // Clips saved by the app (capture.FO.01.Driver.mp4 …) are renamed so the
  // angle/club stick; anything else only changes here, for this session.
  const change = async (meta: { cameraAngle?: CameraAngle; club?: ClubType }) => {
    if (busy) return
    const named = /^(capture|import)\./i.test(clip.name) && !/[\\/]Tour Library[\\/]/i.test(clip.filePath)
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
    if (meta.club !== undefined && /^capture\./i.test(clip.name)) toast('Club saved (both angles of this swing renamed)')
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
      <div className="flex flex-wrap gap-1">
        {CLUBS.map((club) => (
          <button
            key={club}
            disabled={busy}
            onClick={() => { void change({ club: clip.club === club ? '' : club }) }}
            className={cn(
              'px-2 py-0.5 rounded text-xs transition-colors',
              clip.club === club
                ? 'bg-white/20 text-white font-semibold'
                : 'bg-white/5 text-white/30 hover:text-white/60 hover:bg-white/10'
            )}
          >
            {club}
          </button>
        ))}
      </div>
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
      // Fast path: OS shell thumbnail cache (near-instant for MP4)
      const dataUrl: string | null = await (window as any).electronAPI.fs.getThumbnail(clip.filePath)
      if (cancelled) return
      if (dataUrl) { setThumbSrc(dataUrl); return }

      // Fallback: seek video element, gated by semaphore
      await thumbSemaphore.acquire()
      if (cancelled) { thumbSemaphore.release(); return }
      let objectUrl = ''
      try {
        const buffer: ArrayBuffer = await (window as any).electronAPI.fs.readFileAsBuffer(clip.filePath)
        if (cancelled) return
        const blob = new Blob([buffer])
        objectUrl = URL.createObjectURL(blob)
        const video = document.createElement('video')
        video.src = objectUrl
        video.muted = true
        video.preload = 'metadata'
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
        if (cancelled) return
        const oc = new OffscreenCanvas(192, 108)
        oc.getContext('2d')!.drawImage(video, 0, 0, 192, 108)
        const imgBitmap = oc.transferToImageBitmap()
        const canvas = document.createElement('canvas')
        canvas.width = 192; canvas.height = 108
        canvas.getContext('bitmaprenderer')!.transferFromImageBitmap(imgBitmap)
        if (!cancelled) setThumbSrc(canvas.toDataURL('image/jpeg', 0.7))
      } catch {
      } finally {
        if (objectUrl) URL.revokeObjectURL(objectUrl)
        thumbSemaphore.release()
      }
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
        'w-full text-left border-b border-white/5 transition-colors overflow-hidden select-none',
        onClick ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing',
        isActive ? 'bg-accent-500/15 border-l-2 border-l-accent-500' : 'hover:bg-white/5'
      )}
    >
      <div className="relative w-full aspect-video bg-black/60">
        {thumbSrc
          ? <img src={thumbSrc} className="w-full h-full object-cover" alt="" />
          : <div className="absolute inset-0 flex items-center justify-center">
              <Film size={18} className="text-white/20" />
            </div>
        }
        <FavoriteStar filePath={clip.filePath} favorite={favs.has(clip.filePath.toLowerCase())} size="xs" />
      </div>
      <div className="px-2 py-1.5">
        <p className="text-xs text-white/80 truncate font-medium">{clip.name}</p>
        <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
          <AngleClubTags angles={[clip.cameraAngle]} club={clip.club} />
          <span className="text-xs text-white/30 truncate">{clipTime(clip)}{clipTime(clip) && clip.cameraLabel ? ' · ' : ''}{clip.cameraLabel}</span>
        </div>
      </div>
    </div>
  )
}
