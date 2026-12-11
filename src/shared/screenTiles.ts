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
import { finishMetrics, clubFromGsproCode, CLUB_METRIC_KEYS, METRIC_KEYS, type LmMetrics } from './launchMonitor'
import { toClubKey } from './clubs'

export interface OcrWord { t: string; x: number; y: number; w: number; h: number }
export interface OcrLine { words: OcrWord[] }
export interface Box { x: number; y: number; w: number; h: number }

export type ScanSimId = 'auto' | 'gspro' | 'trackman-tps' | 'trackman-range' | 'gspro-connect'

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
    id: 'auto',
    name: 'Detect automatically',
    value: 'any',
    layouts: ['gspro-range', 'gspro-course', 'trackman-tps-numbers', 'trackman-tps-shot-analysis', 'trackman-range-practice', 'gspro-connect-shot-data', 'gspro-connect-visual'],
    tileNames: { ballSpeed: 'Ball Speed', launchAngle: 'Launch Angle', spinRate: 'Spin', carry: 'Carry', launchDirection: 'Launch Direction', spinAxis: 'Spin Axis', clubSpeed: 'Club Speed' },
    howToChange: 'Change the data tiles in your simulator so these numbers are showing.',
    plainUnits: 'Numbers drawn without units are read as yards, mph, rpm and degrees.'
  },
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
    layouts: ['trackman-tps-numbers', 'trackman-tps-shot-analysis', 'trackman-range-practice'],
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
    // Dec 5 2026 (BEEF): GSPro's own launch-monitor connector window ("GSPro x Foresight Sports &
    // Bushnell Golf"). The monitor's exact numbers in fixed boxes, label above the number.
    id: 'gspro-connect',
    name: 'GSPro connector (Foresight / Bushnell)',
    value: 'below',
    layouts: ['gspro-connect-shot-data', 'gspro-connect-visual'],
    tileNames: {
      ballSpeed: 'Ball Speed (mph)', launchAngle: 'VLA', spinRate: 'Spin(TS)', carry: 'Carry(yds)',
      launchDirection: 'HLA', spinAxis: 'Spin Axis', clubSpeed: 'Club Head Speed (mph)', clubPath: 'Path', faceAngle: 'Face to Target', attackAngle: 'AoA'
    },
    howToChange: 'In the GSPro connector, keep the Shot Data tab showing. Club numbers (club speed, path, face) need Connection Manager → Enable Club Data. The Visual Data window shows carry too.',
    plainUnits: 'The connector shows mph, yards, rpm and degrees.'
  }
]

export const scanSim = (id: string): ScanSim => SCAN_SIMS.find((s) => s.id === id) ?? SCAN_SIMS.find((s) => s.id === 'auto')!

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
      // A point must be the tile's usual format, not a one-off (Dec 10 2026, Granite: one dotted
      // height read turned every later "53" ft into 5.3): seen at least twice and more often than
      // whole numbers
      if (best && best[1] >= 2 && best[1] > e.plain) out[k] = best[0]
      else if (!best && e.plain >= 8) out[k] = 0 // never seen a point: this tile shows whole numbers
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
  /** Where the number sat: above the label (GSPro) or below it (Trackman) */
  side?: 'above' | 'below'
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
  opts: {
    value: 'above' | 'below' | 'any'; metric?: boolean; decimals?: Partial<Record<TileKey, number>>
    /**
     * Labels sit at the LEFT edge of a wide box with the number centred under it (GSPro's
     * connector window, Dec 5 2026): a number up to ~12 label-heights right of where the label
     * starts is in its column too.
     */
    leftLabels?: boolean
  }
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
      let dx = Math.abs(cx(v) - cx(l))
      const reach = Math.max(l.w, v.w) * 0.75 + l.h
      const lh = Math.max(l.h, 4)
      if (dx > reach) {
        // Left-aligned label over a wide box: measure from where the label starts
        const fromStart = cx(v) - l.x
        if (!opts.leftLabels || fromStart < 0 || fromStart > lh * 12) continue
        dx = Math.max(0, fromStart - l.w / 2)
      }
      const dy = cy(v) - cy(l)
      if (Math.abs(dy) > lh * 7 || Math.abs(dy) < lh * 0.4) continue
      // Another label between them in the same column = the number is that tile's, not this one's
      // (Dec 10 2026, Granite Links: a Trackman tile whose number wasn't read took the number of
      // the tile above or below it, e.g. Side Tot. showing a landing angle)
      const lo = Math.min(cy(l), cy(v))
      const hi = Math.max(cy(l), cy(v))
      if (labels.some((o) => o !== l && cy(o) > lo && cy(o) < hi && Math.abs(cx(o) - cx(v)) < Math.max(o.w, v.w) * 0.75)) continue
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
    tiles.push({ label: p.l.text, key: p.l.key!, raw: text, value, box: { x: p.l.x, y: Math.min(p.l.y, p.v.y), w: Math.max(p.l.w, p.v.w), h: Math.abs(cy(p.v) - cy(p.l)) + Math.max(p.l.h, p.v.h) }, side: cy(p.v) < cy(p.l) ? 'above' : 'below' })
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
  // finishMetrics works out total spin + axis from back + side spin when they're missing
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

