/**
 * Pick a club with badges. The trigger shows the current club's badge; the
 * popup shows the player's bag (their profile) and, on the second tab, every
 * club badge. Used by Capture (tag the next swing), the Scorecard, Import and
 * the swing editors. Nov 30 2026 (D19).
 *
 * No club picked = the blank badge. With `prompt` (Capture, Scorecard,
 * Import) it also says "Select Club" inside a small gold box until a club is
 * picked; picking one is never required (Brendan, Nov 30 2026).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ShoppingBag, X } from 'lucide-react'
import { CLUBS, CLUB_GROUPS, clubName, getClub } from '../../../../shared/clubs'
import { ClubBadge, ClubBadgeButton } from './ClubBadge'
import { usePlayerStore, NEW_PROFILE } from '../../store/playerStore'
import { useUiStore } from '../../store/uiStore'
import { cn } from '../../lib/utils/cn'

export interface ClubSelectProps {
  /** Club key, or '' for none */
  value: string
  onChange: (club: string) => void
  /** The player's bag (club keys). Empty = the popup opens on "All clubs". */
  bag: string[]
  /** Whose bag it is (for the heading and "Edit bag"); null = Guest */
  player?: string | null
  /** Offer "No club" (default true) */
  allowNone?: boolean
  disabled?: boolean
  /** Trigger badge size in px */
  size?: number
  /** Open the popup above the trigger (Capture's bottom bar); default: wherever there's room */
  up?: boolean
  /** Align the popup's right edge with the trigger */
  alignRight?: boolean
  /** Text next to the trigger badge */
  caption?: string
  /** Clubs with a green dot (e.g. numbers known) */
  dots?: Set<string>
  /** No club yet: say "Select Club" in a small gold box (Capture, Scorecard, Import) */
  prompt?: boolean
  /** Show an "Edit bag" link next to the picker that opens the player's bag on the Profile tab */
  bagLink?: boolean
  className?: string
}

