/**
 * Read the sim screen (Dec 1 2026): watches the screen GSPro / Trackman is on
 * and reads the data tiles after each shot with Windows' built-in OCR.
 *
 * Every second (every 0.3 s for 15 s after a strike is heard on Capture;
 * never while a Buffered swing is being saved — cameras and capture come
 * first, CLAUDE.md):
 *   1. grab a SMALL picture of the sim's screen only (Dec 3 2026: it used to
 *      grab every screen at full size every second, and upscaled a 1080p
 *      screen to 4K when a 4K screen was also connected). The picture never
 *      includes the mouse pointer,
 *   2. compare a tiny copy of the tile areas with last time — nothing changed
 *      = nothing to do (no OCR, almost no CPU). Only the tile areas count, so
 *      the sim's camera view or aim moving doesn't matter,
 *   3. once the tiles changed AND then held still ~1.8 s (GSPro counts
 *      its numbers up), OCR just those areas, upscaled up to 3× and turned
 *      black and white (Dec 3 2026: coloured Trackman text lost its decimal
 *      points and minus signs). If a number still can't be real, the colour
 *      picture is read too and the better reading kept,
 *      (the full-size picture is grabbed only now),
 *   4. read them (src/shared/screenTiles.ts). Different numbers from last
 *      time = a new shot → Scorecard. Wrong/missing tiles → issue popup.
 *
 * Popup rules (Brendan, Dec 3 2026): nothing pops up until the tiles have
 * shown NEW numbers since reading started (numbers already on the screen
 * don't count), each warning pops up once per app run, and one shows at a
 * time. "Check tiles now" in Settings always reports.
 *
 * Tile areas: learned from where the labels were actually found (saved per
 * sim AND screen size in <userData>/screen-scan.json, e.g. "gspro@3840x2160";
 * the sim's plain entry is the fallback), or the sim's usual places
 * (simLayouts.ts) until then. If the usual places show nothing, the whole
 * screen is read once (at most every 20 s) to find the tiles again.
 * Never opens a camera and never touches capture buffers.
 */
import { BrowserWindow, desktopCapturer, nativeImage, screen, type NativeImage } from 'electron'
import { readFileSync, writeFileSync, mkdirSync, readdirSync, unlink } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import {
  readScreen, checkReading, readingKey, regionsFromTiles, layoutRegions, scanSim, oddTiles, blackAndWhite, DecimalMemory,
  type Box, type OcrLine, type ScanIssue, type ScreenRead
} from '../../../shared/screenTiles'
import type { LaunchMonitorConfig } from '../../../shared/launchMonitor'
import type { ConnectorHost } from './host'
import { WindowsOcr } from './ocr'

type Cfg = LaunchMonitorConfig['screen']

const POLL_MS = 1000
/** After a strike is heard (Capture), look this often… */
const FAST_POLL_MS = 300
/** …for this long */
const FAST_FOR_MS = 15000
/** Tiles must hold still this long after changing before they're read (GSPro counts its numbers up) */
const STILL_MS = 1800
/** Width of the small picture used to spot changes */
const SMALL_WIDTH = 960
const FIND_EVERY_MS = 20000
const CHANGE_THRESHOLD = 3 // mean grey-level difference (0–255) of the tiny copy

export interface ScanDisplay { id: string; label: string; primary: boolean; width: number; height: number; thumb?: string }

export interface ScanCheck {
  ok: boolean
  displayId?: string
  display?: string
  issue: ScanIssue | null
  /** What each tile read as, for Settings */
  tiles: Array<{ label: string; raw: string; value?: number; key: string }>
  regions: Box[]
  error?: string
}

interface Learned { displayId?: string; regions: Record<string, Box[]> }

