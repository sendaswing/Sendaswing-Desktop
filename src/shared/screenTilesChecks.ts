/**
 * Checks for the screen reader (src/shared/screenTiles.ts) on made-up OCR
 * output shaped like GSPro's and Trackman's tiles.
 * Run: npx tsx src/shared/screenTilesChecks.ts
 */
import { readScreen, checkReading, readingKey, regionsFromTiles, type OcrLine } from './screenTiles'

let failed = 0
let passed = 0
const check = (name: string, ok: boolean, detail?: unknown): void => {
  if (ok) passed++
  else { failed++; console.log('FAIL', name, JSON.stringify(detail, null, 1)) }
}

/** One OCR line from words placed left to right (x positions given), all at row y. */
function line(y: number, h: number, words: Array<[string, number]>): OcrLine {
  return { words: words.map(([t, x]) => ({ t, x, y, w: Math.max(8, t.length * h * 0.55), h })) }
}

/** Words of one label placed like real text: each word right after the last, small gap. */
function label(text: string, x: number, y: number, h: number): OcrLine {
  const words: OcrLine['words'] = []
  let at = x
  for (const t of text.split(' ')) {
    const w = t.length * h * 0.55
    words.push({ t, x: at, y, w, h })
    at += w + h * 0.35
  }
  return { words }
}

/**
 * GSPro side panel: 2 columns of tiles, big number (h 34) on top, small label
 * (h 14) underneath. Panel at x≈1612 (right side of 1920×1080).
 */
function gsproPanel(tiles: Array<[string, string]>, x0 = 1612): OcrLine[] {
  const out: OcrLine[] = []
  const labelLine = label
  tiles.forEach(([name, value], i) => {
    const label = name
    const col = i % 2
    const row = Math.floor(i / 2)
    const x = x0 + col * 142
    const y = 100 + row * 70
    out.push(line(y, 34, [[value, x + 20]]))
    // OCR may read both columns' labels as one line: put them together per row
    if (col === 0) out.push(labelLine(label, x + 10, y + 42, 14))
    else out[out.length - 2].words.push(...labelLine(label, x + 10, y + 42, 14).words)
  })
  return out
}

// ── GSPro, all tiles needed ──
const g = readScreen(gsproPanel([
  ['Ball Speed', '147.5'], ['VLA', '14.3'],
  ['HLA', '-2.3'], ['Total Spin', '3,250'],
  ['Spin Axis', '-13.2'], ['Carry (raw)', '256.5'],
  ['Club Speed', '104.2'], ['Carry (game)', '262.0'],
  ['Offline (raw)', '-12.0'], ['Face to Target', '-1.1']
]), { value: 'above' })
check('gspro ball speed', g.metrics.ballSpeed === 147.5, g)
check('gspro launch', g.metrics.launchAngle === 14.3 && g.metrics.launchDirection === -2.3, g.metrics)
check('gspro spin', g.metrics.spinRate === 3250 && g.metrics.spinAxis === -13.2, g.metrics)
check('gspro carry raw wins', g.metrics.carry === 256.5, { m: g.metrics, t: g.tiles.filter((t) => t.key === 'carry') })
check('gspro club', g.metrics.clubSpeed === 104.2 && g.metrics.faceAngle === -1.1 && g.metrics.offline === -12, g.metrics)
check('gspro smash', g.metrics.smashFactor === 1.42, g.metrics)
check('gspro no issue', checkReading(g, 'gspro') === null, checkReading(g, 'gspro'))

// ── GSPro default range tiles: no ball speed → "change the tiles" ──
const gd = readScreen(gsproPanel([
  ['Side Spin', '-640'], ['Club Path', '2.1'], ['VLA', '17.0'], ['Back Spin', '6,400'],
  ['HLA', '1.0'], ['Club AoA', '-4.1'], ['Offline (raw)', '3.0'], ['Face to Target', '0.5']
]), { value: 'above' })
const gdi = checkReading(gd, 'gspro')
check('gspro defaults → missing Ball Speed', gdi?.kind === 'missing' && gdi.severity === 'stop' && gdi.needed.includes('Ball Speed') && gdi.needed.length === 1, gdi)
check('gspro defaults back+side spin', gd.metrics.spinRate === 6432 && gd.metrics.spinAxis === -5.7, gd.metrics)

// ── GSPro: tiles showing but "---" before the first shot: tiles count as seen ──
const gb = readScreen(gsproPanel([['Ball Speed', '---'], ['VLA', '---'], ['Total Spin', '---'], ['Carry (raw)', '---']]), { value: 'above' })
check('gspro dashes: no shot, no issue', gb.metrics.ballSpeed === undefined && gb.tiles.length === 4 && checkReading(gb, 'gspro')?.severity !== 'stop', { tiles: gb.tiles, issue: checkReading(gb, 'gspro') })

