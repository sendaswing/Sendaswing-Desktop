import { app, BrowserWindow, shell, protocol, net, session, ipcMain } from 'electron'
import { join } from 'path'
import { pathToFileURL } from 'url'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { registerIpcHandlers } from './ipc'
import { getCameraBackend, setCameraBackend } from './ipc/settings'
import { startBounds, attachWindowFit, MIN_WIDTH, MIN_HEIGHT } from './windowFit'
import log from 'electron-log/main'

// sas-media://  →  streams a local video file to <video> without copying it
// through IPC. Must be registered before app is ready. URL form:
//   sas-media:///C:/path/to/clip.mp4   (path is URI-encoded by the preload helper)
// Keep rendering and timers running when GSPro (or anything else) covers our
// windows. Without these, Windows reports the window as hidden, Chromium stops
// painting it (OBS Window Capture freezes on the last frame) and throttles
// timers (the trigger mic's 10 ms polling slows to once a second).
//
// All disabled features must go in ONE switch — a second 'disable-features'
// would replace the first. 'MediaFoundationVideoCapture' is added when the
// camera driver mode is Compatibility (DirectShow), see ipc/settings.ts.
const disabledFeatures = ['CalculateNativeWinOcclusion']
if (process.platform === 'win32' && getCameraBackend() === 'compatibility') {
  disabledFeatures.push('MediaFoundationVideoCapture')
}
app.commandLine.appendSwitch('disable-features', disabledFeatures.join(','))
app.commandLine.appendSwitch('disable-renderer-backgrounding')
app.commandLine.appendSwitch('disable-background-timer-throttling')
// Laptops with two graphics chips: Windows gives us the slow built-in one unless asked (the Sim ran at
// 12-16 fps on it, with an RTX 3070 idle beside it). No effect on a PC with one.
app.commandLine.appendSwitch('force_high_performance_gpu')

/** window.open() name the renderer uses for the OBS stream window (see components/stream/streamWindow.tsx). */
const STREAM_WINDOW_NAME = 'sas-stream'
/** window.open() name of the Scorecard mini window (renderer components/scorecard/mini/miniWindow.tsx). */
const MINI_WINDOW_NAME = 'sas-scorecard-mini'
/** The open Scorecard overlay (mini window), for click-through */
let overlayWindow: BrowserWindow | null = null
// The overlay's circle is under the pointer (false) or not (true = clicks go to the sim)
ipcMain.on('overlay:click-through', (_e, through: unknown) => {
  if (!overlayWindow || overlayWindow.isDestroyed()) return
  if (through) overlayWindow.setIgnoreMouseEvents(true, { forward: true })
  else overlayWindow.setIgnoreMouseEvents(false)
})

/**
 * SaS tab: sendaswing.com runs in a <webview> with its own saved session
 * (stays signed in between launches, kept apart from the app itself).
 * Must match SAS_PARTITION in renderer components/sas/SasView.tsx.
 */
const SAS_PARTITION = 'persist:sendaswing'

/** Hosts that open inside the SaS tab; any other link opens in the default browser. */
function isSendaswingUrl(url: string): boolean {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && (u.hostname === 'sendaswing.com' || u.hostname.endsWith('.sendaswing.com'))
  } catch {
    return false
  }
}

function openExternalSafe(url: string): void {
  try {
    const u = new URL(url)
    if (u.protocol === 'https:' || u.protocol === 'http:' || u.protocol === 'mailto:') shell.openExternal(url)
  } catch { /* ignore malformed links */ }
}

/**
 * Lock down the SaS webview: no Node, no preload, https only. Popups from the
 * site load in the same tab when they're sendaswing.com pages, otherwise they
 * open in the default browser.
 */
function setupSasWebview(mainWindow: BrowserWindow): void {
  mainWindow.webContents.on('will-attach-webview', (event, webPreferences, params) => {
    delete (webPreferences as any).preload
    webPreferences.nodeIntegration = false
    webPreferences.contextIsolation = true
    webPreferences.sandbox = true
    if (!params.src.startsWith('https://') || params.partition !== SAS_PARTITION) event.preventDefault()
  })

  // Only what a normal website needs; no camera/mic/location for the site
  const sasSession = session.fromPartition(SAS_PARTITION)
  sasSession.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(permission === 'fullscreen' || permission === 'clipboard-sanitized-write')
  })
}

