/**
 * Checks for the launch monitor shot readers (src/shared/launchMonitor.ts).
 * Run: npx tsx src/shared/launchMonitorChecks.ts
 */
import {
  JsonStream, clubFromGarmin, clubFromGsproCode, clubToGsproCode, parseSigned, readAnyJson, readCsv,
  readGarminBall, readGarminClub, readOpenConnect, cleanLmConfig, finishMetrics
} from './launchMonitor'

let failed = 0
let passed = 0
function check(name: string, ok: boolean, detail?: unknown): void {
  if (ok) passed++
  else { failed++; console.log('FAIL', name, detail ?? '') }
}
const near = (a: number | undefined, b: number, tol = 0.11): boolean => a !== undefined && Math.abs(a - b) <= tol

// parseSigned
check('plain', parseSigned('12.5') === 12.5)
check('L suffix', parseSigned('12.5 L') === -12.5)
check('L prefix', parseSigned('L3') === -3)
check('R suffix', parseSigned('4.2R') === 4.2)
check('thousands', parseSigned('2,345') === 2345)
check('decimal comma', parseSigned('12,5') === 12.5)
check('unit', parseSigned('158.2 mph') === 158.2)
check('dash', parseSigned('-') === undefined)
check('neg', parseSigned('-3.1') === -3.1)

// clubs
check('gspro I7', clubFromGsproCode('I7') === '7i', clubFromGsproCode('I7'))
check('gspro W3', clubFromGsproCode('W3') === '3W')
check('gspro H4', clubFromGsproCode('H4') === '4H')
check('gspro DR', clubFromGsproCode('DR') === 'DR')
check('gspro PW', clubFromGsproCode('PW') === 'PW')
check('gspro PT', clubFromGsproCode('PT') === 'PUTT')
check('to gspro 7i', clubToGsproCode('7i') === 'I7')
check('to gspro 3W', clubToGsproCode('3W') === 'W3')
check('to gspro 56deg', clubToGsproCode('56deg') === 'SW')
check('garmin 7Iron', clubFromGarmin('7Iron') === '7i', clubFromGarmin('7Iron'))
check('garmin 3Wood', clubFromGarmin('3Wood') === '3W', clubFromGarmin('3Wood'))
check('garmin 4Hybrid', clubFromGarmin('4Hybrid') === '4H', clubFromGarmin('4Hybrid'))
check('garmin Driver', clubFromGarmin('Driver') === 'DR', clubFromGarmin('Driver'))
check('garmin PitchingWedge', clubFromGarmin('PitchingWedge') === 'PW', clubFromGarmin('PitchingWedge'))
check('garmin SandWedge', clubFromGarmin('SandWedge') === 'SW', clubFromGarmin('SandWedge'))
check('garmin Putter', clubFromGarmin('Putter') === 'PUTT')
check('garmin Unknown', clubFromGarmin('Unknown') === '')

// OpenConnect (the example message from gsprogolf.com)
const oc = readOpenConnect({
  DeviceID: 'GSPro LM 1.1', Units: 'Yards', ShotNumber: 13, APIversion: '1',
  BallData: { Speed: 147.5, SpinAxis: -13.2, TotalSpin: 3250.0, BackSpin: 2500.0, SideSpin: -800.0, HLA: 2.3, VLA: 14.3, CarryDistance: 256.5 },
  ClubData: { Speed: 0.0, AngleOfAttack: 0.0, FaceToTarget: 0.0, Lie: 0.0, Loft: 0.0, Path: 0.0, SpeedAtImpact: 0.0, VerticalFaceImpact: 0.0, HorizontalFaceImpact: 0.0, ClosureRate: 0.0 },
  ShotDataOptions: { ContainsBallData: true, ContainsClubData: true, LaunchMonitorIsReady: true, LaunchMonitorBallDetected: true, IsHeartBeat: false }
})
check('oc shot', oc.shot && !oc.heartbeat)
check('oc ball', oc.metrics.ballSpeed === 147.5 && oc.metrics.spinAxis === -13.2 && oc.metrics.spinRate === 3250 && oc.metrics.launchDirection === 2.3 && oc.metrics.launchAngle === 14.3 && oc.metrics.carry === 256.5, oc.metrics)
check('oc zero club dropped', oc.metrics.clubSpeed === undefined && oc.metrics.faceAngle === undefined, oc.metrics)
check('oc number', oc.shotNumber === 13 && oc.device === 'GSPro LM 1.1')
const hb = readOpenConnect({ DeviceID: 'x', ShotDataOptions: { ContainsBallData: false, ContainsClubData: false, IsHeartBeat: true, LaunchMonitorIsReady: true } })
check('oc heartbeat', hb.heartbeat && !hb.shot && hb.ready === true)
const ocClub = readOpenConnect({
  BallData: { Speed: 120, SpinAxis: 2, BackSpin: 6000, SideSpin: 200, HLA: -1, VLA: 17 },
  ClubData: { Speed: 87, AngleOfAttack: -4, FaceToTarget: 1.5, Path: 3.0, Loft: 22 },
  ShotDataOptions: { ContainsBallData: true, ContainsClubData: true }
})
check('oc spin from parts', near(ocClub.metrics.spinRate, 6003, 1), ocClub.metrics)
check('oc club', ocClub.metrics.clubSpeed === 87 && ocClub.metrics.faceToPath === -1.5 && near(ocClub.metrics.smashFactor, 1.38, 0.01), ocClub.metrics)
const ocM = readOpenConnect({ Units: 'Meters', BallData: { Speed: 120, SpinAxis: 0, TotalSpin: 5000, HLA: 0, VLA: 15, CarryDistance: 150 }, ShotDataOptions: { ContainsBallData: true } })
check('oc meters carry', near(ocM.metrics.carry, 164), ocM.metrics)

