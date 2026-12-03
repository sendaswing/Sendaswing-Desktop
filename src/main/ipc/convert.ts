/**
 * Import & convert  turns any client video into a scrub-optimized MP4.
 *
 * Output format ("SaS studio format"):
 *   - H.264, EVERY frame a keyframe (all-intra), so any frame decodes on its own
 *     in a few ms and scrubbing is instant in either direction
 *   - constant frame rate at the source's native rate
 *   - capped resolution (720p / 1080p / original), even dimensions
 *   - no audio, faststart so the header is at the front
 *
 * Two ways in:
 *   - Trim & Import (convert:start): the Import screen, with trim + options
 *   - Quick Import (convert:quick): the whole clip, capped at 1080p, opened
 *     straight in Analyze
 * Both save to the Swing Database as <Player>/<YYYY-MM-DD>/import[.<Angle>].NN.mp4
 * and record the clip (with its original file name) in swing-index.json.
 * The Pro Library uses encodeStudio() too, so downloaded tour swings scrub
 * like imports.
 *
 * Runs the bundled ffmpeg/ffprobe binaries (ffmpeg-static, ffprobe-static).
 */
import { ipcMain, type BrowserWindow } from 'electron'
import { spawn, execFile, type ChildProcess } from 'child_process'
import { existsSync, unlinkSync } from 'fs'
import { importPath, recordSwing } from './swingStore'
import { clubFromText } from '../../shared/clubs'
import { finishPhoneInboxFile, isPhoneInboxFile, phoneOriginalName } from './phoneUpload'

//  Binary paths 
// Inside a packaged app these live in app.asar.unpacked (see electron-builder.yml).
function unpacked(p: string): string {
  return p.replace('app.asar', 'app.asar.unpacked')
}

export function ffmpegPath(): string {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const p = require('ffmpeg-static') as string | null
  if (!p) throw new Error('ffmpeg binary not found - run: npm install ffmpeg-static --legacy-peer-deps')
  return unpacked(p)
}

function ffprobePath(): string {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const mod = require('ffprobe-static') as { path: string }
  if (!mod?.path) throw new Error('ffprobe binary not found - run: npm install ffprobe-static --legacy-peer-deps')
  return unpacked(mod.path)
}

//  Types shared with the renderer (mirrored in src/renderer/src/types/convert.ts)
export interface ProbeResult {
  width: number          // display width (after rotation)
  height: number         // display height (after rotation)
  fps: number
  duration: number       // seconds
  codec: string
  sizeBytes: number
  rotation: number
}

export type ResolutionOption = '720' | '1080' | 'original'
export type QualityOption = 'fast' | 'balanced' | 'best'

export interface ConvertRequest {
  srcPath: string
  startSec: number
  endSec: number
  resolution: ResolutionOption
  quality: QualityOption
  cameraAngle: string     // FO | DL | Other
  club: string
  /** Active player (Swing Database folder); null = Guest. */
  player?: string | null
}

export interface ConvertProgress {
  jobId: string
  pct: number             // 0..1
  fps?: number            // encode speed
}

//  Probe 
function parseFrac(s: string | undefined): number {
  if (!s) return 0
  const [n, d] = s.split('/').map(Number)
  if (!d) return n || 0
  return d === 0 ? 0 : n / d
}

/**
 * The frame rate a recording REALLY has (Dec 2 2026): count the video packets
 * and divide by the time they span. Camera settings and MediaRecorder/WebM
 * headers often claim a nominal rate (or none at all); this is what arrived.
 * Null when it can't be measured (too few frames, unreadable file).
 */
export async function measureFps(filePath: string): Promise<number | null> {
  const args = ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', filePath]
  const out = await new Promise<string>((resolve, reject) => {
    execFile(ffprobePath(), args, { maxBuffer: 64 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      if (err) reject(new Error(`ffprobe failed: ${stderr || err.message}`))
      else resolve(stdout)
    })
  }).catch(() => '')
  const times = out.split(/\r?\n/).map((l) => parseFloat(l)).filter((t) => Number.isFinite(t))
  if (times.length < 10) return null
  let min = Infinity
  let max = -Infinity
  for (const t of times) { if (t < min) min = t; if (t > max) max = t }
  const span = max - min
  if (span <= 0) return null
  const fps = (times.length - 1) / span
  return fps > 1 && fps <= 480 ? Math.round(fps * 100) / 100 : null
}

