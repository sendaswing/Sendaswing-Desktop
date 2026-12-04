import { create } from 'zustand'
import type { AppRoute } from '../components/layout/Sidebar'
import { useSettingsStore } from './settingsStore'

interface UiStore {
  /** Which screen is showing. Lives in a store so capture/hotkeys can navigate. */
  route: AppRoute
  setRoute: (r: AppRoute) => void
  /** Short status message shown in the corner (e.g. "Swing 5 saved"). */
  toast: { text: string; kind: 'info' | 'error' } | null
  showToast: (text: string, kind?: 'info' | 'error') => void
  /** The OBS stream window is open. */
  streamWindowOpen: boolean
  setStreamWindowOpen: (open: boolean) => void
  /** The Scorecard mini window (always on top) is open. */
  miniWindowOpen: boolean
  setMiniWindowOpen: (open: boolean) => void
}

let toastTimer: ReturnType<typeof setTimeout> | null = null

export const useUiStore = create<UiStore>()((set) => ({
  // Settings → Start Screen (Home by default; Capture suits the garage setup)
  route: useSettingsStore.getState().startScreen ?? 'home',
  setRoute: (route) => set({ route }),
  toast: null,
  showToast: (text, kind = 'info') => {
    if (toastTimer) clearTimeout(toastTimer)
    set({ toast: { text, kind } })
    toastTimer = setTimeout(() => set({ toast: null }), kind === 'error' ? 6000 : 2500)
  },
  streamWindowOpen: false,
  setStreamWindowOpen: (streamWindowOpen) => set({ streamWindowOpen }),
  miniWindowOpen: false,
  setMiniWindowOpen: (miniWindowOpen) => set({ miniWindowOpen })
}))
