/**
 * The Scorecard's shot plot (Brendan, Nov 30 2026). Every shot is drawn as
 * its miss: left/right (offline) across, long/short of the carry it was aimed
 * at up and down, so the target is always the centre and clubs can share one
 * plot. Same scale both ways, so the spread looks the way it really is.
 *
 *   This club / All today    which of today's shots to show
 *   History                  none, 7 days, 30 days or everything, for the
 *                            same club (or every club with All)
 *   Spread                   1 SD and 2 SD dispersion ellipses + average miss
 *
 * Under the plot: today vs history numbers (average miss, spread, shots
 * near the target, how left/right and long/short go together) and the grade
 * per session with its trend line. The maths is in lib/scorecard/analysis.ts.
 */
import React, { useEffect, useMemo, useState } from 'react'
import { Flag } from 'lucide-react'
import { cn } from '../../lib/utils/cn'
import {
  compareSpread, correlationText, gradeBySession, hitRate, linearFit, spread, type MissPoint, type Spread
} from '../../lib/scorecard/analysis'
import { poolKey } from '../../lib/scorecard/profile'
import { clubLabel } from '../../../../shared/clubs'
import { ClubBadge } from '../common/ClubBadge'
import { ArtIcon } from '../common/ArtIcon'
import { scDispersion } from '../common/artIcons'
import { plotBg } from './scorecardArt'

type Scope = 'club' | 'all'
type Range = 'off' | '7' | '30' | 'all'

const W = 640
const H = 340
/** Shots within this many yards of the target count as "near" */
const NEAR_YD = 10
const GOLD = '#c9a15a'
const CREAM = '#ecd9a8'

/** Round up to 5 / 10 / 20 / 25 / 50 … */
function niceCeil(v: number): number {
  const steps = [5, 10, 15, 20, 25, 30, 40, 50, 60, 80, 100, 150, 200]
  return steps.find((s) => s >= v) ?? Math.ceil(v / 50) * 50
}

function dirX(v: number): string {
  return Math.abs(v) < 0.5 ? 'on line' : `${Math.round(Math.abs(v))} ${v > 0 ? 'R' : 'L'}`
}
function dirY(v: number): string {
  return Math.abs(v) < 0.5 ? 'pin high' : `${Math.round(Math.abs(v))} ${v > 0 ? 'long' : 'short'}`
}

function daysBefore(date: string, days: number): string {
  const d = date ? new Date(`${date}T12:00:00`) : new Date()
  d.setDate(d.getDate() - days)
  return d.toISOString().slice(0, 10)
}

function Chip({ on, onClick, children, title }: { on: boolean; onClick: () => void; children: React.ReactNode; title?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={on}
      className={cn(
        'flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[11px] transition-colors',
        on ? 'bg-gold-500 text-forest-950 font-semibold' : 'text-white/50 hover:text-white hover:bg-white/5'
      )}
    >
      {children}
    </button>
  )
}

function StatRow({ label, today, history }: { label: string; today: string; history?: string }) {
  return (
    <div className="contents">
      <span className="text-white/45">{label}</span>
      <span className="text-right text-white/85 tabular-nums">{today}</span>
      {history !== undefined && <span className="text-right text-gold-300/70 tabular-nums">{history}</span>}
    </div>
  )
}

