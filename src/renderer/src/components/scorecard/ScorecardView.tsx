/**
 * Scorecard (beta). Rebuilt Nov 30 2026 in the SendASwing art style: forest
 * green and gold, art from the gallery (components/scorecard/scorecardArt.ts,
 * icons in common/artIcons.ts). Top to bottom:
 *   header   — title over the ball-flight banner, Live/Test, Enter shot
 *   scores   — three medallions: Session (overall), This club, No club
 *   main     — shots today (left) · shot plot with history + analysis and the
 *              shot's numbers (middle) · the shot's grade (right)
 *   below    — session grades per club, then "Your numbers" per club
 * Scoring comes from the registered engine (lib/scorecard/engine.ts — Target
 * Grade v3 since Nov 30 2026: numbers filled in by the engine show with *,
 * "What happened" names the cause of each miss, the session panel shows the
 * session's pattern and each club's target over time). Engines with `gradeSession` grade the whole session at
 * once; older per-shot engines (`score`) still work.
 *
 * The session lives in store/scorecardStore.ts (shared with Capture's strip)
 * and is saved to <DB>/<Player>/<date>/scorecard.json; learned numbers in
 * <DB>/<Player>/scorecard.json, the no-club pattern in
 * <DB>/scorecard-noclub.json. Picking a club is optional; there's no
 * calibration — every score runs from the first shot. History for the plot
 * comes from every earlier session file (lib/scorecard/useScorecardHistory.ts).
 * Screen-scan capture of sim data comes later (lib/scorecard/simLayouts.ts).
 */
import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { Plus, ScanLine, PlugZap, Trash2, X, Flag, Trophy, ChevronDown, ChevronRight, Box } from 'lucide-react'
import { cn } from '../../lib/utils/cn'
import { scoringContext, useScorecardStore } from '../../store/scorecardStore'
import { useLaunchMonitorStore } from '../../store/launchMonitorStore'
import { useUiStore } from '../../store/uiStore'
import { clubTarget } from '../../lib/scorecard/engines/targetGrade'
import { useScorecard, gradeColor } from '../../lib/scorecard/useScorecard'
import { useScorecardHistory } from '../../lib/scorecard/useScorecardHistory'
import { missPoint, type MissPoint } from '../../lib/scorecard/analysis'
import { CALIBRATED_SHOTS, clubShotCount, expectedFor, fmtNum, poolKey, type ClubAggs, type Deviation } from '../../lib/scorecard/profile'
import { ScorecardIntro } from './ScorecardIntro'
import { HandednessPrompt } from './HandednessPrompt'
import { useRating } from '../../lib/scorecard/useRating'
import type { Rating } from '../../lib/scorecard/rating'
import { ClubPicker } from './ClubPicker'
import { ShotPlot } from './ShotPlot'
import { ClubBadge } from '../common/ClubBadge'
import { ArtIcon } from '../common/ArtIcon'
import { scBell, scCarry, scDispersion, scLaunch, scSpeed, scSpin, scStrike, scTarget } from '../common/artIcons'
import { banner, emptyShots, strikeFace } from './scorecardArt'
import { selectClub } from '../../lib/clubSelection'
import { CLUBS, NO_CLUB, clubLabel, clubName, sortClubs } from '../../../../shared/clubs'
import {
  METRIC_FIELDS, type ClubSessionGrade, type SessionGrade, type Shot, type ShotMetrics, type ShotScore, type ShotDiagnosis
} from '../../lib/scorecard/types'

const GOLD = '#c9a15a'

/**
 * 3D range view (Dec 8 2026, preview): a switch in the header, off by default.
 * Loaded only when switched on, so three.js costs nothing in the classic view.
 */
const RangeView = lazy(() => import('./range3d/RangeView'))
const VIEW_KEY = 'sas-scorecard-view'

function fmt(v: number | undefined, unit: string): string {
  if (v === undefined || Number.isNaN(v)) return '—'
  const n = Math.abs(v) >= 100 ? Math.round(v).toLocaleString() : v.toFixed(1).replace(/\.0$/, '')
  return unit && unit !== '°' ? `${n} ${unit}` : `${n}${unit}`
}

function Bar({ value, tone = 'green' }: { value: number; tone?: 'green' | 'gold' }) {
  return (
    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
      <div className={cn('h-full rounded-full', tone === 'gold' ? 'bg-gold-500' : 'bg-accent-500')} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  )
}

/** Card in the Scorecard style */
function Card({ title, icon, right, className, children }: {
  title?: React.ReactNode; icon?: string; right?: React.ReactNode; className?: string; children: React.ReactNode
}) {
  return (
    <section className={cn('rounded-2xl bg-forest-850 border border-white/[0.07] p-4 min-w-0', className)}>
      {(title || right) && (
        <div className="flex items-center gap-2 mb-3">
          {title && (
            <h3 className="flex items-center gap-2 text-[11px] uppercase tracking-[0.08em] font-semibold text-gold-500">
              {icon && <ArtIcon src={icon} size={16} className="text-gold-500" />}{title}
            </h3>
          )}
          <span className="flex-1" />
          {right}
        </div>
      )}
      {children}
    </section>
  )
}

/** A grade in a gold ring with ticks, like the art icons */
export function GradeRing({ value, size = 84, muted = false }: { value: number | undefined; size?: number; muted?: boolean }) {
  const has = value !== undefined
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className={cn('shrink-0', has ? gradeColor(value) : 'text-gold-300/40')} aria-label={has ? `Grade ${Math.round(value!)}` : 'No grade yet'}>
      <circle cx="50" cy="50" r="42" fill="none" stroke={muted || !has ? GOLD : 'currentColor'} strokeOpacity={muted || !has ? 0.55 : 0.9} strokeWidth={2.4} />
      <path d="M50 2v7M50 91v7M2 50h7M91 50h7" stroke={GOLD} strokeWidth={2.4} />
      <text x="50" y="50" dy="0.36em" textAnchor="middle" fill="currentColor" fontFamily="Georgia, 'Times New Roman', serif" fontWeight={700} fontSize={has ? 36 : 30}>
        {has ? Math.round(value!) : '—'}
      </text>
    </svg>
  )
}

