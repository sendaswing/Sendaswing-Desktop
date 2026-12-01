import React, { useEffect, useState } from 'react'
import { Database, FolderOpen, Check, Loader2 } from 'lucide-react'

const api = (): any => (window as any).electronAPI

/**
 * First launch (or any launch before a folder is chosen): pick where the
 * Swing Database lives. Everything the app records, imports or downloads from
 * the Pro Library is saved there, organized by player and date.
 */
export function SwingRootSetup() {
  const [status, setStatus] = useState<{ root: string; chosen: boolean; suggested: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api()?.swings?.rootStatus().then(setStatus).catch(() => setStatus(null))
  }, [])

  if (!status || status.chosen) return null

  const finish = (root: string | null): void => {
    // Reload so every screen (Home's list, Library) reads the new folder.
    // The flag tells the next step (LaunchGate: create your profile) it's step 2 of 2.
    if (root) {
      try { sessionStorage.setItem('sas-setup-step2', '1') } catch { /* ignore */ }
      window.location.reload()
    }
    else setError('That folder couldn’t be used. Try another one.')
  }

  const useSuggested = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try { finish(await api().swings.setRoot(status.suggested)) } finally { setBusy(false) }
  }

  const choose = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const root = await api().swings.chooseRoot()
      if (root) finish(root)
    } finally { setBusy(false) }
  }

  return (
    <div className="absolute inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="w-[560px] max-w-[92vw] rounded-xl border border-white/10 bg-surface-800 p-6 shadow-2xl">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-white/35 mb-2">Step 1 of 2</p>
        <div className="flex items-center gap-2 mb-1">
          <Database size={18} className="text-accent-400" />
          <h2 className="text-lg font-semibold text-white/90">Where should your Swing Database live?</h2>
        </div>
        <p className="text-sm text-white/55 mb-4">
          Every swing you capture, import or download from the Pro Library is saved here, organized so it makes sense in File Explorer too:
        </p>
        <pre className="mb-4 rounded-lg bg-black/40 border border-white/5 px-3 py-2.5 text-[12px] leading-relaxed text-white/60 font-mono overflow-x-auto">{`Swing Database\\
  John Smith\\
    2026-11-28\\
      DR-FO-01.mp4       (club-tagged swing)
      DR-DL-01.mp4
      7i-FO-01.mp4
      capture.FO.02.mp4  (no club picked)
      import.01.mp4
  Guest\\          (no player picked)
  Tour Library\\   (Pro Library downloads)
  swing-index.json`}</pre>
        <p className="text-xs text-white/40 mb-5">
          Pick a drive with plenty of space. Swing videos add up, roughly 10–40 MB each. You can change this later in Settings.
        </p>

        <div className="flex flex-col gap-2">
          <button
            onClick={useSuggested}
            disabled={busy}
            className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-accent-500 hover:bg-accent-400 text-black text-sm font-semibold disabled:opacity-50 text-left"
          >
            {busy ? <Loader2 size={15} className="animate-spin shrink-0" /> : <Check size={15} className="shrink-0" />}
            <span className="flex-1 min-w-0">
              Use the suggested folder
              <span className="block text-[11px] font-normal text-black/60 font-mono truncate">{status.suggested}</span>
            </span>
          </button>
          <button
            onClick={choose}
            disabled={busy}
            className="flex items-center gap-2 px-4 py-2.5 rounded-lg border border-white/15 text-sm text-white/80 hover:text-white hover:border-white/30 disabled:opacity-50"
          >
            <FolderOpen size={15} /> Choose a different folder…
          </button>
        </div>
        {error && <p className="mt-3 text-xs text-red-400">{error}</p>}
      </div>
    </div>
  )
}
