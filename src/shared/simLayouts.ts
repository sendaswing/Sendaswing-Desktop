/**
 * Where each simulator / launch-monitor app draws its shot-data tiles, for the
 * planned Scorecard "Screen scan" (grab the sim window after each shot, OCR
 * the tiles, fill a Shot).
 *
 * Research, Nov 29 2026: measured from real screenshots and video frames
 * (vendor help pages, YouTube walkthroughs, review sites). Coordinates are
 * NORMALISED to the sim's window/client area: x, y, w, h are fractions of
 * width and height (0–1), measured on 16:9 captures unless `aspect` says
 * otherwise. They are starting points, not gospel: tiles can be reordered,
 * hidden or moved by the user, window chrome and UI scaling shift things,
 * and versions change. The scanner should:
 *   1. crop `region`, split it by `grid`, then
 *   2. OCR each cell's LABEL and map it with `matchTileLabel()` (never trust
 *      the cell order — GSPro, Trackman and FSX all let users reorder tiles),
 *   3. parse the VALUE with `parseTileValue()` (L/R, In-Out, Open/Closed,
 *      feet-inches, units glued on, "---" for no data),
 *   4. let Brendan drag-adjust the box once per bay ("calibrate") and save it.
 */
import type { LmMetrics as ShotMetrics } from './launchMonitor'

export interface TileRegion {
  /** What this block is, e.g. "Data tiles (right panel)" */
  name: string
  x: number
  y: number
  w: number
  h: number
  /** Cells inside the region. 'list' = one row per metric, label left / value right. */
  grid: { cols: number; rows: number } | 'list'
  /** Where the label sits inside each cell, relative to the value */
  label: 'above' | 'below' | 'left' | 'header'
  /** Typical tiles at default settings, in screen order (left→right, top→bottom) */
  defaults?: string[]
  notes?: string
}

export interface SimLayout {
  id: string
  sim: string
  /** Screen / mode this layout is for */
  mode: string
  /** Capture aspect ratio the numbers were measured on (default 16/9) */
  aspect?: number
  /** Number styling to expect */
  values: {
    /** Units drawn in the tile (separate line) vs glued onto the number ("283.2y") */
    units: 'separate' | 'inline' | 'none'
    /** How left/right & signs are shown */
    direction: Array<'sign' | 'L/R prefix' | 'L/R suffix' | 'words'>
    /** Light-on-dark or dark-on-light, for OCR thresholding */
    theme: 'light-on-dark' | 'dark-on-light' | 'mixed'
  }
  regions: TileRegion[]
  /** Can the user move/reorder/hide tiles? */
  customizable: boolean
  /** How confident the measurement is */
  confidence: 'measured' | 'approximate'
  sources: string[]
  notes?: string
}

