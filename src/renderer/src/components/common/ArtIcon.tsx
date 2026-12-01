/**
 * Draws one of the SendASwing art icons (artIcons.ts) in the current text
 * colour, using the picture as a mask. Colour it with Tailwind text classes,
 * e.g. <ArtIcon src={capture} size={48} className="text-accent-500" />.
 */
import React from 'react'
import { cn } from '../../lib/utils/cn'

export function ArtIcon({ src, size = 24, className }: { src: string; size?: number; className?: string }) {
  const mask = `url("${src}") center / contain no-repeat`
  return (
    <span
      aria-hidden="true"
      className={cn('inline-block shrink-0 bg-current', className)}
      style={{ width: size, height: size, WebkitMask: mask, mask }}
    />
  )
}
