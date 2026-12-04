/**
 * Checks for the screen reader (src/shared/screenTiles.ts) on made-up OCR
 * output shaped like GSPro's and Trackman's tiles.
 * Run: npx tsx src/shared/screenTilesChecks.ts
 */
import { readScreen, checkReading, readingKey, regionsFromTiles, DecimalMemory, blackAndWhite, type OcrLine } from './screenTiles'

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
// Dec 3 2026: a lost decimal is put back when the number can't be real otherwise
check('lost decimal put back (1475 → 147.5)', gx.metrics.ballSpeed === 147.5 && gxi?.kind !== 'bad-values', { m: gx.metrics, gxi })
const gy = readScreen(gsproPanel([['Ball Speed', '9999'], ['VLA', '14.3'], ['Total Spin', '3250'], ['Carry (raw)', '256']]), { value: 'above' })
const gyi = checkReading(gy, 'gspro')
check('bad value popup (impossible even with a point)', gyi?.kind === 'bad-values' && gyi.severity === 'stop' && gyi.odd[0].includes('Ball Speed') && gy.metrics.ballSpeed === undefined, gyi)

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


// ── Trackman at GLGC (Dec 3 2026): decimal points and minus signs lost ──
{
  const cols: Array<[string, string, string]> = [
    ['Club Speed', '74.3', 'mph'], ['Ball Speed', '972', 'mph'], ['Spin Rate', '5788', 'rpm'], ['Carry', '453', 'yds'],
    ['Launch Ang.', '185', 'deg'], ['Launch Dir.', '±383', 'deg'], ['Spin Axis', '151', 'deg'], ['Smash', '131', '']
  ]
  const tm: OcrLine[] = [{ words: [] }, { words: [] }, { words: [] }]
  cols.forEach(([name, value, unit], i) => {
    const x = 10 + i * 120
    tm[0].words.push(...label(name, x, 900, 12).words)
    tm[1].words.push({ t: value, x: x + 5, y: 918, w: value.length * 13, h: 22 })
    if (unit) tm[2].words.push({ t: unit, x: x + 10, y: 946, w: unit.length * 7, h: 11 })
  })
  const r = readScreen(tm, { value: 'below' })
  check('trackman decimals put back', r.metrics.ballSpeed === 97.2 && r.metrics.carry === 45.3 && r.metrics.launchAngle === 18.5 && r.metrics.spinAxis === 15.1 && r.metrics.spinRate === 5788 && r.metrics.clubSpeed === 74.3, r.metrics)
  check('trackman minus read as ± → −38.3', r.metrics.launchDirection === -38.3, r.metrics)
  check('trackman smash 131 → 1.31', r.metrics.smashFactor === 1.31, r.metrics)
  check('trackman all sane → no bad-values', checkReading(r, 'trackman-tps')?.kind !== 'bad-values', checkReading(r, 'trackman-tps'))

  // A wrong spin axis alone doesn't stop the shot: it's left out, the rest is saved
  const tm2: OcrLine[] = JSON.parse(JSON.stringify(tm))
  tm2[1].words[6].t = '9991'
  const r2 = readScreen(tm2, { value: 'below' })
  const i2 = checkReading(r2, 'trackman-tps')
  check('odd spin axis → warn, shot kept without it', i2?.kind === 'bad-values' && i2.severity === 'warn' && r2.metrics.spinAxis === undefined && r2.metrics.ballSpeed === 97.2, { i2, m: r2.metrics })
}

// ── Decimal formats learned from readings that kept their point ──
{
  const mem = new DecimalMemory()
  const one = (v: string): OcrLine[] => gsproPanel([['Ball Speed', v], ['VLA', '14.3'], ['Total Spin', '3250'], ['Carry (raw)', '156']])
  for (const v of ['143.2', '141.8', '144.0']) mem.observe(readScreen(one(v), { value: 'above' }))
  const f = mem.formats()
  check('learned: ball speed has 1 decimal', f.ballSpeed === 1, f)
  check('unknown format: a real whole number stays (104)', readScreen(one('104'), { value: 'above' }).metrics.ballSpeed === 104)
  const r = readScreen(one('1427'), { value: 'above', decimals: f })
  check('learned format puts the point back (1427 → 142.7)', r.metrics.ballSpeed === 142.7, r.metrics)
  for (let i = 0; i < 8; i++) mem.observe(readScreen(one('150'), { value: 'above' }))
  check('carry never shows a point → whole numbers', mem.formats().carry === 0, mem.formats())
}

// ── Black and white: bright text on a dark tile → black text on white ──
{
  const w = 10, h = 4
  const px = new Uint8Array(w * h * 4)
  for (let i = 0; i < w * h; i++) {
    const text = i % w < 3 // a third of each row is orange text
    px[i * 4] = text ? 0 : 40; px[i * 4 + 1] = text ? 140 : 30; px[i * 4 + 2] = text ? 255 : 20; px[i * 4 + 3] = 255
  }
  const bw = blackAndWhite(px, w, h)
  check('b/w: text black, background white', bw[0] === 0 && bw[5 * 4] === 255 && bw[3] === 255, Array.from(bw.slice(0, 24)))
}

console.log(`${passed} passed, ${failed} failed`)
if (failed) process.exitCode = 1