/**
 * What happened on one shot (Dec 4 2026, Brendan): the one-line summary first
 * ("Push hook, missed 20 yd left because…"), the full reasoning folded under Why.
 */
export function WhatHappened({ d, compact = false }: { d: ShotDiagnosis; compact?: boolean }) {
  const onTarget = /^On target/.test(d.summary)
  const line = d.line ?? d.summary
  return (
    <div className={cn('flex flex-col gap-1 rounded-xl border px-3', compact ? 'py-2' : 'py-2.5', onTarget ? 'bg-emerald-500/[0.06] border-emerald-400/25' : 'bg-amber-400/[0.07] border-amber-400/30')}>
      {!compact && <span className="text-[10px] uppercase tracking-wider font-semibold text-amber-200/75">What happened</span>}
      <span className={cn('text-white/90 leading-snug', compact ? 'text-[13px]' : 'text-sm')}>{line}</span>
      {d.line && !onTarget && (
        <details className="group">
          <summary className="cursor-pointer select-none text-[11px] text-white/40 hover:text-white/70 list-none">
            <span className="group-open:hidden">Why ›</span><span className="hidden group-open:inline">Why ⌄</span>
          </summary>
          <p className="mt-1 text-[11px] text-white/60 leading-snug">{d.summary}</p>
          {d.causes.length > 1 && (
            <ul className="flex flex-col gap-0.5 mt-1">
              {d.causes.slice(0, 4).map((c, i) => (
                <li key={i} className="text-[11px] text-white/50 leading-snug">
                  <span className="text-white/70 tabular-nums">{Math.round(Math.hypot(c.sideYd, c.depthYd))} yd</span> · {c.text}
                </li>
              ))}
            </ul>
          )}
        </details>
      )}
    </div>
  )
}

/** One of the scores at the top (big = All-time and Session, Dec 4 2026) */
function ScoreMedallion({ kicker, icon, value, title, lines, badge, big = false }: {
  kicker: string; icon?: string; value: number | undefined; title: React.ReactNode; lines: React.ReactNode[]; badge?: React.ReactNode; big?: boolean
}) {
  return (
    <div className={cn('flex items-center gap-4 rounded-2xl border min-w-0', big ? 'bg-forest-850 border-gold-500/40 px-5 py-4' : 'bg-forest-850/70 border-gold-500/15 px-4 py-2.5')}>
      <GradeRing value={value} size={big ? 104 : 60} />
      <div className="min-w-0 flex flex-col gap-0.5">
        <span className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.08em] font-semibold text-gold-500">
          {icon && <ArtIcon src={icon} size={14} className="text-gold-500" />}{kicker}
        </span>
        <span className="flex items-center gap-2 text-[15px] text-white/90 truncate">{badge}{title}</span>
        {lines.filter(Boolean).map((l, i) => <span key={i} className="text-xs text-white/50 leading-snug">{l}</span>)}
      </div>
    </div>
  )
}

function ManualEntry({ clubs, defaultClub, onAdd, onClose }: {
  clubs: string[]
  defaultClub: string
  onAdd: (s: Omit<Shot, 'id' | 'at' | 'player'>) => void
  onClose: () => void
}) {
  // '' = no club (optional): graded in the no-club pool
  const [club, setClub] = useState(defaultClub)
  useEffect(() => { setClub(defaultClub) }, [defaultClub])
  const [target, setTarget] = useState('')
  const [values, setValues] = useState<Record<string, string>>({})

  const add = () => {
    const metrics: ShotMetrics = {}
    for (const f of METRIC_FIELDS.filter((x) => !x.more)) {
      const raw = values[f.key]?.trim()
      if (raw) {
        const n = Number(raw)
        if (!Number.isNaN(n)) metrics[f.key] = n
      }
    }
    onAdd({ source: 'manual', club, target: target ? Number(target) || undefined : undefined, metrics })
    setValues({})
  }

  const input = 'h-8 w-full px-2 rounded-md bg-forest-950 border border-white/10 text-sm text-white/85 outline-none focus:border-gold-500/60'
  return (
    <div data-no-global-hotkeys className="rounded-2xl bg-forest-850 border border-gold-500/25 p-4 flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold text-gold-300">Enter a shot by hand</h3>
        <span className="text-xs text-white/40">Ball speed and carry are needed for a grade; offline, smash and descent make it complete. Offline: + = right.</span>
        <div className="flex-1" />
        <button onClick={onClose} className="p-1 rounded text-white/40 hover:text-white hover:bg-white/10" aria-label="Close"><X size={14} /></button>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-2">
        <label className="flex flex-col gap-1 text-[11px] text-white/45">Club
          <select value={club} onChange={(e) => setClub(e.target.value)} className={input}>
            <option value="">No club</option>
            {/* The bag first, then every other club */}
            {sortClubs([...new Set([...clubs, ...(club ? [club] : [])])]).map((c) => <option key={c} value={c}>{clubLabel(c)}</option>)}
            <option disabled>──────</option>
            {CLUBS.filter((c) => !clubs.includes(c.key) && c.key !== club).map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-white/45">Target (yd)
          <input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} className={input} />
        </label>
        {METRIC_FIELDS.filter((x) => !x.more).map((f) => (
          <label key={f.key} className="flex flex-col gap-1 text-[11px] text-white/45">
            {f.label}{f.unit ? ` (${f.unit})` : ''}
            <input
              inputMode="decimal"
              value={values[f.key] ?? ''}
              onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
              onKeyDown={(e) => { if (e.key === 'Enter') add() }}
              className={input}
            />
          </label>
        ))}
      </div>
      <div className="flex justify-end">
        <button onClick={add} className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-accent-500 text-black text-xs font-semibold hover:bg-accent-400">
          <Plus size={13} /> Add shot
        </button>
      </div>
    </div>
  )
}

