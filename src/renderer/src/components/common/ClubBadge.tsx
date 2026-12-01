/**
 * Club badges (SendASwing Club Badges V4): a gold ring with the club's label,
 * drawn here from the outlined lettering in clubBadgePaths.ts so they stay
 * sharp at any size. The ring and ticks get thicker as the badge gets smaller
 * (the pack's 5-unit hairline disappears below ~64 px). Selected = filled
 * gold with dark lettering. No club ('' or NOCLUB) draws the pack's BLANK
 * badge: the ring with no lettering.
 */
import React from 'react'
import { BADGE_PATHS } from './clubBadgePaths'
import { clubLabel, clubName, getClub, NO_CLUB } from '../../../../shared/clubs'
import { cn } from '../../lib/utils/cn'

export const BADGE_GOLD = '#c9a15a'
export const BADGE_GREEN = '#1c2521'

export function ClubBadge({ club, size = 40, selected = false, dim = false, className, title }: {
  /** Club key (7i, 52deg, DR …) or an older broad tag (Iron) */
  club: string
  size?: number
  selected?: boolean
  dim?: boolean
  className?: string
  title?: string
}) {
  const def = getClub(club)
  const d = def ? BADGE_PATHS[def.key] : undefined
  // Stroke in badge units (1024 canvas) that is about 1.4 px on screen, never thinner than the pack's 5
  const stroke = Math.max(5, (1.4 * 1024) / size)
  const ink = selected ? BADGE_GREEN : BADGE_GOLD
  const blank = !club || club.toUpperCase() === NO_CLUB
  const text = blank ? '' : clubLabel(club)
  return (
    <svg
      viewBox="0 0 1024 1024"
      width={size}
      height={size}
      role="img"
      aria-label={blank ? 'No club' : clubName(club) || text}
      className={cn('shrink-0', dim && 'opacity-40', className)}
    >
      {title !== undefined ? <title>{title}</title> : <title>{blank ? 'No club' : clubName(club) || text}</title>}
      <circle cx="512" cy="512" r="380" fill={selected ? BADGE_GOLD : 'none'} stroke={BADGE_GOLD} strokeWidth={stroke} />
      {size >= 28 && (
        <path d="M512 98V120 M512 904V926 M98 512H120 M904 512H926" stroke={BADGE_GOLD} strokeWidth={stroke} fill="none" />
      )}
      <path d="M480 740H544" stroke={ink} strokeWidth={stroke} fill="none" />
      {blank ? null : d ? (
        <path d={d} fill={ink} />
      ) : (
        // Older broad tags (Iron, Wedge …) and anything unknown: plain text in the same style
        <text
          x="512" y="600" textAnchor="middle" fill={ink}
          fontFamily="Arial, Helvetica, sans-serif" fontWeight={700}
          fontSize={text.length <= 3 ? 330 : text.length <= 5 ? 230 : 170}
        >
          {text}
        </text>
      )}
    </svg>
  )
}

/** A badge you can click (bag editor, club pickers). */
export function ClubBadgeButton({ club, size = 40, selected, onClick, disabled, dot, title, className }: {
  club: string
  size?: number
  selected?: boolean
  onClick?: () => void
  disabled?: boolean
  /** Small green dot top-right (e.g. "this club's numbers are known") */
  dot?: boolean
  title?: string
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      title={title ?? clubName(club)}
      className={cn(
        'relative rounded-full transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/70',
        !disabled && 'hover:scale-105',
        disabled && 'opacity-40 cursor-not-allowed',
        className
      )}
    >
      <ClubBadge club={club} size={size} selected={selected} dim={!selected && disabled} />
      {dot && <span className="absolute top-0 right-0 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-surface-800" />}
    </button>
  )
}
