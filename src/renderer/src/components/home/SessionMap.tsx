import React, { useMemo } from 'react'
import { cn } from '../../lib/utils/cn'
import { dayKeyOf } from '../../lib/home/swings'
import { addDays, startOfWeek, type DayCount } from '../../lib/home/stats'

/**
 * GitHub-style practice calendar: one column per week (Monday on top), one
 * square per day, darker green = more swings. Click a day to jump to it.
 */
const ROW_LABELS = ['M', '', 'W', '', 'F', '', 'S']

const LEVEL_CLASS = [
  'bg-white/[0.05]',
  'bg-accent-500/25',
  'bg-accent-500/45',
  'bg-accent-500/70',
  'bg-accent-400'
]

function level(swings: number, max: number): number {
  if (swings <= 0 || max <= 0) return 0
  const r = swings / max
  return r > 0.75 ? 4 : r > 0.5 ? 3 : r > 0.25 ? 2 : 1
}

export function SessionMap({
  byDay, weeks = 18, onDayClick, compact = false
}: {
  byDay: Map<string, DayCount>
  weeks?: number
  onDayClick?: (dayKey: string) => void
  /** Smaller squares, no legend (player card). */
  compact?: boolean
}) {
  const today = new Date()
  const todayKey = dayKeyOf(today)

  const { columns, months, max } = useMemo(() => {
    const first = addDays(startOfWeek(today), -7 * (weeks - 1))
    type Cell = { key: string; date: Date; future: boolean }
    const columns: Cell[][] = []
    const months: Array<{ col: number; label: string }> = []
    let max = 0
    let lastMonth = -1
    for (let w = 0; w < weeks; w++) {
      const col: Cell[] = []
      for (let d = 0; d < 7; d++) {
        const date = addDays(first, w * 7 + d)
        const key = dayKeyOf(date)
        col.push({ key, date, future: key > todayKey })
        max = Math.max(max, byDay.get(key)?.swings ?? 0)
      }
      // Label a column when a new month starts inside it
      const firstOfMonth = col.find((c) => c.date.getDate() === 1)
      const nextStartsMonth = addDays(first, (w + 1) * 7 + 6).getDate() <= 7
      const m = (firstOfMonth ?? (w === 0 && !nextStartsMonth ? col[0] : null))?.date.getMonth()
      if (m !== undefined && m !== lastMonth) {
        months.push({ col: w, label: (firstOfMonth ?? col[0]).date.toLocaleDateString(undefined, { month: 'short' }) })
        lastMonth = m
      }
      columns.push(col)
    }
    return { columns, months, max }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byDay, weeks, todayKey])

  const gap = compact ? 'gap-[2px]' : 'gap-[3px]'

  return (
    <div className="flex flex-col gap-1.5">
      <div className={cn('grid items-end', gap)} style={{ gridTemplateColumns: `14px repeat(${weeks}, minmax(0, 1fr))` }}>
        {/* Month labels */}
        <span />
        {columns.map((_, w) => {
          const m = months.find((x) => x.col === w)
          return (
            <span key={w} className="relative h-3.5">
              {m && <span className="absolute left-0 bottom-0 text-[10px] leading-none text-white/40 whitespace-nowrap">{m.label}</span>}
            </span>
          )
        })}

        {/* Rows: weekday label + one square per week */}
        {ROW_LABELS.map((label, row) => (
          <React.Fragment key={row}>
            <span className="text-[9px] leading-none text-white/30 self-center">{label}</span>
            {columns.map((col) => {
              const cell = col[row]
              const count = byDay.get(cell.key)
              const swings = count?.swings ?? 0
              const lv = level(swings, max)
              const dateLabel = cell.date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
              if (cell.future) return <span key={cell.key} className="aspect-square" />
              return (
                <button
                  key={cell.key}
                  type="button"
                  disabled={!swings || !onDayClick}
                  onClick={() => onDayClick?.(cell.key)}
                  title={swings ? `${dateLabel} · ${swings} swing${swings === 1 ? '' : 's'}` : `${dateLabel} · no swings`}
                  className={cn(
                    'aspect-square rounded-[3px] transition-[outline] outline-offset-1 disabled:cursor-default',
                    LEVEL_CLASS[lv],
                    swings > 0 && onDayClick && 'hover:outline hover:outline-1 hover:outline-white/60',
                    cell.key === todayKey && 'ring-1 ring-white/50'
                  )}
                />
              )
            })}
          </React.Fragment>
        ))}
      </div>

      {!compact && (
        <div className="flex items-center justify-end gap-1 text-[10px] text-white/35">
          <span className="mr-1">Less</span>
          {LEVEL_CLASS.map((c, i) => <span key={i} className={cn('w-2.5 h-2.5 rounded-[2px]', c)} />)}
          <span className="ml-1">More</span>
        </div>
      )}
    </div>
  )
}
