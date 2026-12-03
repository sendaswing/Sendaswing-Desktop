import { useEffect, useMemo } from 'react'
import { create } from 'zustand'
import { useClipStore } from './clipStore'
import { useAnalysisStore } from './analysisStore'
import { useComparisonStore } from './comparisonStore'
import { useUiStore } from './uiStore'
import type { CameraAngle, Clip, ClubType } from '../types/clip'
import { clubInFileName, parseTaggedFileName } from '../../../shared/clubs'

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

const ANGLE_RE = /^(?:capture|import)\.(FO|DL|Other)\./i

function angleOfName(name: string): CameraAngle {
  const tagged = parseTaggedFileName(name)
  const raw = tagged ? tagged.angle : name.match(ANGLE_RE)?.[1] ?? ''
  const up = raw.toUpperCase()
  if (!up) return ''
  return up === 'FO' || up === 'DL' ? up : 'Other'
}
function clubOfName(name: string): ClubType {
  return clubInFileName(name)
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
  /** Wrong golfer (D23): every swing of `from` on `date` → `to` (with that day's Scorecard shots). Error message or null. */
  moveSession: (from: string | null, date: string, to: string | null) => Promise<string | null>
  /** Wrong golfer (D23): one swing, every angle, → `to` (with its Scorecard shots). Error message or null. */
  moveSwing: (filePath: string, to: string | null) => Promise<string | null>
  /** A profile is being renamed: rename its folder first. Error message or null. */
  renameGolfer: (oldName: string, newName: string) => Promise<string | null>
}

type MoveResult =
  | { ok: true; renames: Renames; regrade: Array<{ player: string | null; date: string }>; moved: number }
  | { ok: false; error: string }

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
    // A golfer change goes through moveSwing so the swing's Scorecard shots move too (D23);
    // any angle/club change is then applied to the moved file
    if (changes.player !== undefined) {
      const { player, ...rest } = changes
      const r: MoveResult | undefined = await api()?.swings?.moveSwing?.(filePath, player)
      const err = await afterMove(r)
      if (err || (rest.angle === undefined && rest.club === undefined)) return err
      const moved = r && r.ok ? r.renames.find((x) => x.from.toLowerCase() === filePath.toLowerCase())?.to : undefined
      return get().retag(moved ?? filePath, rest)
    }
    const r = await api()?.swings?.retag?.(filePath, changes)
    if (!r) return 'Renaming isn’t available in this build.'
    if (!r.ok) return r.error as string
    applyRenames(r.renames as Renames)
    set((s) => ({ version: s.version + 1, renameVersion: s.renameVersion + 1 }))
    if (get().records) await get().load()
    return null
  },

  moveSession: async (from, date, to) => {
    const r: MoveResult | undefined = await api()?.swings?.moveSession?.(from, date, to)
    return afterMove(r)
  },

  moveSwing: async (filePath, to) => {
    const r: MoveResult | undefined = await api()?.swings?.moveSwing?.(filePath, to)
    return afterMove(r)
  },

  renameGolfer: async (oldName, newName) => {
    const r: MoveResult | undefined = await api()?.swings?.renameGolfer?.(oldName, newName)
    return afterMove(r)
  },

  rescan: async () => {
    const r = await api()?.swings?.rescan?.()
    await get().load()
    set((s) => ({ version: s.version + 1, renameVersion: s.renameVersion + 1 }))
    return r ?? null
  }
}))

/**
 * After a golfer move/rename: re-point open clips, regrade the Scorecard days
 * whose shots moved (with the new golfer's numbers), reload the live Scorecard
 * session, and refresh every list. Returns an error message or null.
 */
async function afterMove(r: MoveResult | undefined): Promise<string | null> {
  if (!r) return 'Moving swings isn’t available in this build.'
  if (!r.ok) return r.error
  applyRenames(r.renames)
  if (r.regrade.length) {
    // Loaded here (not imported at the top) to keep the stores free of import loops
    const { regradeDay, useScorecardStore } = await import('./scorecardStore')
    for (const d of r.regrade) await regradeDay(d.player, d.date)
    const { usePlayerStore } = await import('./playerStore')
    await useScorecardStore.getState().loadFor(usePlayerStore.getState().activePlayer ?? null)
  }
  useSwingDbStore.setState((s) => ({ version: s.version + 1, renameVersion: s.renameVersion + 1 }))
  if (useSwingDbStore.getState().records) await useSwingDbStore.getState().load()
  return null
}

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