/** Small line chart: grade per session with its trend line */
function TrendChart({ points }: { points: Array<{ date: string; grade: number; shots: number }> }) {
  if (points.length < 2) {
    return <p className="text-[11px] text-white/35">The grade trend appears after two sessions.</p>
  }
  const w = 600
  const h = 70
  const lo = Math.max(0, Math.floor(Math.min(...points.map((p) => p.grade)) / 10) * 10 - 5)
  const hi = Math.min(100, Math.ceil(Math.max(...points.map((p) => p.grade)) / 10) * 10 + 5)
  const px = (i: number): number => 6 + (i / (points.length - 1)) * (w - 12)
  const py = (g: number): number => h - 6 - ((g - lo) / Math.max(1, hi - lo)) * (h - 12)
  const fit = linearFit(points.map((p, i) => ({ x: i, y: p.grade })))
  const last = points[points.length - 1]
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline gap-2 text-[11px]">
        <span className="text-white/45">Grade per session</span>
        {fit && (
          <span className={cn('font-semibold', fit.slope >= 0.25 ? 'text-emerald-300' : fit.slope <= -0.25 ? 'text-amber-300' : 'text-white/60')}>
            {fit.slope >= 0 ? '+' : ''}{fit.slope.toFixed(1)} per session
          </span>
        )}
        <span className="text-white/30">{points.length} sessions · latest {Math.round(last.grade)}</span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-[70px]" preserveAspectRatio="none" aria-label="Grade per session">
        {[lo, (lo + hi) / 2, hi].map((g) => <line key={g} x1={0} x2={w} y1={py(g)} y2={py(g)} stroke="white" strokeOpacity={0.06} />)}
        {fit && (
          <line
            x1={px(0)} y1={py(fit.intercept)} x2={px(points.length - 1)} y2={py(fit.intercept + fit.slope * (points.length - 1))}
            stroke={GOLD} strokeOpacity={0.6} strokeDasharray="4 4" vectorEffect="non-scaling-stroke"
          />
        )}
        <polyline
          points={points.map((p, i) => `${px(i)},${py(p.grade)}`).join(' ')}
          fill="none" stroke={CREAM} strokeWidth={1.5} vectorEffect="non-scaling-stroke"
        />
        {points.map((p, i) => (
          <circle key={p.date} cx={px(i)} cy={py(p.grade)} r={i === points.length - 1 ? 3.5 : 2.5} fill={i === points.length - 1 ? '#22c55e' : CREAM}>
            <title>{`${p.date}: ${Math.round(p.grade)} (${p.shots} shots)`}</title>
          </circle>
        ))}
      </svg>
    </div>
  )
}

function EllipseShape({ s, k, toX, toY, scale, stroke, dash, opacity }: {
  s: Spread; k: number; toX: (x: number) => number; toY: (y: number) => number; scale: number
  stroke: string; dash?: string; opacity: number
}) {
  const e = s.ellipse
  // y is drawn upward, so the angle flips
  return (
    <ellipse
      cx={toX(e.cx)} cy={toY(e.cy)} rx={Math.max(1, e.rx * k * scale)} ry={Math.max(1, e.ry * k * scale)}
      transform={`rotate(${-e.angleDeg} ${toX(e.cx)} ${toY(e.cy)})`}
      fill={k === 1 ? stroke : 'none'} fillOpacity={k === 1 ? 0.06 : 0}
      stroke={stroke} strokeOpacity={opacity} strokeWidth={1.5} strokeDasharray={dash}
    />
  )
}

