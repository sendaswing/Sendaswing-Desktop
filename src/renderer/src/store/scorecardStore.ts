import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { getScoringEngine } from '../lib/scorecard/engine'
import { canonicalClub, summarize, type ScorecardProfile } from '../lib/scorecard/profile'
import type { ScoringMode, SessionGrade, SessionOptions, Shot } from '../lib/scorecard/types'
import { asMemory, type ScorecardMemory } from '../lib/scorecard/v3/memory'
import { stampGrades, unfreeze } from '../lib/scorecard/v3/frozen'
import { MODEL_VERSION } from '../../../shared/scoringModel'
import { handFrom } from '../lib/scorecard/physics/anatomy'
import { usePlayerStore } from './playerStore'
import { noteShot } from '../lib/scorecard/swingLink'

/**
 * The Scorecard session, shared by the Scorecard tab and the small Scorecard
 * widget on the Capture screen. Shots belong to the active player; every
 * change is saved to <DB>/<Player>/<today>/scorecard.json and folded into the
 * golfer's personal <DB>/<Player>/scorecard.json (main: ipc/scorecard.ts).
 *
 * Engine v3 (Nov 30 2026): the golfer's memory (<DB>/<Player>/scorecard-memory.json:
 * learned targets, target history, recurring patterns) is loaded with the
 * session and passed to the engine with the golfer's handedness; the entry the
 * engine returns for today (SessionGrade.memory) is saved with every shot.
 *
 * Scoring model 3.1 (Dec 5 2026): each shot's grade is saved on the shot the
 * first time it's graded (v3/frozen.ts) and never redone; the engine grades
 * against the baseline that ships with the app, and the master file only
 * collects (main writes it, the renderer never loads it).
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
  /** Engine v3 memory (<DB>/<Player>/scorecard-memory.json) */
  memory: ScorecardMemory | null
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
  /** Several shots at once (CSV import): one save at the end */
  addShots: (partials: Array<Omit<Shot, 'id' | 'at' | 'player'>>) => Promise<number>
  removeShot: (id: string) => Promise<void>
  /** Replace a shot's numbers (screen reading read the same shot again, Dec 5 2026); unknown id = nothing */
  updateShotMetrics: (id: string, metrics: Shot['metrics']) => Promise<void>
  /** File these shots under a club ('' = no club) and save (the sim showed the club, Dec 4 2026) */
  setShotsClub: (ids: string[], club: string) => Promise<void>
  setClub: (club: string) => void
  setMode: (mode: ScoringMode) => void
  setTestShots: (n: number) => void
  setIntroSeen: (v: boolean) => void
  setWidgetOpen: (v: boolean) => void
  setWidgetCollapsed: (v: boolean) => void
}

/**
 * What the engine may know about the golfer: handedness (Profile tab), memory,
 * the session date and who it is. Everyone's shots come from the baseline that
 * ships with the scoring model (the engine's default), not the live master.
 */
/**
 * Guest sessions (v1.0.1): nothing is saved but the master learning, and every guest session
 * starts fresh, so each one gets its own master entry (Guest|date|g<time>) instead of sharing
 * one per day (a second guest would otherwise replace the first one's shots).
 */
let guestSessionId = `g${Date.now()}`
function guestMasterKey(date: string): string { return `Guest|${date}|${guestSessionId}` }

export function scoringContext(player: string | null, memory: ScorecardMemory | null, date: string): NonNullable<SessionOptions['context']> {
  const handedness = usePlayerStore.getState().byName(player)?.handedness
  return { hand: handFrom(handedness), memory, date: date || undefined, player }
}

/** Grade the session with the installed engine (null if it has no whole-session grading). */
export function gradeSessionNow(shots: Shot[], mode: ScoringMode, testShots: number, context?: SessionOptions['context']): SessionGrade | null {
  const engine = getScoringEngine()
  if (!engine?.gradeSession) return null
  try {
    return engine.gradeSession(shots, { mode, testShots, context })
  } catch (e) {
    console.error('[Scorecard] engine failed', e)
    return null
  }
}

let loadSeq = 0

/**
 * Grade a whole day's shots and write the day file + the golfer's summary,
 * memory, no-club pool and master entry for that date. Used for today's live
 * session and for regrading a day whose shots moved to another golfer (D23).
 * Every newly graded shot gets its grade saved on it (v3/frozen.ts); `stamped`
 * in the result = the shots as saved.
 */
