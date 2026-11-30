/**
 * Scorecard (beta). Layout:
 *   left   — this session's shots, each with its live grade
 *   middle — the full data set of the selected shot (tiles), then session
 *            grades per club and the overall grade
 *   right  — the selected shot's grade and what it's made of
 * Scoring comes from the registered engine (lib/scorecard/engine.ts —
 * Golf Skill Rating v2). Engines with `gradeSession` grade the whole session
 * at once (warm-up baseline, regrading, club + overall grades); older
 * per-shot engines (`score`) still work.
 *
 * Nov 29 2026: the session lives in store/scorecardStore.ts (shared with the
 * Capture widget) and is saved to <DB>/<Player>/<date>/scorecard.json, with
 * the golfer's learned numbers in <DB>/<Player>/scorecard.json. Every shot is
 * tagged with the club picked in the club bar; once a club has 3 shots its
 * numbers are known and each shot lists what was furthest from usual.
 * First launch: intro + "3 swings with a 7 iron" calibration (ScorecardIntro).
 * Screen-scan capture of sim data comes later (lib/scorecard/simLayouts.ts).
 */
import React, { useEffect, useMemo, useState } from 'react'
import { Target, Plus, ScanLine, PlugZap, Trash2, X, Flag, AlertTriangle, CheckCircle2, Trophy } from 'lucide-react'
import { cn } from '../../lib/utils/cn'
import { useScorecardStore } from '../../store/scorecardStore'
import { useScorecard, gradeColor } from '../../lib/scorecard/useScorecard'
import { CALIBRATED_SHOTS, clubShotCount, expectedFor, fmtNum, type ClubAggs } from '../../lib/scorecard/profile'
import { ScorecardIntro } from './ScorecardIntro'
import { ClubPicker } from './ClubPicker'
import {
  METRIC_FIELDS, type ClubSessionGrade, type SessionGrade, type Shot, type ShotMetrics, type ShotScore
} from '../../lib/scorecard/types'

function fmt(v: number | undefined, unit: string): string {
  if (v === undefined || Number.isNaN(v)) return '—'
  const n = Math.abs(v) >= 100 ? Math.round(v).toString() : v.toFixed(1).replace(/\.0$/, '')
  return unit && unit !== '°' ? `${n} ${unit}` : `${n}${unit}`
}


function Bar({ value }: { value: number }) {
  return (
    <div className="h-1.5 rounded bg-white/10 overflow-hidden">
      <div className="h-full bg-accent-500" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  )
}

