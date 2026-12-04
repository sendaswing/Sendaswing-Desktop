/**
 * Scorecard mini window (Dec 3 2026, Brendan): a small box that stays on top
 * of everything — GSPro / Trackman included — so the golfer sees their grades
 * without leaving the sim. Drag it anywhere, onto any screen; it opens where
 * it was last left. Four versions, picked with the buttons on its top bar:
 *
 *   master  — the all-time rating only
 *   session — today's session grade (+ the club being hit)
 *   shot    — the last shot's grade, club, carry and why it missed
 *   full    — all three, bigger
 *
 * Built like the Stream window (stream/streamWindow.tsx): window.open() from
 * the main window, so it shares the same JS and Zustand stores and just reads
 * the Scorecard. Never touches cameras or capture. Main
 * (src/main/index.ts) gives the window name below no frame, no taskbar button
 * and the highest always-on-top level.
 *
 * Screen reading: if the box sits over the sim's number tiles, screen reading
 * pauses (it would read the box instead) and the box says so — drag it aside.
 *
 * Remembered in localStorage (`sas-mini-scorecard`): version + position.
 * Changing the version reopens the window at the new size in the same place
 * (more reliable than resizing a frameless window).
 */
import React from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MiniScorecard } from './MiniScorecard'
import { useUiStore } from '../../../store/uiStore'
import { handleGlobalHotkey } from '../../../hooks/useGlobalHotkeys'

/** Must match MINI_WINDOW_NAME in src/main/index.ts. */
const WINDOW_NAME = 'sas-scorecard-mini'
/** Screen reading (main) recognises the window by this title. */
export const MINI_WINDOW_TITLE = 'SaS Scorecard'

export type MiniVariant = 'master' | 'session' | 'shot' | 'full'

export const MINI_SIZES: Record<MiniVariant, { width: number; height: number }> = {
  master: { width: 180, height: 118 },
  session: { width: 180, height: 118 },
  shot: { width: 250, height: 126 },
  full: { width: 400, height: 160 }
}

const STORAGE_KEY = 'sas-mini-scorecard'

interface Saved { variant: MiniVariant; x?: number; y?: number }

function load(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    const variant: MiniVariant = v && v.variant in MINI_SIZES ? v.variant : 'full'
    return { variant, x: Number.isFinite(v?.x) ? v.x : undefined, y: Number.isFinite(v?.y) ? v.y : undefined }
  } catch {
    return { variant: 'full' }
  }
}

function save(s: Saved): void {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)) } catch { /* not critical */ }
}

const BASE_CSS = `
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #0f1512; }
  * { box-sizing: border-box; }
  body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; -webkit-font-smoothing: antialiased; user-select: none; }
  button { font-family: inherit; }
`

let miniWin: Window | null = null
let root: Root | null = null
let watch: ReturnType<typeof setInterval> | null = null
let current: Saved = load()

export function isMiniWindowOpen(): boolean {
  return !!miniWin && !miniWin.closed
}

export function getMiniVariant(): MiniVariant {
  return current.variant
}

export function openMiniWindow(): void {
  if (miniWin && !miniWin.closed) {
    miniWin.focus()
    return
  }
  current = load()
  const { width, height } = MINI_SIZES[current.variant]
  const where = current.x !== undefined && current.y !== undefined ? `,left=${Math.round(current.x)},top=${Math.round(current.y)}` : ''
  const win = window.open('', WINDOW_NAME, `width=${width},height=${height}${where}`)
  if (!win) {
    useUiStore.getState().showToast("Couldn't open the Scorecard mini window", 'error')
    return
  }
  miniWin = win

  const doc = win.document
  doc.title = MINI_WINDOW_TITLE
  const style = doc.createElement('style')
  style.textContent = BASE_CSS
  doc.head.appendChild(style)
  doc.body.replaceChildren()
  const container = doc.createElement('div')
  container.style.height = '100%'
  doc.body.appendChild(container)

  root = createRoot(container)
  root.render(<MiniScorecard variant={current.variant} onVariant={setMiniVariant} onClose={closeMiniWindow} />)

  win.addEventListener('keydown', handleGlobalHotkey, true)

  // Remember where it was dragged; notice the window closing
  if (watch) clearInterval(watch)
  watch = setInterval(() => {
    if (!miniWin || miniWin.closed) { cleanup(); return }
    rememberPosition()
  }, 1000)

  useUiStore.getState().setMiniWindowOpen(true)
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

/** Switch version: saved, then the window reopens at the new size in the same spot. */
export function setMiniVariant(variant: MiniVariant): void {
  if (variant === current.variant) return
  const wasOpen = isMiniWindowOpen()
  if (wasOpen) closeMiniWindow()
  current = { ...current, variant }
  save(current)
  // Let the old window finish closing before opening the same name again
  if (wasOpen) setTimeout(openMiniWindow, 150)
}

function cleanup(): void {
  if (watch) { clearInterval(watch); watch = null }
  try { root?.unmount() } catch { /* window already gone */ }
  root = null
  miniWin = null
  useUiStore.getState().setMiniWindowOpen(false)
}

// Reloading or closing the main window takes the mini window with it
window.addEventListener('beforeunload', () => closeMiniWindow())
