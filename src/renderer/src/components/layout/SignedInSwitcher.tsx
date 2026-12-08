/**
 * One-click golfer switch (Dec 4 2026, Brendan). Every golfer signed in on
 * this PC (playerStore.signedIn) as a button, plus Guest; click = that golfer
 * is now hitting, no sign-in again. "+" opens the log-in list for someone
 * new. Hover a golfer for × = sign them out on this PC.
 * Used in Home's header and Capture's footer.
 */
import React from 'react'
import { Plus, X, User } from 'lucide-react'
import { cn } from '../../lib/utils/cn'
import { usePlayerStore, sameName } from '../../store/playerStore'
import { Avatar } from '../profile/ProfileView'
import { useLoginPicker } from './LoginPicker'

export function SignedInSwitcher({ size = 'md', className }: { size?: 'sm' | 'md'; className?: string }) {
  const signedIn = usePlayerStore((s) => s.signedIn)
  const players = usePlayerStore((s) => s.players)
  const activePlayer = usePlayerStore((s) => s.activePlayer)
  const setActivePlayer = usePlayerStore((s) => s.setActivePlayer)
  const signOut = usePlayerStore((s) => s.signOut)
  const showLogin = useLoginPicker((s) => s.show)

  // Golfers whose profile still exists (a deleted profile drops off)
  const names = signedIn
    .map((n) => players.find((p) => sameName(p.name, n))?.name)
    .filter((n): n is string => !!n)
  const sm = size === 'sm'
  const av = sm ? 20 : 26
  const chip = cn('relative flex items-center gap-1.5 rounded-full border transition-colors shrink-0', sm ? 'h-7 pl-0.5 pr-2.5 text-[11px]' : 'h-9 pl-1 pr-3 text-xs')

  return (
    <div className={cn('flex items-center gap-1.5 flex-wrap', className)} role="group" aria-label="Switch golfer">
      {names.map((n) => {
        const on = sameName(n, activePlayer)
        return (
          <span key={n} className="relative group">
            <button
              onClick={() => setActivePlayer(n)}
              title={on ? `${n} is hitting now` : `Switch to ${n}`}
              className={cn(chip, on ? 'border-gold-500/60 bg-gold-500/15 text-gold-200 font-semibold' : 'border-white/10 bg-forest-950/60 text-white/65 hover:text-white hover:border-gold-500/40')}
            >
              <Avatar name={n} size={av} />
              <span className="max-w-[9rem] truncate">{n}</span>
            </button>
            <button
              onClick={() => signOut(n)}
              title={`Sign ${n} out on this PC`}
              className="absolute -top-1 -right-1 hidden group-hover:flex items-center justify-center w-4 h-4 rounded-full bg-forest-800 border border-white/20 text-white/60 hover:text-white"
            >
              <X size={9} />
            </button>
          </span>
        )
      })}
      <button
        onClick={() => setActivePlayer(null)}
        title="Hit as Guest (swings save to the Guest folder)"
        className={cn(chip, 'pl-2', !activePlayer ? 'border-gold-500/60 bg-gold-500/15 text-gold-200 font-semibold' : 'border-dashed border-white/15 text-white/50 hover:text-white')}
      >
        <User size={sm ? 12 : 14} /> Guest
      </button>
      <button
        onClick={showLogin}
        title="Log in another golfer"
        className={cn('flex items-center justify-center rounded-full border border-dashed border-gold-500/40 text-gold-400 hover:bg-gold-500/10 shrink-0', sm ? 'w-7 h-7' : 'w-9 h-9')}
      >
        <Plus size={sm ? 13 : 15} />
      </button>
    </div>
  )
}
