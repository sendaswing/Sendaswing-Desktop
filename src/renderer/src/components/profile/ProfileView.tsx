import React, { useEffect, useMemo, useState } from 'react'
import { Search, UserPlus, CheckCircle2, User } from 'lucide-react'
import { cn } from '../../lib/utils/cn'
import { usePlayerStore, sameName, NEW_PROFILE } from '../../store/playerStore'
import { useRecordings } from '../../lib/home/useRecordings'
import { playersInRecordings } from '../../lib/home/stats'
import { ProfileForm } from './ProfileForm'
import { PlayerStats } from './PlayerStats'
import { PlayerData } from './PlayerData'
import { BagEditor } from './BagEditor'
import { OnlineProfileCard } from './OnlineProfileCard'

/**
 * Profile tab: every player on the left, the selected profile on the right
 * (stats + the form, edited in place). Opens on the active player unless
 * something asked for a specific one (usePlayerStore.openProfile).
 */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?'
}

export function Avatar({ name, size = 40, active = false }: { name: string | null; size?: number; active?: boolean }) {
  return (
    <span
      className={cn(
        'rounded-full flex items-center justify-center font-semibold shrink-0',
        name ? 'bg-accent-500/15 text-accent-400' : 'bg-white/10 text-white/50',
        active && 'ring-2 ring-accent-500/60'
      )}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
    >
      {name ? initials(name) : <User size={Math.round(size * 0.5)} />}
    </span>
  )
}

