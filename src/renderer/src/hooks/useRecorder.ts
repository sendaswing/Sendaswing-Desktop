import { useCallback, useRef } from 'react'
import { useRecordingStore } from '../store/recordingStore'
import { useClipStore } from '../store/clipStore'
import { useSettingsStore } from '../store/settingsStore'
import { useCameraStore } from '../store/cameraStore'
import { RecordingSession } from '../lib/recording/RecordingSession'
import { usePlayerStore } from '../store/playerStore'
import { noteRecording } from '../lib/scorecard/swingLink'
import { useUiStore } from '../store/uiStore'

/** When the current take started (epoch ms) and whose it is, for pairing with launch-monitor shots */
let take: { start: number; player: string | null; number: number } | null = null

const sessions = new Map<number, RecordingSession>()

const sleep = (ms: number) => new Promise<void>((res) => setTimeout(res, ms))

export function useRecorder() {
  const { setSlotRecording, setIsRecordingAll, setCountdown } = useRecordingStore()
  const { addClip } = useClipStore()
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const autoStopRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const cancelledRef = useRef(false)

  const startRecording = useCallback(async (slotIndex: number, stream: MediaStream, label: string, cameraAngle: string, club: string, swingNumber: number) => {
    // Record the raw camera stream. If the slot is flipped, the main process
    // flips the file with ffmpeg on finalize so it matches the live preview
    // (the old canvas FlipProxy dropped frames from 120 fps cameras).
    const { flipH, flipV } = useCameraStore.getState().slots[slotIndex]
    const session = new RecordingSession(slotIndex, label, cameraAngle, club, swingNumber, flipH, flipV)
    sessions.set(slotIndex, session)
    const sessionId = await session.start(stream)
    setSlotRecording(slotIndex, { status: 'recording', sessionId, startTime: Date.now(), elapsed: 0 })
  }, [])

  const stopRecording = useCallback(async (slotIndex: number) => {
    const session = sessions.get(slotIndex)
    if (!session) return
    setSlotRecording(slotIndex, { status: 'stopping' })
    const result = await session.stop()
    sessions.delete(slotIndex)
    // A failed save says so (Dec 2 2026) instead of quietly showing "saved"
    if (result && 'error' in result) {
      useUiStore.getState().showToast(`Recording not saved — ${result.error}`, 'error')
      setSlotRecording(slotIndex, { status: 'idle', sessionId: null })
      return null
    }
    const clip = result
    if (clip?.warning) useUiStore.getState().showToast(clip.warning, 'error')
    if (clip) addClip(clip)
    setSlotRecording(slotIndex, { status: 'saved', sessionId: null })
    setTimeout(() => setSlotRecording(slotIndex, { status: 'idle' }), 2000)
    return clip ?? null
  }, [])

  const stopAll = useCallback(async () => {
    if (autoStopRef.current) { clearTimeout(autoStopRef.current); autoStopRef.current = null }
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null }
    setIsRecordingAll(false)
    const indices = Array.from(sessions.keys())
    const stoppedAt = Date.now()
    const t = take
    take = null
    const clips: Array<{ filePath: string } | null | undefined> = await Promise.all(indices.map(stopRecording))
    // Tie the take to any launch-monitor shots hit while it was recording
    const paths = clips.filter((c): c is { filePath: string } => !!c).map((c) => c.filePath)
    if (t && paths.length) noteRecording(paths, t.start, stoppedAt, t.player, `recording ${t.number}`)
  }, [])

  const startAll = useCallback(async (activeSlots: Array<{ index: number; stream: MediaStream; label: string; cameraAngle: string; club: string }>) => {
    const { recordingDelay, recordingDuration } = useSettingsStore.getState()

    // Countdown phase
    for (let i = recordingDelay; i > 0; i--) {
      if (cancelledRef.current) {
        cancelledRef.current = false
        setCountdown(null)
        return
      }
      setCountdown(i)
      await sleep(1000)
    }
    setCountdown(null)

    // Check again after final sleep
    if (cancelledRef.current) {
      cancelledRef.current = false
      return
    }

    setIsRecordingAll(true)
    // Tagged swings are numbered per club (7i-FO-01, 7i-FO-02 …)
    const club = activeSlots.find((s) => s.club)?.club ?? ''
    const swingNumber: number = await (window as any).electronAPI.recording.nextSwingNumber(usePlayerStore.getState().activePlayer, club)
    take = { start: Date.now(), player: usePlayerStore.getState().activePlayer ?? null, number: swingNumber }
    await Promise.all(activeSlots.map((s) => startRecording(s.index, s.stream, s.label, s.cameraAngle, s.club, swingNumber)))

    timerRef.current = setInterval(() => {
      for (const [idx] of sessions) {
        const rec = useRecordingStore.getState().slotRecordings[idx]
        if (rec.startTime) {
          setSlotRecording(idx, { elapsed: Math.floor((Date.now() - rec.startTime) / 1000) })
        }
      }
    }, 1000)

    if (recordingDuration > 0) {
      autoStopRef.current = setTimeout(() => stopAll(), recordingDuration * 1000)
    }
  }, [stopAll])

  const cancelCountdown = useCallback(() => {
    cancelledRef.current = true
    setCountdown(null)
  }, [])

  return { startRecording, stopRecording, startAll, stopAll, cancelCountdown }
}
