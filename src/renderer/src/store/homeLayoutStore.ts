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
  /** Session history filter: null = all golfers, '__none' = Guest, else a player name. */
  golferFilter: string | null
  /** Last golfer picked in the dropdown (shown on the button while "All golfers" is on). */
  lastGolfer: string | null
  setGolferFilter: (v: string | null) => void
}

export const useHomeLayoutStore = create<HomeLayoutStore>()(
  persist(
    (set) => ({
      collapsed: {},
      railMinimized: false,
      toggle: (id) => set((s) => ({ collapsed: { ...s.collapsed, [id]: !s.collapsed[id] } })),
      reveal: (id) => set((s) => ({ railMinimized: false, collapsed: { ...s.collapsed, [id]: false } })),
      setRailMinimized: (railMinimized) => set({ railMinimized }),
      golferFilter: null,
      lastGolfer: null,
      setGolferFilter: (golferFilter) => set((s) => ({ golferFilter, lastGolfer: golferFilter ?? s.lastGolfer }))
    }),
    { name: 'snds-home-layout' }
  )
)
