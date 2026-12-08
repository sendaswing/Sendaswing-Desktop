/**
 * Launch monitor connections (Nov 30 2026): turning what a launch monitor or
 * sim sends into the Scorecard's shot numbers. Compiled by main (the
 * connectors in src/main/ipc/launchMonitor/) AND the renderer (Settings list).
 * No Node or DOM imports here — keep it pure so `checks` can run it with tsx:
 *   npx tsx src/shared/launchMonitorChecks.ts
 *
 * Conventions (same as the Scorecard's ShotMetrics): mph, yards, feet, rpm,
 * degrees; every direction is WORLD-relative, + = right of target
 * (launch direction, spin axis, offline, face angle); club path + = in-to-out.
 */
import { getClub, toClubKey } from './clubs'

/**
 * Every number a shot can have, from any source (Dec 7 2026, Brendan: "it's
 * looking for the complete list of possible data it can collect on every shot
 * … and then accept and work with the data that it does find"). Every
 * connection (screen reading, GSPro OpenConnect, Garmin R10, CSV files, the
 * web inbox) converts into these names and units; nothing about the source is
 * kept. The renderer's ShotMetrics IS this type (lib/scorecard/types.ts).
 *
 * Signs: + = right of target / open / in-to-out (world-relative), as before.
 * The first 17 are the core the Scorecard grades with; the rest (Trackman's
 * full list, the GSPro connector's club data) are kept on every shot and in
 * the master, and used where they help.
 */
export interface LmMetrics {
  // ── Core ──
  clubSpeed?: number       // mph
  ballSpeed?: number       // mph
  smashFactor?: number
  launchAngle?: number     // degrees
  launchDirection?: number // degrees, + = right
  spinRate?: number        // rpm (total)
  spinAxis?: number        // degrees, + = tilted right (curves right)
  attackAngle?: number     // degrees, + = up
  clubPath?: number        // degrees, + = in-to-out
  faceAngle?: number       // degrees, + = open (right of target)
  faceToPath?: number      // degrees, + = open to the path
  dynamicLoft?: number     // degrees
  height?: number          // ft (apex)
  landingAngle?: number    // degrees (descent)
  carry?: number           // yd
  total?: number           // yd
  offline?: number         // yd, + = right (at carry)
  // ── More numbers (Dec 7 2026) ──
  backSpin?: number        // rpm
  sideSpin?: number        // rpm, + = curves right
  spinLoft?: number        // degrees (≈ dynamic loft − attack angle)
  dynamicLie?: number      // degrees, + = toe up
  closureRate?: number     // degrees per second
  impactHeight?: number    // mm on the face, + = above centre
  impactOffset?: number    // mm on the face, + = toward the toe
  swingPlane?: number      // degrees
  swingDirection?: number  // degrees, + = right
  lowPoint?: number        // inches, + = ahead of the ball
  hangTime?: number        // seconds
  curve?: number           // yd, + = curves right
  sideTotal?: number       // yd, + = right (where it finished)
  roll?: number            // yd
  fromPin?: number         // yd
}

/** The core numbers (graded with since v1) */
export const CORE_METRIC_KEYS: Array<keyof LmMetrics> = [
  'clubSpeed', 'ballSpeed', 'smashFactor', 'launchAngle', 'launchDirection', 'spinRate', 'spinAxis',
  'attackAngle', 'clubPath', 'faceAngle', 'faceToPath', 'dynamicLoft', 'height', 'landingAngle',
  'carry', 'total', 'offline'
]

/** The extra numbers kept with every shot (Dec 7 2026) */
export const MORE_METRIC_KEYS: Array<keyof LmMetrics> = [
  'backSpin', 'sideSpin', 'spinLoft', 'dynamicLie', 'closureRate', 'impactHeight', 'impactOffset',
  'swingPlane', 'swingDirection', 'lowPoint', 'hangTime', 'curve', 'sideTotal', 'roll', 'fromPin'
]

export const METRIC_KEYS: Array<keyof LmMetrics> = [...CORE_METRIC_KEYS, ...MORE_METRIC_KEYS]

/** Club numbers: a monitor without club data sends these as 0 (dropped) */
export const CLUB_METRIC_KEYS: Array<keyof LmMetrics> = [
  'clubSpeed', 'smashFactor', 'attackAngle', 'clubPath', 'faceAngle', 'faceToPath', 'dynamicLoft',
  'spinLoft', 'dynamicLie', 'closureRate', 'impactHeight', 'impactOffset', 'swingPlane', 'swingDirection', 'lowPoint'
]

/** One shot from any connection, as main sends it to the renderer (`lm:shot`). */
export interface LmShot {
  connector: ConnectorId
  /** What sent it ("GSPro OpenConnect: MLM2PRO", "Garmin R10", file name …) */
  device: string
  /** Club key ('' = the monitor didn't say, or not a club we know) */
  club: string
  /** The club as the monitor named it ("I7", "7Iron", "7 Iron") */
  clubRaw?: string
  /**
   * Club read off the sim's screen (screen reading only, Dec 4 2026). A
   * SUGGESTION, never used to file the shot: the renderer asks "Switch to 7i?"
   * when no club is picked in Sendaswing.
   */
  simClub?: { club: string; raw: string }
  metrics: LmMetrics
  /** Anything else worth keeping (backspin, sidespin, apex in other units …) */
  extra?: Record<string, string | number>
  /** ISO time it arrived (or the time in the file, for imports) */
  at: string
  /**
   * Screen reading only (Dec 5 2026): the previous shot read again with settled
   * numbers (same ball speed, launch, spin). The renderer updates that shot
   * instead of adding a new one.
   */
  updates?: boolean
}

export type ConnectorId = 'openConnect' | 'garmin' | 'http' | 'folder' | 'file' | 'screen'

export type ConnectorState = 'off' | 'listening' | 'connected' | 'error'

