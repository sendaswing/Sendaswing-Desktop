import React, { useEffect, useMemo, useState } from 'react'
import { create } from 'zustand'
import { UserPlus, User, ArrowLeft, X, Search, Check, Globe } from 'lucide-react'
import { cn } from '../../lib/utils/cn'
import { usePlayerStore, sameName, type PlayerProfile } from '../../store/playerStore'
import { ProfileForm, Toggle } from '../profile/ProfileForm'
import { Avatar } from '../profile/ProfileView'
import { RatingBadge } from '../common/RatingBadge'
import { connectToSite, linkProfile } from '../../lib/online/account'

/**
 * Log in / switch golfer (Dec 2 2026, Brendan): one clean list of every
 * profile with their all-time Scorecard rating, plus New player and Guest.
 * Opened from the launch check (LaunchGate), Home's "Log in" banner, Home's
 * Switch button and Capture's player button: `useLoginPicker.getState().show()`.
 * Profile pictures stay on the Profile tab; this list is names + scores only.
 */
export const useLoginPicker = create<{ open: boolean; show: () => void; hide: () => void }>()((set) => ({
  open: false,
  show: () => set({ open: true }),
  hide: () => set({ open: false })
}))

type Ratings = Record<string, { name: string | null; overall?: number; provisional: boolean; shots: number }>

function useRatings(open: boolean): Ratings {
  const [ratings, setRatings] = useState<Ratings>({})
  useEffect(() => {
    if (!open) return
    let live = true
    Promise.resolve((window as any).electronAPI?.scorecard?.ratings?.())
      .then((r: Ratings | undefined) => { if (live && r) setRatings(r) })
      .catch(() => {})
    return () => { live = false }
  }, [open])
  return ratings
}

function ratingFor(ratings: Ratings, name: string): Ratings[string] | undefined {
  return Object.entries(ratings).find(([folder, r]) => sameName(r.name, name) || folder.toLowerCase() === name.trim().toLowerCase())?.[1]
}

/**
 * The popup itself. `launch` = the once-per-run check: it can't be closed
 * without picking (Guest is a pick). Otherwise ✕ / Esc / clicking outside closes.
 */
