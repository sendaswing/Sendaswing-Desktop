/**
 * Screen reading (Dec 1 2026): turns OCR words read off a sim's screen
 * (text + box, from Windows' built-in OCR) into shot numbers, and says what's
 * wrong when the right tiles aren't showing. Pure code — the capture and OCR
 * live in src/main/ipc/launchMonitor/screenScan.ts.
 *   Checks: npx tsx src/shared/screenTilesChecks.ts
 *
 * How a screen is read:
 *  1. Every OCR line is cut into pieces where there's a wide gap (one line
 *     often runs across several tiles: "Club Speed   Ball Speed   Spin Rate").
 *  2. Inside each piece, the longest run of words that is a known tile label
 *     (matchTileLabel) becomes a LABEL; words with digits become VALUES
 *     (with an L/R or unit word stuck to them); "mph"/"yds"/"rpm" alone = UNIT.
 *  3. Each label takes the nearest value in its column — above it for GSPro
 *     (big number, small label underneath), below it for Trackman (label on
 *     top). Labels are matched by name, never by position: tiles can be moved.
 */
import { matchTileLabel, parseTileValue, toScorecardUnits, CARRY_PRIORITY, SIM_LAYOUTS, type TileKey } from './simLayouts'
import { finishMetrics, spinFromComponents, type LmMetrics } from './launchMonitor'

export interface OcrWord { t: string; x: number; y: number; w: number; h: number }
export interface OcrLine { words: OcrWord[] }
export interface Box { x: number; y: number; w: number; h: number }

export type ScanSimId = 'auto' | 'gspro' | 'trackman-tps' | 'trackman-range'

export interface ScanSim {
  id: ScanSimId
  name: string
  /** Where the value sits relative to its label */
  value: 'above' | 'below' | 'any'
  /** SIM_LAYOUTS ids whose regions are the first places to look */
  layouts: string[]
  /** The tile names as this sim writes them, for the "change your tiles" message */
  tileNames: Partial<Record<TileKey, string>>
  /** How to change what the tiles show in this sim */
  howToChange: string
  /** Numbers without units on screen: what they are in */
  plainUnits: string
}

export const SCAN_SIMS: ScanSim[] = [
  {
    id: 'gspro',
    name: 'GSPro',
    value: 'above',
    layouts: ['gspro-range', 'gspro-course'],
    tileNames: {
      ballSpeed: 'Ball Speed', launchAngle: 'VLA', spinRate: 'Total Spin', backSpin: 'Back Spin', carry: 'Carry (raw)',
      launchDirection: 'HLA', spinAxis: 'Spin Axis', clubSpeed: 'Club Speed', offline: 'Offline (raw)', clubPath: 'Club Path', faceAngle: 'Face to Target'
    },
    howToChange: 'In GSPro, click a data tile to choose what it shows (drag tiles to move them). If no tiles are showing, press the Data Tiles button.',
    plainUnits: 'GSPro draws no units: Sendaswing reads them as yards, mph, rpm and degrees (switch to metric below if GSPro is set to metres).'
  },
  {
    id: 'trackman-tps',
    name: 'Trackman (TPS)',
    value: 'below',
    layouts: ['trackman-tps-shot-analysis', 'trackman-range-practice'],
    tileNames: {
      ballSpeed: 'Ball Speed', launchAngle: 'Launch Ang.', spinRate: 'Spin Rate', carry: 'Carry',
      launchDirection: 'Launch Dir.', spinAxis: 'Spin Axis', clubSpeed: 'Club Speed', offline: 'Side', clubPath: 'Club Path', faceAngle: 'Face Ang.'
    },
    howToChange: 'In Trackman, tap a data tile (or the Data button) and pick the number it should show — see Trackman\'s "How to edit data tiles".',
    plainUnits: 'Trackman draws units under each number; Sendaswing converts metres and km/h itself.'
  },
  {
    id: 'trackman-range',
    name: 'Trackman Range',
    value: 'below',
    layouts: ['trackman-range-practice'],
    tileNames: {
      ballSpeed: 'Ball Speed', launchAngle: 'Launch Ang.', spinRate: 'Spin Rate', carry: 'Carry',
      launchDirection: 'Launch Dir.', offline: 'Side', clubSpeed: 'Club Speed'
    },
    howToChange: 'In Trackman Range, tap a data tile and pick the number it should show (up to 8 tiles).',
    plainUnits: 'Trackman Range draws units under each number; Sendaswing converts metres and km/h itself.'
  },
  {
    id: 'auto',
    name: 'Find it myself',
    value: 'any',
    layouts: ['gspro-range', 'gspro-course', 'trackman-tps-shot-analysis', 'trackman-range-practice'],
    tileNames: { ballSpeed: 'Ball Speed', launchAngle: 'Launch Angle', spinRate: 'Spin', carry: 'Carry', launchDirection: 'Launch Direction', spinAxis: 'Spin Axis', clubSpeed: 'Club Speed' },
    howToChange: 'Change the data tiles in your simulator so these numbers are showing.',
    plainUnits: 'Numbers drawn without units are read as yards, mph, rpm and degrees.'
  }
]

