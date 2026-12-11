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
 * Which sim, and where (Dec 4 2026, Brendan: "don't assume GSPro"): on the
 * first look of every run the WHOLE screen is read once and compared with
 * the screens Sendaswing knows (identifySim in screenTiles.ts: where the
 * tiles sit, their names, number above or below the label). What was found
 * and exactly where the tiles were is saved per screen in
 * <userData>/screen-scan.json (`detected`, plus a short `history`) and
 * written to main.log, so the next run starts reading straight away from
 * the same place. A confident match beats the sim picked in Settings (the
 * mismatch is logged); a sim nobody measured is read with the tiles found.
 * Tile areas are kept per sim AND screen size ("gspro@3840x2160"). If the
 * tiles stop showing up, the whole screen is read again (at most every 20 s).
 * Nothing is guessed from the "usual places" any more.
 * Never opens a camera and never touches capture buffers.
 *
 * The club (Dec 4 2026, Brendan): EXTRA, never required — a sim that doesn't
 * show the club is fine and nothing pops up about it. On a new shot the
 * scanner looks for a club name in what it already read, then in the small
 * area where it last saw the club. With no such area yet, it searches the
 * whole screen once the shot is already sent (at most once a minute, a few
 * times per run) and remembers where the club was for the next shots
 * (screen-scan.json, clubRegions). The club travels with the shot as
 * `simClub`, a suggestion only: the renderer asks "Switch to 7i?" when no
 * club is picked in Sendaswing (launchMonitorStore).
 */
import { BrowserWindow, desktopCapturer, nativeImage, screen, type NativeImage } from 'electron'
import { readFileSync, writeFileSync, mkdirSync, readdirSync, unlink } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import {
  readScreen, checkReading, readingKey, sameShot, screenShotMetrics, SAME_SHOT_MS, regionsFromTiles, scanSim, oddTiles, blackAndWhite, DecimalMemory,
  findClubText, clubRegion, identifySim, SIM_MATCH_MIN,
  type SimIdentity, type Box, type OcrLine, type ScanIssue, type ScreenRead, type ScreenClub
} from '../../../shared/screenTiles'
import type { LaunchMonitorConfig, LmMetrics } from '../../../shared/launchMonitor'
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
/** Whole-screen club searches: at most this often… */
const CLUB_SEARCH_EVERY_MS = 60000
/** …and this many times per run while no club has been seen (a sim that never shows it costs nothing after) */
const CLUB_SEARCH_MAX = 5
/** The remembered club area read nothing this many shots in a row: forget it, search again */
const CLUB_MISSES_MAX = 3

export interface ScanDisplay {
  id: string; label: string; primary: boolean; width: number; height: number; thumb?: string
  /** 'window' = one app window (id "win:<title>"), read even when other windows cover it (Dec 5 2026) */
  kind?: 'screen' | 'window'
}

/**
 * Read a window (Dec 5 2026, Brendan: "read a window might be way better"): instead of a whole
 * screen, one app's window, picked by its title, e.g. GSPro's launch-monitor connector. Windows
 * lets an app picture a window even when other windows are on top of it (not when it's
 * minimized), so the connector can sit behind GSPro. The window is treated like a screen with
 * id "win:<title>": the same tile finding, learned areas (fractions of the window) and reading.
 */
const WIN_PREFIX = 'win:'
const isWindowId = (id: string): boolean => id.startsWith(WIN_PREFIX)
/** Windows worth offering: sims, launch-monitor connectors and their data windows */
const SIM_WINDOW_RE = /gspro|foresight|bushnell|connect add on|trackman|\btps\b|uneekor|\bfsx\b|e6 connect|awesome golf|creative golf|garmin|mlm2pro|rapsodo|skytrak|launch monitor|golf/i
/** Largest side of a full window picture (a 920 px connector comes back ~2×: easier to read) */
const WINDOW_FULL_PX = 1920


export interface ScanCheck {
  ok: boolean
  displayId?: string
  display?: string
  issue: ScanIssue | null
  /** What each tile read as, for Settings */
  tiles: Array<{ label: string; raw: string; value?: number; key: string }>
  regions: Box[]
  /** Club seen on the screen (extra, may be missing) */
  club?: string
  /** Which sim the screen looked like ("GSPro — Practice range …", or "Unknown sim") */
  found?: string
  error?: string
}

