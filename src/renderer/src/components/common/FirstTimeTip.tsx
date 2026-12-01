/**
 * Small first-time tip bubble (Dec 1 2026). Shows until "Got it" is clicked,
 * then never again on this PC (localStorage `sas-tip-<id>`, cleared by a user
 * data wipe). Put it inside a `relative` wrapper: it sits just above that
 * wrapper with an arrow pointing down at it.
 */
import React, { useState } from 'react'
import { Lightbulb } from 'lucide-react'
import { cn } from '../../lib/utils/cn'

const key = (id: string): string => `sas-tip-${id}`

function seen(id: string): boolean {
  try { return localStorage.getItem(key(id)) === '1' } catch { return true }
}

export function FirstTimeTip({ id, children, align = 'left', className }: {
  id: string
  children: React.ReactNode
  /** Which edge of the wrapper the bubble (and its arrow) lines up with. */
  align?: 'left' | 'right'
  className?: string
}) {
  const [hidden, setHidden] = useState(() => seen(id))
  if (hidden) return null
  const dismiss = (): void => {
    try { localStorage.setItem(key(id), '1') } catch { /* ignore */ }
    setHidden(true)
  }
  return (
    <div
      role="note"
      className={cn(
        'absolute bottom-full mb-2.5 z-40 w-[260px] rounded-lg border border-accent-500/40 bg-surface-900/95 shadow-xl p-3',
        align === 'left' ? 'left-0' : 'right-0',
        className
      )}
    >
      <div className="flex gap-2">
        <Lightbulb size={14} className="text-accent-400 shrink-0 mt-0.5" />
        <div className="text-[12px] leading-snug text-white/80">{children}</div>
      </div>
      <div className="flex justify-end mt-2">
        <button
          type="button"
          onClick={dismiss}
          className="px-2.5 py-1 rounded bg-accent-500 hover:bg-accent-400 text-black text-[11px] font-semibold"
        >
          Got it
        </button>
      </div>
      {/* Arrow pointing down at what the tip is about */}
      <span
        className={cn(
          'absolute -bottom-[7px] w-3 h-3 rotate-45 bg-surface-900 border-r border-b border-accent-500/40',
          align === 'left' ? 'left-5' : 'right-5'
        )}
      />
    </div>
  )
}
