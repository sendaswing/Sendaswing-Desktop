import { nameOf } from '../../../../shared/course/courseName'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Box, Copy, Dices, Flag, Gauge, Layers, Loader2, Map as MapIcon, Mountain, RotateCcw, Sparkles, Sun, Trees } from 'lucide-react'
import { PerformancePanel } from './PerformancePanel'
import { QUALITY_TIERS, getQuality, setQuality } from '../../lib/sim/quality'
import type { QualityTier } from '../../lib/sim/quality'
import { DESIGN_BIOMES, designCode, makeDesign } from '../../../../shared/course/codes'
import { getBiome } from '../../../../shared/course/biomes'
import { CourseMode } from '../../../../shared/course/types'
import type { BiomeId, DesignSettings } from '../../../../shared/course/types'
import { DEFAULT_TUNING, TUNING_KNOBS, isDefaultTuning, tuningDiff, withTuning } from '../../../../shared/course/tuning'
import type { GenTuning } from '../../../../shared/course/tuning'
import { loadCourse, loadHole } from '../../lib/sim/courseClient'
import type { CourseInfo, HoleView } from '../../lib/sim/courseTypes'
import { drawHole } from '../../lib/sim/drawHole'
import { SIM_CAMERAS } from './simCameras'
import type { SimCamera } from './simCameras'
import type { SimScene } from './SimScene'
import { DAY_KNOBS, rolledDay, withDay } from '../../../../shared/course/dayOverrides'
import type { DayConditions, DayKey, DayOverrides } from '../../../../shared/course/dayOverrides'
import { COURSE_ART } from '../../lib/sim/quality'
import { DEFAULT_GROUND, GROUND_KNOBS, GROUND_SLOTS, PATTERNS, groundFromBag, groundLibrary, groundToBag } from '../../lib/sim/groundSettings'
import { courseCode, emptyLook, parseCourseCode } from '../../../../shared/course/courseCode'
import type { CourseLook, FullCourse } from '../../../../shared/course/courseCode'
import type { GroundSettings, GroundTexture } from '../../lib/sim/groundSettings'

/**
 * Sim tab — course generator preview (Sim Stage 2, Dec 2026).
 *
 * Make or paste a course code (SAS2 = Sendaswing's generator, SAS1 = Birdies' last one) and see
 * every hole, from above (Map) or in 3D with camera presets (Player, Landing 45°, Green, Overhead,
 * Free; C cycles them). The picture always fills the view: the hole keeps its height and the sides
 * are out-of-play scenery (shared/course/surround.ts). The right panel has the hole's facts and a
 * deliberately plain tuning panel: every course setting, every day setting, both seeds, and the
 * generator's tuning numbers (shared/course/tuning.ts). All of it lives in the course code (SAS3 carries
 * tuning that differs from the defaults). Holes are built in a worker (lib/sim/courseWorker.ts), one at a time.
 */

const MODES: { mode: CourseMode; label: string }[] = [
  { mode: CourseMode.Normal, label: 'Normal' },
  { mode: CourseMode.ParThree, label: 'Par 3' },
  { mode: CourseMode.Championship, label: 'Championship' },
]

/** Course settings (shape the layout) and day settings (conditions only), with their choices in order. */
export const COURSE_SETTINGS: { key: keyof DesignSettings; label: string; options: string[] }[] = [
  { key: 'length', label: 'Length', options: ['Balanced', 'Shorter', 'Longer'] },
  { key: 'character', label: 'Character', options: ['Balanced', 'Open, running', 'Strategic', 'Demanding'] },
  { key: 'terrain', label: 'Terrain', options: ['Default', 'Gentle', 'Rolling', 'Dramatic'] },
  { key: 'water', label: 'Water', options: ['Default', 'Less', 'More', 'None'] },
  { key: 'sand', label: 'Sand', options: ['Default', 'Less', 'More', 'None'] },
  { key: 'trees', label: 'Trees', options: ['Default', 'Less', 'More', 'None'] },
  { key: 'islands', label: 'Island greens', options: ['Default', 'Off', 'Featured'] },
]
export const DAY_SETTINGS: { key: keyof DesignSettings; label: string; options: string[] }[] = [
  { key: 'firmness', label: 'Firmness', options: ['Default', 'Softer', 'Firmer'] },
  { key: 'speed', label: 'Green speed', options: ['Default', 'Slower', 'Faster'] },
  { key: 'wind', label: 'Wind', options: ['Default', 'Calmer', 'Windier'] },
  { key: 'pins', label: 'Pins', options: ['Default', 'Easier', 'Harder'] },
  { key: 'grass', label: 'Fairway grass', options: ['Default', 'Shorter', 'Longer'] },
  { key: 'rough', label: 'Rough', options: ['Default', 'Shorter', 'Longer'] },
  { key: 'moisture', label: 'Moisture', options: ['Default', 'Drier', 'Wetter'] },
]

/** The course on screen (a full code); the Sim tab's design menu leaves its new code here too. */
export const SIM_CODE_KEY = 'sas-sim-code'