/** What a whole-screen read found: which sim, and exactly where its tiles were (Dec 4 2026) */
interface Detected {
  /** SIM_LAYOUTS id it matched, null = a sim Sendaswing has no layout for */
  layoutId: string | null
  /** "GSPro", "Trackman TPS" … or "Unknown sim" */
  sim: string
  /** "GSPro — Practice range …" */
  name: string
  /** Reading rules used (SCAN_SIMS id) */
  scanSim: string
  /** Number above its label (GSPro) or below (Trackman) */
  value: 'above' | 'below'
  /** Labels at the left edge of wide boxes (GSPro connector window, Dec 5 2026) */
  leftLabels?: boolean
  /** How sure (0–1) */
  score: number
  /** Where the tiles were, fractions of the screen */
  regions: Box[]
  tiles: number
  displayId: string
  width: number
  height: number
  at: string
}

interface Learned {
  displayId?: string
  /** Last thing found on each screen, by displayId@WxH */
  detected?: Record<string, Detected>
  /** Recent finds, newest first (a record of where the tiles were) */
  history?: Detected[]
  regions: Record<string, Box[]>
  /** Where the sim shows the club, per sim@WxH (Dec 4 2026) */
  clubRegions?: Record<string, Box>
}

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
  /** The last shot sent, to tell a re-read of the same shot from a new one (Dec 5 2026) */
  private lastSent: { metrics: LmMetrics; at: number } | null = null
  private lastFind = 0
  private reading = false
  private shots = 0
  private issueSig = ''
  /** A problem seen on a shot read waits here until it shows again on the next read (Dec 3 2026) */
  private pendingSig = ''
  private pendingCount = 0
  /** Sendaswing's own window is in front of the tile areas (Dec 3 2026) */
  private covered: 'mini' | 'app' | null = null
  private dir = join(tmpdir(), 'sendaswing-scan')
  private fileSeq = 0
  /**
   * Decimal places each tile shows, learned from readings that kept their point. One memory per
   * screen + layout (Dec 10 2026, Granite Links: switching between Trackman's numbers screen and
   * its sim screen carried one screen's height format over to the other: heights read at 1/10)
   */
  private decimalsBy = new Map<string, DecimalMemory>()
  private get decimals(): DecimalMemory {
    const key = `${this.detected?.displayId ?? '-'}@${this.detected?.width ?? 0}x${this.detected?.height ?? 0}|${this.detected?.layoutId ?? '-'}`
    let m = this.decimalsBy.get(key)
    if (!m) { m = new DecimalMemory(); this.decimalsBy.set(key, m) }
    return m
  }
  /** Whole-screen pictures + what was read on them, for checking a sim's layout (<userData>/scan-debug) */
  private debugDir: string
  /** Club reading (extra): whole-screen searches done, when, and misses in the remembered area */
  private clubSearches = 0
  private lastClubSearch = 0
  private clubMisses = 0
  /** Which sim this screen shows (found this run, or saved from the last one) */
  private detected: Detected | null = null
  /** The whole screen has been read once this run */
  private identifiedThisRun = false

  constructor(
    private host: ConnectorHost,
    userData: string,
    private busy: () => boolean,
    private onIssue: (issue: ScanIssue | null) => void
  ) {
    this.learnedPath = join(userData, 'screen-scan.json')
    this.debugDir = join(userData, 'scan-debug')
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
    this.lastSent = null
    this.lastPrint = null
    this.changed = true
    this.changedAt = 0
    this.armed = false
    this.firstSig = null
    this.detected = null
    this.identifiedThisRun = false
    this.lastFind = 0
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
    const list = ScreenScanner.displays().map((d) => ({ ...d, kind: 'screen' as const }))
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 320, height: 180 } })
      for (const d of list) {
        const s = sources.find((x) => x.display_id === d.id)
        if (s && !s.thumbnail.isEmpty()) d.thumb = s.thumbnail.toDataURL()
      }
    } catch { /* thumbnails are optional */ }
    return [...list, ...(await ScreenScanner.simWindows())]
  }

  /** Open sim / connector windows that can be read as a window (with a small picture each) */
  static async simWindows(): Promise<ScanDisplay[]> {
    try {
      const sources = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 320, height: 180 } })
      const seen = new Set<string>()
      const out: ScanDisplay[] = []
      for (const s of sources) {
        const name = s.name.trim()
        if (!name || seen.has(name) || !SIM_WINDOW_RE.test(name) || /sendaswing|sas scorecard/i.test(name)) continue
        seen.add(name)
        const sz = s.thumbnail.getSize()
        out.push({
          id: WIN_PREFIX + name, label: `Window · ${name}`, primary: false, kind: 'window',
          width: sz.width, height: sz.height,
          ...(s.thumbnail.isEmpty() ? {} : { thumb: s.thumbnail.toDataURL() })
        })
      }
      return out
    } catch {
      return []
    }
  }

  /** Last full picture size of the window being read (a window has no fixed size like a screen) */
  private windowSize: { width: number; height: number } | undefined

  /** A picture of one window by title (exact title first, else the first that starts the same) */
  private async grabWindow(id: string, small: boolean): Promise<Array<{ id: string; img: NativeImage }>> {
    const name = id.slice(WIN_PREFIX.length)
    const px = small ? SMALL_WIDTH : WINDOW_FULL_PX
    const sources = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: px, height: px } })
    const head = name.slice(0, 24).toLowerCase()
    const s = sources.find((x) => x.name === name) ?? sources.find((x) => x.name.toLowerCase().startsWith(head))
    if (!s || s.thumbnail.isEmpty()) return [] // closed or minimized
    if (!small) this.windowSize = s.thumbnail.getSize()
    return [{ id, img: s.thumbnail }]
  }

  /**
   * Picture of one screen at its own size (or `small`: SMALL_WIDTH wide, for
   * spotting changes). With id '' every screen is taken, each at its own size.
   * Dec 3 2026: one size for all used to upscale a 1080p sim screen to 4K when
   * a 4K screen was connected too: slow, blurry, and too big for Windows' OCR
   * (so the tiles couldn't be found on the whole screen).
   */
  private async grab(displayId: string, small = false): Promise<Array<{ id: string; img: NativeImage }>> {
    if (isWindowId(displayId)) return this.grabWindow(displayId, small)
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

  /**
   * Reading rules for this screen: what the screen was found to be → the sim
   * picked in Settings (only when nothing was recognised) → generic.
   */
  private simId(): string {
    const d = this.detected
    if (d?.layoutId) return d.scanSim
    const picked = this.cfg?.sim
    if (picked && picked !== 'auto') return picked
    return d?.scanSim ?? 'auto'
  }

  /** Name for statuses and shots: the sim that was found, else the reading rules' name */
  private simName(): string {
    return this.detected?.layoutId ? this.detected.sim : scanSim(this.simId()).name
  }

  /** Tile areas on a screen this size: where they were found (this size → this sim). Never guessed. */
  private watchRegions(size?: { width: number; height: number }): Box[] {
    const sim = this.simId()
    const sized = size ? this.learned.regions[regionKey(sim, size.width, size.height)] : undefined
    if (sized?.length) return sized
    if (this.detected?.regions.length) return this.detected.regions
    return this.learned.regions[sim] ?? []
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
    const value = this.detected?.value ?? scanSim(this.simId()).value
    const leftLabels = !!this.detected?.leftLabels || this.simId() === 'gspro-connect'
    return readScreen(lines, { value, metric: this.cfg?.metric, decimals: this.decimals.formats(), ...(leftLabels ? { leftLabels } : {}) })
  }

  /** Read the whole screen, work out which sim it is and where its tiles are. */
  private async identify(img: NativeImage, displayId: string): Promise<{ id: SimIdentity; lines: OcrLine[] } | null> {
    this.lastFind = Date.now()
    const res = await this.ocrAreas(img, [{ x: 0, y: 0, w: 1, h: 1 }])
    if (res.error) return null
    const { width, height } = img.getSize()
    const id = identifySim(res.lines, width, height)
    this.adopt(img, displayId, id, res.lines)
    return { id, lines: res.lines }
  }

  /** Use (and save, and log) what a whole-screen read found. Fewer than 2 tiles = nothing found, keep what we had. */
  private adopt(img: NativeImage, displayId: string, id: SimIdentity, lines: OcrLine[]): void {
    const { width, height } = img.getSize()
    if (id.read.tiles.length < 2) {
      this.host.log(`[scan] whole-screen read of screen ${displayId}: no data tiles found (${id.read.tiles.length})`)
      return
    }
    const m = id.match
    const det: Detected = {
      layoutId: m?.layoutId ?? null,
      sim: m ? m.name.split(' — ')[0] : 'Unknown sim',
      name: m?.name ?? 'Unknown sim',
      scanSim: m?.scanSim ?? 'auto',
      value: id.value,
      ...(id.leftLabels ? { leftLabels: true } : {}),
      score: m?.score ?? 0,
      regions: regionsFromTiles(id.read.tiles.map((t) => t.box), width, height).map(round4),
      tiles: id.read.tiles.length,
      displayId, width, height,
      at: new Date().toISOString()
    }
    const prev = this.detected
    const moved = !prev || prev.layoutId !== det.layoutId || JSON.stringify(prev.regions) !== JSON.stringify(det.regions)
    this.detected = det
    this.learned.detected = { ...(this.learned.detected ?? {}), [detectKey(displayId, width, height)]: det }
    if (moved) this.learned.history = [det, ...(this.learned.history ?? [])].slice(0, 20)
    this.learn(this.simId(), id.read.tiles.map((t) => t.box), width, height) // also saves
    this.lastPrint = null
    if (moved) this.saveDebug(img, displayId, id, lines)
    // The club, if the sim shows it (extra): remember where for the shots (after the sim is known: it's kept per sim)
    const club = findClubText(lines)
    if (club) this.rememberClub(img, club)
    const where = det.regions.map((r) => `(${r.x.toFixed(3)}, ${r.y.toFixed(3)}, ${r.w.toFixed(3)}×${r.h.toFixed(3)})`).join(' ')
    this.host.log(`[scan] screen ${displayId} ${width}×${height}: ${m ? `${det.name} (match ${Math.round(det.score * 100)}%)` : `unknown sim (best guess under ${Math.round(SIM_MATCH_MIN * 100)}%)`}, ${det.tiles} tiles, numbers ${det.value} labels, at ${where}`)
    const picked = this.cfg?.sim
    if (m && picked && picked !== 'auto' && picked !== m.scanSim) {
      this.host.log(`[scan] Settings says ${scanSim(picked).name}, but the screen looks like ${det.sim}: reading it as ${det.sim}`)
    }
  }

  /**
   * Keep the whole-screen picture and what was read on it (Dec 10 2026, Granite Links: a
   * Trackman screen was taken for another sim and there was no picture to measure it on).
   * Only when the sim or tile areas change; the newest 8 are kept. Local only: the golfer can
   * send the folder when a screen is read wrong.
   */
  private saveDebug(img: NativeImage, displayId: string, id: SimIdentity, lines: OcrLine[]): void {
    try {
      mkdirSync(this.debugDir, { recursive: true })
      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      const base = join(this.debugDir, `${stamp}-${displayId.replace(/[^\w-]/g, '_')}`)
      writeFileSync(`${base}.png`, img.toPNG())
      writeFileSync(`${base}.json`, JSON.stringify({
        at: new Date().toISOString(), displayId, size: img.getSize(), match: id.match, value: id.value, leftLabels: !!id.leftLabels,
        tiles: id.read.tiles.map((t) => ({ label: t.label, key: t.key, raw: t.raw, value: t.value, box: t.box })), lines
      }, null, 1))
      const files = readdirSync(this.debugDir).filter((f) => /\.(png|json)$/.test(f)).sort()
      const stems = [...new Set(files.map((f) => f.replace(/\.(png|json)$/, '')))]
      for (const stem of stems.slice(0, Math.max(0, stems.length - 8))) {
        for (const ext of ['png', 'json']) unlink(join(this.debugDir, `${stem}.${ext}`), () => {})
      }
      this.host.log(`[scan] saved a picture of screen ${displayId} and what was read on it: ${base}.png`)
    } catch { /* not critical */ }
  }

  /** Find the tiles on the whole screen again (they weren't where we thought). */
  private async find(img: NativeImage, displayId: string): Promise<ScreenRead | null> {
    const r = await this.identify(img, displayId)
    return r ? this.read(r.lines) : null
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
    // A window is pictured on its own: whatever is on top of it doesn't get read
    if (isWindowId(displayId)) return null
    const d = screen.getAllDisplays().find((x) => String(x.id) === displayId)
    if (!d) return null
    const db = d.bounds
    // The Scorecard overlay is left out of screen captures (setContentProtection, Dec 4 2026):
    // the grab sees the sim straight through it, so it never pauses reading
    const wins = BrowserWindow.getAllWindows().filter(
      (w) => !w.isDestroyed() && w.isVisible() && !w.isMinimized() && (w.isFocused() || w.isAlwaysOnTop()) && w.getTitle() !== 'SaS Scorecard'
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
    if (isWindowId(id)) return this.windowSize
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
    // What this screen was found to be last time: start from there
    if (!this.detected && size) this.detected = this.learned.detected?.[detectKey(displayId, size.width, size.height)] ?? null
    // Once per run (and whenever we don't know where the tiles are): read the whole screen to see which sim it is
    if ((!this.identifiedThisRun || !this.watchRegions(size).length) && Date.now() - this.lastFind >= FIND_EVERY_MS) {
      if (this.coveredByUs(displayId, [{ x: 0, y: 0, w: 1, h: 1 }])) return // Sendaswing in front: it would read us
      const full = (await this.grab(displayId))[0]
      if (!full) {
        this.host.status('screen', { state: 'error', detail: isWindowId(displayId) ? 'The window picked isn\'t open (or is minimized)' : 'The screen picked for the sim isn\'t connected' })
        this.raise(noScreenIssue(isWindowId(displayId)))
        return
      }
      this.host.status('screen', { state: 'listening', detail: 'Looking at the screen to see which sim it is…', shots: this.shots })
      this.reading = true
      try { await this.identify(full.img, displayId) } finally { this.reading = false }
      this.identifiedThisRun = true
      this.host.status('screen', {
        state: 'listening',
        detail: this.detected ? `Found ${this.detected.name}: watching for the next shot` : 'No sim data tiles on this screen yet: looking again every 20 s',
        shots: this.shots
      })
      return
    }
    const regions = this.watchRegions(size)
    if (!regions.length) return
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
      this.host.status('screen', { state: 'error', detail: isWindowId(displayId) ? 'The window picked isn\'t open (or is minimized)' : 'The screen picked for the sim isn\'t connected' })
      this.raise(noScreenIssue(isWindowId(displayId)))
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
      let lines = res.lines
      let read = this.read(lines)
      // Read twice: a number that can't be real → read the colour picture too, keep the better one
      if (oddTiles(read).length) {
        const color = await this.ocrAreas(shot.img, regions, false)
        if (!color.error) {
          const read2 = this.read(color.lines)
          if (read2.tiles.length >= read.tiles.length && oddTiles(read2).length < oddTiles(read).length) { read = read2; lines = color.lines }
        }
      }
      // Tiles not where we thought: read the whole screen to find them
      if (read.tiles.length < 2 && Date.now() - this.lastFind > FIND_EVERY_MS) read = (await this.find(shot.img, displayId)) ?? read
      await this.handle(read, shot.img, lines)
    } finally {
      this.reading = false
    }
  }

  private async handle(read: ScreenRead, img: NativeImage, lines: OcrLine[]): Promise<void> {
    // Popups wait for NEW numbers: the first reading is whatever was already on the screen
    if (!this.armed) {
      const sig = read.tiles.map((t) => `${t.key}=${t.raw}`).sort().join('|')
      if (this.firstSig === null) this.firstSig = sig
      else if (read.tiles.length >= 2 && sig !== this.firstSig) this.armed = true
    }
    if (!oddTiles(read).length) this.decimals.observe(read)
    const sim = scanSim(this.simId())
    const simName = this.simName()
    const issue = checkReading(read, sim.id, { metric: this.cfg?.metric })
    this.raiseSteady(issue)
    const seen = read.tiles.length
    if (issue?.severity === 'stop') {
      this.host.status('screen', { state: 'error', detail: issue.title + (seen ? ` (seeing ${seen} tiles)` : ''), shots: this.shots })
      return
    }
    this.host.status('screen', { state: 'connected', detail: `Reading ${simName}: ${seen} tiles`, shots: this.shots })
    if (read.metrics.ballSpeed === undefined) return // "---": no shot yet
    const key = readingKey(read.metrics)
    if (this.lastKey === null) { this.lastKey = key; return } // was on screen before we started
    if (key === this.lastKey) return
    this.lastKey = key
    // A putt, a ball being placed or a misread tile (under 20 mph): not a shot (Dec 5 2026)
    const metrics = screenShotMetrics(read.metrics, (note) => this.host.log(`[scan] ${note}`))
    if (!metrics) {
      this.host.log(`[scan] skipped a read at ${read.metrics.ballSpeed} mph (not a full swing)`)
      return
    }
    // The same shot read again (carry settling or misread, Dec 5 2026): update it, don't add one
    const now = Date.now()
    const updates = !!this.lastSent && now - this.lastSent.at < SAME_SHOT_MS && sameShot(this.lastSent.metrics, metrics)
    if (updates) {
      // Keep the earlier read's numbers for anything this read missed
      const merged: LmMetrics = { ...this.lastSent!.metrics }
      for (const [k, v] of Object.entries(metrics) as Array<[keyof LmMetrics, number | undefined]>) if (v !== undefined) merged[k] = v
      this.lastSent = { metrics: merged, at: now }
      this.host.shot({ connector: 'screen', device: `Screen: ${simName}`, club: '', metrics: merged, extra: { ...read.extra }, at: new Date().toISOString(), updates: true })
      this.host.log(`[scan] same shot read again (${metrics.ballSpeed} mph): updated, not added`)
      return
    }
    this.lastSent = { metrics, at: now }
    this.shots++
    const at = new Date().toISOString()
    // The club, if the sim shows it (quick: what's already read + one small area)
    const club = await this.readClub(img, lines).catch(() => null)
    this.host.shot({
      connector: 'screen',
      device: `Screen: ${simName}`,
      club: '', // the sim's club is only a suggestion (simClub): the shot is filed under Sendaswing's club
      ...(club ? { simClub: { club: club.club, raw: club.raw } } : {}),
      metrics,
      extra: { ...read.extra },
      at
    })
    this.host.status('screen', { shots: this.shots, lastShotAt: at })
    // Don't know where the club is yet: look for it now the shot is sent (it's ready for the next one)
    if (!club && !this.clubArea(img)) await this.searchClub(img).catch(() => {})
  }

  // ── The club (extra, Dec 4 2026) ──

  private clubKey(img: NativeImage): string {
    const { width, height } = img.getSize()
    return regionKey(this.simId(), width, height)
  }

  private clubArea(img: NativeImage): Box | undefined {
    return this.learned.clubRegions?.[this.clubKey(img)]
  }

  private rememberClub(img: NativeImage, c: ScreenClub): void {
    const { width, height } = img.getSize()
    this.learned.clubRegions = { ...(this.learned.clubRegions ?? {}), [this.clubKey(img)]: clubRegion(c.box, width, height) }
    this.clubMisses = 0
    this.save()
  }

  /** Club from the tile reading, else from the remembered club area. null = not shown (that's fine). */
  private async readClub(img: NativeImage, tileLines: OcrLine[]): Promise<ScreenClub | null> {
    const area = this.clubArea(img)
    if (area) {
      const res = await this.ocrAreas(img, [area])
      const c = res.error ? null : findClubText(res.lines, { loose: true })
      if (c) { this.clubMisses = 0; return c }
      if (!res.error && ++this.clubMisses >= CLUB_MISSES_MAX) {
        // The club box moved or isn't shown any more: forget it and search again
        const next = { ...(this.learned.clubRegions ?? {}) }
        delete next[this.clubKey(img)]
        this.learned.clubRegions = next
        this.clubMisses = 0
        this.clubSearches = 0
        this.save()
      }
    }
    return findClubText(tileLines)
  }

  /** Read the whole screen for a club name and remember where it is. Rare and skipped while capture is busy. */
  private async searchClub(img: NativeImage): Promise<void> {
    if (this.busy() || this.clubSearches >= CLUB_SEARCH_MAX || Date.now() - this.lastClubSearch < CLUB_SEARCH_EVERY_MS) return
    this.clubSearches++
    this.lastClubSearch = Date.now()
    const res = await this.ocrAreas(img, [{ x: 0, y: 0, w: 1, h: 1 }])
    if (res.error) return
    const c = findClubText(res.lines)
    if (c) {
      this.rememberClub(img, c)
      this.clubSearches = 0
      this.host.log(`[scan] club shown on the sim screen: ${c.raw}`)
    }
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
        const issue = noScreenIssue(isWindowId(wanted))
        this.raise(issue, asked)
        return { ok: false, issue, tiles: [], regions: [] }
      }
      // Read every candidate screen whole and see which sim each looks like; keep the one with the most tiles
      let best: { id: string; img: NativeImage; ident: SimIdentity; lines: OcrLine[] } | null = null
      for (const s of shots) {
        const res = await this.ocrAreas(s.img, [{ x: 0, y: 0, w: 1, h: 1 }])
        if (res.error) return { ok: false, issue: null, tiles: [], regions: [], error: res.error }
        const sz = s.img.getSize()
        const ident = identifySim(res.lines, sz.width, sz.height)
        if (!best || ident.read.tiles.length > best.ident.read.tiles.length) best = { ...s, ident, lines: res.lines }
      }
      const b = best!
      const { width, height } = b.img.getSize()
      this.lastFind = Date.now()
      if (b.ident.read.tiles.length >= 2 && !cfg.displayId) this.learned.displayId = b.id
      this.adopt(b.img, b.id, b.ident, b.lines)
      if (b.ident.read.tiles.length >= 2) this.identifiedThisRun = true
      const read = this.read(b.lines)
      const club = findClubText(b.lines)
      const blank = Math.max(...this.fingerprint(b.img, [{ x: 0, y: 0, w: 1, h: 1 }])) < 6
      const issue = blank ? blankIssue() : checkReading(read, this.simId(), { metric: cfg.metric })
      if (prevCfg) {
        this.raise(issue, asked)
        // Numbers on screen right now are not a new shot
        if (read.metrics.ballSpeed !== undefined) this.lastKey = readingKey(read.metrics)
      }
      const disp = isWindowId(b.id)
        ? { label: `the window "${b.id.slice(WIN_PREFIX.length)}"` }
        : ScreenScanner.displays().find((d) => d.id === b.id)
      return {
        ok: true,
        displayId: b.id,
        display: disp?.label,
        issue,
        tiles: read.tiles.map((t) => ({ label: t.label, raw: t.raw, value: t.value, key: t.key })),
        ...(club ? { club: club.club } : {}),
        ...(b.ident.read.tiles.length >= 2 ? { found: b.ident.match ? `${b.ident.match.name} (match ${Math.round(b.ident.match.score * 100)}%)` : 'A sim Sendaswing doesn\'t know yet (reading the tiles it found)' } : {}),
        regions: this.learned.regions[regionKey(this.simId(), width, height)] ?? this.learned.regions[this.simId()] ?? []
      }
    } finally {
      this.cfg = prevCfg
    }
  }
}

/** What was found on one screen at one size */
function detectKey(displayId: string, width: number, height: number): string {
  return `${displayId}@${width}x${height}`
}

const round4 = (b: Box): Box => ({ x: +b.x.toFixed(4), y: +b.y.toFixed(4), w: +b.w.toFixed(4), h: +b.h.toFixed(4) })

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

function noScreenIssue(window = false): ScanIssue {
  if (window) {
    return {
      kind: 'no-screen', severity: 'stop',
      title: 'Can\'t find the window to read',
      message: 'The window picked in Settings isn\'t open, or it\'s minimized (a minimized window can\'t be read; behind other windows is fine).',
      seeing: [], needed: [], odd: [],
      steps: ['Open the window again (e.g. the GSPro connector) and leave it un-minimized, or pick a screen instead in Settings → Launch Monitors → Read the sim screen.', 'Then press Check again.']
    }
  }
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