// JSON stream: two messages in one packet, one split across packets, junk between
const js = new JsonStream()
const a = js.feed('{"A":1}{"B":"x}y"}  {"C":')
const b = js.feed('{"D":2}}\n{"E":3')
const c = js.feed('}')
check('stream', a.length === 2 && b.length === 1 && c.length === 1 && (b[0] as any).C.D === 2 && (a[1] as any).B === 'x}y', { a, b, c })

// Garmin: R10 sends SpinAxis 0–360 (353.4 → 6.6 right, as the open-source connectors flip it)
const g = readGarminBall({ BallSpeed: 103.35501, LaunchAngle: 17.773596, LaunchDirection: -5.006505, SpinAxis: 353.39822, TotalSpin: 4721.594 })
check('garmin ball', g.metrics.ballSpeed === 103.35501 && near(g.metrics.spinAxis, 6.6) && g.metrics.launchDirection === -5.006505, g.metrics)
const g2 = readGarminBall({ BallSpeed: 100, SpinAxis: 4 })
check('garmin axis left', near(g2.metrics.spinAxis, -4), g2.metrics)
const gc = readGarminClub({ ClubHeadSpeed: 75.2, ClubAngleFace: -2.42, ClubAnglePath: -10.28 })
check('garmin club', gc.clubSpeed === 75.2 && gc.faceAngle === -2.42 && gc.clubPath === -10.28, gc)
check('garmin finish f2p', near(finishMetrics({ ...g.metrics, ...gc }).faceToPath, 7.9), finishMetrics({ ...g.metrics, ...gc }))

// CSV: Trackman-style with a units row and L/R sides
const tm = readCsv([
  'Date,Club,Club Speed,Attack Angle,Club Path,Dyn. Loft,Face Angle,Face To Path,Ball Speed,Smash Factor,Launch Angle,Launch Direction,Spin Rate,Spin Axis,Height,Carry,Side,Total,Land. Angle',
  ',,[mph],[deg],[deg],[deg],[deg],[deg],[mph],[],[deg],[deg],[rpm],[deg],[ft],[yds],[yds],[yds],[deg]',
  '2026-11-30 18:01,7 Iron,87.1,-4.2,2.1,21.3,0.4,-1.7,121.9,1.40,17.8,0.3,6630,-2.3,88,165.2,3.1 L,174.0,50.1',
  '2026-11-30 18:02,Driver,109.0,1.1,-1.0,13.0,1.5,2.5,160.3,1.47,13.2,1.4,2600,6.1,95,265.0,R 12.4,285.3,38.0',
  'Average,,98,,,,,,,,,,,,,,,,'
].join('\r\n'))
check('tm format', tm.format === 'Trackman', tm.format)
check('tm shots', tm.shots.length === 2 && tm.skipped === 1, tm)
check('tm 7i', tm.shots[0].club === '7i' && tm.shots[0].metrics.carry === 165.2 && tm.shots[0].metrics.offline === -3.1 && tm.shots[0].metrics.dynamicLoft === 21.3 && tm.shots[0].metrics.landingAngle === 50.1, tm.shots[0])
check('tm DR side', tm.shots[1].club === 'DR' && tm.shots[1].metrics.offline === 12.4, tm.shots[1])
check('tm date', tm.shots[0].at?.startsWith('2026-11-30') === true, tm.shots[0].at)

// CSV: FS Golf (Mevo+) style, metric units in the header
const fs = readCsv([
  'Shot,Club,Ball (m/s),Club (m/s),Smash,Carry (m),Total (m),Lateral (m),Height (m),Spin (rpm),Spin Axis,Launch V (°),Launch H (°)',
  '1,PW,45.0,33.0,1.36,110,118,-4.0,25,8800,3.5 R,26.1,1.2 L'
].join('\n'))
const f0 = fs.shots[0]
check('fs units', near(f0?.metrics.ballSpeed, 100.7) && near(f0?.metrics.clubSpeed, 73.8) && near(f0?.metrics.carry, 120.3) && near(f0?.metrics.height, 82) && f0?.metrics.launchDirection === -1.2 && f0?.metrics.spinAxis === 3.5 && f0?.club === 'PW', { f0, cols: fs.columns })

