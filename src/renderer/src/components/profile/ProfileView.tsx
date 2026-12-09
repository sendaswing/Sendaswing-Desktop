import React, { useEffect, useMemo, useState } from 'react'
import { Search, UserPlus, CheckCircle2, User, Pencil, Crosshair, Mail, Phone, MapPin, CalendarDays, Hash, KeyRound, NotebookPen, X } from 'lucide-react'
import { cn } from '../../lib/utils/cn'
import { usePlayerStore, sameName, NEW_PROFILE, type PlayerProfile } from '../../store/playerStore'
import { useRecordings } from '../../lib/home/useRecordings'
import { computeStats, playersInRecordings, shortDate, relativeDay, WEEKDAY_NAMES as WEEKDAYS } from '../../lib/home/stats'
import { ProfileForm } from './ProfileForm'
import { PlayerStats } from './PlayerStats'
import { ScorecardCard, SwingsCard, EarlierNotes } from './PlayerData'
import { BagEditor } from './BagEditor'
import { RatingBadge } from '../common/RatingBadge'
import { useRating } from '../../lib/scorecard/useRating'
import { profileBanner } from '../common/headerArt'
import { OnlineProfileCard } from './OnlineProfileCard'
import { signUpOrLogIn, OFFLINE_NOTE } from '../../lib/online/account'
import { useSwingDbStore } from '../../store/swingDbStore'

/**
 * Profile tab (reorganised Dec 3 2026 to read like a golfer's profile page, in
 * the forest green + gold Scorecard style). Every player on the left; the
 * selected one on the right:
 *   hero      — avatar, name, HCP / handed / home course, all-time rating,
 *               Make active, Edit profile
 *   working on — the coaching focus, if there is one
 *   bag       — full width (14 clubs fit on one line)
 *   main      — Practice (sessions, map, latest / compare), Scorecard, Swings
 *   side      — About (contact + details, read-only), Coach notes, Earlier notes
 * Edit profile swaps the About / notes cards for the form (ProfileForm, same
 * fields as before). A player folder with no profile opens straight on the
 * form. Opens on the active player unless something asked for a specific one
 * (usePlayerStore.openProfile).
 */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?'
}

export function Avatar({ name, size = 40, active = false }: { name: string | null; size?: number; active?: boolean }) {
  return (
    <span
      className={cn(
        'rounded-full flex items-center justify-center font-serif font-semibold shrink-0',
        name ? 'bg-gold-500/15 text-gold-300 border border-gold-500/40' : 'bg-white/10 text-white/50',
        active && 'ring-2 ring-gold-400/70 ring-offset-2 ring-offset-forest-950'
      )}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
    >
      {name ? initials(name) : <User size={Math.round(size * 0.5)} />}
    </span>
  )
}

type Saved = Record<string, { name: string | null; overall?: number; provisional: boolean; shots: number }>

/** Every golfer's saved all-time rating (scorecard-ratings.json, same as the login list) */
function useSavedRatings(): Saved {
  const [r, setR] = useState<Saved>({})
  useEffect(() => {
    let live = true
    Promise.resolve((window as any).electronAPI?.scorecard?.ratings?.())
      .then((x: Saved | undefined) => { if (live && x) setR(x) })
      .catch(() => {})
    return () => { live = false }
  }, [])
  return r
}

/** Card in the Scorecard style */
function Card({ title, icon, right, className, children }: {
  title: string; icon?: React.ReactNode; right?: React.ReactNode; className?: string; children: React.ReactNode
}) {
  return (
    <section className={cn('p-4 rounded-2xl bg-forest-850 border border-white/[0.07] flex flex-col gap-3 min-w-0', className)}>
      <div className="flex items-center gap-2">
        {icon}
        <h2 className="text-[11px] uppercase tracking-[0.08em] font-semibold text-gold-500">{title}</h2>
        <span className="flex-1" />
        {right}
      </div>
      {children}
    </section>
  )
}

function AboutRow({ icon, label, value }: { icon: React.ReactNode; label: string; value?: string }) {
  return (
    <div className="flex items-start gap-3 py-2 border-t border-white/[0.06] first:border-t-0 text-sm min-w-0">
      <span className="text-gold-500/80 mt-0.5 shrink-0">{icon}</span>
      <span className="w-24 shrink-0 text-xs text-white/45 mt-0.5">{label}</span>
      <span className={cn('min-w-0 break-words', value ? 'text-white/85' : 'text-white/25')}>{value || '—'}</span>
    </div>
  )
}

