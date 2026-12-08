import React, { useEffect, useState } from 'react'
import { FolderOpen, FolderInput, CheckCircle, Keyboard, MonitorPlay, Camera, RotateCw, Home, ChevronDown, ChevronRight, Info, FileText, Copy } from 'lucide-react'
import { useSettingsStore } from '../../store/settingsStore'
import { keyLabel } from '../../hooks/useGlobalHotkeys'
import { cn } from '../../lib/utils/cn'
import { PageHeader } from '../common/PageHeader'
import { ArtIcon } from '../common/ArtIcon'
import { importFolder, importScan } from '../common/artIcons'
import { LaunchMonitorSettings } from './LaunchMonitorSettings'
import { AutoCleanSettings } from './AutoCleanSettings'

/** Keys Analyze already uses — binding a hotkey to one of these would break playback controls. */
const RESERVED_KEYS = new Set([' ', 'ArrowLeft', 'ArrowRight', ',', '.', 'j', 'k', 'l', 'Escape'])
const REPLAY_SPEEDS = [0.1, 0.25, 0.5, 1]
const UI_SCALES: Array<[number, string]> = [[0.8, '80%'], [0.9, '90%'], [1, 'Auto'], [1.1, '110%'], [1.25, '125%'], [1.5, '150%']]

/**
 * Interface size (Dec 3 2026). The app already sizes itself to the screen it's
 * on (main/windowFit.ts: 1080p = 100%, 4K = 200%); this makes it smaller or
 * bigger than that, on every screen.
 */
