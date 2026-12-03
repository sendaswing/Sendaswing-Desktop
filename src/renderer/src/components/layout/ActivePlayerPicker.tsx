import React, { useEffect } from 'react'
import { User, LogIn } from 'lucide-react'
import { usePlayerStore } from '../../store/playerStore'
import { cn } from '../../lib/utils/cn'
import { useLoginPicker } from './LoginPicker'

/**
 * "Who is this session for?" Captures and imports are saved into this player's
 * folder in the Swing Database (<Player>/<YYYY-MM-DD>/…); none = Guest.
 * Players come from the profiles on Home (players.json). It's the same
 * "active player" the Home player card shows.
 */
export function ActivePlayerPicker({ compact = false, className }: { compact?: boolean; className?: string }) {
  const players = usePlayerStore((s) => s.players)
  const loaded = usePlayerStore((s) => s.loaded)
  const load = usePlayerStore((s) => s.load)
  const activePlayer = usePlayerStore((s) => s.activePlayer)
  const setActivePlayer = usePlayerStore((s) => s.setActivePlayer)

  useEffect(() => { if (!loaded) void load() }, [loaded, load])

  const names = players.map((p) => p.name).sort((a, b) => a.localeCompare(b))
  // Keep a name that's active but has no profile (e.g. a folder from before profiles)
  if (activePlayer && !names.some((n) => n.toLowerCase() === activePlayer.toLowerCase())) names.unshift(activePlayer)

  return (
    <label
      className={cn('flex items-center gap-1.5 text-xs text-white/50', className)}
      title="Captures and imports are saved in this player's folder in the Swing Database. Add players on Home."
    >
      <User size={compact ? 12 : 13} className="text-white/40 shrink-0" />
      {!compact && <span className="shrink-0">Player</span>}
      <select
        value={activePlayer ?? ''}
        onChange={(e) => setActivePlayer(e.target.value || null)}
        className={cn(
          'max-w-[11rem] rounded px-2 py-1 text-xs outline-none cursor-pointer border',
          // No golfer: gold, like the club picker's "Select Club" (Dec 2 2026)
          activePlayer
            ? 'bg-white/5 hover:bg-white/10 border-white/10 text-white/85 focus:border-accent-500/60'
            : 'bg-gold-500/15 hover:bg-gold-500/25 border-gold-500/70 text-gold-300 focus:border-gold-400'
        )}
      >
        <option value="" className="bg-surface-800">Guest</option>
        {names.map((n) => (
          <option key={n} value={n} className="bg-surface-800">{n}</option>
        ))}
      </select>
      {!activePlayer && (
        <button
          type="button"
          onClick={(e) => { e.preventDefault(); useLoginPicker.getState().show() }}
          className="flex items-center gap-1 px-2 py-1 rounded bg-gold-500 text-[11px] font-semibold text-forest-950 hover:bg-gold-400 shrink-0"
        >
          <LogIn size={11} /> Log in
        </button>
      )}
    </label>
  )
}
