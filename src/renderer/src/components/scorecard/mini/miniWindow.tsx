/**
 * Scorecard overlay (Dec 4 2026, Brendan; replaces the Dec 3 mini box with
 * its four versions): ONE round widget with a see-through background that
 * sits on top of the sim. Made for one-screen bays too: the sim runs in
 * borderless windowed (exclusive full screen would cover it), Sendaswing
 * stays open behind the sim on Capture, so Buffered capture and the trigger
 * mic keep saving swings (main keeps the app running when it's covered).
 *
 *   - Just the circle: a gold centre disc with the score, four coloured score
 *     rings, a small club circle attached outside them, and rotate / close
 *     buttons floating in the top corners (MiniScorecard.tsx).
 *   - Drag it by the centre. Rotate = which score is big in the middle (last
 *     shot → this club → session → all-time).
 *   - Never takes focus from the sim, and clicks outside the circle go through
 *     to the sim (main: focusable false + overlay:click-through).
 *   - Left out of screen captures, so screen reading sees the sim straight
 *     through it (it can sit anywhere).
 *
 * Built like the Stream window (stream/streamWindow.tsx): window.open() from
 * the main window, same JS and Zustand stores; never touches cameras.
 * Remembered in localStorage (`sas-mini-scorecard`): position + centre score.
 */
import React from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MiniScorecard, OVERLAY_SIZE, RINGS_OUTER, type OverlayFocus } from './MiniScorecard'
import { useUiStore } from '../../../store/uiStore'

/** Must match MINI_WINDOW_NAME in src/main/index.ts. */
const WINDOW_NAME = 'sas-scorecard-mini'
/** Main (screen reading, window setup) recognises the window by this title. */
export const MINI_WINDOW_TITLE = 'SaS Scorecard'

const STORAGE_KEY = 'sas-mini-scorecard'
const FOCUSES: OverlayFocus[] = ['shot', 'club', 'session', 'master']

interface Saved { focus: OverlayFocus; x?: number; y?: number }

function load(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    const focus: OverlayFocus = FOCUSES.includes(v?.focus) ? v.focus : 'shot'
    return { focus, x: Number.isFinite(v?.x) ? v.x : undefined, y: Number.isFinite(v?.y) ? v.y : undefined }
  } catch {
    return { focus: 'shot' }
  }
}

function save(s: Saved): void {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)) } catch { /* not critical */ }
}

const BASE_CSS = `
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: transparent; }
  * { box-sizing: border-box; }
  body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; -webkit-font-smoothing: antialiased; user-select: none; }
  button { font-family: inherit; }
`

let miniWin: Window | null = null
let root: Root | null = null
let watch: ReturnType<typeof setInterval> | null = null
let current: Saved = load()
let through = true

const api = (): any => (window as any).electronAPI

/** Tell main whether clicks should go through to the sim (only sent when it changes). */
function setClickThrough(on: boolean): void {
  if (on === through) return
  through = on
  api()?.overlay?.clickThrough?.(on)
}

export function isMiniWindowOpen(): boolean {
  return !!miniWin && !miniWin.closed
}

export function openMiniWindow(): void {
  if (miniWin && !miniWin.closed) return
  current = load()
  const where = current.x !== undefined && current.y !== undefined ? `,left=${Math.round(current.x)},top=${Math.round(current.y)}` : ''
  const win = window.open('', WINDOW_NAME, `width=${OVERLAY_SIZE},height=${OVERLAY_SIZE}${where}`)
  if (!win) {
    useUiStore.getState().showToast("Couldn't open the Scorecard overlay", 'error')
    return
  }
  miniWin = win
  through = true // main starts it click-through

  const doc = win.document
  doc.title = MINI_WINDOW_TITLE
  const style = doc.createElement('style')
  style.textContent = BASE_CSS
  doc.head.appendChild(style)
  doc.body.replaceChildren()
  const container = doc.createElement('div')
  container.style.height = '100%'
  doc.body.appendChild(container)

  // Over the rings, the club circle or a corner button = the overlay takes the click;
  // anywhere else in the square window = the sim does
  const mid = OVERLAY_SIZE / 2
  doc.addEventListener('mousemove', (e) => {
    const onRings = Math.hypot(e.clientX - mid, e.clientY - mid) <= RINGS_OUTER
    const onPart = !!(e.target as Element | null)?.closest?.('[data-hit]')
    setClickThrough(!(onRings || onPart))
  })
  doc.addEventListener('mouseleave', () => setClickThrough(true))

  root = createRoot(container)
  render()

  // Remember where it was dragged; notice the window closing
  if (watch) clearInterval(watch)
  watch = setInterval(() => {
    if (!miniWin || miniWin.closed) { cleanup(); return }
    rememberPosition()
  }, 1000)

  useUiStore.getState().setMiniWindowOpen(true)
}

function render(): void {
  root?.render(<MiniScorecard focus={current.focus} onRotate={rotate} onClose={closeMiniWindow} />)
}

/** Next score in the middle */
function rotate(): void {
  const i = FOCUSES.indexOf(current.focus)
  current = { ...current, focus: FOCUSES[(i + 1) % FOCUSES.length] }
  save(current)
  render()
}

function rememberPosition(): void {
  if (!miniWin || miniWin.closed) return
  const x = miniWin.screenX
  const y = miniWin.screenY
  if (x !== current.x || y !== current.y) {
    current = { ...current, x, y }
    save(current)
  }
}

export function closeMiniWindow(): void {
  const win = miniWin
  rememberPosition()
  cleanup()
  if (win && !win.closed) win.close()
}

export function toggleMiniWindow(): void {
  if (isMiniWindowOpen()) closeMiniWindow()
  else openMiniWindow()
}

function cleanup(): void {
  if (watch) { clearInterval(watch); watch = null }
  try { root?.unmount() } catch { /* window already gone */ }
  root = null
  miniWin = null
  through = true
  useUiStore.getState().setMiniWindowOpen(false)
}

// Reloading or closing the main window takes the overlay with it
window.addEventListener('beforeunload', () => closeMiniWindow())
