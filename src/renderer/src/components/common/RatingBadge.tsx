import { cn } from '../../lib/utils/cn'

/**
 * A golfer's all-time Scorecard rating as a medallion (Dec 2 2026): a gold-
 * tipped ring that fills with the rating (0–100), the number in the middle and
 * the tier name beside it. Provisional ratings (under 20 shots) get a dashed
 * ring. Used by the login list; reuse it anywhere a golfer's rating shows.
 *
 * TIERS are placeholders for Brendan to rename / re-cut (the rating replaces a
 * handicap, so these read like golf levels, highest first).
 */
export const TIERS: Array<{ min: number; name: string; color: string }> = [
  { min: 90, name: 'Tour', color: '#e3c27a' },       // bright gold
  { min: 80, name: 'Scratch', color: '#c9a15a' },    // antique gold
  { min: 70, name: 'Single digit', color: '#b8c4c0' }, // silver
  { min: 60, name: 'Club', color: '#7fb48f' },       // green
  { min: 0, name: 'Developing', color: '#6f8f82' }   // muted green
]

export function tierFor(rating: number | undefined): { name: string; color: string } | null {
  if (rating === undefined || !Number.isFinite(rating)) return null
  return TIERS.find((t) => rating >= t.min) ?? TIERS[TIERS.length - 1]
}

export function RatingBadge({ rating, provisional = false, size = 44, showTier = true, className }: {
  rating?: number
  provisional?: boolean
  size?: number
  showTier?: boolean
  className?: string
}) {
  const tier = tierFor(rating)
  const stroke = Math.max(3, Math.round(size / 11))
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const pct = tier ? Math.max(0, Math.min(100, rating!)) / 100 : 0
  return (
    <span className={cn('flex items-center gap-2.5 shrink-0', className)} title={tier ? `All-time rating ${rating!.toFixed(1)}${provisional ? ' (provisional: under 20 shots)' : ''}` : 'No Scorecard rating yet'}>
      <span className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="absolute inset-0 -rotate-90">
          <circle cx={size / 2} cy={size / 2} r={r} fill="#1c2521" stroke="rgba(255,255,255,0.08)" strokeWidth={stroke} />
          {tier && (
            <circle
              cx={size / 2} cy={size / 2} r={r} fill="none"
              stroke={tier.color} strokeWidth={stroke} strokeLinecap="round"
              strokeDasharray={provisional ? `${Math.max(2, c / 40)} ${Math.max(2, c / 40)}` : `${c * pct} ${c}`}
              opacity={provisional ? 0.7 : 1}
            />
          )}
        </svg>
        <span
          className="relative font-semibold tabular-nums leading-none"
          style={{ fontSize: Math.round(size * 0.34), color: tier ? tier.color : 'rgba(255,255,255,0.35)' }}
        >
          {tier ? Math.round(rating!) : '—'}
        </span>
      </span>
      {showTier && (
        <span className="flex flex-col leading-tight min-w-[5.5rem]">
          <span className="text-xs font-semibold" style={{ color: tier ? tier.color : 'rgba(255,255,255,0.4)' }}>
            {tier ? tier.name : 'No score yet'}
          </span>
          <span className="text-[10px] text-white/35">{tier ? (provisional ? 'Provisional' : 'All-time rating') : 'Hit a few shots'}</span>
        </span>
      )}
    </span>
  )
}