function AboutCard({ profile, firstDay, onEdit }: { profile: PlayerProfile; firstDay?: string; onEdit: () => void }) {
  const since = profile.clientSince || firstDay
  const opensAs = usePlayerStore((s) => sameName(s.keepActive, profile.name))
  const signedIn = usePlayerStore((s) => s.signedIn.some((n) => sameName(n, profile.name)))
  return (
    <Card
      title="About"
      icon={<User size={14} className="text-gold-500" />}
      right={<button onClick={onEdit} className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-white/50 hover:text-white hover:bg-white/5"><Pencil size={11} /> Edit</button>}
    >
      <div className="flex flex-col">
        <AboutRow icon={<Mail size={13} />} label="Email" value={profile.email} />
        <AboutRow icon={<Phone size={13} />} label="Phone" value={profile.phone} />
        <AboutRow icon={<MapPin size={13} />} label="Home course" value={profile.homeCourse} />
        <AboutRow icon={<CalendarDays size={13} />} label="Client since" value={since ? `${shortDate(since, true)} · ${relativeDay(since)}` : ''} />
        <AboutRow icon={<Hash size={13} />} label="Handicap" value={profile.handicap ? `${profile.handicap}${profile.ghin ? ` · GHIN ${profile.ghin}` : ''}` : profile.ghin ? `GHIN ${profile.ghin}` : ''} />
        <AboutRow icon={<KeyRound size={13} />} label="Sign-in" value={opensAs ? 'The app opens as this golfer on this PC' : signedIn ? 'Signed in on this PC (one-click switch)' : 'Not signed in on this PC'} />
      </div>
    </Card>
  )
}

function CoachNotesCard({ profile, onEdit }: { profile: PlayerProfile; onEdit: () => void }) {
  return (
    <Card
      title="Coach notes"
      icon={<NotebookPen size={14} className="text-gold-500" />}
      right={<button onClick={onEdit} className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-white/50 hover:text-white hover:bg-white/5"><Pencil size={11} /> Edit</button>}
    >
      {profile.notes?.trim()
        ? <p className="text-sm text-white/75 whitespace-pre-line break-words">{profile.notes}</p>
        : <p className="text-xs text-white/40">Nothing yet. Anything worth remembering about {profile.name.split(/\s+/)[0]} goes here.</p>}
    </Card>
  )
}

/** Name, details and rating over banner art #79 (gold X + argyle behind the avatar, Dec 8 2026) */
function Hero({ name, profile, isActive, rating, onMakeActive, onEdit, editing }: {
  name: string
  profile?: PlayerProfile
  isActive: boolean
  rating?: { overall?: number; provisional: boolean }
  onMakeActive: () => void
  onEdit?: () => void
  editing?: boolean
}) {
  const chips = [
    profile?.handedness && `${profile.handedness}-handed`,
    profile?.homeCourse,
    profile?.ghin && `GHIN ${profile.ghin}`
  ].filter(Boolean) as string[]
  return (
    <header
      className="relative overflow-hidden rounded-2xl border border-gold-500/25 bg-forest-900"
      style={{ backgroundImage: `url(${profileBanner})`, backgroundRepeat: 'no-repeat', backgroundPosition: 'left center', backgroundSize: 'cover' }}
    >
      <div className="absolute inset-0 bg-gradient-to-r from-transparent via-forest-950/30 to-forest-950/50" />
      {/* Avatar + text moved ~150 px right so they clear the gold X (Brendan, Dec 8 2026) */}
      <div className="relative flex flex-wrap items-center gap-x-6 gap-y-4 pl-[174px] pr-6 py-6">
        <Avatar name={name} size={96} active={isActive} />
        <div className="flex-[1_1_300px] min-w-0 flex flex-col gap-2">
          <span className="text-[11px] uppercase tracking-[0.08em] font-semibold text-gold-500">{profile ? 'Golfer' : 'Recordings found · no profile yet'}</span>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-serif text-4xl font-semibold text-gold-300 leading-none truncate">{profile?.name ?? name}</h1>
            {profile?.handicap && (
              <span className="px-2.5 py-0.5 rounded-full bg-gold-500/15 border border-gold-500/30 text-xs font-semibold text-gold-300 tabular-nums">HCP {profile.handicap}</span>
            )}
          </div>
          {chips.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {chips.map((c) => <span key={c} className="px-2 py-0.5 rounded-full bg-forest-950/70 border border-white/10 text-[11px] text-white/65">{c}</span>)}
            </div>
          )}
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {profile && (
            <div className="px-3 py-2 rounded-xl bg-forest-950/70 border border-gold-500/20">
              <RatingBadge rating={rating?.overall} provisional={rating?.provisional} size={56} />
            </div>
          )}
          <div className="flex flex-col gap-2">
            {isActive ? (
              <span className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-gold-500/10 border border-gold-500/30 text-xs font-semibold text-gold-300">
                <CheckCircle2 size={14} /> Active on this PC
              </span>
            ) : (
              <button onClick={onMakeActive} className="px-4 py-2 rounded-lg bg-accent-500 text-black text-sm font-semibold hover:bg-accent-400">
                Make active
              </button>
            )}
            {profile && onEdit && (
              <button
                onClick={onEdit}
                className={cn('flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs transition-colors',
                  editing ? 'border-gold-500/60 bg-gold-500/15 text-gold-200' : 'border-white/15 text-white/70 hover:text-white hover:border-gold-500/50')}
              >
                {editing ? <><X size={13} /> Close editor</> : <><Pencil size={13} /> Edit profile</>}
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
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
  const [editing, setEditing] = useState(false)
  const [signing, setSigning] = useState(false)
  const [signNote, setSignNote] = useState<string | null>(null)
  const saved = useSavedRatings()
  // Live rating for the golfer hitting now (the Scorecard keeps it current)
  const { rating: liveRating } = useRating()

  useEffect(() => { if (!loaded) void usePlayerStore.getState().load() }, [loaded])
  // Leaving the tab forgets which player was picked here; next visit opens on the active player
  useEffect(() => () => usePlayerStore.getState().openProfile(null), [])

  const recordingNames = useMemo(() => playersInRecordings(days), [days])

  /**
   * New golfer (Dec 3 2026): sign up or log in on sendaswing.com; the profile comes from the account.
   * `claim` = a player folder with no profile: its swings move into the account's (username) folder.
   */
  const addGolfer = async (claim?: string) => {
    setSigning(true); setSignNote(null)
    try {
      const r = await signUpOrLogIn()
      if (!r.profile) { if (r.offline) setSignNote(OFFLINE_NOTE); else if (r.error) setSignNote(r.error); return }
      if (claim && !sameName(claim, r.profile.name)) {
        const err = await useSwingDbStore.getState().renameGolfer(claim, r.profile.name)
        if (err) setSignNote(`Signed in, but ${claim}’s swings couldn’t move to ${r.profile.name}: ${err} Use Move on Home instead.`)
      }
      // The golfer who just signed up / logged in is the one hitting now (Dec 5 2026, BEEF: a new
      // golfer's whole session went to the golfer who was already active)
      setActivePlayer(r.profile.name)
      openProfile(r.profile.name)
    } finally { setSigning(false) }
  }
  const signBtn = (label: string, claim?: string) => (
    <>
      <button
        onClick={() => void addGolfer(claim)}
        disabled={signing}
        className="px-5 h-10 rounded-lg bg-gold-500 text-forest-950 text-sm font-semibold hover:bg-gold-400 disabled:opacity-60"
      >
        {signing ? 'Finish in the sign-up window…' : label}
      </button>
      {signNote && <p className="mt-3 text-xs text-amber-300/90">{signNote}</p>}
    </>
  )

  // Profiles first, most recent player first (then A–Z), then player folders that have no profile yet
  const lastActive = usePlayerStore((s) => s.lastActive)
  const list = useMemo(() => {
    const when = (n: string): number => lastActive[n.trim().toLowerCase()] ?? 0
    const named = players.map((p) => ({ name: p.name, hasProfile: true, handicap: p.handicap }))
      .sort((a, b) => when(b.name) - when(a.name) || a.name.localeCompare(b.name))
    const folders = recordingNames
      .filter((n) => n.toLowerCase() !== 'guest' && !players.some((p) => sameName(p.name, n)))
      .map((n) => ({ name: n, hasProfile: false, handicap: '' }))
    return [...named, ...folders]
  }, [players, recordingNames, lastActive])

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
  // Switching players closes the editor
  useEffect(() => { setEditing(false) }, [selectedName, isNew])

  const savedRating = selectedName
    ? Object.entries(saved).find(([folder, r]) => sameName(r.name, selectedName) || folder.toLowerCase() === selectedName.trim().toLowerCase())?.[1]
    : undefined
  const rating = isActive && liveRating ? liveRating : savedRating
  const firstDay = useMemo(() => (selectedName ? computeStats(days, selectedName).firstDayKey : undefined), [days, selectedName])

  return (
    <div className="h-full flex min-h-0 bg-forest-950 text-white/90">
      {/* Player list */}
      <aside className="w-64 shrink-0 flex flex-col border-r border-gold-500/15 bg-forest-900">
        <div className="p-3 flex flex-col gap-2 border-b border-white/[0.07]">
          <span className="px-1 pt-1 text-[11px] uppercase tracking-[0.08em] font-semibold text-gold-500">Players · {list.length}</span>
          <div className="flex items-center gap-2 h-9 px-3 rounded-lg bg-forest-950 border border-white/10 focus-within:border-gold-500/50">
            <Search size={14} className="text-white/35" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search players"
              className="flex-1 min-w-0 bg-transparent text-sm text-white/85 placeholder:text-white/30 outline-none"
            />
          </div>
          <button
            onClick={() => void addGolfer()}
            disabled={signing}
            className="flex items-center justify-center gap-1.5 h-9 rounded-lg text-sm font-semibold transition-colors bg-gold-500 text-forest-950 hover:bg-gold-400 disabled:opacity-60"
          >
            <UserPlus size={15} /> {signing ? 'Signing up…' : 'New golfer'}
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-0.5">
          {shown.map((x) => {
            const selected = !isNew && sameName(x.name, selectedName)
            const active = sameName(x.name, activePlayer)
            return (
              <button
                key={x.name}
                onClick={() => {
                  // One click: that golfer is now the one hitting, and moves to the top (Dec 5 2026)
                  if (x.hasProfile) setActivePlayer(x.name)
                  openProfile(x.name)
                }}
                title={x.hasProfile ? `Make ${x.name} the golfer hitting now` : undefined}
                className={cn(
                  'flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors border',
                  selected ? 'bg-gold-500/10 border-gold-500/30' : 'border-transparent hover:bg-white/5'
                )}
              >
                <Avatar name={x.name} size={32} />
                <span className="flex-1 min-w-0">
                  <span className={cn('block text-sm truncate', selected ? 'text-gold-200 font-semibold' : 'text-white/80')}>{x.name}</span>
                  <span className="block text-[11px] text-white/40 truncate">
                    {!x.hasProfile ? 'No profile yet' : x.handicap ? `HCP ${x.handicap}` : 'Profile'}
                  </span>
                </span>
                {active && <span className="text-[10px] font-semibold text-gold-400 shrink-0">Active</span>}
              </button>
            )
          })}
          {shown.length === 0 && (
            <p className="px-3 py-6 text-xs text-white/40 text-center">{q ? 'No players match.' : 'No players yet.'}</p>
          )}
        </div>
        <div className="p-3 border-t border-white/[0.07] text-[11px] text-white/35">
          {activePlayer ? <>Active on this PC: <span className="text-gold-300/80">{activePlayer}</span></> : 'Guest session (no player picked)'}
        </div>
      </aside>

      {/* Selected profile */}
      <div className="flex-1 min-w-0 overflow-y-auto">
        <div className="max-w-[1280px] mx-auto px-6 py-6 flex flex-col gap-4">
          {isNew || !selectedName ? (
            <>
              <header className="flex items-center gap-4 px-6 py-6 rounded-2xl border border-gold-500/25 bg-forest-900">
                <Avatar name={null} size={72} />
                <div>
                  <span className="text-[11px] uppercase tracking-[0.08em] font-semibold text-gold-500">New golfer</span>
                  <h1 className="font-serif text-3xl font-semibold text-gold-300 leading-tight">Sign up on sendaswing.com</h1>
                  <p className="text-sm text-white/55">Golfers are their Sendaswing username: one free account for the app and the website.</p>
                </div>
              </header>
              <section className="max-w-[880px] p-5 rounded-2xl bg-forest-850 border border-white/[0.07]">
                <p className="mb-4 text-sm text-white/65">A small window opens: create an account (username, email, password), or log in if they already have one. Their profile on this PC is made from it.</p>
                {signBtn('Sign up or log in')}
              </section>
            </>
          ) : (
            <>
              <Hero
                name={selectedName}
                profile={profile}
                isActive={isActive}
                rating={rating}
                onMakeActive={() => setActivePlayer(selectedName)}
                onEdit={() => setEditing(!editing)}
                editing={editing}
              />

              {profile?.focus?.trim() && !editing && (
                <div className="flex items-start gap-3 px-5 py-3.5 rounded-2xl bg-forest-850 border border-white/[0.07] border-l-4 border-l-gold-500">
                  <Crosshair size={16} className="text-gold-400 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <span className="block text-[11px] uppercase tracking-[0.08em] font-semibold text-gold-500">Working on</span>
                    <p className="text-sm text-white/85 whitespace-pre-line break-words">{profile.focus}</p>
                  </div>
                </div>
              )}

              {/* No profile yet (a player folder): sign up / log in claims these swings (Dec 3 2026) */}
              {!profile && (
                <section className="p-5 rounded-2xl bg-forest-850 border border-gold-500/25">
                  <h2 className="mb-1 text-[11px] uppercase tracking-[0.08em] font-semibold text-gold-500">Claim {selectedName}’s swings</h2>
                  <p className="mb-4 text-xs text-white/50">These swings have no golfer yet. Sign up or log in with sendaswing.com and they move into that account’s profile.</p>
                  {signBtn('Sign up or log in')}
                </section>
              )}

              {/* Editing: the form takes the top spot */}
              {profile && editing && (
                <section className="p-5 pb-4 rounded-2xl bg-forest-850 border border-gold-500/30">
                  <div className="mb-4 flex items-center gap-2">
                    <Pencil size={14} className="text-gold-500" />
                    <h2 className="text-[11px] uppercase tracking-[0.08em] font-semibold text-gold-500">Edit profile</h2>
                  </div>
                  <ProfileForm
                    key={`form:${profile.id}`}
                    initial={profile}
                    recordingNames={recordingNames}
                    onSaved={(p) => { openProfile(p.name); setEditing(false) }}
                    onDeleted={() => openProfile(null)}
                  />
                </section>
              )}

              {/* Their clubs, full width so a 14-club bag fits on one line.
                  Keys must differ from the form's: two siblings with one key left
                  old bag cards stacked when switching players (bug, Nov 30 2026). */}
              {profile && <BagEditor key={`bag:${profile.id}`} profile={profile} />}

              <div className="grid gap-4 grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] items-start">
                <div className="flex flex-col gap-4 min-w-0">
                  <Card title="Practice" icon={<CalendarDays size={14} className="text-gold-500" />}>
                    <PlayerStats days={days} name={selectedName} clientSince={profile?.clientSince} weeks={26} showDetails={false} />
                  </Card>
                  <ScorecardCard name={selectedName} profile={profile} />
                  <SwingsCard name={selectedName} />
                </div>
                <div className="flex flex-col gap-4 min-w-0">
                  {profile && !editing && <AboutCard profile={profile} firstDay={firstDay ?? undefined} onEdit={() => setEditing(true)} />}
                  {profile && !editing && <CoachNotesCard profile={profile} onEdit={() => setEditing(true)} />}
                  <PracticeFacts days={days} name={selectedName} />
                  {/* Online profile + leaderboards (v1.0.1, D25) */}
                  <OnlineProfileCard profile={profile} />
                  {profile && <EarlierNotes profile={profile} />}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/** The small practice facts (this week, usual day, biggest session, streak, angles) */
function PracticeFacts({ days, name }: { days: Parameters<typeof computeStats>[0]; name: string }) {
  const s = useMemo(() => computeStats(days, name), [days, name])
  if (!s.sessions) return null
  const rows: Array<[string, string]> = [
    ['This week', `${s.thisWeekSwings} swings · ${s.thisWeekSessions} sessions`],
    ...(s.busiestWeekday !== null ? [['Usually in on', `${WEEKDAYS[s.busiestWeekday]}s`] as [string, string]] : []),
    ...(s.bestDayKey ? [['Biggest session', `${s.bestDaySwings} swings · ${shortDate(s.bestDayKey)}`] as [string, string]] : []),
    ...(s.weekStreak > 1 ? [['Streak', `${s.weekStreak} weeks in a row`] as [string, string]] : []),
    ...((s.angles.FO > 0 || s.angles.DL > 0) ? [['Angles', `FO ${s.angles.FO} · DL ${s.angles.DL}`] as [string, string]] : [])
  ]
  return (
    <Card title="Habits" icon={<Crosshair size={14} className="text-gold-500" />}>
      <div className="flex flex-col">
        {rows.map(([k, v]) => (
          <div key={k} className="flex gap-3 text-xs py-1.5 border-t border-white/[0.06] first:border-t-0">
            <span className="text-white/45 w-28 shrink-0">{k}</span>
            <span className="text-white/80 min-w-0 break-words">{v}</span>
          </div>
        ))}
      </div>
    </Card>
  )
}
