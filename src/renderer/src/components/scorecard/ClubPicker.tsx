/**
 * "What club are you hitting?" — every shot is tagged with the club picked
 * here, so each club learns its own numbers.
 */
import React from 'react'
import { cn } from '../../lib/utils/cn'
import { CALIBRATED_SHOTS, clubShotCount, type ClubAggs } from '../../lib/scorecard/profile'

export function ClubPicker({ clubs, value, onChange, learned, compact = false }: {
  clubs: string[]
  value: string
  onChange: (club: string) => void
  learned?: ClubAggs
  compact?: boolean
}) {
  if (compact) {
    return (
      <select
        data-no-global-hotkeys
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn('h-7 px-1.5 rounded bg-white/5 border text-xs outline-none', value ? 'border-white/10 text-white/85' : 'border-amber-400/50 text-amber-200')}
        title="Club for the next shots"
      >
        <option value="">Pick club…</option>
        {clubs.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
    )
  }
  return (
    <div data-no-global-hotkeys className="flex flex-wrap items-center gap-1.5">
      <span className={cn('text-xs mr-1', value ? 'text-white/45' : 'text-amber-300 font-semibold')}>
        {value ? 'Club' : 'What club are you hitting?'}
      </span>
      {clubs.map((c) => {
        const n = learned ? clubShotCount(learned, c) : 0
        const known = n >= CALIBRATED_SHOTS
        return (
          <button
            key={c}
            onClick={() => onChange(c)}
            aria-pressed={value === c}
            title={known ? `${c}: your numbers are known (${n} shots)` : n ? `${c}: learning (${n} of ${CALIBRATED_SHOTS})` : c}
            className={cn(
              'relative px-2.5 py-1 rounded-md text-xs transition-colors',
              value === c ? 'bg-accent-500 text-black font-semibold' : 'bg-white/5 text-white/60 hover:text-white hover:bg-white/10'
            )}
          >
            {c}
            {known && value !== c && <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-emerald-400" />}
          </button>
        )
      })}
    </div>
  )
}