function InterfaceSize() {
  const api = (window as any).electronAPI?.uiScale
  const [info, setInfo] = useState<{ scale: number; auto: number; zoom: number } | null>(null)
  useEffect(() => { void api?.get().then(setInfo) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  if (!api) return null
  const pick = async (v: number): Promise<void> => setInfo(await api.set(v))
  return (
    <div>
      <h2 className="text-sm font-medium text-white/60 mb-1">Interface size</h2>
      <p className="text-xs text-white/30 mb-3">
        Sendaswing sizes itself to the screen it's on{info ? ` (this screen: ${Math.round(info.auto * 100)}%)` : ''} and
        re-sizes when you drag it to another screen. Make everything smaller or bigger here.
      </p>
      <div className="flex gap-1 bg-black/30 border border-white/10 rounded-lg px-3 py-2">
        {UI_SCALES.map(([v, label]) => (
          <button
            key={v}
            onClick={() => void pick(v)}
            className={cn(
              'px-3 py-1.5 rounded text-xs transition-colors',
              info && Math.abs(info.scale - v) < 0.01 ? 'bg-gold-500/25 text-white/90' : 'bg-white/5 text-white/50 hover:bg-white/10 hover:text-white/80'
            )}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}

function HotkeyButton({ value, other, onChange }: { value: string; other: string; onChange: (k: string) => void }) {
  const [listening, setListening] = useState(false)
  const [error, setError] = useState<string | null>(null)

  return (
    <div className="flex items-center gap-2 shrink-0">
      {error && <span className="text-xs text-amber-400/80">{error}</span>}
      <button
        data-hotkey-capture
        onClick={() => { setListening(true); setError(null) }}
        onBlur={() => setListening(false)}
        onKeyDown={(e) => {
          if (!listening) return
          e.preventDefault()
          e.stopPropagation()
          if (e.key === 'Escape') { setListening(false); return }
          if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return
          const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
          if (RESERVED_KEYS.has(key)) { setError(`${keyLabel(key)} is used by playback`); return }
          if (other && key.toLowerCase() === other.toLowerCase()) { setError('Already used by the other hotkey'); return }
          onChange(key)
          setListening(false)
          setError(null)
        }}
        className={cn(
          'min-w-[84px] px-2 py-1 rounded border text-xs font-mono transition-colors',
          listening ? 'border-gold-500/70 bg-gold-500/10 text-gold-400' : 'border-white/10 bg-black/30 text-white/80 hover:border-white/25'
        )}
      >
        {listening ? 'Press a key…' : keyLabel(value)}
      </button>
    </div>
  )
}

function NumericInput({ value, min, max, step = 1, onChange }: { value: number; min: number; max: number; step?: number; onChange: (n: number) => void }) {
  return (
    <input
      type="number"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => {
        const n = Math.max(min, Math.min(max, Number(e.target.value)))
        if (!isNaN(n)) onChange(n)
      }}
      className="w-16 bg-black/30 border border-white/10 rounded px-2 py-1 text-xs text-white/80 font-mono text-right outline-none focus:border-gold-500/50"
    />
  )
}

/** Which Settings categories are open, remembered on this PC. All closed at first. */
const OPEN_KEY = 'sas-settings-open'
function readOpen(): string[] {
  try { const v = JSON.parse(localStorage.getItem(OPEN_KEY) ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] }
}

/** One fold-open Settings category (Dec 1 2026): title + one-line summary, sections inside. */
/** Settings → About & help (Dec 2 2026): which build this is, the log, and a copyable summary for bug reports. */
function AboutPanel() {
  const [info, setInfo] = useState<Record<string, string> | null>(null)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    Promise.resolve((window as any).electronAPI?.appInfo?.get?.()).then((i) => setInfo(i ?? null)).catch(() => {})
  }, [])
  const rows: Array<[string, string]> = info ? [
    ['Version', info.version],
    ['Build', info.build],
    ['Running as', info.packaged],
    ['Windows', info.os],
    ['Processor', info.cpu],
    ['Memory', info.memory],
    ['Swing Database', info.swingDatabase || 'not chosen'],
    ['Log file', info.logFile]
  ] : []
  const copy = async (): Promise<void> => {
    const text = ['SaS Desktop diagnostics', ...rows.map(([k, v]) => `${k}: ${v}`), `Electron ${info?.electron} · Chrome ${info?.chrome}`, `Copied ${new Date().toLocaleString()}`].join('\n')
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* ignore */ }
  }
  const btn = 'flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 text-xs text-white/75 hover:text-white hover:bg-white/5'
  return (
    <div className="flex flex-col gap-3">
      <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1 text-xs">
        {rows.map(([k, v]) => (
          <React.Fragment key={k}>
            <dt className="text-white/40">{k}</dt>
            <dd className="text-white/80 break-all select-text">{v}</dd>
          </React.Fragment>
        ))}
      </dl>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => void (window as any).electronAPI?.appInfo?.openLogs?.()} className={btn}>
          <FileText size={13} /> Open log folder
        </button>
        <button onClick={() => void copy()} disabled={!info} className={btn}>
          <Copy size={13} /> {copied ? 'Copied' : 'Copy diagnostics'}
        </button>
      </div>
      <p className="text-[11px] text-white/40">Reporting a problem? Send the copied diagnostics and the main.log file from the log folder. They hold no golfer details.</p>
    </div>
  )
}

function Category({ id, title, icon, summary, children }: {
  id: string
  title: string
  icon: React.ReactNode
  summary: string
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(() => readOpen().includes(id))
  const toggle = (): void => {
    const next = !open
    setOpen(next)
    try {
      const list = readOpen().filter((x) => x !== id)
      localStorage.setItem(OPEN_KEY, JSON.stringify(next ? [...list, id] : list))
    } catch { /* ignore */ }
  }
  return (
    <div className={cn('rounded-xl border transition-colors', open ? 'border-gold-500/25 bg-forest-900/70' : 'border-white/5 bg-forest-900/30 hover:border-gold-500/20')}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="w-full flex items-center gap-3 px-4 py-3 text-left"
      >
        <span className={cn('shrink-0', open ? 'text-gold-400' : 'text-gold-500/60')}>{icon}</span>
        <span className="flex-1 min-w-0">
          <span className={cn('block text-sm font-medium', open ? 'text-gold-200' : 'text-white/80')}>{title}</span>
          {!open && <span className="block text-[11px] text-white/35 truncate">{summary}</span>}
        </span>
        {open ? <ChevronDown size={16} className="text-white/40 shrink-0" /> : <ChevronRight size={16} className="text-white/40 shrink-0" />}
      </button>
      {open && <div className="px-4 pb-5 pt-1 space-y-8 border-t border-white/5">{children}</div>}
    </div>
  )
}

const api = () => (window as any).electronAPI?.settings

export function SettingsView() {
  const {
    recordingsDir, setRecordingsDir, libraryDir, setLibraryDir, recordingDelay, setRecordingDelay, recordingDuration, setRecordingDuration,
    preRollSec, setPreRollSec, postRollSec, setPostRollSec, autoReplay, setAutoReplay, replayReturnSec, setReplayReturnSec, replaySpeed, setReplaySpeed,
    toggleLiveKey, setToggleLiveKey, saveSwingKey, setSaveSwingKey, streamOverlays, setStreamOverlays,
    startScreen, setStartScreen
  } = useSettingsStore()
  const [recSaved, setRecSaved] = useState(false)
  const [libSaved, setLibSaved] = useState(false)
  // Camera driver mode as saved, and as the app is actually running right now
  const [cameraBackend, setCameraBackendState] = useState<'standard' | 'compatibility' | null>(null)
  const [runningBackend, setRunningBackend] = useState<'standard' | 'compatibility' | null>(null)

  useEffect(() => {
    api()?.getRecordingsDir().then((dir: string) => { if (dir) setRecordingsDir(dir) })
    api()?.getLibraryDir().then((dir: string) => { if (dir) setLibraryDir(dir) })
    api()?.getCameraBackend?.().then((b: { saved: 'standard' | 'compatibility'; running: 'standard' | 'compatibility' }) => {
      setCameraBackendState(b.saved)
      setRunningBackend(b.running)
    })
  }, [])

  const chooseBackend = async (b: 'standard' | 'compatibility') => {
    const saved = await api()?.setCameraBackend?.(b)
    if (saved) setCameraBackendState(saved)
  }
  const needsRestart = cameraBackend !== null && runningBackend !== null && cameraBackend !== runningBackend

  const handleOpenRecordings = async () => { await api()?.openRecordingsDir() }
  const handleChangeRecordings = async () => {
    const newDir: string | null = await api()?.setRecordingsDir()
    if (newDir) { setRecordingsDir(newDir); setRecSaved(true); setTimeout(() => setRecSaved(false), 2000) }
  }

  const handleOpenLibrary = async () => { await api()?.openLibraryDir() }
  const handleChangeLibrary = async () => {
    const newDir: string | null = await api()?.setLibraryDir()
    if (newDir) { setLibraryDir(newDir); setLibSaved(true); setTimeout(() => setLibSaved(false), 2000) }
  }

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="max-w-2xl space-y-3">
        <PageHeader kicker="Sendaswing Desktop" title="Settings" sub="Folders, capture, hotkeys, launch monitors" className="mb-4" />
        <Category id="general" title="General" icon={<Home size={15} />} summary="Start screen · interface size">
          <section className="space-y-3">
            <div>
              <h2 className="text-sm font-medium text-white/60 mb-1 flex items-center gap-1.5"><Home size={14} /> Start Screen</h2>
              <p className="text-xs text-white/30 mb-3">
                The screen the app opens on. Home shows today's recordings; Capture goes straight to the live cameras
                (handy on the garage PC).
              </p>
            </div>
            <div className="flex gap-1 bg-black/30 border border-white/10 rounded-lg px-3 py-2">
              {([['home', 'Home'], ['capture', 'Capture']] as const).map(([value, label]) => (
                <button
                  key={value}
                  onClick={() => setStartScreen(value)}
                  className={cn(
                    'px-3 py-1.5 rounded text-xs transition-colors',
                    startScreen === value ? 'bg-gold-500/25 text-white/90' : 'bg-white/5 text-white/50 hover:bg-white/10 hover:text-white/80'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <InterfaceSize />
          </section>
        </Category>
        <Category id="folders" title="Folders" icon={<ArtIcon src={importFolder} size={18} />} summary="Swing Database and Library folders · clean up old swings">
          <section className="space-y-3">
            <div>
              <h2 className="text-sm font-medium text-white/60 mb-1">Swing Database Folder</h2>
              <p className="text-xs text-white/30 mb-3">
                Every capture, import and Tour Library download is saved here as Player → Date, with an index file
                (swing-index.json). Changing it doesn't move existing swings: move the folder's contents in File Explorer if you want them to come along.
              </p>
            </div>
            <div className="flex items-center gap-2 bg-black/30 border border-white/10 rounded-lg px-3 py-2">
              <FolderOpen size={14} className="text-white/40 shrink-0" />
              <span className="text-xs text-white/70 font-mono truncate flex-1 select-all">{recordingsDir || '—'}</span>
              {recSaved && <CheckCircle size={14} className="text-accent-400 shrink-0" />}
            </div>
            <div className="flex gap-2">
              <button onClick={handleOpenRecordings} className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-white/5 hover:bg-white/10 text-xs text-white/60 hover:text-white/90 transition-colors">
                <FolderOpen size={13} /> Open Folder
              </button>
              <button onClick={handleChangeRecordings} className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-white/5 hover:bg-white/10 text-xs text-white/60 hover:text-white/90 transition-colors">
                <FolderInput size={13} /> Change Location
              </button>
            </div>
          </section>

          <section className="space-y-3">
            <div>
              <h2 className="text-sm font-medium text-white/60 mb-1">Library Folder</h2>
              <p className="text-xs text-white/30 mb-3">Tour/reference swing videos shown in the Library tab for comparison.</p>
            </div>
            <div className="flex items-center gap-2 bg-black/30 border border-white/10 rounded-lg px-3 py-2">
              <FolderOpen size={14} className="text-white/40 shrink-0" />
              <span className="text-xs text-white/70 font-mono truncate flex-1 select-all">{libraryDir || '—'}</span>
              {libSaved && <CheckCircle size={14} className="text-accent-400 shrink-0" />}
            </div>
            <div className="flex gap-2">
              <button
                onClick={handleOpenLibrary}
                disabled={!libraryDir}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-white/5 hover:bg-white/10 text-xs text-white/60 hover:text-white/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <FolderOpen size={13} /> Open Folder
              </button>
              <button onClick={handleChangeLibrary} className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-white/5 hover:bg-white/10 text-xs text-white/60 hover:text-white/90 transition-colors">
                <FolderInput size={13} /> Change Location
              </button>
            </div>
          </section>

          <AutoCleanSettings />
        </Category>
        <Category id="capture" title="Capture" icon={<Camera size={15} />} summary="Recording, buffered capture, camera driver">
          <section className="space-y-3">
            <div>
              <h2 className="text-sm font-medium text-white/60 mb-1">Recording</h2>
              <p className="text-xs text-white/30 mb-3">Pre-recording countdown and auto-stop duration for each swing.</p>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between bg-black/30 border border-white/10 rounded-lg px-3 py-2">
                <div>
                  <p className="text-xs text-white/70">Pre-recording delay</p>
                  <p className="text-xs text-white/30">Countdown seconds before cameras start (0 = instant)</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <NumericInput value={recordingDelay} min={0} max={10} onChange={setRecordingDelay} />
                  <span className="text-xs text-white/30">s</span>
                </div>
              </div>
              <div className="flex items-center justify-between bg-black/30 border border-white/10 rounded-lg px-3 py-2">
                <div>
                  <p className="text-xs text-white/70">Recording duration</p>
                  <p className="text-xs text-white/30">Auto-stop after this many seconds (0 = manual stop)</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <NumericInput value={recordingDuration} min={0} max={30} onChange={setRecordingDuration} />
                  <span className="text-xs text-white/30">s</span>
                </div>
              </div>
            </div>
          </section>

          <section className="space-y-3">
            <div>
              <h2 className="text-sm font-medium text-white/60 mb-1">Buffered Capture</h2>
              <p className="text-xs text-white/30 mb-3">
                In Buffered mode the cameras keep the last few seconds in memory. When the trigger mic hears the strike
                (or you press the Save Swing key) the swing is saved with the backswing already in it.
              </p>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between bg-black/30 border border-white/10 rounded-lg px-3 py-2">
                <div>
                  <p className="text-xs text-white/70">Before the strike</p>
                  <p className="text-xs text-white/30">Seconds kept before impact (setup + backswing)</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <NumericInput value={preRollSec} min={1} max={10} step={0.5} onChange={setPreRollSec} />
                  <span className="text-xs text-white/30">s</span>
                </div>
              </div>
              <div className="flex items-center justify-between bg-black/30 border border-white/10 rounded-lg px-3 py-2">
                <div>
                  <p className="text-xs text-white/70">After the strike</p>
                  <p className="text-xs text-white/30">Seconds kept after impact (follow-through)</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <NumericInput value={postRollSec} min={0.5} max={5} step={0.5} onChange={setPostRollSec} />
                  <span className="text-xs text-white/30">s</span>
                </div>
              </div>
              <label className="flex items-center justify-between bg-black/30 border border-white/10 rounded-lg px-3 py-2 cursor-pointer">
                <div>
                  <p className="text-xs text-white/70">Replay after each swing</p>
                  <p className="text-xs text-white/30">Jump to Analyze and play the swing in slow motion as soon as it's saved</p>
                </div>
                <input
                  type="checkbox"
                  checked={autoReplay}
                  onChange={(e) => setAutoReplay(e.target.checked)}
                  className="w-4 h-4 accent-gold-500 shrink-0"
                />
              </label>
              {autoReplay && (
                <div className="flex items-center justify-between bg-black/30 border border-white/10 rounded-lg px-3 py-2">
                  <div>
                    <p className="text-xs text-white/70">Then back to Capture</p>
                    <p className="text-xs text-white/30">After the replay, Capture comes back for the next swing. Using Analyze (drawing, scrubbing, a key) keeps it there</p>
                  </div>
                  <select
                    value={replayReturnSec}
                    onChange={(e) => setReplayReturnSec(Number(e.target.value))}
                    className="bg-black/40 border border-white/10 rounded px-2 py-1 text-xs text-white/80 shrink-0"
                  >
                    {[5, 10, 15, 20, 30].map((n) => <option key={n} value={n}>After {n} s</option>)}
                    <option value={0}>Stay in Analyze</option>
                  </select>
                </div>
              )}
              <div className="flex items-center justify-between bg-black/30 border border-white/10 rounded-lg px-3 py-2">
                <div>
                  <p className="text-xs text-white/70">Replay speed</p>
                  <p className="text-xs text-white/30">Speed clips play at when they open in Analyze</p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {REPLAY_SPEEDS.map((sp) => (
                    <button
                      key={sp}
                      onClick={() => setReplaySpeed(sp)}
                      className={cn(
                        'px-2 py-0.5 rounded text-xs font-mono transition-colors',
                        replaySpeed === sp ? 'bg-gold-500/30 text-gold-400' : 'text-white/35 hover:text-white/70 hover:bg-white/5'
                      )}
                    >
                      {sp}x
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          <section className="space-y-3">
            <div>
              <h2 className="text-sm font-medium text-white/60 mb-1 flex items-center gap-1.5"><Camera size={14} /> Camera Driver Mode</h2>
              <p className="text-xs text-white/30 mb-3">
                How the app talks to the cameras. Standard uses Windows Media Foundation. Compatibility uses the older
                DirectShow path — use it if picking a camera crashes the cameras or none will load. The app switches to
                Compatibility on its own after a camera crash. Changes take effect after a restart.
              </p>
            </div>
            <div className="flex items-center justify-between bg-black/30 border border-white/10 rounded-lg px-3 py-2">
              <div className="flex gap-1">
                {(['standard', 'compatibility'] as const).map((b) => (
                  <button
                    key={b}
                    onClick={() => chooseBackend(b)}
                    className={cn(
                      'px-3 py-1.5 rounded text-xs transition-colors capitalize',
                      cameraBackend === b ? 'bg-gold-500/25 text-white/90' : 'bg-white/5 text-white/50 hover:bg-white/10 hover:text-white/80'
                    )}
                  >
                    {b}
                  </button>
                ))}
              </div>
              {needsRestart && (
                <button
                  onClick={() => (window as any).electronAPI?.app?.relaunch()}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-gold-500/20 hover:bg-gold-500/30 text-xs text-white/85 transition-colors shrink-0"
                >
                  <RotateCw size={13} /> Restart now
                </button>
              )}
            </div>
          </section>
        </Category>
        <Category id="hotkeys" title="Hotkeys" icon={<Keyboard size={15} />} summary="Live ⇄ Replay and Save Swing keys">
          <section className="space-y-3">
            <div>
              <h2 className="text-sm font-medium text-white/60 mb-1 flex items-center gap-1.5"><Keyboard size={14} /> Hotkeys</h2>
              <p className="text-xs text-white/30 mb-3">Click a key box, then press the key you want. Works with most presentation clickers and foot pedals.</p>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between bg-black/30 border border-white/10 rounded-lg px-3 py-2">
                <div>
                  <p className="text-xs text-white/70">Toggle Live ⇄ Replay</p>
                  <p className="text-xs text-white/30">Switch between the live cameras and the last swing in Analyze</p>
                </div>
                <HotkeyButton value={toggleLiveKey} other={saveSwingKey} onChange={setToggleLiveKey} />
              </div>
              <div className="flex items-center justify-between bg-black/30 border border-white/10 rounded-lg px-3 py-2">
                <div>
                  <p className="text-xs text-white/70">Save Swing</p>
                  <p className="text-xs text-white/30">Capture screen: save the buffered swing now (Standard mode: start/stop recording)</p>
                </div>
                <HotkeyButton value={saveSwingKey} other={toggleLiveKey} onChange={setSaveSwingKey} />
              </div>
            </div>
          </section>
        </Category>
        <Category id="stream" title="Stream Window" icon={<MonitorPlay size={15} />} summary="OBS window and labels">
          <section className="space-y-3">
            <div>
              <h2 className="text-sm font-medium text-white/60 mb-1 flex items-center gap-1.5"><MonitorPlay size={14} /> Stream Window</h2>
              <p className="text-xs text-white/30 mb-3">
                A clean 1920×1080 window for OBS. It shows the live cameras while you're on Capture and the swing replay
                (every angle, playing together at the replay speed) while you're on Analyze. In OBS add a Window Capture
                source, pick "SaS Stream" and set Capture Method to "Windows 10 (1903 and up)". Keep the window open (it can
                sit behind other windows, just don't minimize it). Double-click it for fullscreen. Open or close it with the
                Stream button at the bottom of the sidebar.
              </p>
            </div>
            <div className="space-y-2">
              <label className="flex items-center justify-between bg-black/30 border border-white/10 rounded-lg px-3 py-2 cursor-pointer">
                <div>
                  <p className="text-xs text-white/70">Show labels on stream</p>
                  <p className="text-xs text-white/30">LIVE / REPLAY badge and the FO / DL angle on each camera</p>
                </div>
                <input
                  type="checkbox"
                  checked={streamOverlays}
                  onChange={(e) => setStreamOverlays(e.target.checked)}
                  className="w-4 h-4 accent-gold-500 shrink-0"
                />
              </label>
            </div>
          </section>
        </Category>
        <Category id="launch" title="Launch Monitors" icon={<ArtIcon src={importScan} size={18} />} summary="Reading the sim screen is on · Garmin R10, GSPro, CSV and more">
          <LaunchMonitorSettings bare />
        </Category>
        <Category id="about" title="About & help" icon={<Info size={15} />} summary="Version, build, log folder">
          <AboutPanel />
        </Category>
      </div>
    </div>
  )
}