export const SIM_LAYOUTS: SimLayout[] = [
  // ── GSPro's launch-monitor connector (Dec 5 2026, BEEF screenshots) ───────
  // Measured on the connector window itself (read as a window, "Read a window"), 920×505 incl. title bar.
  {
    id: 'gspro-connect-shot-data',
    sim: 'GSPro connector (Foresight / Bushnell)',
    mode: 'Shot Data tab',
    aspect: 920 / 505,
    values: { units: 'none', direction: ['sign'], theme: 'dark-on-light' },
    regions: [
      { name: 'Ball data (left)', x: 0.02, y: 0.30, w: 0.45, h: 0.52, grid: { cols: 2, rows: 3 }, label: 'above',
        defaults: ['Ball Speed (mph)', 'Spin Axis', 'VLA', 'Spin(TS)', 'HLA', 'Carry(yds)'] },
      { name: 'Club data (right)', x: 0.46, y: 0.30, w: 0.52, h: 0.62, grid: { cols: 2, rows: 5 }, label: 'above',
        defaults: ['Club Head Speed (mph)', 'AoA', 'Path', 'Face to Target', 'Loft', 'Lie', 'V impact', 'H impact', 'Closing Rate'] }
    ],
    customizable: false,
    confidence: 'measured',
    sources: ['BEEF, Dec 5 2026: GSPro x Foresight Sports & Bushnell Golf v1.14 with a GC3 (club data off)'],
    notes: 'Black numbers in grey boxes, label above each box. Club data boxes read 0.0 when club data is off (treated as no data). Carry shows "--" here: the Visual Data window has it. A green "Ready" box changes around each shot.'
  },
  {
    id: 'gspro-connect-visual',
    sim: 'GSPro connector (Foresight / Bushnell)',
    mode: 'Visual Data ("Advanced Connect Add On")',
    aspect: 984 / 585,
    values: { units: 'separate', direction: ['L/R suffix'], theme: 'light-on-dark' },
    regions: [
      { name: 'Top strip', x: 0.0, y: 0.03, w: 1.0, h: 0.2, grid: { cols: 5, rows: 1 }, label: 'above',
        defaults: ['BALL SPEED', 'CLUB SPEED', 'EFFICIENCY', 'CARRY', 'CR @ impact'] },
      { name: 'Spin panels', x: 0.0, y: 0.4, w: 1.0, h: 0.5, grid: 'list', label: 'below',
        defaults: ['Side Spin', 'Total Spin', 'Back Spin'] }
    ],
    customizable: false,
    confidence: 'measured',
    sources: ['BEEF, Dec 5 2026: Advanced Connect Add On window (Open Visual Data)'],
    notes: 'Top strip: label over the number, units under it. Spin panels: number over its label ("1441 L" / Side Spin). Launch angle, start line and spin axis are drawn without labels (not read here: use the Shot Data tab for those).'
  },

  // ── GSPro ──────────────────────────────────────────────────────────────────
  {
    id: 'gspro-range',
    sim: 'GSPro',
    mode: 'Practice range / On-course practice (24 tiles)',
    values: { units: 'none', direction: ['sign'], theme: 'light-on-dark' },
    regions: [
      { name: 'Data tiles (left panel)', x: 0.010, y: 0.087, w: 0.148, h: 0.400, grid: { cols: 2, rows: 6 }, label: 'below',
        defaults: ['Side Spin', 'Club Path', 'VLA', 'Back Spin', 'HLA', 'Club AoA', 'Offline (raw)', 'Face to Target', 'Peak Height', 'Face to Path', 'Club Speed', 'Total Length'] },
      { name: 'Data tiles (right panel)', x: 0.840, y: 0.087, w: 0.148, h: 0.400, grid: { cols: 2, rows: 6 }, label: 'below',
        defaults: ['Face to Target', 'Carry (game)', 'Putt Speed', 'Carry (raw)', 'Descent Angle', 'Club Path', 'HLA', 'Club AoA', 'Spin Axis', 'Face to Path', 'Offline (raw)', 'Total Spin'],
        notes: 'Sits under the "Practice Range" header box (≈ y 0.02–0.08).' }
    ],
    customizable: true,
    confidence: 'measured',
    sources: ['GSPro Knowledge Base — Data Tiles (gspro.gitbook.io), range screenshot 1200×669'],
    notes: '29 tile types; click a tile to pick which show; drag to reorder. Big number on top, small label underneath. No units drawn — GSPro uses the player\'s unit setting (yards/mph/rpm/°/ft). Use "Carry (raw)" / "Offline (raw)" (launch monitor) rather than "(game)" for grading.'
  },
  {
    id: 'gspro-course',
    sim: 'GSPro',
    mode: 'On course / local match (12 tiles)',
    values: { units: 'none', direction: ['sign'], theme: 'light-on-dark' },
    regions: [
      { name: 'Data tiles (one side panel)', x: 0.840, y: 0.087, w: 0.148, h: 0.400, grid: { cols: 2, rows: 6 }, label: 'below',
        notes: 'Right side by default; player settings can put it on the left (x ≈ 0.010). Toggle with the Data Tiles button.' }
    ],
    customizable: true,
    confidence: 'approximate',
    sources: ['GSPro Knowledge Base — Data Tiles / In Game User Interface'],
    notes: 'Same tile style as the range, one panel of 12. Panel side follows player settings.'
  },

  // ── Trackman ───────────────────────────────────────────────────────────────
  {
    // Dec 10 2026 (Granite Links test 1, Brendan): Trackman's full-screen numbers screen. Big
    // tiles over the whole screen, label on top, number, unit underneath. Read better than the
    // sim screen's small strip. It wasn't listed, so it was taken for the GSPro connector's
    // Visual Data window (whose regions also span the screen) and read by the connector's rules.
    // Tile names = Trackman's own; positions approximate until measured on a real screenshot.
    id: 'trackman-tps-numbers',
    sim: 'Trackman TPS',
    mode: 'Numbers screen (full-screen data tiles)',
    values: { units: 'separate', direction: ['sign', 'L/R suffix'], theme: 'light-on-dark' },
    regions: [
      { name: 'Data tiles (whole screen)', x: 0.0, y: 0.05, w: 1.0, h: 0.95, grid: 'list', label: 'above',
        defaults: ['Club Speed', 'Attack Angle', 'Club Path', 'Dyn. Loft', 'Face Angle', 'Face Ang.', 'Spin Loft', 'Face to Path', 'Swing Plane', 'Swing Direction', 'Swing Dir.',
          'Low Point', 'Ball Speed', 'Smash Factor', 'Smash Fac.', 'Launch Angle', 'Launch Ang.', 'Launch Direction', 'Launch Dir.', 'Spin Rate', 'Spin Axis',
          'Height', 'Max Height', 'Carry', 'Total', 'Side', 'Side Tot.', 'Side Total', 'Landing Angle', 'Land. Angle', 'Land. Ang.', 'Hang Time', 'Curve',
          'Dyn. Lie', 'Impact Height', 'Impact Offset'],
        notes: 'Tile count and order are the user\'s choice; matched by label, never position.' }
    ],
    customizable: true,
    confidence: 'approximate',
    sources: ['Brendan, Granite Links Dec 10 2026: full-screen Trackman tiles (to be measured from a scan-debug picture)'],
    notes: 'Units drawn under each number (mph, yds, ft, deg, rpm, s, in).'
  },
  {
    id: 'trackman-tps-shot-analysis',
    sim: 'Trackman TPS',
    mode: 'Shot Analysis (practice)',
    values: { units: 'separate', direction: ['sign', 'L/R suffix'], theme: 'light-on-dark' },
    regions: [
      { name: 'Data strip (bottom, under the video panes)', x: 0.003, y: 0.833, w: 0.960, h: 0.067, grid: { cols: 21, rows: 1 }, label: 'above',
        defaults: ['Club Speed', 'Ball Speed', 'Spin Rate', 'Carry', 'Club Path', 'Height', 'Total', 'Hor. Offset', 'Max Height', 'Face Ang.', 'Face to Path', 'Launch Dir.', 'Smash Fac.', 'Side', 'Side Tot.', 'Score', 'Hang Time', 'Target', 'From Pin', 'Dyn. Loft', 'Curve'],
        notes: 'Orange label on top, value, unit underneath. Tiny at 1080p — OCR on a 2× upscale. The strip can be toggled with the Data button.' }
    ],
    customizable: true,
    confidence: 'measured',
    sources: ['Trackman support — How To Edit Data Tiles In Shot Analysis', 'YouTube 24SWING "Trackman TPS - Shot Analysis" frame @4:20 (1280×720)'],
    notes: 'Side can show feet-inches with L/R (e.g. 1\' 4"L) — set TPS units to yards.'
  },
  {
    id: 'trackman-range-practice',
    sim: 'Trackman Range / TPS Range practice',
    mode: 'Range practice',
    values: { units: 'separate', direction: ['L/R suffix'], theme: 'mixed' },
    regions: [
      { name: 'Data tiles (left)', x: 0.038, y: 0.137, w: 0.281, h: 0.726, grid: { cols: 2, rows: 4 }, label: 'above',
        defaults: ['Carry', 'Total', 'Ball Speed', 'Height', 'Launch Ang.', 'Launch Dir.', 'Side', 'From Pin'],
        notes: 'Up to 8 tiles. Trackman Range bays: white tiles, blue labels. TPS Range Practice: dark tiles, orange labels, under the TRACKMAN / player bar.' }
    ],
    customizable: true,
    confidence: 'measured',
    sources: ['Trackman support — Overview of TPS Range; How to Edit Data Tiles in Range Practice', 'trackman.com Range "Practise" screenshot 1622×961'],
    notes: 'Values like 6.8L / 8.5L; units follow the facility setting (may be metres + km/h).'
  },

  // ── Foresight ──────────────────────────────────────────────────────────────
  {
    id: 'fsx-play-range',
    sim: 'Foresight FSX Play',
    mode: 'Driving range / Sports practice',
    values: { units: 'separate', direction: ['sign', 'L/R suffix'], theme: 'light-on-dark' },
    regions: [
      { name: 'Data tiles (bottom row)', x: 0.171, y: 0.843, w: 0.658, h: 0.137, grid: { cols: 8, rows: 1 }, label: 'above',
        defaults: ['Carry', 'Offline', 'Angle of Attack', 'Club Path', 'Sidespin', 'Side Angle', 'Spin Axis', 'Face to Path'],
        notes: 'Label, value, unit, then a small min/max bar at the bottom of each tile.' }
    ],
    customizable: true,
    confidence: 'measured',
    sources: ['friendlygolfer.com FSX Play driving range screenshot 800×450'],
    notes: 'FSX Play also shows a hole/target map top-right and club selector bottom-left.'
  },
  {
    id: 'fsx-pro-range',
    sim: 'Foresight FSX Pro / FSX 2020',
    mode: 'Range',
    values: { units: 'separate', direction: ['sign'], theme: 'dark-on-light' },
    regions: [
      { name: 'Data tiles (bottom row)', x: 0.229, y: 0.849, w: 0.709, h: 0.082, grid: { cols: 13, rows: 1 }, label: 'above',
        defaults: ['Ball Speed', 'Launch Angle', 'Launch Direction', 'Side Spin', 'Back Spin', 'Spin Rate', 'Club Speed', 'Efficiency', 'Angle of Attack', 'Club Path', 'Carry', 'Peak Height', 'Offline'],
        notes: 'White tiles. Label, value, unit, then average ± spread on the bottom line. Left panel (x 0–0.17) is the shot list with carry per shot.' }
    ],
    customizable: true,
    confidence: 'measured',
    sources: ['golfible.com FSX Pro range screenshot 1536×864'],
    notes: 'FSX 2020 has "old" (black) and "new" (white summary) tile styles. "Efficiency" = smash factor.'
  },

  // ── TruGolf E6 ─────────────────────────────────────────────────────────────
  {
    id: 'e6-connect-range',
    sim: 'TruGolf E6 Connect',
    mode: 'Practice range (current UI)',
    values: { units: 'inline', direction: ['sign', 'L/R prefix'], theme: 'light-on-dark' },
    regions: [
      { name: 'Shot Data column (left)', x: 0.020, y: 0.167, w: 0.105, h: 0.573, grid: { cols: 1, rows: 6 }, label: 'above',
        defaults: ['Distance', 'Carry', 'Launch', 'Ball Speed', 'Back Spin', 'Side Spin'],
        notes: 'Small label on top, big value with unit glued on (283.2y, 15.1°, 152.8mph), small session average underneath. "Shot Group Avg." card to its right.' }
    ],
    customizable: false,
    confidence: 'measured',
    sources: ['golfstead.com E6 Connect range screenshot 1534×862'],
    notes: 'Club data is limited with some monitors (e.g. Garmin R10 shows no path/face in E6). "Distance" = total.'
  },
  {
    id: 'e6-shot-analysis',
    sim: 'TruGolf E6 Connect',
    mode: 'Post-shot analysis screen',
    values: { units: 'separate', direction: ['words'], theme: 'dark-on-light' },
    regions: [
      { name: 'Top row', x: 0.234, y: 0.116, w: 0.423, h: 0.182, grid: { cols: 4, rows: 1 }, label: 'header',
        defaults: ['Distance', 'Carry', 'Launch Angle', 'Club Speed'] },
      { name: 'Right grid', x: 0.664, y: 0.116, w: 0.216, h: 0.756, grid: { cols: 2, rows: 4 }, label: 'header',
        defaults: ['Ball Speed', 'Shot #', 'Back Spin', 'Direction', 'Smash Factor', 'Club Face', 'Side Spin', 'Club Path'] }
    ],
    customizable: false,
    confidence: 'measured',
    sources: ['TruGolf TruFlight 2 post-shot screenshot 980×551'],
    notes: 'Red label header, value, then a word line for direction ("Left", "Square", "Outside In", "rpm (R)"). Read the word line for the sign.'
  },

  // ── Uneekor ────────────────────────────────────────────────────────────────
  {
    id: 'uneekor-refine-range',
    sim: 'Uneekor Refine / Refine+',
    mode: 'Driving range',
    values: { units: 'separate', direction: ['words', 'L/R prefix'], theme: 'light-on-dark' },
    regions: [
      { name: 'Data list (right)', x: 0.838, y: 0.129, w: 0.152, h: 0.604, grid: 'list', label: 'left',
        defaults: ['Ball Speed', 'Club Speed', 'Smash Factor', 'Side Angle', 'Launch Angle', 'Side Spin', 'Back Spin', 'Face Angle', 'Club Path'],
        notes: 'Three groups of rows (ball / spin / club). Label left in italics, value right, unit tiny. Side Spin shows L/R; Face Angle OPEN/CLOSED; Club Path IN-OUT/OUT-IN.' }
    ],
    customizable: false,
    confidence: 'measured',
    sources: ['Michael Little PGA — Uneekor Refine Range with Club data, 1920×1080'],
    notes: 'The Ball/Club Data popup (centre) repeats club path / face / spin with impact photos — ignore it for scanning.'
  },
  {
    id: 'uneekor-view-range',
    sim: 'Uneekor View',
    mode: 'Range (Multi View)',
    aspect: 1040 / 720,
    values: { units: 'separate', direction: ['L/R prefix'], theme: 'light-on-dark' },
    regions: [
      { name: 'Data tiles (bottom row)', x: 0.113, y: 0.883, w: 0.706, h: 0.104, grid: { cols: 11, rows: 1 }, label: 'above',
        defaults: ['Carry', 'Total', 'Club Speed', 'Ball Speed', 'Back Spin', 'Side Spin', 'Launch Ang.', 'Side Ang.', 'Smash Fac.', 'Club Path', 'F. to Path'],
        notes: 'Swing Tempo tile follows. Values like L143, R1.4°, L2.9°.' }
    ],
    customizable: true,
    confidence: 'approximate',
    sources: ['friendlygolfer.com Uneekor View range screenshot 1040×720 (windowed)'],
    notes: 'Measured on a windowed capture; recheck at full screen.'
  },

  // ── Awesome Golf ───────────────────────────────────────────────────────────
  {
    id: 'awesome-golf-shot-by-shot',
    sim: 'Awesome Golf',
    mode: 'Range — Shot by Shot (Detail view)',
    aspect: 3 / 2,
    values: { units: 'separate', direction: ['L/R prefix'], theme: 'light-on-dark' },
    regions: [
      { name: 'Data grid (right sidebar)', x: 0.714, y: 0.240, w: 0.278, h: 0.739, grid: { cols: 3, rows: 6 }, label: 'header',
        defaults: ['Carry', 'Total', 'Roll', 'Ball', 'Club', 'Smash', 'V. Launch', 'Height', 'Descent', 'H. Launch', 'Lateral', 'Attack', 'Spin', 'Spin Axis', '', 'Club Path', 'Face-Path', 'Face-Target'],
        notes: 'Colour-coded groups (red distance, green launch, blue spin/club). Row 5 has 2 wide cells (Spin, Spin Axis). Shot counter "8/8" + arrows above.' }
    ],
    customizable: false,
    confidence: 'measured',
    sources: ['Awesome Golf help centre — Shot by Shot (iPad, v3.9) 3600×2400'],
    notes: 'Measured on iPad (3:2). Windows/16:9 keeps the same right sidebar; recalibrate.'
  },

  // ── The Golf Club 2019 ─────────────────────────────────────────────────────
  {
    id: 'tgc-2019-shot-analysis',
    sim: 'The Golf Club 2019 (TGC)',
    mode: 'Shot Analysis screen',
    values: { units: 'inline', direction: ['words'], theme: 'dark-on-light' },
    regions: [
      { name: 'Data list (left card)', x: 0.053, y: 0.513, w: 0.390, h: 0.391, grid: 'list', label: 'left',
        defaults: ['Club Speed', 'Ball Speed', 'Smash Factor', 'Swing Path', 'Club Face', 'Deviation', 'Face Relative to Path', 'Ball Launch Angle'] },
      { name: 'Result tiles (bottom right)', x: 0.455, y: 0.682, w: 0.540, h: 0.230, grid: { cols: 4, rows: 1 }, label: 'below',
        defaults: ['Off Line', 'Distance', 'Carry', 'Bounce / Roll'] }
    ],
    customizable: false,
    confidence: 'measured',
    sources: ['clubupgolf.com TGC 2019 club data screenshot 900×506'],
    notes: 'Values with words + units ("In-Out 2°", "Closed 1.1°", "Left 4.29 YDS"). "Deviation" is the face impact spot, not offline.'
  }
]

