/**
 * Page title in the SendASwing art look (Dec 4 2026): forest card, gold
 * kicker + serif gold title, the trajectory-arc banner (art #84; Home, Profile and
 * the Scorecard have their own art since Dec 8 2026) fading in on the right. Used by Library and Settings.
 */
import React from 'react'
import { banner } from '../scorecard/scorecardArt'
import { cn } from '../../lib/utils/cn'

export function PageHeader({ kicker, title, sub, right, className }: {
  kicker?: string
  title: string
  sub?: string
  right?: React.ReactNode
  className?: string
}) {
  return (
    <header
      className={cn('relative overflow-hidden rounded-2xl border border-gold-500/20 bg-forest-900 shrink-0', className)}
      style={{ backgroundImage: `url(${banner})`, backgroundRepeat: 'no-repeat', backgroundPosition: 'right -40px center', backgroundSize: 'auto 160%' }}
    >
      <div className="absolute inset-0 bg-gradient-to-r from-forest-950 via-forest-950/90 to-forest-950/25" />
      <div className="relative flex items-center gap-4 px-5 py-3.5">
        <div className="min-w-0 flex-1">
          {kicker && <span className="block text-[10px] uppercase tracking-[0.1em] font-semibold text-gold-500">{kicker}</span>}
          <h1 className="font-serif text-2xl font-semibold text-gold-300 leading-tight truncate">{title}</h1>
          {sub && <p className="text-xs text-white/45 mt-0.5 truncate">{sub}</p>}
        </div>
        {right}
      </div>
    </header>
  )
}