// Every standard number (Dec 7 2026: Trackman's full list too), not just the core 17
const METRIC_SET = new Set<string>(METRIC_KEYS)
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
  smashFactor: [0.2, 1.65], dynamicLoft: [-10, 75],
  spinLoft: [-10, 80], dynamicLie: [-30, 30], closureRate: [-5000, 10000], impactHeight: [-40, 40], impactOffset: [-50, 50],
  swingPlane: [20, 80], swingDirection: [-30, 30], lowPoint: [-15, 15], hangTime: [0, 15], curve: [-150, 150],
  sideTotal: [-200, 200], roll: [-50, 200], fromPin: [0, 600]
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

// ─── The club on the sim's screen ──────────────────────────────────────────

/**
 * Club read off the sim's screen (Dec 4 2026, Brendan): EXTRA information,
 * never required. It's only ever a suggestion — the club picked in Sendaswing
 * always wins, and a sim that doesn't show the club is not a problem (no
 * popup). See screenScan.ts (where to look) and launchMonitorStore (the
 * "Switch to 7i?" question).
 */
export interface ScreenClub {
  /** Club key (7i, DR, PW …) */
  club: string
  /** As it was read ("7 Iron", "I7") */
  raw: string
  /** Where it was, in the picture's pixels */
  box: Box
}

/** Full club names: safe anywhere on the screen */
const STRONG_CLUB = [
  /^([1-9])\s*-?\s*(iron|wood|hybrid|rescue)$/i,
  /^(driver|mini driver|putter)$/i,
  /^(pitching|gap|approach|sand|lob|utility)\s+wedge$/i,
  /^(\d{2})\s*(?:°|deg|degs|degree|degrees)\s+wedge$/i
]
/** Short codes (7i, 3W, I7, PW): only trusted in the place the club was seen before */
const SHORT_CLUB = /^(?:[1-9][iwh]|[iwh][1-9]|dr|pw|gw|aw|sw|lw)$/i

function clubKeyOf(text: string, loose: boolean): string {
  const t = text.trim().replace(/\s+/g, ' ')
  if (STRONG_CLUB.some((re) => re.test(t))) return toClubKey(t.replace(/\s*-\s*/, ' '))
  if (loose && SHORT_CLUB.test(t)) return /^[iwh][1-9]$/i.test(t) || /^dr$/i.test(t) ? clubFromGsproCode(t) : toClubKey(t)
  return ''
}

/**
 * The club named in some OCR lines, or null. `loose` also takes short codes
 * (7i, I7, PW) — use it only on the small area where the club was found
 * before. Several DIFFERENT clubs in view (a club list or bag menu) = can't
 * tell which is in use → null.
 */
