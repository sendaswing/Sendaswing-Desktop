/**
 * Which of a camera's modes (size × frame rate) Capture opens it in.
 *
 * Chromium picks one mode for all the constraints together and weighs the
 * size as much as the frame rate. Asking for 1080p and "ideal 120 fps" on a
 * camera that does 1280×800 @ 90 but 1920×1080 @ 60 lands on 1080p/60 (Dec 11
 * 2026: the global shutter camera opened at ~62 fps instead of 90).
 *
 *  - 'speed'   — fastest frame rate the camera has at 720p or taller, then
 *    the biggest picture at that rate. The default for EVERY camera (Brendan,
 *    Dec 11 2026: swing video wants frame rate; decided from what the camera
 *    reports, never from its name). ELP range cams: 1280×720 @ 120.
 *  - 'picture' — biggest picture (up to 1080p), then the fastest rate at that
 *    size (the pre-Dec 11 behaviour; ELP range cams: 1080p @ 60).
 *
 * Saved per camera (cameraProfileStore `modePref`), picked in the camera's
 * settings panel. If the fast mode gives no picture (some drivers can't
 * deliver every format, lib/camera/pictureCheck.ts), useCameras falls back to
 * 'picture' for that run.
 */
export type CameraModePref = 'picture' | 'speed'

/** Mode for a camera that has no saved choice: fastest first, for every camera. */
export const DEFAULT_MODE_PREF: CameraModePref = 'speed'

/** getUserMedia video constraints for the first open (both modes start here). */
export function openConstraints(deviceId: string): MediaTrackConstraints {
  return {
    deviceId: { exact: deviceId },
    width: { ideal: 1920 },
    height: { ideal: 1080 },
    frameRate: { ideal: 120, max: 240 }
  }
}

/** Highest frame rate the camera says it can do in any mode (0 if unknown). */
export function maxFrameRate(track: MediaStreamTrack): number {
  const caps = (track.getCapabilities?.() ?? {}) as { frameRate?: { max?: number } }
  const max = caps.frameRate?.max
  return typeof max === 'number' && isFinite(max) ? max : 0
}

/** "1280×800 @ 90 fps" for the log and the settings panel. */
export function describeMode(track: MediaStreamTrack): string {
  const s = track.getSettings?.() ?? {}
  const fps = s.frameRate ? Math.round(s.frameRate * 10) / 10 : '?'
  return `${s.width ?? '?'}×${s.height ?? '?'} @ ${fps} fps`
}

const STEPS = [240, 200, 180, 150, 120, 100, 90, 75, 60]

/**
 * In 'speed' mode, move the open camera to its fastest mode that is still
 * 720p or taller (or the fastest of all if it has none that tall). Tries the
 * camera's top rate first, then the usual steps below it, and stops at the
 * first one the camera takes. 'picture' leaves the camera as it opened.
 * Never throws: if the camera refuses everything it stays as it was.
 */
export async function applyModePref(track: MediaStreamTrack, pref: CameraModePref): Promise<void> {
  if (pref !== 'speed') return
  const top = maxFrameRate(track)
  const now = track.getSettings?.().frameRate ?? 0
  if (!top || top <= now * 1.05) return

  const rates = [...new Set([Math.floor(top), ...STEPS])]
    .filter((r) => r <= top + 0.5 && r > now * 1.05)
    .sort((a, b) => b - a)

  for (const minHeight of [720, 0]) {
    for (const rate of rates) {
      try {
        await track.applyConstraints({
          width: { ideal: 1920 },
          height: minHeight ? { min: minHeight, ideal: 1080 } : { ideal: 1080 },
          // 2% slack: cameras report 89.9 / 59.94 style rates
          frameRate: { min: rate * 0.98, ideal: rate }
        })
        return
      } catch { /* no mode that fast at this size; try the next step down */ }
    }
  }
}

/**
 * A shutter (exposureTime, 100 µs units) longer than one frame caps the frame
 * rate: 1/64 s lets a camera run at most ~64 fps. Returns the rate the shutter
 * allows, or 0 if it doesn't limit `fps`.
 */
export function shutterLimitedFps(exposureTime: number | undefined, fps: number): number {
  if (!exposureTime || exposureTime <= 0 || !fps) return 0
  const limit = 10000 / exposureTime
  return limit < fps * 0.97 ? limit : 0
}