export function ShotPlot({ today, history, historyLoading, selectedId, focusClub, date, targetLine }: {
  /** Today's graded shots as miss points */
  today: MissPoint[]
  /** Earlier sessions' shots as miss points */
  history: MissPoint[]
  historyLoading: boolean
  selectedId: string | null
  /** Club (key) for "This club": the selected shot's, else the club being hit; '' = No club */
  focusClub: string
  /** Today, YYYY-MM-DD */
  date: string
  /** "8i · target 134 yd" for the club being hit, shown before (and after) its first swing (Dec 5 2026) */
  targetLine?: string
}) {
  const [scope, setScope] = useState<Scope>('club')
  // History starts off: a club's map starts fresh (Dec 5 2026, Brendan); 7/30 days/All still a click away
  const [range, setRange] = useState<Range>('off')
  const [showSpread, setShowSpread] = useState(true)
  const pool = poolKey(focusClub)
  // A new club: its own shots only, fresh (no history), so the previous club's dots don't stay up
  useEffect(() => {
    setScope('club')
    setRange('off')
  }, [pool])

  const inScope = (p: MissPoint): boolean => scope === 'all' || poolKey(p.club) === pool
  const T = useMemo(() => today.filter(inScope), [today, scope, pool]) // eslint-disable-line react-hooks/exhaustive-deps
  const Hs = useMemo(() => {
    if (range === 'off') return []
    const from = range === 'all' ? '' : daysBefore(date, Number(range))
    return history.filter((p) => inScope(p) && p.date >= from)
  }, [history, range, date, scope, pool]) // eslint-disable-line react-hooks/exhaustive-deps

  const sT = useMemo(() => spread(T), [T])
  const sH = useMemo(() => spread(Hs), [Hs])
  const sAll = useMemo(() => spread([...Hs, ...T]), [Hs, T])
  const change = sT && sH ? compareSpread(sT, sH) : null
  const corr = sAll ? correlationText(sAll.r, sAll.n) : ''
  const sessions = useMemo(() => gradeBySession([...Hs, ...T]), [Hs, T])

  // One scale for both directions, big enough for every point and the 2 SD ellipses
  const ext = Math.max(
    8,
    ...[...T, ...Hs].map((p) => Math.max(Math.abs(p.x), Math.abs(p.y))),
    ...[sT, sH].filter((s): s is Spread => !!s).map((s) => Math.max(Math.abs(s.meanX), Math.abs(s.meanY)) + 2 * Math.max(s.ellipse.rx, s.ellipse.ry))
  )
  const R = niceCeil(ext * 1.08)
  const scale = Math.min((W / 2 - 34) / R, (H / 2 - 24) / R)
  const cx = W / 2
  const cy = H / 2
  const toX = (x: number): number => cx + x * scale
  const toY = (y: number): number => cy - y * scale
  const ringStep = R <= 15 ? 5 : R <= 40 ? 10 : R <= 80 ? 20 : 50
  const rings: number[] = []
  for (let r = ringStep; r <= R; r += ringStep) rings.push(r)

  const scopeLabel = pool === poolKey('') ? 'No club' : clubLabel(pool)
  const selected = today.find((p) => p.id === selectedId)
  const fmt = (v: number): string => (Math.abs(v) >= 10 ? Math.round(v).toString() : v.toFixed(1))

  return (
    <div className="flex flex-col gap-3">
      {/* Controls */}
      <div data-no-global-hotkeys className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h4 className="flex items-center gap-2 text-[11px] uppercase tracking-[0.08em] font-semibold text-gold-500">
          <ArtIcon src={scDispersion} size={16} className="text-gold-500" /> Shot plot
        </h4>
        <div className="flex items-center rounded-lg bg-black/25 p-0.5">
          <Chip on={scope === 'club'} onClick={() => setScope('club')} title="Only this club’s shots">
            <ClubBadge club={pool} size={16} selected={scope === 'club'} /> {scopeLabel}
          </Chip>
          <Chip on={scope === 'all'} onClick={() => setScope('all')} title="Every shot today, each against its own target">All today</Chip>
        </div>
        <div className="flex items-center rounded-lg bg-black/25 p-0.5" title="Add earlier sessions">
          <span className="px-2 text-[10px] text-white/35">History</span>
          {(['off', '7', '30', 'all'] as const).map((r) => (
            <Chip key={r} on={range === r} onClick={() => setRange(r)}>{r === 'off' ? 'Off' : r === 'all' ? 'All' : `${r} days`}</Chip>
          ))}
        </div>
        <Chip on={showSpread} onClick={() => setShowSpread(!showSpread)} title="Dispersion ellipses (1 and 2 SD) and the average miss">Spread</Chip>
        <span className="flex-1" />
        {targetLine && scope === 'club' && (
          <span className="flex items-center gap-1 text-[11px] font-semibold text-gold-300 tabular-nums" title="The distance a 100 shot with this club carries for you">
            <Flag size={12} /> {targetLine}
          </span>
        )}
        <span className="text-[10px] text-white/35">
          {historyLoading ? 'Loading history…' : `${T.length} today${range !== 'off' ? ` · ${Hs.length} earlier` : ''}`}
        </span>
      </div>

      {/* Plot */}
      <div className="relative rounded-xl overflow-hidden border border-gold-500/20 bg-forest-950" style={{ backgroundImage: `linear-gradient(rgba(15,21,18,0.72), rgba(15,21,18,0.72)), url(${plotBg})`, backgroundSize: 'cover', backgroundPosition: 'center' }}>
        <svg viewBox={`0 0 ${W} ${H}`} className="block w-full h-auto" role="img" aria-label={`Shot plot: ${scope === 'all' ? 'all of today' : scopeLabel}`}>
          {/* Distance rings around the target */}
          {rings.map((r) => (
            <g key={r}>
              <circle cx={cx} cy={cy} r={r * scale} fill="none" stroke={GOLD} strokeOpacity={0.16} />
              <text x={cx + r * scale * 0.71 + 3} y={cy - r * scale * 0.71 - 3} fill={GOLD} fillOpacity={0.45} fontSize={10}>{r} yd</text>
            </g>
          ))}
          <line x1={cx} x2={cx} y1={8} y2={H - 8} stroke={GOLD} strokeOpacity={0.22} strokeDasharray="3 5" />
          <line x1={14} x2={W - 14} y1={cy} y2={cy} stroke={GOLD} strokeOpacity={0.22} strokeDasharray="3 5" />
          <text x={cx} y={16} textAnchor="middle" fill={CREAM} fillOpacity={0.5} fontSize={10}>LONG</text>
          <text x={cx} y={H - 8} textAnchor="middle" fill={CREAM} fillOpacity={0.5} fontSize={10}>SHORT</text>
          <text x={16} y={cy - 6} fill={CREAM} fillOpacity={0.5} fontSize={10}>LEFT</text>
          <text x={W - 16} y={cy - 6} textAnchor="end" fill={CREAM} fillOpacity={0.5} fontSize={10}>RIGHT</text>

          {/* Spread */}
          {showSpread && sH && <EllipseShape s={sH} k={1} toX={toX} toY={toY} scale={scale} stroke={CREAM} dash="5 4" opacity={0.55} />}
          {showSpread && sT && <EllipseShape s={sT} k={2} toX={toX} toY={toY} scale={scale} stroke={GOLD} dash="2 4" opacity={0.45} />}
          {showSpread && sT && <EllipseShape s={sT} k={1} toX={toX} toY={toY} scale={scale} stroke={GOLD} opacity={0.85} />}

          {/* Shots: history faint, today gold, the selected shot green */}
          {Hs.map((p) => (
            <circle key={`h${p.date}${p.id}`} cx={toX(p.x)} cy={toY(p.y)} r={3} fill={CREAM} fillOpacity={0.28}>
              <title>{`${p.date} · ${clubLabel(p.club) || 'No club'} · ${dirX(p.x)}, ${dirY(p.y)}${p.grade !== undefined ? ` · ${Math.round(p.grade)}` : ''}`}</title>
            </circle>
          ))}
          {T.filter((p) => p.id !== selectedId).map((p) => (
            <circle key={p.id} cx={toX(p.x)} cy={toY(p.y)} r={5} fill={GOLD} stroke="#0f1512" strokeWidth={1.5}>
              <title>{`Today · ${clubLabel(p.club) || 'No club'} · ${dirX(p.x)}, ${dirY(p.y)}${p.grade !== undefined ? ` · ${Math.round(p.grade)}` : ''}`}</title>
            </circle>
          ))}

          {/* Average miss */}
          {showSpread && sH && <path d={`M${toX(sH.meanX) - 6} ${toY(sH.meanY)}h12M${toX(sH.meanX)} ${toY(sH.meanY) - 6}v12`} stroke={CREAM} strokeOpacity={0.7} strokeWidth={1.5} />}
          {showSpread && sT && <path d={`M${toX(sT.meanX) - 7} ${toY(sT.meanY) - 7}l14 14M${toX(sT.meanX) + 7} ${toY(sT.meanY) - 7}l-14 14`} stroke={GOLD} strokeWidth={2} />}

          {/* Target */}
          <circle cx={cx} cy={cy} r={5} fill={CREAM} />
          <circle cx={cx} cy={cy} r={9} fill="none" stroke={CREAM} strokeOpacity={0.5} />

          {selected && (scope === 'all' || poolKey(selected.club) === pool) && (
            <g>
              <circle cx={toX(selected.x)} cy={toY(selected.y)} r={11} fill="none" stroke="#22c55e" strokeOpacity={0.5} strokeWidth={2} />
              <circle cx={toX(selected.x)} cy={toY(selected.y)} r={6.5} fill="#22c55e" stroke="#000" strokeWidth={1.5} />
              <text
                x={toX(selected.x) + (selected.x > R * 0.6 ? -14 : 14)} y={toY(selected.y) - 10}
                textAnchor={selected.x > R * 0.6 ? 'end' : 'start'} fill="#86efac" fontSize={12} fontWeight={600}
              >
                {dirX(selected.x)} · {dirY(selected.y)}
              </text>
            </g>
          )}
        </svg>
        {T.length + Hs.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-xs text-white/45">
            {scope === 'club'
              ? `No ${scopeLabel === 'No club' ? 'no-club' : scopeLabel} shots with carry yet. Try All today, or turn history on.`
              : 'Shots with a carry number show here.'}
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-white/45">
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#22c55e]" /> Selected shot</span>
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-gold-500" /> Today</span>
        {range !== 'off' && <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-gold-300/40" /> Earlier sessions</span>}
        {showSpread && <span>Solid ring: today’s 1 SD spread (about 4 in 10 shots) · dotted: 2 SD (about 9 in 10){range !== 'off' ? ' · dashed: history 1 SD' : ''} · ✕ today’s average · + history average</span>}
      </div>

      {/* Numbers */}
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 gap-y-1 text-[11px] content-start">
          <span className="text-[10px] uppercase tracking-wider text-white/30">{scope === 'all' ? 'All clubs' : scopeLabel}</span>
          <span className="text-right text-[10px] uppercase tracking-wider text-white/30">Today</span>
          <span className="text-right text-[10px] uppercase tracking-wider text-white/30">{range === 'off' ? '' : 'History'}</span>
          <StatRow label="Shots" today={String(T.length)} history={range === 'off' ? '' : String(Hs.length)} />
          <StatRow label="Average miss" today={sT ? `${dirX(sT.meanX)}, ${dirY(sT.meanY)}` : '—'} history={range === 'off' ? '' : sH ? `${dirX(sH.meanX)}, ${dirY(sH.meanY)}` : '—'} />
          <StatRow label="Left/right spread (SD)" today={sT ? `${fmt(sT.sdX)} yd` : '—'} history={range === 'off' ? '' : sH ? `${fmt(sH.sdX)} yd` : '—'} />
          <StatRow label="Long/short spread (SD)" today={sT ? `${fmt(sT.sdY)} yd` : '—'} history={range === 'off' ? '' : sH ? `${fmt(sH.sdY)} yd` : '—'} />
          <StatRow label={`Within ${NEAR_YD} yd of target`} today={T.length ? `${Math.round(hitRate(T, NEAR_YD) * 100)}%` : '—'} history={range === 'off' ? '' : Hs.length ? `${Math.round(hitRate(Hs, NEAR_YD) * 100)}%` : '—'} />
        </div>
        <div className="flex flex-col gap-2 text-[11px]">
          {change && (
            <p className="text-white/70 leading-snug">
              Today’s spread is{' '}
              <span className={cn('font-semibold', change.areaChange <= -0.1 ? 'text-emerald-300' : change.areaChange >= 0.1 ? 'text-amber-300' : 'text-white')}>
                {Math.abs(change.areaChange) < 0.1 ? 'about the same as' : `${Math.round(Math.abs(change.areaChange) * 100)}% ${change.areaChange < 0 ? 'tighter than' : 'wider than'}`}
              </span>{' '}
              your history; the average miss moved {change.shiftText}.
            </p>
          )}
          {corr && <p className="text-gold-300/80 leading-snug">{corr} ({sAll!.n} shots).</p>}
          {!sT && <p className="text-white/35">Spread and averages appear after 3 shots.</p>}
          <TrendChart points={sessions} />
        </div>
      </div>
    </div>
  )
}