export function findClubText(lines: OcrLine[], opts: { loose?: boolean } = {}): ScreenClub | null {
  const found: ScreenClub[] = []
  for (const line of lines) {
    for (const seg of splitLine(line)) {
      // Glued words from OCR ("7Iron", "7-Iron") are split back up
      const words = seg.flatMap((w) => {
        const m = w.t.match(/^([1-9])-?(iron|wood|hybrid|rescue)$/i)
        return m ? [{ ...w, t: m[1], w: w.w * 0.3 }, { ...w, t: m[2], x: w.x + w.w * 0.35, w: w.w * 0.65 }] : [w]
      })
      let i = 0
      while (i < words.length) {
        let took = 0
        for (let n = Math.min(3, words.length - i); n >= 1; n--) {
          const ws = words.slice(i, i + n)
          const text = ws.map((w) => w.t).join(' ').replace(/[.,:;]+$/, '')
          const club = clubKeyOf(text, !!opts.loose)
          if (club) {
            found.push({ club, raw: text, box: union(ws) })
            took = n
            break
          }
        }
        i += took || 1
      }
    }
  }
  if (!found.length) return null
  if (new Set(found.map((f) => f.club)).size > 1) return null
  // The biggest one (the club box is usually the clearest writing)
  return found.sort((a, b) => b.box.h - a.box.h)[0]
}

/** Area to read the club from next time: the found text, padded (a longer name like "Pitching Wedge" still fits). */
export function clubRegion(box: Box, width: number, height: number): Box {
  const padX = Math.max(box.w * 1.2, box.h * 3)
  const padY = box.h * 0.8
  const x = Math.max(0, (box.x - padX) / width)
  const y = Math.max(0, (box.y - padY) / height)
  return { x, y, w: Math.min(1 - x, (box.w + padX * 2) / width), h: Math.min(1 - y, (box.h + padY * 2) / height) }
}

// ─── Which sim is this? ────────────────────────────────────────────────────

/**
 * Identify the sim from a whole-screen read (Dec 4 2026, Brendan: "don't
 * assume GSPro — scan the screen, compare it with the screens you know, and
 * log where the tiles were"). The screen is read both ways (number above its
 * label like GSPro, below it like Trackman); the reading with more numbers
 * wins and says which way round this sim draws its tiles. The tiles found are
 * then compared with every known layout (SIM_LAYOUTS): where they sit, which
 * tile names are showing (GSPro writes "VLA", Trackman "Launch Ang.") and
 * which way round the numbers are. A sim nobody measured still reads fine:
 * `match` is null and the tiles found are used as they are.
 */
export interface SimMatch {
  /** SIM_LAYOUTS id (gspro-range, trackman-tps-shot-analysis …) */
  layoutId: string
  /** "GSPro — Practice range / On-course practice (24 tiles)" */
  name: string
  /** Reading rules to use ('auto' for sims with no reading rules of their own) */
  scanSim: ScanSimId
  /** 0–1 */
  score: number
}

export interface SimIdentity {
  read: ScreenRead
  /** Number above its label (GSPro), below it (Trackman) */
  value: 'above' | 'below'
  /** Labels at the left edge of wide boxes (GSPro connector window) */
  leftLabels?: boolean
  match: SimMatch | null
}

const SCAN_SIM_OF: Record<string, ScanSimId> = {
  'gspro-range': 'gspro', 'gspro-course': 'gspro',
  'trackman-tps-numbers': 'trackman-tps', 'trackman-tps-shot-analysis': 'trackman-tps', 'trackman-range-practice': 'trackman-range',
  // The Visual Data window mixes sides (top strip: number under its label; spin panels: number
  // over its label), so it's read with 'auto' (nearest number either side)
  'gspro-connect-shot-data': 'gspro-connect', 'gspro-connect-visual': 'auto'
}

/** Minimum score to call it a known sim */
export const SIM_MATCH_MIN = 0.5

