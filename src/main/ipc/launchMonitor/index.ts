/**
 * Launch monitor connections (Nov 30 2026). One hub owns every connection,
 * keeps their settings in <userData>/launch-monitors.json, and passes shots
 * to the renderer (`lm:shot`), which adds them to the Scorecard. Statuses go
 * out as `lm:status` (the whole list each time).
 *
 * Connections (see src/shared/launchMonitor.ts CONNECTORS):
 *   openConnect  GSPro OpenConnect v1 (stand in for GSPro, or in front of it)
 *   garmin       Garmin R10 via the Garmin Golf app's E6 Connect option
 *   http         local web inbox (JSON POST)
 *   folder       watch an export folder for new CSV rows
 *   file         one-off CSV import (read here, added by the renderer)
 *   screen       read the sim's data tiles off the screen (Windows OCR, screenScan.ts)
 *
 * Nothing listens until a connection is switched on in Settings.
 */
import { app, dialog, ipcMain, type BrowserWindow } from 'electron'
import { promises as fsp, readFileSync, writeFileSync } from 'fs'
import { basename, join } from 'path'
import log from 'electron-log/main'
import {
  CONNECTORS, cleanLmConfig, readCsv,
  type ConnectorId, type ConnectorStatus, type LaunchMonitorConfig, type LmShot
} from '../../../shared/launchMonitor'
import { lanAddresses, type ConnectorHost } from './host'
import { OpenConnectServer } from './openConnect'
import { GarminE6Server } from './garminE6'
import { HttpInbox } from './httpInbox'
import { FolderWatch } from './folderWatch'
import { ScreenScanner } from './screenScan'
import { isBufferedSaveBusy } from '../bufferedCapture'

const CONFIG_PATH = (): string => join(app.getPath('userData'), 'launch-monitors.json')

let win: BrowserWindow | null = null
let config: LaunchMonitorConfig = cleanLmConfig({})
let player: { club: string; handed: 'RH' | 'LH' } = { club: '', handed: 'RH' }

const statuses = new Map<ConnectorId, ConnectorStatus>(
  CONNECTORS.map((c) => [c.id, { id: c.id, state: 'off', detail: c.status === 'soon' ? 'Coming soon' : 'Off', shots: 0 }])
)

function send(channel: string, payload: unknown): void {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
}

let statusTimer: ReturnType<typeof setTimeout> | null = null
function pushStatuses(): void {
  // Several connections report at once on start: send one update
  if (statusTimer) return
  statusTimer = setTimeout(() => {
    statusTimer = null
    send('lm:status', [...statuses.values()])
  }, 50)
}

const host: ConnectorHost = {
  shot: (shot: LmShot) => {
    // The club the shot is filed under: the monitor's, else the one picked in Sendaswing (Dec 5 2026: the
    // log said "no club" for every screen-read shot even with a club picked)
    const club = shot.club || shot.clubRaw || (player.club ? `${player.club} (picked)` : shot.simClub ? `sim shows ${shot.simClub.raw}` : 'no club')
    log.info(`[lm] ${shot.updates ? 'same shot re-read' : 'shot'} from ${shot.device}: ${club} ${shot.metrics.ballSpeed ?? '?'} mph${shot.metrics.carry !== undefined ? ` ${shot.metrics.carry} yd` : ''}`)
    send('lm:shot', shot)
  },
  status: (id, patch) => {
    const cur = statuses.get(id) ?? { id, state: 'off', detail: '', shots: 0 }
    statuses.set(id, { ...cur, ...patch, id })
    pushStatuses()
  },
  player: () => player,
  log: (msg, err) => (err ? log.warn(msg, err) : log.info(msg))
}

const openConnect = new OpenConnectServer(host)
const garmin = new GarminE6Server(host)
const inbox = new HttpInbox(host)
const folder = new FolderWatch(host)
let scanner: ScreenScanner | null = null

function loadConfig(): LaunchMonitorConfig {
  try {
    return cleanLmConfig(JSON.parse(readFileSync(CONFIG_PATH(), 'utf8')))
  } catch {
    return cleanLmConfig({})
  }
}

