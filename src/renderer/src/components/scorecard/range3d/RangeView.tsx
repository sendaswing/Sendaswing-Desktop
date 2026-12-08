/**
 * Scorecard · 3D range view (Dec 8 2026; the Scorecard's only view since the same day,
 * when Brendan dropped the classic view).
 *
 * The range fills the tab as a background; popups float over it:
 *   Scores    — all-time rating, session grade, this club
 *   Shots     — today's shots; click one (or its landing spot) to show it
 *   Shot      — the selected shot's numbers and what happened
 *   Club      — club data as pictures (ClubGraphics.tsx)
 *   Spread    — dispersion numbers (Dispersion mode)
 * The bar at the top holds the camera presets, Flight / Dispersion,
 * This club / All today and the popup switches.
 *
 * Everything here only READS the Scorecard (store + engine); scoring model
 * 3.1 is untouched. Flight shapes come from the app's own physics, fitted to
 * the sim's numbers (lib/scorecard/range3d/shotFlight.ts).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Activity, Crosshair, Eye, LayoutGrid, ListOrdered, Play, RotateCcw, Target, Gauge, Trash2 } from 'lucide-react'
import { cn } from '../../../lib/utils/cn'
import { scoringContext, useScorecardStore } from '../../../store/scorecardStore'
import { useScorecard } from '../../../lib/scorecard/useScorecard'
import { useRating } from '../../../lib/scorecard/useRating'
import { clubTarget } from '../../../lib/scorecard/engines/targetGrade'
import { poolKey } from '../../../lib/scorecard/profile'
import { spread } from '../../../lib/scorecard/analysis'
import { shotFlight } from '../../../lib/scorecard/range3d/shotFlight'
import type { ShotMetrics, Shot } from '../../../lib/scorecard/types'
import { NO_CLUB, clubLabel } from '../../../../../shared/clubs'
import { ClubBadge } from '../../common/ClubBadge'
import { GradeRing, WhatHappened } from '../ScorecardView'
import { RangeScene, type CameraPreset, type SceneShot, type ViewMode } from './RangeScene'
import { Panel, resetPanelPositions } from './Panel'
import { OverheadDelivery, SideDelivery, SpeedSmash, SpinAxis, StrikeFace, type ClubData } from './ClubGraphics'

const PREFS_KEY = 'sas-range3d-prefs'
interface Prefs { preset: CameraPreset; mode: ViewMode; scope: 'club' | 'all'; open: Record<string, boolean> }
const DEFAULT_PREFS: Prefs = { preset: 'tee', mode: 'flight', scope: 'club', open: { scores: true, shots: true, shot: true, club: true, spread: true } }

/** A popup the Scorecard adds (History, Session, Your numbers); closed until opened from the bar */
export interface ExtraPanel {
  id: string
  label: string
  icon: React.ReactNode
  corner: 'tl' | 'tr' | 'bl' | 'br'
  width: number
  content: React.ReactNode
}

function loadPrefs(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') as Partial<Prefs>
    return { ...DEFAULT_PREFS, ...p, open: { ...DEFAULT_PREFS.open, ...(p.open ?? {}) } }
  } catch { return DEFAULT_PREFS }
}

/** Grade → line colour in the 3D view (same bands as gradeColor) */
function gradeHex(v: number | undefined): string {
  if (v === undefined) return '#8a9a90'
  if (v >= 90) return '#6ee7b7'
  if (v >= 75) return '#f5f5f0'
  if (v >= 50) return '#fcd34d'
  return '#fca5a5'
}

const PRESETS: Array<{ id: CameraPreset; label: string; title: string }> = [
  { id: 'tee', label: 'Tee', title: 'Behind the golfer, down the target line' },
  { id: 'high', label: 'High', title: 'Raised, behind the tee' },
  { id: 'side', label: 'Side', title: 'Side on, to see the height and shape' },
  { id: 'landing', label: 'Landing', title: 'From past the landing spot, looking back' },
  { id: 'top', label: 'Overhead', title: 'The whole range from above' },
  { id: 'follow', label: 'Follow', title: 'Ride along with the ball' }
]

function fmt(v: number | undefined, digits = 1): string {
  if (v === undefined || Number.isNaN(v)) return '—'
  return Math.abs(v) >= 100 ? Math.round(v).toLocaleString() : v.toFixed(digits).replace(/\.0$/, '')
}

