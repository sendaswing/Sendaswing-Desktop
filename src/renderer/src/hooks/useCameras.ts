import { useEffect, useCallback } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useCameraProfileStore } from '../store/cameraProfileStore'
import { applyControls, readControls } from '../lib/camera/cameraControls'
import { applyModePref, DEFAULT_MODE_PREF, describeMode, maxFrameRate, openConstraints, type CameraModePref } from '../lib/camera/cameraMode'
import { checkPicture } from '../lib/camera/pictureCheck'
import { logToMain } from '../components/common/ErrorBoundary'

const streams = new Map<number, MediaStream>()
/** Cameras whose fast mode gave no picture this run: opened in 'picture' mode instead. */
const fastModeFailed = new Set<string>()

/** The user picked Fastest again: try it again even if it failed earlier this run. */
export function retryFastMode(deviceId: string): void {
  fastModeFailed.delete(deviceId)
}

export function useCameras() {
  const { refreshDevices, setStream, setSlotStatus } = useCameraStore()

  useEffect(() => {
    refreshDevices()
    navigator.mediaDevices.addEventListener('devicechange', refreshDevices)
    return () => navigator.mediaDevices.removeEventListener('devicechange', refreshDevices)
  }, [])

  const startStream = useCallback(async (slotIndex: number): Promise<void> => {
    const slot = useCameraStore.getState().slots[slotIndex]
    if (!slot.deviceId) return

    const existing = streams.get(slotIndex)
    if (existing) {
      existing.getTracks().forEach((t) => t.stop())
    }

    setSlotStatus(slotIndex, 'streaming')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: openConstraints(slot.deviceId),
        audio: false
      })
      streams.set(slotIndex, stream)

      // Put back this camera's saved shutter / gain / white balance etc. The
      // first time we see a camera, save what it's set to now instead.
      const track = stream.getVideoTracks()[0]
      const deviceId = slot.deviceId
      let pref: CameraModePref = DEFAULT_MODE_PREF
      if (track) {
        // Size vs frame rate first: changing mode can reset the image controls
        const profile = useCameraProfileStore.getState().profiles[deviceId]
        const wanted: CameraModePref = profile?.modePref ?? DEFAULT_MODE_PREF
        pref = fastModeFailed.has(deviceId) ? 'picture' : wanted
        await applyModePref(track, pref)
        logToMain('info', `[camera] ${slot.label}: ${describeMode(track)} (${pref === 'speed' ? 'fastest' : 'biggest picture'}; camera max ${maxFrameRate(track) || '?'} fps)`)
        const saved = useCameraProfileStore.getState().profiles[deviceId]?.controls
        if (saved && Object.keys(saved).length) await applyControls(track, saved)
        else useCameraProfileStore.getState().setControls(deviceId, readControls(track))
      }

      setStream(slotIndex, stream)
      if (track) void watchPicture(slotIndex, stream, track, deviceId, slot.label, pref)
    } catch (err) {
      setSlotStatus(slotIndex, 'error', String(err))
    }
  }, [])

  /**
   * After opening, make sure frames with a picture arrive (black screen in
   * Standard driver mode, Dec 11 2026). Fast mode with no picture → reopen
   * once in 'picture' mode; still nothing → the cell offers Compatibility mode.
   */
  const watchPicture = async (
    slotIndex: number, stream: MediaStream, track: MediaStreamTrack,
    deviceId: string, label: string, pref: CameraModePref
  ): Promise<void> => {
    const state = await checkPicture(track)
    if (streams.get(slotIndex) !== stream) return // reopened or closed meanwhile
    if (state === 'ok') return
    logToMain('warn', `[camera] ${label}: ${state === 'black' ? 'black picture' : 'no frames'} at ${describeMode(track)} (${pref})`)
    if (pref === 'speed' && !fastModeFailed.has(deviceId)) {
      fastModeFailed.add(deviceId)
      logToMain('info', `[camera] ${label}: reopening in biggest-picture mode`)
      await startStream(slotIndex)
      return
    }
    useCameraStore.getState().setPictureIssue(slotIndex, state)
  }

  const stopStream = useCallback((slotIndex: number) => {
    const stream = streams.get(slotIndex)
    if (stream) {
      stream.getTracks().forEach((t) => t.stop())
      streams.delete(slotIndex)
    }
    setStream(slotIndex, null)
  }, [])

  const getStream = useCallback((slotIndex: number) => streams.get(slotIndex) ?? null, [])

  return { startStream, stopStream, getStream }
}
