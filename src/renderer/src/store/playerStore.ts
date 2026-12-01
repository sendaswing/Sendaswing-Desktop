import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { getClub, sortClubs, toClubKey } from '../../../shared/clubs'

/**
 * Player profiles for the Home screen player card.
 *
 * A profile is matched to recordings by NAME: the player folder in
 * Recordings/<date>/<Player>/ (case-insensitive). Profiles are saved to
 * players.json in the app data folder through IPC (main/ipc/players.ts).
 * Only the "active player" choice is kept in localStorage.
 *
 * All fields are plain strings so a half-filled form always saves; handicap
 * stays text so "+1.2" (plus handicaps) and "54" both work.
 *
 * GHIN: there's no public GHIN API (USGA only licenses it to approved partners),
 * so handicap is typed in by hand for now. `handicapUpdatedAt` records when, so a
 * later sync can show how fresh it is.
 */
export interface PlayerProfile {
  id: string
  name: string
  email: string
  phone: string
  handedness: '' | 'Right' | 'Left'
  homeCourse: string
  /** YYYY-MM-DD; blank = use the first recording date. */
  clientSince: string

  handicap: string
  handicapUpdatedAt: string
  ghin: string

  ballFlight: '' | 'Draw' | 'Straight' | 'Fade'
  usualMiss: string
  /** What we're working on right now. */
  focus: string
  goals: string
  drills: string

  /**
   * The clubs in this player's bag: club keys from shared/clubs.ts (DR, 7i,
   * 52deg …), any number, longest first. Capture's club popup and the
   * Scorecard's club picker show these badges. Nov 30 2026 (D19).
   */
  bag: string[]

  equipment: {
    driver: string
    woods: string
    irons: string
    wedges: string
    putter: string
    ball: string
  }
  /** Launch monitor numbers (typed in for now; GC3 sync is a later idea). */
  numbers: {
    clubSpeed: string
    ballSpeed: string
    driverCarry: string
    sevenIronCarry: string
  }

  notes: string
  /**
   * Stay signed in on this PC: when this is the active player, the app opens
   * straight into their session. Off = ask "Who's hitting today?" at launch
   * (good for shared simulator bays).
   */
  staySignedIn: boolean
  createdAt: string
  updatedAt: string
}

