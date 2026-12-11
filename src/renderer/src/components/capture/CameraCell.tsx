import React, { useEffect, useRef, useState } from 'react'
import { useCameraStore } from '../../store/cameraStore'
import { useRecordingStore } from '../../store/recordingStore'
import { CameraSelector } from './CameraSelector'
import { CameraSettingsPanel } from './CameraSettingsPanel'
import { FirstTimeTip } from '../common/FirstTimeTip'
import { CameraOff, Circle, Settings2 } from 'lucide-react'
import { cn } from '../../lib/utils/cn'
import { formatDuration } from '../../lib/utils/formatTime'

interface CameraCellProps {
  slotIndex: number
}

export function CameraCell({ slotIndex }: CameraCellProps) {
  const slot = useCameraStore((s) => s.slots[slotIndex])
  const recState = useRecordingStore((s) => s.slotRecordings[slotIndex])
  const countdown = useRecordingStore((s) => s.countdown)
  const isRecordingAll = useRecordingStore((s) => s.isRecordingAll)
  const bufferStatus = useRecordingStore((s) => s.bufferStatus)
  const bufferedSec = useRecordingStore((s) => s.bufferedSec)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [showSettings, setShowSettings] = useState(false)
  // First-time angle tip: on the first camera that's running (or CAM 1 if none are)
  const firstLive = useCameraStore((s) => Math.max(0, s.slots.findIndex((x) => x.status === 'streaming')))

  useEffect(() => {
    if (videoRef.current && slot.stream) {
      videoRef.current.srcObject = slot.stream
    } else if (videoRef.current) {
      videoRef.current.srcObject = null
    }
  }, [slot.stream])

  // Close settings panel when recording starts
  useEffect(() => {
    if (isRecordingAll) setShowSettings(false)
  }, [isRecordingAll])

  return (
    <div className="relative w-full h-full bg-black flex flex-col">
      <div className="relative flex-1 min-h-0">
        {slot.status === 'streaming' ? (
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className="w-full h-full object-contain"
            style={{
              transform: [slot.flipH && 'scaleX(-1)', slot.flipV && 'scaleY(-1)']
                .filter(Boolean).join(' ') || undefined
            }}
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-white/20">
            <CameraOff size={32} />
            <span className="text-xs">No feed</span>
          </div>
        )}

        {/* Camera opened but no picture (Standard driver mode black screen, Dec 11 2026) */}
        {slot.status === 'streaming' && slot.pictureIssue && <NoPictureNotice issue={slot.pictureIssue} />}

        {/* Recording elapsed badge */}
        {recState.status === 'recording' && (
          <div className="absolute top-2 right-2 flex items-center gap-1.5 bg-red-600/90 rounded px-2 py-0.5">
            <Circle size={6} className="fill-white text-white animate-pulse" />
            <span className="text-white text-xs font-mono">{formatDuration(recState.elapsed)}</span>
          </div>
        )}

        {/* Buffered capture status */}
        {slot.status === 'streaming' && bufferStatus !== 'off' && (
          bufferStatus === 'capturing' ? (
            <>
              <div className="absolute inset-0 ring-4 ring-inset ring-red-500/80 pointer-events-none" />
              <div className="absolute top-2 right-2 flex items-center gap-1.5 bg-red-600/90 rounded px-2 py-0.5">
                <Circle size={6} className="fill-white text-white animate-pulse" />
                <span className="text-white text-xs font-semibold">SAVING SWING</span>
              </div>
            </>
          ) : (
            <div className="absolute top-2 right-2 flex items-center gap-1.5 bg-black/60 rounded px-2 py-0.5">
              <Circle size={6} className="fill-accent-400 text-accent-400" />
              <span className="text-white/80 text-xs font-mono">LIVE · {bufferedSec.toFixed(1)}s</span>
            </div>
          )
        )}

        {/* Countdown overlay */}
        {countdown !== null && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/60 pointer-events-none">
            <span className="text-8xl font-bold text-white drop-shadow-lg tabular-nums leading-none">
              {countdown}
            </span>
          </div>
        )}

        {/* Camera settings gear — only when streaming and not busy */}
        {slot.status === 'streaming' && !isRecordingAll && countdown === null && (
          <button
            onClick={() => setShowSettings((v) => !v)}
            className={cn(
              'absolute top-2 left-2 p-1 rounded transition-colors',
              showSettings ? 'bg-white/20 text-white' : 'bg-black/40 text-white/40 hover:text-white/80 hover:bg-black/60'
            )}
            title="Camera settings"
          >
            <Settings2 size={13} />
          </button>
        )}

        {/* Camera settings panel */}
        {showSettings && slot.stream && (
          <CameraSettingsPanel slotIndex={slotIndex} stream={slot.stream} onClose={() => setShowSettings(false)} />
        )}
      </div>

      <div className="relative flex items-center justify-between px-2 py-1.5 bg-surface-800 border-t border-white/5">
        {firstLive === slotIndex && (
          <FirstTimeTip id="capture-angle" align="right">
            <b className="text-white/95">Tag each camera's angle:</b> FO (face-on) or DL (down-the-line). The angle goes in the file name, so changing it later renames the swing.
          </FirstTimeTip>
        )}
        <span className="text-xs text-white/40 font-medium">CAM {slotIndex + 1}</span>
        <CameraSelector slotIndex={slotIndex} />
      </div>
    </div>
  )
}

/**
 * Shown over a camera that opened but gives no picture. In Standard driver
 * mode the usual cure is Compatibility mode (DirectShow), which needs a restart.
 */
function NoPictureNotice({ issue }: { issue: 'black' | 'no-frames' }) {
  const [running, setRunning] = useState<'standard' | 'compatibility' | null>(null)
  useEffect(() => {
    ;(window as any).electronAPI?.settings?.getCameraBackend?.()
      .then((b: { running: 'standard' | 'compatibility' }) => setRunning(b.running))
      .catch(() => setRunning(null))
  }, [])
  const switchAndRestart = async (): Promise<void> => {
    const api = (window as any).electronAPI
    await api?.settings?.setCameraBackend?.('compatibility')
    await api?.app?.relaunch?.()
  }
  return (
    <div className="absolute inset-x-3 bottom-3 rounded bg-black/85 border border-amber-400/40 px-3 py-2 text-xs text-white/80 space-y-1.5">
      <p>
        {issue === 'no-frames' ? 'This camera opened but sends no frames.' : 'This camera is sending a black picture.'}
        {running === 'standard'
          ? ' Some cameras only work in Compatibility driver mode.'
          : ' Check the lens cap and the USB cable, or try another USB port.'}
      </p>
      {running === 'standard' && (
        <button
          onClick={() => { void switchAndRestart() }}
          className="px-2 py-0.5 rounded bg-accent-500 text-black font-semibold"
        >
          Switch to Compatibility and restart
        </button>
      )}
    </div>
  )
}