export class ScreenScanner {
  private cfg: Cfg | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private ocr = new WindowsOcr()
  private learnedPath: string
  private learned: Learned = { regions: {} }
  private lastPrint: number[] | null = null
  private changed = false
  /** When the tiles last changed */
  private changedAt = 0
  /** Look fast until then (a strike was heard) */
  private fastUntil = 0
  /** A look is running (hint() must not start a second loop) */
  private ticking = false
  /** New numbers have been read since reading started: popups allowed from now on */
  private armed = false
  /** The tiles as first read this run (what was already on screen) */
  private firstSig: string | null = null
  /** Warnings already shown this app run (each shows once) */
  private shown = new Set<string>()
  private lastKey: string | null = null
  private lastFind = 0
  private reading = false
  private shots = 0
  private issueSig = ''
  /** A problem seen on a shot read waits here until it shows again on the next read (Dec 3 2026) */
  private pendingSig = ''
  private pendingCount = 0
  /** Sendaswing's own window is in front of the tile areas (Dec 3 2026) */
  private covered: 'mini' | 'app' | null = null
  /** Sim tiles have been seen this run. Until then "no sim on screen" problems only show in Settings, no popup (Dec 2 2026: screen reading is on by default, so a PC with no sim open must stay quiet). */
  private seenTiles = false
  private dir = join(tmpdir(), 'sendaswing-scan')
  private fileSeq = 0
  /** Decimal places each tile shows, learned from readings that kept their point */
  private decimals = new DecimalMemory()

  constructor(
    private host: ConnectorHost,
    userData: string,
    private busy: () => boolean,
    private onIssue: (issue: ScanIssue | null) => void
  ) {
    this.learnedPath = join(userData, 'screen-scan.json')
    try { this.learned = { regions: {}, ...JSON.parse(readFileSync(this.learnedPath, 'utf8')) } } catch { /* first time */ }
    mkdirSync(this.dir, { recursive: true })
    // Leftover pictures from earlier runs (ones Windows still held when we tried to delete them)
    try { for (const f of readdirSync(this.dir)) if (/^area-.*\.png$/.test(f)) unlink(join(this.dir, f), () => {}) } catch { /* ignore */ }
  }

  async start(cfg: Cfg): Promise<void> {
    this.stop()
    this.cfg = { ...cfg }
    this.host.status('screen', { state: 'listening', detail: 'Starting Windows text reading…', shots: this.shots })
    const r = await this.ocr.start()
    if (!this.cfg) return
    if (!r.ok) {
      this.host.status('screen', { state: 'error', detail: r.error === 'no-ocr' ? 'Windows text reading (OCR) for English isn\'t installed' : `Text reading didn't start: ${r.error}` })
      this.raise(noOcrIssue(r.error))
      return
    }
    this.lastKey = null // whatever is on screen now is an old shot
    this.lastPrint = null
    this.changed = true
    this.changedAt = 0
    this.armed = false
    this.firstSig = null
    this.loop()
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    if (this.cfg) this.raise(null)
    this.cfg = null
    this.host.status('screen', { state: 'off', detail: 'Off' })
  }

  /** App closing */
  dispose(): void {
    this.stop()
    this.ocr.stop()
  }

  /** A strike was just heard on Capture: the shot's numbers are coming, look fast for a bit. */
  hint(): void {
    if (!this.cfg) return
    this.fastUntil = Date.now() + FAST_FOR_MS
    // Waiting for the next look: look now. Mid-look: the next wait is already short
    if (this.timer && !this.ticking) {
      clearTimeout(this.timer)
      this.loop(0)
    }
  }

  private loop(delay = Date.now() < this.fastUntil ? FAST_POLL_MS : POLL_MS): void {
    this.timer = setTimeout(async () => {
      if (!this.cfg) return
      this.ticking = true
      try { await this.tick() } catch (err) { this.host.log('[scan] tick failed', err) } finally { this.ticking = false }
      if (this.cfg) this.loop()
    }, delay)
  }

  private save(): void {
    try { writeFileSync(this.learnedPath, JSON.stringify(this.learned, null, 2)) } catch { /* not critical */ }
  }

  // ── Screens ──