/** The headline numbers, with art icons; the rest fold out under "More numbers" */
const HEADLINE: Array<{ key: keyof ShotMetrics; icon: string }> = [
  { key: 'carry', icon: scCarry },
  { key: 'offline', icon: scDispersion },
  { key: 'ballSpeed', icon: scSpeed },
  { key: 'smashFactor', icon: scStrike },
  { key: 'launchAngle', icon: scLaunch },
  { key: 'spinRate', icon: scSpin }
]

export function MetricTiles({ shot, devs, requires, filled, estimated, expectedRoll }: {
  shot: Shot | null
  devs: Deviation[]
  requires?: Array<keyof ShotMetrics>
  /** Engine v3: the shot's numbers with gaps filled in; `estimated` = the filled ones (shown with *) */
  filled?: ShotMetrics
  estimated?: Array<keyof ShotMetrics>
  /** Engine v3: expected roll on a level fairway (supplementary) */
  expectedRoll?: number
}) {
  const [more, setMore] = useState(false)
  const anyEstimated = !!shot && !!estimated?.some((k) => shot.metrics[k] === undefined)
  const tile = (key: keyof ShotMetrics, icon?: string, small = false) => {
    const f = METRIC_FIELDS.find((x) => x.key === key)
    if (!f) return null
    const read = shot?.metrics[key]
    // Read from the sim, or filled in (*) by the engine — never replaced
    const isEst = read === undefined && !!estimated?.includes(key) && filled?.[key] !== undefined
    const v = read ?? (isEst ? filled![key] : undefined)
    const missing = !!shot && !!requires?.includes(key) && v === undefined
    const d = devs.find((x) => x.metric === key)
    const diff = d ? d.value - d.usual : 0
    return (
      <div
        key={key}
        title={isEst ? 'Filled in by the Scorecard (not read from the sim)' : d?.text}
        className={cn(
          'grid grid-cols-[auto_1fr] items-center gap-x-3 rounded-xl bg-forest-950/70 border px-3 py-2.5 min-w-0',
          missing ? 'border-amber-400/50' : d ? 'border-amber-300/30' : 'border-white/[0.07]'
        )}
      >
        {icon ? <ArtIcon src={icon} size={small ? 18 : 26} className="row-span-3 text-gold-500" /> : <span className="row-span-3" />}
        <span className="text-[11px] text-white/45 truncate">{f.label}</span>
        <span className={cn('font-serif font-semibold leading-tight truncate', small ? 'text-base' : 'text-xl', v === undefined ? 'text-white/20' : 'text-white/90')}>
          {v === undefined ? '—' : fmt(v, '').replace(/ $/, '')}
          {isEst && <span className="text-gold-400">*</span>}
          {v !== undefined && f.unit && <small className="ml-1 font-sans text-xs font-normal text-white/40">{f.unit}</small>}
        </span>
        <span className="text-[11px] text-amber-300/90 truncate min-h-[14px]">
          {d ? `${diff > 0 ? '+' : '−'}${fmtNum(Math.abs(diff), f.unit)} vs usual` : missing ? 'Needed for a grade' : ''}
        </span>
      </div>
    )
  }
  // The core numbers always (— when missing); the extra ones only when the shot has them
  const rest = METRIC_FIELDS.filter((f) => !HEADLINE.some((h) => h.key === f.key) && (!f.more || shot?.metrics[f.key] !== undefined || filled?.[f.key] !== undefined))
  return (
    <div className="flex flex-col gap-2">
      <div className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">
        {HEADLINE.map((h) => tile(h.key, h.icon))}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <button onClick={() => setMore(!more)} className="flex items-center gap-1 text-[11px] text-white/45 hover:text-white">
          {more ? <ChevronDown size={12} /> : <ChevronRight size={12} />} More numbers
        </button>
        {anyEstimated && <span className="text-[11px] text-white/40"><span className="text-gold-400">*</span> filled in by the Scorecard, not read from the sim</span>}
        {expectedRoll !== undefined && (
          <span className="text-[11px] text-white/35" title="Supplementary only: roll never counts in a grade">
            Roll: expected {Math.round(expectedRoll)} yd on a level fairway
            {shot?.metrics.total !== undefined && shot.metrics.carry !== undefined ? ` · sim ${Math.round(shot.metrics.total - shot.metrics.carry)} yd` : ''}
          </span>
        )}
      </div>
      {more && (
        <div className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(130px,1fr))]">
          {rest.map((f) => tile(f.key, undefined, true))}
          {shot?.extra && Object.entries(shot.extra).map(([k, v]) => (
            <div key={k} className="rounded-xl bg-forest-950/70 border border-white/[0.07] px-3 py-2">
              <p className="text-[11px] text-white/45">{k}</p>
              <p className="font-serif text-base font-semibold text-white/90">{String(v)}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function ScoreBreakdown({ score }: { score: ShotScore }) {
  return (
    <div className="flex flex-col gap-3">
      {score.breakdown.map((b) => (
        <div key={b.label} className={cn('flex flex-col gap-1', b.value === undefined && 'opacity-60')}>
          <div className="flex justify-between text-xs"><span className="text-white/65">{b.label}</span><span className="font-semibold text-white/85 tabular-nums">{b.value !== undefined ? Math.round(b.value) : '—'}</span></div>
          {b.value !== undefined ? <Bar value={b.value} /> : <div className="h-1.5 rounded-full border border-dashed border-white/15" />}
          {b.detail && <p className="text-[11px] text-white/40">{b.detail}</p>}
        </div>
      ))}
      {score.notes && <p className="text-xs text-white/50">{score.notes}</p>}
    </div>
  )
}

function ClubCard({ c }: { c: ClubSessionGrade }) {
  const waiting = c.test && c.grade === undefined
  return (
    <div className={cn('rounded-xl bg-forest-950/70 border px-3 py-3 flex flex-col gap-2', c.flags.length ? 'border-amber-400/40' : 'border-white/[0.07]')}>
      <div className="flex items-center gap-2">
        <ClubBadge club={c.club} size={28} />
        <span className="flex flex-col min-w-0">
          <span className="text-sm font-semibold text-white/90 truncate">{clubName(c.club) || clubLabel(c.club)}</span>
          <span className="text-[11px] text-white/40">{c.shots} shot{c.shots === 1 ? '' : 's'}{c.provisional && c.grade !== undefined ? ' · provisional' : ''}</span>
        </span>
        <div className="flex-1" />
        <span className={cn('font-serif text-3xl font-bold leading-none', gradeColor(c.grade))}>{c.grade !== undefined ? Math.round(c.grade) : '—'}</span>
        {c.band !== undefined && c.grade !== undefined && <span className="text-[10px] text-white/30">±{Math.round(c.band)}</span>}
      </div>
      {c.club !== NO_CLUB && c.vRef === undefined && <p className="text-[11px] text-white/40">Setting baseline: {c.shots} of 3 shots.</p>}
      {waiting && (
        <div className="flex flex-col gap-1">
          <div className="flex justify-between text-[11px] text-white/45"><span>Test</span><span>{c.test!.done} / {c.test!.total} shots</span></div>
          <Bar value={(c.test!.done / c.test!.total) * 100} tone="gold" />
        </div>
      )}
      {c.vRef !== undefined && (
        <p className="text-[11px] text-white/40">
          {c.summary ? 'Target' : 'Baseline'} {c.summary ? `${Math.round(c.expectedCarry ?? 0)} yd at ${c.vRef.toFixed(1).replace(/\.0$/, '')} mph` : `${c.vRef.toFixed(1).replace(/\.0$/, '')} mph → target ${Math.round(c.expectedCarry ?? 0)} yd`}
          {c.running !== undefined && <> · running <span className="text-white/70">{Math.round(c.running)}</span></>}
        </p>
      )}
      {c.targetTrack && c.targetTrack.length >= 2 && <TargetTrack track={c.targetTrack} />}
      {c.summary && (
        <p className={cn('text-[11px] leading-snug', c.pattern ? 'text-amber-100/85' : 'text-white/55')}>{c.summary}</p>
      )}
      {c.club === NO_CLUB && c.running !== undefined && <p className="text-[11px] text-white/40">Running <span className="text-white/70">{Math.round(c.running)}</span> · graded by ball flight</p>}
      {!waiting && c.breakdown.length > 0 && (
        <div className="flex flex-col gap-1">
          {c.breakdown.map((b) => (
            <div key={b.label} className="flex items-center gap-2 text-[11px]" title={b.detail}>
              <span className="w-36 shrink-0 text-white/50 truncate">{b.label} <span className="text-white/25">{Math.round(b.weight * 100)}%</span></span>
              <div className="flex-1"><Bar value={b.value} tone="gold" /></div>
              <span className="w-7 text-right text-white/70 tabular-nums">{Math.round(b.value)}</span>
            </div>
          ))}
        </div>
      )}
      {c.flags.map((f) => <p key={f} className="flex items-start gap-1 text-[11px] text-amber-300/80"><Flag size={11} className="mt-0.5 shrink-0" />{f}</p>)}
    </div>
  )
}

/** Target over time for one club (engine v3): a small line + first → now. */
function TargetTrack({ track }: { track: NonNullable<ClubSessionGrade['targetTrack']> }) {
  const pts = track.slice(-12)
  const vals = pts.map((p) => p.target)
  const lo = Math.min(...vals)
  const hi = Math.max(...vals)
  const span = Math.max(1, hi - lo)
  const W = 120
  const H = 22
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${(i / Math.max(1, pts.length - 1)) * W},${H - 2 - ((p.target - lo) / span) * (H - 4)}`).join(' ')
  const first = pts[0]
  const last = pts[pts.length - 1]
  return (
    <div className="flex items-center gap-2 text-[11px] text-white/45" title={pts.map((p) => `${p.date}: ${Math.round(p.target)} yd at ${p.ballSpeed} mph (${p.shots} shots)`).join('\n')}>
      <svg width={W} height={H} className="shrink-0"><path d={path} fill="none" stroke={GOLD} strokeWidth={1.5} /></svg>
      <span>Target {Math.round(first.target)} → {Math.round(last.target)} yd over {pts.length} sessions</span>
    </div>
  )
}

function SessionPanel({ session }: { session: SessionGrade }) {
  if (session.clubs.length === 0) return null
  const o = session.overall
  return (
    <Card title="Session grades" icon={scTarget} right={<span className="text-[11px] text-white/35">{session.summary ? 'Each shot graded against its target when it was hit' : 'Every shot regraded against the session baseline'}</span>}>
      {session.summary && (
        <div className={cn('mb-3 rounded-xl border px-3 py-2.5', session.summary.pattern ? 'bg-amber-400/[0.07] border-amber-400/30' : 'bg-forest-950/70 border-white/[0.07]')}>
          <p className="text-[10px] uppercase tracking-wider font-semibold text-amber-200/75 mb-0.5">Session summary</p>
          <p className="text-xs text-white/85 leading-snug">{session.summary.text}</p>
        </div>
      )}
      {o && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 mb-3 text-[11px] text-white/50">
          <span>Overall <span className={cn('font-serif text-lg font-bold', gradeColor(o.grade))}>{Math.round(o.grade)}</span>{o.provisional && <span className="ml-1.5 text-[10px] uppercase tracking-wider text-amber-300/70">Provisional</span>}</span>
          {o.groups.map((g) => <span key={g.group}>{g.group} <span className="text-white/85 tabular-nums">{Math.round(g.grade)}</span> <span className="text-white/25">×{g.weight} · {g.shots}</span></span>)}
          {o.provisional && <span className="w-full text-white/30">Final once 3 club groups have 8+ shots each.</span>}
          {o.note && <span className="w-full text-gold-300/70">{o.note}</span>}
        </div>
      )}
      <div className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(260px,1fr))]">
        {session.clubs.map((c) => <ClubCard key={c.club} c={c} />)}
      </div>
    </Card>
  )
}

/** What the app has learned about this golfer, per club (saved sessions + today). */
/** All-time rating per club (lib/scorecard/rating.ts): the handicap replacement */
function AllTimeCard({ rating }: { rating: Rating }) {
  const shown = rating.clubs.filter((c) => c.shots >= 1)
  return (
    <Card title="All-time rating" icon={scBell} right={<span className="text-[11px] text-white/35">Every shot you’ve hit · average minus half the spread · harder to raise near the top · no-club shots count half for the club they look like</span>}>
      <div className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(170px,1fr))]">
        {shown.map((c) => (
          <div key={c.club} className="flex items-center gap-3 rounded-xl bg-forest-950/70 border border-white/[0.07] px-3 py-2">
            <ClubBadge club={c.club} size={28} />
            <div className="min-w-0 flex-1">
              <p className="text-xs text-white/75 truncate">{clubName(c.club) || clubLabel(c.club)}</p>
              <p className="text-[10px] text-white/40">{Math.round(c.shots)} shots · avg {Math.round(c.mean)} ±{Math.round(c.spread)}</p>
            </div>
            <span className={cn('font-serif text-xl font-bold tabular-nums', c.shots < 5 ? 'text-white/35' : gradeColor(c.rating))} title={c.shots < 5 ? 'Counts toward your rating from 5 shots' : undefined}>{Math.round(c.rating)}</span>
          </div>
        ))}
      </div>
    </Card>
  )
}

function YourNumbers({ learned, clubs }: { learned: ClubAggs; clubs: string[] }) {
  // The bag plus any other club with shots, longest first; OTHER and no club share one row (No club, last)
  const rows = sortClubs([...new Set([...clubs, ...Object.keys(learned)].map(poolKey))]).filter((c) => clubShotCount(learned, c) > 0)
  if (!rows.length) return null
  const cols: Array<keyof ShotMetrics> = ['carry', 'ballSpeed', 'smashFactor', 'launchAngle', 'spinRate', 'offline']
  return (
    <Card title="Your numbers" right={<span className="text-[11px] text-white/35">Learned from every session · each club apart · No club = overall pattern · typical ± spread</span>}>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-[10px] uppercase tracking-wider text-white/35">
              <th className="text-left font-medium px-3 py-2">Club</th>
              <th className="text-left font-medium px-3 py-2">Status</th>
              {cols.map((k) => <th key={k} className="text-right font-medium px-3 py-2">{METRIC_FIELDS.find((f) => f.key === k)?.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((club) => {
              const n = clubShotCount(learned, club)
              const exp = expectedFor(learned, club)
              return (
                <tr key={club} className="border-t border-white/[0.06]">
                  <td className="px-3 py-2 text-white/85 font-medium">
                    <span className="flex items-center gap-2"><ClubBadge club={club} size={22} />{clubName(club) || clubLabel(club)}</span>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {n >= CALIBRATED_SHOTS
                      ? <span className="text-emerald-300/80">Known · {n}</span>
                      : <span className="text-amber-300/80">Learning {n}/{CALIBRATED_SHOTS}</span>}
                  </td>
                  {cols.map((k) => {
                    const e = exp.find((x) => x.key === k)
                    return (
                      <td key={k} className="px-3 py-2 text-right text-white/75 whitespace-nowrap tabular-nums">
                        {e ? <>{fmtNum(e.mean, e.unit)}{e.n > 1 && <span className="text-white/30"> ±{fmtNum(e.sd, '')}</span>}</> : <span className="text-white/20">—</span>}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

function dayTitle(date: string): string {
  const d = date ? new Date(`${date}T12:00:00`) : new Date()
  return d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })
}

export function ScorecardView() {
  const { engine, clubs, bag, shots, session, learned, deviationsFor } = useScorecard()
  const history = useScorecardHistory()
  const { rating } = useRating()
  const currentClub = useScorecardStore((s) => s.currentClub)
  // Also sets Capture's club (one club for the session)
  const setClub = selectClub
  const addShotToStore = useScorecardStore((s) => s.addShot)
  const removeShot = useScorecardStore((s) => s.removeShot)
  const saveError = useScorecardStore((s) => s.saveError)
  const player = useScorecardStore((s) => s.player)
  const date = useScorecardStore((s) => s.date)
  const profilePath = useScorecardStore((s) => s.profilePath)
  const [scores, setScores] = useState<Record<string, ShotScore>>({})
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [entering, setEntering] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [view3d, setView3d] = useState<boolean>(() => localStorage.getItem(VIEW_KEY) === '3d')
  useEffect(() => { localStorage.setItem(VIEW_KEY, view3d ? '3d' : 'classic') }, [view3d])

  // Picking a new club (Dec 5 2026): the map and grade panel follow that club, fresh, until its
  // first shot; the last shot only shows when it's with the club being hit (or no club is picked)
  useEffect(() => { setSelectedId(null) }, [currentClub])
  const selected = useMemo(() => {
    const picked = shots.find((s) => s.id === selectedId)
    if (picked) return picked
    const last = shots[shots.length - 1] ?? null
    if (!last || !currentClub) return last
    return poolKey(last.club) === poolKey(currentClub) ? last : null
  }, [shots, selectedId, currentClub])
  const selectedNo = selected ? shots.indexOf(selected) + 1 : 0

  useEffect(() => {
    if (engine?.gradeSession && shots.length && !session) setError('The scoring engine failed on this session — see the DevTools console.')
    else if (session) setError(null)
  }, [engine, session, shots.length])

  const sg = selected && session ? session.shots[selected.id] : undefined
  const score: ShotScore | undefined = selected ? (session ? sg?.live : scores[selected.id]) : undefined
  const finalScore = sg?.final
  const devs = deviationsFor(selected)
  const strike = score?.breakdown.find((b) => b.label === 'Strike')

  /** Today's shots as miss points for the plot */
  const todayPoints = useMemo<MissPoint[]>(() => {
    const out: MissPoint[] = []
    for (const s of shots) {
      const g = session?.shots[s.id]
      const p = missPoint(s, g?.final ?? g?.live ?? scores[s.id], date, true)
      if (p) out.push(p)
    }
    return out
  }, [shots, session, scores, date])

  const listGrade = (s: Shot): number | undefined => (session ? session.shots[s.id]?.live?.total : scores[s.id]?.total)

  const addShot = async (partial: Omit<Shot, 'id' | 'at' | 'player'>) => {
    const before = shots
    const shot = await addShotToStore(partial)
    setSelectedId(shot.id)
    if (!engine?.score || engine.gradeSession) return
    try {
      const sc = await engine.score(shot, { history: before })
      setScores((prev) => ({ ...prev, [shot.id]: sc }))
      setError(null)
    } catch (e) {
      setError(`The scoring engine failed on that shot: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  const onRemove = (id: string) => {
    void removeShot(id)
    if (selectedId === id) setSelectedId(null)
  }

  // The three scores
  const overall = session?.overall
  const clubPool = poolKey(currentClub)
  const clubPicked = clubPool !== NO_CLUB
  const clubRow = clubPicked ? session?.clubs.find((c) => c.club === clubPool) : undefined
  const noClubRow = session?.clubs.find((c) => c.club === NO_CLUB)
  const rowValue = (c: ClubSessionGrade | undefined): number | undefined => (c ? c.running ?? c.grade : undefined)
  const plotClub = selected ? selected.club : currentClub
  // The picked club's target before its first swing (and as it learns), Dec 5 2026
  const memory = useScorecardStore((s) => s.memory)
  const pickedTarget = useMemo(
    () => (clubPicked ? clubTarget(currentClub, scoringContext(player, memory, date), shots) : null),
    [clubPicked, currentClub, player, memory, date, shots]
  )
  const targetLine = pickedTarget
    ? `${clubLabel(clubPool)} · target ${Math.round(pickedTarget.target)} yd${pickedTarget.from === 'guess' ? ' (starting guess)' : ''}`
    : undefined
  // Screen reading on? Then the header says so instead of the old "soon" button (Dec 5 2026)
  const screenStatus = useLaunchMonitorStore((s) => s.statuses.screen)
  const screenOn = !!screenStatus && screenStatus.state !== 'off'

  return (
    <div className="h-full flex flex-col bg-forest-950 text-white/90">
      {/* Header over the ball-flight banner (art #84) */}
      <header
        className="relative shrink-0 border-b border-gold-500/20 bg-forest-950"
        style={{ backgroundImage: `url(${banner})`, backgroundRepeat: 'no-repeat', backgroundPosition: 'right -40px center', backgroundSize: 'auto 140%' }}
      >
        <div className="absolute inset-0 bg-gradient-to-r from-forest-950 via-forest-950/90 to-forest-950/10" />
        <div data-no-global-hotkeys className="relative flex flex-wrap items-center gap-x-4 gap-y-3 px-6 py-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h1 className="font-serif text-3xl font-semibold text-gold-300 leading-none">Scorecard</h1>
              <span className="px-2 py-0.5 rounded-full bg-gold-500/15 text-gold-400 text-[10px] font-semibold uppercase tracking-wider">Beta</span>
            </div>
            <p className="mt-1.5 text-sm text-white/55">
              <span className="text-white/90 font-medium">{player ?? 'Guest'}</span> · {dayTitle(date)} · {shots.length} shot{shots.length === 1 ? '' : 's'}
              <span className={cn('ml-3 inline-flex items-center gap-1 text-[11px]', engine ? 'text-emerald-300/70' : 'text-white/35')}>
                <PlugZap size={11} /> {engine ? `${engine.name} v${engine.version}` : 'No scoring engine'}
              </span>
            </p>
          </div>
          <div className="flex-1" />
          <button
            onClick={() => setView3d(!view3d)}
            title={view3d ? 'Back to the classic Scorecard' : 'Preview: your shots on a 3D range, with popups for the numbers'}
            className={cn('flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs border transition-colors', view3d ? 'bg-gold-500 text-forest-950 border-gold-500 font-semibold' : 'text-gold-300/80 border-gold-500/30 hover:bg-gold-500/10')}
          >
            <Box size={13} /> {view3d ? 'Classic view' : '3D range'}
            {!view3d && <span className="ml-0.5 px-1.5 rounded-full bg-gold-500/15 text-[9px] uppercase tracking-wider">Preview</span>}
          </button>
          <button disabled title="Coming soon: a standard test like the Trackman Combine — set targets per club, one score you can repeat and compare" className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs text-white/30 border border-white/10 cursor-not-allowed">
            <Trophy size={13} /> Combine test · Coming soon
          </button>
          <button
            onClick={() => useUiStore.getState().setRoute('settings')}
            title={screenOn ? `${screenStatus!.detail || 'Reading the sim screen'} (Settings → Launch Monitors)` : 'Read the sim screen after each shot: Settings → Launch Monitors'}
            className={cn('flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs border transition-colors',
              screenOn ? (screenStatus!.state === 'error' ? 'text-amber-300 border-amber-400/40 hover:bg-amber-500/10' : 'text-emerald-300 border-emerald-400/30 hover:bg-emerald-500/10') : 'text-gold-300/70 border-gold-500/30 hover:bg-gold-500/10')}
          >
            <ScanLine size={13} /> {screenOn ? (screenStatus!.state === 'error' ? 'Screen reading: check it' : 'Reading the sim screen') : 'Read the sim screen'}
          </button>
          <button
            onClick={() => setEntering(!entering)}
            className={cn('flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors', entering ? 'bg-white/10 text-white' : 'bg-accent-500 text-black hover:bg-accent-400')}
          >
            <Plus size={14} /> Enter shot
          </button>
        </div>
      </header>

      {view3d && (
        <>
          <div data-no-global-hotkeys className="shrink-0 flex flex-col gap-2 px-6 py-2.5 border-b border-gold-500/15">
            {error && <div className="px-4 py-2 rounded-xl bg-red-500/10 text-xs text-red-300">{error}</div>}
            {saveError && <div className="px-4 py-2 rounded-xl bg-red-500/10 text-xs text-red-300">Couldn’t save the scorecard: {saveError}</div>}
            <ClubPicker clubs={clubs} bag={bag} player={player} value={currentClub} onChange={setClub} learned={learned} />
            {entering && <ManualEntry clubs={clubs} defaultClub={currentClub} onAdd={(s) => { void addShot(s) }} onClose={() => setEntering(false)} />}
          </div>
          <Suspense fallback={<div className="flex-1 flex items-center justify-center text-sm text-white/40">Loading the 3D range…</div>}>
            <RangeView />
          </Suspense>
        </>
      )}
      {!view3d && (
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="flex flex-col gap-4 px-6 py-4">
          {!engine && (
            <div className="px-4 py-2.5 rounded-xl bg-white/[0.03] border border-white/10 text-xs text-white/50">
              No scoring engine is installed. You can enter shots to try the layout; they’ll show their data but no score.
            </div>
          )}
          {error && <div className="px-4 py-2 rounded-xl bg-red-500/10 text-xs text-red-300">{error}</div>}
          {saveError && <div className="px-4 py-2 rounded-xl bg-red-500/10 text-xs text-red-300">Couldn’t save the scorecard: {saveError}</div>}

          {/* Club for the next shots (optional) */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <ClubPicker clubs={clubs} bag={bag} player={player} value={currentClub} onChange={setClub} learned={learned} />
          </div>

          {entering && <ManualEntry clubs={clubs} defaultClub={currentClub} onAdd={(s) => { void addShot(s) }} onClose={() => setEntering(false)} />}

          <HandednessPrompt player={player} />

          {/* The scores (Dec 4 2026, Brendan): the all-time rating is the master score, with
              the session beside it; this club and no club are smaller underneath */}
          <div className="grid gap-3 grid-cols-1 lg:grid-cols-2">
            <ScoreMedallion
              big
              kicker="All-time"
              icon={scBell}
              value={rating?.overall}
              title="Your rating"
              lines={[
                rating ? `${Math.round(rating.shots)} shots${rating.provisional ? ' · provisional' : ''}${rating.spread !== undefined ? ` · ±${Math.round(rating.spread)} spread` : ''}` : 'Builds with every shot you hit',
                'Every shot counts · harder to raise the better you get'
              ]}
            />
            <ScoreMedallion
              big
              kicker="Session"
              icon={scTarget}
              value={overall?.grade}
              title="Overall grade"
              lines={[
                overall
                  ? `${shots.length} shot${shots.length === 1 ? '' : 's'} · ${overall.groups.length} group${overall.groups.length === 1 ? '' : 's'}${overall.provisional ? ' · provisional' : ''}`
                  : shots.length ? 'Grading as shots come in' : 'Every shot counts, club or not',
                overall?.note ?? ''
              ]}
            />
          </div>
          <div className="grid gap-3 grid-cols-1 lg:grid-cols-2">
            <ScoreMedallion
              kicker="This club"
              value={rowValue(clubRow)}
              badge={<ClubBadge club={clubPicked ? clubPool : ''} size={28} selected={clubPicked} />}
              title={clubPicked ? `${clubName(clubPool)} · running` : 'No club picked'}
              lines={[
                clubPicked
                  ? clubRow ? `${clubRow.shots} shot${clubRow.shots === 1 ? '' : 's'} today · ${clubShotCount(learned, clubPool) >= CALIBRATED_SHOTS ? 'numbers known' : 'learning'}` : 'No shots with this club yet today'
                  : 'Pick a club to score and learn it on its own',
                pickedTarget ? `Target ${Math.round(pickedTarget.target)} yd${pickedTarget.from === 'guess' ? ' · starting guess from your speed' : ` · your usual ${Math.round(pickedTarget.ballSpeed)} mph`}` : ''
              ]}
            />
            <ScoreMedallion
              kicker="No club"
              value={rowValue(noClubRow)}
              badge={<ClubBadge club="" size={28} />}
              title="Overall pattern"
              lines={[noClubRow ? `${noClubRow.shots} shot${noClubRow.shots === 1 ? '' : 's'} today · club guessed from the ball flight` : 'Shots hit without picking a club']}
            />
          </div>

          {/* Shots · plot + numbers · grade */}
          <div className="grid gap-4 grid-cols-1 xl:grid-cols-[260px_minmax(0,1fr)_320px] items-start">
            <Card title={<>Shots today {shots.length > 0 && <span className="normal-case tracking-normal text-white/30">· {shots.length}</span>}</>} className="xl:sticky xl:top-0">
              <div className="flex flex-col gap-1 max-h-[640px] overflow-y-auto -mx-1 px-1">
                {shots.length === 0 ? (
                  <p className="py-6 text-xs text-white/35 text-center">No shots yet. They show here as they come in.</p>
                ) : [...shots].reverse().map((s, i) => {
                  const st = session?.shots[s.id]?.status
                  const g = listGrade(s)
                  const isSel = selected?.id === s.id
                  return (
                    <div
                      key={s.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedId(s.id)}
                      onKeyDown={(e) => { if (e.key === 'Enter') setSelectedId(s.id) }}
                      className={cn('group flex items-center gap-2.5 px-2 py-1.5 rounded-xl cursor-pointer', isSel ? 'bg-gold-500/[0.12] ring-1 ring-gold-500/50' : 'hover:bg-white/[0.04]')}
                    >
                      <span className="w-5 text-right text-[11px] text-white/30 tabular-nums">{shots.length - i}</span>
                      <ClubBadge club={s.club && poolKey(s.club) !== NO_CLUB ? s.club : ''} size={26} />
                      <span className="flex-1 min-w-0">
                        <span className="block text-[13px] font-medium text-white/85 truncate">{clubLabel(s.club) || 'No club'}</span>
                        <span className="block text-[11px] text-white/40 truncate">
                          {s.metrics.carry !== undefined
                            ? `${fmt(s.metrics.carry, 'yd')}`
                            : session?.shots[s.id]?.filled?.carry !== undefined ? `${fmt(session.shots[s.id].filled!.carry, 'yd')}*` : 'no carry'}
                          {s.metrics.offline !== undefined ? ` · ${Math.abs(Math.round(s.metrics.offline))} ${s.metrics.offline >= 0 ? 'R' : 'L'}` : ''}
                          {st === 'baseline' && ' · baseline'}
                          {st === 'invalid' && ' · not graded'}
                        </span>
                      </span>
                      <span className={cn(
                        'w-10 py-0.5 rounded-lg text-center font-serif text-[15px] font-bold tabular-nums',
                        g === undefined ? 'text-white/25 bg-white/[0.04]' : g >= 90 ? 'text-emerald-300 bg-emerald-500/10' : g >= 75 ? 'text-white bg-white/[0.06]' : g >= 50 ? 'text-amber-300 bg-amber-500/10' : 'text-red-300 bg-red-500/10'
                      )}>
                        {g !== undefined ? Math.round(g) : st === 'baseline' ? '…' : '—'}
                      </span>
                      <button onClick={(e) => { e.stopPropagation(); onRemove(s.id) }} className="p-1 rounded text-white/20 hover:text-red-300 opacity-0 group-hover:opacity-100" title="Remove shot" aria-label="Remove shot">
                        <Trash2 size={12} />
                      </button>
                    </div>
                  )
                })}
              </div>
            </Card>

            <div className="flex flex-col gap-4 min-w-0">
              {shots.length === 0 && history.points.length === 0 ? (
                <Card>
                  <div className="flex flex-col items-center gap-3 py-4 text-center">
                    <img src={emptyShots} alt="" className="w-full max-w-[560px] rounded-xl opacity-90" />
                    <p className="text-sm text-gold-300">Hit or enter your first shot.</p>
                    <p className="text-xs text-white/45 max-w-md">Picking a club is optional: pick one and that club gets its own score; skip it and your overall pattern builds up. The session score counts every shot.</p>
                  </div>
                </Card>
              ) : (
                <Card>
                  <ShotPlot
                    today={todayPoints}
                    history={history.points}
                    historyLoading={history.loading}
                    selectedId={selected?.id ?? null}
                    focusClub={plotClub}
                    date={date}
                    targetLine={poolKey(plotClub) === clubPool ? targetLine : undefined}
                  />
                </Card>
              )}
              <Card
                title={selected ? <>Shot {selectedNo} · <span className="normal-case tracking-normal text-white/70">{clubName(selected.club) || 'No club'}</span></> : 'Shot numbers'}
                icon={scCarry}
                right={selected?.target ? <span className="text-[11px] text-white/40">Target {selected.target} yd</span> : undefined}
              >
                <MetricTiles shot={selected} devs={devs} requires={engine?.requires} filled={sg?.filled} estimated={sg?.estimated} expectedRoll={sg?.expectedRoll} />
              </Card>
            </div>

            <Card title="Shot grade" icon={scBell} className="xl:sticky xl:top-0">
              <div className="flex flex-col gap-4">
                <div className="flex items-center gap-4">
                  <GradeRing value={score?.total} size={104} />
                  <div className="min-w-0">
                    <p className="text-sm text-white/85">{selected ? `Shot ${selectedNo} · ${clubLabel(selected.club) || 'No club'}` : 'No shot selected'}</p>
                    {score && finalScore && Math.round(finalScore.total) !== Math.round(score.total) && (
                      <p className="text-xs text-white/45">Against the session baseline now: <span className="text-white/80">{Math.round(finalScore.total)}</span></p>
                    )}
                    {score?.target !== undefined && <p className="text-xs text-white/40">Aimed at {Math.round(score.target)} yd</p>}
                  </div>
                </div>
                {sg?.diagnosis && <WhatHappened d={sg.diagnosis} />}
                {score ? (
                  <ScoreBreakdown score={score} />
                ) : (
                  <p className="text-xs text-white/40">
                    {sg?.message ?? (engine ? (selected ? 'Scoring…' : 'Hit or enter a shot to see its grade.') : 'Grades show here once a scoring engine is installed.')}
                  </p>
                )}
                {strike && (
                  <div className="flex items-center gap-3 rounded-xl bg-forest-950/70 border border-white/[0.07] p-2">
                    <img src={strikeFace} alt="" className="w-16 h-16 rounded-lg object-cover" />
                    <div className="min-w-0">
                      <p className="text-xs text-white/75">Strike {strike.value !== undefined ? Math.round(strike.value) : '— no data'}</p>
                      <p className="text-[11px] text-white/40">{strike.detail}</p>
                      <p className="text-[10px] text-white/25 mt-0.5">Where on the face: coming with screen scan</p>
                    </div>
                  </div>
                )}
                {devs.length > 0 && (
                  <div className="flex flex-col gap-1 rounded-xl bg-amber-400/[0.07] border border-amber-400/30 px-3 py-2.5">
                    <span className="text-[10px] uppercase tracking-wider text-amber-200/75 font-semibold">Furthest from your usual</span>
                    {devs.map((d) => <span key={d.metric} className="text-xs text-amber-100/90 leading-snug">{d.text}</span>)}
                  </div>
                )}
                {selected && !devs.length && clubShotCount(learned, selected.club) < CALIBRATED_SHOTS && (
                  <p className="text-[11px] text-white/40">
                    Learning your {poolKey(selected.club) === NO_CLUB ? 'no-club pattern' : clubLabel(selected.club)}: {clubShotCount(learned, selected.club)} of {CALIBRATED_SHOTS} shots before it can point out what’s different.
                  </p>
                )}
              </div>
            </Card>
          </div>

          {session && <SessionPanel session={session} />}
          {rating && <AllTimeCard rating={rating} />}
          <YourNumbers learned={learned} clubs={clubs} />
          {profilePath && (
            <p className="text-[10px] text-white/25">
              {player ?? 'Guest'}’s scorecard: {profilePath} · today’s session is saved in its dated folder
            </p>
          )}
        </div>
      </div>
      )}
      <ScorecardIntro />
    </div>
  )
}
