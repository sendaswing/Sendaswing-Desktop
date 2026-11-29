import React, { useCallback, useRef, useEffect, useState } from 'react'
import { Maximize2 } from 'lucide-react'
import { useScrubber, formatMB } from '../../hooks/useScrubber'
import { useVideoElement } from '../../hooks/useVideoElement'
import { DrawingCanvas } from './DrawingCanvas'
import { ScrubberBar } from './ScrubberBar'
import { PlaybackControls } from './PlaybackControls'
import { useAnalysisStore } from '../../store/analysisStore'
import { useClipStore } from '../../store/clipStore'
import { useImportQueueStore } from '../../store/importQueueStore'
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts'
import { useViewTransform } from '../../hooks/useViewTransform'
import type { Clip } from '../../types/clip'

interface VideoPlayerProps {
  clipPath?: string | null
  clipDuration?: number
}

export function VideoPlayer({ clipPath, clipDuration }: VideoPlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { isLoaded, loadFailed, sizeNotice, preloadProgress, loadClip, seek, play, pause, setScrubbing, stepForward, stepBackward } = useScrubber(canvasRef)

  // HTML5 fallback for unsupported codecs
  const { attachVideo, isLoaded: html5Loaded, loadFile, seekToFrame, play: html5Play, pause: html5Pause, stepForward: html5StepForward, stepBackward: html5StepBackward } = useVideoElement()

  // Only subscribe to what changes rarely; per-frame values are read on demand
  // via getState() so the whole player tree isn't re-rendered 60x/sec.
  const setActiveClip = useAnalysisStore((s) => s.setActiveClip)
  const flipH = useAnalysisStore((s) => s.flipH)
  const fps = useAnalysisStore((s) => s.fps)
  const { addClip } = useClipStore()
  const [isDragOver, setIsDragOver] = useState(false)

  const { containerRef, viewportStyle, handlePointerDownCapture, handlePointerMoveCapture, handlePointerUpCapture, reset, isAtDefault, isPanning } = useViewTransform(
    () => useAnalysisStore.getState().activeTool
  )

  useEffect(() => {
    if (!clipPath) return
    if (loadFailed) {
      loadFile(clipPath, clipDuration)
    } else {
      loadClip(clipPath)
    }
  }, [clipPath, loadFailed])

  const handleSeek = useCallback((frame: number) => {
    if (loadFailed) seekToFrame(frame, fps)
    else seek(frame)
  }, [loadFailed, seekToFrame, seek, fps])

  const handlePlay = useCallback((speed: number) => {
    if (loadFailed) html5Play(speed)
    else play(speed)
  }, [loadFailed, html5Play, play])

  const handlePause = useCallback(() => {
    if (loadFailed) html5Pause()
    else pause()
  }, [loadFailed, html5Pause, pause])

  const handleScrubStart = useCallback(() => {
    handlePause()
    if (!loadFailed) setScrubbing(true)
  }, [handlePause, loadFailed, setScrubbing])

  const handleScrubEnd = useCallback(() => {
    if (!loadFailed) setScrubbing(false)
  }, [loadFailed, setScrubbing])

  const handleStepForward = useCallback(() => {
    if (loadFailed) html5StepForward()
    else stepForward()
  }, [loadFailed, html5StepForward, stepForward])

  const handleStepBackward = useCallback(() => {
    if (loadFailed) html5StepBackward()
    else stepBackward()
  }, [loadFailed, html5StepBackward, stepBackward])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragOver(false)

    // Internal drag from ClipBrowser (text/plain = "filePath\nname")
    const text = e.dataTransfer.getData('text/plain')
    if (text) {
      const [filePath, name] = text.split('\n')
      if (filePath) {
        const existing = useClipStore.getState().clips.find((c) => c.filePath === filePath)
        if (existing) { setActiveClip(existing); return }
        const clip: Clip = {
          id: `drop-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          name: name || filePath.split(/[\\/]/).pop()!,
          filePath,
          duration: 0, fps: 30, frameCount: 0, thumbnailPath: null,
          recordedAt: new Date().toISOString(),
          cameraLabel: 'Imported', cameraAngle: '', club: '', tags: [], annotations: []
        }
        addClip(clip)
        setActiveClip(clip)
        return
      }
    }

    // Native OS file drop: Quick Import (converted so it scrubs properly, then opened)
    const paths = Array.from(e.dataTransfer.files)
      .map((f) => (window as any).electronAPI.fs.getPathForFile(f) as string)
      .filter(Boolean)
    if (paths.length) useImportQueueStore.getState().quickImport(paths)
  }, [addClip, setActiveClip])

  useKeyboardShortcuts({
    onTogglePlay: () => {
      const { isPlaying, playbackSpeed } = useAnalysisStore.getState()
      if (isPlaying) handlePause()
      else handlePlay(playbackSpeed)
    },
    onStepForward: handleStepForward,
    onStepBackward: handleStepBackward,
    onPause: handlePause,
    onSeekForward: (n) => {
      const { currentFrame, totalFrames } = useAnalysisStore.getState()
      handleSeek(Math.min(currentFrame + n, totalFrames - 1))
    },
    onSeekBackward: (n) => {
      const { currentFrame } = useAnalysisStore.getState()
      handleSeek(Math.max(currentFrame - n, 0))
    }
  })

  const effectivelyLoaded = loadFailed ? html5Loaded : isLoaded

  return (
    <div className="flex flex-col h-full">
      <div
        ref={containerRef}
        className={`relative flex-1 min-h-0 bg-black overflow-hidden transition-shadow ${isDragOver ? 'ring-2 ring-inset ring-accent-400/60' : ''}`}
        style={{ cursor: isPanning ? 'grabbing' : undefined }}
        onDragOver={(e) => { e.preventDefault(); setIsDragOver(true) }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDrop}
        onPointerDownCapture={handlePointerDownCapture}
        onPointerMoveCapture={handlePointerMoveCapture}
        onPointerUpCapture={handlePointerUpCapture}
      >
        {/* Transformed viewport: pan/zoom wrapper */}
        <div style={viewportStyle}>
          {/* Flip wrapper — scaleX(-1) when flipH is active */}
          <div style={{ position: 'absolute', inset: 0, transform: flipH ? 'scaleX(-1)' : undefined }}>
            {/* WebCodecs canvas — hidden when falling back to HTML5 */}
            <canvas
              ref={canvasRef}
              className={`w-full h-full object-contain ${loadFailed ? 'hidden' : ''}`}
            />

            {/* HTML5 video fallback */}
            {loadFailed && (
              <video
                ref={attachVideo}
                className="w-full h-full object-contain"
                playsInline
                preload="auto"
              />
            )}

            {clipPath && effectivelyLoaded && <DrawingCanvas />}
          </div>
        </div>

        {/* Opaque loading screen while the clip is demuxed and the first window is decoded */}
        {clipPath && !isLoaded && !loadFailed && sizeNotice?.kind !== 'blocked' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black text-center select-none pointer-events-none z-10">
            <span className="text-white/80 text-sm">Loading clip…</span>
            <div className="w-40 h-1 rounded bg-white/10 overflow-hidden">
              <div className="h-full bg-white/60" style={{ width: `${Math.round(preloadProgress * 100)}%` }} />
            </div>
            <span className="text-white/40 text-xs">{Math.round(preloadProgress * 100)}%</span>
          </div>
        )}

        {/* File size notice: hard block or soft warning */}
        {sizeNotice?.kind === 'blocked' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/70 text-center text-sm select-none pointer-events-none z-10">
            <span className="text-white/90 font-medium">File too large to open</span>
            <span className="text-white/50 text-xs">
              This file is over the 1 GB limit. Trim it in another program first, then open it here.
            </span>
          </div>
        )}
        {sizeNotice?.kind === 'warn' && (
          <div className="absolute top-2 right-2 px-2 py-1 rounded bg-black/60 text-white/60 text-xs select-none pointer-events-none z-10">
            Large file ({formatMB(sizeNotice.bytes)}) — loading may be slower
          </div>
        )}

        {/* Reset zoom button — outside transform so it stays pinned to corner */}
        {!isAtDefault && (
          <button
            onClick={reset}
            title="Reset zoom"
            className="absolute top-2 left-2 p-1 rounded bg-black/60 text-white/60 hover:text-white transition-colors z-10"
          >
            <Maximize2 size={12} />
          </button>
        )}

        {!clipPath && (
          <div className="absolute inset-0 flex items-center justify-center text-white/20 text-sm select-none pointer-events-none">
            {isDragOver ? 'Drop to load' : 'Select a clip from the left panel or drop a file here'}
          </div>
        )}
        {clipPath && isDragOver && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/40 text-white/60 text-sm select-none pointer-events-none">
            Drop to replace clip
          </div>
        )}
      </div>

      <ScrubberBar onSeek={handleSeek} onScrubStart={handleScrubStart} onScrubEnd={handleScrubEnd} preloadProgress={loadFailed ? 1 : preloadProgress} />
      <PlaybackControls
        onPlay={handlePlay}
        onPause={handlePause}
        onStepForward={handleStepForward}
        onStepBackward={handleStepBackward}
      />
    </div>
  )
}
