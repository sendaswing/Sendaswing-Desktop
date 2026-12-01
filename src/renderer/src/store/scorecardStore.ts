import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { getScoringEngine } from '../lib/scorecard/engine'
import { canonicalClub, summarize, type ScorecardProfile } from '../lib/scorecard/profile'
import type { ScoringMode, SessionGrade, Shot } from '../lib/scorecard/types'

/**
 * The Scorecard session, shared by the Scorecard tab and the small Scorecard
 * widget on the Capture screen. Shots belong to the active player; every
 * change is saved to <DB>/<Player>/<today>/scorecard.json and folded into the
 * golfer's personal <DB>/<Player>/scorecard.json (main: ipc/scorecard.ts).
 *
 * Kept on this PC only (localStorage): whether the intro was seen, and
 * whether the Scorecard strip shows in Capture's footer. The club is NOT kept:
 * every app run starts on no club ("Select Club"), Brendan Nov 30 2026.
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
  /** The golfer's no-club pattern (<DB>/scorecard-noclub.json), kept apart from the clubs */
  noClubProfile: ScorecardProfile | null
  mode: ScoringMode
  testShots: number
  /** Club for new shots; '' = no club (optional; graded in the no-club pool) */
  currentClub: string
  saving: boolean
  saveError: string | null

  // This PC
  introSeen: boolean
  widgetOpen: boolean
  widgetCollapsed: boolean

  loadFor: (player: string | null) => Promise<void>
  addShot: (partial: Omit<Shot, 'id' | 'at' | 'player'>) => Promise<Shot>
  removeShot: (id: string) => Promise<void>
  setClub: (club: string) => void
  setMode: (mode: ScoringMode) => void
  setTestShots: (n: number) => void
  setIntroSeen: (v: boolean) => void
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
          if (r?.ok) set({ profile: r.profile as ScorecardProfile, noClubProfile: (r.noClub as ScorecardProfile) ?? get().noClubProfile, saveError: null })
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
        noClubProfile: null,
        mode: 'live',
        testShots: 15,
        currentClub: '',
        saving: false,
        saveError: null,

        introSeen: false,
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
            noClubProfile: (r?.noClub as ScorecardProfile) ?? null,
            // Older sessions said "7 Iron"; shots use club keys (7i) now
            shots: Array.isArray(session?.shots) ? session!.shots.map((x) => ({ ...x, club: x.club ? canonicalClub(x.club) : x.club })) : [],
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
          if (shot.club) shot.club = canonicalClub(shot.club)
          set((s) => ({ shots: [...s.shots, shot], currentClub: shot.club || s.currentClub }))
          await save()
          return shot
        },

        removeShot: async (id) => {
          set((s) => ({ shots: s.shots.filter((x) => x.id !== id) }))
          await save()
        },

        setClub: (club) => set({ currentClub: club ? canonicalClub(club) : '' }),
        setMode: (mode) => { set({ mode }); void save() },
        setTestShots: (testShots) => { set({ testShots }); void save() },
        setIntroSeen: (introSeen) => set({ introSeen }),
        setWidgetOpen: (widgetOpen) => set({ widgetOpen }),
        setWidgetCollapsed: (widgetCollapsed) => set({ widgetCollapsed })
      }
    },
    {
      name: 'snds-scorecard',
      // Older versions saved the club too; it's ignored now (start on no club)
      merge: (persisted, current) => {
        const p = { ...((persisted ?? {}) as Partial<ScorecardStore>) }
        delete p.currentClub
        return { ...current, ...p }
      },
      partialize: (s) => ({
        introSeen: s.introSeen,
        widgetOpen: s.widgetOpen,
        widgetCollapsed: s.widgetCollapsed
      })
    }
  )
)
