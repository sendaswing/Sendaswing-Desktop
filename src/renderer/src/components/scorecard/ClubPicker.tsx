/**
 * The Scorecard's club for the next shots. Starts on the blank badge with
 * "Select Club" in a small gold box; picking a club is optional (Brendan,
 * Nov 30 2026). Shots with no club still get graded and teach the golfer's
 * overall pattern (the no-club pool, lib/scorecard/profile.ts).
 *
 * Full: the picker, then the player's bag as quick badges (a green dot = that
 * club's numbers are known; click the picked club again to go back to no
 * club). Compact (Capture widget): just the picker. Picking here also sets
 * Capture's club.
 */
import React, { useMemo } from 'react'
import { CALIBRATED_SHOTS, clubShotCount, type ClubAggs } from '../../lib/scorecard/profile'
import { clubName } from '../../../../shared/clubs'
import { ClubBadgeButton } from '../common/ClubBadge'
import { ClubSelect } from '../common/ClubSelect'

export function ClubPicker({ clubs, bag, player = null, value, onChange, learned, compact = false }: {
  /** Clubs to show as badges (the bag, or a starter set) */
  clubs: string[]
  /** The player's bag, for the popup (may be empty) */
  bag?: string[]
  player?: string | null
  value: string
  onChange: (club: string) => void
  learned?: ClubAggs
  compact?: boolean
}) {
  const known = useMemo(() => {
    const out = new Set<string>()
    if (learned) for (const c of Object.keys(learned)) if (clubShotCount(learned, c) >= CALIBRATED_SHOTS) out.add(c)
    return out
  }, [learned])

  const select = (
    <ClubSelect
      value={value}
      onChange={onChange}
      bag={bag ?? []}
      player={player}
      dots={known}
      size={compact ? 30 : 34}
      up={compact}
      alignRight={compact}
      caption=""
      prompt
      bagLink={!compact}
    />
  )
  if (compact) return select

  const status = (c: string): string => {
    const n = learned ? clubShotCount(learned, c) : 0
    const base = n >= CALIBRATED_SHOTS ? `${clubName(c)}: your numbers are known (${n} shots)` : n ? `${clubName(c)}: learning (${n} of ${CALIBRATED_SHOTS})` : clubName(c)
    return value === c ? `${base}. Click again for no club.` : base
  }

  return (
    <div data-no-global-hotkeys className="flex flex-wrap items-center gap-1.5">
      {select}
      <span className="w-px h-6 bg-white/10 mx-1" />
      {clubs.map((c) => (
        <ClubBadgeButton
          key={c}
          club={c}
          size={34}
          selected={value === c}
          dot={known.has(c) && value !== c}
          title={status(c)}
          onClick={() => onChange(value === c ? '' : c)}
        />
      ))}
    </div>
  )
}