export function startCode(): string {
  const saved = localStorage.getItem(SIM_CODE_KEY)
  if (saved) {
    try {
      parseCourseCode(saved)
      return saved
    } catch {
      /* fall through */
    }
  }
  return newCode(DESIGN_BIOMES[0], CourseMode.Normal, 9)
}

function readCode(code: string): FullCourse | null {
  try {
    return parseCourseCode(code)
  } catch {
    return null
  }
}
export const randomSeed = (): number => (crypto.getRandomValues(new Uint32Array(1))[0] || 1) >>> 0
export const hex = (n: number): string => (n >>> 0).toString(16).toUpperCase().padStart(8, '0')
const roundAspect = (a: number): number => Math.round(a * 20) / 20

function newCode(biome: BiomeId, mode: CourseMode, count: number): string {
  return designCode(makeDesign({ seed: randomSeed(), biome, mode, count }))
}


function CourseSection({ active }: { active: boolean }) {
  const [biome, setBiome] = useState<BiomeId>(DESIGN_BIOMES[0])
  const [mode, setMode] = useState<CourseMode>(CourseMode.Normal)
  const [count, setCount] = useState(9)
  const [code, setCode] = useState(startCode)
  const [typed, setTyped] = useState(code)
  const [course, setCourse] = useState<CourseInfo | null>(null)
  const [holes, setHoles] = useState<Record<number, HoleView>>({})
  const [selected, setSelected] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [showTrees, setShowTrees] = useState(true)
  const [showFeatures, setShowFeatures] = useState(true)
  const [view, setView] = useState<'map' | '3d'>('map')
  const [camera, setCamera] = useState<SimCamera>('overhead')
  const [panel, setPanel] = useState<'facts' | 'tune' | 'grass'>('facts')
  // The code carries everything (layout, day, grass, tree and rock types). Any change = a new code.
  const full = readCode(code)
  const genCode = full ? designCode(full.design) : code
  const day: DayOverrides = full?.day ?? {}
  const look: CourseLook = full?.look ?? emptyLook()
  const groundKey = JSON.stringify(look.ground)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const ground: GroundSettings = useMemo(() => groundFromBag(look.ground), [groundKey])
  const edit = useCallback(
    (change: (f: FullCourse) => FullCourse) => {
      const f = readCode(code)
      if (!f) return
      try {
        setCode(courseCode(change(f)))
        setError(null)
      } catch (e) {
        setError((e as Error).message)
      }
    },
    [code],
  )
  const setDay = useCallback((d: DayOverrides) => edit((f) => ({ ...f, day: d })), [edit])
  const setGround = useCallback((g: GroundSettings) => edit((f) => ({ ...f, look: { ...f.look, ground: groundToBag(g) } })), [edit])
  useEffect(() => {
    localStorage.setItem(SIM_CODE_KEY, code)
    setTyped(code)
  }, [code])
  // The Sim tab's design menu can hand over a new code while this section is open.
  useEffect(() => {
    const onStorage = (e: StorageEvent): void => {
      if (e.key === SIM_CODE_KEY && e.newValue && e.newValue !== code && readCode(e.newValue)) setCode(e.newValue)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [code])
  useEffect(() => {
    if (!active) return
    const saved = localStorage.getItem(SIM_CODE_KEY)
    if (saved && saved !== code && readCode(saved)) setCode(saved)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active])
  // Tuning is part of the code too (fairway width, green size, doglegs …).
  const tuningKey = JSON.stringify(tuningDiff(full?.tuning ?? {}))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tuning: GenTuning = useMemo(() => withTuning(full?.tuning), [tuningKey])
  const setTuning = useCallback((t: GenTuning) => edit((f) => ({ ...f, tuning: tuningDiff(t) })), [edit])
  // What the holes are built with (the sliders apply a moment after they stop moving).
  const [applied, setApplied] = useState<GenTuning>(tuning)
  const [aspect, setAspect] = useState(16 / 9)
  const run = useRef(0)
  const aspectRef = useRef(aspect)
  aspectRef.current = aspect
  const box = useRef<HTMLDivElement>(null)

  const custom = !isDefaultTuning(applied)
  const tuningArg = custom ? applied : null

  useEffect(() => {
    const t = setTimeout(() => setApplied(tuning), 450)
    return () => clearTimeout(t)
  }, [tuning])

  // The view's shape, so the scenery can fill it.
  useEffect(() => {
    const el = box.current
    if (!el) return
    let t: ReturnType<typeof setTimeout> | undefined
    const ro = new ResizeObserver(() => {
      clearTimeout(t)
      t = setTimeout(() => {
        if (el.clientWidth > 50 && el.clientHeight > 50) setAspect(roundAspect(el.clientWidth / el.clientHeight))
      }, 300)
    })
    ro.observe(el)
    return () => {
      ro.disconnect()
      clearTimeout(t)
    }
  }, [])

  // Load the course, then make its holes one by one.
  useEffect(() => {
    const token = ++run.current
    setCourse(null)
    setHoles({})
    setError(null)
    loadCourse(genCode, tuningArg)
      .then(async (info) => {
        if (run.current !== token) return
        setCourse(info)
        setSelected((s) => Math.min(s, info.pars.length - 1))
        for (let i = 0; i < info.pars.length; i++) {
          const h = await loadHole(info.code, i, aspectRef.current, tuningArg)
          if (run.current !== token) return
          setHoles((prev) => ({ ...prev, [i]: h }))
        }
      })
      .catch((e: Error) => run.current === token && setError(e.message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [genCode, applied])

  // A new screen shape: rebuild the scenery of the hole on screen (the hole itself is cached).
  const hole = holes[selected]
  useEffect(() => {
    if (!course || !hole) return
    if (Math.abs(roundAspect(hole.surround.width / hole.surround.height) - aspect) < 0.06) return
    const token = run.current
    loadHole(course.code, selected, aspect, tuningArg)
      .then((h) => run.current === token && setHoles((prev) => ({ ...prev, [selected]: h })))
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aspect, selected, course, hole])

  const design: DesignSettings | null = full?.design ?? null

  const setDesign = useCallback((change: Partial<DesignSettings>) => edit((f) => ({ ...f, design: makeDesign({ ...f.design, ...change }) })), [edit])

  const openTyped = useCallback(() => {
    try {
      setCode(courseCode(parseCourseCode(typed)))
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [typed])

  const newDay = useCallback(() => {
    try {
      const f = parseCourseCode(code)
      if (f.design.generation < 6) {
        setError('New day needs a SAS2 code (Sendaswing generator). SAS1 codes roll their day from the layout seed.')
        return
      }
      // A new day shows what the new seed rolled, so the exact day sliders go back to "rolled".
      setCode(courseCode({ ...f, design: { ...f.design, conditionsSeed: randomSeed() }, day: {} }))
    } catch (e) {
      setError((e as Error).message)
    }
  }, [code])

  // C cycles the cameras in 3D.
  useEffect(() => {
    if (view !== '3d' || !active) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'c' && e.key !== 'C') return
      if ((e.target as HTMLElement | null)?.closest?.('input, select, textarea')) return
      setCamera((c) => SIM_CAMERAS[(SIM_CAMERAS.findIndex((x) => x.id === c) + 1) % SIM_CAMERAS.length].id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view, active])

  const totalYards = Object.values(holes).reduce((s, h) => s + h.yards, 0)

  return (
    <div className="h-full w-full flex flex-col bg-forest-950 text-white/85 overflow-hidden">
      {/* Top bar: code, new course, new day, views */}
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
        <Btn title="Copy the course code" onClick={() => void navigator.clipboard.writeText(code)}>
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
        <span className="w-px h-6 bg-gold-500/15 mx-1" />
        <Btn onClick={() => setView('map')} active={view === 'map'} title="Map from above">
          <MapIcon size={14} /> Map
        </Btn>
        <Btn onClick={() => setView('3d')} active={view === '3d'} title="3D view with cameras">
          <Box size={14} /> 3D
        </Btn>
        <Btn onClick={() => setShowTrees((v) => !v)} title="Show or hide the trees" active={showTrees}>
          <Trees size={14} />
        </Btn>
        <Btn onClick={() => setShowFeatures((v) => !v)} title="Label the in-play features on the map" active={showFeatures}>
          <Sparkles size={14} />
        </Btn>
        {custom && <span className="text-[11px] px-2 py-1 rounded bg-amber-500/20 text-amber-200 border border-amber-400/30" title="Carried in the course code">Custom tuning</span>}
      </div>

      {error && <div className="px-4 py-2 text-xs text-red-300 bg-red-900/30 border-b border-red-500/20">{error}</div>}

      <div className="flex-1 min-h-0 flex">
        {/* Holes */}
        <div className="w-[170px] shrink-0 overflow-y-auto border-r border-gold-500/10 p-2 flex flex-col gap-1">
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

        {/* The view: fills its box edge to edge */}
        <div ref={box} className="flex-1 min-w-0 relative bg-black/30 overflow-hidden">
          {!hole && (
            <div className="absolute inset-0 flex items-center justify-center">
              <Loader2 size={28} className="animate-spin text-gold-400/60" />
            </div>
          )}
          {hole && view === 'map' && <HoleMap hole={hole} trees={showTrees} features={showFeatures} />}
          {hole && view === '3d' && <Hole3D hole={hole} trees={showTrees} camera={camera} ground={ground} look={look} windMph={withDay(rolledDay(hole.conditions, hole.biome), day).windMph} />}
          {hole && view === '3d' && (
            <div className="absolute top-3 left-3 flex gap-1 bg-black/45 rounded p-1">
              {SIM_CAMERAS.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setCamera(c.id)}
                  className={`text-[11px] px-2 py-1 rounded ${camera === c.id ? 'bg-gold-500 text-forest-950 font-semibold' : 'text-white/80 hover:bg-white/10'}`}
                >
                  {c.label}
                </button>
              ))}
              <span className="text-[10px] text-white/45 px-1 self-center">Arrow keys = move (Shift = faster) · C = next camera</span>
            </div>
          )}
        </div>

        {/* Facts / tuning */}
        <div className="w-[300px] shrink-0 border-l border-gold-500/10 flex flex-col min-h-0">
          <div className="flex border-b border-gold-500/10 shrink-0">
            {(['facts', 'tune', 'grass'] as const).map((p) => (
              <button
                key={p}
                onClick={() => setPanel(p)}
                className={`flex-1 text-xs py-2 ${panel === p ? 'text-gold-200 border-b-2 border-gold-400' : 'text-white/50 hover:text-white/80'}`}
              >
                {p === 'facts' ? 'Hole & day' : p === 'tune' ? 'Tuning' : 'Grass'}
              </button>
            ))}
          </div>
          <div className="flex-1 overflow-y-auto p-4 text-xs flex flex-col gap-4" data-no-global-hotkeys>
            {panel === 'facts' ? (
              <Facts course={course} hole={hole} day={day} name={full ? nameOf(full) : ''} />
            ) : panel === 'tune' ? (
              design && (
                <TuningPanel
                  design={design} setDesign={setDesign} tuning={tuning} setTuning={setTuning} newDay={newDay}
                  rolled={hole ? rolledDay(hole.conditions, hole.biome) : null} day={day} setDay={setDay}
                />
              )
            ) : (
              <GrassPanel ground={ground} setGround={setGround} look={look} clearTypes={() => edit((f) => ({ ...f, look: { ...f.look, trees: [], rocks: [] } }))} />
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function Facts({ course, hole, day, name }: { course: CourseInfo | null; hole: HoleView | undefined; day: DayOverrides; name: string }) {
  const c = hole ? withDay(rolledDay(hole.conditions, hole.biome), day) : undefined
  const cc = course ? { ...course.conditions, ...pick(day, ['stimp', 'greenFirmness', 'fairwayFirmness', 'fairwaySpeed', 'spinGrip']) } : null
  return (
    <>
      {course && (
        <Section title="Course">
          {name && <Row k="Name" v={name} />}
          <Row k="Generator" v={course.generation >= 6 ? 'Sendaswing (generation 6)' : 'Birdies (generation 5)'} />
          <Row k="Day" v={course.conditions.name + (Object.keys(day).length ? ' (set by hand)' : '')} />
          <Row k="Green speed" v={`Stimp ${cc!.stimp}`} />
          <Row k="Green firm" v={cc!.greenFirmness.toFixed(2)} />
          <Row k="Fairway firm" v={cc!.fairwayFirmness.toFixed(2)} />
          <Row k="Fairway roll" v={`× ${cc!.fairwaySpeed.toFixed(2)}`} />
          <Row k="Spin grip" v={`× ${cc!.spinGrip.toFixed(2)}`} />
          {course.islandHole >= 0 && <Row k="Island green" v={`Hole ${course.islandHole + 1}`} />}
        </Section>
      )}
      {hole && c && (
        <>
          <Section title={`Hole ${hole.number}`}>
            <Row k="Par" v={String(hole.par)} />
            <Row k="Yards" v={String(hole.yards)} />
            <Row k="Type" v={label(hole.archetype)} />
            <Row k="Fairway" v={hole.fairwayStyle || 'classic'} />
            <Row k="Doglegs" v={hole.doglegs.length === 0 ? 'Straight' : hole.doglegs.map((d) => `${Math.abs(d.turn)}° ${d.turn > 0 ? 'right' : 'left'} at ${d.at}`).join(', ')} />
            <Row k="Plays" v={`${hole.elevationChange > 0 ? 'uphill' : 'downhill'} ${Math.abs(hole.elevationChange).toFixed(0)} ft`} />
            <Row k="Trees" v={String(hole.trees.length / 6)} />
            <Row k="Features" v={hole.features.length === 0 ? 'none' : hole.features.map((f) => featureName(f.kind)).join(', ')} />
            <Row k="Pin spots" v={String(hole.pinCandidates.length)} />
          </Section>
          <Section title="Today on this hole">
            <Row k="Wind" v={`${c.windMph} mph from ${c.windFromDeg}°`} />
            <Row k="Temperature" v={`${c.tempF}°F`} />
            <Row k="Stimp" v={String(c.stimp)} />
            <Row k="Firmness" v={String(c.firmness)} />
            <Row k="Green firm" v={c.greenFirmness.toFixed(2)} />
            <Row k="Fairway firm" v={c.fairwayFirmness.toFixed(2)} />
            <Row k="Fairway roll" v={`× ${c.fairwaySpeed.toFixed(2)}`} />
            <Row k="Spin grip" v={`× ${c.spinGrip.toFixed(2)}`} />
            <Row k="Grain" v={c.grainDeg === null ? 'none' : `toward ${c.grainDeg}°`} />
            <Row k="Fairway grass" v={`${c.grassMm} mm`} />
            <Row k="Rough" v={`${c.roughMm} mm`} />
            <Row k="Moisture" v={c.moisture.toFixed(2)} />
          </Section>
          <Section title="Built">
            <Row k="Tries" v={`${hole.attempts}${hole.fallback ? ' (safe version)' : ''}`} />
            <Row k="Time" v={`${hole.ms} ms`} />
            {hole.rejected.length > 0 && <Row k="Rejected" v={hole.rejected.slice(0, 3).join('; ')} />}
          </Section>
          {hole.notes.length > 0 && <div className="text-white/45 leading-relaxed">{hole.notes.join(' · ')}</div>}
        </>
      )}
    </>
  )
}

function TuningPanel({
  design, setDesign, tuning, setTuning, newDay, rolled, day, setDay,
}: {
  design: DesignSettings
  setDesign: (c: Partial<DesignSettings>) => void
  tuning: GenTuning
  setTuning: (t: GenTuning) => void
  newDay: () => void
  rolled: DayConditions | null
  day: DayOverrides
  setDay: (d: DayOverrides) => void
}) {
  const groups = [...new Set(TUNING_KNOBS.map((k) => k.group))]
  return (
    <>
      <Section title="Seeds">
        <SeedRow label="Layout" value={design.seed} onChange={(v) => setDesign({ seed: v })} />
        <SeedRow label="Day" value={design.conditionsSeed} onChange={(v) => setDesign({ conditionsSeed: v })} />
        <div className="flex gap-1">
          <Btn onClick={() => setDesign({ seed: randomSeed() })}><Dices size={12} /> New layout</Btn>
          <Btn onClick={newDay}><Sun size={12} /> New day</Btn>
        </div>
      </Section>
      <Section title="Course settings (change the layout)">
        {COURSE_SETTINGS.map((s) => (
          <ChoiceRow key={s.key} label={s.label} options={s.options} value={design[s.key] as number} onChange={(v) => setDesign({ [s.key]: v })} />
        ))}
      </Section>
      <Section title="Day settings (same layout)">
        {DAY_SETTINGS.map((s) => (
          <ChoiceRow key={s.key} label={s.label} options={s.options} value={design[s.key] as number} onChange={(v) => setDesign({ [s.key]: v })} />
        ))}
      </Section>
      {rolled && <DaySliders rolled={rolled} day={day} setDay={setDay} />}
      <div className="flex items-center justify-between">
        <div className="text-[11px] uppercase tracking-[0.14em] text-gold-500/80">Generator tuning</div>
        <Btn onClick={() => setTuning({ ...DEFAULT_TUNING })} title="Back to the default numbers">
          <RotateCcw size={12} /> Defaults
        </Btn>
      </div>
      <div className="text-[11px] text-white/40 leading-relaxed -mt-2">
        Moving these rebuilds this course as a preview. Course codes keep using the defaults until the numbers are settled.
      </div>
      {groups.map((g) => (
        <Section key={g} title={g}>
          {TUNING_KNOBS.filter((k) => k.group === g).map((k) => (
            <label key={k.key} className="flex flex-col gap-0.5">
              <span className="flex justify-between gap-2">
                <span className={tuning[k.key] !== DEFAULT_TUNING[k.key] ? 'text-amber-200' : 'text-white/60'}>{k.label}</span>
                <span className="font-mono text-white/80">{fmt(tuning[k.key], k.step)}</span>
              </span>
              <input
                type="range"
                min={k.min}
                max={k.max}
                step={k.step}
                value={tuning[k.key]}
                onChange={(e) => setTuning({ ...tuning, [k.key]: Number(e.target.value) })}
                className="accent-[#e2bd6a]"
              />
            </label>
          ))}
        </Section>
      ))}
    </>
  )
}

function pick(o: DayOverrides, keys: DayKey[]): DayOverrides {
  const out: DayOverrides = {}
  for (const k of keys) if (o[k] !== undefined) out[k] = o[k]
  return out
}

/**
 * Exact day sliders. "New day" rolls these from the day seed; moving one sets it by hand for every
 * hole (gold), the ↺ puts it back to what the seed rolled. A preview: course codes don't carry them yet.
 */
export function DaySliders({ rolled, day, setDay }: { rolled: DayConditions | null; day: DayOverrides; setDay: (d: DayOverrides) => void }) {
  const any = Object.keys(day).length > 0
  return (
    <>
      <div className="flex items-center justify-between">
        <div className="text-[11px] uppercase tracking-[0.14em] text-gold-500/80">Day, exact</div>
        {any && (
          <Btn onClick={() => setDay({})} title="Back to what the day seed rolled">
            <RotateCcw size={12} /> Rolled day
          </Btn>
        )}
      </div>
      <div className="text-[11px] text-white/40 leading-relaxed -mt-2">
        New day rolls firmness, green speed, roll, spin grip, and each hole's wind and grain. Move a slider to set it by hand for every hole.
      </div>
      {DAY_KNOBS.map((k) => {
        const set = day[k.key] !== undefined
        // With no hole yet (the design menu), an unset value is whatever the day seed rolls.
        const r = rolled ? rolled[k.key] : null
        const v = (set ? day[k.key] : r) ?? (k.min + k.max) / 2
        const shown = !set && !rolled ? 'rolled' : r === null && !set ? 'none' : `${fmt(v, k.step)}${k.unit ? ' ' + k.unit : ''}`
        return (
          <label key={k.key} className="flex flex-col gap-0.5">
            <span className="flex justify-between gap-2 items-center">
              <span className={set ? 'text-amber-200' : 'text-white/60'}>{k.label}</span>
              <span className="flex items-center gap-1">
                <span className="font-mono text-white/80">{shown}</span>
                {set && (
                  <button
                    onClick={(e) => {
                      e.preventDefault()
                      const next = { ...day }
                      delete next[k.key]
                      setDay(next)
                    }}
                    title="Back to the rolled value"
                    className="text-white/50 hover:text-white"
                  >
                    <RotateCcw size={11} />
                  </button>
                )}
              </span>
            </span>
            <input
              type="range" min={k.min} max={k.max} step={k.step} value={v}
              onChange={(e) => setDay({ ...day, [k.key]: Number(e.target.value) })}
              className={set ? 'accent-[#e2bd6a]' : 'accent-[#6b7d6b]'}
            />
          </label>
        )
      })}
    </>
  )
}

/** The Ground lab's grass sliders and texture pickers, on the course 3D view. */
export function GrassPanel({ ground, setGround, look, clearTypes }: { ground: GroundSettings; setGround: (g: GroundSettings) => void; look?: CourseLook; clearTypes?: () => void }) {
  const tier = COURSE_ART[getQuality()]
  const [lib, setLib] = useState<GroundTexture[]>([])
  useEffect(() => {
    groundLibrary().then(setLib, () => setLib([]))
  }, [])
  const groups = [...new Set(GROUND_KNOBS.map((k) => k.group))]
  const capOf = (key: string): number | null => (key === 'density' ? tier.blades : key === 'radius' ? tier.bladeRadius : null)
  const byGroup: Record<string, GroundTexture[]> = {}
  lib.forEach((t) => (byGroup[t.group] ??= []).push(t))
  return (
    <>
      <div className="flex items-center justify-between">
        <div className="text-[11px] text-white/40 leading-relaxed">Shows in the 3D view. Same knobs as the Ground lab.</div>
        <Btn onClick={() => setGround({ ...DEFAULT_GROUND, textures: {} })} title="Back to the defaults">
          <RotateCcw size={12} /> Defaults
        </Btn>
      </div>
      {look && clearTypes && (<>
      <Section title="Tree and rock types in this code">
        <div className="text-white/60">
          {look.trees.length || look.rocks.length
            ? `${look.trees.length} tree type${look.trees.length === 1 ? '' : 's'}, ${look.rocks.length} rock type${look.rocks.length === 1 ? '' : 's'} from a build profile.`
            : "The biome's own trees and rocks. Pick your own in Sim → Quickplay → Advanced."}
        </div>
        {(look.trees.length > 0 || look.rocks.length > 0) && (
          <div>
            <Btn onClick={clearTypes} title="Back to the biome's own trees and rocks (a new code)">
              <RotateCcw size={12} /> Biome trees and rocks
            </Btn>
          </div>
        )}
      </Section>
      <div className="text-[11px] text-white/40 leading-relaxed -mt-2">Every change here makes a new course code.</div>
      </>)}
      <Section title="Mowing">
        <div className="flex items-center gap-2">
          <span className="w-24 shrink-0 text-white/40">Fairway pattern</span>
          <select value={ground.pattern} onChange={(e) => setGround({ ...ground, pattern: Number(e.target.value) })} className={`${selectCls} flex-1 min-w-0`}>
            {PATTERNS.map((p, i) => (
              <option key={i} value={i}>{p}</option>
            ))}
          </select>
        </div>
      </Section>
      {groups.map((g) => (
        <Section key={g} title={g}>
          {g === 'Grass blades' && (
            <label className="flex items-center gap-2 text-white/60">
              <input type="checkbox" checked={ground.blades && tier.blades > 0} disabled={tier.blades === 0} onChange={(e) => setGround({ ...ground, blades: e.target.checked })} />
              {tier.blades === 0 ? 'Grass blades (off on this quality)' : 'Grass blades near the camera'}
            </label>
          )}
          {GROUND_KNOBS.filter((k) => k.group === g).map((k) => {
            const cap = capOf(k.key)
            const max = cap === null ? k.max : Math.max(k.min, Math.min(k.max, cap))
            const v = Math.min(ground[k.key], max)
            return (
              <label key={k.key} className="flex flex-col gap-0.5">
                <span className="flex justify-between gap-2">
                  <span className={ground[k.key] !== DEFAULT_GROUND[k.key] ? 'text-amber-200' : 'text-white/60'}>
                    {k.label}
                    {cap !== null && <span className="text-white/35"> (max {max} on this quality)</span>}
                  </span>
                  <span className="font-mono text-white/80">{fmt(v, k.step)}{k.unit ? ' ' + k.unit : ''}</span>
                </span>
                <input
                  type="range" min={k.min} max={max} step={k.step} value={v}
                  onChange={(e) => setGround({ ...ground, [k.key]: Number(e.target.value) })}
                  className="accent-[#e2bd6a]"
                />
              </label>
            )
          })}
        </Section>
      ))}
      <Section title="Grass and ground textures">
        <div className="text-[11px] text-white/40 leading-relaxed">Pick a photo texture per surface. Biome = the biome's own choice.</div>
        {GROUND_SLOTS.map((name, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className={`w-24 shrink-0 ${ground.textures[i] ? 'text-amber-200' : 'text-white/40'}`}>{name}</span>
            <select
              value={ground.textures[i] ?? ''}
              onChange={(e) => {
                const textures = { ...ground.textures }
                if (e.target.value) textures[i] = e.target.value
                else delete textures[i]
                setGround({ ...ground, textures })
              }}
              className={`${selectCls} flex-1 min-w-0`}
            >
              <option value="">Biome</option>
              {Object.entries(byGroup).map(([group, list]) => (
                <optgroup key={group} label={group}>
                  {list.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
        ))}
      </Section>
    </>
  )
}

const fmt = (v: number, step: number): string => (step >= 1 ? String(v) : v.toFixed(step < 0.01 ? 3 : 2))

export function SeedRow({ label: l, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(hex(value))
  useEffect(() => setText(hex(value)), [value])
  const commit = (): void => {
    const n = parseInt(text, 16)
    if (Number.isFinite(n) && n >>> 0 !== value) onChange(n >>> 0)
    else setText(hex(value))
  }
  return (
    <div className="flex items-center gap-2">
      <span className="w-24 shrink-0 text-white/40">{l}</span>
      <input
        value={text}
        onChange={(e) => setText(e.target.value.toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 8))}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
        className="font-mono flex-1 min-w-0 px-2 py-1 rounded bg-forest-950 border border-gold-500/20 outline-none"
      />
    </div>
  )
}

export function ChoiceRow({ label: l, options, value, onChange }: { label: string; options: string[]; value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-24 shrink-0 text-white/40">{l}</span>
      <select value={value} onChange={(e) => onChange(Number(e.target.value))} className={`${selectCls} flex-1 min-w-0`}>
        {options.map((o, i) => (
          <option key={i} value={i}>{o}</option>
        ))}
      </select>
    </div>
  )
}

const FEATURE_NAMES: Record<string, string> = {
  bigTree: 'feature tree', grove: 'grove', rocks: 'rock formation', swamp: 'swamp', hairpinWater: 'risk-reward water', hairpinSand: 'risk-reward sand', sideLake: 'lake along the hole',
}
const featureName = (k: string): string => FEATURE_NAMES[k] ?? k
const label = (archetype: string): string => archetype.replace(/([a-z])([A-Z])/g, '$1 $2')

function HoleMap({ hole, trees, features }: { hole: HoleView; trees: boolean; features: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (ref.current) drawHole(ref.current, hole, { trees, features, scale: 2 })
  }, [hole, trees, features])
  // The scenery was built for this box's shape, so "cover" fills it edge to edge without cutting the hole.
  return <canvas ref={ref} className="absolute inset-0 w-full h-full object-cover" />
}

/** three.js view; the scene (and three.js itself) loads only when 3D is first opened. */
function Hole3D({ hole, trees, camera, ground, look, windMph }: { hole: HoleView; trees: boolean; camera: SimCamera; ground: GroundSettings; look: CourseLook; windMph: number }) {
  const host = useRef<HTMLDivElement>(null)
  const scene = useRef<SimScene | null>(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let alive = true
    void import('./SimScene').then(({ SimScene: Scene }) => {
      if (!alive || !host.current) return
      scene.current = new Scene(host.current)
      setReady(true)
    })
    return () => {
      alive = false
      scene.current?.dispose()
      scene.current = null
    }
  }, [])
  // Ground settings first, so a new hole is built with them.
  useEffect(() => {
    if (ready) scene.current?.setGround(ground)
  }, [ready, ground])
  useEffect(() => {
    if (ready) scene.current?.setWind(windMph)
  }, [ready, windMph])
  const lookKey = JSON.stringify([look.trees, look.rocks])
  useEffect(() => {
    if (ready) scene.current?.setHole(hole, trees, look)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, hole, trees, lookKey])
  useEffect(() => {
    if (ready) scene.current?.setCamera(camera)
  }, [ready, camera])
  return <div ref={host} className="absolute inset-0" />
}

export const selectCls = 'text-xs px-2 py-1.5 rounded bg-forest-950 border border-gold-500/20 outline-none'

export function Btn({ children, onClick, title, primary, active }: { children: React.ReactNode; onClick: () => void; title?: string; primary?: boolean; active?: boolean }) {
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

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="text-[11px] uppercase tracking-[0.14em] text-gold-500/80">{title}</div>
      {children}
    </div>
  )
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex gap-2">
      <span className="w-24 shrink-0 text-white/40">{k}</span>
      <span className="text-white/85">{v}</span>
    </div>
  )
}

// ------------------------------------------------------------------ sections

export type SimSection = 'course' | 'trees' | 'rocks' | 'ground' | 'performance'

const SECTIONS: { id: SimSection; label: string; icon: React.ReactNode; blurb: string }[] = [
  { id: 'course', label: 'Course', icon: <Flag size={15} />, blurb: 'Course generator: codes, holes, map and 3D, cameras, tuning' },
  { id: 'trees', label: 'Trees', icon: <Trees size={15} />, blurb: 'Tree generator: species, detail levels, billboards, forest lab, collision export' },
  { id: 'rocks', label: 'Rocks', icon: <Mountain size={15} />, blurb: 'Rock generator: shapes, rock and cover textures, catalog, collision export' },
  { id: 'ground', label: 'Ground', icon: <Layers size={15} />, blurb: 'Ground and grass lab: surface textures, mowing stripes, bunker rakes, grass blades' },
  { id: 'performance', label: 'Performance', icon: <Gauge size={15} />, blurb: 'Generator speed and graphics card facts' },
]

/** The labs are self-contained pages in public/sim-labs/ (each with its own panels and saved settings). */
const LAB_PAGES: Partial<Record<SimSection, string>> = {
  trees: 'sim-labs/trees/index.html',
  rocks: 'sim-labs/rocks/index.html',
  ground: 'sim-labs/ground/index.html',
}

export const SECTION_KEY = 'sas-sim-section'

/**
 * Sim workbench (Dec 10 2026), shown in the Test tab: one bar of sections. Brendan: keep this
 * structure in Test for a while; the Sim tab itself is the game-mode landing page (SimHome.tsx). Each section opens on first use and then stays loaded (hidden, not
 * closed), so switching back keeps where you were.
 */
export function SimWorkbench() {
  const [section, setSection] = useState<SimSection>(() => {
    const saved = localStorage.getItem(SECTION_KEY) as SimSection | null
    return saved && SECTIONS.some((x) => x.id === saved) ? saved : 'course'
  })
  const [opened, setOpened] = useState<Set<SimSection>>(() => new Set([section]))
  const pick = (id: SimSection): void => {
    setSection(id)
    setOpened((o) => (o.has(id) ? o : new Set(o).add(id)))
    localStorage.setItem(SECTION_KEY, id)
  }
  const current = SECTIONS.find((x) => x.id === section)!
  const [quality, setQ] = useState<QualityTier>(getQuality)
  const pickQuality = (t: QualityTier): void => {
    setQuality(t) // the labs hear this through the storage event and reload themselves
    setQ(t)
  }
  return (
    <div className="h-full w-full flex flex-col bg-forest-950 text-white/85 overflow-hidden">
      <div className="flex items-center gap-1 px-3 pt-2 border-b border-gold-500/20 bg-forest-900">
        {SECTIONS.map((x) => (
          <button
            key={x.id}
            onClick={() => pick(x.id)}
            title={x.blurb}
            className={
              'flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-t-md border border-b-0 ' +
              (x.id === section ? 'bg-forest-950 border-gold-500/30 text-gold-200 font-semibold' : 'border-transparent text-white/60 hover:text-white/90')
            }
          >
            {x.icon}
            {x.label}
          </button>
        ))}
        <span className="ml-auto text-xs text-white/40 pb-1.5 truncate">{current.blurb}</span>
        <label className="flex items-center gap-1.5 pb-1.5 pl-3 text-xs text-white/60 shrink-0" title={QUALITY_TIERS.find((t) => t.id === quality)?.blurb}>
          Quality
          <select
            value={quality}
            onChange={(e) => pickQuality(e.target.value as QualityTier)}
            className="bg-forest-800 border border-gold-500/25 rounded px-1.5 py-0.5 text-gold-100"
          >
            {QUALITY_TIERS.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="relative flex-1 min-h-0">
        {SECTIONS.filter((x) => opened.has(x.id)).map((x) => (
          <div key={x.id} className="absolute inset-0" style={{ visibility: x.id === section ? 'visible' : 'hidden' }}>
            {x.id === 'course' && <CourseSection key={quality} active={section === 'course'} />}
            {x.id === 'performance' && <PerformancePanel />}
            {LAB_PAGES[x.id] && <LabFrame page={LAB_PAGES[x.id]!} title={x.label} active={section === x.id} />}
          </div>
        ))}
      </div>
    </div>
  )
}

// A lab draws only while its section is showing: hidden labs used to keep rendering at full
// speed behind the others, which slowed the whole app (Brendan, Dec 10 2026).
export function LabFrame({ page, title, active }: { page: string; title: string; active: boolean }) {
  const src = new URL(page, document.baseURI).href
  const ref = useRef<HTMLIFrameElement>(null)
  const tell = useCallback(() => ref.current?.contentWindow?.postMessage({ sasActive: active }, '*'), [active])
  useEffect(tell, [tell])
  return <iframe ref={ref} src={src} title={title} onLoad={tell} className="absolute inset-0 w-full h-full border-0 bg-black" />
}
