import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Copy, Dices, Flag, Loader2, Sun, Trees } from 'lucide-react'
import { DESIGN_BIOMES, designCode, makeDesign, parseDesignCode } from '../../../../shared/course/codes'
import { getBiome } from '../../../../shared/course/biomes'
import { CourseMode } from '../../../../shared/course/types'
import type { BiomeId } from '../../../../shared/course/types'
import { loadCourse, loadHole } from '../../lib/sim/courseClient'
import type { CourseInfo, HoleView } from '../../lib/sim/courseTypes'
import { drawHole } from '../../lib/sim/drawHole'

/**
 * Sim tab — course generator preview (Sim Stage 2, Dec 2026).
 *
 * Make or paste a course code (SAS2 = Sendaswing's generator, SAS1 = Birdies' last one) and see
 * every hole from above: surfaces, slopes, trees, the line of play, tee and pin spots. "New day"
 * rolls other conditions on the same layout: the holes stay exactly the same, only the code and
 * the conditions change. Holes are built in a worker (lib/sim/courseWorker.ts), one at a time, so
 * the cameras and capture never wait on the generator. Play comes in later stages.
 */

const MODES: { mode: CourseMode; label: string }[] = [
  { mode: CourseMode.Normal, label: 'Normal' },
  { mode: CourseMode.ParThree, label: 'Par 3' },
  { mode: CourseMode.Championship, label: 'Championship' },
]

const randomSeed = (): number => (crypto.getRandomValues(new Uint32Array(1))[0] || 1) >>> 0

function newCode(biome: BiomeId, mode: CourseMode, count: number): string {
  return designCode(makeDesign({ seed: randomSeed(), biome, mode, count }))
}

