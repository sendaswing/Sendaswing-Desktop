import React, { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Check, ChevronDown, Copy, Dices, Eye, PencilLine, RotateCcw, Save, Trash2, Wand2 } from 'lucide-react'
import { useUiStore } from '../../store/uiStore'
import { DESIGN_BIOMES, makeDesign } from '../../../../shared/course/codes'
import { BIOME_NAMES, BiomeId, CourseMode } from '../../../../shared/course/types'
import type { DesignSettings } from '../../../../shared/course/types'
import { SPECIES } from '../../../../shared/course/trees'
import { ROCK_TYPES } from '../../../../shared/course/obstaclePlan'
import { MAX_ROCK_TYPES, MAX_TREE_TYPES, courseCode, parseCourseCode } from '../../../../shared/course/courseCode'
import type { DayOverrides } from '../../../../shared/course/dayOverrides'
import { DEFAULT_TUNING, TUNING_KNOBS, tuningDiff } from '../../../../shared/course/tuning'
import type { GenTuning } from '../../../../shared/course/tuning'
import { courseName } from '../../../../shared/course/courseName'
import { COURSE_ART, getQuality } from '../../lib/sim/quality'
import { DEFAULT_GROUND, PATTERNS, groundFromBag, groundToBag } from '../../lib/sim/groundSettings'
import type { GroundSettings } from '../../lib/sim/groundSettings'
import {
  LIBRARY_KEYS, deleteProfile, deleteType, newId, profileLook, readLibrary, readProfiles, saveProfile,
} from '../../lib/sim/buildLibrary'
import type { BuildLibrary, BuildProfile, ProfileType } from '../../lib/sim/buildLibrary'
import { Btn, DaySliders, GrassPanel, LabFrame, SECTION_KEY, SIM_CODE_KEY, SeedRow, Section, randomSeed, selectCls } from './SimView'

/**
 * Course design menu (Dec 10 2026, Brendan; second pass the same day). One menu in sections:
 * Course, Conditions, Grass and (optional) Your own trees and rocks. Each section shows the few
 * sliders most people want and folds the rest away under "More". Make course turns it all into ONE
 * locked course code (courseCode.ts): layout, tuning, day, grass and tree/rock types, so anyone
 * with the code gets the same course. Editing = load a code, change it, make a new code.
 * The Test tab keeps one section per generator for tweaking each one on its own.
 */
type Step = [number, string]
const label = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1).replace(/([a-z])([A-Z])/g, '$1 $2')

// Ordinal settings laid out low → high (the enum numbers aren't in that order).
const LENGTH: Step[] = [[1, 'Shorter'], [0, 'Balanced'], [2, 'Longer']]
const AMOUNT: Step[] = [[3, 'None'], [1, 'Less'], [0, 'Default'], [2, 'More']]
const TERRAIN: Step[] = [[1, 'Gentle'], [0, 'Default'], [2, 'Rolling'], [3, 'Dramatic']]
const ISLANDS: Step[] = [[1, 'Off'], [0, 'Default'], [2, 'Featured']]
const setup = (low: string, high: string): Step[] => [[1, low], [0, 'Default'], [2, high]]
const CHARACTER = ['Balanced', 'Open, running', 'Strategic', 'Demanding']
// The tuning numbers that have their own easy slider.
const EASY_TUNING: (keyof GenTuning)[] = ['fairwayWidth', 'greenSize', 'doglegScale']

const emptyProfile = (): BuildProfile => ({ id: '', name: '', trees: [], rocks: [], ground: {} })

