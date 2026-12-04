import React, { useEffect, useState } from 'react'
import { Square, Columns, FlipHorizontal, Video, Loader2, Star } from 'lucide-react'
import { ClipBrowser } from './ClipBrowser'
import { VideoPlayer } from './VideoPlayer'
import { ToolPalette } from './ToolPalette'
import { RightVideoPanel } from './RightVideoPanel'
import { ShotFooter } from './ShotFooter'
import { SyncControls } from '../comparison/SyncControls'
import { useAnalysisStore } from '../../store/analysisStore'
import { ImportView } from '../import/ImportView'
import { cn } from '../../lib/utils/cn'
import { useRecordingStore } from '../../store/recordingStore'
import { useSettingsStore } from '../../store/settingsStore'
import { useUiStore } from '../../store/uiStore'
import { useComparisonStore } from '../../store/comparisonStore'
import { keyLabel } from '../../hooks/useGlobalHotkeys'
import { useSwingDbStore, toggleFavoriteWithToast } from '../../store/swingDbStore'

/**
 * Favorite state of the clip on screen (null = not in the Swing Database), and
 * the F key to toggle it while scrubbing.
 */
function useActiveFavorite(filePath: string | null | undefined): [boolean | null, () => void] {
  const version = useSwingDbStore((s) => s.version)
  const [fav, setFav] = useState<boolean | null>(null)

  useEffect(() => {
    let cancelled = false
    if (!filePath) { setFav(null); return }
    ;(window as any).electronAPI?.swings?.get?.(filePath)
      .then((r: { favorite: boolean } | null) => { if (!cancelled) setFav(r ? r.favorite : null) })
      .catch(() => { if (!cancelled) setFav(null) })
    return () => { cancelled = true }
  }, [filePath, version])

  const toggle = (): void => {
    void toggleFavoriteWithToast(filePath).then((v) => { if (v !== null) setFav(v) })
  }

  useEffect(() => {
    if (!filePath) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.key.toLowerCase() !== 'f') return
      const t = e.target as HTMLElement | null
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || t?.isContentEditable) return
      if (t?.closest?.('[data-hotkey-capture], [data-no-global-hotkeys]')) return
      e.preventDefault()
      void toggleFavoriteWithToast(filePath).then((v) => { if (v !== null) setFav(v) })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [filePath])

  return [fav, toggle]
}

export function AnalysisView() {
  // Selectors, not the whole store: this view must NOT re-render on every frame.
  const activeClip = useAnalysisStore((s) => s.activeClip)
  const flipH = useAnalysisStore((s) => s.flipH)
  const setFlipH = useAnalysisStore((s) => s.setFlipH)
  const pendingImportPath = useAnalysisStore((s) => s.pendingImportPath)
  const setPendingImportPath = useAnalysisStore((s) => s.setPendingImportPath)
  // In a store (not local state) so a two-camera swing can open side by side
  const dualMode = useComparisonStore((s) => s.dualMode)
  const rightClip = useComparisonStore((s) => s.rightClip)
  const setDualMode = useComparisonStore((s) => s.setDualMode)
  const savingSwing = useRecordingStore((s) => s.bufferStatus === 'processing')
  const toggleLiveKey = useSettingsStore((s) => s.toggleLiveKey)
  const setRoute = useUiStore((s) => s.setRoute)
  const [favorite, toggleFavorite] = useActiveFavorite(pendingImportPath ? null : activeClip?.filePath)

  // A newly opened/dropped raw file is trimmed and converted before analysis
  if (pendingImportPath) {
    return (
      <ImportView
        initialPath={pendingImportPath}
        onClose={() => setPendingImportPath(null)}
      />
    )
  }

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      <div className="flex items-center gap-2 px-3 py-1.5 bg-surface-800 border-b border-white/5 shrink-0">
        <button
          onClick={() => setDualMode(false)}
          title="Single panel"
          className={cn('p-1.5 rounded transition-colors', !dualMode ? 'bg-white/15 text-white' : 'text-white/30 hover:text-white/60 hover:bg-white/5')}
        >
          <Square size={13} />
        </button>
        <button
          onClick={() => setDualMode(true)}
          title="Dual panel"
          className={cn('p-1.5 rounded transition-colors', dualMode ? 'bg-white/15 text-white' : 'text-white/30 hover:text-white/60 hover:bg-white/5')}
        >
          <Columns size={13} />
        </button>
        <button
          onClick={() => setFlipH(!flipH)}
          title="Flip horizontal"
          className={cn('p-1.5 rounded transition-colors', flipH ? 'bg-white/15 text-white' : 'text-white/30 hover:text-white/60 hover:bg-white/5')}
        >
          <FlipHorizontal size={13} />
        </button>
        <button
          onClick={toggleFavorite}
          disabled={!activeClip}
          title={favorite === null ? 'Favorite (F) — for swings in your Swing Database' : favorite ? 'Remove from favorites (F)' : 'Add to favorites (F)'}
          className={cn(
            'p-1.5 rounded transition-colors disabled:opacity-20',
            favorite ? 'text-amber-300 bg-amber-400/10' : 'text-white/30 hover:text-amber-200 hover:bg-white/5'
          )}
        >
          <Star size={13} fill={favorite ? 'currentColor' : 'none'} />
        </button>
        <div className="flex-1" />
        {dualMode && <SyncControls />}
        <button
          onClick={() => setRoute('capture')}
          title={`Back to live cameras (${keyLabel(toggleLiveKey)})`}
          className="flex items-center gap-1.5 px-2 py-1 rounded text-xs text-white/50 hover:text-white/90 hover:bg-white/5 transition-colors"
        >
          <Video size={13} /> Go Live
          <kbd className="px-1 rounded bg-white/10 text-[10px] font-mono">{keyLabel(toggleLiveKey)}</kbd>
        </button>
      </div>

      {/* Main area */}
      <div className="relative flex flex-1 min-h-0">
        {savingSwing && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3 py-1.5 rounded-md bg-black/80 border border-white/10 text-xs text-white/80 pointer-events-none">
            <Loader2 size={13} className="animate-spin" /> Saving swing…
          </div>
        )}
        <ClipBrowser />
        <ToolPalette />

        <div className="flex flex-1 min-w-0">
          <div className={cn('flex flex-col min-w-0', dualMode ? 'flex-1' : 'flex-1')}>
            <VideoPlayer clipPath={activeClip?.filePath ?? null} clipDuration={activeClip?.duration} />
          </div>

          {dualMode && (
            <>
              <div className="w-px bg-white/10 shrink-0" />
              <div className="flex-1 min-w-0">
                <RightVideoPanel />
              </div>
            </>
          )}
        </div>
      </div>

      {/* Footer: the Scorecard shot hit with this swing (or today's Scorecard strip) */}
      <ShotFooter filePath={activeClip?.filePath} otherPath={dualMode ? rightClip?.filePath : undefined} />
    </div>
  )
}
