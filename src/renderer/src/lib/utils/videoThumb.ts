/**
 * Thumbnails for swing videos (Home, Library, Analyze's clip panel).
 *
 *   1. Windows' own thumbnail cache (fs:get-thumbnail): near-instant.
 * All thumbnails are shown in a 4:5 portrait frame (most swing clips are
 * cropped to that), center-cropped with object-cover.
 *
 *   2. Otherwise grab a frame by streaming the file through sas-media:// into a
 *      hidden <video>: only the bytes needed for one frame are read, instead of
 *      copying the whole file over IPC.
 *   3. If streaming fails (old build of main, odd file), fall back to the old
 *      whole-file copy so nothing that worked before stops working.
 *
 * Frame grabs are limited to a few at a time.
 */
import { makeSemaphore } from './semaphore'

const api = (): any => (window as any).electronAPI
const frameSemaphore = makeSemaphore(3)
/** Give up on a frame grab after this long (a stuck decoder shouldn't hold a slot). */
const GRAB_TIMEOUT_MS = 10_000

function grabFrame(src: string, width: number, height: number, cors: boolean): Promise<string | null> {
  return new Promise((resolve) => {
    const video = document.createElement('video')
    if (cors) video.crossOrigin = 'anonymous'
    video.muted = true
    video.preload = 'metadata'
    let done = false
    const finish = (result: string | null) => {
      if (done) return
      done = true
      clearTimeout(timer)
      video.onloadedmetadata = video.onseeked = video.onerror = null
      video.removeAttribute('src')
      video.load() // releases the file / decoder
      resolve(result)
    }
    const timer = setTimeout(() => finish(null), GRAB_TIMEOUT_MS)
    video.onloadedmetadata = () => {
      video.currentTime = isFinite(video.duration) && video.duration > 0 ? Math.min(1, video.duration * 0.1) : 0.5
    }
    video.onseeked = () => {
      try {
        // Keep the video's own shape (portrait phone clips stay portrait); the
        // cards crop it to 4:5 with object-cover. width/height = the longest side cap.
        const vw = video.videoWidth || width
        const vh = video.videoHeight || height
        const scale = Math.min(1, Math.max(width, height) / Math.max(vw, vh))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(vw * scale))
        canvas.height = Math.max(1, Math.round(vh * scale))
        canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height)
        finish(canvas.toDataURL('image/jpeg', 0.7))
      } catch {
        finish(null) // e.g. a tainted canvas
      }
    }
    video.onerror = () => finish(null)
    video.src = src
    video.load()
  })
}

/**
 * A thumbnail data URL for a local video, or null. `isCancelled` lets a card
 * that scrolled away / unmounted skip the work.
 */
export async function videoThumbnail(
  filePath: string,
  opts: { width?: number; height?: number; isCancelled?: () => boolean } = {}
): Promise<string | null> {
  const { width = 400, height = 400, isCancelled = () => false } = opts
  try {
    const shell: string | null = await api()?.fs.getThumbnail(filePath)
    if (shell) return shell
  } catch { /* fall through */ }
  if (isCancelled()) return null

  await frameSemaphore.acquire()
  try {
    if (isCancelled()) return null
    const url: string | undefined = api()?.fs.mediaUrl?.(filePath)
    if (url) {
      const viaStream = await grabFrame(url, width, height, true)
      if (viaStream || isCancelled()) return viaStream
    }
    // Last resort: the old whole-file copy
    let objectUrl = ''
    try {
      const buffer: ArrayBuffer = await api().fs.readFileAsBuffer(filePath)
      if (isCancelled()) return null
      objectUrl = URL.createObjectURL(new Blob([buffer]))
      return await grabFrame(objectUrl, width, height, false)
    } catch {
      return null
    } finally {
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  } finally {
    frameSemaphore.release()
  }
}
