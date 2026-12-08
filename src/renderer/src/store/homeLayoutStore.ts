import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/**
 * Home screen layout choices, remembered on this PC: which right-side widgets
 * are collapsed, whether the whole panel is minimized to an icon strip, and
 * the session history's golfer filter.
 */
interface HomeLayoutStore {
  collapsed: Record<string, boolean>
  railMinimized: boolean
  toggle: (id: string) => void
  /** Expand the panel and open one widget (from the minimized icon strip). */
  reveal: (id: string) => void
  setRailMinimized: (v: boolean) => void
  /**
   * Session history filter picked by hand: null = all golfers, '__none' =
   * Guest, else a player name; undefined = none picked → Home shows the
   * logged-in golfer's sessions (Guest when nobody is logged in). Dec 4 2026
   * (Brendan): that's the default everywhere, and a pick only lasts while the
   * same golfer stays logged in — logging in/out goes back to the default.
   * Not saved between runs.
   */
  golferFilter: string | null | undefined
  /** Who was logged in when golferFilter was picked ('' = nobody) */
  filterFor: string
  /** Last golfer picked in the dropdown (shown on the button while "All golfers" is on). */
  lastGolfer: string | null
  setGolferFilter: (v: string | null, loggedIn: string | null) => void
}

export const useHomeLayoutStore = create<HomeLayoutStore>()(
  persist(
    (set) => ({
      collapsed: {},
      railMinimized: false,
      toggle: (id) => set((s) => ({ collapsed: { ...s.collapsed, [id]: !s.collapsed[id] } })),
      reveal: (id) => set((s) => ({ railMinimized: false, collapsed: { ...s.collapsed, [id]: false } })),
      setRailMinimized: (railMinimized) => set({ railMinimized }),
      golferFilter: undefined,
      filterFor: '',
      lastGolfer: null,
      setGolferFilter: (golferFilter, loggedIn) => set((s) => ({ golferFilter, filterFor: (loggedIn ?? '').toLowerCase(), lastGolfer: golferFilter ?? s.lastGolfer }))
    }),
    {
      name: 'snds-home-layout',
      // The filter itself isn't kept between runs (Home starts on the logged-in golfer)
      partialize: (s) => ({ collapsed: s.collapsed, railMinimized: s.railMinimized, lastGolfer: s.lastGolfer })
    }
  )
)
