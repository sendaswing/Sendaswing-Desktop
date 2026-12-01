/**
 * The little star in the top-left corner of every swing thumbnail, and the
 * angle/club tags shown under a thumbnail next to its time.
 */
import React from 'react'
import { Star } from 'lucide-react'
import { cn } from '../../lib/utils/cn'
import { clubLabel, clubName } from '../../../../shared/clubs'
import { toggleFavoriteWithToast } from '../../store/swingDbStore'

export function FavoriteStar({
  filePath, favorite, size = 'sm', className
}: {
  filePath: string
  favorite: boolean
  size?: 'xs' | 'sm'
  className?: string
}) {
  const px = size === 'xs' ? 11 : 13
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); e.preventDefault(); void toggleFavoriteWithToast(filePath) }}
      onKeyDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      draggable={false}
      title={favorite ? 'Remove from favorites' : 'Add to favorites'}
      aria-label={favorite ? 'Remove from favorites' : 'Add to favorites'}
      aria-pressed={favorite}
      className={cn(
        'absolute top-1.5 left-1.5 z-10 flex items-center justify-center rounded-full bg-black/65 transition-colors',
        size === 'xs' ? 'w-5 h-5' : 'w-6 h-6',
        favorite ? 'text-amber-300' : 'text-white/55 hover:text-amber-200',
        className
      )}
    >
      <Star size={px} fill={favorite ? 'currentColor' : 'none'} />
    </button>
  )
}

/** "FO" "7i" chips for under a thumbnail (nothing for a missing value). */
export function AngleClubTags({ angles, club, className }: { angles: string[]; club?: string; className?: string }) {
  const list = angles.filter(Boolean)
  if (!list.length && !club) return null
  return (
    <span className={cn('flex items-center gap-1 shrink-0', className)}>
      {list.map((a) => (
        <span key={a} className="px-1.5 py-0.5 rounded bg-accent-500/85 text-black text-[10px] font-bold font-mono leading-none">{a}</span>
      ))}
      {club && <span className="px-1.5 py-0.5 rounded bg-white/10 text-white/75 text-[10px] leading-none" title={clubName(club)}>{clubLabel(club)}</span>}
    </span>
  )
}