// CSV: Uneekor style with back/side spin only, semicolons
const un = readCsv('club;ball speed;launch angle;side angle;back spin;side spin;carry;offline\n7I;120;18;-1;6500;-300;160;-5\n')
check('uneekor', un.shots.length === 1 && un.shots[0].club === '7i' && near(un.shots[0].metrics.spinRate, 6507, 1) && near(un.shots[0].metrics.spinAxis, -2.6), un.shots[0])

// Junk file
check('junk csv', readCsv('hello,world\n1,2\n').shots.length === 0)

// Local web inbox JSON
const j1 = readAnyJson({ club: '7 iron', ballSpeed: 120, carry: 160, offline: -2 })
check('json own keys', j1?.club === '7i' && j1.metrics.carry === 160, j1)
const j2 = readAnyJson({ club: 'I8', metrics: { 'Ball Speed': 115, 'Launch Angle': 19, 'Carry (m)': 140 } })
check('json aliases', j2?.club === '8i' && j2.metrics.ballSpeed === 115 && near(j2.metrics.carry, 153.1), j2)
const j3 = readAnyJson({ BallData: { Speed: 140, SpinAxis: 0, TotalSpin: 3000, HLA: 0, VLA: 12 }, ShotDataOptions: { ContainsBallData: true } })
check('json gspro shape', j3?.metrics.ballSpeed === 140, j3)
check('json empty', readAnyJson({ hello: 1 }) === null)

// Dec 7 2026: every number any source gives lands in the standard list (no source kept)
check('low point A/B', parseSigned('4.1A') === 4.1 && parseSigned('2.0B') === -2)
const tmFull = readCsv([
  'Club,Ball Speed [mph],Launch Angle [deg],Spin Rate [rpm],Carry [yds],Spin Loft [deg],Swing Plane [deg],Swing Direction [deg],Low Point [in],Dyn. Lie [deg],Impact Offset [mm],Impact Height [mm],Hang Time [s],Curve [yds],Side Total [yds],Max Height [ft]',
  '7 Iron,110.2,17.1,6800,154.0,24.5,62.1,1.2R,3.9A,0.8,4.1,-2.0,6.12,-6.3,4.0R,88'
].join('\n'))
const tf = tmFull.shots[0]?.metrics
check('trackman full row: extra numbers are metrics', !!tf && tf.spinLoft === 24.5 && tf.swingPlane === 62.1 && tf.swingDirection === 1.2 && tf.lowPoint === 3.9 &&
  tf.dynamicLie === 0.8 && tf.impactOffset === 4.1 && tf.impactHeight === -2 && tf.hangTime === 6.12 && tf.curve === -6.3 && tf.sideTotal === 4 && tf.height === 88, tf)
const ocAll = readOpenConnect({
  DeviceID: 'GC3', Units: 'Yards', ShotDataOptions: { ContainsBallData: true, ContainsClubData: true },
  BallData: { Speed: 110, BackSpin: 6500, SideSpin: -400, HLA: 1, VLA: 17 },
  ClubData: { Speed: 82, Lie: 1.5, VerticalFaceImpact: 3, HorizontalFaceImpact: -5, ClosureRate: 1800, Loft: 24, AngleOfAttack: -4 }
})
check('openconnect: back/side spin, lie, impact, closure are metrics; total spin + spin loft worked out',
  ocAll.metrics.backSpin === 6500 && ocAll.metrics.sideSpin === -400 && near(ocAll.metrics.spinRate, 6512, 1) && ocAll.metrics.dynamicLie === 1.5 &&
  ocAll.metrics.impactHeight === 3 && ocAll.metrics.impactOffset === -5 && ocAll.metrics.closureRate === 1800 && ocAll.metrics.spinLoft === 28, ocAll.metrics)
const ocNoClub = readOpenConnect({ ShotDataOptions: { ContainsBallData: true, ContainsClubData: true }, BallData: { Speed: 100, TotalSpin: 5000, VLA: 15, HLA: 0, SpinAxis: 0 }, ClubData: { Speed: 0, Lie: 0, ClosureRate: 0 } })
check('openconnect: club data all 0 → every club number dropped', ocNoClub.metrics.clubSpeed === undefined && ocNoClub.metrics.dynamicLie === undefined && ocNoClub.metrics.closureRate === undefined, ocNoClub.metrics)
const gb = readGarminBall({ BallSpeed: 100, LaunchAngle: 15, TotalSpin: 5000, BackSpin: 4950, SideSpin: 300, SpinAxis: 357 })
check('garmin: back/side spin are metrics', gb.metrics.backSpin === 4950 && gb.metrics.sideSpin === 300, gb.metrics)

// Config cleaning
const cfg = cleanLmConfig({ openConnect: { enabled: true, port: 99999 }, garmin: { port: '2484' }, triggerLatencyMs: 99999 })
check('config', cfg.openConnect.enabled && cfg.openConnect.port === 921 && cfg.garmin.port === 2484 && cfg.triggerLatencyMs === 5000 && cfg.clubFrom === 'monitor', cfg)

console.log(`${passed} passed, ${failed} failed`)
if (failed) process.exitCode = 1