// ── Label matching ──────────────────────────────────────────────────────────
/** Metrics the scanner can fill, plus extras that land in Shot.extra. */
// Every standard number is a metric since Dec 7 2026 (LmMetrics); only putt speed stays an extra
export type TileKey = keyof ShotMetrics | 'puttSpeed'

/**
 * OCR'd tile label → metric. Normalised (lower case, punctuation squashed)
 * before lookup. Order matters only for the carry variants (see CARRY_PRIORITY).
 */
const LABEL_ALIASES: Array<[TileKey, string[]]> = [
  ['clubSpeed', ['club speed', 'club spd', 'club head speed', 'clubhead speed', 'chs', 'club', 'club head speed mph', 'club speed mph']],
  ['ballSpeed', ['ball speed', 'ball spd', 'ball', 'ball speed mph']],
  ['smashFactor', ['smash factor', 'smash fac', 'smash', 'efficiency']],
  ['launchAngle', ['vla', 'launch angle', 'launch ang', 'launch', 'v launch', 'vertical launch', 'ball launch angle']],
  ['launchDirection', ['hla', 'launch direction', 'launch dir', 'h launch', 'horizontal launch', 'side angle', 'side ang', 'direction', 'ball path']],
  ['spinRate', ['total spin', 'spin rate', 'spin', 'spin ts']],
  ['backSpin', ['back spin', 'backspin']],
  ['sideSpin', ['side spin', 'sidespin']],
  ['spinAxis', ['spin axis', 'axis']],
  ['attackAngle', ['club aoa', 'aoa', 'angle of attack', 'attack angle', 'attack']],
  ['clubPath', ['club path', 'swing path', 'path']],
  ['faceAngle', ['face to target', 'face target', 'face angle', 'face ang', 'club face']],
  ['faceToPath', ['face to path', 'f to path', 'face path', 'face relative to path']],
  ['dynamicLoft', ['dynamic loft', 'dyn loft', 'club loft', 'loft']],
  ['spinLoft', ['spin loft']],
  ['height', ['peak height', 'max height', 'height', 'apex']],
  ['landingAngle', ['descent angle', 'descent', 'land angle', 'land ang', 'landing angle']],
  ['carry', ['carry lm', 'carry raw', 'carry', 'carry game', 'carry yds', 'carry yards']],
  ['total', ['total length', 'total distance', 'total', 'distance']],
  ['offline', ['offline raw', 'offline', 'off line', 'side', 'lateral', 'hor offset']],
  ['sideTotal', ['side tot', 'side total']],
  ['closureRate', ['closure rate', 'closing rate', 'cr impact', 'cr at impact']],
  ['impactOffset', ['hor impact', 'h impact', 'impact offset', 'horizontal impact']],
  ['impactHeight', ['vert impact', 'v impact', 'impact height', 'vertical impact']],
  ['curve', ['curve']],
  ['roll', ['roll']],
  ['hangTime', ['hang time', 'flight time', 'air time']],
  ['fromPin', ['from pin', 'dist to pin', 'distance to pin']],
  ['puttSpeed', ['putt speed']],
  ['dynamicLie', ['club lie', 'lie angle', 'lie', 'dyn lie', 'dynamic lie']],
  ['swingPlane', ['swing plane']],
  ['swingDirection', ['swing direction', 'swing dir']],
  ['lowPoint', ['low point', 'low point distance', 'low pt']]
]