export interface ConnectorStatus {
  id: ConnectorId
  state: ConnectorState
  /** One short line for the Settings card */
  detail: string
  /** Shots received since the app started */
  shots: number
  lastShotAt?: string
  /** Relay modes: is GSPro itself connected? */
  gspro?: 'connected' | 'down' | 'off'
  /** Addresses this PC can be reached on (for the phone / other PC) */
  addresses?: string[]
}

export interface LaunchMonitorConfig {
  openConnect: {
    enabled: boolean
    /** receive = Sendaswing stands in for GSPro; relay = sits in front of GSPro and passes everything on */
    mode: 'receive' | 'relay'
    port: number
    gsproHost: string
    gsproPort: number
  }
  garmin: {
    enabled: boolean
    port: number
    /** Also send each shot to GSPro (replaces the separate R10 connector) */
    forwardToGspro: boolean
    gsproHost: string
    gsproPort: number
  }
  http: {
    enabled: boolean
    port: number
    /** Accept shots from other devices on the network (otherwise this PC only) */
    allowLan: boolean
  }
  folder: {
    enabled: boolean
    dir: string
  }
  /** Read the sim's data tiles off the screen (Windows OCR) */
  screen: {
    enabled: boolean
    /** 'gspro' | 'trackman-tps' | 'trackman-range' | 'auto' (src/shared/screenTiles.ts SCAN_SIMS) */
    sim: string
    /** Electron display id of the screen the sim is on; '' = find it */
    displayId: string
    /** Numbers drawn without units are metric (km/h, metres) */
    metric: boolean
  }
  /** Which club a shot is filed under: the one the monitor/sim reports, or the one picked in Sendaswing */
  clubFrom: 'monitor' | 'sendaswing'
  /** In Buffered capture, a shot from the monitor also saves the swing (like the Save Swing key) */
  triggerCapture: boolean
  /** How long after impact the monitor's shot usually arrives (ms) */
  triggerLatencyMs: number
}

export const DEFAULT_LM_CONFIG: LaunchMonitorConfig = {
  openConnect: { enabled: false, mode: 'receive', port: 921, gsproHost: '127.0.0.1', gsproPort: 921 },
  garmin: { enabled: false, port: 2483, forwardToGspro: false, gsproHost: '127.0.0.1', gsproPort: 921 },
  http: { enabled: false, port: 2485, allowLan: false },
  folder: { enabled: false, dir: '' },
  // Read the sim screen is ON by default (Brendan, Dec 2 2026): the Scorecard fills in on any
  // (Dec 4 2026: sim 'auto' = work out which sim it is from the screen, never assume GSPro)
  // sim PC with no setup. Turn it off or pick another way in, Settings → Launch Monitors.
  screen: { enabled: true, sim: 'auto', displayId: '', metric: false },
  clubFrom: 'monitor',
  triggerCapture: false,
  triggerLatencyMs: 1500
}

/** Fill in anything missing (older config files, hand edits). */
export function cleanLmConfig(raw: unknown): LaunchMonitorConfig {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<LaunchMonitorConfig>
  const d = DEFAULT_LM_CONFIG
  const port = (v: unknown, def: number): number => {
    const n = Math.round(Number(v))
    return n >= 1 && n <= 65535 ? n : def
  }
  const host = (v: unknown, def: string): string => (typeof v === 'string' && v.trim() ? v.trim() : def)
  return {
    openConnect: {
      enabled: r.openConnect?.enabled === true,
      mode: r.openConnect?.mode === 'relay' ? 'relay' : 'receive',
      port: port(r.openConnect?.port, d.openConnect.port),
      gsproHost: host(r.openConnect?.gsproHost, d.openConnect.gsproHost),
      gsproPort: port(r.openConnect?.gsproPort, d.openConnect.gsproPort)
    },
    garmin: {
      enabled: r.garmin?.enabled === true,
      port: port(r.garmin?.port, d.garmin.port),
      forwardToGspro: r.garmin?.forwardToGspro === true,
      gsproHost: host(r.garmin?.gsproHost, d.garmin.gsproHost),
      gsproPort: port(r.garmin?.gsproPort, d.garmin.gsproPort)
    },
    http: {
      enabled: r.http?.enabled === true,
      port: port(r.http?.port, d.http.port),
      allowLan: r.http?.allowLan === true
    },
    folder: {
      enabled: r.folder?.enabled === true,
      dir: typeof r.folder?.dir === 'string' ? r.folder.dir : ''
    },
    screen: {
      // On unless it was switched off (a fresh install has no setting yet → on)
      enabled: r.screen?.enabled !== false,
      sim: ['gspro', 'trackman-tps', 'trackman-range', 'gspro-connect', 'auto'].includes(String(r.screen?.sim)) ? String(r.screen!.sim) : 'auto',
      displayId: typeof r.screen?.displayId === 'string' ? r.screen.displayId : '',
      metric: r.screen?.metric === true
    },
    clubFrom: r.clubFrom === 'sendaswing' ? 'sendaswing' : 'monitor',
    triggerCapture: r.triggerCapture === true,
    triggerLatencyMs: Math.max(0, Math.min(5000, Math.round(Number(r.triggerLatencyMs ?? d.triggerLatencyMs)) || 0))
  }
}

// ─── Small helpers ─────────────────────────────────────────────────────────

const num = (v: unknown): number | undefined => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined
  if (typeof v !== 'string') return undefined
  const n = parseSigned(v)
  return n
}

/**
 * "12.3" → 12.3, "12.3 L" / "L12.3" / "12.3L" → -12.3, "R 4" → 4, "1,234" → 1234,
 * "-" / "" → undefined. L/R suffixes are how many exports write offline/spin axis.
 */