export function SimView() {
  const [biome, setBiome] = useState<BiomeId>(DESIGN_BIOMES[0])
  const [mode, setMode] = useState<CourseMode>(CourseMode.Normal)
  const [count, setCount] = useState(9)
  const [code, setCode] = useState(() => newCode(DESIGN_BIOMES[0], CourseMode.Normal, 9))
  const [typed, setTyped] = useState(code)
  const [course, setCourse] = useState<CourseInfo | null>(null)
  const [holes, setHoles] = useState<Record<number, HoleView>>({})
  const [selected, setSelected] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [showTrees, setShowTrees] = useState(true)
  const run = useRef(0)

  // Load the course, then make its holes one by one (the one being looked at first).
  useEffect(() => {
    const token = ++run.current
    setCourse(null)
    setHoles({})
    setError(null)
    setSelected(0)
    loadCourse(code)
      .then(async (info) => {
        if (run.current !== token) return
        setCourse(info)
        setTyped(info.code)
        for (let i = 0; i < info.pars.length; i++) {
          const h = await loadHole(info.code, i)
          if (run.current !== token) return
          setHoles((prev) => ({ ...prev, [i]: h }))
        }
      })
      .catch((e: Error) => run.current === token && setError(e.message))
  }, [code])

  const openTyped = useCallback(() => {
    try {
      const d = parseDesignCode(typed)
      setCode(designCode(d))
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [typed])

  const newDay = useCallback(() => {
    try {
      const d = parseDesignCode(code)
      if (d.generation < 6) {
        setError('New day needs a SAS2 code (Sendaswing generator). SAS1 codes roll their day from the layout seed.')
        return
      }
      setCode(designCode({ ...d, conditionsSeed: randomSeed() }))
    } catch (e) {
      setError((e as Error).message)
    }
  }, [code])

  const hole = holes[selected]
  const totalYards = Object.values(holes).reduce((s, h) => s + h.yards, 0)

  return (
    <div className="h-full w-full flex flex-col bg-forest-950 text-white/85 overflow-hidden">
      {/* Top bar: code, new course, new day */}
      <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-gold-500/15 bg-forest-900">
        <Flag size={18} className="text-gold-400" />
        <span className="text-sm font-semibold text-gold-200 mr-2">Course generator</span>
        <input
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && openTyped()}
          spellCheck={false}
          className="font-mono text-xs w-[360px] max-w-full px-2 py-1.5 rounded bg-forest-950 border border-gold-500/20 focus:border-gold-400 outline-none"
          data-no-global-hotkeys
        />
        <Btn onClick={openTyped}>Open</Btn>
        <Btn title="Copy the course code" onClick={() => void navigator.clipboard.writeText(course?.code ?? code)}>
          <Copy size={14} />
        </Btn>
        <span className="w-px h-6 bg-gold-500/15 mx-1" />
        <select value={biome} onChange={(e) => setBiome(Number(e.target.value) as BiomeId)} className={selectCls}>
          {DESIGN_BIOMES.map((b) => (
            <option key={b} value={b}>{getBiome(b).name}</option>
          ))}
        </select>
        <select value={mode} onChange={(e) => setMode(Number(e.target.value) as CourseMode)} className={selectCls}>
          {MODES.map((m) => (
            <option key={m.mode} value={m.mode}>{m.label}</option>
          ))}
        </select>
        <select value={count} onChange={(e) => setCount(Number(e.target.value))} className={selectCls}>
          <option value={9}>9 holes</option>
          <option value={18}>18 holes</option>
        </select>
        <Btn primary onClick={() => setCode(newCode(biome, mode, count))}>
          <Dices size={14} /> New course
        </Btn>
        <Btn onClick={newDay} title="Same holes, other conditions (a new code with its own records)">
          <Sun size={14} /> New day
        </Btn>
        <Btn onClick={() => setShowTrees((v) => !v)} title="Show or hide the trees" active={showTrees}>
          <Trees size={14} />
        </Btn>
      </div>

      {error && <div className="px-4 py-2 text-xs text-red-300 bg-red-900/30 border-b border-red-500/20">{error}</div>}

      <div className="flex-1 min-h-0 flex">
        {/* Holes */}
        <div className="w-[190px] shrink-0 overflow-y-auto border-r border-gold-500/10 p-2 flex flex-col gap-1">
          {course?.pars.map((par, i) => {
            const h = holes[i]
            return (
              <button
                key={i}
                onClick={() => setSelected(i)}
                className={`text-left px-2 py-1.5 rounded text-xs flex items-center gap-2 ${i === selected ? 'bg-gold-500/20 text-gold-100' : 'hover:bg-white/5'}`}
              >
                <span className="w-6 text-gold-400 font-semibold">{i + 1}</span>
                <span className="w-10">Par {par}</span>
                <span className="flex-1 text-white/50">{h ? `${h.yards} yd` : ''}</span>
                {!h && <Loader2 size={12} className="animate-spin text-white/30" />}
              </button>
            )
          })}
          {course && (
            <div className="mt-2 px-2 text-[11px] text-white/40 leading-relaxed">
              {course.name} · par {course.pars.reduce((a, b) => a + b, 0)}
              {totalYards > 0 && Object.keys(holes).length === course.pars.length && <> · {totalYards} yd</>}
            </div>
          )}
        </div>

        {/* Map */}
        <div className="flex-1 min-w-0 flex items-center justify-center p-4 bg-black/20">
          {hole ? <HoleMap hole={hole} trees={showTrees} /> : <Loader2 size={28} className="animate-spin text-gold-400/60" />}
        </div>

        {/* Facts */}
        <div className="w-[260px] shrink-0 overflow-y-auto border-l border-gold-500/10 p-4 text-xs flex flex-col gap-3">
          {course && (
            <Section title="Course">
              <Row k="Generator" v={course.generation >= 6 ? 'Sendaswing (generation 6)' : 'Birdies (generation 5)'} />
              <Row k="Conditions" v={course.conditions.name} />
              <Row k="Green speed" v={`Stimp ${course.conditions.stimp}`} />
              {course.islandHole >= 0 && <Row k="Island green" v={`Hole ${course.islandHole + 1}`} />}
            </Section>
          )}
          {hole && (
            <>
              <Section title={`Hole ${hole.number}`}>
                <Row k="Par" v={String(hole.par)} />
                <Row k="Yards" v={String(hole.yards)} />
                <Row k="Type" v={label(hole.archetype)} />
                <Row k="Doglegs" v={hole.doglegs.length === 0 ? 'Straight' : hole.doglegs.map((d) => `${Math.abs(d.turn)}° ${d.turn > 0 ? 'right' : 'left'} at ${d.at}`).join(', ')} />
                <Row k="Plays" v={`${hole.elevationChange > 0 ? 'uphill' : 'downhill'} ${Math.abs(hole.elevationChange).toFixed(0)} ft`} />
                <Row k="Trees" v={String(hole.trees.length / 6)} />
                <Row k="Pin spots" v={String(hole.pinCandidates.length)} />
              </Section>
              <Section title="Today">
                <Row k="Wind" v={`${hole.conditions.windMph} mph from ${hole.conditions.windFromDeg}°`} />
                <Row k="Stimp" v={String(hole.conditions.stimp)} />
                <Row k="Firmness" v={String(hole.conditions.firmness)} />
              </Section>
              <Section title="Built">
                <Row k="Tries" v={`${hole.attempts}${hole.fallback ? ' (safe version)' : ''}`} />
                <Row k="Time" v={`${hole.ms} ms`} />
              </Section>
              {hole.notes.length > 0 && <div className="text-white/45 leading-relaxed">{hole.notes.join(' · ')}</div>}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

const label = (archetype: string): string => archetype.replace(/([a-z])([A-Z])/g, '$1 $2')

function HoleMap({ hole, trees }: { hole: HoleView; trees: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (ref.current) drawHole(ref.current, hole, { trees, scale: 3 })
  }, [hole, trees])
  return <canvas ref={ref} className="max-w-full max-h-full object-contain rounded shadow-lg" />
}

const selectCls = 'text-xs px-2 py-1.5 rounded bg-forest-950 border border-gold-500/20 outline-none'

function Btn({ children, onClick, title, primary, active }: { children: React.ReactNode; onClick: () => void; title?: string; primary?: boolean; active?: boolean }) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={`text-xs px-2.5 py-1.5 rounded flex items-center gap-1.5 border ${
        primary ? 'bg-gold-500 text-forest-950 border-gold-400 font-semibold hover:bg-gold-400' : active ? 'bg-gold-500/20 border-gold-500/40 text-gold-100' : 'border-gold-500/20 hover:bg-white/5'
      }`}
    >
      {children}
    </button>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="text-[11px] uppercase tracking-[0.14em] text-gold-500/80">{title}</div>
      {children}
    </div>
  )
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex gap-2">
      <span className="w-20 shrink-0 text-white/40">{k}</span>
      <span className="text-white/85">{v}</span>
    </div>
  )
}
