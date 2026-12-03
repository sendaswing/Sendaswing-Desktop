/**
 * Buffered (pre-roll) capture — main-process side.
 *
 * The renderer keeps a rolling window of encoded camera video in memory. When a
 * swing is triggered (sound on the trigger mic, or the Save Swing hotkey) it
 * hands us that segment (a small MKV) plus where the swing sits inside it. We:
 *   1. write the segment to a temp file,
 *   2. cut [pre-roll .. post-roll] around the trigger with ffmpeg, apply the
 *      camera's flip, and encode it straight to the studio format (all-intra
 *      H.264, CFR, no audio) so the clip scrubs instantly in Analyze,
 *   3. save it in the Swing Database as <Player>/<YYYY-MM-DD>/capture.<Angle>.NN.mp4,
 *      or <ClubKey>-<Angle>-NN.mp4 when a club is picked (7i-FO-01.mp4)
 *      and record it in swing-index.json,
 *   4. delete the temp file and return a Clip.
 */
import { ipcMain, app } from 'electron'
import { spawn } from 'child_process'
import { mkdirSync, existsSync, unlinkSync, renameSync, copyFileSync } from 'fs'
import { writeFile } from 'fs/promises'
import { join, dirname } from 'path'
import { ffmpegPath, probe, measureFps } from './convert'
import log from 'electron-log/main'
import { capturePath, recordSwing } from './swingStore'

export interface SaveBufferedRequest {
  data: Uint8Array
  ext: 'mp4' | 'webm' | 'mkv'
  /** Seconds into the segment where the saved clip should start. */
  startSec: number
  /** Length of the saved clip in seconds. */
  durationSec: number
  /** Frame rate reported by the camera track (MediaRecorder files often lack a usable one). */
  fps: number
  /** Mirror left/right and/or upside down (camera mounted flipped). */
  flipH?: boolean
  flipV?: boolean
  swingNumber: number
  cameraAngle: string
  cameraLabel: string
  club: string
  /** Active player (folder in the Swing Database); null = Guest. */
  player?: string | null
}


function runFfmpeg(args: string[]): Promise<{ ok: true } | { ok: false; error: string }> {
  return new Promise((resolve) => {
    let child
    try {
      child = spawn(ffmpegPath(), args, { windowsHide: true })
    } catch (err) {
      resolve({ ok: false, error: String(err) })
      return
    }
    let stderrTail = ''
    child.stderr?.on('data', (d) => { stderrTail = (stderrTail + d.toString()).slice(-4000) })
    child.on('error', (err) => resolve({ ok: false, error: `ffmpeg could not start: ${err.message}` }))
    child.on('close', (code) => {
      if (code === 0) resolve({ ok: true })
      else resolve({ ok: false, error: `ffmpeg exited with code ${code}\n${stderrTail.split('\n').slice(-6).join('\n')}` })
    })
  })
}

/** Buffered saves running now. Anything that runs beside Capture (screen reading) waits while > 0. */
let savesRunning = 0
let lastSaveEnded = 0
export function isBufferedSaveBusy(): boolean {
  return savesRunning > 0 || Date.now() - lastSaveEnded < 1500
}

export function registerBufferedCaptureHandlers(): void {
  ipcMain.handle('capture:save-buffered', async (_e, req: SaveBufferedRequest) => {
    savesRunning++
    try {
      return await saveBuffered(req)
    } finally {
      savesRunning--
      lastSaveEnded = Date.now()
    }
  })
}

async function saveBuffered(req: SaveBufferedRequest): Promise<unknown> {
  {
    const tmpDir = join(app.getPath('temp'), 'sendaswing-buffer')
    mkdirSync(tmpDir, { recursive: true })
    const ext = ['mp4', 'webm', 'mkv'].includes(req.ext) ? req.ext : 'mkv'
    const tmpPath = join(tmpDir, `seg-${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`)
    const target = capturePath(req.player ?? null, req.cameraAngle || 'Other', req.swingNumber, req.club)
    const outPath = target.path

    try {
      await writeFile(tmpPath, Buffer.from(req.data))

      // The real frame rate the camera delivered into the buffer (Dec 2 2026), not the nominal one
      const nominal = req.fps > 0 && req.fps <= 480 ? Math.round(req.fps) : 60
      const measured = await measureFps(tmpPath)
      const fps = measured ? Math.round(measured) : nominal
      if (measured && Math.abs(measured - nominal) / nominal > 0.1) {
        log.warn(`[buffered] ${req.cameraAngle || 'camera'}: set to ${nominal} fps but delivered ${measured.toFixed(1)} fps`)
      }
      mkdirSync(dirname(outPath), { recursive: true })
      const start = Math.max(0, req.startSec)
      const duration = Math.max(0.1, req.durationSec)
      const filters = [
        ...(req.flipH ? ['hflip'] : []),
        ...(req.flipV ? ['vflip'] : []),
        'scale=trunc(iw/2)*2:trunc(ih/2)*2'
      ]

      const args = [
        '-hide_banner', '-nostats', '-y',
        // Decode-accurate seek to the pre-roll point, then encode exactly `duration`
        '-ss', start.toFixed(3),
        '-i', tmpPath,
        '-t', duration.toFixed(3),
        '-an',
        '-vf', filters.join(','),
        '-fps_mode', 'cfr',
        '-r', String(fps),
        '-c:v', 'libx264',
        // Speed matters here: the golfer is waiting to see the replay
        '-preset', 'superfast',
        '-crf', '19',
        // All-intra (studio format) so the replay scrubs instantly
        '-g', '1', '-keyint_min', '1',
        '-x264-params', 'keyint=1:min-keyint=1:scenecut=0',
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        outPath
      ]

      const result = await runFfmpeg(args)
      if (!result.ok) {
        try { if (existsSync(outPath)) unlinkSync(outPath) } catch { /* ignore */ }
        // Keep the raw buffer beside the swings so the swing isn't lost (Dec 2 2026)
        const keep = outPath.replace(/\.mp4$/i, '') + '.unconverted.' + ext
        try { try { renameSync(tmpPath, keep) } catch { copyFileSync(tmpPath, keep) } } catch { /* nothing more to do */ }
        log.error('[buffered] encode failed; raw kept at', keep, result.error)
        return { ok: false, error: `couldn’t convert (raw footage kept as ${keep.split(/[\\/]/).pop()})` }
      }

      const out = await probe(outPath).catch(() => null)
      const outFps = out?.fps || fps
      const outDuration = out?.duration || duration
      await recordSwing(outPath, {
        kind: 'capture',
        player: req.player ?? null,
        angle: req.cameraAngle || 'Other',
        club: req.club,
        number: target.number,
        duration: outDuration,
        fps: outFps
      }).catch((err) => log.warn('[buffered] saved, but the swing index wasn’t updated (Rescan fixes it):', err?.message ?? err))
      return {
        ok: true,
        clip: {
          id: `buf-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          name: outPath.split(/[\\/]/).pop()!,
          filePath: outPath,
          duration: outDuration,
          fps: outFps,
          frameCount: Math.round(outDuration * outFps),
          thumbnailPath: null,
          recordedAt: new Date().toISOString(),
          cameraLabel: req.cameraLabel,
          cameraAngle: req.cameraAngle,
          club: req.club,
          tags: [],
          annotations: []
        }
      }
    } catch (err) {
      return { ok: false, error: String(err) }
    } finally {
      try { if (existsSync(tmpPath)) unlinkSync(tmpPath) } catch { /* ignore */ }
    }
  }
}
