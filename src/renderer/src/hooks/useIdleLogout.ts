import { useEffect } from 'react'
import { usePlayerStore } from '../store/playerStore'
import { useRecordingStore } from '../store/recordingStore'
import { useScorecardStore } from '../store/scorecardStore'
import { useUiStore } from '../store/uiStore'

/** How long a golfer can be idle before they're logged out (shared PCs). */
export const IDLE_LOGOUT_MS = 30 * 60 * 1000

/**
 * Shared-PC logout (Dec 2 2026, Brendan): a golfer who isn't set to "stay
 * signed in" is logged out (→ Guest, Home shows the Log in banner) after
 * 30 minutes with no activity. Activity = mouse, keys, wheel, touch, AND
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
      const { activePlayer, byName, setActivePlayer } = usePlayerStore.getState()
      if (!activePlayer) return
      if (byName(activePlayer)?.staySignedIn) return
      if (Date.now() - last < IDLE_LOGOUT_MS) return
      setActivePlayer(null)
      useUiStore.getState().showToast(`${activePlayer} was logged out after 30 minutes idle`)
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
