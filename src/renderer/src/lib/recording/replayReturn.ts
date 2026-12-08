/**
 * Back to Capture after the auto-replay (Dec 5 2026, Brendan: "if capturing, show the
 * swing in Analyze, then go back to Capture. This can be changed in Settings").
 *
 * After a buffered swing opens in Analyze, a timer (Settings → Capture → "Then back
 * to Capture", default 10 s) takes the app back to Capture for the next swing. The
 * golfer or coach using Analyze (a click, a drag to draw or scrub, a key) cancels it:
 * the app stays in Analyze. A new swing restarts it.
 * Note: buffered capture is disarmed while Capture isn't showing (useBufferedCapture), as
 * before; it re-arms (and refills its pre-roll) when Capture comes back. Keeping it armed
 * behind Analyze is a later step.
 */
import { useSettingsStore } from '../../store/settingsStore'
import { useUiStore } from '../../store/uiStore'

let timer: ReturnType<typeof setTimeout> | null = null
let stopListening: (() => void) | null = null

/** Stop the pending return (the person is using Analyze, or a new swing is on its way). */
export function cancelReplayReturn(): void {
  if (timer) clearTimeout(timer)
  timer = null
  stopListening?.()
  stopListening = null
}

/** Start (or restart) the timer back to Capture, if Settings has it on. */
export function scheduleReplayReturn(): void {
  cancelReplayReturn()
  const sec = useSettingsStore.getState().replayReturnSec
  if (!sec || sec <= 0) return
  // Ignore the input that's part of the save itself for a moment (the Save Swing key)
  const armedAt = Date.now() + 500
  const onInput = (): void => { if (Date.now() >= armedAt && useUiStore.getState().route === 'analyze') cancelReplayReturn() }
  window.addEventListener('pointerdown', onInput, true)
  window.addEventListener('keydown', onInput, true)
  window.addEventListener('wheel', onInput, true)
  stopListening = () => {
    window.removeEventListener('pointerdown', onInput, true)
    window.removeEventListener('keydown', onInput, true)
    window.removeEventListener('wheel', onInput, true)
  }
  timer = setTimeout(() => {
    timer = null
    stopListening?.()
    stopListening = null
    // Only from Analyze: if they went somewhere else themselves, leave them there
    if (useUiStore.getState().route === 'analyze') useUiStore.getState().setRoute('capture')
  }, sec * 1000)
}