export function identifySim(lines: OcrLine[], width: number, height: number): SimIdentity {
  // Numbers on the side this reading expects, real-looking numbers, fewest odd ones
  const score = (r: ScreenRead, side: 'above' | 'below'): number =>
    r.tiles.filter((t) => t.value !== undefined && t.side === side).length * 3 + r.tiles.filter((t) => t.value !== undefined).length - oddTiles(r).length * 3
  const above = readScreen(lines, { value: 'above' })
  const below0 = readScreen(lines, { value: 'below' })
  // Left-aligned labels over wide boxes (GSPro connector): only when it finds clearly more numbers
  const belowLeft = readScreen(lines, { value: 'below', leftLabels: true })
  const leftBetter = score(belowLeft, 'below') > score(below0, 'below') + 3
  const pick = (left: boolean): { read: ScreenRead; value: 'above' | 'below'; left: boolean } => {
    const below = left ? belowLeft : below0
    const value: 'above' | 'below' = score(below, 'below') > score(above, 'above') ? 'below' : 'above'
    return { read: value === 'above' ? above : below, value, left: value === 'below' && left }
  }
  let p = pick(leftBetter)
  if (p.read.tiles.length < 2) return { read: p.read, value: p.value, ...(p.left ? { leftLabels: true } : {}), match: null }
  let match = bestLayout(p.read, p.value, width, height)
  // Left-aligned labels are the GSPro connector's own layout (Dec 10 2026, Granite Links: a
  // Trackman screen read that way paired tiles with their neighbours' numbers). Anything else is
  // read the normal way, and matched again on that reading.
  if (p.left && !match?.layoutId.startsWith('gspro-connect')) {
    const q = pick(false)
    if (q.read.tiles.length >= 2) { p = q; match = bestLayout(q.read, q.value, width, height) }
  }
  return { read: p.read, value: p.value, ...(p.left ? { leftLabels: true } : {}), match: match && match.score >= SIM_MATCH_MIN ? match : null }
}

/**
 * Which known screen a reading looks like. Tile NAMES count most (Dec 10 2026, Granite Links:
 * Trackman's full-screen tiles were taken for the GSPro connector because both cover the whole
 * screen): each sim writes its labels its own way ("Smash Fac.", "Launch Dir." vs "EFFICIENCY",
 * "VLA"), while tile positions are the user's to change. A label that only OTHER screens use
 * counts against a screen.
 */
function bestLayout(read: ScreenRead, value: 'above' | 'below', width: number, height: number): SimMatch | null {
  const centers = read.tiles.map((t) => ({ x: cx(t.box) / width, y: cy(t.box) / height }))
  const names = read.tiles.map((t) => norm(t.label))
  const defaultsOf = new Map(SIM_LAYOUTS.map((l) => [l.id, new Set(l.regions.flatMap((r) => r.defaults ?? []).map(norm).filter(Boolean))]))
  let best: SimMatch | null = null
  for (const l of SIM_LAYOUTS) {
    const m = 0.04
    const inside = centers.filter((c) => l.regions.some((r) => c.x >= r.x - m && c.x <= r.x + r.w + m && c.y >= r.y - m && c.y <= r.y + r.h + m)).length / centers.length
    const defaults = defaultsOf.get(l.id)!
    const named = defaults.size ? names.filter((n) => defaults.has(n)).length / names.length : 0
    const foreign = names.filter((n) => !defaults.has(n) && [...defaultsOf].some(([id, d]) => id !== l.id && d.has(n))).length / names.length
    const sides = l.regions.map((r) => (r.label === 'below' ? 'above' : r.label === 'above' || r.label === 'header' ? 'below' : 'any'))
    const sideOk = sides.includes(value) ? 1 : sides.includes('any') ? 0.5 : 0
    const sc = Math.max(0, 0.35 * inside + 0.5 * named + 0.15 * sideOk - 0.25 * foreign)
    if (!best || sc > best.score) {
      best = { layoutId: l.id, name: `${l.sim} — ${l.mode}`, scanSim: SCAN_SIM_OF[l.id] ?? 'auto', score: Math.round(sc * 100) / 100 }
    }
  }
  return best
}

/** Same numbers = same shot still on screen. */
export function readingKey(m: LmMetrics): string {
  const r = (v?: number): string => (v === undefined ? '-' : v.toFixed(1))
  return [m.ballSpeed, m.launchAngle, m.spinRate, m.carry, m.launchDirection, m.clubSpeed].map(r).join('|')
}

