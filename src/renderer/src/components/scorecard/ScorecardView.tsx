/**
 * Scorecard (beta frame). Lays out where shot scoring will live:
 *   left   — this session's shots
 *   middle — the full data set of the selected shot (tiles)
 *   right  — the score from the scoring engine
 * The engine isn't installed yet (lib/scorecard/engine.ts), so shots can be
 * entered by hand to try the layout but aren't scored. Shots are kept for this
 * app run only. Screen-scan capture of sim data comes later.
 */
import React, { useMemo, useState } from 'react'
import { Target, Plus, ScanLine, PlugZap, Trash2, X } from 'lucide-react'
import { cn } from '../../lib/utils/cn'
import { usePlayerStore } from '../../store/playerStore'
import { getScoringEngine } from '../../lib/scorecard/engine'
import { METRIC_FIELDS, type Shot, type ShotMetrics, type ShotScore } from '../../lib/scorecard/types'

const CLUBS = ['Driver', 'FW', 'Hybrid', 'Iron', 'Wedge', 'Putt']

function fmt(v: number | undefined, unit: string): string {
  if (v === undefined || Number.isNaN(v)) return '—'
  const n = Math.abs(v) >= 100 ? Math.round(v).toString() : v.toFixed(1).replace(/\.0$/, '')
  return unit && unit !== '°' ? `${n} ${unit}` : `${n}${unit}`
}

function ManualEntry({ onAdd, onClose }: { onAdd: (s: Omit<Shot, 'id' | 'at'>) => void; onClose: () => void }) {
  const activePlayer = usePlayerStore((s) => s.activePlayer)
  const [club, setClub] = useState('Driver')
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
    onAdd({ source: 'manual', player: activePlayer, club, target: target ? Number(target) || undefined : undefined, metrics })
    setValues({})
  }

  const input = 'h-8 w-full px-2 rounded bg-white/5 border border-white/10 text-sm text-white/85 outline-none focus:border-accent-500/60'
  return (
    <div data-no-global-hotkeys className="rounded-xl bg-surface-800 border border-white/10 p-4 flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold text-white/85">Enter a shot by hand</h3>
        <span className="text-xs text-white/35">Fill in what you have; blanks are fine.</span>
        <div className="flex-1" />
        <button onClick={onClose} className="p-1 rounded text-white/40 hover:text-white hover:bg-white/10"><X size={14} /></button>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-2">
        <label className="flex flex-col gap-1 text-[11px] text-white/45">Club
          <select value={club} onChange={(e) => setClub(e.target.value)} className={input}>
            {CLUBS.map((c) => <option key={c}>{c}</option>)}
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

export function ScorecardView() {
  const engine = getScoringEngine()
  const [shots, setShots] = useState<Shot[]>([])
  const [scores, setScores] = useState<Record<string, ShotScore>>({})
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [entering, setEntering] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const selected = useMemo(() => shots.find((s) => s.id === selectedId) ?? shots[shots.length - 1] ?? null, [shots, selectedId])
  const score = selected ? scores[selected.id] : undefined

  const addShot = async (partial: Omit<Shot, 'id' | 'at'>) => {
    const shot: Shot = { ...partial, id: `shot-${Date.now()}-${Math.random().toString(36).slice(2)}`, at: new Date().toISOString() }
    const history = shots
    setShots((prev) => [...prev, shot])
    setSelectedId(shot.id)
    if (!engine) return
    try {
      const sc = await engine.score(shot, { history })
      setScores((prev) => ({ ...prev, [shot.id]: sc }))
      setError(null)
    } catch (e) {
      setError(`The scoring engine failed on that shot: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  const removeShot = (id: string) => {
    setShots((prev) => prev.filter((s) => s.id !== id))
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
          The scoring algorithm hasn’t been added yet. You can enter shots to try the layout; they’ll show their data but no score.
        </div>
      )}
      {error && <div className="mx-5 mt-3 px-4 py-2 rounded-lg bg-red-500/10 text-xs text-red-300">{error}</div>}

      {entering && <div className="px-5 pt-3"><ManualEntry onAdd={(s) => { void addShot(s) }} onClose={() => setEntering(false)} /></div>}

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
              const sc = scores[s.id]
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
                    <span className="block text-[10px] text-white/35">{new Date(s.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span>
                  </span>
                  <span className="text-sm font-semibold text-white/80">{sc ? Math.round(sc.total) : '—'}</span>
                  <button onClick={(e) => { e.stopPropagation(); removeShot(s.id) }} className="p-1 rounded text-white/20 hover:text-red-300 opacity-0 group-hover:opacity-100" title="Remove shot">
                    <Trash2 size={12} />
                  </button>
                </div>
              )
            })}
          </div>
        </aside>

        {/* Data set */}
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
        </section>

        {/* Score */}
        <aside className="w-72 shrink-0 flex flex-col gap-3 rounded-xl bg-surface-800 border border-white/5 p-4">
          <h2 className="text-[11px] uppercase tracking-wider text-white/40 font-semibold">Shot score</h2>
          <div className="flex items-end gap-2">
            <span className={cn('text-5xl font-bold leading-none', score ? 'text-white' : 'text-white/15')}>{score ? Math.round(score.total) : '—'}</span>
            <span className="text-sm text-white/30 mb-1">/ 100</span>
          </div>
          {score ? (
            <div className="flex flex-col gap-2">
              {score.breakdown.map((b) => (
                <div key={b.label} className="flex flex-col gap-1">
                  <div className="flex justify-between text-xs"><span className="text-white/60">{b.label}</span><span className="text-white/80">{Math.round(b.value)}</span></div>
                  <div className="h-1.5 rounded bg-white/10 overflow-hidden"><div className="h-full bg-accent-500" style={{ width: `${Math.max(0, Math.min(100, b.value))}%` }} /></div>
                  {b.detail && <p className="text-[10px] text-white/35">{b.detail}</p>}
                </div>
              ))}
              {score.notes && <p className="text-xs text-white/50 mt-1">{score.notes}</p>}
            </div>
          ) : (
            <p className="text-xs text-white/35">
              {engine ? (selected ? 'Scoring…' : 'Hit or enter a shot to see its score.') : 'Scores show here once the scoring engine is installed.'}
            </p>
          )}
        </aside>
      </div>
    </div>
  )
}
