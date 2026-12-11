/**
 * Checks for the screen reader (src/shared/screenTiles.ts) on made-up OCR
 * output shaped like GSPro's and Trackman's tiles.
 * Run: npx tsx src/shared/screenTilesChecks.ts
 */
import { readScreen, checkReading, readingKey, regionsFromTiles, sameShot, screenShotMetrics, crossCheck, DecimalMemory, blackAndWhite, findClubText, clubRegion, identifySim, type OcrLine } from './screenTiles'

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

// ── The club on the sim's screen (Dec 4 2026: a suggestion only) ──
{
  const club = (lines: OcrLine[], loose = false): string => findClubText(lines, { loose })?.club ?? ''
  check('club: "7 Iron"', club([label('7 Iron', 60, 980, 30)]) === '7i')
  check('club: glued "7Iron"', club([line(980, 30, [['7Iron', 60]])]) === '7i')
  check('club: "Driver"', club([label('Driver', 60, 980, 30)]) === 'DR')
  check('club: "Pitching Wedge"', club([label('Pitching Wedge', 60, 980, 30)]) === 'PW')
  check('club: "3 Wood" next to a value', club([line(980, 30, [['3', 60], ['Wood', 80], ['245', 400]])]) === '3W')
  check('club: tiles alone are no club', club(gsproPanel([['Club Speed', '92.1'], ['Ball Speed', '131.0'], ['Carry (raw)', '165']])) === '')
  check('club: short code ignored on the whole screen', club([label('I7', 60, 980, 30)]) === '')
  check('club: GSPro code in the learned area', club([label('I7', 60, 980, 30)], true) === '7i')
  check('club: "PW" in the learned area', club([label('PW', 60, 980, 30)], true) === 'PW')
  check('club: a bag menu (several clubs) = none', club([label('7 Iron', 60, 900, 24), label('8 Iron', 60, 940, 24)]) === '')
  check('club: a launch angle is not a 56 deg wedge', club([line(980, 30, [['56°', 60]])], true) === '')
  const r = clubRegion({ x: 60, y: 980, w: 90, h: 30 }, 1920, 1080)
  check('club area stays on the screen and holds the text', r.x >= 0 && r.y >= 0 && r.x + r.w <= 1 && r.y + r.h <= 1 && r.x * 1920 <= 60 && (r.x + r.w) * 1920 >= 150, r)
}

// ── Which sim is this? (Dec 4 2026: never assume GSPro) ──
{
  const gs = identifySim(gsproPanel([['Ball Speed', '131.0'], ['VLA', '14.3'], ['Total Spin', '3250'], ['Carry (raw)', '165'], ['HLA', '-1.2'], ['Spin Axis', '3.4']]), 1920, 1080)
  check('identify: GSPro panel → GSPro, numbers above labels', gs.match?.scanSim === 'gspro' && gs.value === 'above', gs.match)
  check('identify: GSPro numbers read', gs.read.metrics.ballSpeed === 131 && gs.read.metrics.carry === 165, gs.read.metrics)
  const tm = identifySim(tps, 1920, 1080)
  check('identify: Trackman strip → Trackman TPS, numbers below labels', tm.match?.scanSim === 'trackman-tps' && tm.value === 'below', tm.match)
  check('identify: Trackman numbers read', tm.read.metrics.ballSpeed === 121.9 && tm.read.metrics.carry === 165.2, tm.read.metrics)
  const none = identifySim([line(500, 30, [['PRACTICE', 800], ['RANGE', 960]])], 1920, 1080)
  check('identify: nothing on screen → no match', none.match === null && none.read.tiles.length === 0, none)
}

// ── One shot read twice / reads that aren't shots (Dec 5 2026, BEEF) ──
{
  const a = { ballSpeed: 106.3, launchAngle: 19.2, spinRate: 5200, carry: 3 }
  const b = { ballSpeed: 106.3, launchAngle: 19.2, spinRate: 5200 }
  check('same shot: same ball speed + launch + spin, carry differs', sameShot(a, b))
  check('new shot: different ball speed', !sameShot(a, { ...b, ballSpeed: 104.9 }))
  check('new shot: same speed, different launch', !sameShot(a, { ...b, launchAngle: 17.0 }))
  check('putt / placement / misread under 20 mph is not a shot', screenShotMetrics({ ballSpeed: 15 }) === null && screenShotMetrics({ ballSpeed: 3 }) === null)
  const bad = screenShotMetrics(a)
  check('3 yd at 106 mph: carry dropped, shot kept', !!bad && bad.carry === undefined && bad.ballSpeed === 106.3, bad)
  const top = screenShotMetrics({ ballSpeed: 89.5, carry: 14.2 })
  check('a real top (14 yd at 89.5 mph) keeps its carry', top?.carry === 14.2, top)
}

