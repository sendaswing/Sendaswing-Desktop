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
  /**
   * Username (Brendan, Dec 3 2026, v1.0.1): required, unique, what shows on
   * leaderboards and the online profile. 3–20 letters, numbers, . or _.
   * `name` stays the real name / Swing Database folder name.
   */
  username: string
  /** Required from v1.0.1 (one account for the app + sendaswing.com, keyed by email). */
  email: string
  /** The sendaswing.com account this profile is linked to on this PC ('' = not linked). main/ipc/online.ts */
  onlineAccountId: string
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
  /**
   * When the golfer agreed to the Terms & Conditions (ISO time; '' = not yet)
   * and which version (shared/terms.ts TERMS_VERSION). The terms state 18+ use
   * (Brendan, Dec 3 2026). Required for new profiles and for linking online
   * later; older profiles are asked, not blocked.
   */
  termsAcceptedAt: string
  termsVersion: string
  createdAt: string
  updatedAt: string
}

/**
 * Every new golfer starts with this bag (Brendan, Nov 30 2026): Driver, 3W,
 * 3H, 4–9 irons, PW, GW, SW, LW, Putter. Change it any time on the Profile tab.
 */
export const DEFAULT_BAG: readonly string[] = ['DR', '3W', '3H', '4i', '5i', '6i', '7i', '8i', '9i', 'PW', 'GW', 'SW', 'LW', 'PT']

/** Usernames: 3–20 letters, numbers, . or _ (shown on leaderboards). */
export const USERNAME_RE = /^[A-Za-z0-9._]{3,20}$/

