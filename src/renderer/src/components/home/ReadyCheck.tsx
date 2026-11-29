import React, { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, AlertTriangle, XCircle, Camera, Mic, MonitorPlay, HardDrive, FolderOpen, Video } from 'lucide-react'
import { cn } from '../../lib/utils/cn'
import { useCameraStore } from '../../store/cameraStore'
import { useSettingsStore } from '../../store/settingsStore'
import { useRecordingStore } from '../../store/recordingStore'
import { useUiStore } from '../../store/uiStore'
import { toggleStreamWindow } from '../stream/streamWindow'

/**
 * Home right rail: "can I record right now?" at a glance — cameras, capture
 * mode, trigger mic, stream window and space left for recordings. Made for the
 * simulator bays, where someone walks up and just wants to hit balls.
 */
const api = () => (window as any).electronAPI

/** Below this much free space the check turns amber. */
const LOW_DISK_BYTES = 20 * 1024 ** 3

function formatBytes(n: number): string {
  if (n < 0) return '—'
  const gb = n / 1024 ** 3
  if (gb >= 1000) return `${(gb / 1024).toFixed(1)} TB`
  if (gb >= 10) return `${Math.round(gb)} GB`
  return `${gb.toFixed(1)} GB`
}

type Tone = 'ok' | 'warn' | 'bad' | 'off'

const DOT: Record<Tone, string> = {
  ok: 'bg-accent-400',
  warn: 'bg-amber-400',
  bad: 'bg-red-500',
  off: 'bg-white/20'
}

function Row({ icon: Icon, label, value, tone, children }: {
  icon: React.ComponentType<any>
  label: string
  value: React.ReactNode
  tone: Tone
  children?: React.ReactNode
}) {
  return (
    <div className="flex flex-col py-2 border-t border-white/5 first:border-t-0">
      <div className="flex items-center gap-2 text-xs">
        <Icon size={14} className="text-white/40 shrink-0" />
        <span className="text-white/60">{label}</span>
        <span className="flex-1" />
        <span className="text-white/80 truncate text-right">{value}</span>
        <span className={cn('w-2 h-2 rounded-full shrink-0', DOT[tone])} />
      </div>
      {children}
    </div>
  )
}

export type ReadyTone = Tone

/** Everything the ready check knows, so Home can show a one-line summary when the panel is collapsed. */
export function useReadyStatus(refreshKey = 0) {
  const slots = useCameraStore((s) => s.slots)
  const captureMode = useSettingsStore((s) => s.captureMode)
  const preRollSec = useSettingsStore((s) => s.preRollSec)
  const postRollSec = useSettingsStore((s) => s.postRollSec)
  const triggerMicId = useSettingsStore((s) => s.triggerMicId)
  const micError = useRecordingStore((s) => s.micError)
  const streamOpen = useUiStore((s) => s.streamWindowOpen)
  const setRoute = useUiStore((s) => s.setRoute)
  const [disk, setDisk] = useState<{ dir: string; freeBytes: number; totalBytes: number } | null>(null)

  const loadDisk = useCallback(async () => {
    try { setDisk(await api()?.fs.diskSpace?.()) } catch { setDisk(null) }
  }, [])
  useEffect(() => { loadDisk() }, [loadDisk, refreshKey])

  const assigned = slots.filter((s) => s.deviceId)
  const live = assigned.filter((s) => s.status === 'streaming')
  const failed = assigned.filter((s) => s.status === 'error')
  const buffered = captureMode === 'buffered'
  const lowDisk = !!disk && disk.freeBytes >= 0 && disk.freeBytes < LOW_DISK_BYTES

  const camTone: Tone = failed.length ? 'bad' : assigned.length === 0 ? 'warn' : live.length === assigned.length ? 'ok' : 'off'
  const camValue = failed.length
    ? `${failed.length} not working`
    : assigned.length === 0
      ? 'None set up'
      : live.length === assigned.length
        ? `${live.length} live`
        : `${assigned.length} set up`

  const micTone: Tone = !buffered ? 'off' : micError ? 'bad' : triggerMicId ? 'ok' : 'warn'
  const micValue = !buffered ? 'Not used' : micError ? 'Error' : triggerMicId ? 'On' : 'Off · hotkey only'

  // Overall verdict, worst first
  let verdict: { tone: Tone; text: string; sub: string }
  if (failed.length) verdict = { tone: 'bad', text: 'Camera problem', sub: 'Unplug and replug the camera, then open Capture' }
  else if (assigned.length === 0) verdict = { tone: 'warn', text: 'No cameras set up', sub: 'Pick cameras on the Capture screen' }
  else if (lowDisk) verdict = { tone: 'warn', text: 'Running low on space', sub: `${formatBytes(disk!.freeBytes)} left for recordings` }
  else if (buffered && micError) verdict = { tone: 'warn', text: 'Trigger mic problem', sub: 'Swings still save with the hotkey' }
  else verdict = { tone: 'ok', text: 'Ready to record', sub: buffered ? `Buffered · ${preRollSec}s before, ${postRollSec}s after impact` : 'Standard capture' }

  return {
    verdict, disk, lowDisk, assigned, buffered, camTone, camValue, micTone, micValue, streamOpen, setRoute
  }
}

