import React, { useEffect } from 'react'
import { User } from 'lucide-react'
import { usePlayerStore } from '../../store/playerStore'
import { cn } from '../../lib/utils/cn'
import { SignedInSwitcher } from './SignedInSwitcher'

/**
 * "Who is this session for?" Captures and imports are saved into this player's
 * folder in the Swing Database (<Player>/<YYYY-MM-DD>/…); none = Guest.
 * Dec 4 2026 (Brendan): one-click buttons for every golfer signed in on this
 * PC, Guest, and + to log someone else in (SignedInSwitcher). Same "active
 * player" as the Home header.
 */
export function ActivePlayerPicker({ compact = false, className }: { compact?: boolean; className?: string }) {
  const loaded = usePlayerStore((s) => s.loaded)
  const load = usePlayerStore((s) => s.load)

  useEffect(() => { if (!loaded) void load() }, [loaded, load])

  return (
    <div
      className={cn('flex items-center gap-1.5 text-xs text-white/50 min-w-0', className)}
      title="Captures and imports are saved in this golfer's folder in the Swing Database"
    >
      <User size={compact ? 12 : 13} className="text-white/40 shrink-0" />
      {!compact && <span className="shrink-0">Player</span>}
      <SignedInSwitcher size="sm" className="flex-nowrap overflow-x-auto" />
    </div>
  )
}