export function emptyProfile(name = ''): PlayerProfile {
  const now = new Date().toISOString()
  return {
    id: `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    username: '',
    email: '',
    onlineAccountId: '',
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
    bag: [...DEFAULT_BAG],
    equipment: { driver: '', woods: '', irons: '', wedges: '', putter: '', ball: '' },
    numbers: { clubSpeed: '', ballSpeed: '', driverCarry: '', sevenIronCarry: '' },
    notes: '',
    // New golfers start NOT staying signed in (Dec 2 2026): shared bay PCs log them
    // out after 30 min idle. Switch it on in the profile or the login list on your own PC.
    staySignedIn: false,
    termsAcceptedAt: '',
    termsVersion: '',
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
  // No bag saved yet (older profiles, or an empty one) → the default bag
  const bag = cleanBag(raw.bag)
  p.bag = bag.length ? bag : [...DEFAULT_BAG]
  if (!bag.length) defaultBagged.add(p)
  p.numbers = { ...base.numbers }
  for (const k of Object.keys(base.numbers) as Array<keyof PlayerProfile['numbers']>) {
    p.numbers[k] = str(raw.numbers?.[k], '')
  }
  return p
}

/**
 * One profile per name (case-insensitive) and per id. Two "Brendan" entries in
 * players.json made the Profile list, the bag and the club pickers show twice
 * and drift while switching players (bug, Nov 30 2026). Keeps the most
 * recently updated copy of each.
 */
function dedupeProfiles(list: PlayerProfile[]): PlayerProfile[] {
  const out: PlayerProfile[] = []
  for (const p of list) {
    const i = out.findIndex((x) => x.id === p.id || sameName(x.name, p.name))
    if (i < 0) { out.push(p); continue }
    const [newer, older] = (p.updatedAt || '') > (out[i].updatedAt || '') ? [p, out[i]] : [out[i], p]
    // A bag someone actually picked beats one filled in by default
    const bag = defaultBagged.has(newer) && !defaultBagged.has(older) ? older.bag : newer.bag
    out[i] = { ...newer, bag }
  }
  return out
}

/** Profiles whose bag was filled with DEFAULT_BAG on load (none was saved) */
const defaultBagged = new WeakSet<PlayerProfile>()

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
  /** Change one player's bag from the latest saved copy (Profile tab's bag editor). */
  setBag: (id: string, bag: string[]) => Promise<boolean>
  remove: (id: string) => Promise<boolean>
  /** Make this golfer the active one (null = Guest). A golfer made active is signed in on this PC from then on. */
  setActivePlayer: (name: string | null) => void
  /** When each golfer was last made active on this PC (lower-case name → ms), for "most recent first" lists. Saved on this PC. */
  lastActive: Record<string, number>
  /**
   * Golfers signed in on this PC (Dec 4 2026, Brendan): once a golfer has
   * logged in they stay signed in, so switching back to them is one click
   * (Home header, Capture), no sign-in again. Saved on this PC.
   * (Business mode: the license admin decides in Settings whether golfers stay signed in.)
   */
  signedIn: string[]
  /** Sign a golfer out on this PC: off the one-click list (and Guest if they were active). */
  signOut: (name: string) => void
  /**
   * The one golfer the app opens as on this PC (null = the app opens as Guest).
   * Replaces the old per-profile "stay signed in" switch at launch.
   */
  keepActive: string | null
  setKeepActive: (name: string | null) => void
  /** The old per-profile switch has been carried over to keepActive once */
  signInMigrated: boolean
  setSignInMigrated: () => void
  /** Which profile the Profile tab shows: a name, NEW_PROFILE, or null (= the active player). Not saved. */
  profileTarget: string | null
  /** Open the Profile tab's bag editor when it next shows (the "Edit bag" link by the club pickers). Not saved. */
  focusBag: boolean
  openProfile: (target: string | null, opts?: { bag?: boolean }) => void
  clearFocusBag: () => void
  byName: (name: string | null | undefined) => PlayerProfile | undefined
}

export const usePlayerStore = create<PlayerStore>()(
  persist(
    (set, get) => {
      // Shows the change straight away; if the save fails the list goes back to
      // what's on disk and the caller shows the error (Dec 2 2026, fix 5)
      const writeAll = async (players: PlayerProfile[]): Promise<boolean> => {
        const before = get().players
        set({ players })
        let ok = false
        try {
          ok = (await api()?.players?.save(players)) === true
        } catch {
          ok = false
        }
        if (!ok && get().players === players) set({ players: before })
        return ok
      }

      return {
        players: [],
        loaded: false,
        activePlayer: null,

        load: async () => {
          try {
            const raw: unknown[] = (await api()?.players?.load()) ?? []
            const all = raw.map(normalize).filter((p): p is PlayerProfile => !!p)
            const players = dedupeProfiles(all)
            set({ players, loaded: true })
            // Write the cleaned list back so the duplicates are gone for good
            if (players.length !== all.length) void writeAll(players)
          } catch {
            set({ loaded: true })
          }
        },

        upsert: async (p) => {
          const next = { ...p, name: p.name.trim(), updatedAt: new Date().toISOString() }
          const list = get().players
          let i = list.findIndex((x) => x.id === next.id)
          // A "new" profile with a name that already exists replaces that one (keeps its id) instead of duplicating it
          if (i < 0) {
            const same = list.findIndex((x) => sameName(x.name, next.name))
            if (same >= 0) { next.id = list[same].id; next.createdAt = list[same].createdAt; i = same }
          }
          const players = i >= 0 ? list.map((x, j) => (j === i ? next : x)) : [...list, next]
          // Follow a rename of the active player. New profiles don't take over the
          // session on their own; callers pick (first launch, Who's hitting, Profile tab).
          const prev = i >= 0 ? list[i] : null
          if (prev && sameName(get().activePlayer, prev.name)) set({ activePlayer: next.name })
          if (prev && !sameName(prev.name, next.name)) {
            set((s) => ({
              signedIn: s.signedIn.map((n) => (sameName(n, prev.name) ? next.name : n)),
              keepActive: sameName(s.keepActive, prev.name) ? next.name : s.keepActive
            }))
          }
          return writeAll(players)
        },

        setBag: async (id, bag) => {
          const list = get().players
          const cur = list.find((x) => x.id === id)
          if (!cur) return false
          const next = { ...cur, bag: cleanBag(bag), updatedAt: new Date().toISOString() }
          return writeAll(list.map((x) => (x.id === id ? next : x)))
        },

        remove: async (id) => {
          const gone = get().players.find((x) => x.id === id)
          if (gone && sameName(get().activePlayer, gone.name)) set({ activePlayer: null })
          if (gone) get().signOut(gone.name)
          return writeAll(get().players.filter((x) => x.id !== id))
        },

        setActivePlayer: (activePlayer) => set((s) => ({
          activePlayer,
          signedIn: activePlayer && !s.signedIn.some((n) => sameName(n, activePlayer)) ? [...s.signedIn, activePlayer] : s.signedIn,
          lastActive: activePlayer ? { ...s.lastActive, [activePlayer.trim().toLowerCase()]: Date.now() } : s.lastActive
        })),
        lastActive: {},

        signedIn: [],
        signOut: (name) => set((s) => ({
          signedIn: s.signedIn.filter((n) => !sameName(n, name)),
          keepActive: sameName(s.keepActive, name) ? null : s.keepActive,
          activePlayer: sameName(s.activePlayer, name) ? null : s.activePlayer
        })),

        keepActive: null,
        setKeepActive: (keepActive) => set((s) => ({
          keepActive,
          signedIn: keepActive && !s.signedIn.some((n) => sameName(n, keepActive)) ? [...s.signedIn, keepActive] : s.signedIn
        })),

        signInMigrated: false,
        setSignInMigrated: () => set({ signInMigrated: true }),

        profileTarget: null,
        focusBag: false,
        openProfile: (profileTarget, opts) => set({ profileTarget, focusBag: !!opts?.bag }),
        clearFocusBag: () => set({ focusBag: false }),

        byName: (name) => get().players.find((p) => sameName(p.name, name))
      }
    },
    {
      name: 'snds-players-ui',
      partialize: (s) => ({ activePlayer: s.activePlayer, signedIn: s.signedIn, keepActive: s.keepActive, signInMigrated: s.signInMigrated, lastActive: s.lastActive })
    }
  )
)