function ManualEntry({ clubs, defaultClub, onAdd, onClose }: {
  clubs: string[]
  defaultClub: string
  onAdd: (s: Omit<Shot, 'id' | 'at' | 'player'>) => void
  onClose: () => void
}) {
  const [club, setClub] = useState(defaultClub || (clubs.includes('7 Iron') ? '7 Iron' : clubs[0]))
  useEffect(() => { if (defaultClub) setClub(defaultClub) }, [defaultClub])
  const [target, setTarget] = useState('')
  const [values, setValues] = useState<Record<string, string>>({})

  const add = () => {
    const metrics: ShotMetrics = {}
    for (const f of METRIC_FIELDS) {
      const raw = values[f.key]?.trim()
      if (raw) {
        const n = Number(raw)
        if (!Number.isNaN(n)) metrics[f.key] = n
      }
    }
    onAdd({ source: 'manual', club, target: target ? Number(target) || undefined : undefined, metrics })
    setValues({})
  }

  const input = 'h-8 w-full px-2 rounded bg-white/5 border border-white/10 text-sm text-white/85 outline-none focus:border-accent-500/60'
  return (
    <div data-no-global-hotkeys className="rounded-xl bg-surface-800 border border-white/10 p-4 flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold text-white/85">Enter a shot by hand</h3>
        <span className="text-xs text-white/35">Ball speed and carry are needed for a grade; offline, smash and descent make it complete. Offline: + = right.</span>
        <div className="flex-1" />
        <button onClick={onClose} className="p-1 rounded text-white/40 hover:text-white hover:bg-white/10"><X size={14} /></button>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-2">
        <label className="flex flex-col gap-1 text-[11px] text-white/45">Club
          <select value={club} onChange={(e) => setClub(e.target.value)} className={input}>
            {clubs.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-white/45">Target (yd)
          <input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} className={input} />
        </label>
        {METRIC_FIELDS.map((f) => (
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
        <button onClick={add} className="flex items-center gap-1.5 px-4 py-1.5 rounded bg-accent-500 text-black text-xs font-semibold hover:bg-accent-400">
          <Plus size={13} /> Add shot
        </button>
      </div>
    </div>
  )
}

function ScoreBreakdown({ score }: { score: ShotScore }) {
  return (
    <div className="flex flex-col gap-2">
      {score.breakdown.map((b) => (
        <div key={b.label} className="flex flex-col gap-1">
          <div className="flex justify-between text-xs"><span className="text-white/60">{b.label}</span><span className="text-white/80">{Math.round(b.value)}</span></div>
          <Bar value={b.value} />
          {b.detail && <p className="text-[10px] text-white/35">{b.detail}</p>}
        </div>
      ))}
      {score.notes && <p className="text-xs text-white/50 mt-1">{score.notes}</p>}
    </div>
  )
}

function ClubCard({ c }: { c: ClubSessionGrade }) {
  const waiting = c.test && c.grade === undefined
  return (
    <div className={cn('rounded-lg bg-surface-800 border px-3 py-2.5 flex flex-col gap-2', c.flags.length ? 'border-amber-400/40' : 'border-white/5')}>
      <div className="flex items-baseline gap-2">
        <span className="text-sm font-semibold text-white/85">{c.club}</span>
        <span className="text-[10px] text-white/35">{c.shots} shot{c.shots === 1 ? '' : 's'}</span>
        {c.provisional && c.grade !== undefined && <span className="text-[9px] uppercase tracking-wider text-amber-300/70">Provisional</span>}
        <div className="flex-1" />
        <span className={cn('text-2xl font-bold leading-none', gradeColor(c.grade))}>{c.grade !== undefined ? Math.round(c.grade) : '—'}</span>
        {c.band !== undefined && c.grade !== undefined && <span className="text-[10px] text-white/30">±{Math.round(c.band)}</span>}
      </div>
      {c.vRef === undefined && <p className="text-[11px] text-white/40">Setting baseline: {c.shots} of 3 shots.</p>}
      {waiting && (
        <div className="flex flex-col gap-1">
          <div className="flex justify-between text-[11px] text-white/45"><span>Test</span><span>{c.test!.done} / {c.test!.total} shots</span></div>
          <Bar value={(c.test!.done / c.test!.total) * 100} />
        </div>
      )}
      {c.vRef !== undefined && (
        <p className="text-[10px] text-white/35">
          Baseline {c.vRef.toFixed(1).replace(/\.0$/, '')} mph → target {Math.round(c.expectedCarry ?? 0)} yd
          {c.running !== undefined && <> · running <span className="text-white/60">{Math.round(c.running)}</span></>}
        </p>
      )}
      {!waiting && c.breakdown.length > 0 && (
        <div className="flex flex-col gap-1">
          {c.breakdown.map((b) => (
            <div key={b.label} className="flex items-center gap-2 text-[11px]" title={b.detail}>
              <span className="w-36 shrink-0 text-white/50 truncate">{b.label} <span className="text-white/25">{Math.round(b.weight * 100)}%</span></span>
              <div className="flex-1"><Bar value={b.value} /></div>
              <span className="w-7 text-right text-white/70">{Math.round(b.value)}</span>
            </div>
          ))}
        </div>
      )}
      {c.flags.map((f) => <p key={f} className="flex items-start gap-1 text-[11px] text-amber-300/80"><Flag size={11} className="mt-0.5 shrink-0" />{f}</p>)}
    </div>
  )
}

function SessionPanel({ session }: { session: SessionGrade }) {
  if (session.clubs.length === 0) return null
  const o = session.overall
  return (
    <div className="flex flex-col gap-2 mt-2">
      <div className="flex items-baseline gap-2">
        <h2 className="text-sm font-semibold text-white/80">Session grades</h2>
        <span className="text-xs text-white/35">Every shot regraded against the session baseline</span>
      </div>
      {o && (
        <div className="rounded-lg bg-surface-800 border border-white/5 px-4 py-3 flex items-center gap-4">
          <div className="flex flex-col">
            <span className="text-[10px] uppercase tracking-wider text-white/40">Overall</span>
            <span className="flex items-end gap-1.5">
              <span className={cn('text-4xl font-bold leading-none', gradeColor(o.grade))}>{Math.round(o.grade)}</span>
              {o.provisional && <span className="text-[9px] uppercase tracking-wider text-amber-300/70 mb-1">Provisional</span>}
            </span>
          </div>
          <div className="flex-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-white/50">
            {o.groups.map((g) => <span key={g.group}>{g.group} <span className="text-white/80">{Math.round(g.grade)}</span> <span className="text-white/25">×{g.weight}</span></span>)}
            {o.provisional && <span className="w-full text-white/30">Needs 3 club groups with 8+ shots each to be final.</span>}
            {o.note && <span className="w-full text-amber-300/70">{o.note}</span>}
          </div>
        </div>
      )}
      <div className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(250px,1fr))]">
        {session.clubs.map((c) => <ClubCard key={c.club} c={c} />)}
      </div>
    </div>
  )
}

/** What the app has learned about this golfer, per club (saved sessions + today). */
function YourNumbers({ learned, clubs }: { learned: ClubAggs; clubs: string[] }) {
  const rows = clubs.filter((c) => clubShotCount(learned, c) > 0)
  if (!rows.length) return null
  const cols: Array<keyof ShotMetrics> = ['carry', 'ballSpeed', 'smashFactor', 'launchAngle', 'spinRate', 'offline']
  return (
    <div className="flex flex-col gap-2 mt-2">
      <div className="flex items-baseline gap-2">
        <h2 className="text-sm font-semibold text-white/80">Your numbers</h2>
        <span className="text-xs text-white/35">Learned from every session · typical value ± spread</span>
      </div>
      <div className="rounded-lg bg-surface-800 border border-white/5 overflow-x-auto">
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
                <tr key={club} className="border-t border-white/5">
                  <td className="px-3 py-2 text-white/85 font-medium">{club}</td>
                  <td className="px-3 py-2">
                    {n >= CALIBRATED_SHOTS
                      ? <span className="text-emerald-300/80">Known · {n}</span>
                      : <span className="text-amber-300/80">Learning {n}/{CALIBRATED_SHOTS}</span>}
                  </td>
                  {cols.map((k) => {
                    const e = exp.find((x) => x.key === k)
                    return (
                      <td key={k} className="px-3 py-2 text-right text-white/75 whitespace-nowrap">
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
    </div>
  )
}

export function ScorecardView() {
  const { engine, clubs, shots, session, learned, calibration, deviationsFor } = useScorecard()
  const mode = useScorecardStore((s) => s.mode)
  const testShots = useScorecardStore((s) => s.testShots)
  const setMode = useScorecardStore((s) => s.setMode)
  const setTestShots = useScorecardStore((s) => s.setTestShots)
  const currentClub = useScorecardStore((s) => s.currentClub)
  const setClub = useScorecardStore((s) => s.setClub)
  const addShotToStore = useScorecardStore((s) => s.addShot)
  const removeShot = useScorecardStore((s) => s.removeShot)
  const saveError = useScorecardStore((s) => s.saveError)
  const player = useScorecardStore((s) => s.player)
  const profilePath = useScorecardStore((s) => s.profilePath)
  const [scores, setScores] = useState<Record<string, ShotScore>>({})
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [entering, setEntering] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const selected = useMemo(() => shots.find((s) => s.id === selectedId) ?? shots[shots.length - 1] ?? null, [shots, selectedId])

  useEffect(() => {
    if (engine?.gradeSession && shots.length && !session) setError('The scoring engine failed on this session — see the DevTools console.')
    else if (session) setError(null)
  }, [engine, session, shots.length])

  const sg = selected && session ? session.shots[selected.id] : undefined
  const score: ShotScore | undefined = selected ? (session ? sg?.live : scores[selected.id]) : undefined
  const finalScore = sg?.final
  const devs = deviationsFor(selected)
  const listGrade = (s: Shot): string => {
    if (session) {
      const g = session.shots[s.id]
      if (!g) return '—'
      if (g.status === 'baseline') return '…'
      if (g.live) return String(Math.round(g.live.total))
      return '—'
    }
    const sc = scores[s.id]
    return sc ? String(Math.round(sc.total)) : '—'
  }

  const addShot = async (partial: Omit<Shot, 'id' | 'at' | 'player'>) => {
    const history = shots
    const shot = await addShotToStore(partial)
    setSelectedId(shot.id)
    if (!engine?.score || engine.gradeSession) return
    try {
      const sc = await engine.score(shot, { history })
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

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center gap-3 px-5 py-3 border-b border-white/5 shrink-0">
        <Target size={18} className="text-accent-400" />
        <h1 className="text-lg font-semibold text-white/90">Scorecard</h1>
        <span className="px-2 py-0.5 rounded-full bg-accent-500/15 text-accent-400 text-[10px] font-semibold uppercase tracking-wider">Beta</span>
        <span className={cn('flex items-center gap-1.5 text-xs', engine ? 'text-emerald-300/80' : 'text-white/40')}>
          <PlugZap size={13} /> {engine ? `${engine.name} v${engine.version}` : 'Scoring engine not installed'}
        </span>
        <div className="flex-1" />
        {engine?.gradeSession && (
          <div data-no-global-hotkeys className="flex items-center gap-2">
            <div className="flex rounded border border-white/10 overflow-hidden text-xs">
              {(['live', 'test'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  title={m === 'live' ? 'Running grade as shots come in' : 'A set number of shots per club, graded at the end'}
                  className={cn('px-3 py-1.5 capitalize', mode === m ? 'bg-white/10 text-white/90' : 'text-white/45 hover:text-white/80')}
                >{m}</button>
              ))}
            </div>
            {mode === 'test' && (
              <label className="flex items-center gap-1.5 text-xs text-white/45">
                <input
                  type="number" min={3} max={50} value={testShots}
                  onChange={(e) => setTestShots(Math.max(3, Math.min(50, Number(e.target.value) || 15)))}
                  className="w-14 h-7 px-2 rounded bg-white/5 border border-white/10 text-white/85 outline-none"
                /> shots per club
              </label>
            )}
          </div>
        )}
        <button
          disabled
          title="Coming later: a set test you can repeat, with high scores"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs text-white/30 border border-white/10 cursor-not-allowed"
        >
          <Trophy size={13} /> High-score test (coming)
        </button>
        <button
          disabled
          title="Coming later: read the sim / launch monitor screen after each shot"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs text-white/30 border border-white/10 cursor-not-allowed"
        >
          <ScanLine size={13} /> Screen scan (coming)
        </button>
        <button
          onClick={() => setEntering(!entering)}
          className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded text-xs transition-colors', entering ? 'bg-white/10 text-white/85' : 'text-white/55 hover:text-white hover:bg-white/5')}
        >
          <Plus size={13} /> Enter shot
        </button>
      </div>

      {!engine && (
        <div className="mx-5 mt-3 px-4 py-2.5 rounded-lg bg-white/[0.03] border border-white/10 text-xs text-white/50">
          No scoring engine is installed. You can enter shots to try the layout; they’ll show their data but no score.
        </div>
      )}
      {error && <div className="mx-5 mt-3 px-4 py-2 rounded-lg bg-red-500/10 text-xs text-red-300">{error}</div>}
      {saveError && <div className="mx-5 mt-3 px-4 py-2 rounded-lg bg-red-500/10 text-xs text-red-300">Couldn’t save the scorecard: {saveError}</div>}

      {/* Club for the next shots + calibration */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 pt-3">
        <ClubPicker clubs={clubs} value={currentClub} onChange={setClub} learned={learned} />
        {calibration.complete ? (
          <span className="flex items-center gap-1 text-[11px] text-emerald-300/70"><CheckCircle2 size={12} /> Calibrated</span>
        ) : (
          <button
            onClick={() => setClub(calibration.club)}
            className="flex items-center gap-2 px-3 py-1 rounded-md bg-amber-400/10 text-[11px] text-amber-200 hover:bg-amber-400/15"
            title="Hit 3 shots with a 7 iron to calibrate"
          >
            <AlertTriangle size={12} /> Calibration: {calibration.done} of {calibration.needed} {calibration.club} shots
            <span className="flex gap-1">
              {Array.from({ length: calibration.needed }, (_, i) => (
                <span key={i} className={cn('w-2 h-2 rounded-full', i < calibration.done ? 'bg-amber-300' : 'border border-amber-300/50')} />
              ))}
            </span>
          </button>
        )}
      </div>

      {entering && <div className="px-5 pt-3"><ManualEntry clubs={clubs} defaultClub={currentClub} onAdd={(s) => { void addShot(s) }} onClose={() => setEntering(false)} /></div>}

      <div className="flex-1 min-h-0 flex gap-4 p-5">
        {/* Shots */}
        <aside className="w-60 shrink-0 flex flex-col rounded-xl bg-surface-800 border border-white/5 min-h-0">
          <div className="px-3 py-2 border-b border-white/5 text-[11px] uppercase tracking-wider text-white/40 font-semibold">
            Shots this session {shots.length > 0 && <span className="normal-case tracking-normal text-white/25">· {shots.length}</span>}
          </div>
          <div className="flex-1 overflow-y-auto">
            {shots.length === 0 ? (
              <p className="px-3 py-6 text-xs text-white/30 text-center">No shots yet. They’ll appear here as they’re captured.</p>
            ) : [...shots].reverse().map((s, i) => {
              const status = session?.shots[s.id]?.status
              return (
                <div
                  key={s.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedId(s.id)}
                  onKeyDown={(e) => { if (e.key === 'Enter') setSelectedId(s.id) }}
                  className={cn('group flex items-center gap-2 px-3 py-2 border-b border-white/5 cursor-pointer', selected?.id === s.id ? 'bg-accent-500/10' : 'hover:bg-white/5')}
                >
                  <span className="w-6 text-xs text-white/35 font-mono">#{shots.length - i}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-xs text-white/80 truncate">{s.club}{s.metrics.carry !== undefined ? ` · ${fmt(s.metrics.carry, 'yd')}` : ''}</span>
                    <span className="block text-[10px] text-white/35">
                      {new Date(s.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
                      {status === 'baseline' && ' · setting baseline'}
                      {status === 'invalid' && ' · not graded'}
                    </span>
                  </span>
                  <span className={cn('text-sm font-semibold', gradeColor(session?.shots[s.id]?.live?.total ?? scores[s.id]?.total))}>{listGrade(s)}</span>
                  <button onClick={(e) => { e.stopPropagation(); onRemove(s.id) }} className="p-1 rounded text-white/20 hover:text-red-300 opacity-0 group-hover:opacity-100" title="Remove shot">
                    <Trash2 size={12} />
                  </button>
                </div>
              )
            })}
          </div>
        </aside>

        {/* Data set + session */}
        <section className="flex-1 min-w-0 flex flex-col gap-3 overflow-y-auto">
          <div className="flex items-baseline gap-2">
            <h2 className="text-sm font-semibold text-white/80">Shot data</h2>
            {selected && <span className="text-xs text-white/40">{selected.club}{selected.player ? ` · ${selected.player}` : ''}{selected.target ? ` · target ${selected.target} yd` : ''}</span>}
          </div>
          <div className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(130px,1fr))]">
            {METRIC_FIELDS.map((f) => {
              const v = selected?.metrics[f.key]
              const missing = !!selected && !!engine?.requires?.includes(f.key) && v === undefined
              return (
                <div key={f.key} className={cn('rounded-lg bg-surface-800 border px-3 py-2', missing ? 'border-amber-400/40' : 'border-white/5')}>
                  <p className="text-[10px] uppercase tracking-wider text-white/35">{f.label}</p>
                  <p className={cn('text-lg font-semibold', v === undefined ? 'text-white/20' : 'text-white/90')}>{fmt(v, f.unit)}</p>
                </div>
              )
            })}
          </div>
          {selected?.extra && Object.keys(selected.extra).length > 0 && (
            <div className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(130px,1fr))]">
              {Object.entries(selected.extra).map(([k, v]) => (
                <div key={k} className="rounded-lg bg-surface-800 border border-white/5 px-3 py-2">
                  <p className="text-[10px] uppercase tracking-wider text-white/35">{k}</p>
                  <p className="text-lg font-semibold text-white/90">{String(v)}</p>
                </div>
              ))}
            </div>
          )}
          {session && <SessionPanel session={session} />}
          <YourNumbers learned={learned} clubs={clubs} />
          {profilePath && (
            <p className="text-[10px] text-white/25 mt-1">
              {player ?? 'Guest'}’s scorecard: {profilePath} · today’s session is saved in its dated folder
            </p>
          )}
        </section>

        {/* Score */}
        <aside className="w-72 shrink-0 flex flex-col gap-3 rounded-xl bg-surface-800 border border-white/5 p-4 overflow-y-auto">
          <h2 className="text-[11px] uppercase tracking-wider text-white/40 font-semibold">Shot grade</h2>
          <div className="flex items-end gap-2">
            <span className={cn('text-5xl font-bold leading-none', score ? gradeColor(score.total) : 'text-white/15')}>{score ? Math.round(score.total) : '—'}</span>
            <span className="text-sm text-white/30 mb-1">/ 100</span>
          </div>
          {score && finalScore && Math.round(finalScore.total) !== Math.round(score.total) && (
            <p className="text-[11px] text-white/45">Against the session baseline now: <span className="text-white/75">{Math.round(finalScore.total)}</span></p>
          )}
          {devs.length > 0 && (
            <div className="flex flex-col gap-1.5 rounded-lg bg-amber-400/[0.06] border border-amber-400/20 p-2.5">
              <span className="text-[10px] uppercase tracking-wider text-amber-200/70 font-semibold">Furthest from your usual</span>
              {devs.map((d) => <span key={d.metric} className="text-xs text-amber-100/85 leading-snug">{d.text}</span>)}
            </div>
          )}
          {selected && !devs.length && clubShotCount(learned, selected.club) < CALIBRATED_SHOTS && (
            <p className="text-[11px] text-white/35">Learning your {selected.club}: {clubShotCount(learned, selected.club)} of {CALIBRATED_SHOTS} shots before it can point out what’s different.</p>
          )}
          {score ? (
            <ScoreBreakdown score={score} />
          ) : (
            <p className="text-xs text-white/35">
              {sg?.message
                ?? (engine ? (selected ? 'Scoring…' : 'Hit or enter a shot to see its grade.') : 'Grades show here once a scoring engine is installed.')}
            </p>
          )}
        </aside>
      </div>
      <ScorecardIntro />
    </div>
  )
}
