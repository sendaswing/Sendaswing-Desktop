/**
 * Is a camera actually giving a picture? (Dec 11 2026)
 *
 * Some cameras open fine in Standard driver mode (Windows Media Foundation)
 * but show a black screen: the driver hands Chromium a format it can't turn
 * into pixels, or sends no frames at all. Compatibility mode (DirectShow)
 * works for them. JS gets no error for this, so we look at the frames.
 *
 * Reads frames from a CLONE of the track for up to `timeoutMs`, shrinks a few
 * to 32×18 and looks at the brightest pixel. A real scene, even a dark garage
 * at a fast shutter, has something above `BLACK_MAX`; a driver failure is
 * flat 0–2. A capped lens also reads black, which the message mentions.
 */
export type PictureState = 'ok' | 'black' | 'no-frames'

const BLACK_MAX = 12
const SAMPLE_EVERY = 5

export async function checkPicture(track: MediaStreamTrack, timeoutMs = 3000): Promise<PictureState> {
  const Processor = (window as any).MediaStreamTrackProcessor
  if (typeof Processor !== 'function' || typeof OffscreenCanvas !== 'function') return 'ok'
  const clone = track.clone()
  const reader = (new Processor({ track: clone }).readable as ReadableStream<VideoFrame>).getReader()
  const canvas = new OffscreenCanvas(32, 18)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) { clone.stop(); return 'ok' }

  let frames = 0
  let timer: ReturnType<typeof setTimeout> | null = null
  const timeout = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), timeoutMs) })
  try {
    for (;;) {
      const res = await Promise.race([reader.read(), timeout])
      if (!res || res.done) break
      const frame = res.value
      try {
        if (frames++ % SAMPLE_EVERY !== 0) continue
        ctx.drawImage(frame, 0, 0, 32, 18)
        const px = ctx.getImageData(0, 0, 32, 18).data
        let max = 0
        for (let i = 0; i < px.length; i += 4) max = Math.max(max, px[i], px[i + 1], px[i + 2])
        if (max > BLACK_MAX) return 'ok'
      } finally {
        frame.close()
      }
    }
    return frames === 0 ? 'no-frames' : 'black'
  } catch {
    return 'ok' // can't tell; don't raise a false alarm
  } finally {
    if (timer) clearTimeout(timer)
    try { void reader.cancel() } catch { /* ignore */ }
    clone.stop()
  }
}
