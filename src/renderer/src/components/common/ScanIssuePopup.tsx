import { useState } from 'react'
import { AlertTriangle, Info, RefreshCw, Settings as SettingsIcon, X } from 'lucide-react'
import { useLaunchMonitorStore, issueSig } from '../../store/launchMonitorStore'
import { useUiStore } from '../../store/uiStore'
import type { ScanIssue } from '../../../../shared/screenTiles'
import { cn } from '../../lib/utils/cn'

/**
 * Screen reading problem popup (Dec 1 2026). Floats at the top of the app
 * without blocking it (you can keep hitting). Shows what's wrong, which tiles
 * Sendaswing sees and which to add, and how. Closes by itself once main says
 * the problem is fixed (`scan:issue` null), e.g. after the tiles are changed.
 * "Hide" keeps that exact problem hidden until it changes or the app restarts.
 */
export function ScanIssuePopup() {
  const issue = useLaunchMonitorStore((s) => s.scanIssue)
  const dismissed = useLaunchMonitorStore((s) => s.scanDismissed)
  const [checking, setChecking] = useState(false)
  if (!issue || dismissed.includes(issueSig(issue))) return null
  const stop = issue.severity === 'stop'

  const checkAgain = async () => {
    setChecking(true)
    try {
      const r: { issue: ScanIssue | null; ok: boolean; error?: string; tiles: unknown[] } | undefined = await (window as any).electronAPI?.launchMonitor?.scanCheck()
      if (!r) return
      useLaunchMonitorStore.setState({ scanIssue: r.issue })
      if (r.ok && !r.issue) useUiStore.getState().showToast(`Sim screen OK — reading ${r.tiles.length} tiles`)
      else if (r.error) useUiStore.getState().showToast(`Check failed: ${r.error}`)
    } finally {
      setChecking(false)
    }
  }

  return (
    <div className="fixed top-12 left-1/2 -translate-x-1/2 z-[60] w-[520px] max-w-[92vw]" data-no-global-hotkeys>
      <div className={cn('rounded-xl border shadow-2xl backdrop-blur bg-forest-900/95 p-4 space-y-3', stop ? 'border-amber-400/60' : 'border-gold-500/40')}>
        <div className="flex items-start gap-3">
          {stop ? <AlertTriangle size={20} className="text-amber-300 shrink-0 mt-0.5" /> : <Info size={20} className="text-sky-300 shrink-0 mt-0.5" />}
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold text-white/95">{issue.title}</div>
            <div className="text-xs text-white/60 mt-0.5 leading-relaxed">{issue.message}</div>
          </div>
          <button onClick={() => useLaunchMonitorStore.getState().dismissScanIssue()} className="p-1 rounded hover:bg-white/10 text-white/40 hover:text-white/80" title="Hide">
            <X size={14} />
          </button>
        </div>

        {(issue.needed.length > 0 || issue.seeing.length > 0 || issue.odd.length > 0) && (
          <div className="grid grid-cols-2 gap-3 text-xs">
            {issue.needed.length > 0 && (
              <div>
                <div className={cn('mb-1 font-medium', stop ? 'text-amber-300/90' : 'text-sky-300/90')}>{stop ? 'Needs these tiles' : 'Add if you can'}</div>
                <div className="flex flex-wrap gap-1">
                  {issue.needed.map((n) => <span key={n} className={cn('px-1.5 py-0.5 rounded border', stop ? 'border-amber-400/40 text-amber-100' : 'border-sky-400/30 text-sky-100')}>{n}</span>)}
                </div>
              </div>
            )}
            {issue.seeing.length > 0 && (
              <div>
                <div className="mb-1 font-medium text-emerald-300/80">Seeing now</div>
                <div className="flex flex-wrap gap-1">
                  {issue.seeing.map((n) => <span key={n} className="px-1.5 py-0.5 rounded border border-emerald-400/25 text-emerald-100/80">{n}</span>)}
                </div>
              </div>
            )}
            {issue.odd.length > 0 && (
              <div className="col-span-2">
                <div className="mb-1 font-medium text-amber-300/90">Read wrong</div>
                <ul className="list-disc pl-5 text-white/70">{issue.odd.map((o) => <li key={o}>{o}</li>)}</ul>
              </div>
            )}
          </div>
        )}

        <ol className="list-decimal pl-5 text-xs text-white/75 space-y-1 leading-relaxed">
          {issue.steps.map((s) => <li key={s} className="break-words">{s}</li>)}
        </ol>

        <div className="flex items-center gap-2 pt-1">
          <button
            onClick={checkAgain}
            disabled={checking}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 text-xs text-amber-50 disabled:opacity-60"
          >
            <RefreshCw size={13} className={checking ? 'animate-spin' : ''} /> {checking ? 'Checking…' : 'Check again'}
          </button>
          <button
            onClick={() => useUiStore.getState().setRoute('settings')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-white/70"
          >
            <SettingsIcon size={13} /> Screen reading settings
          </button>
          <span className="flex-1" />
          <button onClick={() => useLaunchMonitorStore.getState().dismissScanIssue()} className="text-xs text-white/40 hover:text-white/70">
            {stop ? 'Hide for now' : 'Don\'t show again'}
          </button>
        </div>
      </div>
    </div>
  )
}
