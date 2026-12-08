import React, { useEffect, useState } from 'react'
import { Radar, FolderOpen, FileUp, Send, ChevronDown, ChevronRight, ScanText, Monitor } from 'lucide-react'
import { CONNECTORS, type ConnectorId, type ConnectorInfo, type ConnectorStatus, type CsvRead } from '../../../../shared/launchMonitor'
import { clubLabel } from '../../../../shared/clubs'
import { SCAN_SIMS, scanSim, type ScanIssue } from '../../../../shared/screenTiles'
import { useLaunchMonitorStore } from '../../store/launchMonitorStore'
import { useScorecardStore } from '../../store/scorecardStore'
import { usePlayerStore } from '../../store/playerStore'
import { useUiStore } from '../../store/uiStore'
import { cn } from '../../lib/utils/cn'

/**
 * Settings → Launch Monitors (Nov 30 2026): every way shot numbers can reach
 * Sendaswing, each one an option to switch on. Shots go into the Scorecard
 * for the active player (store/launchMonitorStore.ts).
 */

const api = (): any => (window as any).electronAPI?.launchMonitor

function Toggle({ on, onChange, disabled }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={cn(
        'relative w-9 h-5 rounded-full transition-colors shrink-0 disabled:opacity-40 disabled:cursor-not-allowed',
        on ? 'bg-accent-500/80' : 'bg-white/15'
      )}
    >
      <span className={cn('absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all', on ? 'left-[18px]' : 'left-0.5')} />
    </button>
  )
}