  static displays(): ScanDisplay[] {
    const primary = screen.getPrimaryDisplay().id
    return screen.getAllDisplays().map((d, i) => ({
      id: String(d.id),
      label: `Screen ${i + 1}${d.id === primary ? ' (main)' : ''} · ${Math.round(d.size.width * d.scaleFactor)}×${Math.round(d.size.height * d.scaleFactor)}`,
      primary: d.id === primary,
      width: Math.round(d.size.width * d.scaleFactor),
      height: Math.round(d.size.height * d.scaleFactor)
    }))
  }

  /** Small pictures of each screen for the Settings picker. */
  static async displaysWithThumbs(): Promise<ScanDisplay[]> {
    const list = ScreenScanner.displays()
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 320, height: 180 } })
      for (const d of list) {
        const s = sources.find((x) => x.display_id === d.id)
        if (s && !s.thumbnail.isEmpty()) d.thumb = s.thumbnail.toDataURL()
      }
    } catch { /* thumbnails are optional */ }
    return list
  }

  /**
   * Picture of one screen at its own size (or `small`: SMALL_WIDTH wide, for
   * spotting changes). With id '' every screen is taken, each at its own size.
   * Dec 3 2026: one size for all used to upscale a 1080p sim screen to 4K when
   * a 4K screen was connected too: slow, blurry, and too big for Windows' OCR
   * (so the tiles couldn't be found on the whole screen).
   */
  private async grab(displayId: string, small = false): Promise<Array<{ id: string; img: NativeImage }>> {
    const list = ScreenScanner.displays()
    if (!displayId) {
      const all: Array<{ id: string; img: NativeImage }> = []
      for (const d of list) all.push(...(await this.grab(d.id, small)))
      return all
    }
    const d = list.find((x) => x.id === displayId)
    if (!d) return []
    const k = small ? Math.min(1, SMALL_WIDTH / d.width) : 1
    const width = Math.max(1, Math.round(d.width * k))
    const height = Math.max(1, Math.round(d.height * k))
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width, height } })
    return sources
      .filter((s) => (displayId ? s.display_id === displayId : true) && !s.thumbnail.isEmpty())
      .map((s) => ({ id: s.display_id, img: s.thumbnail }))
  }

  /** Tile areas for this sim on a screen this size: learned for this size → learned for the sim → the sim's usual places. */
  private watchRegions(size?: { width: number; height: number }): Box[] {
    const sim = this.cfg?.sim ?? 'gspro'
    const sized = size ? this.learned.regions[regionKey(sim, size.width, size.height)] : undefined
    if (sized?.length) return sized
    return this.learned.regions[sim]?.length ? this.learned.regions[sim] : layoutRegions(scanSim(sim))
  }

  /** Remember where the tiles were (for this screen size, and as the sim's default). */
  private learn(sim: string, boxes: Box[], width: number, height: number): void {
    const regions = regionsFromTiles(boxes, width, height)
    this.learned.regions[sim] = regions
    this.learned.regions[regionKey(sim, width, height)] = regions
    this.save()
  }

  // ── Change detection ──

  /** Tiny grey copy of the watched areas, to see if anything changed. */
  private fingerprint(img: NativeImage, regions: Box[]): number[] {
    const { width, height } = img.getSize()
    const out: number[] = []
    for (const r of regions) {
      const rect = toRect(r, width, height)
      if (rect.width < 4 || rect.height < 4) continue
      const small = img.crop(rect).resize({ width: 48, height: Math.max(8, Math.round((48 * rect.height) / rect.width)), quality: 'good' })
      const px = small.toBitmap() // BGRA
      for (let i = 0; i < px.length; i += 4) out.push((px[i] + px[i + 1] + px[i + 2]) / 3)
    }
    return out
  }

  // ── Reading ──

  /** OCR some areas of a screen picture; words come back in screen pixels. */
  private async ocrAreas(img: NativeImage, regions: Box[], bw = true): Promise<{ lines: OcrLine[]; error?: string }> {
    const { width, height } = img.getSize()
    const max = this.ocr.info.max ?? 2600
    const lines: OcrLine[] = []
    let i = 0
    for (const r of regions) {
      const rect = toRect(r, width, height)
      if (rect.width < 8 || rect.height < 8) continue
      // Small text reads much better bigger; stay under the OCR's size limit.
      // Dec 3 2026: a whole 4K screen is bigger than that limit, so it's made
      // smaller (it used to be sent as is, and Windows' OCR read nothing)
      const scale = Math.min(3, max / rect.width, max / rect.height)
      let crop = img.crop(rect)
      if (scale > 1.05 || scale < 1) crop = crop.resize({ width: Math.round(rect.width * scale), height: Math.round(rect.height * scale), quality: 'best' })
      if (bw) {
        const size = crop.getSize()
        crop = nativeImage.createFromBitmap(Buffer.from(blackAndWhite(crop.toBitmap(), size.width, size.height)), size)
      }
      // A new name every time (Dec 1, BEEF): Windows can still hold the last
      // picture open (OCR, Defender scanning it) and rewriting the same name
      // threw "UNKNOWN: unknown error, open area-0.png" and dropped the look.
      const file = join(this.dir, `area-${Date.now()}-${this.fileSeq++}-${i++}.png`)
      try { writeFileSync(file, crop.toPNG()) } catch (err) {
        return { lines, error: `Could not save the screen picture: ${(err as Error).message}` }
      }
      const res = await this.ocr.read(file)
      unlink(file, () => { /* still held open: the next clean-up gets it */ })
      if (!res.ok) return { lines, error: res.error }
      for (const l of res.lines ?? []) {
        lines.push({ words: l.words.map((w) => ({ t: w.t, x: rect.x + w.x / scale, y: rect.y + w.y / scale, w: w.w / scale, h: w.h / scale })) })
      }
    }
    return { lines }
  }

  private read(lines: OcrLine[]): ScreenRead {
    const sim = scanSim(this.cfg?.sim ?? 'gspro')
    return readScreen(lines, { value: sim.value, metric: this.cfg?.metric, decimals: this.decimals.formats() })
  }

  /** Find the tiles on the whole screen and remember where they are. */
  private async find(img: NativeImage): Promise<ScreenRead | null> {
    this.lastFind = Date.now()
    const res = await this.ocrAreas(img, [{ x: 0, y: 0, w: 1, h: 1 }])
    if (res.error) return null
    const read = this.read(res.lines)
    if (read.tiles.length >= 2) {
      const { width, height } = img.getSize()
      this.learn(this.cfg?.sim ?? 'gspro', read.tiles.map((t) => t.box), width, height)
      this.lastPrint = null
    }
    return read
  }

  /**
   * Problems found while reading shots (Dec 3 2026, Brendan: the popup came up
   * every time he opened the Scorecard tab). One odd look — a menu, a replay,
   * a window passing over the tiles — isn't a problem: the same problem has to
   * show on two reads in a row before the popup opens. Clearing is immediate.
   * "Check tiles now" in Settings still raises straight away (raise()).
   */
  private raiseSteady(issue: ScanIssue | null): void {
    if (!issue) {
      this.pendingSig = ''
      this.pendingCount = 0
      this.raise(null)
      return
    }
    const sig = sigOf(issue)
    this.pendingCount = sig === this.pendingSig ? this.pendingCount + 1 : 1
    this.pendingSig = sig
    if (this.pendingCount >= 2) this.raise(issue)
  }

  /**
   * Is one of Sendaswing's own windows in front of the sim's tile areas? Then
   * the screen grab would read Sendaswing (e.g. the Scorecard tab) instead of
   * the sim. Counts a window that has focus (it's in front) or is set to stay
   * on top; one behind GSPro doesn't matter. Covering 10% of any tile area
   * is enough to pause.
   */
  private coveredByUs(displayId: string, regions: Box[]): 'mini' | 'app' | null {
    const d = screen.getAllDisplays().find((x) => String(x.id) === displayId)
    if (!d) return null
    const db = d.bounds
    const wins = BrowserWindow.getAllWindows().filter(
      (w) => !w.isDestroyed() && w.isVisible() && !w.isMinimized() && (w.isFocused() || w.isAlwaysOnTop())
    )
    for (const w of wins) {
      const b = w.getBounds()
      for (const r of regions) {
        const rx = db.x + r.x * db.width
        const ry = db.y + r.y * db.height
        const rw = r.w * db.width
        const rh = r.h * db.height
        const ix = Math.max(0, Math.min(rx + rw, b.x + b.width) - Math.max(rx, b.x))
        const iy = Math.max(0, Math.min(ry + rh, b.y + b.height) - Math.max(ry, b.y))
        // The Scorecard mini window (title set in renderer scorecard/mini/miniWindow.tsx) shows its own warning
        if (ix * iy > 0.1 * rw * rh) return w.getTitle() === 'SaS Scorecard' ? 'mini' : 'app'
      }
    }
    return null
  }

  /**
   * Send a problem to the popup (or null = fixed). Unless the golfer asked
   * (`asked`, "Check tiles now"): quiet until new numbers have been read
   * (except Windows' text reading missing: nothing can work without it), and
   * each problem only once per app run.
   */
  private raise(issue: ScanIssue | null, asked = false): void {
    if (issue && !asked) {
      if (!this.armed && issue.kind !== 'no-ocr') return
      if (this.shown.has(sigOf(issue))) return
    }
    const sig = issue ? sigOf(issue) : ''
    if (issue) this.shown.add(sig)
    if (sig === this.issueSig) return
    this.issueSig = sig
    this.onIssue(issue)
  }

  private displayId(): string {
    return this.cfg?.displayId || this.learned.displayId || ''
  }

  /** A screen's size in real pixels (what the full picture is) */
  private displaySize(id: string): { width: number; height: number } | undefined {
    const d = ScreenScanner.displays().find((x) => x.id === id)
    return d ? { width: d.width, height: d.height } : undefined
  }

  private async tick(): Promise<void> {
    if (!this.cfg || this.reading || this.busy()) return
    let displayId = this.displayId()
    if (!displayId) {
      // Not picked yet: look at every screen (full read, so not every second)
      if (Date.now() - this.lastFind < FIND_EVERY_MS) return
      this.lastFind = Date.now()
      const r = await this.check()
      displayId = r.displayId ?? ''
      if (!displayId) return
    }
    const size = this.displaySize(displayId)
    const regions = this.watchRegions(size)
    // Sendaswing is in front of the sim: wait, read again fresh once it's out of the way
    // (the same numbers aren't a new shot; a shot hit meanwhile is picked up then)
    const cover = this.coveredByUs(displayId, regions)
    if (cover) {
      if (this.covered !== cover) {
        this.covered = cover
        this.host.status('screen', {
          state: 'listening',
          detail: cover === 'mini' ? 'Paused: the Scorecard mini window is over the sim\'s numbers' : 'Paused: Sendaswing is in front of the sim\'s numbers',
          shots: this.shots
        })
      }
      this.lastPrint = null
      return
    }
    if (this.covered) this.host.status('screen', { state: 'listening', detail: 'Watching the sim for the next shot', shots: this.shots })
    this.covered = null
    // Small picture to spot changes; the full-size one only when it's time to read
    const smallShot = (await this.grab(displayId, true))[0]
    if (!smallShot) {
      this.host.status('screen', { state: 'error', detail: 'The screen picked for the sim isn\'t connected' })
      this.raise(noScreenIssue())
      return
    }
    const print = this.fingerprint(smallShot.img, regions)
    if (print.length && Math.max(...print) < 6) {
      this.raise(blankIssue())
      return
    }
    if (this.lastPrint && this.lastPrint.length === print.length) {
      let diff = 0
      for (let i = 0; i < print.length; i++) diff += Math.abs(print[i] - this.lastPrint[i])
      if (diff / print.length > CHANGE_THRESHOLD) { this.changed = true; this.changedAt = Date.now() }
    } else {
      this.changed = true
      this.changedAt = Date.now()
    }
    this.lastPrint = print
    // Wait until the numbers stop moving, then read once
    if (!this.changed || Date.now() - this.changedAt < STILL_MS) return
    this.changed = false
    const shot = (await this.grab(displayId))[0]
    if (!shot) { this.changed = true; return }

    this.reading = true
    try {
      const res = await this.ocrAreas(shot.img, regions)
      if (res.error) {
        this.host.status('screen', { state: 'error', detail: `Text reading failed: ${res.error}` })
        this.changed = true // try this shot again on the next look instead of losing it
        return
      }
      let read = this.read(res.lines)
      // Read twice: a number that can't be real → read the colour picture too, keep the better one
      if (oddTiles(read).length) {
        const color = await this.ocrAreas(shot.img, regions, false)
        if (!color.error) {
          const read2 = this.read(color.lines)
          if (read2.tiles.length >= read.tiles.length && oddTiles(read2).length < oddTiles(read).length) read = read2
        }
      }
      // Tiles not where we thought: read the whole screen to find them
      if (read.tiles.length < 2 && Date.now() - this.lastFind > FIND_EVERY_MS) read = (await this.find(shot.img)) ?? read
      this.handle(read)
    } finally {
      this.reading = false
    }
  }

  private handle(read: ScreenRead): void {
    if (read.tiles.length >= 2) this.seenTiles = true
    // Popups wait for NEW numbers: the first reading is whatever was already on the screen
    if (!this.armed) {
      const sig = read.tiles.map((t) => `${t.key}=${t.raw}`).sort().join('|')
      if (this.firstSig === null) this.firstSig = sig
      else if (read.tiles.length >= 2 && sig !== this.firstSig) this.armed = true
    }
    if (!oddTiles(read).length) this.decimals.observe(read)
    const sim = scanSim(this.cfg?.sim ?? 'gspro')
    const issue = checkReading(read, sim.id, { metric: this.cfg?.metric })
    this.raiseSteady(issue)
    const seen = read.tiles.length
    if (issue?.severity === 'stop') {
      this.host.status('screen', { state: 'error', detail: issue.title + (seen ? ` (seeing ${seen} tiles)` : ''), shots: this.shots })
      return
    }
    this.host.status('screen', { state: 'connected', detail: `Reading ${sim.name}: ${seen} tiles`, shots: this.shots })
    if (read.metrics.ballSpeed === undefined) return // "---": no shot yet
    const key = readingKey(read.metrics)
    if (this.lastKey === null) { this.lastKey = key; return } // was on screen before we started
    if (key === this.lastKey) return
    this.lastKey = key
    this.shots++
    const at = new Date().toISOString()
    this.host.shot({
      connector: 'screen',
      device: `Screen: ${sim.name}`,
      club: '',
      metrics: read.metrics,
      extra: { ...read.extra },
      at
    })
    this.host.status('screen', { shots: this.shots, lastShotAt: at })
  }

  /**
   * "Check tiles now" (Settings, popup): read the whole screen right now and
   * say what's there. With no screen picked, tries every screen and keeps the
   * one with tiles.
   */
  async check(cfgOverride?: Cfg): Promise<ScanCheck> {
    const cfg = cfgOverride ?? this.cfg
    // Settings / the popup pass their settings in: the golfer asked, so always report
    const asked = cfgOverride !== undefined
    if (!cfg) return { ok: false, issue: null, tiles: [], regions: [], error: 'Screen reading is off' }
    const prevCfg = this.cfg
    this.cfg = { ...cfg }
    try {
      const r = await this.ocr.start()
      if (!r.ok) {
        const issue = noOcrIssue(r.error)
        this.raise(issue, asked)
        return { ok: false, issue, tiles: [], regions: [], error: r.error }
      }
      const wanted = cfg.displayId || this.learned.displayId || ''
      const shots = await this.grab(wanted)
      if (!shots.length) {
        const issue = noScreenIssue()
        this.raise(issue, asked)
        return { ok: false, issue, tiles: [], regions: [] }
      }
      let best: { id: string; img: NativeImage; read: ScreenRead } | null = null
      for (const s of shots) {
        const res = await this.ocrAreas(s.img, [{ x: 0, y: 0, w: 1, h: 1 }])
        if (res.error) return { ok: false, issue: null, tiles: [], regions: [], error: res.error }
        const read = this.read(res.lines)
        if (!best || read.tiles.length > best.read.tiles.length) best = { ...s, read }
      }
      const b = best!
      const { width, height } = b.img.getSize()
      if (b.read.tiles.length >= 2) {
        this.seenTiles = true
        if (!cfg.displayId) this.learned.displayId = b.id
        this.learn(cfg.sim, b.read.tiles.map((t) => t.box), width, height)
        this.lastPrint = null
      }
      const blank = Math.max(...this.fingerprint(b.img, [{ x: 0, y: 0, w: 1, h: 1 }])) < 6
      const issue = blank ? blankIssue() : checkReading(b.read, cfg.sim, { metric: cfg.metric })
      if (prevCfg) {
        this.raise(issue, asked)
        // Numbers on screen right now are not a new shot
        if (b.read.metrics.ballSpeed !== undefined) this.lastKey = readingKey(b.read.metrics)
      }
      const disp = ScreenScanner.displays().find((d) => d.id === b.id)
      return {
        ok: true,
        displayId: b.id,
        display: disp?.label,
        issue,
        tiles: b.read.tiles.map((t) => ({ label: t.label, raw: t.raw, value: t.value, key: t.key })),
        regions: this.learned.regions[regionKey(cfg.sim, width, height)] ?? this.learned.regions[cfg.sim] ?? []
      }
    } finally {
      this.cfg = prevCfg
    }
  }
}