export function ClubSelect({
  value, onChange, bag, player = null, allowNone = true, disabled, size = 32, up, alignRight, caption, dots, prompt = false, bagLink = false, className
}: ClubSelectProps) {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<'bag' | 'all'>('bag')
  const ref = useRef<HTMLDivElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  // The popup is placed against the window (fixed), so a narrow or scrolling panel can't cut it off
  const [pos, setPos] = useState<React.CSSProperties>({})
  const openProfile = usePlayerStore((s) => s.openProfile)
  const hasProfile = usePlayerStore((s) => !!player && s.players.some((p) => p.name.toLowerCase() === player.toLowerCase()))
  const setRoute = useUiStore((s) => s.setRoute)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey) }
  }, [open])

  const toggle = () => {
    if (disabled) return
    if (!open && btnRef.current) {
      const r = btnRef.current.getBoundingClientRect()
      const W = 352
      const left = Math.max(8, Math.min(window.innerWidth - W - 8, alignRight ? r.right - W : r.left))
      const spaceBelow = window.innerHeight - r.bottom
      const goUp = up ?? spaceBelow < 300
      const maxHeight = Math.max(200, Math.min(416, (goUp ? r.top : spaceBelow) - 16))
      setPos(goUp ? { left, bottom: window.innerHeight - r.top + 8, maxHeight } : { left, top: r.bottom + 8, maxHeight })
    }
    setTab(bag.length ? 'bag' : 'all')
    setOpen((o) => !o)
  }
  const pick = (club: string) => { onChange(club); setOpen(false) }
  /** The player's bag on the Profile tab (a folder with no profile yet opens "New player") */
  const editBag = () => {
    if (!player) return
    openProfile(hasProfile ? player : NEW_PROFILE, { bag: true })
    setRoute('profile')
    setOpen(false)
  }

  const groups = useMemo(() => CLUB_GROUPS.map((g) => ({ group: g, clubs: CLUBS.filter((c) => c.group === g).map((c) => c.key) })), [])
  const known = getClub(value)
  const asking = prompt && !value

  return (
    <div ref={ref} className={cn('relative inline-flex', className)} data-no-global-hotkeys>
      <button
        ref={btnRef}
        type="button"
        onClick={toggle}
        disabled={disabled}
        title={value ? `Club: ${clubName(value)} (click to change)` : 'Select a club (optional)'}
        className={cn(
          'flex items-center gap-2 transition-colors',
          asking
            ? 'rounded-lg border border-[#c9a15a]/70 bg-[#c9a15a]/[0.08] pl-1 pr-2.5 py-0.5'
            : 'rounded-full pr-2',
          !disabled && (asking ? 'hover:bg-[#c9a15a]/15' : 'hover:bg-white/5'),
          disabled && 'opacity-40 cursor-not-allowed'
        )}
      >
        {/* No club = the blank badge */}
        <ClubBadge club={value} size={size} selected={!!value} />
        {asking ? (
          <span className="text-xs font-semibold text-[#d9b56c] whitespace-nowrap">Select Club</span>
        ) : caption !== undefined && (
          <span className="text-xs text-white/60 whitespace-nowrap">{caption || (known ? clubName(value) : 'No club')}</span>
        )}
      </button>
      {bagLink && player && (
        <button
          type="button"
          onClick={editBag}
          title={`Change the clubs in ${player}’s bag (Profile tab)`}
          className="ml-1 flex items-center gap-1 px-2 py-1 rounded-md text-[11px] text-white/45 hover:text-white hover:bg-white/5 whitespace-nowrap"
        >
          <ShoppingBag size={12} /> Edit bag
        </button>
      )}

      {open && (
        <div
          style={pos}
          className="fixed z-[60] w-[22rem] flex flex-col rounded-lg border border-white/10 bg-surface-800 shadow-2xl"
        >
          <div className="flex items-center gap-1 px-2 pt-2">
            <button
              onClick={() => setTab('bag')}
              className={cn('px-2.5 py-1 rounded text-xs', tab === 'bag' ? 'bg-white/15 text-white' : 'text-white/45 hover:text-white/80')}
            >
              {player ? `${player}'s bag` : 'Bag'} ({bag.length})
            </button>
            <button
              onClick={() => setTab('all')}
              className={cn('px-2.5 py-1 rounded text-xs', tab === 'all' ? 'bg-white/15 text-white' : 'text-white/45 hover:text-white/80')}
            >
              All clubs
            </button>
            <div className="flex-1" />
            <button onClick={() => setOpen(false)} className="p-1 rounded text-white/40 hover:text-white hover:bg-white/10" title="Close">
              <X size={14} />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-3">
            {tab === 'bag' ? (
              bag.length ? (
                <div className="grid grid-cols-6 gap-2 justify-items-center">
                  {bag.map((c) => (
                    <ClubBadgeButton key={c} club={c} size={46} selected={c === value} dot={dots?.has(c)} onClick={() => pick(c)} />
                  ))}
                </div>
              ) : (
                <div className="text-xs text-white/50 space-y-2 py-2">
                  <p>{player ? `${player} has no clubs in their bag yet.` : 'Guest sessions have no bag.'} Pick from All clubs, or set up the bag on the Profile tab.</p>
                </div>
              )
            ) : (
              <div className="space-y-3">
                {groups.map(({ group, clubs }) => (
                  <div key={group}>
                    <div className="text-[10px] uppercase tracking-wider text-white/35 mb-1.5">{group}</div>
                    <div className="grid grid-cols-7 gap-1.5 justify-items-center">
                      {clubs.map((c) => (
                        <ClubBadgeButton key={c} club={c} size={38} selected={c === value} dot={dots?.has(c)} onClick={() => pick(c)} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 px-3 py-2 border-t border-white/5">
            {allowNone && (
              <button
                onClick={() => pick('')}
                className={cn('px-2.5 py-1 rounded text-xs', value ? 'bg-white/5 text-white/60 hover:text-white hover:bg-white/10' : 'bg-white/15 text-white')}
              >
                No club
              </button>
            )}
            <div className="flex-1" />
            {player && (
              <button
                onClick={editBag}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded text-xs text-white/60 hover:text-white hover:bg-white/10"
                title="Choose the clubs in this player's bag (Profile tab)"
              >
                <ShoppingBag size={12} /> Edit bag
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
