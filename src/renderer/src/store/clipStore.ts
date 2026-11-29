import { create } from 'zustand'
import { immer } from 'zustand/middleware/immer'
import type { Clip, ClipMeta } from '../types/clip'

interface ClipStore {
  clips: Clip[]
  addClip: (clip: Clip) => void
  removeClip: (id: string) => void
  updateClipMeta: (id: string, meta: Partial<ClipMeta>) => void
  setClips: (clips: Clip[]) => void
}

export const useClipStore = create<ClipStore>()(
  immer((set) => ({
    clips: [],

    addClip: (clip) => {
      set((state) => {
        // Same clip opened again (e.g. a Library swing): move it to the top
        // instead of listing it twice, keeping any tags already added.
        const i = state.clips.findIndex((c) => c.id === clip.id)
        if (i >= 0) {
          const [existing] = state.clips.splice(i, 1)
          state.clips.unshift(existing)
          return
        }
        state.clips.unshift(clip)
      })
    },

    removeClip: (id) => {
      set((state) => {
        state.clips = state.clips.filter((c) => c.id !== id)
      })
    },

    updateClipMeta: (id, meta) => {
      set((state) => {
        const clip = state.clips.find((c) => c.id === id)
        if (clip) Object.assign(clip, meta)
      })
    },

    setClips: (clips) => {
      set((state) => {
        state.clips = clips
      })
    }
  }))
)
