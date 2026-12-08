import React, { useEffect, useState } from 'react'
import { cn } from '../../lib/utils/cn'
import { usePlayerStore, sameName } from '../../store/playerStore'
import { signUpOrLogIn, OFFLINE_NOTE } from '../../lib/online/account'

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
        'max-w-[94vw] max-h-[92vh] overflow-y-auto rounded-xl border border-white/10 bg-forest-850 p-6 shadow-2xl',
        wide ? 'w-[680px]' : 'w-[600px]'
      )}>
        {children}
      </div>
    </div>
  )
}

/**
 * First launch, after the Swing Database folder: sign up or log in with
 * sendaswing.com (Dec 3 2026: golfers are their sendaswing.com username), or
 * carry on as Guest (offline, or just trying it out).
 */
function FirstProfile({ onDone }: { onDone: () => void }) {
  const setActivePlayer = usePlayerStore((s) => s.setActivePlayer)
  const step2 = readFlag(STEP2_KEY)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [offline, setOffline] = useState(false)
  const go = async () => {
    setBusy(true); setError(null); setOffline(false)
    try {
      const r = await signUpOrLogIn()
      if (r.profile) { setActivePlayer(r.profile.name); onDone(); return }
      if (r.offline) setOffline(true)
      else if (r.error) setError(r.error)
    } finally { setBusy(false) }
  }
  return (
    <Overlay>
      {step2 && <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-gold-500 mb-2">Step 2 of 2</p>}
      <h2 className="font-serif text-2xl font-semibold text-gold-300">Create your account</h2>
      <p className="text-sm text-white/60 mt-2 mb-5">
        One free Sendaswing account for the app and sendaswing.com: a username, your email and a password.
        Your username is your name in the app and on leaderboards. Your swing videos stay on this PC.
      </p>
      <button
        onClick={() => void go()}
        disabled={busy}
        className="w-full h-11 rounded-lg bg-gold-500 text-forest-950 text-sm font-semibold hover:bg-gold-400 disabled:opacity-60"
      >
        {busy ? 'Finish in the sign-up window…' : 'Sign up or log in'}
      </button>
      {offline && <p className="mt-3 text-xs text-amber-300/90">{OFFLINE_NOTE}</p>}
      {error && <p className="mt-3 text-xs text-red-300">{error}</p>}
      <button onClick={() => { setActivePlayer(null); onDone() }} className="w-full mt-3 h-10 rounded-lg border border-white/15 text-sm text-white/65 hover:text-white hover:bg-white/5">
        Continue as Guest
      </button>
    </Overlay>
  )
}

/**
 * Who is this session for? Runs once per app launch, after the Swing Database
 * folder is chosen (SwingRootSetup):
 *  - no profiles yet → "Create your account" (sendaswing.com pop-up) or Guest
 *  - otherwise nothing is asked (Dec 4 2026, Brendan): the app opens as the one
 *    golfer set to "Open the app as me" on this PC (playerStore.keepActive), or
 *    as Guest. Golfers already signed in on this PC are one click away on Home
 *    and Capture; others log in from there.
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

  const ready = !done && rootChosen === true && loaded

  const finish = () => { writeFlag(CHECKED_KEY); setDone(true) }

  // Profiles exist: open as the "open as me" golfer, or Guest
  useEffect(() => {
    if (!ready || players.length === 0) return
    const st = usePlayerStore.getState()
    // Once: the old per-profile "Stay signed in" (the golfer it was on last) becomes "open as me"
    if (!st.signInMigrated) {
      const old = players.find((p) => sameName(p.name, activePlayer))
      if (old?.staySignedIn) st.setKeepActive(old.name)
      st.setSignInMigrated()
    }
    const keep = usePlayerStore.getState().keepActive
    const keepProfile = keep ? players.find((p) => sameName(p.name, keep)) : undefined
    st.setActivePlayer(keepProfile ? keepProfile.name : null)
    finish()
  }, [ready, players.length]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!ready || players.length > 0) return null
  return <FirstProfile onDone={finish} />
}