export function parseSigned(text: string): number | undefined {
  let s = text.trim()
  if (!s || s === '-' || s === '—' || /^n\/?a$/i.test(s)) return undefined
  let sign = 1
  const lr = s.match(/^([LR])\s*(.+)$/i) ?? s.match(/^(.+?)\s*([LR])$/i)
  if (lr) {
    const letter = /^[LR]$/i.test(lr[1]) ? lr[1] : lr[2]
    s = /^[LR]$/i.test(lr[1]) ? lr[2] : lr[1]
    if (letter.toUpperCase() === 'L') sign = -1
  } else {
    // Trackman low point: "4.1A" (ahead of the ball) / "2.0B" (behind)
    const ab = s.match(/^([\d.]+)\s*([AB])$/i)
    if (ab) { s = ab[1]; if (ab[2].toUpperCase() === 'B') sign = -1 }
  }
  s = s.replace(/[°%]|rpm|mph|yds?|ft|m\/s|km\/h|deg\/s|mm|in\b|sec|s\b/gi, '').replace(/,(?=\d{3}\b)/g, '').trim()
  if (/^-?\d+,\d+$/.test(s)) s = s.replace(',', '.') // European decimal comma
  if (!/^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(s)) return undefined
  const n = Number(s)
  return Number.isFinite(n) ? n * sign : undefined
}

const round = (v: number, dp: number): number => Math.round(v * 10 ** dp) / 10 ** dp

/** Drop missing/NaN numbers and fill in what can be worked out from the rest. */
export function finishMetrics(m: LmMetrics): LmMetrics {
  const out: LmMetrics = {}
  for (const k of METRIC_KEYS) {
    const v = m[k]
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v
  }
  if (out.smashFactor === undefined && out.ballSpeed && out.clubSpeed && out.clubSpeed > 1) {
    out.smashFactor = round(out.ballSpeed / out.clubSpeed, 2)
  }
  if (out.faceToPath === undefined && out.faceAngle !== undefined && out.clubPath !== undefined) {
    out.faceToPath = round(out.faceAngle - out.clubPath, 1)
  }
  // Back + side spin → total + axis when the monitor didn't send them (and the other way round)
  if (out.spinRate === undefined && out.backSpin !== undefined) {
    const s = spinFromComponents(out.backSpin, out.sideSpin)
    out.spinRate = s.spinRate
    if (out.spinAxis === undefined && s.spinAxis !== undefined) out.spinAxis = s.spinAxis
  }
  if (out.spinLoft === undefined && out.dynamicLoft !== undefined && out.attackAngle !== undefined) {
    out.spinLoft = round(out.dynamicLoft - out.attackAngle, 1)
  }
  // Putts and rolled-along-the-ground balls often come through with 0 everywhere
  if (out.ballSpeed !== undefined && out.ballSpeed <= 0) delete out.ballSpeed
  return out
}

/** Back + side spin → total spin and spin axis (+ = right). Side spin + = right (fade) assumed. */
export function spinFromComponents(back?: number, side?: number): { spinRate?: number; spinAxis?: number } {
  if (back === undefined) return {}
  const s = side ?? 0
  return {
    spinRate: round(Math.sqrt(back * back + s * s), 0),
    spinAxis: side === undefined ? undefined : round((Math.atan2(s, back) * 180) / Math.PI, 1)
  }
}

// ─── Clubs: GSPro and Garmin names ⇄ club keys ─────────────────────────────

/** GSPro's club code (DR, W3, H4, I7, PW, GW, SW, LW, PT) → club key. */
export function clubFromGsproCode(code: string | null | undefined): string {
  if (!code) return ''
  const c = code.trim().toUpperCase()
  if (c === 'DR') return 'DR'
  if (c === 'PT') return 'PUTT'
  if (['PW', 'GW', 'SW', 'LW', 'AW', 'UW'].includes(c)) return getClub(c)?.key ?? toClubKey(c)
  const m = c.match(/^([WHI])(\d)$/)
  if (m) return getClub(`${m[2]}${m[1] === 'W' ? 'W' : m[1] === 'H' ? 'H' : 'i'}`)?.key ?? ''
  return toClubKey(code)
}

/** Club key → GSPro's code, for the "player" message a connector reads. '' = GSPro has no such club. */
export function clubToGsproCode(key: string | null | undefined): string {
  if (!key) return ''
  if (key === 'DR') return 'DR'
  if (key === 'PUTT' || key === 'PT') return 'PT'
  if (['PW', 'GW', 'SW', 'LW'].includes(key)) return key
  if (key === 'AW' || key === 'UW') return 'GW'
  let m = key.match(/^(\d)W$/)
  if (m) return `W${m[1]}`
  m = key.match(/^(\d)H$/)
  if (m) return `H${m[1]}`
  m = key.match(/^(\d)i$/)
  if (m) return `I${m[1]}`
  m = key.match(/^(\d{2})deg$/)
  if (m) {
    const loft = Number(m[1])
    return loft <= 48 ? 'PW' : loft <= 53 ? 'GW' : loft <= 57 ? 'SW' : 'LW'
  }
  return ''
}

/** Garmin's club names (E6 protocol: "Driver", "3Wood", "4Hybrid", "7Iron", "PitchingWedge", "Putter"…) → club key. */
export function clubFromGarmin(type: string | null | undefined): string {
  if (!type) return ''
  const spaced = type.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/(\d)([A-Za-z])/g, '$1 $2').trim()
  if (/^unknown$/i.test(spaced)) return ''
  if (/^putter$/i.test(spaced)) return 'PUTT'
  return toClubKey(spaced) || toClubKey(type)
}

// ─── GSPro OpenConnect v1 ──────────────────────────────────────────────────

export interface OpenConnectRead {
  heartbeat: boolean
  /** True when the message carries ball data (a real shot) */
  shot: boolean
  ready?: boolean
  ballDetected?: boolean
  shotNumber?: number
  device: string
  metrics: LmMetrics
  extra: Record<string, string | number>
}

/**
 * One launch monitor → GSPro message (gsprogolf.com/GSProConnectV1.html).
 * BallData: Speed (mph), SpinAxis (+ = right), TotalSpin or BackSpin+SideSpin,
 * HLA (+ = right), VLA, CarryDistance. ClubData: Speed, AngleOfAttack,
 * FaceToTarget, Lie, Loft, Path, … Units "Meters" turns carry into metres.
 */