// ── GSPro connector window, read as a window (Dec 5 2026, BEEF GC3, club data off) ──
{
  const k = 2 // window pictured at ~2× (920 px → 1840)
  const L = (t: string, x: number, y: number): OcrLine => label(t, x * k, y * k, 11 * k)
  const V = (t: string, cxp: number, cyp: number): OcrLine => {
    const h = 30 * k
    const w = t.length * h * 0.55
    return { words: [{ t, x: cxp * k - w / 2, y: cyp * k - h / 2, w, h }] }
  }
  const lines: OcrLine[] = [
    L('Ball Speed (mph)', 28, 161), V('63.2', 121, 205), L('Spin Axis', 233, 161), V('-15.9', 326, 205),
    L('VLA', 28, 246), V('26.6', 121, 290), L('Spin(TS)', 233, 246), V('7875', 326, 290),
    L('HLA', 28, 331), V('2.5', 121, 376), L('Carry(yds)', 233, 331), V('--', 326, 376),
    L('Club Head Speed (mph)', 500, 169), V('0.0', 593, 197), L('AoA', 710, 169), V('0.0', 803, 197),
    L('Path', 500, 229), V('0.0', 593, 258), L('Face to Target', 710, 229), V('0.0', 803, 258),
    L('Loft', 500, 290), V('0.0', 593, 319), L('Closing Rate', 500, 411), V('0.0', 593, 440)
  ]
  const id = identifySim(lines, 920 * k, 505 * k)
  check('connector: Shot Data tab recognised, numbers under labels', id.match?.layoutId === 'gspro-connect-shot-data' && id.value === 'below', { match: id.match, value: id.value })
  const m = id.read.metrics
  check('connector: ball numbers read', m.ballSpeed === 63.2 && m.launchAngle === 26.6 && m.spinRate === 7875 && m.launchDirection === 2.5 && m.spinAxis === -15.9, m)
  const sent = screenShotMetrics(m)
  check('connector: club data 0.0 (off) is dropped, not sent as zeros', !!sent && sent.clubSpeed === undefined && sent.clubPath === undefined && sent.faceAngle === undefined && sent.ballSpeed === 63.2, sent)
}

// ── Dec 7 2026: Trackman's extra tiles are standard numbers now (not extras) ──
{
  const cols: Array<[string, string, string]> = [
    ['Ball Speed', '110.2', 'mph'], ['Carry', '154.0', 'yds'], ['Spin Loft', '24.5', 'deg'], ['Swing Plane', '62.1', 'deg'],
    ['Low Point', '3.9A', 'in'], ['Hang Time', '6.1', 's'], ['Dyn. Lie', '0.8', 'deg'], ['Curve', '6.3L', 'yds']
  ]
  const tm: OcrLine[] = [{ words: [] }, { words: [] }, { words: [] }]
  cols.forEach(([name, value, unit], i) => {
    const x = 10 + i * 120
    tm[0].words.push(...label(name, x, 900, 12).words)
    tm[1].words.push({ t: value, x: x + 5, y: 918, w: value.length * 13, h: 22 })
    if (unit) tm[2].words.push({ t: unit, x: x + 10, y: 946, w: unit.length * 7, h: 11 })
  })
  const r = readScreen(tm, { value: 'below' })
  const m = r.metrics
  check('trackman extras read as standard numbers', m.spinLoft === 24.5 && m.swingPlane === 62.1 && m.lowPoint === 3.9 && m.hangTime === 6.1 && m.dynamicLie === 0.8 && m.curve === -6.3 && !Object.keys(r.extra).length, { m, extra: r.extra })
}

