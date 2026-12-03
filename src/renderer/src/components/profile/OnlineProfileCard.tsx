import React from 'react'
import { Globe, Trophy } from 'lucide-react'
import type { PlayerProfile } from '../../store/playerStore'

/**
 * Online profile — v1.0.1 PLACEHOLDER (Dec 3 2026, D25).
 *
 * Later: link this golfer to their sendaswing.com account, choose a public
 * name, and share rating / records / sim rounds so golfers on other PCs can
 * compete on leaderboards. Plan: docs/ONLINE-PROFILES.md; types: shared/online.ts.
 * For now it only explains what's coming; nothing is sent anywhere.
 */
export function OnlineProfileCard({ profile }: { profile?: PlayerProfile }) {
  const email = profile?.email?.trim() ?? ''
  return (
    <section className="p-4 rounded-xl bg-surface-800 border border-white/5 flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Globe size={16} className="text-gold-400" />
        <h3 className="text-sm font-medium text-white/85">Online profile</h3>
        <span className="ml-auto text-[10px] uppercase tracking-wider px-2 py-0.5 rounded bg-gold-500/10 text-gold-400">
          Coming soon
        </span>
      </div>
      <p className="text-xs text-white/50 leading-relaxed">
        One account for the app and sendaswing.com: sign up on either and you're signed up on both.
        Carry your rating and records between PCs and compete on leaderboards — highest rating, fastest ball speed, longest carry, most 100s, and Sim
        rounds. Your videos stay on this PC.
      </p>
      {!profile?.termsAcceptedAt && (
        <p className="text-xs text-amber-300/80">Agree to the Terms &amp; Conditions below to link this profile later.</p>
      )}
      <div className="flex items-center gap-2 text-xs text-white/40">
        <Trophy size={13} className="text-white/30" />
        {email && profile?.username
          ? <span>Leaderboards will show <span className="text-white/60">{profile.username}</span> · account <span className="text-white/60">{email}</span></span>
          : <span>Add a username and email below to link this profile later.</span>}
      </div>
    </section>
  )
}