export function readOpenConnect(msg: unknown): OpenConnectRead {
  const o = (msg && typeof msg === 'object' ? msg : {}) as Record<string, any>
  const opts = (o.ShotDataOptions ?? {}) as Record<string, unknown>
  const ball = (o.BallData ?? {}) as Record<string, unknown>
  const club = (o.ClubData ?? {}) as Record<string, unknown>
  const hasBall = opts.ContainsBallData === true || (opts.ContainsBallData === undefined && num(ball.Speed) !== undefined)
  const hasClub = opts.ContainsClubData === true || (opts.ContainsClubData === undefined && num(club.Speed) !== undefined)
  const heartbeat = opts.IsHeartBeat === true
  const meters = typeof o.Units === 'string' && /^met/i.test(o.Units)
  const extra: Record<string, string | number> = {}

  const metrics: LmMetrics = {}
  if (hasBall && !heartbeat) {
    metrics.ballSpeed = num(ball.Speed)
    metrics.launchAngle = num(ball.VLA)
    metrics.launchDirection = num(ball.HLA)
    const back = num(ball.BackSpin)
    const side = num(ball.SideSpin)
    if (back !== undefined) metrics.backSpin = back
    if (side !== undefined) metrics.sideSpin = side
    const fromParts = spinFromComponents(back, side)
    metrics.spinRate = num(ball.TotalSpin) ?? fromParts.spinRate
    metrics.spinAxis = num(ball.SpinAxis) ?? fromParts.spinAxis
    const carry = num(ball.CarryDistance)
    if (carry !== undefined && carry > 0) metrics.carry = meters ? round(carry * 1.09361, 1) : carry
  }
  if (hasClub && !heartbeat) {
    metrics.clubSpeed = num(club.Speed) ?? num(club.SpeedAtImpact)
    metrics.attackAngle = num(club.AngleOfAttack)
    metrics.faceAngle = num(club.FaceToTarget)
    metrics.clubPath = num(club.Path)
    metrics.dynamicLoft = num(club.Loft)
    metrics.dynamicLie = num(club.Lie)
    // Face impact (GSPro's units: mm from the centre, + = up / toward the toe)
    metrics.impactHeight = num(club.VerticalFaceImpact)
    metrics.impactOffset = num(club.HorizontalFaceImpact)
    metrics.closureRate = num(club.ClosureRate)
  }
  // Monitors that don't measure club data often send zeros: drop them
  if (metrics.clubSpeed === 0) {
    for (const k of CLUB_METRIC_KEYS) delete metrics[k]
  }
  const fin = finishMetrics(metrics)
  return {
    heartbeat,
    shot: !heartbeat && hasBall && fin.ballSpeed !== undefined,
    ready: typeof opts.LaunchMonitorIsReady === 'boolean' ? opts.LaunchMonitorIsReady : undefined,
    ballDetected: typeof opts.LaunchMonitorBallDetected === 'boolean' ? opts.LaunchMonitorBallDetected : undefined,
    shotNumber: num(o.ShotNumber),
    device: typeof o.DeviceID === 'string' ? o.DeviceID : '',
    metrics: fin,
    extra
  }
}

/** The GSPro → connector reply for a shot. */
export function openConnectReply(code: 200 | 201 | 501, message: string, player?: { handed?: 'RH' | 'LH'; club?: string }): string {
  const o: Record<string, unknown> = { Code: code, Message: message }
  if (player) {
    const p: Record<string, unknown> = {}
    if (player.handed) p.Handed = player.handed
    if (player.club) p.Club = player.club
    o.Player = p
  }
  return JSON.stringify(o)
}

/** A GSPro → connector message (201 = player info: Handed + Club). */
export function readGsproReply(msg: unknown): { code?: number; handed?: string; club?: string } {
  const o = (msg && typeof msg === 'object' ? msg : {}) as Record<string, any>
  return {
    code: num(o.Code),
    handed: typeof o.Player?.Handed === 'string' ? o.Player.Handed : undefined,
    club: typeof o.Player?.Club === 'string' ? o.Player.Club : undefined
  }
}

/** Build an OpenConnect shot (Garmin → GSPro forwarding). */
export function toOpenConnect(m: LmMetrics, shotNumber: number, device: string, extra?: Record<string, string | number>): string {
  const hasClub = m.clubSpeed !== undefined
  const o: Record<string, unknown> = {
    DeviceID: device,
    Units: 'Yards',
    ShotNumber: shotNumber,
    APIversion: '1',
    BallData: {
      Speed: m.ballSpeed ?? 0,
      SpinAxis: m.spinAxis ?? 0,
      TotalSpin: m.spinRate ?? 0,
      ...(m.backSpin !== undefined ? { BackSpin: m.backSpin } : typeof extra?.backSpin === 'number' ? { BackSpin: extra.backSpin } : {}),
      ...(m.sideSpin !== undefined ? { SideSpin: m.sideSpin } : typeof extra?.sideSpin === 'number' ? { SideSpin: extra.sideSpin } : {}),
      HLA: m.launchDirection ?? 0,
      VLA: m.launchAngle ?? 0
    },
    ShotDataOptions: {
      ContainsBallData: true,
      ContainsClubData: hasClub,
      LaunchMonitorIsReady: true,
      LaunchMonitorBallDetected: true,
      IsHeartBeat: false
    }
  }
  if (hasClub) {
    o.ClubData = {
      Speed: m.clubSpeed ?? 0,
      AngleOfAttack: m.attackAngle ?? 0,
      FaceToTarget: m.faceAngle ?? 0,
      Lie: 0,
      Loft: m.dynamicLoft ?? 0,
      Path: m.clubPath ?? 0,
      SpeedAtImpact: m.clubSpeed ?? 0,
      VerticalFaceImpact: 0,
      HorizontalFaceImpact: 0,
      ClosureRate: 0
    }
  }
  return JSON.stringify(o)
}

// ─── Garmin R10 ("E6 Connect" protocol) ────────────────────────────────────