export async function probe(filePath: string): Promise<ProbeResult> {
  const args = [
    '-v', 'error',
    '-print_format', 'json',
    '-show_format',
    '-show_streams',
    '-select_streams', 'v:0',
    filePath
  ]
  const json = await new Promise<string>((resolve, reject) => {
    execFile(ffprobePath(), args, { maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new Error(`ffprobe failed: ${stderr || err.message}`))
      else resolve(stdout)
    })
  })
  const info = JSON.parse(json)
  const v = info.streams?.[0]
  if (!v) throw new Error('No video stream found')

  // Rotation can live in stream tags (older) or side_data displaymatrix (newer)
  let rotation = 0
  const tagRot = parseInt(v.tags?.rotate ?? '0', 10)
  if (!Number.isNaN(tagRot)) rotation = tagRot
  const sd = (v.side_data_list ?? []).find((d: any) => typeof d.rotation === 'number')
  if (sd) rotation = sd.rotation
  rotation = ((Math.round(rotation) % 360) + 360) % 360

  const rotated = rotation === 90 || rotation === 270
  const w = Number(v.width) || 0
  const h = Number(v.height) || 0

  // Prefer avg_frame_rate (true average for VFR); fall back to r_frame_rate
  const fps = parseFrac(v.avg_frame_rate) || parseFrac(v.r_frame_rate) || 30
  const duration = Number(v.duration) || Number(info.format?.duration) || 0

  return {
    width: rotated ? h : w,
    height: rotated ? w : h,
    fps: Math.round(fps * 1000) / 1000,
    duration,
    codec: String(v.codec_name ?? ''),
    sizeBytes: Number(info.format?.size) || 0,
    rotation
  }
}

//  Convert 
const jobs = new Map<string, ChildProcess>()

const QUALITY: Record<QualityOption, { preset: string; crf: string }> = {
  fast:     { preset: 'veryfast', crf: '20' },
  balanced: { preset: 'medium',   crf: '18' },
  best:     { preset: 'slow',     crf: '16' }
}

/** Quick Import / Pro Library: fast encode, high quality (scrubbing first). */
export const QUICK_QUALITY = { preset: 'veryfast', crf: '18' }

export function scaleFilter(src: { width: number; height: number }, resolution: ResolutionOption): string {
  // Even dimensions are required by yuv420p; -2 rounds the free axis to even.
  if (resolution === 'original') return 'scale=trunc(iw/2)*2:trunc(ih/2)*2'
  const cap = resolution === '720' ? 720 : 1080
  const landscape = src.width >= src.height
  // Cap the SHORT side: 1080p landscape stays 1920x1080; portrait phone video
  // becomes 1080 wide rather than being squashed to 608x1080.
  return landscape
    ? `scale=-2:'min(ih,${cap})'`
    : `scale='min(iw,${cap})':-2`
}

export interface StudioEncodeOptions {
  srcPath: string
  outPath: string
  /** Trim start (seconds). Omit for the start of the file. */
  startSec?: number
  /** Trim length (seconds). Omit for the whole file. */
  durationSec?: number
  /** Total seconds being encoded, for progress. */
  totalSec: number
  fps: number
  vf: string
  preset: string
  crf: string
  onProgress?: (pct: number, encodeFps?: number) => void
  /** Called with the ffmpeg process as soon as it starts (for cancelling). */
  onSpawn?: (child: ChildProcess) => void
}

export type StudioEncodeResult = { ok: true } | { ok: false; error: string; cancelled?: boolean }

/**
 * Encode to the SaS studio format: H.264, every frame a keyframe, constant
 * frame rate, no audio, faststart. Removes a half-written file on failure.
 */
