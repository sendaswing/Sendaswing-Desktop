/**
 * The player's bag (Profile tab): pick the club badges they carry, any
 * number. Saved straight away to players.json (no Save button). Capture's
 * club popup and the Scorecard's club picker show these. Nov 30 2026 (D19).
 */
import React, { useState } from 'react'
import { ShoppingBag, ChevronDown, ChevronRight } from 'lucide-react'
import { CLUBS, CLUB_GROUPS, clubName, sortClubs } from '../../../../shared/clubs'
import { ClubBadgeButton } from '../common/ClubBadge'
import { usePlayerStore, type PlayerProfile } from '../../store/playerStore'
import { cn } from '../../lib/utils/cn'

export function BagEditor({ profile }: { profile: PlayerProfile | undefined }) {
  const upsert = usePlayerStore((s) => s.upsert)
  // Always edit the latest saved copy (the form below keeps its own draft)
  const latest = usePlayerStore((s) => (profile ? s.players.find((p) => p.id === profile.id) : undefined)) ?? profile
  const [open, setOpen] = useState(() => !(profile?.bag.length))
  const [error, setError] = useState<string | null>(null)

  if (!latest) {
    return (
      <section className="p-4 rounded-xl bg-surface-800 border border-white/5">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-white/40 flex items-center gap-2"><ShoppingBag size={13} /> Bag</h3>
        <p className="mt-2 text-xs text-white/45">Create the profile below, then pick the clubs in this player’s bag.</p>
      </section>
    )
  }

  const bag = latest.bag
  const inBag = new Set(bag)
  const save = async (next: string[]) => {
    const ok = await upsert({ ...latest, bag: sortClubs([...new Set(next)]) })
    setError(ok ? null : 'Couldn’t save the bag on this PC. Try again.')
  }
  const toggle = (club: string) => void save(inBag.has(club) ? bag.filter((c) => c !== club) : [...bag, club])

  return (
    <section className="p-4 rounded-xl bg-surface-800 border border-white/5 flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-white/40 flex items-center gap-2">
          <ShoppingBag size={13} /> Bag
        </h3>
        <span className="text-xs text-white/35">{bag.length} club{bag.length === 1 ? '' : 's'}</span>
        <div className="flex-1" />
        {bag.length > 0 && open && (
          <button onClick={() => void save([])} className="px-2 py-1 rounded text-[11px] text-white/40 hover:text-red-300 hover:bg-white/5">
            Clear bag
          </button>
        )}
        <button
          onClick={() => setOpen((o) => !o)}
          className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 text-xs text-white/70"
        >
          {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />} {open ? 'Done' : 'Edit bag'}
        </button>
      </div>

      {/* What's in the bag, longest club first */}
      {bag.length ? (
        <div className="flex flex-wrap gap-2">
          {bag.map((c) => (
            <ClubBadgeButton
              key={c}
              club={c}
              size={44}
              selected
              title={open ? `${clubName(c)}: click to take it out` : clubName(c)}
              onClick={open ? () => toggle(c) : undefined}
            />
          ))}
        </div>
      ) : (
        <p className="text-xs text-white/45">
          No clubs yet. Pick the clubs this player carries; they show up when tagging swings on Capture and in the Scorecard.
        </p>
      )}

      {open && (
        <div className="flex flex-col gap-3 pt-2 border-t border-white/5">
          <p className="text-[11px] text-white/35">Click a badge to add or remove it. Any number of clubs. Wedges can go in by name (PW, SW) or by loft (52°, 56°).</p>
          {CLUB_GROUPS.map((g) => (
            <div key={g}>
              <div className="text-[10px] uppercase tracking-wider text-white/35 mb-1.5">{g}</div>
              <div className={cn('flex flex-wrap gap-1.5')}>
                {CLUBS.filter((c) => c.group === g).map((c) => (
                  <ClubBadgeButton key={c.key} club={c.key} size={40} selected={inBag.has(c.key)} onClick={() => toggle(c.key)} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      {error && <p className="text-xs text-red-400">{error}</p>}
    </section>
  )
}