// ── OCR misreads O/l in numbers, and a misread decimal (1475) ──
const go = readScreen(gsproPanel([['Ball Speed', '1O7.5'], ['VLA', '2l.3'], ['Total Spin', '7000'], ['Carry (raw)', '150']]), { value: 'above' })
check('ocr O→0, l→1', go.metrics.ballSpeed === 107.5 && go.metrics.launchAngle === 21.3, go.metrics)
const gx = readScreen(gsproPanel([['Ball Speed', '1475'], ['VLA', '14.3'], ['Total Spin', '3250'], ['Carry (raw)', '256']]), { value: 'above' })
const gxi = checkReading(gx, 'gspro')
check('bad value popup', gxi?.kind === 'bad-values' && gxi.odd[0].includes('Ball Speed'), gxi)

// ── GSPro in metric ──
const gm = readScreen(gsproPanel([['Ball Speed', '237'], ['VLA', '14'], ['Total Spin', '3000'], ['Carry (raw)', '234']]), { value: 'above', metric: true })
check('gspro metric', Math.abs((gm.metrics.ballSpeed ?? 0) - 147.3) < 0.2 && Math.abs((gm.metrics.carry ?? 0) - 255.9) < 0.2, gm.metrics)

// ── Nothing on screen ──
check('no tiles', checkReading(readScreen([line(500, 30, [['PRACTICE', 800], ['RANGE', 960]])], { value: 'above' }), 'gspro')?.kind === 'no-tiles')

// ── Trackman TPS strip: label row (h 12), value row (h 22), unit row (h 11), one OCR line per row ──
const tpsCols: Array<[string, string, string]> = [
  ['Club Speed', '87.1', 'mph'], ['Ball Speed', '121.9', 'mph'], ['Spin Rate', '6630', 'rpm'], ['Carry', '165.2', 'yds'],
  ['Launch Ang.', '17.8', 'deg'], ['Launch Dir.', '0.3', 'deg'], ['Side', '3.1L', 'yds'], ['Spin Axis', '-2.3', 'deg'], ['Height', '88', 'ft']
]
const tps: OcrLine[] = [{ words: [] }, { words: [] }, { words: [] }]
tpsCols.forEach(([name, value, unit], i) => {
  const x = 10 + i * 120
  tps[0].words.push(...label(name, x, 900, 12).words)
  tps[1].words.push({ t: value, x: x + 5, y: 918, w: value.length * 13, h: 22 })
  tps[2].words.push({ t: unit, x: x + 10, y: 946, w: unit.length * 7, h: 11 })
})
const t = readScreen(tps, { value: 'below' })
check('tps values', t.metrics.clubSpeed === 87.1 && t.metrics.ballSpeed === 121.9 && t.metrics.spinRate === 6630 && t.metrics.carry === 165.2, t.metrics)
check('tps launch', t.metrics.launchAngle === 17.8 && t.metrics.launchDirection === 0.3 && t.metrics.spinAxis === -2.3, t.metrics)
check('tps side L', t.metrics.offline === -3.1 && t.metrics.height === 88, t.metrics)
check('tps ok', checkReading(t, 'trackman-tps') === null, checkReading(t, 'trackman-tps'))

// ── Trackman Range in metres / km/h, value with separate L word ──
const tr: OcrLine[] = [
  { words: [...label('Carry', 80, 150, 18).words, ...label('Ball Speed', 380, 150, 18).words] },
  line(185, 40, [['150.0', 80], ['196.2', 380]]),
  line(232, 16, [['m', 100], ['km/h', 400]]),
  { words: [...label('Launch Ang.', 80, 300, 18).words, ...label('Side', 380, 300, 18).words] },
  line(335, 40, [['18.1', 80], ['6.8', 380], ['L', 452]]),
  line(382, 16, [['deg', 100], ['m', 400]])
]
const trr = readScreen(tr, { value: 'below' })
check('range metric units', Math.abs((trr.metrics.carry ?? 0) - 164) < 0.2 && Math.abs((trr.metrics.ballSpeed ?? 0) - 121.9) < 0.2 && trr.metrics.launchAngle === 18.1, trr)
check('range side m L', Math.abs((trr.metrics.offline ?? 0) + 7.4) < 0.1, trr.metrics)
const tri = checkReading(trr, 'trackman-range')
check('range: no spin but carry → ok to grade, suggests more', tri?.severity === 'warn' && tri.needed.includes('Spin Rate'), tri)

// ── New-shot key and watch regions ──
check('reading key', readingKey(g.metrics) !== readingKey(t.metrics) && readingKey(g.metrics) === readingKey({ ...g.metrics }))
const regs = regionsFromTiles([{ x: 20, y: 100, w: 260, h: 400 }, { x: 1620, y: 100, w: 280, h: 400 }, { x: 1640, y: 520, w: 100, h: 60 }], 1920, 1080)
check('regions: two panels kept apart', regs.length === 2 && regs.every((r) => r.w < 0.25), regs)

console.log(`${passed} passed, ${failed} failed`)
if (failed) process.exitCode = 1