/**
 * Garmin's SetBallData (from the Garmin Golf app in "E6 Connect" mode):
 * BallSpeed (mph), LaunchAngle, LaunchDirection (+ = right), TotalSpin,
 * BackSpin, SideSpin, SpinAxis in 0–360 where 360 − x is a tilt to the
 * right (the open-source R10 connectors flip it the same way for GSPro).
 */
export function readGarminBall(ball: unknown): { metrics: LmMetrics; extra: Record<string, number> } {
  const b = (ball && typeof ball === 'object' ? ball : {}) as Record<string, unknown>
  const extra: Record<string, number> = {}
  const back = num(b.BackSpin)
  const side = num(b.SideSpin)
  let axis = num(b.SpinAxis)
  if (axis !== undefined) {
    if (axis > 90) axis -= 360
    axis = round(-axis, 1)
    if (Object.is(axis, -0)) axis = 0
  }
  return {
    metrics: {
      ballSpeed: num(b.BallSpeed),
      launchAngle: num(b.LaunchAngle),
      launchDirection: num(b.LaunchDirection),
      spinRate: num(b.TotalSpin) ?? spinFromComponents(back, side).spinRate,
      spinAxis: axis,
      ...(back !== undefined ? { backSpin: back } : {}),
      ...(side !== undefined ? { sideSpin: side } : {})
    },
    extra
  }
}

/** Garmin's SetClubData: ClubHeadSpeed (mph), ClubAngleFace, ClubAnglePath (+ = right / in-to-out). */
export function readGarminClub(club: unknown): LmMetrics {
  const c = (club && typeof club === 'object' ? club : {}) as Record<string, unknown>
  const speed = num(c.ClubHeadSpeed)
  if (!speed) return {}
  return {
    clubSpeed: speed,
    faceAngle: num(c.ClubAngleFace),
    clubPath: num(c.ClubAnglePath),
    attackAngle: num(c.AttackAngle),
    dynamicLoft: num(c.DynamicLoft)
  }
}

export const garminMsg = {
  ack: (subType: string): string => JSON.stringify({ Details: 'Success.', SubType: subType, Type: 'ACK' }),
  simCommand: (subType: string): string => JSON.stringify({ SubType: subType, Type: 'SimCommand' }),
  /** Reply to the app's Handshake (values the E6 server sends; the app checks the protocol version) */
  handshake: (): string => JSON.stringify({
    Challenge: 'gQW3om37uK4OOU4FXQH9GWgljxOrNcL5MvubVHAtQC0x6Z1AwJTgAIKyamJJMzm9',
    E6Version: '2, 0, 0, 0',
    ProtocolVersion: '1.0.0.5',
    RequiredProtocolVersion: '1.0.0.0',
    Type: 'Handshake'
  }),
  authenticated: (): string => JSON.stringify({ Success: 'true', Type: 'Authentication' }),
  /** "Shot complete" with what we know (the app shows it; distances aren't measured here) */
  shotComplete: (m: LmMetrics, clubRaw: string, extra: Record<string, number>): string => JSON.stringify({
    Details: {
      Apex: 0,
      BallData: {
        BackSpin: m.backSpin ?? extra.backSpin ?? m.spinRate ?? 0,
        BallSpeed: m.ballSpeed ?? 0,
        LaunchAngle: m.launchAngle ?? 0,
        LaunchDirection: m.launchDirection ?? 0,
        SideSpin: m.sideSpin ?? extra.sideSpin ?? 0,
        SpinAxis: m.spinAxis === undefined ? 0 : (360 - m.spinAxis) % 360,
        TotalSpin: m.spinRate ?? 0
      },
      BallInHole: false,
      BallLocation: 'Fairway',
      CarryDeviationAngle: 0,
      CarryDeviationFeet: 0,
      CarryDistance: (m.carry ?? 0) * 3,
      ClubData: {
        ClubAngleFace: m.faceAngle ?? 0,
        ClubAnglePath: m.clubPath ?? 0,
        ClubHeadSpeed: (m.clubSpeed ?? 0) * 1.46667,
        ClubHeadSpeedMPH: m.clubSpeed ?? 0,
        ClubType: clubRaw || 'Unknown',
        SmashFactor: m.smashFactor ?? 0
      },
      DistanceToPin: 0,
      TotalDeviationAngle: 0,
      TotalDeviationFeet: 0,
      TotalDistance: (m.total ?? m.carry ?? 0) * 3
    },
    SubType: 'ShotComplete',
    Type: 'SimCommand'
  })
}

// ─── JSON over TCP: split a byte stream into whole messages ───────────────

/**
 * Launch monitor connectors write JSON objects back to back with no
 * separator (sometimes several in one packet, sometimes one split across
 * two). Feed it text; it hands back each complete object.
 */
export class JsonStream {
  private buf = ''

  feed(text: string): unknown[] {
    this.buf += text
    const out: unknown[] = []
    let depth = 0
    let inStr = false
    let esc = false
    let start = -1
    let consumed = 0
    for (let i = 0; i < this.buf.length; i++) {
      const ch = this.buf[i]
      if (inStr) {
        if (esc) esc = false
        else if (ch === '\\') esc = true
        else if (ch === '"') inStr = false
        continue
      }
      if (ch === '"') { inStr = true; continue }
      if (ch === '{') {
        if (depth === 0) start = i
        depth++
      } else if (ch === '}') {
        if (depth === 0) { consumed = i + 1; continue } // stray brace: skip it
        depth--
        if (depth === 0 && start >= 0) {
          const piece = this.buf.slice(start, i + 1)
          try { out.push(JSON.parse(piece)) } catch { /* broken message: skip */ }
          consumed = i + 1
          start = -1
        }
      } else if (depth === 0) {
        consumed = i + 1 // whitespace / junk between messages
      }
    }
    this.buf = this.buf.slice(consumed)
    if (this.buf.length > 1_000_000) this.buf = '' // never grow without bound
    return out
  }
}

// ─── Any JSON (local web inbox, other tools) ───────────────────────────────