export function encodeStudio(o: StudioEncodeOptions): Promise<StudioEncodeResult> {
  const args = [
    '-hide_banner', '-nostats', '-y',
    ...(o.startSec !== undefined ? ['-ss', Math.max(0, o.startSec).toFixed(3)] : []),
    '-i', o.srcPath,
    ...(o.durationSec !== undefined ? ['-t', Math.max(0.05, o.durationSec).toFixed(3)] : []),
    '-an',
    '-vf', o.vf,
    '-fps_mode', 'cfr',
    '-r', String(o.fps > 0 && o.fps <= 480 ? o.fps : 30),
    '-c:v', 'libx264',
    '-preset', o.preset,
    '-crf', o.crf,
    // All-intra: every frame is a keyframe -> instant seeking anywhere
    '-g', '1', '-keyint_min', '1',
    '-x264-params', 'keyint=1:min-keyint=1:scenecut=0',
    '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart',
    '-progress', 'pipe:1',
    o.outPath
  ]

  return new Promise((resolve) => {
    let child: ChildProcess
    try {
      child = spawn(ffmpegPath(), args, { windowsHide: true })
    } catch (err) {
      resolve({ ok: false, error: `ffmpeg could not start: ${String(err)}` })
      return
    }
    o.onSpawn?.(child)

    let stderrTail = ''
    child.stderr?.on('data', (d) => {
      stderrTail = (stderrTail + d.toString()).slice(-4000)
    })

    // -progress writes key=value blocks; out_time_us tracks encoded position
    let buf = ''
    child.stdout?.on('data', (d) => {
      buf += d.toString()
      const lines = buf.split('\n')
      buf = lines.pop() ?? ''
      let outUs = -1
      let encFps: number | undefined
      for (const line of lines) {
        const [k, v] = line.trim().split('=')
        if (k === 'out_time_us' || k === 'out_time_ms') outUs = Number(v)
        else if (k === 'fps') encFps = Number(v)
      }
      if (outUs >= 0 && o.totalSec > 0) {
        o.onProgress?.(Math.max(0, Math.min(1, outUs / 1_000_000 / o.totalSec)), encFps)
      }
    })

    const cleanup = (): void => {
      try { if (existsSync(o.outPath)) unlinkSync(o.outPath) } catch { /* ignore */ }
    }
    child.on('error', (err) => { cleanup(); resolve({ ok: false, error: `ffmpeg could not start: ${err.message}` }) })
    child.on('close', (code, signal) => {
      if (signal === 'SIGTERM' || signal === 'SIGKILL') { cleanup(); resolve({ ok: false, error: 'cancelled', cancelled: true }) }
      else if (code === 0) resolve({ ok: true })
      else { cleanup(); resolve({ ok: false, error: `ffmpeg exited with code ${code}\n${stderrTail.split('\n').slice(-6).join('\n')}` }) }
    })
  })
}

/** "Tiger Woods - FO - Driver.mov" → FO. Quick Import has no angle picker, so guess from the name. */
function angleFromName(fileName: string): string {
  const m = fileName.match(/(?:^|[^A-Za-z])(FO|DL)(?:[^A-Za-z]|$)/i)
  return m ? m[1].toUpperCase() : ''
}

/** "Tiger - FO - 7 Iron.mov" → 7i, so a named clip lands tagged (7i-FO-01.mp4) */
function clubFromName(fileName: string): string {
  return clubFromText(fileName)
}

