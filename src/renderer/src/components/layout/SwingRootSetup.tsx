import React, { useEffect, useState } from 'react'
import { Database, FolderOpen, Loader2 } from 'lucide-react'

const api = (): any => (window as any).electronAPI

/**
 * First launch (or any launch before a folder is chosen): pick where the
 * Swing Database lives. Everything the app records, imports or downloads from
 * the Pro Library is saved there, organized by player and date.
 */
export function SwingRootSetup() {
  const [status, setStatus] = useState<{ root: string; chosen: boolean; suggested: string } | null>(null)
  const [path, setPath] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api()?.swings?.rootStatus()
      .then((s: { root: string; chosen: boolean; suggested: string }) => { setStatus(s); setPath(s?.suggested ?? '') })
      .catch(() => setStatus(null))
  }, [])

  if (!status || status.chosen) return null

  const browse = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const root = await api().swings.chooseRoot()
      if (root) setPath(root)
    } finally { setBusy(false) }
  }

  const next = async (): Promise<void> => {
    if (!path.trim()) { setError('Choose a folder first.'); return }
    setBusy(true)
    setError(null)
    try {
      const root = await api().swings.setRoot(path.trim())
      if (!root) { setError('That folder couldn’t be used. Try another one.'); return }
      // Reload so every screen (Home's list, Library) reads the new folder.
      // The flag tells the next step (LaunchGate: create your profile) it's step 2 of 2.
      try { sessionStorage.setItem('sas-setup-step2', '1') } catch { /* ignore */ }
      window.location.reload()
    } finally { setBusy(false) }
  }

  return (
    <div data-no-global-hotkeys className="absolute inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="w-[560px] max-w-[92vw] rounded-xl border border-white/10 bg-surface-800 p-6 shadow-2xl">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-white/35 mb-2">Step 1 of 2</p>
        <div className="flex items-center gap-2 mb-1">
          <Database size={18} className="text-gold-400" />
          <h2 className="font-serif text-2xl font-semibold text-gold-300">Choose a folder for your swings</h2>
        </div>
        <p className="text-sm text-white/55 mb-4">
          Every swing you capture, import or download is saved here, in a folder for each player. Pick a drive with plenty of space.
        </p>

        <label className="block text-xs text-white/45 mb-1.5">Folder</label>
        <div className="flex gap-2">
          <input
            type="text"
            value={path}
            onChange={(e) => setPath(e.target.value)}
            spellCheck={false}
            className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-black/30 border border-white/10 focus:border-gold-500/60 outline-none text-sm text-white/85"
          />
          <button
            onClick={browse}
            disabled={busy}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/15 text-sm text-white/80 hover:text-white hover:border-white/30 disabled:opacity-50 shrink-0"
          >
            <FolderOpen size={15} /> Browse…
          </button>
        </div>
        <p className="text-[11px] text-white/35 mt-1.5">You can change this later in Settings.</p>

        <div className="flex justify-end mt-6">
          <button
            onClick={next}
            disabled={busy || !path.trim()}
            className="flex items-center gap-2 px-5 py-2 rounded-lg bg-accent-500 hover:bg-accent-400 text-black text-sm font-semibold disabled:opacity-50"
          >
            {busy && <Loader2 size={15} className="animate-spin" />} Next
          </button>
        </div>
        {error && <p className="mt-3 text-xs text-red-400">{error}</p>}
      </div>
    </div>
  )
}
