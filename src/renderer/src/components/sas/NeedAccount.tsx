import React, { useState } from 'react'
import { Globe, Loader2, UserRound } from 'lucide-react'
import { usePlayerStore } from '../../store/playerStore'
import { connectToSite, linkProfile, signUpOrLogIn } from '../../lib/online/account'

/**
 * Lessons need a sendaswing.com account (that's who pays, and where the video comes back).
 * Guest, no golfer picked, or a profile that isn't linked yet → one button to fix it.
 */
export function NeedAccount() {
  const activePlayer = usePlayerStore((s) => s.activePlayer)
  const profile = usePlayerStore((s) => s.byName(activePlayer ?? null))
  const setActivePlayer = usePlayerStore((s) => s.setActivePlayer)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const go = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      if (profile) {
        const r = await connectToSite()
        if (r.account) {
          const l = await linkProfile(r.account, profile)
          if (l.error) setError(l.error)
        } else if (r.error) setError(r.error)
      } else {
        const r = await signUpOrLogIn()
        if (r.profile) setActivePlayer(r.profile.name)
        else if (r.error) setError(r.error)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="h-full flex items-center justify-center">
      <div className="max-w-md w-full p-6 rounded-2xl bg-forest-850 border border-gold-500/20 text-center flex flex-col items-center gap-3">
        <div className="w-12 h-12 rounded-full bg-gold-500/15 flex items-center justify-center">
          {profile ? <Globe size={22} className="text-gold-400" /> : <UserRound size={22} className="text-gold-400" />}
        </div>
        <h2 className="font-serif text-xl text-gold-300">
          {profile ? `Log ${profile.name} in to sendaswing.com` : 'Who’s getting the lesson?'}
        </h2>
        <p className="text-sm text-white/55 leading-relaxed">
          {profile
            ? 'Lessons are tied to your sendaswing.com account: that’s where you pay and where your video comes back.'
            : 'You’re hitting as Guest. Sign up or log in with sendaswing.com to send swings for a lesson.'}
        </p>
        <button
          onClick={() => void go()}
          disabled={busy}
          className="mt-1 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gold-500 text-forest-950 text-sm font-semibold hover:bg-gold-400 disabled:opacity-60"
        >
          {busy && <Loader2 size={15} className="animate-spin" />}
          {profile ? 'Log in with sendaswing.com' : 'Sign up or log in'}
        </button>
        {error && <p className="text-xs text-red-300">{error}</p>}
      </div>
    </div>
  )
}
