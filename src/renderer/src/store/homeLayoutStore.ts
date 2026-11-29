import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/**
 * Home screen layout choices, remembered on this PC: which right-side widgets
 * are collapsed, and whether the whole panel is minimized to an icon strip.
 */
interface HomeLayoutStore {
  collapsed: Record<string, boolean>
  railMinimized: boolean
  toggle: (id: string) => void
  /** Expand the panel and open one widget (from the minimized icon strip). */
  reveal: (id: string) => void
  setRailMinimized: (v: boolean) => void
}

export const useHomeLayoutStore = create<HomeLayoutStore>()(
  persist(
    (set) => ({
      collapsed: {},
      railMinimized: false,
      toggle: (id) => set((s) => ({ collapsed: { ...s.collapsed, [id]: !s.collapsed[id] } })),
      reveal: (id) => set((s) => ({ railMinimized: false, collapsed: { ...s.collapsed, [id]: false } })),
      setRailMinimized: (railMinimized) => set({ railMinimized })
    }),
    { name: 'snds-home-layout' }
  )
)