/** Learned tile areas for one sim on one screen size */
function regionKey(sim: string, width: number, height: number): string {
  return `${sim}@${width}x${height}`
}

/** Same problem = same signature (matches issueSig in renderer launchMonitorStore). */
function sigOf(i: ScanIssue): string {
  return `${i.kind}|${i.severity}|${i.needed.join(',')}|${i.odd.join(',')}`
}

function toRect(r: Box, width: number, height: number): { x: number; y: number; width: number; height: number } {
  const x = Math.max(0, Math.round(r.x * width))
  const y = Math.max(0, Math.round(r.y * height))
  return { x, y, width: Math.max(1, Math.min(width - x, Math.round(r.w * width))), height: Math.max(1, Math.min(height - y, Math.round(r.h * height))) }
}

function noOcrIssue(error?: string): ScanIssue {
  return {
    kind: 'no-ocr', severity: 'stop',
    title: 'Windows text reading isn\'t installed',
    message: error && error !== 'no-ocr'
      ? `Sendaswing reads the sim screen with Windows' built-in text reading (OCR), but it didn't start: ${error}`
      : 'Sendaswing reads the sim screen with Windows\' built-in text reading (OCR), and the English version isn\'t on this PC.',
    seeing: [], needed: [], odd: [],
    steps: [
      'Windows Settings → Time & language → Language & region → English (United States) → ⋯ → Language options.',
      'Under "Optical character recognition" (or "Basic typing"), click Download.',
      'Or, in PowerShell as administrator: Get-WindowsCapability -Online -Name "Language.OCR*en-US*" | Add-WindowsCapability -Online',
      'Then restart Sendaswing.'
    ]
  }
}

function noScreenIssue(): ScanIssue {
  return {
    kind: 'no-screen', severity: 'stop',
    title: 'Can\'t find the sim\'s screen',
    message: 'The screen picked for the simulator isn\'t connected (projector off or unplugged?).',
    seeing: [], needed: [], odd: [],
    steps: ['Turn the projector / screen on, or pick another screen in Settings → Launch Monitors → Read the sim screen.', 'Then press Check again.']
  }
}

function blankIssue(): ScanIssue {
  return {
    kind: 'blank', severity: 'stop',
    title: 'The sim\'s screen looks black',
    message: 'Sendaswing gets a black picture from that screen. Some games block screen capture in "exclusive" full screen.',
    seeing: [], needed: [], odd: [],
    steps: [
      'In the sim\'s display settings, choose Borderless / Windowed full screen instead of Exclusive full screen.',
      'Make sure the screen isn\'t asleep, and that the right screen is picked in Settings.',
      'Then press Check again.'
    ]
  }
}