/**
 * A shot posted to the local web inbox. Accepts:
 *  - Sendaswing's own keys: { club, ballSpeed, carry, … } or { club, metrics: {…} }
 *  - a GSPro OpenConnect message (BallData / ClubData)
 *  - common names ("Ball Speed", "carry_distance", "launch_dir" …) via the CSV aliases
 */
export function readAnyJson(body: unknown): { club: string; clubRaw?: string; metrics: LmMetrics; extra: Record<string, string | number>; device?: string } | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  const o = body as Record<string, any>
  if (o.BallData && typeof o.BallData === 'object') {
    const r = readOpenConnect(o)
    if (!r.shot) return null
    const clubRaw = typeof o.Club === 'string' ? o.Club : undefined
    return { club: clubRaw ? clubFromGsproCode(clubRaw) || toClubKey(clubRaw) : '', clubRaw, metrics: r.metrics, extra: r.extra, device: r.device || undefined }
  }
  const src = (o.metrics && typeof o.metrics === 'object' ? o.metrics : o) as Record<string, unknown>
  const metrics: LmMetrics = {}
  const extra: Record<string, string | number> = {}
  for (const [k, v] of Object.entries(src)) {
    if (k === 'club' || k === 'device' || k === 'metrics') continue
    if ((METRIC_KEYS as string[]).includes(k)) {
      const n = num(v)
      if (n !== undefined) metrics[k as keyof LmMetrics] = n
      continue
    }
    const col = matchColumn(k)
    if (col) {
      const n = num(v)
      if (n === undefined) continue
      if (col.key !== 'club' && col.key !== 'date') metrics[col.key] = convertUnit(n, col.key, col.unit)
    }
  }
  const fin = finishMetrics(metrics)
  if (fin.ballSpeed === undefined && fin.carry === undefined) return null
  const clubRaw = typeof o.club === 'string' ? o.club : typeof o.Club === 'string' ? o.Club : undefined
  return {
    club: clubRaw ? toClubKey(clubRaw) || clubFromGsproCode(clubRaw) || clubFromGarmin(clubRaw) : '',
    clubRaw,
    metrics: fin,
    extra,
    device: typeof o.device === 'string' ? o.device : undefined
  }
}

// ─── CSV exports (Trackman, Garmin Golf, Rapsodo, FS Golf, Uneekor, GCQuad/FSX, SkyTrak …) ──

type Unit = 'mph' | 'ms' | 'kmh' | 'yd' | 'm' | 'ft' | 'in' | 'cm' | 'mm' | 'deg' | 'rpm' | ''
type ColumnKey = keyof LmMetrics | 'club' | 'date'

/**
 * Column names as the exports write them (lower case, units and punctuation
 * removed). First match wins, so the specific names come before the vague
 * ones ("club speed" before "club").
 */
const COLUMN_ALIASES: Array<[ColumnKey, string[]]> = [
  ['clubSpeed', ['club speed', 'club head speed', 'clubhead speed', 'club mph', 'club speed mph', 'clubspeed', 'club_speed', 'chs']],
  ['ballSpeed', ['ball speed', 'ball mph', 'ball speed mph', 'ballspeed', 'ball_speed', 'speed', 'bs']],
  ['smashFactor', ['smash factor', 'smash', 'efficiency', 'smashfactor', 'smash_factor']],
  ['launchAngle', ['launch angle', 'vertical launch angle', 'launch v', 'vla', 'launch', 'v launch', 'vertical launch', 'launchangle', 'launch_angle', 'elevation']],
  ['launchDirection', ['launch direction', 'horizontal launch angle', 'launch h', 'hla', 'side angle', 'azimuth', 'h launch', 'horizontal launch', 'launch dir', 'launchdirection', 'launch_direction', 'direction']],
  ['spinRate', ['spin rate', 'total spin', 'spin', 'spinrate', 'spin_rate', 'totalspin']],
  ['backSpin', ['back spin', 'backspin', 'back_spin']],
  ['sideSpin', ['side spin', 'sidespin', 'side_spin']],
  ['spinLoft', ['spin loft', 'spinloft', 'spin_loft']],
  ['dynamicLie', ['dynamic lie', 'dyn lie', 'lie', 'lie angle', 'club lie', 'dynamiclie']],
  ['closureRate', ['closure rate', 'closing rate', 'face closure rate', 'closurerate']],
  ['impactHeight', ['impact height', 'vertical face impact', 'impact vertical', 'v impact', 'face impact vertical', 'impactheight']],
  ['impactOffset', ['impact offset', 'horizontal face impact', 'impact horizontal', 'h impact', 'face impact horizontal', 'impactoffset']],
  ['swingPlane', ['swing plane', 'swingplane', 'swing_plane']],
  ['swingDirection', ['swing direction', 'swingdirection', 'swing_direction']],
  ['lowPoint', ['low point', 'low point distance', 'lowpoint', 'low_point']],
  ['hangTime', ['hang time', 'flight time', 'hangtime', 'hang_time', 'air time']],
  ['curve', ['curve', 'curve distance', 'carry curve']],
  ['sideTotal', ['side total', 'total side', 'total deviation distance', 'total deviation', 'side total distance', 'total lateral', 'lateral total']],
  ['roll', ['roll', 'roll distance', 'run', 'rollout']],
  ['fromPin', ['from pin', 'dist to pin', 'distance to pin', 'to pin']],
  ['spinAxis', ['spin axis', 'axis', 'spinaxis', 'spin_axis', 'spin tilt']],
  ['attackAngle', ['attack angle', 'angle of attack', 'aoa', 'attackangle', 'attack_angle', 'attack']],
  ['clubPath', ['club path', 'path', 'clubpath', 'club_path', 'swing path']],
  ['faceAngle', ['face angle', 'face to target', 'club face', 'face', 'faceangle', 'face_angle', 'face to target line']],
  ['faceToPath', ['face to path', 'facetopath', 'face_to_path', 'f2p']],
  ['dynamicLoft', ['dynamic loft', 'dyn loft', 'loft', 'dynamicloft', 'dynamic_loft', 'delivered loft']],
  ['height', ['height', 'apex', 'apex height', 'peak height', 'max height', 'max height ft']],
  ['landingAngle', ['landing angle', 'land angle', 'descent angle', 'decent angle', 'descent v', 'descent', 'land', 'landingangle']],
  ['carry', ['carry', 'carry distance', 'carry yds', 'carrydistance', 'carry_distance', 'carry dist']],
  ['total', ['total', 'total distance', 'total yds', 'totaldistance', 'total_distance', 'total dist', 'distance']],
  ['offline', ['side', 'offline', 'lateral', 'side carry', 'carry deviation distance', 'carry side', 'deviation', 'lateral carry', 'carry lateral', 'side distance', 'offline yds']],
  ['club', ['club', 'club type', 'club name', 'clubtype', 'club_type', 'club id']],
  ['date', ['date', 'time', 'date time', 'datetime', 'timestamp', 'shot time']]
]

