import React, { useEffect, useMemo, useState } from 'react'
import { UserPlus, User, ArrowLeft } from 'lucide-react'
import { cn } from '../../lib/utils/cn'
import { usePlayerStore, sameName, type PlayerProfile } from '../../store/playerStore'
import { ProfileForm, Toggle } from '../profile/ProfileForm'
import { Avatar } from '../profile/ProfileView'

const api = (): any => (window as any).electronAPI

/** Set once per app run (sessionStorage clears when the app closes), so reloads don't ask again. */
const CHECKED_KEY = 'sas-launch-checked'
const STEP2_KEY = 'sas-setup-step2'

function readFlag(k: string): boolean {
  try { return sessionStorage.getItem(k) === '1' } catch { return false }
}
function writeFlag(k: string): void {
  try { sessionStorage.setItem(k, '1') } catch { /* ignore */ }
}

function Overlay({ children, wide = false }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <div data-no-global-hotkeys className="absolute inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-sm p-6">
      <div className={cn(
        'max-w-[94vw] max-h-[92vh] overflow-y-auto rounded-xl border border-white/10 bg-surface-800 p-6 shadow-2xl',
        wide ? 'w-[680px]' : 'w-[600px]'
      )}>
        {children}
      </div>
    </div>
  )
}

/** First launch, after the Swing Database folder: a profile is required. */
function FirstProfile({ onDone }: { onDone: () => void }) {
  const setActivePlayer = usePlayerStore((s) => s.setActivePlayer)
  const step2 = readFlag(STEP2_KEY)
  return (
    <Overlay wide>
      {step2 && <p className="text-[11px] font-semibold uppercase tracking-wider text-white/35 mb-2">Step 2 of 2</p>}
      <h2 className="text-lg font-semibold text-white/90">Create your profile</h2>
      <p className="text-sm text-white/55 mt-1 mb-5">
        Swings you capture and import are saved under your name. Add more players any time in the Profile tab.
      </p>
      <ProfileForm
        initial={{ newName: '' }}
        recordingNames={[]}
        mode="setup"
        autoFocus
        submitLabel="Finish"
        onSaved={(p) => { setActivePlayer(p.name); onDone() }}
      />
    </Overlay>
  )
}

/** Each launch when the last player didn't choose "Stay signed in". Guest is allowed. */
function WhoIsHitting({ onDone }: { onDone: () => void }) {
  const players = usePlayerStore((s) => s.players)
  const activePlayer = usePlayerStore((s) => s.activePlayer)
  const setActivePlayer = usePlayerStore((s) => s.setActivePlayer)
  const upsert = usePlayerStore((s) => s.upsert)
  const [adding, setAdding] = useState(false)
  const [keep, setKeep] = useState(false)

  // Last player first, then A–Z
  const sorted = useMemo(() => {
    const list = [...players].sort((a, b) => a.name.localeCompare(b.name))
    const i = list.findIndex((p) => sameName(p.name, activePlayer))
    if (i > 0) list.unshift(list.splice(i, 1)[0])
    return list
  }, [players, activePlayer])

  const pick = async (p: PlayerProfile | null) => {
    if (p && keep && !p.staySignedIn) await upsert({ ...p, staySignedIn: true })
    setActivePlayer(p ? p.name : null)
    onDone()
  }

  if (adding) {
    return (
      <Overlay wide>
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
      </Overlay>
    )
  }

  const tile = 'flex flex-col items-center gap-2 w-[104px] p-3 rounded-xl hover:bg-white/5 transition-colors text-center'
  return (
    <Overlay>
      <h2 className="text-xl font-semibold text-white/90">Who's hitting today?</h2>
      <p className="text-sm text-white/50 mt-1 mb-5">Swings from this session are saved under the player you pick.</p>
      <div className="flex flex-wrap gap-1 -mx-2">
        {sorted.map((p) => (
          <button key={p.id} onClick={() => void pick(p)} className={tile}>
            <Avatar name={p.name} size={56} active={sameName(p.name, activePlayer)} />
            <span className="text-sm text-white/85 truncate w-full">{p.name}</span>
            {p.handicap && <span className="-mt-1.5 text-[11px] text-white/40">HCP {p.handicap}</span>}
          </button>
        ))}
        <button onClick={() => setAdding(true)} className={tile}>
          <span className="w-14 h-14 rounded-full border-2 border-dashed border-accent-500/50 text-accent-400 flex items-center justify-center"><UserPlus size={22} /></span>
          <span className="text-sm text-accent-400">New player</span>
        </button>
        <button onClick={() => void pick(null)} className={tile}>
          <span className="w-14 h-14 rounded-full border-2 border-dashed border-white/20 text-white/45 flex items-center justify-center"><User size={22} /></span>
          <span className="text-sm text-white/60">Guest</span>
        </button>
      </div>
      <label className="flex items-center gap-3 mt-5 pt-4 border-t border-white/5 cursor-pointer">
        <Toggle checked={keep} onChange={setKeep} label="Keep me signed in on this PC" />
        <span className="flex-1">
          <span className="block text-sm text-white/80">Keep me signed in on this PC</span>
          <span className="block text-[11px] text-white/40">Skips this screen next time. Turn it off any time in your profile.</span>
        </span>
      </label>
    </Overlay>
  )
}

/**
 * Who is this session for? Runs once per app launch, after the Swing Database
 * folder is chosen (SwingRootSetup):
 *  - no profiles yet       → "Create your profile" (required)
 *  - last player chose "Stay signed in" → straight in
 *  - otherwise              → "Who's hitting today?" (players, New, Guest)
 */
export function LaunchGate() {
  const loaded = usePlayerStore((s) => s.loaded)
  const players = usePlayerStore((s) => s.players)
  const activePlayer = usePlayerStore((s) => s.activePlayer)
  const [rootChosen, setRootChosen] = useState<boolean | null>(null)
  const [done, setDone] = useState(() => readFlag(CHECKED_KEY))

  useEffect(() => { if (!loaded) void usePlayerStore.getState().load() }, [loaded])
  useEffect(() => {
    const status = api()?.swings?.rootStatus?.()
    if (!status) { setRootChosen(true); return }
    status.then((s: any) => setRootChosen(!!s?.chosen)).catch(() => setRootChosen(true))
  }, [])

  const profile = players.find((p) => sameName(p.name, activePlayer))
  const signedIn = !!profile?.staySignedIn
  const ready = !done && rootChosen === true && loaded

  const finish = () => { writeFlag(CHECKED_KEY); setDone(true) }

  // Stayed signed in: nothing to ask this launch
  useEffect(() => {
    if (ready && players.length > 0 && signedIn) finish()
  }, [ready, players.length, signedIn])

  if (!ready || (players.length > 0 && signedIn)) return null
  if (players.length === 0) return <FirstProfile onDone={finish} />
  return <WhoIsHitting onDone={finish} />
}
