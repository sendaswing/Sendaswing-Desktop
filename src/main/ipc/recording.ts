import { ipcMain, app } from 'electron'
import { spawn } from 'child_process'
import { once } from 'events'
import { createWriteStream, mkdirSync, existsSync, unlinkSync, renameSync, copyFileSync, statSync } from 'fs'
import { join, dirname } from 'path'
import type { WriteStream } from 'fs'
import log from 'electron-log/main'
import { ffmpegPath, probe, measureFps } from './convert'
import { sessionDir, nextNumber, capturePath, recordSwing } from './swingStore'

interface RecordingSession {
  stream: WriteStream
  filename: string
  cameraLabel: string
  cameraAngle: string
  club: string
  startTime: number
  /** Where the raw bytes are being written (always a temp file). */
  path: string
  /** Final location in the Swing Database (.mp4, or *.unconverted.* if the encode failed). */
  finalPath: string
  flipH: boolean
  flipV: boolean
  fps: number
  player: string | null
  number: number
  /** Set when writing the raw bytes failed (disk full, folder gone…) */
  error?: string
}

const sessions = new Map<string, RecordingSession>()

/**
 * Next swing number for today in this player's folder. Both cameras of one
 * swing share it. With a club tag it counts that club's swings
 * (Driver-FO-03 → 4); without one, capture.<Angle>.NN numbers.
 */
export function nextSwingNumber(player?: string | null, club?: string | null): number {
  try {
    return nextNumber(sessionDir(player), 'capture', club ?? '')
  } catch {
    return 1
  }
}

/**
 * Flip a raw Standard-mode recording with ffmpeg and write it in the studio
 * format (all-intra H.264, CFR, no audio) — the same encode Buffered mode uses,
 * so the clip also scrubs instantly in Analyze.
 */