// ── Dec 10 2026, Granite Links session 1 (GSPro connector): real reads that were wrong ──
{
  // One dotted read must not turn a whole-number tile into tenths
  const mem = new DecimalMemory()
  const one = (v: string): OcrLine[] => gsproPanel([['Ball Speed', '69.0'], ['VLA', '31.6'], ['Total Spin', '8515'], ['Peak Height', v]])
  for (const v of ['53', '55', '45', '49', '5.3']) mem.observe(readScreen(one(v), { value: 'above' }))
  check('one dotted height among whole numbers: no decimal learned', mem.formats().height === undefined, mem.formats())

  const shot = (m: Record<string, number>): Record<string, number | undefined> => { const c = { ...m }; crossCheck(c); return c }
  const gw = shot({ ballSpeed: 87.5, launchAngle: 29.7, launchDirection: 4, spinRate: 7494, spinAxis: -10.3, dynamicLoft: 63.6, spinLoft: 70.1, height: 8.3, landingAngle: 52.2, carry: 107.1, total: 109.3, curve: 83.67, sideTotal: 48.4 })
  check('GW: loft 63.6 / spin loft 70.1 / curve 83.7 / side 48.4 dropped, apex 8.3 → 83',
    gw.dynamicLoft === undefined && gw.spinLoft === undefined && gw.curve === undefined && gw.sideTotal === undefined && gw.height === 83 && gw.carry === 107.1, gw)
  const nine = shot({ ballSpeed: 100.4, launchAngle: 23.1, launchDirection: -0.6, spinAxis: -10.8, dynamicLoft: 4, spinLoft: 36.1, carry: 130.6, total: 132.9, height: 85, landingAngle: 49.3 })
  check('9i: dynamic loft 4 dropped, good apex 85 ft and spin loft kept', nine.dynamicLoft === undefined && nine.spinLoft === 36.1 && nine.height === 85, nine)
  const seven = shot({ ballSpeed: 118.7, launchAngle: 22.4, dynamicLoft: 27.8, spinLoft: -8.2, carry: 162.3, height: 120, landingAngle: 53.9 })
  check('7i: spin loft −8.2 dropped', seven.spinLoft === undefined && seven.dynamicLoft === 27.8, seven)
  const pw = shot({ ballSpeed: 96.1, launchAngle: 27.6, carry: 121.5, height: 2, landingAngle: 52.6 })
  check('PW: apex 2 ft dropped', pw.height === undefined, pw)
  const dr = shot({ ballSpeed: 156.9, clubSpeed: 104.3, smashFactor: 1.5, launchAngle: 18.2, launchDirection: 3.1, spinAxis: 2.4, dynamicLoft: 20.3, spinLoft: 14.6, attackAngle: 7.05, carry: 258.3, total: 264.4, height: 162, landingAngle: 51.6, sideTotal: 20 })
  check('a good driver keeps every number', JSON.stringify(dr) === JSON.stringify({ ballSpeed: 156.9, clubSpeed: 104.3, smashFactor: 1.5, launchAngle: 18.2, launchDirection: 3.1, spinAxis: 2.4, dynamicLoft: 20.3, spinLoft: 14.6, attackAngle: 7.05, carry: 258.3, total: 264.4, height: 162, landingAngle: 51.6, sideTotal: 20 }), dr)
  const smash = shot({ ballSpeed: 61.5, clubSpeed: 64, smashFactor: 0.6 })
  check('smash that disagrees with ball ÷ club is worked out', smash.smashFactor === 0.96, smash)
}

// ── Dec 10 2026, Granite Links: Trackman's full-screen numbers screen (taken for the GSPro connector) ──
{
  // 3 rows × 7 big tiles over a 1920×1080 screen: label on top, number, unit underneath
  const tiles: Array<[string, string, string]> = [
    ['Club Speed', '83.2', 'mph'], ['Ball Speed', '116.6', 'mph'], ['Smash Fac.', '1.40', ''], ['Launch Ang.', '19.9', 'deg'], ['Launch Dir.', '1.9', 'deg'], ['Spin Rate', '5387', 'rpm'], ['Spin Axis', '-4.8', 'deg'],
    ['Attack Angle', '-3.0', 'deg'], ['Club Path', '2.4', 'deg'], ['Face Angle', '0.4', 'deg'], ['Face to Path', '-2.0', 'deg'], ['Dyn. Loft', '24.5', 'deg'], ['Spin Loft', '28.1', 'deg'], ['Low Point', '1.4A', 'in'],
    ['Height', '101', 'ft'], ['Carry', '165.9', 'yds'], ['Total', '169.8', 'yds'], ['Side', '4.2R', 'yds'], ['Side Tot.', '', ''], ['Land. Angle', '49.0', 'deg'], ['Hang Time', '6.22', 's']
  ]
  const lines: OcrLine[] = []
  tiles.forEach(([name, value, unit], i) => {
    const col = i % 7
    const row = Math.floor(i / 7)
    const x = 40 + col * 270
    const y = 120 + row * 310
    lines.push(label(name, x + 30, y, 22))
    if (value) lines.push({ words: [{ t: value, x: x + 60, y: y + 60, w: value.length * 28, h: 56 }] })
    if (unit) lines.push({ words: [{ t: unit, x: x + 80, y: y + 140, w: unit.length * 11, h: 18 }] })
  })
  const id = identifySim(lines, 1920, 1080)
  check('Trackman numbers screen → Trackman TPS, not the GSPro connector', id.match?.layoutId === 'trackman-tps-numbers' && id.match.scanSim === 'trackman-tps' && id.value === 'below' && !id.leftLabels, { match: id.match, value: id.value, left: id.leftLabels })
  const m = id.read.metrics
  check('Trackman numbers read in their own tiles', m.ballSpeed === 116.6 && m.carry === 165.9 && m.height === 101 && m.landingAngle === 49 && m.offline === 4.2 && m.spinRate === 5387 && m.hangTime === 6.22, m)
  check('a tile with no number takes nobody else\'s (Side Tot. stays empty)', m.sideTotal === undefined, m)
}

console.log(`${passed} passed, ${failed} failed`)
if (failed) process.exitCode = 1
