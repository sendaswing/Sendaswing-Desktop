import React from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { cn } from '../../lib/utils/cn'
import { useHomeLayoutStore } from '../../store/homeLayoutStore'

/**
 * A collapsible panel in Home's right column. Collapsed, it shrinks to its
 * title bar with a one-line summary; the choice is remembered on this PC.
 */
export function Widget({
  id, icon: Icon, title, summary, children, action
}: {
  id: string
  icon: React.ComponentType<any>
  title: string
  /** Short status shown in the title bar (always visible, so it works collapsed). */
  summary?: React.ReactNode
  /** Small control on the right of the title bar (shown when expanded). */
  action?: React.ReactNode
  children: React.ReactNode
}) {
  const collapsed = useHomeLayoutStore((s) => !!s.collapsed[id])
  const toggle = useHomeLayoutStore((s) => s.toggle)

  return (
    <section
      id={`home-widget-${id}`}
      aria-label={title}
      className="rounded-2xl bg-forest-850 border border-white/[0.07] scroll-mt-4"
    >
      <div className="flex items-center gap-2 pl-4 pr-2 h-11">
        <button
          onClick={() => toggle(id)}
          aria-expanded={!collapsed}
          className="flex-1 min-w-0 flex items-center gap-2 text-left h-full"
        >
          <Icon size={15} className="text-gold-500 shrink-0" />
          <span className="text-[11px] uppercase tracking-[0.08em] font-semibold text-gold-500 truncate">{title}</span>
          {summary && <span className="flex-1 min-w-0 flex items-center justify-end gap-1.5 text-[11px] text-white/45 truncate">{summary}</span>}
        </button>
        {!collapsed && action}
        <button
          onClick={() => toggle(id)}
          title={collapsed ? 'Expand' : 'Minimize'}
          aria-label={collapsed ? `Expand ${title}` : `Minimize ${title}`}
          className="w-7 h-7 flex items-center justify-center rounded-md text-white/40 hover:text-white hover:bg-white/10 shrink-0"
        >
          {collapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
        </button>
      </div>
      <div className={cn('px-4 pb-4', collapsed && 'hidden')}>{children}</div>
    </section>
  )
}