app.on('web-contents-created', (_e, contents) => {
  if (contents.getType() !== 'webview') return
  contents.setWindowOpenHandler(({ url }) => {
    if (isSendaswingUrl(url)) contents.loadURL(url)
    else openExternalSafe(url)
    return { action: 'deny' }
  })
})

protocol.registerSchemesAsPrivileged([
  { scheme: 'sas-media', privileges: { stream: true, supportFetchAPI: true, bypassCSP: true, secure: true, corsEnabled: true } }
])

function registerMediaProtocol(): void {
  protocol.handle('sas-media', async (request) => {
    try {
      // sas-media:///C%3A/dir/clip.mp4  →  C:/dir/clip.mp4
      const raw = request.url.replace(/^sas-media:\/\/\/?/, '')
      let filePath = decodeURIComponent(raw.split('?')[0])
      if (process.platform === 'win32' && /^\/[A-Za-z]:/.test(filePath)) filePath = filePath.slice(1)

      // Forward only the Range header so <video> can seek; nothing else.
      const range = request.headers.get('range')
      const res = await net.fetch(pathToFileURL(filePath).toString(), {
        headers: range ? { Range: range } : {}
      })
      if (!res.ok && res.status !== 206) {
        console.error('[sas-media] fetch failed', res.status, filePath)
        return res
      }
      // CORS headers so thumbnails can read a frame onto a canvas
      // (lib/utils/videoThumb.ts uses crossOrigin="anonymous")
      const headers = new Headers(res.headers)
      headers.set('Access-Control-Allow-Origin', '*')
      headers.set('Cross-Origin-Resource-Policy', 'cross-origin')
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
    } catch (err) {
      console.error('[sas-media] error serving', request.url, err)
      return new Response('Not found', { status: 404 })
    }
  })
}

function createWindow(): void {
  // Fits the screen it opens on (windowFit.ts, Dec 3 2026: it used to be a fixed 1440×900)
  const start = startBounds()
  const mainWindow = new BrowserWindow({
    ...start.bounds,
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    show: false,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#0a0a0a',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      // SaS tab hosts sendaswing.com in a <webview> (locked down in setupSasWebview)
      webviewTag: true
    }
  })
  setupSasWebview(mainWindow)

  mainWindow.webContents.session.setPermissionRequestHandler((_wc, permission, callback) => {
    if (permission === 'media') callback(true)
    else callback(false)
  })

  mainWindow.on('ready-to-show', () => {
    if (start.maximized) mainWindow.maximize()
    mainWindow.show()
  })
  attachWindowFit(mainWindow)

  mainWindow.webContents.setWindowOpenHandler(({ url, frameName }) => {
    // The OBS stream window: a plain 1920x1080 window the renderer draws into
    if (frameName === STREAM_WINDOW_NAME) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 1920,
          height: 1080,
          useContentSize: true,
          minWidth: 480,
          minHeight: 270,
          title: 'SaS Stream',
          backgroundColor: '#000000',
          autoHideMenuBar: true,
          webPreferences: { backgroundThrottling: false }
        }
      }
    }
    // Scorecard overlay (Dec 4 2026, replaces the Dec 3 mini box): a round,
    // see-through widget over the sim (one-screen setups: sim in borderless
    // windowed). No frame, no taskbar button, never takes focus from the sim
    // (focusable: false), clicks outside the circle go through to the sim
    // (overlay:click-through). Size/position come from window.open()'s features.
    if (frameName === MINI_WINDOW_NAME) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          frame: false,
          transparent: true,
          hasShadow: false,
          thickFrame: false,
          focusable: false,
          resizable: false,
          minimizable: false,
          maximizable: false,
          fullscreenable: false,
          skipTaskbar: true,
          alwaysOnTop: true,
          title: 'SaS Scorecard',
          backgroundColor: '#00000000',
          autoHideMenuBar: true,
          webPreferences: { backgroundThrottling: false }
        }
      }
    }
    shell.openExternal(url)
    return { action: 'deny' }
  })

  mainWindow.webContents.on('did-create-window', (child, details) => {
    child.removeMenu()
    // Highest on-top level, so it stays over a borderless-fullscreen sim (GSPro)
    if (details.frameName === MINI_WINDOW_NAME) {
      child.setAlwaysOnTop(true, 'screen-saver')
      // Left out of screen captures (Windows 10 2004+): screen reading reads the sim
      // straight through the overlay, so it can sit anywhere, even over the tiles.
      // (OBS Display/Window Capture won't show it either.)
      child.setContentProtection(true)
      // Clicks go through to the sim until the pointer is over the circle
      child.setIgnoreMouseEvents(true, { forward: true })
      overlayWindow = child
      child.on('closed', () => { if (overlayWindow === child) overlayWindow = null })
    }
  })

  // Closing the main window closes the stream window too
  mainWindow.on('closed', () => {
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.isDestroyed()) w.close()
    }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

  // If the window's renderer dies (e.g. a camera driver takes it down), log
  // why and reload it instead of leaving a dead window behind.
  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    log.error('[crash] renderer gone:', details.reason, 'exit code', details.exitCode)
    if (details.reason !== 'clean-exit' && !mainWindow.isDestroyed()) mainWindow.webContents.reload()
  })

  mainWindow.on('closed', () => log.info('[app] main window closed'))
  mainWindow.webContents.on('unresponsive', () => log.warn('[app] window stopped responding'))
  mainWindow.webContents.on('responsive', () => log.info('[app] window responding again'))

  registerIpcHandlers(mainWindow)
}