export function DesignMenu({ onBack }: { onBack: () => void }) {
  const setRoute = useUiStore((s) => s.setRoute)
  const [design, setDesign] = useState<DesignSettings>(() => makeDesign({ seed: randomSeed(), conditionsSeed: randomSeed(), biome: DESIGN_BIOMES[0], mode: CourseMode.Normal, count: 18 }))
  const [tuning, setTuning] = useState<GenTuning>({ ...DEFAULT_TUNING })
  const [day, setDay] = useState<DayOverrides>({})
  const [ground, setGround] = useState<GroundSettings>(() => groundFromBag({}))
  const [ownAssets, setOwnAssets] = useState(false)
  const [lib, setLib] = useState<BuildLibrary>(readLibrary)
  const [profiles, setProfiles] = useState<BuildProfile[]>(readProfiles)
  const [profile, setProfile] = useState<BuildProfile>(emptyProfile)
  const [loadText, setLoadText] = useState('')
  const [made, setMade] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  // null = the layout's own default name (it follows the layout seed and biome).
  const [name, setName] = useState<string | null>(null)
  const [askBiome, setAskBiome] = useState<BiomeId | null>(null)

  // The labs save into the same storage: keep the lists fresh.
  useEffect(() => {
    const refresh = (): void => {
      setLib(readLibrary())
      setProfiles(readProfiles())
    }
    const onStorage = (e: StorageEvent): void => {
      if (e.key && LIBRARY_KEYS.includes(e.key)) refresh()
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener('focus', refresh)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  const dirty = (): void => setMade(null)
  const change = (c: Partial<DesignSettings>): void => {
    try {
      setDesign(makeDesign({ ...design, ...c }))
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
    dirty()
  }
  const tune = (c: Partial<GenTuning>): void => {
    setTuning({ ...tuning, ...c })
    dirty()
  }

  const look = useMemo(() => {
    const g = groundToBag(ground)
    return ownAssets ? profileLook({ ...profile, ground: g }, lib) : { ground: g, trees: [], rocks: [] }
  }, [ownAssets, profile, lib, ground])
  const code = useMemo(() => {
    try {
      return courseCode({ design, day, look, tuning: tuningDiff(tuning), name: name ?? undefined })
    } catch {
      return null
    }
  }, [design, day, look, tuning, name])
  const defaultName = courseName(design.seed, design.biome)
  const shownName = name ?? defaultName

  const loadCode = (): void => {
    try {
      const f = parseCourseCode(loadText)
      setDesign(f.design)
      setName(f.name ?? null)
      setDay(f.day)
      setTuning({ ...DEFAULT_TUNING, ...tuningDiff(f.tuning ?? {}) })
      setGround(groundFromBag(f.look.ground))
      if (f.look.trees.length > 0 || f.look.rocks.length > 0) {
        // The code's own types go in as library entries, so they can be kept or swapped.
        const l = readLibrary()
        const add = (kind: 'trees' | 'rocks'): ProfileType[] =>
          f.look[kind].map((t) => {
            const found = l[kind].find((s) => s.base === t.base && JSON.stringify(s.p) === JSON.stringify(t.p))
            if (found) return { id: found.id, for: t.for }
            const id = newId()
            l[kind].push({ id, name: String(t.p.name ?? label(t.base)), base: t.base, p: t.p, saved: new Date().toISOString() })
            return { id, for: t.for }
          })
        const trees = add('trees')
        const rocks = add('rocks')
        localStorage.setItem('sas-build-library', JSON.stringify(l))
        setLib(readLibrary())
        setProfile({ ...emptyProfile(), trees, rocks, ground: f.look.ground })
        setOwnAssets(true)
      } else setOwnAssets(false)
      setError(null)
      dirty()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const make = (): void => {
    if (!code) return
    setMade(code)
    localStorage.setItem(SIM_CODE_KEY, code)
  }
  const preview = (): void => {
    if (!made) return
    localStorage.setItem(SIM_CODE_KEY, made)
    localStorage.setItem(SECTION_KEY, 'course')
    setRoute('test')
  }

  // Switching biome resets the settings to that biome's defaults (Brendan: ask first).
  const somethingSet = (): boolean =>
    Object.keys(tuningDiff(tuning)).length > 0 || Object.values(day).some((v) => v !== undefined) || Object.keys(groundToBag(ground)).length > 0 ||
    JSON.stringify({ ...design, biome: 0 }) !== JSON.stringify({ ...makeDesign({ seed: design.seed, conditionsSeed: design.conditionsSeed, biome: design.biome, mode: design.mode, count: design.count }), biome: 0 })
  const switchBiome = (b: BiomeId): void => {
    setDesign(makeDesign({ seed: design.seed, conditionsSeed: design.conditionsSeed, biome: b, mode: design.mode, count: design.count }))
    setTuning({ ...DEFAULT_TUNING })
    setDay({})
    setGround(groundFromBag({}))
    setAskBiome(null)
    dirty()
  }
  const pickBiome = (b: BiomeId): void => {
    if (b === design.biome) return
    if (somethingSet()) setAskBiome(b)
    else switchBiome(b)
  }

  const islands = design.biome === BiomeId.Islands
  const tuningGroups = [...new Set(TUNING_KNOBS.map((k) => k.group))].filter((g) => g !== 'Hole shape' && (g !== 'Islands' || islands))
  const customTuning = Object.keys(tuningDiff(tuning)).length
  const easyMoved = EASY_TUNING.filter((k) => tuning[k] !== DEFAULT_TUNING[k]).length
  const handDay = Object.values(day).filter((v) => v !== undefined).length
  const groundChanged = Object.keys(groundToBag(ground)).length

  return (
    <div className="h-full w-full overflow-auto bg-forest-950 text-white/85">
      <div className="w-full px-6 py-6 flex flex-col gap-5">
        <header>
          <button onClick={onBack} className="text-xs text-white/50 hover:text-white flex items-center gap-1 mb-2">
            <ArrowLeft size={13} /> Game modes
          </button>
          <div className="text-[11px] uppercase tracking-[0.18em] text-gold-500/80">Quickplay</div>
          <h1 className="text-3xl font-semibold text-gold-200 mt-1">Design a course</h1>
          <p className="text-sm text-white/55 mt-1">Move the sliders you care about and leave the rest. Open "More" in any section for every setting. The code carries all of it, so anyone with the code plays the same course on the same day.</p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-5 text-xs items-start">
          <div className="grid grid-cols-1 2xl:grid-cols-2 gap-5 min-w-0 items-start">
            {/* ---------------- Name, holes, type, biome ---------------- */}
            <section className="2xl:col-span-2 flex flex-col gap-5 rounded-2xl bg-forest-800 border border-gold-500/25 p-6">
              <div className="flex flex-col gap-1">
                <span className="text-[11px] uppercase tracking-[0.14em] text-gold-500/80">Course name</span>
                <div className="flex items-center gap-2">
                  <PencilLine size={20} className="text-gold-500/60 shrink-0" />
                  <input
                    value={shownName}
                    onChange={(e) => { setName(e.target.value.slice(0, 40)); dirty() }}
                    onBlur={() => { if (name !== null && name.trim() === '') setName(null) }}
                    placeholder={defaultName}
                    className="flex-1 min-w-0 bg-transparent text-2xl font-semibold text-gold-100 outline-none border-b border-transparent hover:border-gold-500/30 focus:border-gold-400 pb-1"
                    data-no-global-hotkeys
                  />
                  <Btn onClick={() => { setName(courseName(randomSeed(), design.biome)); dirty() }} title="Another random name"><Dices size={12} /> New name</Btn>
                </div>
                <span className="text-white/40">{name === null ? 'A name made from the layout. Type over it to make it yours; the code carries it.' : 'Your name rides in the course code.'}</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-[2fr_3fr] gap-4">
                <BigChoice options={['9 holes', '18 holes']} value={design.count === 9 ? 0 : 1} onChange={(v) => change({ count: v === 0 ? 9 : 18 })} />
                <BigChoice options={['Par 3', 'Normal', 'Championship']} value={[1, 0, 2].indexOf(design.mode)} onChange={(v) => change({ mode: [1, 0, 2][v] as CourseMode })} />
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-white/60">Biome</span>
                <BigChoice options={DESIGN_BIOMES.map((b) => BIOME_NAMES[b])} value={DESIGN_BIOMES.indexOf(design.biome)} onChange={(i) => pickBiome(DESIGN_BIOMES[i] as BiomeId)} />
                {askBiome !== null && (
                  <div className="flex flex-wrap items-center gap-2 mt-1 rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-2">
                    <span className="text-amber-100 flex-1 min-w-[200px]">
                      Switch to {BIOME_NAMES[askBiome]}? That puts the course, conditions and grass settings back to {BIOME_NAMES[askBiome]}'s defaults. Your name, holes, type and seeds stay.
                    </span>
                    <Btn primary onClick={() => switchBiome(askBiome)}>Switch and reset</Btn>
                    <Btn onClick={() => setAskBiome(null)}>Cancel</Btn>
                  </div>
                )}
              </div>
            </section>

            {/* ---------------- Course ---------------- */}
            <Card title="Course" note="How long the holes are and how they're shaped.">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-3">
                <StepSlider label="Hole length" steps={LENGTH} value={design.length} onChange={(v) => change({ length: v as DesignSettings['length'] })} />
                <NumSlider label="Fairway width" min={0.5} max={1.8} step={0.05} value={tuning.fairwayWidth} def={1} ends={['Narrow', 'Wide']} show={(v) => `${Math.round(v * 100)}%`} onChange={(v) => tune({ fairwayWidth: v })} />
                <NumSlider label="Green size" min={0.6} max={1.6} step={0.05} value={tuning.greenSize} def={1} ends={['Small', 'Big']} show={(v) => `${Math.round(v * 100)}%`} onChange={(v) => tune({ greenSize: v })} />
                <NumSlider label="Doglegs" min={0} max={2} step={0.05} value={tuning.doglegScale} def={DEFAULT_TUNING.doglegScale} ends={['Straight', 'Lots']} show={(v) => (v === 0 ? 'none' : `${Math.round((v / DEFAULT_TUNING.doglegScale) * 100)}%`)} onChange={(v) => tune({ doglegScale: v })} />
              </div>
              <More label="More course settings" count={customTuning - easyMoved}>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-3">
                  <Chips label="Character" options={CHARACTER} value={design.character} onChange={(v) => change({ character: v as DesignSettings['character'] })} />
                  <StepSlider label="Terrain" steps={TERRAIN} value={design.terrain} onChange={(v) => change({ terrain: v as DesignSettings['terrain'] })} />
                  <StepSlider label="Water" steps={AMOUNT} value={design.water} onChange={(v) => change({ water: v as DesignSettings['water'] })} />
                  <StepSlider label="Sand" steps={AMOUNT} value={design.sand} onChange={(v) => change({ sand: v as DesignSettings['sand'] })} />
                  <StepSlider label="Trees" steps={AMOUNT} value={design.trees} onChange={(v) => change({ trees: v as DesignSettings['trees'] })} />
                  <StepSlider label="Island greens" steps={ISLANDS} value={design.islands} onChange={(v) => change({ islands: v as DesignSettings['islands'] })} />
                </div>
                {tuningGroups.map((g) => (
                  <Section key={g} title={g}>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2">
                      {TUNING_KNOBS.filter((k) => k.group === g && !EASY_TUNING.includes(k.key)).map((k) => (
                        <NumSlider key={k.key} label={k.label} min={k.min} max={k.max} step={k.step} value={tuning[k.key]} def={DEFAULT_TUNING[k.key]} onChange={(v) => tune({ [k.key]: v })} />
                      ))}
                    </div>
                  </Section>
                ))}
                <Section title="Seeds">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2">
                    <SeedRow label="Layout" value={design.seed} onChange={(v) => change({ seed: v })} />
                    <SeedRow label="Day" value={design.conditionsSeed} onChange={(v) => change({ conditionsSeed: v })} />
                  </div>
                </Section>
                <div>
                  <Btn onClick={() => { setTuning({ ...DEFAULT_TUNING }); dirty() }}><RotateCcw size={12} /> Course sliders back to default</Btn>
                </div>
              </More>
              <div className="flex gap-1">
                <Btn onClick={() => change({ seed: randomSeed() })} title="Same settings, a different layout"><Dices size={12} /> New layout</Btn>
              </div>
            </Card>

            {/* ---------------- Conditions ---------------- */}
            <Card title="Conditions" note="How the course plays on the day: firm or soft, fast or slow, calm or windy.">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-x-6 gap-y-3">
                <StepSlider label="Firmness" steps={setup('Softer', 'Firmer')} value={design.firmness} onChange={(v) => change({ firmness: v as DesignSettings['firmness'] })} />
                <StepSlider label="Green speed" steps={setup('Slower', 'Faster')} value={design.speed} onChange={(v) => change({ speed: v as DesignSettings['speed'] })} />
                <StepSlider label="Wind" steps={setup('Calmer', 'Windier')} value={design.wind} onChange={(v) => change({ wind: v as DesignSettings['wind'] })} />
              </div>
              <More label="More conditions" count={handDay}>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-3">
                  <StepSlider label="Pins" steps={setup('Easier', 'Harder')} value={design.pins} onChange={(v) => change({ pins: v as DesignSettings['pins'] })} />
                  <StepSlider label="Fairway grass" steps={setup('Shorter', 'Longer')} value={design.grass} onChange={(v) => change({ grass: v as DesignSettings['grass'] })} />
                  <StepSlider label="Rough" steps={setup('Shorter', 'Longer')} value={design.rough} onChange={(v) => change({ rough: v as DesignSettings['rough'] })} />
                  <StepSlider label="Moisture" steps={setup('Drier', 'Wetter')} value={design.moisture} onChange={(v) => change({ moisture: v as DesignSettings['moisture'] })} />
                </div>
                <DaySliders rolled={null} day={day} setDay={(d) => { setDay(d); dirty() }} />
              </More>
              <div className="flex gap-1">
                <Btn onClick={() => { change({ conditionsSeed: randomSeed() }); setDay({}) }} title="Same course, a different day"><Dices size={12} /> New day</Btn>
              </div>
            </Card>

            {/* ---------------- Grass ---------------- */}
            <Card
              title="Grass"
              note="How the turf looks. Leave it on the default, or change the mowing and the blades."
              right={groundChanged > 0 ? <Btn onClick={() => { setGround(groundFromBag({})); dirty() }}><RotateCcw size={12} /> Default grass</Btn> : <span className="text-white/40">Default grass</span>}
            >
              <GrassSimple ground={ground} setGround={(g) => { setGround(g); dirty() }} />
              <More label="More grass settings" count={groundChanged}>
                <GrassPanel ground={ground} setGround={(g) => { setGround(g); dirty() }} />
              </More>
            </Card>

            {/* ---------------- Own trees and rocks ---------------- */}
            <Card
              wide
              title="Your own trees and rocks"
              note={`Optional. Shape trees and rocks with their generators, save them, and pick up to ${MAX_TREE_TYPES} tree types and ${MAX_ROCK_TYPES} rock types for this course.`}
              right={
                <label className="flex items-center gap-2 text-white/70 cursor-pointer whitespace-nowrap">
                  <input type="checkbox" checked={ownAssets} onChange={(e) => { setOwnAssets(e.target.checked); dirty() }} />
                  Use my own
                </label>
              }
            >
              {ownAssets ? (
                <OwnAssets
                  biome={design.biome} lib={lib} setLib={setLib} profile={profile}
                  setProfile={(p) => { setProfile(p); dirty() }}
                  profiles={profiles} setProfiles={setProfiles}
                  ground={ground} setGround={(g) => { setGround(g); dirty() }}
                />
              ) : (
                <div className="text-white/45">Off: the course uses the biome's own trees and rocks.</div>
              )}
            </Card>
          </div>

          {/* ---------------- Make ---------------- */}
          <div className="flex flex-col gap-4 rounded-2xl bg-forest-800 border border-gold-500/25 p-5 lg:sticky lg:top-4">
            <Section title="Your course">
              <div className="text-white/70 leading-relaxed">
                <span className="block text-sm font-semibold text-gold-100">{shownName}</span>
                {BIOME_NAMES[design.biome]}, {design.count} holes{design.mode === CourseMode.ParThree ? ', par 3' : design.mode === CourseMode.Championship ? ', championship' : ''}.{' '}
                {ownAssets && (look.trees.length || look.rocks.length)
                  ? `${look.trees.length} tree type${look.trees.length === 1 ? '' : 's'} and ${look.rocks.length} rock type${look.rocks.length === 1 ? '' : 's'} of your own.`
                  : "The biome's own trees and rocks."}
                {customTuning > 0 && ` ${customTuning} course slider${customTuning === 1 ? '' : 's'} moved.`}
                {handDay > 0 && ` ${handDay} day value${handDay === 1 ? '' : 's'} set by hand.`}
                {groundChanged > 0 && ' Custom grass.'}
              </div>
            </Section>
            <button
              onClick={make}
              disabled={!code}
              className="flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-gold-500 text-forest-950 font-semibold text-sm hover:bg-gold-400 disabled:opacity-40"
            >
              <Wand2 size={16} /> Make course
            </button>
            {error && <div className="text-red-300">{error}</div>}
            {made && (
              <div className="flex flex-col gap-2">
                <div className="font-mono text-[11px] break-all bg-forest-950 rounded p-2 border border-gold-500/20 text-gold-100">{made}</div>
                <div className="text-white/45">{made.length} characters. Anyone with this code gets this exact course and day.</div>
                <div className="flex gap-1 flex-wrap">
                  <Btn onClick={() => { void navigator.clipboard.writeText(made); setCopied(true); setTimeout(() => setCopied(false), 1200) }}>
                    {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? 'Copied' : 'Copy code'}
                  </Btn>
                  <Btn primary onClick={preview}><Eye size={12} /> Preview course</Btn>
                </div>
                <div className="text-white/35">Playing it comes with Quickplay; for now the preview opens it in Test → Course.</div>
              </div>
            )}
            <Section title="Start from a code">
              <div className="flex gap-1">
                <input
                  value={loadText}
                  onChange={(e) => setLoadText(e.target.value)}
                  placeholder="Paste a course code"
                  className="font-mono flex-1 min-w-0 px-2 py-1 rounded bg-forest-950 border border-gold-500/20 outline-none"
                  data-no-global-hotkeys
                />
                <Btn onClick={loadCode}>Load</Btn>
              </div>
              <div className="text-white/35">Loads every setting from the code. Change anything and Make course gives a new code.</div>
            </Section>
          </div>
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ pieces

function Card({ title, note, right, wide, children }: { title: string; note: string; right?: React.ReactNode; wide?: boolean; children: React.ReactNode }) {
  return (
    <section className={`flex flex-col gap-4 rounded-2xl bg-forest-900 border border-gold-500/15 p-5 ${wide ? '2xl:col-span-2' : ''}`}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-gold-100">{title}</h2>
          <p className="text-white/45 mt-0.5">{note}</p>
        </div>
        {right}
      </div>
      {children}
    </section>
  )
}

function More({ label: l, count, children }: { label: string; count?: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="border-t border-gold-500/10 pt-3">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-1.5 text-gold-300/80 hover:text-gold-200">
        <ChevronDown size={14} className={`transition-transform ${open ? '' : '-rotate-90'}`} />
        {l}
        {count ? <span className="ml-1 px-1.5 rounded-full bg-amber-500/20 text-amber-200 text-[10px]">{count} changed</span> : null}
      </button>
      {open && <div className="flex flex-col gap-4 mt-3">{children}</div>}
    </div>
  )
}

function BigChoice({ options, value, onChange }: { options: string[]; value: number; onChange: (v: number) => void }) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o, i) => (
        <button
          key={o}
          onClick={() => onChange(i)}
          className={`py-3 rounded-xl border text-sm font-semibold ${i === value ? 'bg-gold-500 text-forest-950 border-gold-400' : 'bg-forest-950/50 border-gold-500/20 text-white/70 hover:text-white hover:border-gold-500/50'}`}
        >
          {o}
        </button>
      ))}
    </div>
  )
}

function Chips({ label: l, options, value, onChange }: { label: string; options: string[]; value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-white/60">{l}</span>
      <div className="flex flex-wrap gap-1">
        {options.map((o, i) => (
          <button
            key={o}
            onClick={() => onChange(i)}
            className={`px-2.5 py-1 rounded-full border ${i === value ? 'bg-gold-500/25 border-gold-400/60 text-gold-100' : 'border-white/10 text-white/55 hover:text-white hover:border-white/25'}`}
          >
            {o}
          </button>
        ))}
      </div>
    </div>
  )
}

/** A slider over a few named steps (enum values laid out low → high). */
function StepSlider({ label: l, steps, value, onChange }: { label: string; steps: Step[]; value: number; onChange: (v: number) => void }) {
  const i = Math.max(0, steps.findIndex(([v]) => v === value))
  const changed = steps[i][1] !== 'Default' && steps[i][1] !== 'Balanced'
  return (
    <label className="flex flex-col gap-0.5">
      <span className="flex justify-between gap-2">
        <span className={changed ? 'text-amber-200' : 'text-white/60'}>{l}</span>
        <span className="text-white/85">{steps[i][1]}</span>
      </span>
      <input type="range" min={0} max={steps.length - 1} step={1} value={i} onChange={(e) => onChange(steps[Number(e.target.value)][0])} className="accent-[#e2bd6a]" />
      <span className="flex justify-between text-[10px] text-white/30">
        <span>{steps[0][1]}</span>
        <span>{steps[steps.length - 1][1]}</span>
      </span>
    </label>
  )
}

function NumSlider({
  label: l, min, max, step, value, def, ends, show, onChange,
}: {
  label: string
  min: number
  max: number
  step: number
  value: number
  def: number
  ends?: [string, string]
  show?: (v: number) => string
  onChange: (v: number) => void
}) {
  const changed = Math.abs(value - def) > 1e-9
  const text = show ? show(value) : step >= 1 ? String(value) : value.toFixed(step < 0.01 ? 3 : 2)
  return (
    <label className="flex flex-col gap-0.5">
      <span className="flex justify-between gap-2">
        <span className={changed ? 'text-amber-200' : 'text-white/60'}>{l}</span>
        <span className="flex items-center gap-1.5">
          {changed && (
            <button onClick={(e) => { e.preventDefault(); onChange(def) }} title="Back to default" className="text-white/35 hover:text-white">
              <RotateCcw size={10} />
            </button>
          )}
          <span className="font-mono text-white/85">{text}</span>
        </span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="accent-[#e2bd6a]" />
      {ends && (
        <span className="flex justify-between text-[10px] text-white/30">
          <span>{ends[0]}</span>
          <span>{ends[1]}</span>
        </span>
      )}
    </label>
  )
}

function GrassSimple({ ground, setGround }: { ground: GroundSettings; setGround: (g: GroundSettings) => void }) {
  const tier = COURSE_ART[getQuality()]
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-3">
      <Chips label="Mowing pattern" options={PATTERNS} value={ground.pattern} onChange={(v) => setGround({ ...ground, pattern: v })} />
      <NumSlider label="Stripe strength" min={0} max={0.4} step={0.01} value={ground.stripeK} def={DEFAULT_GROUND.stripeK} ends={['Faint', 'Bold']} show={(v) => `${Math.round(v * 250)}%`} onChange={(v) => setGround({ ...ground, stripeK: v })} />
      <NumSlider label="Stripe width" min={2} max={12} step={0.5} value={ground.stripeW} def={DEFAULT_GROUND.stripeW} show={(v) => `${v} yd`} onChange={(v) => setGround({ ...ground, stripeW: v })} />
      <div className="flex flex-col gap-1">
        <label className="flex items-center gap-2 text-white/60">
          <input type="checkbox" checked={ground.blades} onChange={(e) => setGround({ ...ground, blades: e.target.checked })} />
          Grass blades near the camera{tier.blades === 0 && <span className="text-white/35"> (off on this PC's quality)</span>}
        </label>
        <NumSlider label="Blade height" min={0.3} max={2.5} step={0.05} value={ground.bladeScale} def={DEFAULT_GROUND.bladeScale} show={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setGround({ ...ground, bladeScale: v })} />
      </div>
    </div>
  )
}

function OwnAssets({
  biome, lib, setLib, profile, setProfile, profiles, setProfiles, ground, setGround,
}: {
  biome: BiomeId
  lib: BuildLibrary
  setLib: (l: BuildLibrary) => void
  profile: BuildProfile
  setProfile: (p: BuildProfile) => void
  profiles: BuildProfile[]
  setProfiles: (p: BuildProfile[]) => void
  ground: GroundSettings
  setGround: (g: GroundSettings) => void
}) {
  const [tab, setTab] = useState<'trees' | 'rocks'>('trees')
  // Each generator loads the first time its tab is opened, then stays loaded (hidden) while the menu is open.
  const [opened, setOpened] = useState<Record<string, boolean>>({ trees: true })
  const speciesFor = SPECIES[biome] ?? []
  const rocksFor = ROCK_TYPES[biome] ?? []
  const toggle = (kind: 'trees' | 'rocks', id: string): void => {
    const list = profile[kind]
    const max = kind === 'trees' ? MAX_TREE_TYPES : MAX_ROCK_TYPES
    const next = list.some((t) => t.id === id) ? list.filter((t) => t.id !== id) : list.length < max ? [...list, { id, for: '' }] : list
    setProfile({ ...profile, [kind]: next })
  }
  const setFor = (kind: 'trees' | 'rocks', id: string, v: string): void => setProfile({ ...profile, [kind]: profile[kind].map((t) => (t.id === id ? { ...t, for: v } : t)) })

  return (
    <div className="flex flex-col gap-4">
      {/* Build profile */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-white/60">Build profile</span>
        <select
          value={profile.id}
          onChange={(e) => {
            const p = profiles.find((x) => x.id === e.target.value)
            setProfile(p ? { ...p } : emptyProfile())
            if (p) setGround(groundFromBag(p.ground))
          }}
          className={selectCls}
        >
          <option value="">New profile</option>
          {profiles.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <input
          value={profile.name}
          onChange={(e) => setProfile({ ...profile, name: e.target.value.slice(0, 40) })}
          placeholder="Profile name"
          className="w-40 px-2 py-1 rounded bg-forest-950 border border-gold-500/20 outline-none"
          data-no-global-hotkeys
        />
        <Btn
          title="Save these tree types, rock types and the grass as a profile to use again"
          onClick={() => {
            const p = { ...profile, id: profile.id || newId(), name: profile.name.trim() || 'My profile', ground: groundToBag(ground) }
            saveProfile(p)
            setProfile(p)
            setProfiles(readProfiles())
          }}
        >
          <Save size={12} /> Save profile
        </Btn>
        {profile.id && (
          <Btn
            title="Delete this profile (courses already made keep their look)"
            onClick={() => {
              deleteProfile(profile.id)
              setProfiles(readProfiles())
              setProfile(emptyProfile())
            }}
          >
            <Trash2 size={12} />
          </Btn>
        )}
      </div>

      <div className="flex rounded-lg border border-gold-500/25 overflow-hidden w-fit">
        {(['trees', 'rocks'] as const).map((t) => (
          <button
            key={t}
            onClick={() => { setTab(t); setOpened({ ...opened, [t]: true }) }}
            className={`px-4 py-1.5 ${tab === t ? 'bg-gold-500/25 text-gold-100' : 'text-white/55 hover:text-white'}`}
          >
            {t === 'trees' ? `Trees (${profile.trees.length} of ${MAX_TREE_TYPES})` : `Rocks (${profile.rocks.length} of ${MAX_ROCK_TYPES})`}
          </button>
        ))}
      </div>

      <SavedStrip
        kind={tab}
        saved={tab === 'trees' ? lib.trees : lib.rocks}
        picked={profile[tab]}
        max={tab === 'trees' ? MAX_TREE_TYPES : MAX_ROCK_TYPES}
        forOptions={tab === 'trees' ? [['', 'Any tree'], ...speciesFor.map((x) => [x.key, x.name] as [string, string])] : [['', 'Any rock'], ...rocksFor.map((r) => [r, label(r)] as [string, string])]}
        onToggle={(id) => toggle(tab, id)}
        onFor={(id, v) => setFor(tab, id, v)}
        onOpen={(t) => {
          const frame = document.querySelector<HTMLIFrameElement>(`iframe[title="${tab === 'trees' ? 'Tree generator' : 'Rock generator'}"]`)
          frame?.contentWindow?.postMessage({ sasLoadType: { base: t.base, p: t.p, name: t.name } }, '*')
        }}
        onDelete={(id) => { deleteType(tab, id); setLib(readLibrary()) }}
      />
      <div className="relative h-[640px] rounded-xl overflow-hidden border border-gold-500/15 bg-black">
        {(['trees', 'rocks'] as const).map((t) =>
          opened[t] ? (
            <div key={t} className="absolute inset-0" style={{ visibility: tab === t ? 'visible' : 'hidden' }}>
              <LabFrame page={`sim-labs/${t}/index.html?simple=1`} title={t === 'trees' ? 'Tree generator' : 'Rock generator'} active={tab === t} />
            </div>
          ) : null,
        )}
      </div>
    </div>
  )
}

/** Saved types above the generator: tick to use on this course, open one to start from it. */
function SavedStrip({
  kind, saved, picked, max, forOptions, onToggle, onFor, onOpen, onDelete,
}: {
  kind: 'trees' | 'rocks'
  saved: { id: string; name: string; base: string; p: Record<string, number | string> }[]
  picked: ProfileType[]
  max: number
  forOptions: [string, string][]
  onToggle: (id: string) => void
  onFor: (id: string, v: string) => void
  onOpen: (t: { base: string; p: Record<string, number | string>; name: string }) => void
  onDelete: (id: string) => void
}) {
  if (saved.length === 0)
    return (
      <div className="rounded-xl border border-dashed border-gold-500/20 px-4 py-3 text-white/45">
        No saved {kind} yet. Shape one below, name it under Build profile and press {kind === 'trees' ? 'Save tree' : 'Save rock'}. It shows up here.
      </div>
    )
  return (
    <div className="flex flex-col gap-1.5">
      <div className="text-white/45">Saved {kind}: tick the ones to use on this course ({picked.length} of {max}), or open one in the generator to start from it.</div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {saved.map((t) => {
          const p = picked.find((x) => x.id === t.id)
          const full = !p && picked.length >= max
          return (
            <div key={t.id} className={`shrink-0 w-48 rounded-xl border p-2.5 flex flex-col gap-1.5 ${p ? 'border-gold-400/60 bg-gold-500/10' : 'border-white/10 bg-forest-950/40'}`}>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={!!p} disabled={full} onChange={() => onToggle(t.id)} />
                <span className={`flex-1 min-w-0 truncate font-medium ${p ? 'text-gold-100' : 'text-white/75'}`}>{t.name}</span>
              </label>
              <span className="text-white/40">From {label(t.base)}</span>
              {p && (
                <select value={p.for} onChange={(e) => onFor(t.id, e.target.value)} className={selectCls} title="Which trees or rocks on the course it draws">
                  {forOptions.map(([k, n]) => (
                    <option key={k} value={k}>Stands in for: {n}</option>
                  ))}
                </select>
              )}
              <div className="flex gap-1">
                <Btn onClick={() => onOpen(t)} title="Load it into the generator below to tweak it (save it again as a new one)">Open</Btn>
                <Btn onClick={() => onDelete(t.id)} title="Delete from your saved list (courses already made keep it)"><Trash2 size={12} /></Btn>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
