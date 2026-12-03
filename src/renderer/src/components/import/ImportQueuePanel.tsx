import React, { useEffect } from 'react'
import { Loader2, Check, X, AlertCircle } from 'lucide-react'
import { useImportQueueStore } from '../../store/importQueueStore'
import { cn } from '../../lib/utils/cn'

/**
 * Bottom-right progress card for Quick Import. Visible on every screen while
 * videos convert; hides itself a few seconds after a clean finish.
 */
export function ImportQueuePanel() {
  const jobs = useImportQueueStore((s) => s.jobs)
  const running = useImportQueueStore((s) => s.running)
  const cancelAll = useImportQueueStore((s) => s.cancelAll)
  const clear = useImportQueueStore((s) => s.clear)

  const failed = jobs.filter((j) => j.status === 'error')
  const counted = jobs.filter((j) => j.status !== 'cancelled')
  const current = jobs.find((j) => j.status === 'converting')
  const position = current ? counted.indexOf(current) + 1 : counted.length

  // Clean finish: tidy away after a moment. Errors stay until closed.
  useEffect(() => {
    if (running || jobs.length === 0 || failed.length > 0) return
    const t = setTimeout(clear, 4000)
    return () => clearTimeout(t)
  }, [running, jobs.length, failed.length, clear])

  if (jobs.length === 0) return null

  const done = jobs.filter((j) => j.status === 'done').length
  // Whose folder: one name in the header, or per row when the batch is mixed
  const who = (p: string | null): string => p ?? 'Guest'
  const owners = Array.from(new Set(counted.map((j) => who(j.player))))
  const mixed = owners.length > 1
  const pct = current ? Math.round(current.pct * 100) : 100

  return (
    <div className="absolute bottom-4 right-4 z-50 w-80 rounded-lg border border-white/10 bg-surface-800/95 shadow-xl backdrop-blur">
      <div className="flex items-center gap-2 px-3 pt-2.5 pb-1.5">
        {running
          ? <Loader2 size={14} className="animate-spin text-accent-400 shrink-0" />
          : failed.length > 0
            ? <AlertCircle size={14} className="text-red-400 shrink-0" />
            : <Check size={14} className="text-accent-400 shrink-0" />}
        <span className="flex-1 text-xs font-medium text-white/85">
          {running
            ? counted.length > 1 ? `Importing ${position} of ${counted.length}` : 'Importing'
            : `Imported ${done} of ${counted.length}`}
          {!mixed && owners[0] && <span className="text-white/45 font-normal"> → {owners[0]}</span>}
        </span>
        {running ? (
          <button onClick={cancelAll} className="px-2 py-0.5 rounded text-[11px] text-white/50 hover:text-white hover:bg-white/10">
            Cancel
          </button>
        ) : (
          <button onClick={clear} title="Close" className="p-1 rounded text-white/40 hover:text-white hover:bg-white/10">
            <X size={12} />
          </button>
        )}
      </div>

      {current && (
        <div className="px-3 pb-2.5">
          <div className="flex items-baseline gap-2 text-[11px] text-white/50">
            <span className="flex-1 truncate" title={current.name}>{current.name}</span>
            <span className="tabular-nums">{pct}%</span>
          </div>
          <div className="mt-1 h-1.5 rounded bg-white/10 overflow-hidden">
            <div className="h-full bg-accent-500 transition-[width] duration-150" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1 text-[10px] text-white/30">Converting to the studio format for instant scrubbing</p>
        </div>
      )}

      {counted.length > 1 && (
        <ul className="max-h-32 overflow-y-auto border-t border-white/5 px-3 py-1.5 space-y-0.5">
          {counted.map((j) => (
            <li key={j.key} className="flex items-center gap-2 text-[11px]">
              <span className={cn('w-3 shrink-0 text-center',
                j.status === 'done' ? 'text-accent-400' : j.status === 'error' ? 'text-red-400' : 'text-white/30')}>
                {j.status === 'done' ? '✓' : j.status === 'error' ? '!' : j.status === 'converting' ? '›' : '·'}
              </span>
              <span className={cn('flex-1 truncate', j.status === 'converting' ? 'text-white/80' : 'text-white/45')} title={j.error ?? j.name}>
                {j.name}
              </span>
              {mixed && <span className="shrink-0 max-w-[6rem] truncate text-white/40">→ {who(j.player)}</span>}
            </li>
          ))}
        </ul>
      )}

      {!running && failed.length > 0 && (
        <div className="border-t border-white/5 px-3 py-2 space-y-1">
          {failed.map((j) => (
            <p key={j.key} className="text-[11px] text-red-300/90 break-words">
              <span className="text-white/60">{j.name}:</span> {(j.error ?? '').split('\n')[0]}
            </p>
          ))}
        </div>
      )}
    </div>
  )
}
