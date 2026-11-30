import { useEffect, useMemo } from 'react'
import { create } from 'zustand'
import { useClipStore } from './clipStore'
import { useAnalysisStore } from './analysisStore'
import { useComparisonStore } from './comparisonStore'
import { useUiStore } from './uiStore'
import type { CameraAngle, Clip, ClubType } from '../types/clip'

/**
 * The Swing Database as My Swings sees it (mirrors SwingRecord in
 * src/main/ipc/swingStore.ts), plus the edits: favorite, tags, notes (index
 * only) and angle/club/player (renames or moves the file).
 */
export interface SwingRecord {
  filePath: string
  relPath: string
  name: string
  kind: 'capture' | 'import' | 'tour' | 'other'
  /** null = Guest (or a Tour Library swing) */
  player: string | null
  /** YYYY-MM-DD */
  date: string
  angle: string
  club: string
  number: number | null
  favorite: boolean
  tags: string[]
  notes: string
  originalName?: string
  mtimeMs: number
  sizeBytes: number
}

export type RetagChanges = { angle?: string; club?: string; player?: string | null }
type Renames = Array<{ from: string; to: string }>

const api = (): any => (window as any).electronAPI

const ANGLE_RE = /^(?:capture|import)\.(FO|DL|Other)\.|^(?:Driver|FW|Hybrid|Iron|Wedge|Putt)-(FO|DL|Other)-/i
const CLUB_RE = /\.(Driver|FW|Hybrid|Iron|Wedge|Putt)\.[A-Za-z0-9]+$|^(Driver|FW|Hybrid|Iron|Wedge|Putt)-/i

function angleOfName(name: string): CameraAngle {
  const m = name.match(ANGLE_RE)
  if (!m) return ''
  const up = (m[1] ?? m[2]).toUpperCase()
  return up === 'FO' || up === 'DL' ? up : 'Other'
}
function clubOfName(name: string): ClubType {
  const m = name.match(CLUB_RE)
  if (!m) return ''
  const c = (m[1] ?? m[2]).toLowerCase()
  return (['Driver', 'FW', 'Hybrid', 'Iron', 'Wedge', 'Putt'] as ClubType[]).find((x) => x.toLowerCase() === c) ?? ''
}

/** A renamed/moved file: point every open clip (Analyze panel, both players) at the new path. */
function applyRenames(renames: Renames): void {
  if (!renames.length) return
  const map = new Map(renames.map((r) => [r.from.toLowerCase(), r.to]))
  const fix = (c: Clip): Clip => {
    const to = map.get(c.filePath.toLowerCase())
    if (!to) return c
    const name = to.split(/[\\/]/).pop()!
    return { ...c, filePath: to, name, cameraAngle: angleOfName(name), club: clubOfName(name) }
  }
  const clipStore = useClipStore.getState()
  if (clipStore.clips.some((c) => map.has(c.filePath.toLowerCase()))) clipStore.setClips(clipStore.clips.map(fix))
  const { activeClip } = useAnalysisStore.getState()
  if (activeClip && map.has(activeClip.filePath.toLowerCase())) {
    // Same clip, new path: keep the frame/drawings, only swap the path
    useAnalysisStore.setState({ activeClip: fix(activeClip) })
  }
  const { rightClip } = useComparisonStore.getState()
  if (rightClip && map.has(rightClip.filePath.toLowerCase())) {
    useComparisonStore.setState({ rightClip: fix(rightClip) })
  }
}

interface SwingDbStore {
  records: SwingRecord[] | null
  loading: boolean
  /** Bumped after every change, so Analyze's star can re-read. */
  version: number
  /** Bumped only when files were renamed/moved (Home re-reads the folders). */
  renameVersion: number
  load: () => Promise<void>
  /** Toggle (or set) a favorite. Returns the new value, or null if the clip isn't in the Swing Database. */
  setFavorite: (filePath: string, value?: boolean) => Promise<boolean | null>
  saveTagsNotes: (filePath: string, patch: { tags?: string[]; notes?: string }) => Promise<boolean>
  /** Angle / club / player. Returns an error message, or null when it worked. */
  retag: (filePath: string, changes: RetagChanges) => Promise<string | null>
  rescan: () => Promise<{ total: number; added: number; removed: number; renamed?: number } | null>
}

export const useSwingDbStore = create<SwingDbStore>()((set, get) => ({
  records: null,
  loading: false,
  version: 0,
  renameVersion: 0,

  load: async () => {
    set({ loading: true })
    try {
      const list = ((await api()?.swings?.list?.()) ?? []) as SwingRecord[]
      set({ records: list })
    } catch {
      set({ records: [] })
    } finally {
      set({ loading: false })
    }
  },

  setFavorite: async (filePath, value) => {
    let next = value
    if (next === undefined) {
      const rec = get().records?.find((r) => r.filePath.toLowerCase() === filePath.toLowerCase())
      const cur = rec ? rec.favorite : !!(await api()?.swings?.get?.(filePath))?.favorite
      next = !cur
    }
    const r = await api()?.swings?.update?.(filePath, { favorite: next })
    if (!r?.ok) return null
    const known = get().records?.some((x) => x.filePath.toLowerCase() === filePath.toLowerCase())
    set((s) => ({
      records: s.records?.map((x) => (x.filePath.toLowerCase() === filePath.toLowerCase() ? { ...x, favorite: r.favorite } : x)) ?? null,
      version: s.version + 1
    }))
    // A clip saved after the list was read: read it again so the star shows everywhere
    if (!known) void get().load()
    return r.favorite as boolean
  },

  saveTagsNotes: async (filePath, patch) => {
    const r = await api()?.swings?.update?.(filePath, patch)
    if (!r?.ok) return false
    set((s) => ({
      records: s.records?.map((x) => (x.filePath === filePath ? { ...x, tags: r.tags, notes: r.notes } : x)) ?? null,
      version: s.version + 1
    }))
    return true
  },

  retag: async (filePath, changes) => {
    const r = await api()?.swings?.retag?.(filePath, changes)
    if (!r) return 'Renaming isn’t available in this build.'
    if (!r.ok) return r.error as string
    applyRenames(r.renames as Renames)
    set((s) => ({ version: s.version + 1, renameVersion: s.renameVersion + 1 }))
    if (get().records) await get().load()
    return null
  },

  rescan: async () => {
    const r = await api()?.swings?.rescan?.()
    await get().load()
    set((s) => ({ version: s.version + 1, renameVersion: s.renameVersion + 1 }))
    return r ?? null
  }
}))

/**
 * Favorite file paths (lower-cased) for stars on thumbnails anywhere in the app.
 * Loads the Swing Database list once if nothing has loaded it yet.
 */
export function useFavoritePaths(): Set<string> {
  const records = useSwingDbStore((s) => s.records)
  useEffect(() => {
    const st = useSwingDbStore.getState()
    if (st.records === null && !st.loading) void st.load()
  }, [])
  return useMemo(
    () => new Set((records ?? []).filter((r) => r.favorite).map((r) => r.filePath.toLowerCase())),
    [records]
  )
}

/** Toggle the favorite of a clip from anywhere (Analyze star, F key) with a toast. */
export async function toggleFavoriteWithToast(filePath: string | null | undefined): Promise<boolean | null> {
  const toast = useUiStore.getState().showToast
  if (!filePath) return null
  const v = await useSwingDbStore.getState().setFavorite(filePath)
  if (v === null) toast('Favorites work for swings saved in your Swing Database.')
  else toast(v ? 'Added to favorites ★' : 'Removed from favorites')
  return v
}
