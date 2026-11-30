import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { getScoringEngine } from '../lib/scorecard/engine'
import { summarize, type ScorecardProfile } from '../lib/scorecard/profile'
import type { ScoringMode, SessionGrade, Shot } from '../lib/scorecard/types'

/**
 * The Scorecard session, shared by the Scorecard tab and the small Scorecard
 * widget on the Capture screen. Shots belong to the active player; every
 * change is saved to <DB>/<Player>/<today>/scorecard.json and folded into the
 * golfer's personal <DB>/<Player>/scorecard.json (main: ipc/scorecard.ts).
 *
 * Kept on this PC only (localStorage): whether the intro / calibration
 * prompts were seen, the widget's open/collapsed state.
 */

const api = (): any => (window as any).electronAPI

export interface SessionFile {
  version: 1
  player: string | null
  date: string
  engine: { id: string; version: string } | null
  mode: ScoringMode
  testShots: number
  shots: Shot[]
  grades?: {
    overall?: number
    clubs: Array<{ club: string; grade?: number; shots: number; flags: string[] }>
  }
  updatedAt: string
}

interface ScorecardStore {
  // Session (not saved in localStorage; lives in the session file)
  player: string | null
  date: string
  loaded: boolean
  shots: Shot[]
  profile: ScorecardProfile | null
  profilePath: string
  mode: ScoringMode
  testShots: number
  /** Club for new shots; '' = not picked yet (the screen asks) */
  currentClub: string
  saving: boolean
  saveError: string | null

  // This PC
  introSeen: boolean
  calibrationSeen: boolean
  widgetOpen: boolean
  widgetCollapsed: boolean

  loadFor: (player: string | null) => Promise<void>
  addShot: (partial: Omit<Shot, 'id' | 'at' | 'player'>) => Promise<Shot>
  removeShot: (id: string) => Promise<void>
  setClub: (club: string) => void
  setMode: (mode: ScoringMode) => void
  setTestShots: (n: number) => void
  setIntroSeen: (v: boolean) => void
  setCalibrationSeen: (v: boolean) => void
  setWidgetOpen: (v: boolean) => void
  setWidgetCollapsed: (v: boolean) => void
}

/** Grade the session with the installed engine (null if it has no whole-session grading). */
export function gradeSessionNow(shots: Shot[], mode: ScoringMode, testShots: number): SessionGrade | null {
  const engine = getScoringEngine()
  if (!engine?.gradeSession) return null
  try {
    return engine.gradeSession(shots, { mode, testShots })
  } catch (e) {
    console.error('[Scorecard] engine failed', e)
    return null
  }
}

let loadSeq = 0

export const useScorecardStore = create<ScorecardStore>()(
  persist(
    (set, get) => {
      /** Write the session file + personal summary. */
      const save = async (): Promise<void> => {
        const { player, date, shots, mode, testShots } = get()
        if (!date) return
        const engine = getScoringEngine()
        const grade = gradeSessionNow(shots, mode, testShots)
        const invalid = new Set(Object.entries(grade?.shots ?? {}).filter(([, g]) => g.status === 'invalid').map(([id]) => id))
        const doc: SessionFile = {
          version: 1,
          player,
          date,
          engine: engine ? { id: engine.id, version: engine.version } : null,
          mode,
          testShots,
          shots,
          grades: grade
            ? {
                overall: grade.overall?.grade,
                clubs: grade.clubs.map((c) => ({ club: c.club, grade: c.grade, shots: c.shots, flags: c.flags }))
              }
            : undefined,
          updatedAt: new Date().toISOString()
        }
        set({ saving: true })
        try {
          const r = await api()?.scorecard?.save?.({
            player,
            date,
            session: doc,
            summary: { shots: shots.length - invalid.size, overall: grade?.overall?.grade, clubs: summarize(shots, invalid) }
          })
          if (r?.ok) set({ profile: r.profile as ScorecardProfile, saveError: null })
          else if (r) set({ saveError: r.error ?? 'Couldn’t save the scorecard.' })
        } finally {
          set({ saving: false })
        }
      }

      return {
        player: null,
        date: '',
        loaded: false,
        shots: [],
        profile: null,
        profilePath: '',
        mode: 'live',
        testShots: 15,
        currentClub: '',
        saving: false,
        saveError: null,

        introSeen: false,
        calibrationSeen: false,
        widgetOpen: true,
        widgetCollapsed: false,

        loadFor: async (player) => {
          const seq = ++loadSeq
          const r = await api()?.scorecard?.load?.(player ?? null).catch(() => null)
          if (seq !== loadSeq) return
          const session = r?.session as SessionFile | null
          set({
            player: player ?? null,
            date: r?.date ?? '',
            loaded: true,
            profile: (r?.profile as ScorecardProfile) ?? null,
            profilePath: r?.profilePath ?? '',
            shots: Array.isArray(session?.shots) ? session!.shots : [],
            mode: session?.mode === 'test' ? 'test' : 'live',
            testShots: typeof session?.testShots === 'number' ? session.testShots : get().testShots,
            saveError: null
          })
        },

        addShot: async (partial) => {
          const { player } = get()
          const shot: Shot = {
            ...partial,
            player,
            id: `shot-${Date.now()}-${Math.random().toString(36).slice(2)}`,
            at: new Date().toISOString()
          }
          set((s) => ({ shots: [...s.shots, shot], currentClub: shot.club || s.currentClub }))
          await save()
          return shot
        },

        removeShot: async (id) => {
          set((s) => ({ shots: s.shots.filter((x) => x.id !== id) }))
          await save()
        },

        setClub: (currentClub) => set({ currentClub }),
        setMode: (mode) => { set({ mode }); void save() },
        setTestShots: (testShots) => { set({ testShots }); void save() },
        setIntroSeen: (introSeen) => set({ introSeen }),
        setCalibrationSeen: (calibrationSeen) => set({ calibrationSeen }),
        setWidgetOpen: (widgetOpen) => set({ widgetOpen }),
        setWidgetCollapsed: (widgetCollapsed) => set({ widgetCollapsed })
      }
    },
    {
      name: 'snds-scorecard',
      partialize: (s) => ({
        introSeen: s.introSeen,
        calibrationSeen: s.calibrationSeen,
        widgetOpen: s.widgetOpen,
        widgetCollapsed: s.widgetCollapsed,
        currentClub: s.currentClub
      })
    }
  )
)