const ALIAS_INDEX = new Map<string, ColumnKey>()
for (const [key, names] of COLUMN_ALIASES) for (const n of names) if (!ALIAS_INDEX.has(n)) ALIAS_INDEX.set(n, key)

function unitFrom(text: string): Unit {
  const t = text.toLowerCase()
  if (/m\/s|mps|\bms\b/.test(t)) return 'ms'
  if (/km\/h|kph|kmh/.test(t)) return 'kmh'
  if (/mph/.test(t)) return 'mph'
  if (/\byds?\b|yards?/.test(t)) return 'yd'
  if (/\bft\b|feet/.test(t)) return 'ft'
  if (/\bmm\b|millimet/.test(t)) return 'mm'
  if (/\bcm\b|centimet/.test(t)) return 'cm'
  if (/\bin\b|inch/.test(t)) return 'in'
  if (/\bm\b|meters?|metres?/.test(t)) return 'm'
  if (/rpm/.test(t)) return 'rpm'
  if (/deg|°/.test(t)) return 'deg'
  return ''
}

/** "Ball Speed [mph]" → { key: 'ballSpeed', unit: 'mph' }; null if it isn't a column we read. */
export function matchColumn(header: string): { key: ColumnKey; unit: Unit } | null {
  const unitText = (header.match(/[[(]([^\])]*)[\])]/g) ?? []).join(' ')
  let unit = unitFrom(unitText)
  const name = header
    .replace(/[[(][^\])]*[\])]/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[°.:#*]/g, ' ')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!name) return null
  let key = ALIAS_INDEX.get(name)
  if (!key) {
    // "Carry (yds)" style handled above; also "Carry Yds", "Ball Mph" trailing units
    const trimmed = name.replace(/\s(mph|yds?|ft|rpm|deg|m s|km h|m)$/, (u) => { unit = unit || unitFrom(u); return '' }).trim()
    key = ALIAS_INDEX.get(trimmed)
  }
  // FS Golf writes "Club (mph)" / "Ball (mph)": a speed, not the club name
  if (unit === 'mph' || unit === 'ms' || unit === 'kmh') {
    if (key === 'club' || name === 'club') key = 'clubSpeed'
    else if (name === 'ball') key = 'ballSpeed'
  }
  return key ? { key, unit } : null
}

function convertUnit(v: number, key: keyof LmMetrics, unit: Unit): number {
  switch (key) {
    case 'clubSpeed':
    case 'ballSpeed':
      return unit === 'ms' ? round(v * 2.23694, 1) : unit === 'kmh' ? round(v * 0.621371, 1) : v
    case 'carry':
    case 'total':
    case 'offline':
      return unit === 'm' ? round(v * 1.09361, 1) : unit === 'ft' ? round(v / 3, 1) : v
    case 'height':
      return unit === 'm' ? round(v * 3.28084, 1) : unit === 'yd' ? round(v * 3, 1) : v
    case 'curve':
    case 'sideTotal':
    case 'roll':
    case 'fromPin':
      return unit === 'm' ? round(v * 1.09361, 1) : unit === 'ft' ? round(v / 3, 1) : v
    case 'impactHeight':
    case 'impactOffset':
      return unit === 'in' ? round(v * 25.4, 1) : unit === 'cm' ? round(v * 10, 1) : v
    case 'lowPoint':
      return unit === 'cm' ? round(v / 2.54, 2) : unit === 'mm' ? round(v / 25.4, 2) : v
    default:
      return v
  }
}