function flipToStudio(src: string, dest: string, flipH: boolean, flipV: boolean, fps: number): Promise<{ ok: true } | { ok: false; error: string }> {
  const filters = [
    ...(flipH ? ['hflip'] : []),
    ...(flipV ? ['vflip'] : []),
    'scale=trunc(iw/2)*2:trunc(ih/2)*2'
  ]
  const args = [
    '-hide_banner', '-nostats', '-y',
    '-i', src,
    '-an',
    '-vf', filters.join(','),
    '-fps_mode', 'cfr',
    '-r', String(fps),
    '-c:v', 'libx264',
    '-preset', 'superfast',
    '-crf', '19',
    '-g', '1', '-keyint_min', '1',
    '-x264-params', 'keyint=1:min-keyint=1:scenecut=0',
    '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart',
    dest
  ]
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

export function registerRecordingHandlers(): void {
  ipcMain.handle('recording:next-swing-number', (_e, player?: string | null, club?: string | null) => nextSwingNumber(player, club))

  ipcMain.handle('recording:init', (_event, { filename, cameraLabel, cameraAngle, club, flipH, flipV, fps, player, swingNumber }: { filename: string; cameraLabel: string; cameraAngle: string; club: string; flipH?: boolean; flipV?: boolean; fps?: number; player?: string | null; swingNumber?: number }) => {
    const sessionId = `${Date.now()}-${Math.random().toString(36).slice(2)}`

    // Standard recordings (Dec 2 2026): ALWAYS written raw to a temp file, then
    // finalize measures the real frame rate and encodes the studio format
    // (all-intra MP4, CFR at that rate, flips applied) into
    // <Swing Database>/<Player>/<today>/capture.<Angle>.NN.mp4 / <Club>-<Angle>-NN.mp4.
    // Before, unflipped takes were kept as raw MediaRecorder files labelled 30 fps.
    const target = capturePath(player ?? null, cameraAngle ?? '', swingNumber ?? nextSwingNumber(player, club), club ?? '', 'mp4')
    const finalPath = target.path
    const finalName = finalPath.split(/[\\/]/).pop()!
    const tmpDir = join(app.getPath('temp'), 'sendaswing-standard')
    mkdirSync(tmpDir, { recursive: true })
    const ext = filename.match(/\.(webm|mp4)$/i)?.[1]?.toLowerCase() ?? 'webm'
    const filePath = join(tmpDir, `rec-${sessionId}.${ext}`)
    const stream = createWriteStream(filePath)

    sessions.set(sessionId, {
      stream,
      filename: finalName,
      cameraLabel,
      cameraAngle: cameraAngle ?? '',
      club: club ?? '',
      startTime: Date.now(),
      path: filePath,
      finalPath,
      flipH: !!flipH,
      flipV: !!flipV,
      fps: fps && fps > 0 && fps <= 480 ? Math.round(fps) : 60,
      player: player ?? null,
      number: target.number
    })
    stream.on('error', (err) => {
      const sess = sessions.get(sessionId)
      if (sess && !sess.error) sess.error = err.message
      log.error('[recording] writing the raw recording failed:', err.message)
    })

    return sessionId
  })

  ipcMain.handle('recording:chunk', async (_event, { sessionId, chunk }: { sessionId: string; chunk: Uint8Array }) => {
    const session = sessions.get(sessionId)
    if (!session || session.error) return false
    try {
      // Wait when the disk falls behind instead of piling chunks up in memory
      if (!session.stream.write(Buffer.from(chunk))) await once(session.stream, 'drain')
      return true
    } catch (err: any) {
      session.error = session.error ?? String(err?.message ?? err)
      return false
    }
  })

  /**
   * Stop a Standard recording and save it (Dec 2 2026, fixes 6 + 7):
   * measure the real frame rate, encode the studio format, probe the result,
   * index it, THEN answer. Answers the clip (maybe with a `warning`), or
   * `{ error }` when nothing usable could be saved. Raw footage is never thrown
   * away when the encode fails: it's kept beside the swings as *.unconverted.*.
   */
  ipcMain.handle('recording:finalize', async (_event, { sessionId }: { sessionId: string }) => {
    const session = sessions.get(sessionId)
    if (!session) return null
    sessions.delete(sessionId)

    await new Promise<void>((resolve) => {
      if (session.stream.destroyed) return resolve()
      session.stream.once('error', () => resolve())
      session.stream.end(() => resolve())
    })

    const raw = session.path
    let size = 0
    try { size = statSync(raw).size } catch { /* missing */ }
    if (!size) {
      try { if (existsSync(raw)) unlinkSync(raw) } catch { /* ignore */ }
      const why = session.error ? `: ${session.error}` : ''
      log.error('[recording] nothing was recorded', session.filename, why)
      return { error: `Nothing was recorded for ${session.cameraAngle || session.cameraLabel}${why}` }
    }

    let warning: string | undefined
    if (session.error) warning = `Recording stopped early (${session.error}). What was recorded is saved.`

    // The real frame rate (what the camera actually delivered), not the setting
    const measured = await measureFps(raw)
    let fps = measured ? Math.round(measured) : session.fps
    if (measured && Math.abs(measured - session.fps) / session.fps > 0.1) {
      log.warn(`[recording] ${session.cameraAngle || session.cameraLabel}: camera set to ${session.fps} fps but delivered ${measured.toFixed(1)} fps`)
      warning = warning ?? `${session.cameraAngle || 'Camera'} delivered ${Math.round(measured)} fps (set to ${session.fps}). More light or a faster shutter usually fixes this.`
    }
    let duration = (Date.now() - session.startTime) / 1000

    try { mkdirSync(dirname(session.finalPath), { recursive: true }) } catch { /* reported by the encode */ }
    const result = await flipToStudio(raw, session.finalPath, session.flipH, session.flipV, fps)
    if (result.ok) {
      try { unlinkSync(raw) } catch { /* ignore */ }
      const out = await probe(session.finalPath).catch(() => null)
      fps = out?.fps || fps
      duration = out?.duration || duration
    } else {
      // Don't lose the swing: keep the raw recording beside the swings
      log.error('[recording] studio encode failed, keeping the raw recording:', result.error)
      try { if (existsSync(session.finalPath)) unlinkSync(session.finalPath) } catch { /* ignore */ }
      const ext = raw.split('.').pop()
      const fallback = session.finalPath.replace(/\.mp4$/i, '') + '.unconverted.' + ext
      try {
        try { renameSync(raw, fallback) } catch { copyFileSync(raw, fallback); unlinkSync(raw) }
        session.finalPath = fallback
        session.filename = fallback.split(/[\\/]/).pop()!
        warning = 'Saved, but it couldn’t be converted for smooth scrubbing (the original is kept). Details are in the log.'
      } catch (err: any) {
        log.error('[recording] could not move the raw recording into the Swing Database:', err?.message ?? err)
        return { error: `Couldn’t save into the Swing Database folder. The raw recording is kept at ${raw}` }
      }
      const out = await probe(session.finalPath).catch(() => null)
      duration = out?.duration || duration
    }

    // Index it before saying it's saved (the file name alone is enough to rebuild it with Rescan)
    try {
      await recordSwing(session.finalPath, {
        kind: 'capture',
        player: session.player,
        angle: session.cameraAngle,
        club: session.club,
        number: session.number,
        duration,
        fps
      })
    } catch (err: any) {
      log.warn('[recording] saved, but the swing index wasn’t updated (Rescan fixes it):', err?.message ?? err)
    }

    return {
      id: `clip-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      name: session.filename,
      filePath: session.finalPath,
      duration,
      fps,
      frameCount: Math.round(duration * fps),
      thumbnailPath: null,
      recordedAt: new Date().toISOString(),
      cameraLabel: session.cameraLabel,
      cameraAngle: session.cameraAngle,
      club: session.club,
      tags: [],
      annotations: [],
      ...(warning ? { warning } : {})
    }
  })
}