function saveConfig(cfg: LaunchMonitorConfig): void {
  try {
    writeFileSync(CONFIG_PATH(), JSON.stringify(cfg, null, 2), 'utf8')
  } catch (err) {
    log.warn('[lm] could not save launch-monitors.json', err)
  }
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

/** Start/stop/restart only the connections whose settings changed. */
function apply(next: LaunchMonitorConfig, prev: LaunchMonitorConfig | null): void {
  if (!prev || !same(next.openConnect, prev.openConnect)) {
    if (next.openConnect.enabled) openConnect.start(next.openConnect)
    else openConnect.stop()
  }
  if (!prev || !same(next.garmin, prev.garmin)) {
    if (next.garmin.enabled) garmin.start(next.garmin)
    else garmin.stop()
  }
  if (!prev || !same(next.http, prev.http)) {
    if (next.http.enabled) inbox.start(next.http)
    else inbox.stop()
  }
  if (!prev || !same(next.folder, prev.folder)) {
    if (next.folder.enabled) void folder.start(next.folder)
    else folder.stop()
  }
  if (scanner && (!prev || !same(next.screen, prev.screen))) {
    if (next.screen.enabled) void scanner.start(next.screen)
    else scanner.stop()
  }
}

/** A made-up 7-iron, to check a connection all the way to the Scorecard. */
function testShot(id: ConnectorId): LmShot {
  const jitter = (v: number, by: number): number => Math.round((v + (Math.random() - 0.5) * 2 * by) * 10) / 10
  return {
    connector: id,
    device: `Test shot (${CONNECTORS.find((c) => c.id === id)?.name ?? id})`,
    club: player.club || '7i',
    metrics: {
      clubSpeed: jitter(87, 2),
      ballSpeed: jitter(120, 3),
      launchAngle: jitter(17.5, 1),
      launchDirection: jitter(0, 2),
      spinRate: Math.round(jitter(6500, 300)),
      spinAxis: jitter(0, 4),
      carry: jitter(165, 5),
      offline: jitter(0, 6)
    },
    extra: { test: 1 },
    at: new Date().toISOString()
  }
}

export function registerLaunchMonitorHandlers(mainWindow: BrowserWindow): void {
  win = mainWindow
  config = loadConfig()
  scanner = new ScreenScanner(host, app.getPath('userData'), isBufferedSaveBusy, (issue) => send('scan:issue', issue))
  apply(config, null)

  app.on('before-quit', () => {
    openConnect.stop()
    garmin.stop()
    inbox.stop()
    folder.stop()
    scanner?.dispose()
  })

  ipcMain.handle('lm:get', () => ({ config, statuses: [...statuses.values()], addresses: lanAddresses() }))

  ipcMain.handle('lm:set-config', (_e, raw: unknown) => {
    const next = cleanLmConfig(raw)
    const prev = config
    config = next
    saveConfig(next)
    apply(next, prev)
    return next
  })

  /** The club picked in Sendaswing + the golfer's handedness (sent to OpenConnect monitors). */
  ipcMain.handle('lm:set-player', (_e, p: { club?: string; handed?: string }) => {
    player = { club: typeof p?.club === 'string' ? p.club : '', handed: p?.handed === 'LH' ? 'LH' : 'RH' }
    openConnect.sendPlayer()
    return true
  })

  ipcMain.handle('lm:choose-folder', async () => {
    const r = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose the folder your launch monitor saves exports to',
      defaultPath: config.folder.dir || app.getPath('documents'),
      properties: ['openDirectory']
    })
    return r.canceled || !r.filePaths[0] ? null : r.filePaths[0]
  })

  /** Pick a CSV export and read it (the renderer shows what was found, then adds the shots). */
  ipcMain.handle('lm:read-file', async () => {
    const r = await dialog.showOpenDialog(mainWindow, {
      title: 'Import shots from a launch monitor export',
      defaultPath: config.folder.dir || app.getPath('documents'),
      properties: ['openFile'],
      filters: [{ name: 'Shot exports', extensions: ['csv', 'tsv', 'txt'] }, { name: 'All files', extensions: ['*'] }]
    })
    const file = r.canceled ? '' : r.filePaths[0]
    if (!file) return null
    try {
      const st = await fsp.stat(file)
      if (st.size > 50 * 1024 * 1024) return { ok: false, name: basename(file), error: 'That file is too big to be a shot export.' }
      const read = readCsv(await fsp.readFile(file, 'utf8'))
      return { ok: true, name: basename(file), ...read }
    } catch (err) {
      return { ok: false, name: basename(file), error: err instanceof Error ? err.message : String(err) }
    }
  })

  /** A strike was heard on Capture: look at the sim screen fast for a few seconds */
  ipcMain.on('lm:scan-hint', () => scanner?.hint())

  /** Screens for the "which screen is the sim on" picker (with small pictures). */
  ipcMain.handle('lm:scan-displays', () => ScreenScanner.displaysWithThumbs())

  /** Read the sim screen right now and report what's there (works even when screen reading is off). */
  ipcMain.handle('lm:scan-check', async () => {
    if (!scanner) return { ok: false, issue: null, tiles: [], regions: [], error: 'Not ready' }
    try {
      return await scanner.check(config.screen)
    } catch (err) {
      return { ok: false, issue: null, tiles: [], regions: [], error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('lm:test-shot', (_e, id: ConnectorId) => {
    host.shot(testShot(id))
    return true
  })
}