/** Split CSV text into rows (quotes, commas or semicolons or tabs, CRLF). */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, '')
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? ''
  const counts: Array<[string, number]> = [[',', 0], [';', 0], ['\t', 0]].map(([d]) => [d as string, firstLine.split(d as string).length - 1])
  const delim = counts.sort((a, b) => b[1] - a[1])[0][1] > 0 ? counts[0][0] : ','
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let q = false
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    if (q) {
      if (ch === '"') {
        if (clean[i + 1] === '"') { cell += '"'; i++ } else q = false
      } else cell += ch
      continue
    }
    if (ch === '"') q = true
    else if (ch === delim) { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += ch
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

export interface CsvShot {
  club: string
  clubRaw?: string
  metrics: LmMetrics
  extra: Record<string, string | number>
  at?: string
  /** Row number in the file (1 = first data row), for "new rows only" */
  row: number
}

export interface CsvRead {
  /** Which export it looks like, for the import message */
  format: string
  /** header → what it was read as ('' = ignored) */
  columns: Array<{ header: string; key: string }>
  shots: CsvShot[]
  /** Rows that had no ball speed or carry (averages, blank lines, headers repeated) */
  skipped: number
}

const FORMAT_HINTS: Array<[string, RegExp]> = [
  ['Trackman', /trackman|dyn\.? loft|land\.? angle|spin axis.*\bside\b/i],
  ['Garmin Golf (R10 / R50)', /carry deviation distance|club face|apex height/i],
  ['Rapsodo', /rapsodo|side carry|club brand/i],
  ['FS Golf (Mevo / Mevo+)', /launch v|launch h|descent v|lateral \(/i],
  ['Foresight (GCQuad / GC3 / FSX)', /azimuth|efficiency|face to target/i],
  ['Uneekor', /uneekor|decent angle|side angle.*back spin/i],
  ['SkyTrak', /skytrak|side angle.*offline/i]
]

/** Read a launch monitor CSV export into shots (units converted, L/R signs read). */
export function readCsv(text: string): CsvRead {
  const rows = parseCsv(text)
  // The header is the first row with at least two columns we recognise (some exports start with title lines)
  let h = rows.findIndex((r) => r.filter((c) => matchColumn(c)).length >= 2)
  if (h < 0) return { format: 'Unknown', columns: [], shots: [], skipped: rows.length }
  const header = rows[h]
  let cols = header.map((c) => matchColumn(c))
  // Trackman / Garmin put the units on their own row under the header: "[mph]", "[deg]"
  const next = rows[h + 1]
  if (next && next.filter((c) => /^\s*[[(].*[\])]\s*$/.test(c)).length >= 2) {
    cols = cols.map((c, i) => (c && !c.unit ? { ...c, unit: unitFrom(next[i] ?? '') } : c))
    h++
  }
  // If both "Total Spin" and "Spin" style columns exist, the first wins; same for every key
  const seen = new Set<string>()
  const use = cols.map((c) => {
    if (!c || seen.has(c.key)) return null
    seen.add(c.key)
    return c
  })
  const headerText = header.join(' | ')
  const format = FORMAT_HINTS.find(([, re]) => re.test(headerText))?.[0] ?? 'Launch monitor export'

  const shots: CsvShot[] = []
  let skipped = 0
  for (let r = h + 1; r < rows.length; r++) {
    const row = rows[r]
    const metrics: LmMetrics = {}
    const extra: Record<string, string | number> = {}
    let clubRaw: string | undefined
    let at: string | undefined
    use.forEach((c, i) => {
      if (!c) return
      const cell = (row[i] ?? '').trim()
      if (!cell) return
      if (c.key === 'club') { clubRaw = cell; return }
      if (c.key === 'date') {
        const d = new Date(cell)
        if (!isNaN(d.getTime())) at = d.toISOString()
        return
      }
      const n = parseSigned(cell)
      if (n === undefined) return
      metrics[c.key] = convertUnit(n, c.key, c.unit)
    })
    const fin = finishMetrics(metrics)
    // Summary rows ("Average", "Std. Dev.") and blank shots are skipped
    const label = (row[0] ?? '').trim().toLowerCase()
    if ((fin.ballSpeed === undefined && fin.carry === undefined) || /^(avg|average|mean|std|stdev|std\.? ?dev|min|max|total)/.test(label)) {
      skipped++
      continue
    }
    shots.push({
      club: clubRaw ? toClubKey(clubRaw) || clubFromGsproCode(clubRaw) || clubFromGarmin(clubRaw) : '',
      clubRaw,
      metrics: fin,
      extra,
      at,
      row: r - h
    })
  }
  return {
    format,
    columns: header.map((hd, i) => ({ header: hd, key: use[i]?.key ?? '' })),
    shots,
    skipped
  }
}

// ─── The list of connections (Settings) ────────────────────────────────────

export interface ConnectorInfo {
  id: ConnectorId
  name: string
  /** One line: what it is */
  summary: string
  /** Launch monitors / software that can use it */
  works: string[]
  /** 'ready' = built; 'soon' = listed so it's visible, not built yet */
  status: 'ready' | 'soon'
}

export const CONNECTORS: ConnectorInfo[] = [
  {
    id: 'openConnect',
    name: 'GSPro OpenConnect',
    summary: 'Any launch monitor that can talk to GSPro can send its shots to Sendaswing — on its own, or passed through to GSPro at the same time.',
    works: [
      'Rapsodo MLM2PRO and FlightScope Mevo+ (MLM2PRO-GSPro-Connector)',
      'Garmin R10 (gspro-garmin-connect / gsp-r10-adapter)',
      'SkyTrak / SkyTrak+ (OpenSkyPlus)',
      'Square Golf, PiTrac, OpenFlight and other OpenConnect devices',
      'Any connector with an "Open API / OpenConnect v1" option'
    ],
    status: 'ready'
  },
  {
    id: 'garmin',
    name: 'Garmin R10 (E6 Connect)',
    summary: 'The Garmin Golf app sends shots straight to Sendaswing using its "E6 Connect" option — no extra program. Can also pass them on to GSPro.',
    works: ['Garmin Approach R10', 'Other Garmin monitors that offer "E6 Connect" in the Garmin Golf app'],
    status: 'ready'
  },
  {
    id: 'folder',
    name: 'Export folder (watch)',
    summary: 'Point Sendaswing at the folder your launch monitor software saves CSV exports to. New shots are added as the file grows.',
    works: ['Trackman', 'Foresight FSX (GCQuad / GC3)', 'Uneekor', 'FS Golf (Mevo / Mevo+)', 'Rapsodo', 'SkyTrak', 'Garmin Golf', 'Any CSV with a header row'],
    status: 'ready'
  },
  {
    id: 'file',
    name: 'Import a CSV file',
    summary: 'Add the shots from one exported CSV file to today\'s Scorecard.',
    works: ['Same exports as the watch folder'],
    status: 'ready'
  },
  {
    id: 'http',
    name: 'Local web inbox',
    summary: 'A small web address on this PC that accepts shots as JSON — for DIY monitors, scripts and other apps.',
    works: ['PiTrac / OpenFlight / home-built monitors', 'Scripts, Home Assistant, Node-RED', 'Anything that can send an HTTP POST'],
    status: 'ready'
  },
  {
    id: 'screen',
    name: 'Read the sim screen',
    summary: 'Reads the numbers off the simulator\'s data tiles after each shot, using Windows\' built-in text reading. For monitors with no open connection. Tells you if the right tiles aren\'t showing.',
    works: ['GSPro (any launch monitor)', 'Trackman TPS', 'Trackman Range', 'Other sims: "Find it myself" (best effort)'],
    status: 'ready'
  }
]
