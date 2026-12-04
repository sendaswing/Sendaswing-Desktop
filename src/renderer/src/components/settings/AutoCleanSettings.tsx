import React, { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { cn } from '../../lib/utils/cn'

/**
 * Settings → Folders → Clean up old swings (v1.0.1, Dec 3 2026). OFF by default.
 * Main does the work (ipc/autoClean.ts): unfavorited swing videos older than
 * N days go to the Recycle Bin; favorites, Tour Library and Scorecard data stay.
 * Turning it on first shows how many videos would go, and asks to confirm.
 */

interface AutoClean {
  enabled: boolean
  days: number
  lastRun?: { at: string; moved: number; freedBytes: number; skipped: number }
}

const DAY_CHOICES = [14, 30, 60, 90]
const api = () => (window as any).electronAPI?.autoClean

function size(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`
  return `${Math.max(1, Math.round(bytes / 1e6))} MB`
}

export function AutoCleanSettings() {
  const [s, setS] = useState<AutoClean | null>(null)
  // Shown before turning on: what would go right now
  const [confirm, setConfirm] = useState<{ count: number; bytes: number } | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => { api()?.get?.().then((v: AutoClean) => setS(v)).catch(() => {}) }, [])

  if (!s) return null

  const set = async (patch: Partial<AutoClean>) => {
    const next: AutoClean | undefined = await api()?.set?.(patch)
    if (next) setS(next)
  }

  const askToTurnOn = async (days = s.days) => {
    setBusy(true)
    try { setConfirm((await api()?.preview?.(days)) ?? { count: 0, bytes: 0 }) } finally { setBusy(false) }
  }

  const turnOn = async () => {
    setBusy(true)
    try {
      await set({ enabled: true })
      await api()?.runNow?.()
      setS((await api()?.get?.()) ?? s)
    } finally {
      setBusy(false)
      setConfirm(null)
    }
  }

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-sm font-medium text-white/60 mb-1">Clean up old swings</h2>
        <p className="text-xs text-white/30">
          Move swing videos older than the days below to the Recycle Bin, unless they're starred ★.
          Tour Library swings and all Scorecard numbers are always kept. Off unless you turn it on.
        </p>
      </div>

      <div className="flex items-center gap-3 flex-wrap">
        <button
          onClick={() => (s.enabled ? void set({ enabled: false }) : void askToTurnOn())}
          disabled={busy}
          className={cn(
            'px-3 py-1.5 rounded text-xs transition-colors disabled:opacity-50',
            s.enabled ? 'bg-red-500/20 text-red-300 hover:bg-red-500/30' : 'bg-white/5 text-white/60 hover:bg-white/10 hover:text-white/90'
          )}
        >
          {s.enabled ? 'On — turn off' : 'Turn on…'}
        </button>
        <span className="text-xs text-white/40">Older than</span>
        {DAY_CHOICES.map((d) => (
          <button
            key={d}
            onClick={() => { void set({ days: d }); if (confirm) void askToTurnOn(d) }}
            className={cn(
              'px-2.5 py-1 rounded text-xs transition-colors',
              s.days === d ? 'bg-accent-500/25 text-white/90' : 'bg-white/5 text-white/50 hover:bg-white/10 hover:text-white/80'
            )}
          >
            {d} days
          </button>
        ))}
      </div>

      {confirm && !s.enabled && (
        <div className="p-3 rounded-lg border border-red-500/30 bg-red-500/10 flex flex-col gap-2">
          <div className="flex items-center gap-2 text-xs text-red-200">
            <Trash2 size={14} />
            {confirm.count === 0
              ? `Nothing is older than ${s.days} days right now. Old swings will be cleaned from now on, once a day.`
              : `${confirm.count} video${confirm.count === 1 ? '' : 's'} (${size(confirm.bytes)}) older than ${s.days} days and not starred will go to the Recycle Bin now, then once a day.`}
          </div>
          <div className="flex gap-2">
            <button onClick={() => void turnOn()} disabled={busy}
              className="px-3 py-1.5 rounded bg-red-500/30 hover:bg-red-500/40 text-xs text-white disabled:opacity-50">
              Turn on
            </button>
            <button onClick={() => setConfirm(null)}
              className="px-3 py-1.5 rounded bg-white/5 hover:bg-white/10 text-xs text-white/60">
              Cancel
            </button>
          </div>
        </div>
      )}

      {s.lastRun && (
        <p className="text-[11px] text-white/30">
          Last clean {new Date(s.lastRun.at).toLocaleDateString()}: {s.lastRun.moved} video{s.lastRun.moved === 1 ? '' : 's'} moved
          {s.lastRun.moved ? ` (${size(s.lastRun.freedBytes)})` : ''}
          {s.lastRun.skipped ? ` · ${s.lastRun.skipped} skipped (in use or no Recycle Bin on that drive) — tried again next time` : ''}
        </p>
      )}
    </section>
  )
}
