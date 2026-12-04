/**
 * The main window fits whatever screen it's on (Dec 3 2026, Granite Links: on
 * the 4K projector everything was tiny, then the window was too big for a
 * normal monitor).
 *
 *  - First launch: 90% of the screen the mouse is on, centred (maximized on
 *    small screens). After that it opens where it was left, if that screen is
 *    still connected; otherwise back on the main screen.
 *  - Size of everything (zoom) follows the screen the window is on: a 1920×1080
 *    screen = 100%, a 4K screen at 100% Windows scaling = 200%, a small laptop
 *    = 80% (never smaller). Moving the window to another screen re-sizes it.
 *  - Settings → General → Interface size multiplies that (80%–150%).
 *  - A window bigger than its new screen is shrunk to fit.
 *
 * Saved in <userData>/window-state.json. Only the main window is zoomed; the
 * Stream and Scorecard mini windows keep their own size.
 */
import { app, ipcMain, screen, type BrowserWindow, type Display, type Rectangle } from 'electron'
import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'

/** Smallest window, in Windows' own (scaled) pixels */
export const MIN_WIDTH = 960
export const MIN_HEIGHT = 600

/** The screen size the app is laid out for (zoom 1) */
const DESIGN_WIDTH = 1920
const DESIGN_HEIGHT = 1040

const STATE_PATH = join(app.getPath('userData'), 'window-state.json')

interface WindowState {
  bounds?: Rectangle
  maximized?: boolean
  /** Settings → Interface size (1 = automatic size only) */
  uiScale?: number
}

function readState(): WindowState {
  try { return JSON.parse(readFileSync(STATE_PATH, 'utf8')) as WindowState } catch { return {} }
}

function writeState(patch: Partial<WindowState>): void {
  try { writeFileSync(STATE_PATH, JSON.stringify({ ...readState(), ...patch }, null, 2)) } catch { /* not critical */ }
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

/** Zoom for a screen on its own: 1920×1080 = 1, 4K at 100% Windows scaling = 2, small laptop = 0.8 */
export function autoZoom(d: Display): number {
  const { width, height } = d.workAreaSize
  const z = Math.min(width / DESIGN_WIDTH, height / DESIGN_HEIGHT)
  return clamp(Math.round(z * 20) / 20, 0.8, 2.5)
}

function userScale(): number {
  const s = Number(readState().uiScale)
  return Number.isFinite(s) && s > 0 ? clamp(s, 0.7, 1.6) : 1
}

/** Is enough of this rectangle on a connected screen to grab the title bar? */
function onSomeScreen(b: Rectangle): boolean {
  return screen.getAllDisplays().some((d) => {
    const wa = d.workArea
    const ix = Math.min(b.x + b.width, wa.x + wa.width) - Math.max(b.x, wa.x)
    const iy = Math.min(b.y + 40, wa.y + wa.height) - Math.max(b.y, wa.y)
    return ix > 120 && iy > 20
  })
}

/** Shrink/move a rectangle so it sits inside a screen's work area. */
function fitInto(b: Rectangle, wa: Rectangle): Rectangle {
  const width = clamp(b.width, Math.min(MIN_WIDTH, wa.width), wa.width)
  const height = clamp(b.height, Math.min(MIN_HEIGHT, wa.height), wa.height)
  const x = clamp(b.x, wa.x, wa.x + wa.width - width)
  const y = clamp(b.y, wa.y, wa.y + wa.height - height)
  return { x, y, width, height }
}

/** Where the main window opens. */
export function startBounds(): { bounds: Rectangle; maximized: boolean } {
  const st = readState()
  if (st.bounds && onSomeScreen(st.bounds)) {
    const d = screen.getDisplayMatching(st.bounds)
    return { bounds: fitInto(st.bounds, d.workArea), maximized: !!st.maximized }
  }
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const wa = d.workArea
  const width = Math.max(Math.min(MIN_WIDTH, wa.width), Math.round(wa.width * 0.9))
  const height = Math.max(Math.min(MIN_HEIGHT, wa.height), Math.round(wa.height * 0.9))
  return {
    bounds: { x: wa.x + Math.round((wa.width - width) / 2), y: wa.y + Math.round((wa.height - height) / 2), width, height },
    maximized: wa.width < 1600
  }
}

/** Keep the window sized right for its screen from now on. */
export function attachWindowFit(win: BrowserWindow): void {
  let lastZoom = 0
  let timer: ReturnType<typeof setTimeout> | null = null

  const display = (): Display => screen.getDisplayMatching(win.getBounds())

  const applyZoom = (): void => {
    if (win.isDestroyed()) return
    const z = clamp(Math.round(autoZoom(display()) * userScale() * 100) / 100, 0.6, 3)
    if (z !== lastZoom || Math.abs(win.webContents.getZoomFactor() - z) > 0.001) {
      lastZoom = z
      win.webContents.setZoomFactor(z)
    }
  }

  const refit = (): void => {
    if (win.isDestroyed()) return
    if (!win.isMaximized() && !win.isFullScreen()) {
      const b = win.getBounds()
      if (!onSomeScreen(b)) {
        // Its screen was unplugged: back to the main screen
        win.setBounds(fitInto(b, screen.getPrimaryDisplay().workArea))
      } else {
        const wa = display().workArea
        if (b.width > wa.width || b.height > wa.height) win.setBounds(fitInto(b, wa))
      }
    }
    applyZoom()
    save()
  }

  const save = (): void => {
    if (win.isDestroyed() || win.isMinimized()) return
    const maximized = win.isMaximized()
    writeState(maximized ? { maximized } : { maximized, bounds: win.getBounds() })
  }

  const soon = (): void => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(refit, 250)
  }

  win.on('move', soon)
  win.on('resize', soon)
  win.on('maximize', soon)
  win.on('unmaximize', soon)
  // Zoom is reset by a page (re)load
  win.webContents.on('did-finish-load', () => { lastZoom = 0; applyZoom() })

  const onScreens = (): void => soon()
  screen.on('display-metrics-changed', onScreens)
  screen.on('display-added', onScreens)
  screen.on('display-removed', onScreens)
  win.on('closed', () => {
    if (timer) clearTimeout(timer)
    screen.removeListener('display-metrics-changed', onScreens)
    screen.removeListener('display-added', onScreens)
    screen.removeListener('display-removed', onScreens)
  })

  // Settings → General → Interface size
  ipcMain.handle('ui-scale:get', () => ({ scale: userScale(), auto: autoZoom(display()), zoom: win.webContents.getZoomFactor() }))
  ipcMain.handle('ui-scale:set', (_e, scale: unknown) => {
    const s = clamp(Number(scale) || 1, 0.7, 1.6)
    writeState({ uiScale: s })
    applyZoom()
    return { scale: s, auto: autoZoom(display()), zoom: win.webContents.getZoomFactor() }
  })

  applyZoom()
}