async function writeDay(
  player: string | null, date: string, shots0: Shot[], mode: ScoringMode, testShots: number,
  memory: ScorecardMemory | null
): Promise<any> {
  const engine = getScoringEngine()
  const grade = gradeSessionNow(shots0, mode, testShots, scoringContext(player, memory, date))
  const shots = stampGrades(shots0, grade, MODEL_VERSION)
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
  const r = await api()?.scorecard?.save?.({
    player,
    date,
    ...(player ? {} : { masterKey: guestMasterKey(date) }),
    session: doc,
    summary: { shots: shots.length - invalid.size, overall: grade?.overall?.grade, clubs: summarize(shots, invalid) },
    // Engine v3 memory for the day (sent only when the engine gives one, or to clear an emptied session)
    ...(grade?.memory !== undefined || !shots.length ? { memory: grade?.memory ?? null } : {}),
    // Master scorecard entry for this golfer that day (every shot, all golfers)
    ...(grade?.master !== undefined || !shots.length ? { master: shots.length ? grade?.master ?? null : null } : {})
  })
  return r && typeof r === 'object' ? { ...r, stamped: shots } : r
}

/**
 * Shots moved to `player` (wrong golfer fixed, D23): regrade that day with
 * THEIR numbers and save it. Call loadFor(activePlayer) afterwards so the live
 * session matches what's on disk.
 */
export async function regradeDay(player: string | null, date: string): Promise<void> {
  const day = await api()?.scorecard?.day?.(player ?? null, date).catch(() => null)
  const session = day?.session as SessionFile | null
  if (!session || !Array.isArray(session.shots)) return
  // A different golfer: their own targets, so the moved shots are graded again for them
  const shots = unfreeze(session.shots.map((x) => ({ ...x, player, club: x.club ? canonicalClub(x.club) : x.club })))
  const r = await writeDay(player, date, shots, 'live', session.testShots ?? 15, asMemory(day?.memory))
  if (r && !r.ok) console.warn('[Scorecard] regrade failed', player, date, r.error)
}

export const useScorecardStore = create<ScorecardStore>()(
  persist(
    (set, get) => {
      /** Write the session file + personal summary. */
      const save = async (): Promise<void> => {
        const { player, date, shots, mode, testShots, memory } = get()
        if (!date) return
        set({ saving: true })
        try {
          const r = await writeDay(player, date, shots, mode, testShots, memory)
          if (r?.ok) {
            // Saved grades go on the shots in the store too (same shot, same numbers only)
            const stamped = new Map<string, Shot>((Array.isArray(r.stamped) ? (r.stamped as Shot[]) : []).map((x) => [x.id, x]))
            set((s) => ({
              shots: s.shots.map((x) => {
                const y = stamped.get(x.id)
                return y && y.graded !== x.graded && y.club === x.club && y.metrics === x.metrics ? { ...x, graded: y.graded } : x
              }),
              profile: r.profile as ScorecardProfile,
              noClubProfile: (r.noClub as ScorecardProfile) ?? get().noClubProfile,
              memory: asMemory(r.memory) ?? get().memory,
              saveError: null
            }))
          }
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
        memory: null,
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
          if (!player) guestSessionId = `g${Date.now()}`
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
            memory: asMemory(r?.memory),
            // Older sessions said "7 Iron"; shots use club keys (7i) now
            shots: Array.isArray(session?.shots) ? session!.shots.map((x) => ({ ...x, club: x.club ? canonicalClub(x.club) : x.club })) : [],
            // Test mode is gone (the Combine test replaces it later); every session grades live
            mode: 'live',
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
          // A launch-monitor shot may belong to a swing being saved in Capture (Analyze footer)
          if (shot.source === 'launch-monitor') noteShot(shot.id, player, get().date, shot.at)
          await save()
          return shot
        },

        addShots: async (partials) => {
          const { player } = get()
          const now = Date.now()
          const shots: Shot[] = partials.map((partial, i) => ({
            ...partial,
            club: partial.club ? canonicalClub(partial.club) : partial.club,
            player,
            id: `shot-${now}-${i}-${Math.random().toString(36).slice(2)}`,
            at: new Date(now + i).toISOString()
          }))
          if (!shots.length) return 0
          set((s) => ({ shots: [...s.shots, ...shots] }))
          await save()
          return shots.length
        },

        removeShot: async (id) => {
          set((s) => ({ shots: s.shots.filter((x) => x.id !== id) }))
          await save()
        },

        updateShotMetrics: async (id, metrics) => {
          if (!get().shots.some((x) => x.id === id)) return
          set((s) => ({ shots: s.shots.map((x) => (x.id === id ? { ...x, metrics: { ...metrics } } : x)) }))
          await save()
        },

        setShotsClub: async (ids, club) => {
          const key = club ? canonicalClub(club) : ''
          const want = new Set(ids)
          if (!get().shots.some((x) => want.has(x.id) && x.club !== key)) return
          set((s) => ({ shots: s.shots.map((x) => (want.has(x.id) ? { ...x, club: key } : x)) }))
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
