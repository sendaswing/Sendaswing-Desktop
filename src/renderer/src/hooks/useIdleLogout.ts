import { useEffect } from 'react'
import { usePlayerStore, sameName } from '../store/playerStore'
import { useRecordingStore } from '../store/recordingStore'
import { useScorecardStore } from '../store/scorecardStore'
import { useUiStore } from '../store/uiStore'

/** How long a golfer can be idle before they're logged out (shared PCs). */
export const IDLE_LOGOUT_MS = 30 * 60 * 1000

/**
 * Shared-PC idle (Dec 2 2026, Brendan): after 30 minutes with no activity the
 * session goes back to Guest. Dec 4 2026: the golfer stays signed in on this
 * PC (one click to come back, playerStore.signedIn); the golfer the app opens
 * as ("Open the app as me", keepActive) is never switched. Activity = mouse, keys, wheel, touch, AND
 * hitting: a saved swing or a new Scorecard shot counts, so a golfer hitting
 * balls without touching the PC stays logged in. Mounted once in AppShell.
 */
export function useIdleLogout(): void {
  useEffect(() => {
    let last = Date.now()
    const bump = (): void => { last = Date.now() }
    const events = ['mousemove', 'mousedown', 'keydown', 'wheel', 'touchstart'] as const
    for (const e of events) window.addEventListener(e, bump, { passive: true })
    const offRecording = useRecordingStore.subscribe(bump)
    const offShots = useScorecardStore.subscribe((s, prev) => { if (s.shots !== prev.shots) bump() })
    const offPlayer = usePlayerStore.subscribe((s, prev) => { if (s.activePlayer !== prev.activePlayer) bump() })

    const timer = setInterval(() => {
      const { activePlayer, keepActive, setActivePlayer } = usePlayerStore.getState()
      if (!activePlayer) return
      if (sameName(activePlayer, keepActive)) return
      if (Date.now() - last < IDLE_LOGOUT_MS) return
      setActivePlayer(null)
      useUiStore.getState().showToast(`Back to Guest after 30 minutes idle. ${activePlayer} is one click away on Home.`)
      last = Date.now()
    }, 30_000)

    return () => {
      for (const e of events) window.removeEventListener(e, bump)
      offRecording()
      offShots()
      offPlayer()
      clearInterval(timer)
    }
  }, [])
}