/**
 * Screen reads that aren't a full swing to grade (Dec 5 2026, BEEF): ball speed
 * under this many mph is a putt, a ball being placed, or a misread tile (four
 * reads at 15, 15, 3 and 15 mph while the monitor showed a 63 mph wedge). Putts
 * aren't graded by the Scorecard anyway.
 */
export const MIN_SCREEN_BALL_SPEED = 20
/** Two reads this close together with the same ball numbers are one shot settling, not two */
export const SAME_SHOT_MS = 30000
/**
 * Carry (yd) under this share of the ball speed (mph) can't be a read of a
 * real carry: it's the tile caught mid-count or a misread (BEEF Dec 5: "3 yd"
 * at 106 mph). Real tops in the same session were 14 yd at 89.5 mph (0.16)
 * and 41 yd at 101 mph (0.41). The carry is dropped (the Scorecard works it out
 * from launch + spin, marked *), the shot is kept.
 */
export const MIN_CARRY_PER_MPH = 0.1

const near = (a: number | undefined, b: number | undefined, tol: number): boolean =>
  a === undefined || b === undefined || Math.abs(a - b) <= tol

/**
 * The same shot read again (Dec 5 2026, BEEF session 1 shots 13 + 14): same ball
 * speed, and launch / spin / start line the same where both reads have them.
 * Carry is NOT compared: GSPro's carry tile is the one that changes while the
 * ball is still flying or gets misread.
 */
export function sameShot(a: LmMetrics, b: LmMetrics): boolean {
  if (a.ballSpeed === undefined || b.ballSpeed === undefined) return false
  return near(a.ballSpeed, b.ballSpeed, 0.15) && near(a.launchAngle, b.launchAngle, 0.15) &&
    near(a.spinRate, b.spinRate, 15) && near(a.launchDirection, b.launchDirection, 0.15)
}

/** A screen read made fit to send: null = not a shot; carry dropped when it can't be real. */
export function screenShotMetrics(m: LmMetrics, onNote?: (note: string) => void): LmMetrics | null {
  if (m.ballSpeed === undefined || m.ballSpeed < MIN_SCREEN_BALL_SPEED) return null
  const out = { ...m }
  if (out.carry !== undefined && out.carry < MIN_CARRY_PER_MPH * m.ballSpeed) {
    delete out.carry
    delete out.total
  }
  for (const n of crossCheck(out)) onNote?.(n)
  // No club data (GSPro connector boxes read 0.0 with club data off, Dec 5 2026): club speed 0 or
  // missing and every club number exactly 0 = "no data", not real zeros
  const clubVals = CLUB_KEYS.map((k) => out[k]).filter((v): v is number => v !== undefined)
  if ((out.clubSpeed === undefined || out.clubSpeed <= 0) && clubVals.length && clubVals.every((v) => v === 0)) {
    for (const k of CLUB_KEYS) delete out[k]
  }
  return out
}
const CLUB_KEYS = CLUB_METRIC_KEYS

const rad = (deg: number): number => (deg * Math.PI) / 180
const between = (v: number, lo: number, hi: number): boolean => v >= lo && v <= hi

/**
 * Numbers that are each "sane" alone but can't be true for THIS shot (Dec 10
 * 2026, Granite Links session 1, GSPro connector): another tile read as side
 * total, 83 yd curve on a 107 yd wedge, dynamic loft 4 on a 9 iron, spin loft
 * −8 on a 7 iron, apex 2 ft on a PW. Each is checked against the ball's own
 * launch / carry and left out when it can't fit (the Scorecard estimates it, *).
 * An apex off by exactly 10× (a dropped or added point) is put right instead.
 * Loose on purpose: only numbers that are clearly wrong go. Returns what was
 * changed, for the log.
 */
