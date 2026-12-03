import React, { useEffect, useState } from 'react'
import { cn } from '../../lib/utils/cn'
import { usePlayerStore, sameName } from '../../store/playerStore'
import { ProfileForm } from '../profile/ProfileForm'
import { LoginPicker } from './LoginPicker'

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

/**
 * Who is this session for? Runs once per app launch, after the Swing Database
 * folder is chosen (SwingRootSetup):
 *  - no profiles yet       → "Create your profile" (required)
 *  - last player chose "Stay signed in" → straight in
 *  - otherwise              → the login list (LoginPicker: golfers + ratings, New, Guest)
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
  return <LoginPicker onDone={finish} launch />
}