export function LoginPicker({ onDone, launch = false }: { onDone: () => void; launch?: boolean }) {
  const players = usePlayerStore((s) => s.players)
  const activePlayer = usePlayerStore((s) => s.activePlayer)
  const setActivePlayer = usePlayerStore((s) => s.setActivePlayer)
  const upsert = usePlayerStore((s) => s.upsert)
  const ratings = useRatings(true)
  const [adding, setAdding] = useState(false)
  const [keep, setKeep] = useState(false)
  const [query, setQuery] = useState('')
  const [siteBusy, setSiteBusy] = useState(false)
  const [siteError, setSiteError] = useState<string | null>(null)

  useEffect(() => {
    if (launch) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onDone() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [launch, onDone])

  // Who's logged in first, then A–Z; the search box filters by name
  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    const out = [...players].filter((p) => !q || p.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name))
    const i = out.findIndex((p) => sameName(p.name, activePlayer))
    if (i > 0) out.unshift(out.splice(i, 1)[0])
    return out
  }, [players, activePlayer, query])

  // One account for the site + app (v1.0.1): log in or sign up on sendaswing.com in a small locked
  // window; the golfer's profile on this PC is found (or made) from the account and they're signed in
  const logInWithSite = async () => {
    setSiteBusy(true)
    setSiteError(null)
    try {
      const r = await connectToSite()
      if (!r.account) { if (r.error) setSiteError(r.error); return }
      const l = await linkProfile(r.account)
      if (l.profile) await pick(l.profile)
      else setSiteError(l.error ?? 'Couldn’t sign in.')
    } finally {
      setSiteBusy(false)
    }
  }

  const pick = async (p: PlayerProfile | null) => {
    if (p && keep && !p.staySignedIn) await upsert({ ...p, staySignedIn: true })
    setActivePlayer(p ? p.name : null)
    onDone()
  }

  const shell = (children: React.ReactNode, wide = false) => (
    <div
      data-no-global-hotkeys
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-sm p-6"
      onMouseDown={(e) => { if (!launch && e.target === e.currentTarget) onDone() }}
    >
      <div className={cn('relative max-w-[94vw] max-h-[90vh] overflow-y-auto rounded-xl border border-gold-500/25 bg-surface-800 p-6 shadow-2xl', wide ? 'w-[680px]' : 'w-[520px]')}>
        {!launch && (
          <button onClick={onDone} title="Close" className="absolute top-3 right-3 p-1.5 rounded-md text-white/40 hover:text-white hover:bg-white/10">
            <X size={16} />
          </button>
        )}
        {children}
      </div>
    </div>
  )

  if (adding) {
    return shell(
      <>
        <button onClick={() => setAdding(false)} className="flex items-center gap-1.5 mb-3 text-xs text-white/45 hover:text-white">
          <ArrowLeft size={13} /> Back
        </button>
        <h2 className="text-lg font-semibold text-white/90 mb-5">New player</h2>
        <ProfileForm
          initial={{ newName: '' }}
          recordingNames={[]}
          mode="setup"
          autoFocus
          submitLabel="Start session"
          onCancel={() => setAdding(false)}
          onSaved={(p) => { setActivePlayer(p.name); onDone() }}
        />
      </>,
      true
    )
  }

  const row = 'w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors'
  return shell(
    <>
      <h2 className="text-xl font-semibold text-white/90">Who's hitting?</h2>
      <p className="text-sm text-white/50 mt-1 mb-4">Swings and Scorecard shots are saved under the golfer you pick. As Guest, Scorecard shots aren’t kept.</p>

      {players.length > 6 && (
        <label className="flex items-center gap-2 mb-2 px-3 h-9 rounded-lg bg-white/5 border border-white/10 focus-within:border-gold-500/50">
          <Search size={14} className="text-white/35" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a golfer"
            className="flex-1 bg-transparent text-sm text-white/85 outline-none placeholder:text-white/30"
          />
        </label>
      )}

      <div className="flex flex-col gap-1">
        {list.map((p) => {
          const r = ratingFor(ratings, p.name)
          const active = sameName(p.name, activePlayer)
          const sub = [p.handedness && `${p.handedness}-handed`, p.handicap && `HCP ${p.handicap}`].filter(Boolean).join(' · ')
          return (
            <button
              key={p.id}
              onClick={() => void pick(p)}
              className={cn(row, active ? 'bg-gold-500/10 ring-1 ring-gold-500/40' : 'hover:bg-white/5')}
            >
              <Avatar name={p.name} size={36} />
              <span className="flex-1 min-w-0">
                <span className="flex items-center gap-1.5 text-sm font-semibold text-white/90 truncate">
                  {p.name}
                  {active && <Check size={13} className="text-gold-400 shrink-0" />}
                </span>
                {sub && <span className="block text-[11px] text-white/40 truncate">{sub}</span>}
              </span>
              <RatingBadge rating={r?.overall} provisional={r?.provisional} size={40} />
            </button>
          )
        })}
        {list.length === 0 && <p className="px-3 py-4 text-sm text-white/40">{query ? 'No golfer by that name.' : 'No profiles yet.'}</p>}
      </div>

      <button
        onClick={() => void logInWithSite()}
        disabled={siteBusy}
        className={cn(row, 'mt-3 justify-center bg-gold-500/15 text-gold-300 hover:bg-gold-500/25 disabled:opacity-60')}
      >
        <Globe size={16} /> {siteBusy ? 'Finish in the log-in window…' : 'Log in with sendaswing.com'}
      </button>
      {siteError && <p className="mt-1 px-1 text-xs text-red-300">{siteError}</p>}

      <div className="flex gap-2 mt-3 pt-3 border-t border-white/5">
        <button onClick={() => setAdding(true)} className={cn(row, 'flex-1 justify-center border border-dashed border-gold-500/40 text-gold-400 hover:bg-gold-500/10')}>
          <UserPlus size={16} /> New player
        </button>
        <button onClick={() => void pick(null)} className={cn(row, 'flex-1 justify-center border border-dashed border-white/15 text-white/60 hover:bg-white/5', !activePlayer && 'ring-1 ring-white/25')}>
          <User size={16} /> Guest
        </button>
      </div>

      <label className="flex items-center gap-3 mt-4 pt-3 border-t border-white/5 cursor-pointer">
        <Toggle checked={keep} onChange={setKeep} label="Keep me signed in on this PC" />
        <span className="flex-1">
          <span className="block text-sm text-white/80">Keep me signed in on this PC</span>
          <span className="block text-[11px] text-white/40">For your own PC. Leave off on shared bays: golfers are logged out after 30 minutes idle.</span>
        </span>
      </label>
    </>
  )
}

/** The popup when opened from Home / Capture (mounted once in AppShell). */
export function LoginPickerHost() {
  const open = useLoginPicker((s) => s.open)
  const hide = useLoginPicker((s) => s.hide)
  if (!open) return null
  return <LoginPicker onDone={hide} />
}