function newJobId(): string {
  return `job-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export function registerConvertHandlers(win: BrowserWindow): void {
  const sendProgress = (jobId: string, pct: number, encFps?: number): void => {
    if (win.isDestroyed()) return
    const msg: ConvertProgress = { jobId, pct, fps: encFps }
    win.webContents.send('convert:progress', msg)
  }

  ipcMain.handle('convert:probe', async (_e, filePath: string) => probe(filePath))

  // Trim & Import (the Import screen)
  ipcMain.handle('convert:start', async (_e, req: ConvertRequest) => {
    const src = await probe(req.srcPath)
    const start = Math.max(0, Math.min(req.startSec, src.duration))
    const end = Math.max(start + 0.05, Math.min(req.endSec, src.duration || req.endSec))
    const clipDuration = end - start
    const q = QUALITY[req.quality] ?? QUALITY.balanced
    const outPath = importPath(req.player ?? null, req.cameraAngle, req.club)
    const jobId = newJobId()

    const result = await encodeStudio({
      srcPath: req.srcPath,
      outPath,
      startSec: start,
      durationSec: clipDuration,
      totalSec: clipDuration,
      fps: src.fps,
      vf: scaleFilter(src, req.resolution),
      preset: q.preset,
      crf: q.crf,
      onSpawn: (child) => jobs.set(jobId, child),
      onProgress: (pct, encFps) => sendProgress(jobId, pct, encFps)
    })
    jobs.delete(jobId)
    if (!result.ok) return { jobId, ok: false, error: result.error }

    const out = await probe(outPath).catch(() => null)
    const fps = out?.fps ?? src.fps
    const duration = out?.duration ?? clipDuration
    void recordSwing(outPath, {
      kind: 'import',
      player: req.player ?? null,
      angle: req.cameraAngle,
      club: req.club,
      originalName: req.srcPath.split(/[\\/]/).pop(),
      duration,
      fps
    })
    return {
      jobId,
      ok: true,
      clip: {
        id: `import-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        name: outPath.split(/[\\/]/).pop()!,
        filePath: outPath,
        duration,
        fps,
        frameCount: Math.round(duration * fps),
        thumbnailPath: null,
        recordedAt: new Date().toISOString(),
        cameraLabel: 'Imported',
        cameraAngle: req.cameraAngle,
        club: req.club,
        tags: [],
        annotations: []
      }
    }
  })

  // Quick Import: the whole clip, 1080p max, straight into today's folder
  ipcMain.handle('convert:quick', async (_e, srcPath: string, player?: string | null) => {
    const jobId = newJobId()
    let src: ProbeResult
    try {
      src = await probe(srcPath)
    } catch (err) {
      return { jobId, ok: false, error: `Couldn't read that video. ${err instanceof Error ? err.message : String(err)}` }
    }
    const fromPhone = isPhoneInboxFile(srcPath)
    const rawName = srcPath.split(/[\\/]/).pop() ?? ''
    const sourceName = fromPhone ? phoneOriginalName(rawName) : rawName
    const angle = angleFromName(sourceName)
    const club = clubFromName(sourceName)
    const outPath = importPath(player ?? null, angle, club)

    const result = await encodeStudio({
      srcPath,
      outPath,
      totalSec: src.duration,
      fps: src.fps,
      vf: scaleFilter(src, '1080'),
      preset: QUICK_QUALITY.preset,
      crf: QUICK_QUALITY.crf,
      onSpawn: (child) => jobs.set(jobId, child),
      onProgress: (pct, encFps) => sendProgress(jobId, pct, encFps)
    })
    jobs.delete(jobId)
    if (!result.ok) return { jobId, ok: false, error: result.error }
    // A video sent from the phone was only parked in the inbox: remove it (and its
    // golfer note) now it's imported. Failed imports stay for the next launch (D23).
    if (fromPhone && existsSync(outPath)) finishPhoneInboxFile(srcPath)

    const out = await probe(outPath).catch(() => null)
    const fps = out?.fps ?? src.fps
    const duration = out?.duration ?? src.duration
    void recordSwing(outPath, {
      kind: 'import',
      player: player ?? null,
      angle,
      club,
      originalName: sourceName,
      duration,
      fps
    })
    return {
      jobId,
      ok: true,
      clip: {
        id: `import-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        name: outPath.split(/[\\/]/).pop()!,
        filePath: outPath,
        duration,
        fps,
        frameCount: Math.round(duration * fps),
        thumbnailPath: null,
        recordedAt: new Date().toISOString(),
        cameraLabel: 'Imported',
        cameraAngle: angle,
        club: '',
        tags: [],
        annotations: []
      }
    }
  })

  // Note: the jobId is only known to the renderer once convert:start resolves,
  // so cancel targets "the newest running job" when no id matches.
  ipcMain.handle('convert:cancel', (_e, jobId?: string) => {
    const child = (jobId && jobs.get(jobId)) || Array.from(jobs.values()).pop()
    if (!child) return false
    child.kill('SIGTERM')
    return true
  })
}
