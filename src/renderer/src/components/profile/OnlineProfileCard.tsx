import React, { useState } from 'react'
import { Globe, Link2, Unlink } from 'lucide-react'
import type { PlayerProfile } from '../../store/playerStore'
import { connectToSite, linkProfile, unlinkProfile } from '../../lib/online/account'

/**
 * Online profile (v1.0.1, D25): link this golfer to their sendaswing.com account
 * (one account for the site and the app). "Log in with sendaswing.com" opens a
 * small locked window on the site; the site's username + email then fill this
 * profile. Scores going up to leaderboards come next (shared/online.ts).
 */
export function OnlineProfileCard({ profile }: { profile?: PlayerProfile }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const linked = !!profile?.onlineAccountId

  const link = async () => {
    if (!profile) return
    setBusy(true)
    setError(null)
    try {
      const r = await connectToSite()
      if (r.account) {
        const l = await linkProfile(r.account, profile)
        if (l.error) setError(l.error)
      } else if (r.error) setError(r.error)
    } finally {
      setBusy(false)
    }
  }

  const unlink = async () => {
    if (!profile) return
    setBusy(true)
    try { await unlinkProfile(profile) } finally { setBusy(false) }
  }

  return (
    <section className="p-4 rounded-2xl bg-forest-850 border border-white/[0.07] flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Globe size={16} className="text-gold-400" />
        <h3 className="text-[11px] uppercase tracking-[0.08em] font-semibold text-gold-500">Online profile</h3>
        <span className={'ml-auto text-[10px] uppercase tracking-wider px-2 py-0.5 rounded ' + (linked ? 'bg-gold-500/15 text-gold-400' : 'bg-white/5 text-white/40')}>
          {linked ? 'Linked' : 'Not linked'}
        </span>
      </div>

      {linked ? (
        <>
          <p className="text-xs text-white/55 leading-relaxed">
            Linked to sendaswing.com as <span className="text-white/85 font-medium">{profile?.username}</span>
            {' '}· <span className="text-white/60">{profile?.email}</span>. Leaderboards show the username; videos stay on this PC.
          </p>
          <button onClick={() => void unlink()} disabled={busy}
            className="self-start flex items-center gap-1.5 px-3 py-1.5 rounded bg-white/5 hover:bg-white/10 text-xs text-white/60 hover:text-white/90 disabled:opacity-50">
            <Unlink size={13} /> Unlink this PC
          </button>
        </>
      ) : (
        <>
          <p className="text-xs text-white/50 leading-relaxed">
            Golfers are now their Sendaswing username. Sign up (or log in) once: this profile, its swing
            folder and Scorecard take the account’s username, and the rating can go on leaderboards. Videos stay on this PC.
          </p>
          <button onClick={() => void link()} disabled={busy || !profile}
            className="self-start flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gold-500 hover:bg-gold-400 text-xs font-semibold text-forest-950 disabled:opacity-50">
            <Link2 size={13} /> {busy ? 'Finish in the sign-up window…' : 'Sign up or log in'}
          </button>
        </>
      )}
      {error && <p className="text-xs text-red-300">{error}</p>}
    </section>
  )
}
