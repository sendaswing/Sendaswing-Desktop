/**
 * End-to-end checks for the launch monitor connections with real sockets:
 * a pretend connector, a pretend GSPro and a pretend Garmin Golf app.
 * Run: npx tsx src/main/ipc/launchMonitor/checks.ts   (no Electron needed)
 */
import net from 'net'
import http from 'http'
import { mkdtempSync, writeFileSync, appendFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import type { ConnectorStatus, LmShot } from '../../../shared/launchMonitor'
import type { ConnectorHost } from './host'
import { OpenConnectServer } from './openConnect'
import { GarminE6Server } from './garminE6'
import { HttpInbox } from './httpInbox'
import { FolderWatch } from './folderWatch'

let failed = 0
let passed = 0
const check = (name: string, ok: boolean, detail?: unknown): void => {
  if (ok) passed++
  else { failed++; console.log('FAIL', name, detail ?? '') }
}
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

const shots: LmShot[] = []
const status: Record<string, ConnectorStatus> = {}
let club = '7i'
const host: ConnectorHost = {
  shot: (s) => { shots.push(s) },
  status: (id, p) => { status[id] = { ...(status[id] ?? { id, state: 'off', detail: '', shots: 0 }), ...p } },
  player: () => ({ club, handed: 'RH' }),
  log: () => {}
}

/** A TCP client that collects every message the server sends. */
function client(port: number): Promise<{ sock: net.Socket; got: string[] }> {
  return new Promise((resolve, reject) => {
    const got: string[] = []
    const sock = net.createConnection({ port, host: '127.0.0.1' }, () => resolve({ sock, got }))
    sock.setEncoding('utf8')
    sock.on('data', (d: string) => got.push(d))
    sock.on('error', reject)
  })
}

const SHOT = (n: number, speed = 147.5): string => JSON.stringify({
  DeviceID: 'Test LM', Units: 'Yards', ShotNumber: n, APIversion: '1',
  BallData: { Speed: speed, SpinAxis: -13.2, TotalSpin: 3250, HLA: 2.3, VLA: 14.3, CarryDistance: 256.5 },
  ShotDataOptions: { ContainsBallData: true, ContainsClubData: false, LaunchMonitorIsReady: true, IsHeartBeat: false }
})

async function main(): Promise<void> {
  // ── OpenConnect: stand in for GSPro ──
  const oc = new OpenConnectServer(host)
  oc.start({ enabled: true, mode: 'receive', port: 19921, gsproHost: '127.0.0.1', gsproPort: 19922 })
  await sleep(100)
  check('oc listening', status.openConnect?.state === 'listening', status.openConnect)
  const a = await client(19921)
  await sleep(700)
  check('oc sends club (201)', a.got.join('').includes('"Code":201') && a.got.join('').includes('"Club":"I7"'), a.got)
  a.got.length = 0
  // Two shots in one packet + a heartbeat + the second shot resent
  a.sock.write(SHOT(1) + SHOT(2, 150) + JSON.stringify({ DeviceID: 'Test LM', ShotDataOptions: { IsHeartBeat: true, ContainsBallData: false } }) + SHOT(2, 150))
  await sleep(150)
  check('oc shots (resend ignored)', shots.length === 2 && shots[0].metrics.ballSpeed === 147.5 && shots[1].metrics.ballSpeed === 150, shots)
  check('oc replies 200', (a.got.join('').match(/"Code":200/g) ?? []).length === 4, a.got)
  check('oc device', shots[0].device === 'GSPro OpenConnect: Test LM' && status.openConnect?.state === 'connected', status.openConnect)
  club = '5i'
  a.got.length = 0
  oc.sendPlayer()
  await sleep(50)
  check('oc club change', a.got.join('').includes('"Club":"I5"'), a.got)
  a.sock.destroy()
  oc.stop()
  shots.length = 0

  // ── OpenConnect: in front of GSPro (pretend GSPro on 19922) ──
  const gsproGot: string[] = []
  const fakeGspro = net.createServer((s) => {
    s.setEncoding('utf8')
    s.write(JSON.stringify({ Code: 201, Message: 'GSPro Player Information', Player: { Handed: 'RH', Club: 'W3' } }))
    s.on('data', (d: string) => {
      gsproGot.push(d)
      s.write(JSON.stringify({ Code: 200, Message: 'Shot received successfully' }))
    })
  })
  await new Promise<void>((r) => fakeGspro.listen(19922, '127.0.0.1', () => r()))
  const relay = new OpenConnectServer(host)
  relay.start({ enabled: true, mode: 'relay', port: 19923, gsproHost: '127.0.0.1', gsproPort: 19922 })
  await sleep(100)
  const b = await client(19923)
  await sleep(200)
  check('relay passes GSPro 201 back', b.got.join('').includes('"Club":"W3"'), b.got)
  check('relay gspro connected', status.openConnect?.gspro === 'connected', status.openConnect)
  b.sock.write(SHOT(7))
  await sleep(200)
  check('relay forwards shot to GSPro', gsproGot.join('').includes('"ShotNumber":7'), gsproGot)
  check('relay reply from GSPro only', (b.got.join('').match(/"Code":200/g) ?? []).length === 1, b.got)
  check('relay shot uses GSPro club', shots.length === 1 && shots[0].club === '3W' && shots[0].clubRaw === 'W3', shots)
  b.sock.destroy()
  relay.stop()
  shots.length = 0

  // Relay on GSPro's own port is refused
  const bad = new OpenConnectServer(host)
  bad.start({ enabled: true, mode: 'relay', port: 921, gsproHost: '127.0.0.1', gsproPort: 921 })
  check('relay same port refused', status.openConnect?.state === 'error', status.openConnect)
  bad.stop()

  // ── Garmin R10 (E6) with forwarding to the pretend GSPro ──
  gsproGot.length = 0
  const g = new GarminE6Server(host)
  g.start({ enabled: true, port: 19924, forwardToGspro: true, gsproHost: '127.0.0.1', gsproPort: 19922 })
  await sleep(300)
  check('garmin listening', status.garmin?.state === 'listening', status.garmin)
  const p = await client(19924)
  p.sock.write(JSON.stringify({ Type: 'Handshake', Version: '1.0.0.5' }))
  await sleep(50)
  check('garmin handshake', p.got.join('').includes('"Type":"Handshake"') && p.got.join('').includes('Challenge'), p.got)
  p.sock.write(JSON.stringify({ Type: 'Challenge', Challenge: 'x' }))
  await sleep(50)
  check('garmin auth', p.got.join('').includes('"Type":"Authentication"'), p.got)
  p.got.length = 0
  p.sock.write(JSON.stringify({ ClubType: '7Iron', Type: 'SetClubType' }))
  p.sock.write(JSON.stringify({ BallData: { BallSpeed: 103.35501, LaunchAngle: 17.773596, LaunchDirection: -5.006505, SpinAxis: 353.39822, TotalSpin: 4721.594 }, Type: 'SetBallData' }))
  p.sock.write(JSON.stringify({ ClubData: { ClubHeadSpeed: 75.2, ClubAngleFace: -2.42, ClubAnglePath: -10.28 }, Type: 'SetClubData' }))
  p.sock.write(JSON.stringify({ Type: 'SendShot' }))
  await sleep(1300)
  const gOut = p.got.join('')
  check('garmin acks', ['SetClubType', 'SetBallData', 'SetClubData', 'SendShot'].every((t) => gOut.includes(`"SubType":"${t}"`)), gOut)
  check('garmin shot complete + re-arm', gOut.includes('ShotComplete') && gOut.includes('"SubType":"Disarm"') && gOut.includes('"SubType":"Arm"'), gOut)
  check('garmin shot', shots.length === 1 && shots[0].club === '7i' && shots[0].metrics.clubSpeed === 75.2 && Math.abs((shots[0].metrics.spinAxis ?? 0) - 6.6) < 0.11, shots)
  check('garmin forwarded to GSPro', gsproGot.join('').includes('"Speed":103.35501') && gsproGot.join('').includes('"SpinAxis":6.6'), gsproGot)
  p.sock.destroy()
  g.stop()
  fakeGspro.close()
  shots.length = 0

  // ── Web inbox ──
  const w = new HttpInbox(host)
  w.start({ enabled: true, port: 19925, allowLan: false })
  await sleep(100)
  const post = (body: string, type = 'application/json'): Promise<{ code: number; text: string }> => new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port: 19925, path: '/shot', method: 'POST', headers: { 'Content-Type': type } }, (res) => {
      let t = ''
      res.on('data', (c) => { t += c })
      res.on('end', () => resolve({ code: res.statusCode ?? 0, text: t }))
    })
    req.end(body)
  })
  const r1 = await post(JSON.stringify([{ club: '8i', ballSpeed: 112, carry: 150 }, { club: 'DR', 'Ball Speed': 160, 'Carry (m)': 240 }]))
  check('inbox accepts', r1.code === 200 && shots.length === 2 && shots[0].club === '8i' && shots[1].club === 'DR', { r1, shots })
  const r2 = await post('{"club":"7i","ballSpeed":120}', 'text/plain')
  check('inbox wants json type', r2.code === 415 && shots.length === 2, r2)
  const r3 = await post('{"hello":1}')
  check('inbox rejects non-shot', r3.code === 422, r3)
  w.stop()
  shots.length = 0

  // ── Export folder ──
  const dir = mkdtempSync(join(tmpdir(), 'lm-'))
  const file = join(dir, 'session.csv')
  writeFileSync(file, 'Club,Ball Speed,Launch Angle,Carry\n7 Iron,120,18,160\n')
  const f = new FolderWatch(host)
  await f.start({ enabled: true, dir })
  check('folder ignores history', shots.length === 0 && status.folder?.state === 'listening', status.folder)
  appendFileSync(file, '7 Iron,121,17.5,162\n8 Iron,115,19,150\n')
  await sleep(7000) // seen growing once, read on the next pass
  check('folder new rows', shots.length === 2 && shots[1].club === '8i' && shots[0].metrics.carry === 162, shots)
  writeFileSync(join(dir, 'new.csv'), 'Club,Ball Speed,Carry\nDriver,160,260\n')
  await sleep(7000)
  check('folder new file', shots.length === 3 && shots[2].club === 'DR', shots)
  f.stop()

  console.log(`${passed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
}

void main()