function Tile({ label, value, unit, est }: { label: string; value: string; unit?: string; est?: boolean }) {
  return (
    <div className="rounded-lg bg-black/25 border border-white/[0.06] px-2 py-1.5 min-w-0">
      <div className="text-[9px] uppercase tracking-wider text-white/40 truncate">{label}</div>
      <div className="text-[15px] font-semibold tabular-nums text-white/90 leading-tight">
        {value}{est && value !== '—' ? <span className="text-gold-400">*</span> : null}{unit && value !== '—' ? <span className="text-[10px] text-white/40 ml-0.5">{unit}</span> : null}
      </div>
    </div>
  )
}

function Seg<T extends string>({ value, options, onChange }: { value: T; options: Array<{ id: T; label: React.ReactNode; title?: string }>; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-lg bg-black/30 border border-white/10 p-0.5">
      {options.map((o) => (
        <button key={o.id} title={o.title} onClick={() => onChange(o.id)}
          className={cn('px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors', value === o.id ? 'bg-gold-500 text-forest-950' : 'text-white/60 hover:text-white hover:bg-white/10')}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export default function RangeView({ selectedId, onSelect, onRemove, extraPanels = [] }: {
  /** The shot picked in the list or on the range (null = the newest) */
  selectedId: string | null
  onSelect: (id: string | null) => void
  onRemove?: (id: string) => void
  extraPanels?: ExtraPanel[]
}) {
  const { shots, session, hand } = useScorecard()
  const { rating } = useRating()
  const currentClub = useScorecardStore((s) => s.currentClub)
  const player = useScorecardStore((s) => s.player)
  const memory = useScorecardStore((s) => s.memory)
  const date = useScorecardStore((s) => s.date)

  const [prefs, setPrefs] = useState<Prefs>(loadPrefs)
  const setSelectedId = onSelect
  const [resetKey, setResetKey] = useState(0)
  useEffect(() => { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)) }, [prefs])
  const setOpen = (id: string, v: boolean): void => setPrefs((p) => ({ ...p, open: { ...p.open, [id]: v } }))

  const selected: Shot | null = useMemo(() => shots.find((s) => s.id === selectedId) ?? shots[shots.length - 1] ?? null, [shots, selectedId])
  const grade = (s: Shot): number | undefined => session?.shots[s.id]?.live?.total
  const sg = selected ? session?.shots[selected.id] : undefined

  // Which shots are drawn: the selected shot's club (or the club being hit), or all of today
  const scopeClub = poolKey(selected?.club ?? currentClub)
  const visible = useMemo(
    () => (prefs.scope === 'all' ? shots : shots.filter((s) => poolKey(s.club) === scopeClub)),
    [shots, prefs.scope, scopeClub]
  )

  const sceneShots = useMemo<SceneShot[]>(() => {
    const out: SceneShot[] = []
    for (const s of visible) {
      const f = shotFlight(s.metrics)
      if (f) out.push({ id: s.id, flight: f, color: gradeHex(session?.shots[s.id]?.live?.total) })
    }
    return out
  }, [visible, session])

  // Target for the club on show (flag on the range)
  const target = useMemo(() => {
    if (scopeClub === NO_CLUB) return null
    return clubTarget(scopeClub, scoringContext(player, memory, date), shots)
  }, [scopeClub, player, memory, date, shots])

  // Dispersion of the landing spots on show
  const disp = useMemo(() => spread(sceneShots.map((s) => ({ x: s.flight.carry, y: s.flight.offline }))), [sceneShots])

  // ── The scene ──
  const hostRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<RangeScene | null>(null)
  const [glError, setGlError] = useState<string | null>(null)
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let sc: RangeScene
    try {
      sc = new RangeScene(host)
    } catch (e) {
      setGlError(e instanceof Error ? e.message : String(e))
      return
    }
    sceneRef.current = sc
    return () => { sc.dispose(); sceneRef.current = null }
  }, [])
  useEffect(() => { if (sceneRef.current) sceneRef.current.onPick = (id) => onSelect(id) }, [onSelect])

  const lastIdRef = useRef<string | null>(null)
  useEffect(() => {
    const sc = sceneRef.current
    if (!sc) return
    sc.setTarget(target?.target ?? null)
    sc.setShots(sceneShots, selected?.id ?? null)
    // A new shot came in: fly it
    const last = shots[shots.length - 1]?.id ?? null
    if (last && last !== lastIdRef.current && lastIdRef.current !== null && selected?.id === last) sc.playSelected()
    lastIdRef.current = last
  }, [sceneShots, selected, target, shots])

  useEffect(() => {
    sceneRef.current?.setEllipse(disp ? { along: disp.ellipse.cx, side: disp.ellipse.cy, rAlong: disp.ellipse.rx, rSide: disp.ellipse.ry, angleDeg: disp.ellipse.angleDeg } : null)
  }, [disp])

  useEffect(() => { sceneRef.current?.setMode(prefs.mode) }, [prefs.mode])

  const choosePreset = (p: CameraPreset): void => {
    setPrefs((x) => ({ ...x, preset: p, mode: 'flight' }))
    sceneRef.current?.setPreset(p)
  }
  // Start on the saved preset
  useEffect(() => { if (prefs.mode === 'flight') sceneRef.current?.setPreset(prefs.preset) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Panels' data ──
  const filled: ShotMetrics = sg?.filled ?? selected?.metrics ?? {}
  const est = useMemo(() => new Set(sg?.estimated ?? []), [sg])
  const clubData: ClubData | null = selected ? { m: filled, estimated: est, hand } : null
  const isWood = /^(DR|\d+W|\d+H)$/i.test(selected?.club ?? '')
  const clubRow = scopeClub !== NO_CLUB ? session?.clubs.find((c) => c.club === scopeClub) : undefined
  const flight = selected ? sceneShots.find((s) => s.id === selected.id)?.flight ?? shotFlight(selected.metrics) : null
  const side = (v: number | undefined): string => (v === undefined ? '—' : `${fmt(Math.abs(v))} ${v > 0.05 ? 'R' : v < -0.05 ? 'L' : ''}`.trim())

  return (
    <div className="relative flex-1 min-h-0 overflow-hidden bg-[#0b110e]">
      <div ref={hostRef} className="absolute inset-0" />
      {glError && (
        <div className="absolute inset-0 flex items-center justify-center p-8 text-center text-sm text-white/60">
          The 3D view couldn’t start on this PC’s graphics ({glError}). Updating the graphics driver usually fixes it.
        </div>
      )}

      {/* Popups */}
      {prefs.open.scores && (
        <Panel id="scores" title="Scores" corner="tl" width={300} onClose={() => setOpen('scores', false)} resetKey={resetKey}>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[
              { k: 'All-time', v: rating?.overall },
              { k: 'Session', v: session?.overall?.grade },
              { k: scopeClub !== NO_CLUB ? clubLabel(scopeClub) : 'No club', v: clubRow ? clubRow.running ?? clubRow.grade : session?.clubs.find((c) => c.club === NO_CLUB)?.running }
            ].map((x) => (
              <div key={x.k} className="flex flex-col items-center gap-1">
                <GradeRing value={x.v} size={64} />
                <span className="text-[10px] uppercase tracking-wider text-white/50">{x.k}</span>
              </div>
            ))}
          </div>
          {target && <p className="mt-2 text-[11px] text-white/50 text-center">Target {Math.round(target.target)} yd{target.from === 'guess' ? ' · starting guess' : ''} · flag on the range</p>}
        </Panel>
      )}

      {prefs.open.shots && (
        <Panel id="shots" title={`Shots today · ${shots.length}`} corner="tl" offset={164} width={275} onClose={() => setOpen('shots', false)} resetKey={resetKey} className="max-h-[calc(52%-176px)] min-h-[120px]">
          {shots.length === 0 && <p className="text-xs text-white/45">No shots yet. They’ll fly here as they come in.</p>}
          <ol className="flex flex-col gap-1">
            {shots.map((s, i) => ({ s, i })).reverse().map(({ s, i }) => {
              const g = grade(s)
              const on = s.id === selected?.id
              return (
                <li key={s.id}>
                  <button onClick={() => setSelectedId(s.id)}
                    className={cn('w-full flex items-center gap-2 px-2 py-1 rounded-lg text-left text-xs transition-colors', on ? 'bg-gold-500/15 border border-gold-500/40' : 'border border-transparent hover:bg-white/5')}>
                    <span className="w-5 text-white/35 tabular-nums">{i + 1}</span>
                    <ClubBadge club={s.club} size={20} />
                    <span className="tabular-nums text-white/80 whitespace-nowrap">{fmt(s.metrics.carry, 0)}<span className="text-white/35"> yd</span></span>
                    <span className="tabular-nums text-white/45 text-[11px] whitespace-nowrap">{side(s.metrics.offline)}</span>
                    <span className="flex-1" />
                    <span className="w-2 h-2 rounded-full" style={{ background: gradeHex(g) }} />
                    <span className="w-6 text-right tabular-nums font-semibold" style={{ color: gradeHex(g) }}>{g !== undefined ? Math.round(g) : '—'}</span>
                    {onRemove && (
                      <span role="button" tabIndex={0} title="Delete this shot"
                        onClick={(e) => { e.stopPropagation(); onRemove(s.id) }}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); onRemove(s.id) } }}
                        className="p-0.5 rounded text-white/25 hover:text-red-300 hover:bg-white/10"><Trash2 size={12} /></span>
                    )}
                  </button>
                </li>
              )
            })}
          </ol>
        </Panel>
      )}

      {prefs.open.shot && selected && (
        <Panel id="shot" corner="tr" width={330} onClose={() => setOpen('shot', false)} resetKey={resetKey}
          title={<span className="flex items-center gap-2">Shot {shots.indexOf(selected) + 1}</span>}
          right={<button onClick={() => sceneRef.current?.replay()} title="Fly it again" className="p-0.5 rounded text-white/50 hover:text-white hover:bg-white/10"><Play size={13} /></button>}>
          <div className="flex items-center gap-3 mb-2.5">
            <GradeRing value={sg?.live?.total} size={64} />
            <div className="min-w-0">
              <div className="flex items-center gap-2"><ClubBadge club={selected.club} size={24} /><span className="text-sm text-white/85">{selected.club ? clubLabel(selected.club) : 'No club'}</span></div>
              <div className="text-[11px] text-white/45 mt-1">{sg?.live?.target ? `Target ${Math.round(sg.live.target)} yd` : sg?.message ?? ''}</div>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <Tile label="Carry" value={fmt(filled.carry)} unit="yd" est={est.has('carry')} />
            <Tile label="Total" value={fmt(filled.total)} unit="yd" est={est.has('total')} />
            <Tile label="Offline" value={side(filled.offline)} unit="yd" est={est.has('offline')} />
            <Tile label="Ball speed" value={fmt(filled.ballSpeed)} unit="mph" est={est.has('ballSpeed')} />
            <Tile label="Launch" value={fmt(filled.launchAngle)} unit="°" est={est.has('launchAngle')} />
            <Tile label="Spin" value={fmt(filled.spinRate, 0)} unit="rpm" est={est.has('spinRate')} />
            <Tile label="Height" value={fmt(filled.height ?? (flight ? flight.apex * 3 : undefined), 0)} unit="ft" est={est.has('height') || filled.height === undefined} />
            <Tile label="Descent" value={fmt(filled.landingAngle)} unit="°" est={est.has('landingAngle')} />
            <Tile label="Hang time" value={fmt(filled.hangTime ?? flight?.time)} unit="s" est={est.has('hangTime') || filled.hangTime === undefined} />
          </div>
          {sg?.diagnosis && <div className="mt-2.5"><WhatHappened d={sg.diagnosis} compact /></div>}
          {flight?.fit === 'model' && <p className="mt-2 text-[10px] text-white/35">No carry from the sim on this shot: the flight is drawn from its launch numbers.</p>}
        </Panel>
      )}

      {prefs.open.club && clubData && prefs.mode === 'flight' && (
        <Panel id="club" title="Club data" icon={<Gauge size={13} className="text-gold-400" />} corner="bl" width="min(1010px, calc(100% - 24px))" onClose={() => setOpen('club', false)} resetKey={resetKey} className="max-h-[48%]">
          <div className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(180px,1fr))]">
            <OverheadDelivery d={clubData} />
            <SideDelivery d={clubData} />
            <SpinAxis d={clubData} />
            <SpeedSmash d={clubData} />
            <StrikeFace d={clubData} wood={isWood} />
          </div>
        </Panel>
      )}

      {prefs.open.spread && prefs.mode === 'dispersion' && (
        <Panel id="spread" title="Spread" icon={<Crosshair size={13} className="text-gold-400" />} corner="br" width={280} onClose={() => setOpen('spread', false)} resetKey={resetKey}>
          {!disp && <p className="text-xs text-white/45">Spread shows after 3 shots{prefs.scope === 'club' ? ' with this club' : ''}.</p>}
          {disp && (
            <div className="grid grid-cols-2 gap-1.5">
              <Tile label="Shots" value={String(disp.n)} />
              <Tile label="Avg carry" value={fmt(disp.meanX)} unit="yd" />
              <Tile label="Avg offline" value={side(disp.meanY)} unit="yd" />
              <Tile label="Carry ± (1 SD)" value={fmt(disp.sdX)} unit="yd" />
              <Tile label="Side ± (1 SD)" value={fmt(disp.sdY)} unit="yd" />
              <Tile label="1-SD area" value={fmt(disp.area, 0)} unit="sq yd" />
              {target && <Tile label="Avg vs target" value={`${disp.meanX - target.target >= 0 ? '+' : '−'}${fmt(Math.abs(disp.meanX - target.target))}`} unit="yd" />}
            </div>
          )}
          <p className="mt-2 text-[10px] text-white/35">Rings: 1 SD (about 2 in 3 shots) and 2 SD. The camera fits the spread; drag to look around.</p>
        </Panel>
      )}

      {extraPanels.map((p, i) => prefs.open[p.id] && (
        <Panel key={p.id} id={p.id} title={p.label} icon={<span className="text-gold-400">{p.icon}</span>} corner={p.corner} offset={110 + i * 28} width={p.width}
          onClose={() => setOpen(p.id, false)} resetKey={resetKey} className="z-[11] max-h-[80%]">
          {p.content}
        </Panel>
      ))}

      {/* Dock */}
      <div title="Drag to turn · right-drag to move · scroll to zoom · click a landing spot to pick a shot"
        className="absolute left-1/2 -translate-x-1/2 top-3 z-20 flex flex-wrap items-center justify-center gap-1.5 px-2 py-1.5 rounded-2xl border border-gold-500/25 bg-forest-950/85 backdrop-blur-md shadow-[0_12px_40px_rgba(0,0,0,0.45)] w-max max-w-[min(760px,calc(100%-24px))]">
        <Seg value={prefs.mode} onChange={(m) => setPrefs((p) => ({ ...p, mode: m }))} options={[
          { id: 'flight', label: <span className="flex items-center gap-1"><Activity size={12} />Flight</span>, title: 'Ball flights in 3D' },
          { id: 'dispersion', label: <span className="flex items-center gap-1"><Target size={12} />Dispersion</span>, title: 'Landing spots from above; the camera fits the spread' }
        ]} />
        {prefs.mode === 'flight' && (
          <Seg value={prefs.preset} onChange={choosePreset} options={PRESETS.map((p) => ({ id: p.id, label: p.label, title: p.title }))} />
        )}
        <button onClick={() => sceneRef.current?.replay()} title="Fly the selected shot again" className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] text-white/70 border border-white/10 hover:bg-white/10"><Play size={12} />Replay</button>
        <Seg value={prefs.scope} onChange={(s) => setPrefs((p) => ({ ...p, scope: s }))} options={[
          { id: 'club', label: scopeClub !== NO_CLUB ? `This club (${clubLabel(scopeClub)})` : 'No club', title: 'Only shots with this club' },
          { id: 'all', label: 'All today', title: 'Every shot today' }
        ]} />
        <div className="flex flex-wrap items-center justify-center gap-0.5">
          {([
            ['scores', 'Scores', <Eye key="i" size={13} />],
            ['shots', 'Shots', <ListOrdered key="i" size={13} />],
            ['shot', 'Shot', <LayoutGrid key="i" size={13} />],
            ['club', 'Club data', <Gauge key="i" size={13} />],
            ['spread', 'Spread', <Crosshair key="i" size={13} />],
            ...extraPanels.map((p) => [p.id, p.label, p.icon] as [string, string, React.ReactNode])
          ] as Array<[string, string, React.ReactNode]>).map(([id, label, icon]) => (
            <button key={id} onClick={() => setOpen(id, !prefs.open[id])} title={`${prefs.open[id] ? 'Hide' : 'Show'} ${label}`}
              className={cn('flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] whitespace-nowrap', prefs.open[id] ? 'text-gold-300 bg-gold-500/10' : 'text-white/40 hover:text-white hover:bg-white/10')}>
              {icon}{label}
            </button>
          ))}
          <button onClick={() => { resetPanelPositions(); setResetKey((k) => k + 1); setPrefs((p) => ({ ...p, open: DEFAULT_PREFS.open })) }} title="Put the popups back where they started"
            className="p-1.5 rounded-lg text-white/40 hover:text-white hover:bg-white/10"><RotateCcw size={13} /></button>
        </div>
      </div>

      <div className="absolute bottom-3 right-3 z-0 px-3 py-1 rounded-full bg-black/35 text-[10px] text-white/40 pointer-events-none">
        Drag to turn · right-drag to move · scroll to zoom · click a landing spot to pick a shot
      </div>
    </div>
  )
}