export function crossCheck(m: LmMetrics): string[] {
  const notes: string[] = []
  const drop = (k: keyof LmMetrics, why: string): void => {
    notes.push(`${k} ${m[k]} dropped (${why})`)
    delete m[k]
  }
  const la = m.launchAngle
  // Ball speed ÷ club speed must be a possible strike
  if (m.ballSpeed !== undefined && m.clubSpeed !== undefined && m.clubSpeed > 0) {
    const ratio = m.ballSpeed / m.clubSpeed
    if (!between(ratio, 0.7, 1.6)) {
      drop('clubSpeed', `ball ÷ club ${ratio.toFixed(2)}`)
      if (m.smashFactor !== undefined) drop('smashFactor', 'club speed was wrong')
    } else if (m.smashFactor !== undefined && Math.abs(m.smashFactor - ratio) > 0.06) {
      notes.push(`smashFactor ${m.smashFactor} → ${ratio.toFixed(2)} (ball ÷ club)`)
      m.smashFactor = Math.round(ratio * 100) / 100
    }
  }
  if (la !== undefined && la > 3) {
    // Launch is a share of dynamic loft (about 0.6–1.1 of it) and spin loft is near it too
    if (m.dynamicLoft !== undefined && !between(m.dynamicLoft, la * 0.85 - 2, la * 1.7 + 4)) drop('dynamicLoft', `launch ${la}°`)
    if (m.spinLoft !== undefined && !between(m.spinLoft, la * 0.5, la * 2 + 5)) drop('spinLoft', `launch ${la}°`)
  }
  if (m.spinLoft !== undefined && m.dynamicLoft !== undefined && m.attackAngle !== undefined &&
      Math.abs(m.spinLoft - (m.dynamicLoft - m.attackAngle)) > 6) {
    drop('spinLoft', `dynamic loft ${m.dynamicLoft} − attack ${m.attackAngle}`)
  }
  // Apex (ft) vs the carry and the two angles: a straight-line triangle, flattened (a real flight
  // peaks at about 0.6 of it). Off by 10× = a decimal point; otherwise far off = misread.
  if (m.height !== undefined && m.carry !== undefined && la !== undefined && la > 3 && m.carry > 20) {
    const land = m.landingAngle !== undefined && m.landingAngle > 5 ? m.landingAngle : Math.min(70, la + 25)
    const ta = Math.tan(rad(la))
    const tb = Math.tan(rad(land))
    const expect = m.carry * 3 * ((ta * tb) / (ta + tb)) * 0.6
    const fits = (h: number): boolean => between(h, expect * 0.45, expect * 2.2)
    if (!fits(m.height)) {
      if (fits(m.height * 10)) { notes.push(`height ${m.height} → ${m.height * 10} (lost the point's place)`); m.height = Math.round(m.height * 100) / 10 }
      else if (fits(m.height / 10)) { notes.push(`height ${m.height} → ${m.height / 10}`); m.height = Math.round(m.height) / 10 }
      else drop('height', `about ${Math.round(expect)} ft expected`)
    }
  }
  // Curve can't be most of the carry
  if (m.curve !== undefined && m.carry !== undefined && Math.abs(m.curve) > m.carry * 0.18 + 3) drop('curve', `carry ${m.carry}`)
  // Side at carry / at rest: start line + curve, give or take
  const dist = m.total ?? m.carry
  if (dist !== undefined && m.launchDirection !== undefined) {
    const start = dist * Math.tan(rad(m.launchDirection))
    const bend = m.curve ?? (m.spinAxis !== undefined ? dist * Math.sin(rad(m.spinAxis)) * 0.5 : 0)
    const room = 6 + dist * (m.curve !== undefined || m.spinAxis !== undefined ? 0.08 : 0.15)
    if (m.sideTotal !== undefined && Math.abs(m.sideTotal - (start + bend)) > room) drop('sideTotal', `start line + curve say ${Math.round(start + bend)}`)
    if (m.offline !== undefined && m.carry !== undefined) {
      const startC = m.carry * Math.tan(rad(m.launchDirection))
      const bendC = m.curve ?? (m.spinAxis !== undefined ? m.carry * Math.sin(rad(m.spinAxis)) * 0.5 : 0)
      if (Math.abs(m.offline - (startC + bendC)) > room) drop('offline', `start line + curve say ${Math.round(startC + bendC)}`)
    }
  }
  return notes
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
