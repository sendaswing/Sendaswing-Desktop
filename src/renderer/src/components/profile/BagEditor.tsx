/**
 * The player's bag (Profile tab): pick the club badges they carry, any
 * number. Saved straight away to players.json (no Save button). Capture's
 * club popup and the Scorecard's club picker show these. Nov 30 2026 (D19).
 * New golfers start with DEFAULT_BAG; "Reset to default" puts it back. The
 * "Edit bag" link next to the club pickers opens this card (focusBag).
 */
import React, { useEffect, useRef, useState } from 'react'
import { ShoppingBag, ChevronDown, ChevronRight } from 'lucide-react'
import { CLUBS, CLUB_GROUPS, clubName, sortClubs } from '../../../../shared/clubs'
import { ClubBadgeButton } from '../common/ClubBadge'
import { usePlayerStore, DEFAULT_BAG, type PlayerProfile } from '../../store/playerStore'
import { cn } from '../../lib/utils/cn'

export function BagEditor({ profile }: { profile: PlayerProfile | undefined }) {
  const setBag = usePlayerStore((s) => s.setBag)
  // Always edit the latest saved copy (the form below keeps its own draft)
  const latest = usePlayerStore((s) => (profile ? s.players.find((p) => p.id === profile.id) : undefined)) ?? profile
  const focusBag = usePlayerStore((s) => s.focusBag)
  const [open, setOpen] = useState(() => !(profile?.bag.length) || usePlayerStore.getState().focusBag)
  const [error, setError] = useState<string | null>(null)
  const ref = useRef<HTMLElement>(null)

  // Came from an "Edit bag" link: open the editor and bring it into view
  useEffect(() => {
    if (!focusBag || !latest) return
    setOpen(true)
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    usePlayerStore.getState().clearFocusBag()
  }, [focusBag, latest])

  if (!latest) {
    return (
      <section className="p-4 rounded-2xl bg-forest-850 border border-white/[0.07]">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-gold-500 flex items-center gap-2"><ShoppingBag size={13} /> Bag</h3>
        <p className="mt-2 text-xs text-white/45">Create the profile below, then pick the clubs in this player’s bag.</p>
      </section>
    )
  }

  const bag = latest.bag
  const inBag = new Set(bag)
  const save = async (next: string[]) => {
    const ok = await setBag(latest.id, sortClubs([...new Set(next)]))
    setError(ok ? null : 'Couldn’t save the bag on this PC. Try again.')
  }
  // Read the bag at click time, so quick clicks don't undo each other
  const toggle = (club: string) => {
    const cur = usePlayerStore.getState().players.find((p) => p.id === latest.id)?.bag ?? bag
    void save(cur.includes(club) ? cur.filter((c) => c !== club) : [...cur, club])
  }
  const isDefault = bag.length === DEFAULT_BAG.length && DEFAULT_BAG.every((c) => inBag.has(c))

  return (
    <section ref={ref} className="p-4 rounded-2xl bg-forest-850 border border-white/[0.07] flex flex-col gap-3 scroll-mt-4">
      <div className="flex items-center gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-gold-500 flex items-center gap-2">
          <ShoppingBag size={13} /> Bag
        </h3>
        <span className="text-xs text-white/35">{bag.length} club{bag.length === 1 ? '' : 's'}</span>
        <div className="flex-1" />
        {open && !isDefault && (
          <button
            onClick={() => void save([...DEFAULT_BAG])}
            title="Driver, 3W, 3H, 4–9 irons, PW, GW, SW, LW, Putter"
            className="px-2 py-1 rounded text-[11px] text-white/40 hover:text-white hover:bg-white/5"
          >
            Reset to default bag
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
        // Exactly 14 badges per line (a full bag); a 15th club starts a second line
        <div className="grid grid-cols-[repeat(auto-fill,44px)] gap-2 max-w-[720px]">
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

/**
 * First-launch bag setup (Create your profile). Works on the form's draft
 * bag, nothing is saved until the profile is. Optional: a golfer who skips it
 * keeps DEFAULT_BAG (Brendan, Dec 1 2026).
 */
export function BagSetup({ bag, onChange }: { bag: string[]; onChange: (bag: string[]) => void }) {
  const [open, setOpen] = useState(false)
  const inBag = new Set(bag)
  const isDefault = bag.length === DEFAULT_BAG.length && DEFAULT_BAG.every((c) => inBag.has(c))
  const toggle = (club: string) =>
    onChange(sortClubs(inBag.has(club) ? bag.filter((c) => c !== club) : [...bag, club]))

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-gold-500 flex items-center gap-2">
          <ShoppingBag size={13} /> Your bag
        </h3>
        <span className="text-[11px] text-white/35">Optional · {bag.length} club{bag.length === 1 ? '' : 's'}</span>
        <div className="flex-1" />
        {!isDefault && (
          <button type="button" onClick={() => onChange([...DEFAULT_BAG])} className="px-2 py-1 rounded text-[11px] text-white/40 hover:text-white hover:bg-white/5">
            Reset to default bag
          </button>
        )}
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 text-xs text-white/70"
        >
          {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />} {open ? 'Done' : 'Change clubs'}
        </button>
      </div>
      <p className="-mt-1 text-[11px] text-white/40">
        {isDefault
          ? 'Starts with a standard bag. Change it to match the clubs you carry, now or later in your profile.'
          : 'These clubs show up when you tag swings and in the Scorecard.'}
      </p>
      {bag.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {bag.map((c) => (
            <ClubBadgeButton key={c} club={c} size={36} selected title={open ? `${clubName(c)}: click to take it out` : clubName(c)} onClick={open ? () => toggle(c) : undefined} />
          ))}
        </div>
      )}
      {open && (
        <div className="flex flex-col gap-3 pt-2 border-t border-white/5">
          <p className="text-[11px] text-white/35">Click a badge to add or remove it. Wedges can go in by name (PW, SW) or by loft (52°, 56°).</p>
          {CLUB_GROUPS.map((g) => (
            <div key={g}>
              <div className="text-[10px] uppercase tracking-wider text-white/35 mb-1.5">{g}</div>
              <div className="flex flex-wrap gap-1.5">
                {CLUBS.filter((c) => c.group === g).map((c) => (
                  <ClubBadgeButton key={c.key} club={c.key} size={34} selected={inBag.has(c.key)} onClick={() => toggle(c.key)} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