/** Number/text field that only saves when you leave it (a port change restarts the connection). */
function Field({ value, onCommit, width = 'w-20', mono = true, placeholder }: { value: string | number; onCommit: (v: string) => void; width?: string; mono?: boolean; placeholder?: string }) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  return (
    <input
      value={text}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => { if (text !== String(value)) onCommit(text) }}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
      className={cn(width, 'bg-black/30 border border-white/10 rounded px-2 py-1 text-xs text-white/80 outline-none focus:border-gold-500/50', mono && 'font-mono')}
    />
  )
}

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: Array<[T, string]>; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex gap-1 bg-black/30 border border-white/10 rounded-lg p-1">
      {options.map(([v, label]) => (
        <button
          key={v}
          onClick={() => onChange(v)}
          className={cn('px-2.5 py-1 rounded text-xs transition-colors', value === v ? 'bg-gold-500/25 text-white/90' : 'text-white/50 hover:bg-white/10 hover:text-white/80')}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

const DOT: Record<string, string> = {
  off: 'bg-white/20',
  listening: 'bg-amber-400',
  connected: 'bg-emerald-400',
  error: 'bg-red-500'
}

function StatusLine({ status }: { status?: ConnectorStatus }) {
  if (!status || status.state === 'off') return null
  return (
    <div className="flex items-start gap-2 text-xs">
      <span className={cn('mt-1 w-2 h-2 rounded-full shrink-0', DOT[status.state])} />
      <span className={cn('flex-1', status.state === 'error' ? 'text-red-300/90' : 'text-white/60')}>
        {status.detail}
        {status.gspro && status.gspro !== 'off' && (
          <span className={cn('ml-2', status.gspro === 'connected' ? 'text-emerald-300/80' : 'text-amber-300/80')}>
            · GSPro {status.gspro === 'connected' ? 'connected' : 'not connected (open its OpenConnect window)'}
          </span>
        )}
      </span>
      {status.shots > 0 && <span className="text-white/40 shrink-0">{status.shots} shot{status.shots === 1 ? '' : 's'}</span>}
    </div>
  )
}

function Card({ info, enabled, onToggle, children }: { info: ConnectorInfo; enabled: boolean; onToggle?: (v: boolean) => void; children?: React.ReactNode }) {
  const status = useLaunchMonitorStore((s) => s.statuses[info.id])
  const [showWorks, setShowWorks] = useState(false)
  const soon = info.status === 'soon'
  return (
    <div className={cn('rounded-lg border px-3 py-2.5 space-y-2', enabled ? 'border-gold-500/30 bg-gold-500/[0.04]' : 'border-white/10 bg-black/20')}>
      <div className="flex items-center gap-2">
        <span className={cn('w-2 h-2 rounded-full shrink-0', soon ? 'bg-white/10' : DOT[status?.state ?? 'off'])} />
        <span className="text-xs font-medium text-white/85 flex-1">{info.name}</span>
        {soon
          ? <span className="text-[10px] uppercase tracking-wide text-white/40 border border-white/10 rounded px-1.5 py-0.5">Coming soon</span>
          : onToggle && <Toggle on={enabled} onChange={onToggle} />}
      </div>
      <p className="text-xs text-white/40 leading-relaxed">{info.summary}</p>
      <button onClick={() => setShowWorks((v) => !v)} className="flex items-center gap-1 text-[11px] text-white/40 hover:text-white/70">
        {showWorks ? <ChevronDown size={12} /> : <ChevronRight size={12} />} Works with
      </button>
      {showWorks && (
        <ul className="text-[11px] text-white/45 list-disc pl-6 space-y-0.5">
          {info.works.map((w) => <li key={w}>{w}</li>)}
        </ul>
      )}
      {enabled && children && <div className="space-y-2 pt-1 border-t border-white/5">{children}</div>}
      {enabled && <StatusLine status={status} />}
    </div>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 text-xs">
      <span className="w-28 shrink-0 text-white/50">{label}</span>
      <div className="flex items-center gap-2 flex-wrap">{children}</div>
    </div>
  )
}

function Help({ children }: { children: React.ReactNode }) {
  return <div className="text-[11px] text-white/45 leading-relaxed bg-black/20 rounded px-2.5 py-2">{children}</div>
}

function TestButton({ id }: { id: ConnectorId }) {
  return (
    <button
      onClick={() => api()?.testShot(id)}
      className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-white/5 hover:bg-white/10 text-xs text-white/60 hover:text-white/90"
      title="Sends a made-up shot through to the app (not saved)"
    >
      <Send size={12} /> Test
    </button>
  )
}

const portOf = (v: string, def: number): number => {
  const n = Math.round(Number(v))
  return n >= 1 && n <= 65535 ? n : def
}

function hostPort(text: string, host: string, port: number): { host: string; port: number } {
  const m = text.trim().match(/^([^:\s]+)(?::(\d+))?$/)
  return m ? { host: m[1], port: m[2] ? portOf(m[2], port) : port } : { host, port }
}

/** One-off CSV import: read → show what was found → add to today's Scorecard. */
function FileImport() {
  const [read, setRead] = useState<(CsvRead & { ok: true; name: string }) | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const activePlayer = usePlayerStore((s) => s.activePlayer)
  const currentClub = useScorecardStore((s) => s.currentClub)

  const choose = async () => {
    setError(null)
    setRead(null)
    const r = await api()?.readFile()
    if (!r) return
    if (!r.ok) { setError(`${r.name}: ${r.error}`); return }
    if (!r.shots.length) { setError(`${r.name}: no shots found. Is it a launch monitor export with a header row?`); return }
    setRead(r)
  }

  const add = async () => {
    if (!read) return
    setBusy(true)
    try {
      const n = await useScorecardStore.getState().addShots(read.shots.map((s) => ({
        source: 'launch-monitor' as const,
        club: s.club || currentClub,
        metrics: { ...s.metrics },
        extra: { ...s.extra, device: `${read.format} · ${read.name}`, ...(s.clubRaw ? { monitorClub: s.clubRaw } : {}), ...(s.at ? { hitAt: s.at } : {}) }
      })))
      useUiStore.getState().showToast(`Added ${n} shots to ${activePlayer ?? 'Guest'}'s Scorecard`)
      setRead(null)
    } finally {
      setBusy(false)
    }
  }

  const clubs = read ? [...new Set(read.shots.map((s) => s.club).filter(Boolean))] : []
  const noClub = read ? read.shots.filter((s) => !s.club).length : 0
  const used = read ? read.columns.filter((c) => c.key).map((c) => c.header) : []
  return (
    <div className="space-y-2">
      <button onClick={choose} className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-white/5 hover:bg-white/10 text-xs text-white/70 hover:text-white/90">
        <FileUp size={13} /> Choose a CSV export…
      </button>
      {error && <div className="text-xs text-red-300/90">{error}</div>}
      {read && (
        <div className="space-y-2 text-xs bg-black/20 rounded px-2.5 py-2">
          <div className="text-white/80">
            <b>{read.shots.length}</b> shots in <span className="font-mono">{read.name}</span> <span className="text-white/40">({read.format})</span>
            {read.skipped > 0 && <span className="text-white/40"> · {read.skipped} rows skipped</span>}
          </div>
          <div className="text-white/50">
            Clubs: {clubs.length ? clubs.map((c) => clubLabel(c)).join(', ') : 'none named'}
            {noClub > 0 && <> · {noClub} without a club → {currentClub ? clubLabel(currentClub) : 'No club'}</>}
          </div>
          <div className="text-white/35 text-[11px]">Read: {used.join(', ')}</div>
          <div className="flex gap-2">
            <button disabled={busy} onClick={add} className="px-3 py-1 rounded bg-gold-500/30 hover:bg-gold-500/45 text-white/90 disabled:opacity-50">
              Add to {activePlayer ?? 'Guest'}'s Scorecard (today)
            </button>
            <button onClick={() => setRead(null)} className="px-3 py-1 rounded bg-white/5 hover:bg-white/10 text-white/60">Cancel</button>
          </div>
        </div>
      )}
    </div>
  )
}

function RecentShots() {
  const recent = useLaunchMonitorStore((s) => s.recent)
  if (!recent.length) return null
  return (
    <div className="space-y-1">
      <div className="text-xs text-white/50">Last shots received</div>
      <div className="rounded-lg border border-white/10 divide-y divide-white/5">
        {recent.map((s, i) => (
          <div key={`${s.at}-${i}`} className="flex items-center gap-2 px-2.5 py-1.5 text-[11px]">
            <span className="w-14 text-white/40 font-mono">{new Date(s.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
            <span className="w-12 text-white/80">{s.filedClub ? clubLabel(s.filedClub) : '—'}</span>
            <span className="flex-1 text-white/60 font-mono">
              {[s.metrics.ballSpeed !== undefined && `${s.metrics.ballSpeed.toFixed(1)} mph`,
                s.metrics.launchAngle !== undefined && `${s.metrics.launchAngle.toFixed(1)}°`,
                s.metrics.spinRate !== undefined && `${Math.round(s.metrics.spinRate)} rpm`,
                s.metrics.carry !== undefined && `${s.metrics.carry.toFixed(0)} yd`].filter(Boolean).join(' · ')}
            </span>
            <span className="text-white/35 truncate max-w-[40%]">{s.test ? 'Test (not saved)' : s.device}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

interface ScanDisplay { id: string; label: string; primary: boolean; thumb?: string; kind?: 'screen' | 'window' }
interface ScanCheck { ok: boolean; display?: string; displayId?: string; issue: ScanIssue | null; tiles: Array<{ label: string; raw: string; value?: number; key: string }>; club?: string; found?: string; error?: string }

/** Read the sim screen: which sim, which screen, units, and a "check now". */
function ScreenScanSettings() {
  const config = useLaunchMonitorStore((s) => s.config)
  const update = useLaunchMonitorStore((s) => s.update)
  const sc = config.screen
  const [displays, setDisplays] = useState<ScanDisplay[]>([])
  const [result, setResult] = useState<ScanCheck | null>(null)
  const [checking, setChecking] = useState(false)

  const loadDisplays = () => { void api()?.scanDisplays?.().then((d: ScanDisplay[]) => setDisplays(d ?? [])) }
  useEffect(loadDisplays, [])
  const screens = displays.filter((d) => d.kind !== 'window')
  const windows = displays.filter((d) => d.kind === 'window')
  // A window picked earlier that isn't open right now still shows (so it can be un-picked)
  const pickedWindow = sc.displayId.startsWith('win:') && !windows.some((w) => w.id === sc.displayId)
    ? [{ id: sc.displayId, label: `Window · ${sc.displayId.slice(4)} (not open)`, primary: false, kind: 'window' as const }]
    : []
  const tile = (d: ScanDisplay) => (
    <button
      key={d.id}
      onClick={() => void update((c) => ({ ...c, screen: { ...c.screen, displayId: d.id } }))}
      className={cn('w-36 rounded-lg border overflow-hidden text-[11px]', sc.displayId === d.id ? 'border-gold-500/60 bg-gold-500/10 text-white/85' : 'border-white/10 text-white/50 hover:bg-white/5')}
      title={d.label}
    >
      {d.thumb ? <img src={d.thumb} className="w-full h-[68px] object-cover" /> : <div className="h-[68px] flex items-center justify-center"><Monitor size={20} /></div>}
      <div className="px-1.5 py-1 truncate">{d.label}</div>
    </button>
  )

  const check = async () => {
    setChecking(true)
    try {
      const r: ScanCheck = await api()?.scanCheck()
      setResult(r)
      if (r) useLaunchMonitorStore.setState({ scanIssue: r.issue })
    } finally {
      setChecking(false)
    }
  }
  const sim = scanSim(sc.sim)

  return (
    <>
      <Row label="Simulator">
        <Segmented
          value={sc.sim}
          options={SCAN_SIMS.map((x) => [x.id, x.name] as [string, string])}
          onChange={(v) => void update((c) => ({ ...c, screen: { ...c.screen, sim: v } }))}
        />
      </Row>
      <div className="text-[11px] text-white/40 -mt-1">
        Sendaswing reads the whole screen first and works out which sim it is from the tiles it sees. If it clearly recognises a different sim than the one picked here, it reads it as the one it sees.
      </div>
      <div className="space-y-1.5">
        <div className="text-xs text-white/50">Which screen is {sim.id === 'auto' ? 'the sim' : sim.name} on?</div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => void update((c) => ({ ...c, screen: { ...c.screen, displayId: '' } }))}
            className={cn('w-36 h-[92px] rounded-lg border text-xs flex flex-col items-center justify-center gap-1', !sc.displayId ? 'border-gold-500/60 bg-gold-500/10 text-white/85' : 'border-white/10 text-white/50 hover:bg-white/5')}
          >
            <ScanText size={18} /> Find it for me
          </button>
          {screens.map(tile)}
        </div>
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center gap-2 text-xs text-white/50">
          Or read one window
          <button onClick={loadDisplays} className="text-[11px] text-gold-300/80 hover:text-gold-200 underline-offset-2 hover:underline">Refresh list</button>
        </div>
        <div className="text-[11px] text-white/40 -mt-0.5">
          e.g. GSPro's launch-monitor connector (Shot Data tab): the monitor's exact numbers, read even when GSPro covers it. Don't minimize it.
        </div>
        <div className="flex flex-wrap gap-2">
          {[...windows, ...pickedWindow].map(tile)}
          {!windows.length && !pickedWindow.length && <div className="text-[11px] text-white/35">No sim or connector windows open right now.</div>}
        </div>
      </div>
      <Row label="Numbers without units">
        <Segmented
          value={sc.metric ? 'metric' : 'imperial'}
          options={[['imperial', 'yards / mph'], ['metric', 'metres / km/h']]}
          onChange={(v) => void update((c) => ({ ...c, screen: { ...c.screen, metric: v === 'metric' } }))}
        />
      </Row>
      <div className="flex items-center gap-2">
        <button
          onClick={check}
          disabled={checking}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-white/5 hover:bg-white/10 text-xs text-white/70 hover:text-white/90 disabled:opacity-50"
        >
          <ScanText size={13} /> {checking ? 'Reading the screen…' : 'Check tiles now'}
        </button>
        <TestButton id="screen" />
      </div>
      {result && (
        <div className="space-y-1.5 text-xs bg-black/20 rounded px-2.5 py-2">
          {result.error && <div className="text-red-300/90">{result.error}</div>}
          {result.display && <div className="text-white/50">Read {result.display}</div>}
          {result.found && <div className="text-white/50">Looks like: <span className="text-white/85">{result.found}</span> — where its tiles are is saved for next time</div>}
          {result.issue
            ? <div className={result.issue.severity === 'stop' ? 'text-amber-300/90' : 'text-sky-300/90'}>{result.issue.title}{result.issue.needed.length ? ` — needs: ${result.issue.needed.join(', ')}` : ''}</div>
            : result.ok && <div className="text-emerald-300/90">All the numbers the Scorecard needs are showing.</div>}
          {result.ok && (
            <div className="text-white/50">
              {result.club
                ? <>Club on screen: <span className="text-white/85">{clubLabel(result.club)}</span> (offered when no club is picked in Sendaswing)</>
                : 'No club seen on screen — that\'s fine, the club is optional.'}
            </div>
          )}
          {result.tiles.length > 0 && (
            <div className="grid grid-cols-3 gap-x-3 gap-y-0.5 font-mono text-[11px]">
              {result.tiles.map((t, i) => (
                <div key={`${t.label}-${i}`} className="flex justify-between gap-2">
                  <span className="text-white/45 truncate">{t.label}</span>
                  <span className={t.value === undefined ? 'text-white/30' : 'text-white/85'}>{t.value === undefined ? (t.raw || '—') : t.value}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <Help>
        Sendaswing must run on the same PC that shows {sim.id === 'auto' ? 'the sim' : sim.name}. After each shot it reads the tiles with Windows' built-in text reading (nothing to install) and adds the shot to the Scorecard.
        It pauses while a swing video is saving, so capture always comes first. {sim.plainUnits}
        {sim.id === 'gspro' && <> Run GSPro in <b>borderless / windowed full screen</b> — exclusive full screen can show up black.</>}
        {' '}If the right tiles aren't showing, a popup says which to add.
      </Help>
    </>
  )
}

/** `bare`: inside a Settings category that already shows the title. */
export function LaunchMonitorSettings({ bare = false }: { bare?: boolean } = {}) {
  const config = useLaunchMonitorStore((s) => s.config)
  const update = useLaunchMonitorStore((s) => s.update)
  const statuses = useLaunchMonitorStore((s) => s.statuses)
  const info = (id: ConnectorId): ConnectorInfo => CONNECTORS.find((c) => c.id === id)!
  const oc = config.openConnect
  const g = config.garmin
  const garminAddr = statuses.garmin?.addresses?.[0] ?? useLaunchMonitorStore.getState().addresses[0] ?? 'this PC\'s IP address'

  return (
    <section className="space-y-3">
      <div>
        {!bare && <h2 className="text-sm font-medium text-white/60 mb-1 flex items-center gap-1.5"><Radar size={14} /> Launch Monitors</h2>}
        <p className="text-xs text-white/30">
          Turn on any connection your launch monitor can use. Shots go straight into the Scorecard for the golfer who's hitting.
          Nothing listens on the network until you switch a connection on.
        </p>
      </div>

      <div className="space-y-2 bg-black/30 border border-white/10 rounded-lg px-3 py-2.5">
        <Row label="Club for each shot">
          <Segmented
            value={config.clubFrom}
            options={[['monitor', 'From the launch monitor'], ['sendaswing', 'Picked in Sendaswing']]}
            onChange={(v) => void update((c) => ({ ...c, clubFrom: v }))}
          />
        </Row>
        <p className="text-[11px] text-white/35 pl-[124px]">
          {config.clubFrom === 'monitor'
            ? 'Uses the club GSPro / the R10 / the export reports, and switches Sendaswing to it. Falls back to the club picked here.'
            : 'Always uses the club picked on Capture or the Scorecard; the monitor\'s club is only kept as a note.'}
        </p>
        <Row label="Save the swing">
          <Toggle on={config.triggerCapture} onChange={(v) => void update((c) => ({ ...c, triggerCapture: v }))} />
          <span className="text-white/50">when a shot arrives (Buffered capture)</span>
        </Row>
        {config.triggerCapture && (
          <Row label="Shot arrives after">
            <Field value={config.triggerLatencyMs} width="w-16" onCommit={(v) => void update((c) => ({ ...c, triggerLatencyMs: Number(v) }))} />
            <span className="text-white/40">ms (impact is that long before the shot shows up — check a replay and adjust)</span>
          </Row>
        )}
      </div>

      <div className="space-y-2">
        <Card info={info('openConnect')} enabled={oc.enabled} onToggle={(v) => void update((c) => ({ ...c, openConnect: { ...c.openConnect, enabled: v } }))}>
          <Row label="Mode">
            <Segmented
              value={oc.mode}
              options={[['receive', 'Instead of GSPro'], ['relay', 'In front of GSPro']]}
              onChange={(v) => void update((c) => ({
                ...c,
                openConnect: { ...c.openConnect, mode: v, port: v === 'relay' && c.openConnect.port === 921 ? 9921 : v === 'receive' && c.openConnect.port === 9921 ? 921 : c.openConnect.port }
              }))}
            />
          </Row>
          <Row label="Listen on port">
            <Field value={oc.port} onCommit={(v) => void update((c) => ({ ...c, openConnect: { ...c.openConnect, port: portOf(v, c.openConnect.port) } }))} />
            <TestButton id="openConnect" />
          </Row>
          {oc.mode === 'relay' && (
            <Row label="GSPro is at">
              <Field
                width="w-36"
                value={`${oc.gsproHost}:${oc.gsproPort}`}
                onCommit={(v) => void update((c) => ({ ...c, openConnect: { ...c.openConnect, ...(() => { const hp = hostPort(v, c.openConnect.gsproHost, c.openConnect.gsproPort); return { gsproHost: hp.host, gsproPort: hp.port } })() } }))}
              />
            </Row>
          )}
          <Help>
            {oc.mode === 'receive' ? (
              <>Practice without GSPro: close GSPro, start your launch monitor's GSPro connector as usual (address <b>127.0.0.1</b>, port <b>{oc.port}</b>). It will connect to Sendaswing instead. The club picked here is sent to the connector.</>
            ) : (
              <>Play GSPro and keep every shot: open GSPro's OpenConnect window, then in your launch monitor's connector change the port from 921 to <b>{oc.port}</b>. Sendaswing passes everything on to GSPro and files each shot under the club GSPro has selected.</>
            )}
          </Help>
        </Card>

        <Card info={info('garmin')} enabled={g.enabled} onToggle={(v) => void update((c) => ({ ...c, garmin: { ...c.garmin, enabled: v } }))}>
          <Row label="Listen on port">
            <Field value={g.port} onCommit={(v) => void update((c) => ({ ...c, garmin: { ...c.garmin, port: portOf(v, c.garmin.port) } }))} />
            <TestButton id="garmin" />
          </Row>
          <Row label="Also send to GSPro">
            <Toggle on={g.forwardToGspro} onChange={(v) => void update((c) => ({ ...c, garmin: { ...c.garmin, forwardToGspro: v } }))} />
            {g.forwardToGspro && (
              <Field
                width="w-36"
                value={`${g.gsproHost}:${g.gsproPort}`}
                onCommit={(v) => void update((c) => ({ ...c, garmin: { ...c.garmin, ...(() => { const hp = hostPort(v, c.garmin.gsproHost, c.garmin.gsproPort); return { gsproHost: hp.host, gsproPort: hp.port } })() } }))}
              />
            )}
          </Row>
          <Help>
            On the phone: Garmin Golf app → <b>Play</b> → <b>E6 Connect</b> → settings, enter IP <b className="font-mono">{garminAddr}</b> and port <b>{g.port}</b>. Phone and PC must be on the same Wi-Fi. Close any other R10 connector program first.
            The first time, Windows asks whether Sendaswing may use the network — tick <b>Private networks</b> and click <b>Allow</b>.
            {statuses.garmin?.addresses && statuses.garmin.addresses.length > 1 && <> (This PC also answers on {statuses.garmin.addresses.slice(1).join(', ')}.)</>}
          </Help>
        </Card>

        <Card info={info('folder')} enabled={config.folder.enabled} onToggle={(v) => void update((c) => ({ ...c, folder: { ...c.folder, enabled: v } }))}>
          <div className="flex items-center gap-2 bg-black/30 border border-white/10 rounded px-2.5 py-1.5">
            <FolderOpen size={13} className="text-white/40 shrink-0" />
            <span className="text-xs text-white/70 font-mono truncate flex-1">{config.folder.dir || 'No folder chosen'}</span>
            <button
              onClick={async () => {
                const dir = await api()?.chooseFolder()
                if (dir) void update((c) => ({ ...c, folder: { ...c.folder, dir } }))
              }}
              className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-xs text-white/60 hover:text-white/90"
            >
              Choose…
            </button>
          </div>
          <Help>
            Set your launch monitor software to export or auto-save sessions as CSV into this folder. Shots already in the folder are left alone; new rows and new files are added as they appear.
          </Help>
        </Card>

        <Card info={info('file')} enabled>
          <FileImport />
        </Card>

        <Card info={info('http')} enabled={config.http.enabled} onToggle={(v) => void update((c) => ({ ...c, http: { ...c.http, enabled: v } }))}>
          <Row label="Port">
            <Field value={config.http.port} onCommit={(v) => void update((c) => ({ ...c, http: { ...c.http, port: portOf(v, c.http.port) } }))} />
            <TestButton id="http" />
          </Row>
          <Row label="Other devices">
            <Toggle on={config.http.allowLan} onChange={(v) => void update((c) => ({ ...c, http: { ...c.http, allowLan: v } }))} />
            <span className="text-white/40">{config.http.allowLan ? 'Anything on this network can send shots' : 'This PC only'}</span>
          </Row>
          <Help>
            <span className="font-mono text-white/60 break-all">
              curl -X POST http://127.0.0.1:{config.http.port}/shot -H "Content-Type: application/json" -d "{'{'}\"club\":\"7i\",\"ballSpeed\":121.9,\"launchAngle\":17.8,\"spinRate\":6630,\"carry\":165{'}'}"
            </span>
            <br />Units: mph, yards, feet, rpm, degrees; + = right of target. Open the address in a browser for the full list.
          </Help>
        </Card>

        <Card info={info('screen')} enabled={config.screen.enabled} onToggle={(v) => void update((c) => ({ ...c, screen: { ...c.screen, enabled: v } }))}>
          <ScreenScanSettings />
        </Card>
      </div>

      <RecentShots />
    </section>
  )
}