export const scanSim = (id: string): ScanSim => SCAN_SIMS.find((s) => s.id === id) ?? SCAN_SIMS[SCAN_SIMS.length - 1]

/**
 * Decimal places (Dec 3 2026, GLGC: OCR drops the decimal point, 45.3 → 453,
 * 97.2 → 972). Learned per tile from the readings that DID keep their point,
 * never assumed: a tile that really shows whole numbers ("104") must not
 * become 10.4. Until a tile's format is known, a point is only put back when
 * the number can't be real without it (fixDecimal).
 */
/** Learns how many decimals each tile shows, from readings that kept their point. */
export class DecimalMemory {
  private seen = new Map<TileKey, { dots: Map<number, number>; plain: number }>()
  observe(read: ScreenRead): void {
    for (const t of read.tiles) {
      const m = t.raw.match(/\d+(?:\.(\d+))?/)
      if (!m || /'/.test(t.raw)) continue
      const e = this.seen.get(t.key) ?? { dots: new Map<number, number>(), plain: 0 }
      if (m[1]) e.dots.set(m[1].length, (e.dots.get(m[1].length) ?? 0) + 1)
      else e.plain++
      this.seen.set(t.key, e)
    }
  }
  /** Formats learned so far (tile → decimals). */
  formats(): Partial<Record<TileKey, number>> {
    const out: Partial<Record<TileKey, number>> = {}
    for (const [k, e] of this.seen) {
      const best = [...e.dots.entries()].sort((a, b) => b[1] - a[1])[0]
      if (best) out[k] = best[0]
      else if (e.plain >= 8) out[k] = 0 // never seen a point: this tile shows whole numbers
    }
    return out
  }
}

/** The sim's tile regions (fractions of the screen), where to look first. */
export function layoutRegions(sim: ScanSim): Box[] {
  const out: Box[] = []
  for (const id of sim.layouts) {
    const l = SIM_LAYOUTS.find((x) => x.id === id)
    for (const r of l?.regions ?? []) out.push({ x: r.x, y: r.y, w: r.w, h: r.h })
  }
  return out
}

// ─── Reading ───────────────────────────────────────────────────────────────

type Kind = 'label' | 'value' | 'unit'
interface Piece extends Box { text: string; kind: Kind; key?: TileKey }

const UNIT_RE = /^(mph|km\/?h|kph|yds?|yards?|m|ft|feet|rpm|°|deg|in)$/i
const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

function union(ws: OcrWord[]): Box {
  const x = Math.min(...ws.map((w) => w.x))
  const y = Math.min(...ws.map((w) => w.y))
  return { x, y, w: Math.max(...ws.map((w) => w.x + w.w)) - x, h: Math.max(...ws.map((w) => w.y + w.h)) - y }
}

/** OCR often reads O for 0, l/I for 1, S for 5 inside numbers. */
function fixDigits(t: string): string {
  if (!/\d/.test(t)) return t
  return t.replace(/(?<=[\d.])[Oo]|[Oo](?=[\d.])/g, '0').replace(/(?<=[\d.])[lI|]|[lI|](?=[\d.])/g, '1')
}

/** Cut a line where the gap between words is wider than the text is tall. */
function splitLine(line: OcrLine): OcrWord[][] {
  const ws = [...line.words].filter((w) => w.t.trim()).sort((a, b) => a.x - b.x)
  if (!ws.length) return []
  const h = ws.reduce((s, w) => s + w.h, 0) / ws.length
  const out: OcrWord[][] = [[ws[0]]]
  for (let i = 1; i < ws.length; i++) {
    const prev = ws[i - 1]
    if (ws[i].x - (prev.x + prev.w) > h * 1.0) out.push([ws[i]])
    else out[out.length - 1].push(ws[i])
  }
  return out
}

function piecesOf(words: OcrWord[]): Piece[] {
  const out: Piece[] = []
  let i = 0
  while (i < words.length) {
    // Longest label first (up to 4 words: "Face to Path", "Carry (raw)")
    let took = 0
    for (let n = Math.min(4, words.length - i); n >= 1; n--) {
      const text = words.slice(i, i + n).map((w) => w.t).join(' ')
      if (/\d/.test(text)) continue
      const key = matchTileLabel(text)
      if (key) {
        out.push({ ...union(words.slice(i, i + n)), text, kind: 'label', key })
        took = n
        break
      }
    }
    if (took) { i += took; continue }
    const w = words[i]
    const t = fixDigits(w.t)
    if (/\d/.test(t)) {
      // Glue on an L/R / direction word before, or an L/R / unit word after ("R 4.2", "6.8 L", "158 mph")
      const group: OcrWord[] = [{ ...w, t }]
      const prev = out[out.length - 1]
      let text = t
      if (prev && prev.kind === 'unit' && /^[LR]$|^(left|right|in-?out|out-?in|open|closed)$/i.test(prev.text)) {
        out.pop()
        text = `${prev.text} ${t}`
        group.unshift({ t: prev.text, x: prev.x, y: prev.y, w: prev.w, h: prev.h })
      }
      const next = words[i + 1]
      if (next && (/^[LR]$/i.test(next.t) || UNIT_RE.test(next.t))) {
        text = `${text}${/^[LR]$/i.test(next.t) ? '' : ' '}${next.t}`
        group.push(next)
        i++
      }
      out.push({ ...union(group), text, kind: 'value' })
    } else if (UNIT_RE.test(t) || /^[LR]$/i.test(t) || /^(left|right|in-?out|out-?in|open|closed)$/i.test(t)) {
      out.push({ ...union([w]), text: t, kind: 'unit' })
    }
    i++
  }
  return out
}

export interface TileReading {
  /** What the label said on screen */
  label: string
  key: TileKey
  /** The value text as read ('' = no number under/over this label) */
  raw: string
  /** In Scorecard units; undefined = no number ("---") */
  value?: number
  box: Box
}

export interface ScreenRead {
  tiles: TileReading[]
  metrics: LmMetrics
  extra: Record<string, number>
}

const cx = (b: Box): number => b.x + b.w / 2
const cy = (b: Box): number => b.y + b.h / 2

/**
 * Read the tiles out of OCR lines. `metric`: numbers drawn without units are
 * metres / km/h (GSPro set to metric).
 */
export function readScreen(
  lines: OcrLine[],
  opts: { value: 'above' | 'below' | 'any'; metric?: boolean; decimals?: Partial<Record<TileKey, number>> }
): ScreenRead {
  const pieces: Piece[] = []
  for (const line of lines) for (const seg of splitLine(line)) pieces.push(...piecesOf(seg))
  const labels = pieces.filter((p) => p.kind === 'label')
  const values = pieces.filter((p) => p.kind === 'value')
  const units = pieces.filter((p) => p.kind === 'unit')

  // Every label/value pair in the same column, cheapest first
  const pairs: Array<{ l: Piece; v: Piece; cost: number }> = []
  for (const l of labels) {
    for (const v of values) {
      const dx = Math.abs(cx(v) - cx(l))
      const reach = Math.max(l.w, v.w) * 0.75 + l.h
      if (dx > reach) continue
      const dy = cy(v) - cy(l)
      const lh = Math.max(l.h, 4)
      if (Math.abs(dy) > lh * 7 || Math.abs(dy) < lh * 0.4) continue
      const wrongSide = (opts.value === 'above' && dy > 0) || (opts.value === 'below' && dy < 0)
      pairs.push({ l, v, cost: Math.abs(dy) + dx * 0.5 + (wrongSide ? lh * 4 : 0) })
    }
  }
  pairs.sort((a, b) => a.cost - b.cost)
  const usedL = new Set<Piece>()
  const usedV = new Set<Piece>()
  const tiles: TileReading[] = []
  for (const p of pairs) {
    if (usedL.has(p.l) || usedV.has(p.v)) continue
    usedL.add(p.l)
    usedV.add(p.v)
    // A unit drawn on its own line under/next to the value (Trackman)
    let text = p.v.text
    // L/R handled here so a unit from the next line can still be added ("3.1L" + "yds")
    const lr = text.match(/^([LR])\s*(?=[\d.-])|(?<=[\d.°])\s*([LR])$/i)
    const lrSign = lr ? ((lr[1] ?? lr[2]).toUpperCase() === 'L' ? -1 : 1) : 0
    let body = lr ? text.replace(lr[0], '').trim() : text
    if (!/[a-z°]/i.test(body)) {
      const u = units.find((u) => UNIT_RE.test(u.text) && Math.abs(cx(u) - cx(p.v)) < Math.max(p.v.w, u.w) && cy(u) > cy(p.v) && cy(u) - cy(p.v) < p.v.h * 2.2)
      if (u) {
        body = `${body} ${u.text}`
        text = `${text} ${u.text}`
      }
    }
    const parsedRaw = parseTileValue(body)
    const parsed = parsedRaw && lrSign ? { ...parsedRaw, value: Math.abs(parsedRaw.value) * lrSign } : parsedRaw
    let value: number | undefined
    if (parsed) {
      const unitless = !parsed.unit
      const p2 = unitless && opts.metric
        ? { ...parsed, unit: p.l.key === 'ballSpeed' || p.l.key === 'clubSpeed' ? 'km/h' : ['carry', 'total', 'offline', 'height', 'sideTotal'].includes(p.l.key!) ? 'm' : undefined }
        : parsed
      value = fixDecimal(p.l.key!, body, toScorecardUnits(p.l.key!, p2), opts.decimals)
    }
    tiles.push({ label: p.l.text, key: p.l.key!, raw: text, value, box: { x: p.l.x, y: Math.min(p.l.y, p.v.y), w: Math.max(p.l.w, p.v.w), h: Math.abs(cy(p.v) - cy(p.l)) + Math.max(p.l.h, p.v.h) } })
  }
  // Labels with nothing near them still count as "showing" ("---" tiles)
  for (const l of labels) if (!usedL.has(l)) tiles.push({ label: l.text, key: l.key!, raw: '', box: { x: l.x, y: l.y, w: l.w, h: l.h } })

  // Several carry tiles (GSPro "Carry (raw)" and "Carry (game)"): launch monitor's first
  const byKey = new Map<TileKey, TileReading>()
  const rank = (t: TileReading): number => {
    if (t.key !== 'carry' && t.key !== 'offline') return 0
    const i = CARRY_PRIORITY.indexOf(norm(t.label).replace('offline', 'carry'))
    return i < 0 ? 9 : i
  }
  for (const t of tiles) {
    const cur = byKey.get(t.key)
    if (!cur || (cur.value === undefined && t.value !== undefined) || (t.value !== undefined && rank(t) < rank(cur))) byKey.set(t.key, t)
  }

  const metrics: LmMetrics = {}
  const extra: Record<string, number> = {}
  for (const [key, t] of byKey) {
    // A number that still can't be real is left out (shown in the popup); the rest of the shot stays
    if (t.value === undefined || !sane(t.key, t.value)) continue
    if (isMetric(key)) metrics[key as keyof LmMetrics] = t.value
    else extra[key] = t.value
  }
  if (metrics.spinRate === undefined && extra.backSpin !== undefined) {
    const s = spinFromComponents(extra.backSpin, extra.sideSpin)
    metrics.spinRate = s.spinRate
    if (metrics.spinAxis === undefined && s.spinAxis !== undefined) metrics.spinAxis = s.spinAxis
  }
  return { tiles, metrics: finishMetrics(metrics), extra }
}

/**
 * Put back a decimal point OCR dropped: when the tile is known to show d
 * decimals and the number came with none, or when the number can't be real
 * but would be with the point back (one place; two for smash).
 */
function fixDecimal(key: TileKey, body: string, v: number, decimals?: Partial<Record<TileKey, number>>): number {
  const round = (x: number): number => Math.round(x * 100) / 100
  const digits = body.match(/\d+/)?.[0] ?? ''
  if (/\.\d|'/.test(body) || !digits) return round(v)
  const d = decimals?.[key]
  if (d && digits.length > d && sane(key, v / 10 ** d)) return round(v / 10 ** d)
  if (!sane(key, v) && d !== 0) {
    const tryDp = key === 'smashFactor' ? [2] : [1]
    for (const n of tryDp) if (digits.length > n && sane(key, v / 10 ** n)) return round(v / 10 ** n)
  }
  return round(v)
}

const sane = (key: TileKey, v: number): boolean => {
  const r = SANE[key]
  return !r || (v >= r[0] && v <= r[1])
}

/** Tiles whose number can't be real (after putting back any lost decimal). */
export function oddTiles(read: ScreenRead): TileReading[] {
  return read.tiles.filter((t) => t.value !== undefined && !sane(t.key, t.value))
}

const METRIC_SET = new Set<string>(['clubSpeed', 'ballSpeed', 'smashFactor', 'launchAngle', 'launchDirection', 'spinRate', 'spinAxis', 'attackAngle', 'clubPath', 'faceAngle', 'faceToPath', 'dynamicLoft', 'height', 'landingAngle', 'carry', 'total', 'offline'])
const isMetric = (k: string): boolean => METRIC_SET.has(k)

// ─── Problems ──────────────────────────────────────────────────────────────

export type ScanIssueKind = 'no-ocr' | 'no-screen' | 'blank' | 'no-tiles' | 'missing' | 'bad-values'

export interface ScanIssue {
  kind: ScanIssueKind
  /** 'stop' = shots can't be read; 'warn' = they can, but grading is weaker */
  severity: 'stop' | 'warn'
  title: string
  message: string
  /** Tiles Sendaswing can see right now (sim's own names) */
  seeing: string[]
  /** Tiles to add (sim's own names) */
  needed: string[]
  /** Numbers that look wrong: "Ball Speed read as 1475" */
  odd: string[]
  /** What to do, step by step */
  steps: string[]
}

/** Must show for a shot to be graded. Spin OR carry (Trackman Range may not show spin). */
const REQUIRED: TileKey[][] = [['ballSpeed'], ['launchAngle'], ['spinRate', 'backSpin', 'carry']]
/** Grading is much better with these. */
const RECOMMENDED: TileKey[][] = [['carry'], ['spinRate', 'backSpin'], ['launchDirection'], ['spinAxis', 'sideSpin', 'offline'], ['clubSpeed']]

/** What a sane number looks like (Scorecard units). Outside = probably misread. */
const SANE: Partial<Record<TileKey, [number, number]>> = {
  ballSpeed: [3, 225], clubSpeed: [3, 160], launchAngle: [-15, 75], launchDirection: [-45, 45], spinRate: [0, 15000],
  backSpin: [-3000, 15000], sideSpin: [-6000, 6000], spinAxis: [-60, 60], carry: [0, 430], total: [0, 480], offline: [-150, 150],
  height: [0, 250], landingAngle: [-5, 90], attackAngle: [-20, 20], clubPath: [-30, 30], faceAngle: [-30, 30], faceToPath: [-30, 30],
  smashFactor: [0.2, 1.65], dynamicLoft: [-10, 75]
}

const has = (read: ScreenRead, keys: TileKey[]): boolean => read.tiles.some((t) => keys.includes(t.key))

/** What to tell the golfer about this reading; null = all good. */
export function checkReading(read: ScreenRead, simId: string, opts: { metric?: boolean } = {}): ScanIssue | null {
  const sim = scanSim(simId)
  const name = (k: TileKey): string => sim.tileNames[k] ?? k
  const seeing = [...new Set(read.tiles.map((t) => t.label))]

  if (!read.tiles.length) {
    return {
      kind: 'no-tiles', severity: 'stop',
      title: `Can't find ${sim.id === 'auto' ? 'the simulator\'s' : sim.name + '\'s'} data tiles`,
      message: 'Sendaswing is looking at the screen but can\'t see any shot numbers on it.',
      seeing: [], needed: REQUIRED.map((g) => name(g[0])), odd: [],
      steps: [
        `Make sure ${sim.id === 'auto' ? 'the simulator' : sim.name} is open on the screen picked in Settings → Launch Monitors → Read the sim screen.`,
        sim.id === 'gspro' ? 'Turn the data tiles on (Data Tiles button) — Practice Range shows the most.' : 'Make sure the data tiles are showing (not hidden behind a menu or replay).',
        'Then press Check again.'
      ]
    }
  }

  const missing = REQUIRED.filter((g) => !has(read, g)).map((g) => name(g[0]))
  if (missing.length) {
    return {
      kind: 'missing', severity: 'stop',
      title: 'Change the data tiles',
      message: `Sendaswing can read ${sim.name}'s screen, but not every number it needs is showing, so shots can't be graded yet.`,
      seeing, needed: missing, odd: [],
      steps: [sim.howToChange, `Show: ${missing.join(', ')}.`, 'Hit a shot (or press Check again) and the numbers will be read.']
    }
  }

  const oddT = oddTiles(read)
  const odd = oddT.map((t) => `${t.label} read as "${t.raw}"`)
  if (odd.length) {
    const speedHigh = read.tiles.some((t) => t.key === 'ballSpeed' && t.value !== undefined && t.value > 225)
    // Only a wrong ball speed / launch / spin-or-carry stops the shot (Dec 3 2026);
    // any other wrong number is just left out and the shot is saved
    const usable = (keys: TileKey[]): boolean => read.tiles.some((t) => keys.includes(t.key) && t.value !== undefined && sane(t.key, t.value))
    const stop = REQUIRED.some((g) => !usable(g))
    return {
      kind: 'bad-values', severity: stop ? 'stop' : 'warn',
      title: 'Some numbers don\'t look right',
      message: stop
        ? 'Sendaswing read numbers that can\'t be real, so it\'s not saving this shot.'
        : 'Sendaswing read some numbers that can\'t be real. The shot was saved without them.',
      seeing, needed: [], odd,
      steps: [
        speedHigh && !opts.metric ? 'If the sim is set to metric (km/h, metres), switch "Numbers without units" to Metric in Settings.' : 'Make sure nothing is covering the tiles (menus, popups, the mouse pointer).',
        'If a number is cut off or tiny, make the tiles bigger or move them away from the edge of the screen.',
        'Press Check again.'
      ]
    }
  }

  const better = RECOMMENDED.filter((g) => !has(read, g)).map((g) => name(g[0]))
  if (better.length) {
    return {
      kind: 'missing', severity: 'warn',
      title: 'Grades will be better with more tiles',
      message: `Shots are being read, but ${sim.name} isn't showing everything the Scorecard uses. Missing numbers are estimated (shown with *).`,
      seeing, needed: better, odd: [],
      steps: [sim.howToChange, `Add if you can: ${better.join(', ')}.`]
    }
  }
  return null
}

/** Same numbers = same shot still on screen. */
export function readingKey(m: LmMetrics): string {
  const r = (v?: number): string => (v === undefined ? '-' : v.toFixed(1))
  return [m.ballSpeed, m.launchAngle, m.spinRate, m.carry, m.launchDirection, m.clubSpeed].map(r).join('|')
}

/**
 * Group tile boxes (pixels) into regions to watch, as fractions of the screen,
 * padded. Tiles far apart (GSPro's left and right panels) stay separate so the
 * 3D scene between them isn't watched.
 */
export function regionsFromTiles(boxes: Box[], width: number, height: number): Box[] {
  const pad = 0.015
  let groups = boxes.map((b) => ({ x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h }))
  const gapX = width * 0.08
  const gapY = height * 0.08
  let merged = true
  while (merged) {
    merged = false
    outer: for (let i = 0; i < groups.length; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        const a = groups[i]
        const b = groups[j]
        if (a.x0 - gapX < b.x1 && b.x0 - gapX < a.x1 && a.y0 - gapY < b.y1 && b.y0 - gapY < a.y1) {
          groups[i] = { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }
          groups = groups.filter((_, k) => k !== j)
          merged = true
          break outer
        }
      }
    }
  }
  return groups.map((g) => {
    const x = Math.max(0, g.x0 / width - pad)
    const y = Math.max(0, g.y0 / height - pad)
    return { x, y, w: Math.min(1 - x, (g.x1 - g.x0) / width + pad * 2), h: Math.min(1 - y, (g.y1 - g.y0) / height + pad * 2) }
  })
}


/**
 * Black and white copy of a screen crop for OCR (Dec 3 2026, GLGC): small,
 * coloured tile text on a dark gradient lost decimal points and minus signs.
 * Otsu threshold on brightness, then dark text on white (what OCR reads best),
 * whichever way round the tile was. BGRA in, BGRA out.
 */
export function blackAndWhite(px: Uint8Array, width: number, height: number): Uint8Array {
  const n = width * height
  const lum = new Uint8Array(n)
  const hist = new Array<number>(256).fill(0)
  for (let i = 0; i < n; i++) {
    const b = px[i * 4], g = px[i * 4 + 1], r = px[i * 4 + 2]
    // Max channel, not plain grey: orange/yellow/green tile text stays bright
    const v = Math.max(r, g, b) * 0.6 + (0.299 * r + 0.587 * g + 0.114 * b) * 0.4
    lum[i] = v
    hist[lum[i]]++
  }
  // Otsu
  let sum = 0
  for (let t = 0; t < 256; t++) sum += t * hist[t]
  let sumB = 0, wB = 0, best = 0, thr = 128
  for (let t = 0; t < 256; t++) {
    wB += hist[t]
    if (!wB) continue
    const wF = n - wB
    if (!wF) break
    sumB += t * hist[t]
    const mB = sumB / wB, mF = (sum - sumB) / wF
    const between = wB * wF * (mB - mF) ** 2
    if (between > best) { best = between; thr = t }
  }
  let bright = 0
  for (let i = 0; i < n; i++) if (lum[i] > thr) bright++
  const textIsBright = bright < n / 2 // text is the smaller part
  const out = new Uint8Array(n * 4)
  for (let i = 0; i < n; i++) {
    const isText = textIsBright ? lum[i] > thr : lum[i] <= thr
    const c = isText ? 0 : 255
    out[i * 4] = c; out[i * 4 + 1] = c; out[i * 4 + 2] = c; out[i * 4 + 3] = 255
  }
  return out
}
