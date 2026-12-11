import { useEffect, useCallback } from 'react'
import { useCameraStore } from '../store/cameraStore'
import { useCameraProfileStore } from '../store/cameraProfileStore'
import { applyControls, readControls } from '../lib/camera/cameraControls'
import { applyModePref, defaultModePref, describeMode, maxFrameRate, openConstraints } from '../lib/camera/cameraMode'
import { logToMain } from '../components/common/ErrorBoundary'

const streams = new Map<number, MediaStream>()

export function useCameras() {
  const { refreshDevices, setStream, setSlotStatus } = useCameraStore()

  useEffect(() => {
    refreshDevices()
    navigator.mediaDevices.addEventListener('devicechange', refreshDevices)
    return () => navigator.mediaDevices.removeEventListener('devicechange', refreshDevices)
  }, [])

  const startStream = useCallback(async (slotIndex: number) => {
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
      if (track) {
        // Size vs frame rate first: changing mode can reset the image controls
        const profile = useCameraProfileStore.getState().profiles[deviceId]
        const pref = profile?.modePref ?? defaultModePref(slot.label)
        await applyModePref(track, pref)
        logToMain('info', `[camera] ${slot.label}: ${describeMode(track)} (${pref === 'speed' ? 'fastest' : 'biggest picture'}; camera max ${maxFrameRate(track) || '?'} fps)`)
        const saved = useCameraProfileStore.getState().profiles[deviceId]?.controls
        if (saved && Object.keys(saved).length) await applyControls(track, saved)
        else useCameraProfileStore.getState().setControls(deviceId, readControls(track))
      }

      setStream(slotIndex, stream)
    } catch (err) {
      setSlotStatus(slotIndex, 'error', String(err))
    }
  }, [])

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