export type ReadyStatus = ReturnType<typeof useReadyStatus>

/** Colored dot for a tone (also used in the collapsed widget header). */
export function ToneDot({ tone }: { tone: Tone }) {
  return <span className={cn('w-2 h-2 rounded-full shrink-0', DOT[tone])} />
}

/** Panel body; the Home widget around it supplies the frame and title. */
export function ReadyCheck({ status }: { status: ReadyStatus }) {
  const { verdict, disk, lowDisk, assigned, buffered, camTone, camValue, micTone, micValue, streamOpen, setRoute } = status
  const VerdictIcon = verdict.tone === 'ok' ? CheckCircle2 : verdict.tone === 'bad' ? XCircle : AlertTriangle
  const usedPct = disk && disk.totalBytes > 0 && disk.freeBytes >= 0 ? 100 - (disk.freeBytes / disk.totalBytes) * 100 : 0

  return (
    <div aria-label="Ready check" className="flex flex-col gap-2">
      <div className={cn(
        'flex items-center gap-3 p-3 rounded-lg',
        verdict.tone === 'ok' ? 'bg-accent-500/10' : verdict.tone === 'bad' ? 'bg-red-500/10' : 'bg-amber-500/10'
      )}>
        <VerdictIcon
          size={22}
          className={verdict.tone === 'ok' ? 'text-accent-400' : verdict.tone === 'bad' ? 'text-red-400' : 'text-amber-400'}
        />
        <div className="flex flex-col min-w-0 flex-1">
          <span className="text-sm font-semibold text-white/90">{verdict.text}</span>
          <span className="text-[11px] text-white/50 truncate">{verdict.sub}</span>
        </div>
        <button
          onClick={() => setRoute('capture')}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-accent-500 text-black text-xs font-semibold hover:bg-accent-400 transition-colors shrink-0"
        >
          <Video size={13} /> Capture
        </button>
      </div>

      <div className="flex flex-col">
        <Row icon={Camera} label="Cameras" value={camValue} tone={camTone}>
          {assigned.length > 0 && (
            <div className="flex flex-col gap-0.5 mt-1.5 pl-6">
              {assigned.map((s) => (
                <div key={s.index} className="flex items-center gap-2 text-[11px] text-white/45" title={s.error ?? undefined}>
                  <span className="w-6 font-mono text-white/60">{s.cameraAngle || '—'}</span>
                  <span className="truncate flex-1">{s.label}</span>
                  <span className={cn(
                    s.status === 'streaming' ? 'text-accent-400/80' : s.status === 'error' ? 'text-red-400' : 'text-white/35'
                  )}>
                    {s.status === 'streaming' ? 'live' : s.status === 'error' ? 'error' : 'idle'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Row>
        <Row icon={Video} label="Capture mode" value={buffered ? 'Buffered' : 'Standard'} tone="ok" />
        <Row icon={Mic} label="Trigger mic" value={micValue} tone={micTone} />
        <Row icon={MonitorPlay} label="Stream window" value={
          <button onClick={toggleStreamWindow} className="hover:text-white underline-offset-2 hover:underline">
            {streamOpen ? 'Open · close' : 'Closed · open'}
          </button>
        } tone={streamOpen ? 'ok' : 'off'} />
        <Row
          icon={HardDrive}
          label="Free space"
          value={disk ? formatBytes(disk.freeBytes) : '…'}
          tone={!disk || disk.freeBytes < 0 ? 'off' : lowDisk ? 'warn' : 'ok'}
        >
          {disk && disk.totalBytes > 0 && (
            <div className="flex flex-col gap-1 mt-1.5 pl-6">
              <div className="h-1.5 rounded-full bg-white/5 overflow-hidden">
                <div className={cn('h-full', lowDisk ? 'bg-amber-400' : 'bg-white/30')} style={{ width: `${usedPct}%` }} />
              </div>
              <button
                onClick={() => api()?.settings.openRecordingsDir()}
                title={`Open ${disk.dir}`}
                className="flex items-center gap-1.5 text-[11px] text-white/40 hover:text-white/80 text-left min-w-0"
              >
                <FolderOpen size={11} className="shrink-0" />
                <span className="truncate">{disk.dir}</span>
                <span className="shrink-0 text-white/30">· {formatBytes(disk.totalBytes)} drive</span>
              </button>
            </div>
          )}
        </Row>
      </div>
    </div>
  )
}
