/**
 * Quick Import queue: drop or pick one or many videos, and each is converted
 * to the studio format (whole clip, 1080p max) one after another in the main
 * process (convert:quick). The first one to finish opens in Analyze; the rest
 * are added to the clip panel as they finish. ImportQueuePanel shows progress.
 *
 * Trim & Import (the Import screen with in/out points) is separate and still
 * goes through analysisStore.pendingImportPath.
 *
 * Each job keeps the golfer it was added for (D23, Dec 2 2026): switching
 * golfers while a batch converts never moves files that were already queued.
 */
import { create } from 'zustand'
import type { Clip } from '../types/clip'
import { useClipStore } from './clipStore'
import { useAnalysisStore } from './analysisStore'
import { useComparisonStore } from './comparisonStore'
import { useUiStore } from './uiStore'
import { usePlayerStore } from './playerStore'

export const VIDEO_FILE = /\.(mp4|mov|webm|m4v|avi|mkv|3gp)$/i

export type ImportJobStatus = 'waiting' | 'converting' | 'done' | 'error' | 'cancelled'

export interface ImportJob {
  key: string
  srcPath: string
  name: string
  status: ImportJobStatus
  /** 0..1 while converting. */
  pct: number
  error?: string
  clip?: Clip
  /** Whose folder this goes into, fixed when the file was added (null = Guest). */
  player: string | null
  /** false = don't jump to Analyze when it finishes (e.g. leftovers finished at launch) */
  open: boolean
}

interface ImportQueueStore {
  jobs: ImportJob[]
  running: boolean
  /**
   * Add videos to the queue (non-videos are ignored with a message). Returns how many were queued.
   * `player` = whose folder they go into; leave it out for the golfer active right now.
   */
  quickImport: (paths: string[], player?: string | null, opts?: { open?: boolean }) => number
  /** Stop the current conversion and drop everything still waiting. */
  cancelAll: () => void
  /** Hide the finished batch. */
  clear: () => void
}

const api = (): any => (window as any).electronAPI

let seq = 0
/** The first clip that finishes in a batch opens in Analyze. */
let openedThisBatch = false

export const useImportQueueStore = create<ImportQueueStore>()((set, get) => {
  const update = (key: string, patch: Partial<ImportJob>): void => {
    set((s) => ({ jobs: s.jobs.map((j) => (j.key === key ? { ...j, ...patch } : j)) }))
  }

  const openInAnalyze = (clip: Clip): void => {
    useComparisonStore.getState().setDualMode(false)
    useAnalysisStore.getState().setPendingImportPath(null)
    useAnalysisStore.getState().setActiveClip(clip)
    useUiStore.getState().setRoute('analyze')
  }

  const run = async (): Promise<void> => {
    if (get().running) return
    set({ running: true })
    openedThisBatch = false

    let current: string | null = null
    const off = api()?.convert.onProgress((p: { pct: number }) => {
      if (current) update(current, { pct: p.pct })
    })

    try {
      for (;;) {
        const next = get().jobs.find((j) => j.status === 'waiting')
        if (!next) break
        current = next.key
        update(next.key, { status: 'converting', pct: 0 })

        let res: { ok: true; clip: Clip } | { ok: false; error: string }
        try {
          res = await api().convert.quick(next.srcPath, next.player)
        } catch (err) {
          res = { ok: false, error: String(err) }
        }
        current = null

        // Cancelled while this one was converting
        if (get().jobs.find((j) => j.key === next.key)?.status === 'cancelled') continue

        if (res.ok) {
          update(next.key, { status: 'done', pct: 1, clip: res.clip })
          useClipStore.getState().addClip(res.clip)
          if (!openedThisBatch && next.open) {
            openedThisBatch = true
            openInAnalyze(res.clip)
          }
        } else if (res.error === 'cancelled') {
          update(next.key, { status: 'cancelled' })
        } else {
          update(next.key, { status: 'error', error: res.error })
        }
      }
    } finally {
      off?.()
      set({ running: false })
    }

    const jobs = get().jobs
    const done = jobs.filter((j) => j.status === 'done').length
    const failed = jobs.filter((j) => j.status === 'error').length
    if (done > 1 || failed > 0) {
      useUiStore.getState().showToast(
        failed > 0
          ? `Imported ${done} of ${done + failed} videos. ${failed} couldn't be converted.`
          : `Imported ${done} videos. They're in the clip panel.`,
        failed > 0 ? 'error' : 'info'
      )
    }
  }

  return {
    jobs: [],
    running: false,

    quickImport: (paths, player, opts) => {
      const videos = paths.filter((p) => p && VIDEO_FILE.test(p))
      if (videos.length === 0) {
        if (paths.length) useUiStore.getState().showToast('That isn’t a video file (MP4, MOV, WebM, M4V, MKV or AVI)', 'error')
        return 0
      }
      // The golfer is fixed now, when the files are added, not when each one converts
      const owner = player !== undefined ? player : (usePlayerStore.getState().activePlayer ?? null)
      // A new batch replaces a finished one; while running, new files join the queue
      const keep = get().running ? get().jobs : []
      const added: ImportJob[] = videos.map((srcPath) => ({
        key: `qi-${++seq}`,
        srcPath,
        // Phone uploads are parked as "<timestamp>-<name>"; show just the name
        name: (srcPath.split(/[\\/]/).pop() ?? srcPath).replace(/^\d{10,}-/, ''),
        status: 'waiting',
        pct: 0,
        player: owner,
        open: opts?.open !== false
      }))
      set({ jobs: [...keep, ...added] })
      void run()
      return videos.length
    },

    cancelAll: () => {
      const converting = get().jobs.find((j) => j.status === 'converting')
      set((s) => ({
        jobs: s.jobs.map((j) => (j.status === 'waiting' || j.status === 'converting' ? { ...j, status: 'cancelled' as const } : j))
      }))
      if (converting) api()?.convert.cancel()
    },

    clear: () => {
      if (!get().running) set({ jobs: [] })
    }
  }
})