export function emptyProfile(name = ''): PlayerProfile {
  const now = new Date().toISOString()
  return {
    id: `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    email: '',
    phone: '',
    handedness: '',
    homeCourse: '',
    clientSince: '',
    handicap: '',
    handicapUpdatedAt: '',
    ghin: '',
    ballFlight: '',
    usualMiss: '',
    focus: '',
    goals: '',
    drills: '',
    bag: [],
    equipment: { driver: '', woods: '', irons: '', wedges: '', putter: '', ball: '' },
    numbers: { clubSpeed: '', ballSpeed: '', driverCarry: '', sevenIronCarry: '' },
    notes: '',
    staySignedIn: true,
    createdAt: now,
    updatedAt: now
  }
}

/** Fill in any fields missing from an older/hand-edited players.json. */
function normalize(raw: any): PlayerProfile | null {
  if (!raw || typeof raw !== 'object' || typeof raw.name !== 'string' || !raw.name.trim()) return null
  const base = emptyProfile(raw.name.trim())
  const str = (v: unknown, d: string) => (typeof v === 'string' ? v : d)
  const p: PlayerProfile = { ...base }
  for (const k of Object.keys(base) as Array<keyof PlayerProfile>) {
    if (k === 'equipment' || k === 'numbers' || k === 'staySignedIn' || k === 'bag') continue
    ;(p as any)[k] = str(raw[k], base[k] as string)
  }
  p.name = p.name.trim()
  p.staySignedIn = typeof raw.staySignedIn === 'boolean' ? raw.staySignedIn : true
  if (!['', 'Right', 'Left'].includes(p.handedness)) p.handedness = ''
  if (!['', 'Draw', 'Straight', 'Fade'].includes(p.ballFlight)) p.ballFlight = ''
  for (const k of Object.keys(base.equipment) as Array<keyof PlayerProfile['equipment']>) {
    p.equipment[k] = str(raw.equipment?.[k], '')
  }
  p.bag = cleanBag(raw.bag)
  p.numbers = { ...base.numbers }
  for (const k of Object.keys(base.numbers) as Array<keyof PlayerProfile['numbers']>) {
    p.numbers[k] = str(raw.numbers?.[k], '')
  }
  return p
}

/** Club keys only (older names like "7 Iron" become 7i), no repeats, longest club first. */
export function cleanBag(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const keys = raw.map((c) => toClubKey(typeof c === 'string' ? c : '')).filter((k) => !!k && !!getClub(k))
  return sortClubs([...new Set(keys)])
}

/** The bag of a player by name ([] for Guest, unknown players or an empty bag). */
export function useBag(name: string | null | undefined): string[] {
  return usePlayerStore((s) => s.players.find((p) => sameName(p.name, name))?.bag ?? NO_CLUBS)
}
const NO_CLUBS: string[] = []

/** profileTarget value that opens a blank "New player" form. */
export const NEW_PROFILE = '__new__'

export const sameName = (a: string | null | undefined, b: string | null | undefined): boolean =>
  !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase()

const api = () => (window as any).electronAPI

interface PlayerStore {
  players: PlayerProfile[]
  loaded: boolean
  /** Name of the player shown in the Home player card (null = none picked). */
  activePlayer: string | null
  load: () => Promise<void>
  /** Add or replace a profile (by id). Resolves false if saving to disk failed. */
  upsert: (p: PlayerProfile) => Promise<boolean>
  remove: (id: string) => Promise<boolean>
  setActivePlayer: (name: string | null) => void
  /** Which profile the Profile tab shows: a name, NEW_PROFILE, or null (= the active player). Not saved. */
  profileTarget: string | null
  openProfile: (target: string | null) => void
  byName: (name: string | null | undefined) => PlayerProfile | undefined
}

export const usePlayerStore = create<PlayerStore>()(
  persist(
    (set, get) => {
      const writeAll = async (players: PlayerProfile[]): Promise<boolean> => {
        set({ players })
        try {
          return (await api()?.players?.save(players)) === true
        } catch {
          return false
        }
      }

      return {
        players: [],
        loaded: false,
        activePlayer: null,

        load: async () => {
          try {
            const raw: unknown[] = (await api()?.players?.load()) ?? []
            const players = raw.map(normalize).filter((p): p is PlayerProfile => !!p)
            set({ players, loaded: true })
          } catch {
            set({ loaded: true })
          }
        },

        upsert: async (p) => {
          const next = { ...p, name: p.name.trim(), updatedAt: new Date().toISOString() }
          const list = get().players
          const i = list.findIndex((x) => x.id === next.id)
          const players = i >= 0 ? list.map((x, j) => (j === i ? next : x)) : [...list, next]
          // Follow a rename of the active player. New profiles don't take over the
          // session on their own; callers pick (first launch, Who's hitting, Profile tab).
          const prev = i >= 0 ? list[i] : null
          if (prev && sameName(get().activePlayer, prev.name)) set({ activePlayer: next.name })
          return writeAll(players)
        },

        remove: async (id) => {
          const gone = get().players.find((x) => x.id === id)
          if (gone && sameName(get().activePlayer, gone.name)) set({ activePlayer: null })
          return writeAll(get().players.filter((x) => x.id !== id))
        },

        setActivePlayer: (activePlayer) => set({ activePlayer }),

        profileTarget: null,
        openProfile: (profileTarget) => set({ profileTarget }),

        byName: (name) => get().players.find((p) => sameName(p.name, name))
      }
    },
    {
      name: 'snds-players-ui',
      partialize: (s) => ({ activePlayer: s.activePlayer })
    }
  )
)