/** 0x40010004 DBG_TERMINATE_PROCESS: Windows ended the process (shutdown, sign-out, End task) */
const WINDOWS_TERMINATED = 0x40010004

// ── Crash logging (Dec 2 2026): every way the app can die leaves a line in
// %APPDATA%\\sendaswing-desktop\\logs\\main.log, renderer errors included ──
process.on('uncaughtException', (err) => log.error('[crash] main uncaught exception:', err?.stack ?? err))
process.on('unhandledRejection', (r: any) => log.error('[crash] main unhandled rejection:', r?.stack ?? r))
app.on('before-quit', () => log.info('[app] quitting'))
ipcMain.on('log:renderer', (_e, level: unknown, msg: unknown) => {
  const text = String(msg ?? '').slice(0, 4000)
  if (level === 'error') log.error('[renderer]', text)
  else if (level === 'warn') log.warn('[renderer]', text)
  else log.info('[renderer]', text)
})

app.whenReady().then(() => {
  electronApp.setAppUserModelId('com.sendaswing.desktop')
  registerMediaProtocol()
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })
  // Cameras run in Chromium's separate video-capture process. When a camera
  // driver crashes that process, every camera stops until it restarts — log it
  // so we can see which one it was (log file: %APPDATA%\\sendaswing-desktop\\logs\\main.log).
  log.info('[cameras] driver mode:', getCameraBackend())
  app.on('child-process-gone', (_e, details) => {
    log.error('[crash] child process gone:', details.type, details.serviceName ?? '', details.reason, 'exit code', details.exitCode)
    if (!/video_capture/i.test(details.serviceName ?? '') || details.reason === 'clean-exit') return
    // Windows ending the app (restart, sign-out, End task) kills every helper at once with
    // 0x40010004 (DBG_TERMINATE_PROCESS) = not a camera driver crash (Dec 10 2026, Granite:
    // a restart flipped cameras to compatibility mode). Only a real crash switches modes.
    if (details.reason === 'killed' || details.exitCode === WINDOWS_TERMINATED) {
      log.info('[cameras] camera process ended by Windows (restart / sign-out / End task), not a crash: driver mode kept')
      return
    }
    // The camera process crashed. Switch to Compatibility (DirectShow) for the
    // next launch if we weren't already on it, and tell the window.
    const switched = process.platform === 'win32' && getCameraBackend() !== 'compatibility'
    if (switched) {
      setCameraBackend('compatibility')
      log.warn('[cameras] switched camera driver mode to compatibility (DirectShow) for next launch')
    }
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.isDestroyed()) w.webContents.send('camera:service-crashed', { switched })
    }
  })
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