export function ProfileView() {
  const players = usePlayerStore((s) => s.players)
  const loaded = usePlayerStore((s) => s.loaded)
  const activePlayer = usePlayerStore((s) => s.activePlayer)
  const setActivePlayer = usePlayerStore((s) => s.setActivePlayer)
  const target = usePlayerStore((s) => s.profileTarget)
  const openProfile = usePlayerStore((s) => s.openProfile)
  const { days } = useRecordings()
  const [query, setQuery] = useState('')

  useEffect(() => { if (!loaded) void usePlayerStore.getState().load() }, [loaded])
  // Leaving the tab forgets which player was picked here; next visit opens on the active player
  useEffect(() => () => usePlayerStore.getState().openProfile(null), [])

  const recordingNames = useMemo(() => playersInRecordings(days), [days])

  // Profiles first (A–Z), then player folders that have no profile yet
  const list = useMemo(() => {
    const named = players.map((p) => ({ name: p.name, hasProfile: true, handicap: p.handicap }))
      .sort((a, b) => a.name.localeCompare(b.name))
    const folders = recordingNames
      .filter((n) => n.toLowerCase() !== 'guest' && !players.some((p) => sameName(p.name, n)))
      .map((n) => ({ name: n, hasProfile: false, handicap: '' }))
    return [...named, ...folders]
  }, [players, recordingNames])

  const q = query.trim().toLowerCase()
  const shown = q ? list.filter((x) => x.name.toLowerCase().includes(q)) : list

  const isNew = target === NEW_PROFILE
  const selectedName = isNew
    ? null
    : list.find((x) => sameName(x.name, target))?.name
      ?? list.find((x) => sameName(x.name, activePlayer))?.name
      ?? list[0]?.name
      ?? null
  const profile = players.find((p) => sameName(p.name, selectedName))
  const isActive = !!selectedName && sameName(selectedName, activePlayer)

  return (
    <div className="h-full flex min-h-0">
      {/* Player list */}
      <aside className="w-64 shrink-0 flex flex-col border-r border-white/5 bg-surface-800/40">
        <div className="p-3 flex flex-col gap-2 border-b border-white/5">
          <div className="flex items-center gap-2 h-9 px-3 rounded-md bg-surface-900 border border-white/10">
            <Search size={14} className="text-white/35" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search players"
              className="flex-1 min-w-0 bg-transparent text-sm text-white/85 placeholder:text-white/30 outline-none"
            />
          </div>
          <button
            onClick={() => openProfile(NEW_PROFILE)}
            className={cn(
              'flex items-center justify-center gap-1.5 h-9 rounded-md text-sm font-semibold transition-colors',
              isNew ? 'bg-accent-400 text-black' : 'bg-accent-500 text-black hover:bg-accent-400'
            )}
          >
            <UserPlus size={15} /> New player
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-0.5">
          {shown.map((x) => {
            const selected = !isNew && sameName(x.name, selectedName)
            const active = sameName(x.name, activePlayer)
            return (
              <button
                key={x.name}
                onClick={() => openProfile(x.name)}
                className={cn(
                  'flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left transition-colors',
                  selected ? 'bg-accent-500/15' : 'hover:bg-white/5'
                )}
              >
                <Avatar name={x.name} size={30} />
                <span className="flex-1 min-w-0">
                  <span className={cn('block text-sm truncate', selected ? 'text-white font-semibold' : 'text-white/80')}>{x.name}</span>
                  <span className="block text-[11px] text-white/40 truncate">
                    {!x.hasProfile ? 'No profile yet' : x.handicap ? `HCP ${x.handicap}` : 'Profile'}
                  </span>
                </span>
                {active && <span className="text-[10px] font-semibold text-accent-400 shrink-0">Active</span>}
              </button>
            )
          })}
          {shown.length === 0 && (
            <p className="px-3 py-6 text-xs text-white/40 text-center">{q ? 'No players match.' : 'No players yet.'}</p>
          )}
        </div>
        <div className="p-3 border-t border-white/5 text-[11px] text-white/35">
          {activePlayer ? <>Active on this PC: <span className="text-white/65">{activePlayer}</span></> : 'Guest session (no player picked)'}
        </div>
      </aside>

      {/* Selected profile */}
      <div className="flex-1 min-w-0 overflow-y-auto">
        <div className="max-w-[880px] mx-auto px-8 py-6 flex flex-col gap-6">
          {isNew || !selectedName ? (
            <>
              <header className="flex items-center gap-4">
                <Avatar name={null} size={52} />
                <div>
                  <h1 className="text-2xl font-semibold text-white/90">New player</h1>
                  <p className="text-sm text-white/45">Only the name is required. Everything else can be added later.</p>
                </div>
              </header>
              <ProfileForm
                key="new"
                initial={{ newName: '' }}
                recordingNames={recordingNames}
                autoFocus
                onSaved={(p) => {
                  // A Guest session picks up the new player; otherwise the active player stays
                  if (!activePlayer) setActivePlayer(p.name)
                  openProfile(p.name)
                }}
                onCancel={list.length ? () => openProfile(null) : undefined}
              />
            </>
          ) : (
            <>
              <header className="flex items-center gap-4">
                <Avatar name={selectedName} size={56} active={isActive} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h1 className="text-2xl font-semibold text-white/90 truncate">{profile?.name ?? selectedName}</h1>
                    {profile?.handicap && (
                      <span className="px-2 py-0.5 rounded bg-accent-500/15 text-xs font-semibold text-accent-400">HCP {profile.handicap}</span>
                    )}
                  </div>
                  <p className="text-sm text-white/45 truncate">
                    {[profile?.handedness && `${profile.handedness}-handed`, profile?.homeCourse, profile?.ghin && `GHIN ${profile.ghin}`]
                      .filter(Boolean).join(' · ') || (profile ? 'Profile' : 'Recordings found, no profile yet')}
                  </p>
                </div>
                {isActive ? (
                  <span className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-accent-500/10 text-xs font-semibold text-accent-400">
                    <CheckCircle2 size={14} /> Active on this PC
                  </span>
                ) : (
                  <button
                    onClick={() => setActivePlayer(selectedName)}
                    className="px-4 py-2 rounded-lg border border-accent-500/40 text-sm font-semibold text-accent-400 hover:bg-accent-500/10"
                  >
                    Make active
                  </button>
                )}
              </header>

              <section className="p-4 rounded-xl bg-surface-800 border border-white/5">
                <PlayerStats days={days} name={selectedName} clientSince={profile?.clientSince} weeks={26} />
              </section>

              {/* Their clubs: badges for Capture's club popup and the Scorecard.
                  Keys must differ from the form's below: both used the profile id,
                  and two siblings with one key left old bag cards stacked on the page
                  when switching players (bug, Nov 30 2026). */}
              <BagEditor key={`bag:${profile?.id ?? selectedName}`} profile={profile} />

              {/* Numbers + tendencies from their Scorecard and swings (no typing) */}
              <PlayerData name={selectedName} profile={profile} />

              {/* Online profile + leaderboards: placeholder for v1.0.1 (D25) */}
              <OnlineProfileCard profile={profile} />

              <ProfileForm
                key={`form:${profile?.id ?? selectedName}`}
                initial={profile ?? { newName: selectedName }}
                recordingNames={recordingNames}
                submitLabel={profile ? undefined : 'Create profile'}
                onSaved={(p) => openProfile(p.name)}
                onDeleted={() => openProfile(null)}
              />
            </>
          )}
        </div>
      </div>
    </div>
  )
}