const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const LABEL_MAP = new Map<string, TileKey>()
for (const [key, names] of LABEL_ALIASES) for (const n of names) if (!LABEL_MAP.has(norm(n))) LABEL_MAP.set(norm(n), key)

/** When several carry tiles are on screen, which to trust for grading (launch monitor first). */
export const CARRY_PRIORITY = ['carry lm', 'carry raw', 'carry', 'carry game']

/** Maps an OCR'd tile label to a metric, or null if unknown ("Score", "Shot #", …). */
export function matchTileLabel(label: string): TileKey | null {
  return LABEL_MAP.get(norm(label)) ?? null
}

// ── Value parsing ───────────────────────────────────────────────────────────
export interface ParsedValue {
  value: number
  /** Unit text found next to the number, lower case (yd, m, mph, km/h, rpm, °, ft, in) */
  unit?: string
}

/**
 * Parses a tile value into a signed number, using the Scorecard sign rules:
 * right / open / in-to-out = positive; left / closed / out-to-in = negative.
 * Handles "R1.4°", "6.8L", "L143", "In-Out 2°", "Closed 1.1°", "Left 4.29 YDS",
 * "283.2y", "3,000", "1' 4\"L" (→ feet). Returns null for "---", "-.-", blanks.
 */
export function parseTileValue(raw: string): ParsedValue | null {
  // A minus OCR read as a long dash, tilde, ± or underscore (Trackman at GLGC, Dec 3 2026: "±383")
  let s = raw.trim().replace(/[−–]/g, '-').replace(/^[—~±_]\s*(?=\d)/, '-').replace(/,/g, '')
  if (!s || /^[-.\s—]+$/.test(s)) return null
  let sign = 1
  const word = s.toLowerCase()
  if (/^(straight|square|center|centre|on line)$/.test(word)) return { value: 0 }
  if (/\b(left|closed|out-?in|outside in|draw)\b/.test(word)) sign = -1
  else if (/\b(right|open|in-?out|inside out|fade)\b/.test(word)) sign = 1
  // L/R as a prefix or suffix glued to the number
  const lr = s.match(/^([LR])\s*(?=[\d.])/i) ?? s.match(/(?<=[\d.°"'])\s*([LR])$/i)
  if (lr) sign = lr[1].toUpperCase() === 'L' ? -1 : 1
  // Trackman low point: "4.1A" = ahead of the ball, "2.0B" = behind (Dec 7 2026)
  const ab = s.match(/(?<=[\d."])\s*([AB])$/i)
  if (ab && !lr) sign = ab[1].toUpperCase() === 'B' ? -1 : 1
  // Feet + inches (Trackman "1' 4\"L")
  const fi = s.match(/(-?\d+)\s*'\s*(\d+(?:\.\d+)?)?\s*"?/)
  if (fi) {
    const feet = Math.abs(Number(fi[1])) + (fi[2] ? Number(fi[2]) / 12 : 0)
    return { value: sign * (Number(fi[1]) < 0 ? -feet : feet), unit: 'ft' }
  }
  const m = s.match(/(-?\d+(?:\.\d+)?)/)
  if (!m) return null
  let value = Number(m[1])
  if (value < 0) sign = 1 // an explicit minus wins
  value *= sign
  const after = s.slice((m.index ?? 0) + m[1].length).toLowerCase()
  const u = after.match(/km\/h|kmh|mph|rpm|yds?|yards?|ft|feet|mm\b|cm\b|in\b|m\b|°|deg/)
  let unit: string | undefined
  if (u) {
    const t = u[0]
    unit = t.startsWith('y') ? 'yd' : t === 'kmh' ? 'km/h' : t === 'deg' ? '°' : t === 'feet' ? 'ft' : t.trim()
  } else if (/^\s*y\b/.test(after)) unit = 'yd'
  else if (/^\s*"/.test(after)) unit = 'in'
  return { value, unit }
}

/** Converts metric units to the Scorecard's (yd, mph). Height stays in ft. */
const YARD_KEYS = new Set<TileKey>(['offline', 'carry', 'total', 'sideTotal', 'curve', 'roll', 'fromPin'])

export function toScorecardUnits(key: TileKey, p: ParsedValue): number {
  // Face impact in mm, low point in inches (Dec 7 2026)
  if (key === 'impactHeight' || key === 'impactOffset') return p.unit === 'in' ? p.value * 25.4 : p.unit === 'cm' ? p.value * 10 : p.value
  if (key === 'lowPoint') return p.unit === 'cm' ? p.value / 2.54 : p.unit === 'mm' ? p.value / 25.4 : p.value
  if (p.unit === 'km/h') return p.value * 0.621371
  if (p.unit === 'm') return key === 'height' ? p.value * 3.28084 : p.value * 1.09361
  if (p.unit === 'ft' && YARD_KEYS.has(key)) return p.value / 3
  return p.value
}
