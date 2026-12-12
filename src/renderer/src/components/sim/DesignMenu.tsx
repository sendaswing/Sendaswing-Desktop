import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Check, ChevronDown, Copy, Dices, Eye, PencilLine, RotateCcw, Shuffle, Star, Trash2, Wand2 } from 'lucide-react'
import { useUiStore } from '../../store/uiStore'
import { DESIGN_BIOMES, makeDesign } from '../../../../shared/course/codes'
import { BIOME_NAMES, BiomeId, CourseMode } from '../../../../shared/course/types'
import type { DesignSettings } from '../../../../shared/course/types'
import { FEATURED, MAX_ROCK_TYPES, MAX_TREE_TYPES, courseCode, parseCourseCode } from '../../../../shared/course/courseCode'
import type { DayOverrides } from '../../../../shared/course/dayOverrides'
import { DEFAULT_TUNING, TUNING_KNOBS, tuningDiff } from '../../../../shared/course/tuning'
import type { GenTuning } from '../../../../shared/course/tuning'
import { courseName } from '../../../../shared/course/courseName'
import { COURSE_ART, QUALITY_TIERS, getQuality, setQuality } from '../../lib/sim/quality'
import type { QualityTier } from '../../lib/sim/quality'
import { usePlayerStore } from '../../store/playerStore'
import { DEFAULT_GROUND, GROUND_KNOBS, PATTERNS, PATTERN_OF, groundFromBag, groundToBag } from '../../lib/sim/groundSettings'
import type { GroundSettings } from '../../lib/sim/groundSettings'
import { LIBRARY_KEYS, NONE_TICKED, deleteType, newId, readLibrary, tickedLook } from '../../lib/sim/buildLibrary'
import type { BuildLibrary, SavedType, Ticked, TickedType } from '../../lib/sim/buildLibrary'
import { LiveHole } from './LiveHole'
import { SimRange } from './SimRange'
import { TexturePicker } from './TexturePicker'
import { Btn, DaySliders, LabFrame, SECTION_KEY, SIM_CODE_KEY, SeedRow, Section, hex, randomSeed } from './SimView'

/**
 * Course design menu (Dec 10 2026, Brendan; three pages since Dec 11): 1 Course (setup, layout,
 * conditions), 2 Trees and rocks (the generators, optional), 3 Grass (sliders beside this course's
 * own holes in 3D, LiveHole). Each panel shows the few sliders most people want and folds the rest
 * away under "More". Ticking a saved tree or rock is all it takes to use it; clicking the hole picks
 * the surface whose texture is edited. Randomize (on every page) rolls a new LAYOUT SEED and touches nothing else.
 * Make course turns it all into ONE locked course code (courseCode.ts): layout, tuning, day, grass
 * and tree/rock types, so anyone with the code gets the same course. Editing = load a code, change
 * it, make a new code.
 * Look (Dec 11 2026, from Brendan's Course Designer mockups; look only, no new features): name, code
 * and Make course in a header that stays put, dark panels (#1c2521 on #101613), gold for active
 * controls, the type library beside the generator. Slider and switch styles: .sim-ui in globals.css.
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

type Page = 'course' | 'assets' | 'grass'
const PAGES: { id: Page; label: string }[] = [
  { id: 'course', label: 'Course' },
  { id: 'assets', label: 'Trees and rocks' },
  { id: 'grass', label: 'Grass' },
]

export function DesignMenu({ onBack }: { onBack: () => void }) {
  const setRoute = useUiStore((s) => s.setRoute)
  const [design, setDesign] = useState<DesignSettings>(() => makeDesign({ seed: randomSeed(), conditionsSeed: randomSeed(), biome: DESIGN_BIOMES[0], mode: CourseMode.Normal, count: 18 }))
  const [tuning, setTuning] = useState<GenTuning>({ ...DEFAULT_TUNING })
  const [day, setDay] = useState<DayOverrides>({})
  const [ground, setGround] = useState<GroundSettings>(() => groundFromBag({}))
  const [lib, setLib] = useState<BuildLibrary>(readLibrary)
  // The saved trees and rocks ticked for this course. None ticked = the biome's own.
  const [ticked, setTicked] = useState<Ticked>(NONE_TICKED)
  const [loadText, setLoadText] = useState('')
  const [made, setMade] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  // null = the layout's own default name (it follows the layout seed and biome).
  const [name, setName] = useState<string | null>(null)
  const [askBiome, setAskBiome] = useState<BiomeId | null>(null)
  // A page loads the first time it's opened, then stays (hidden), so nothing is lost going back and forth.
  const [page, setPage] = useState<Page>('course')
  const [opened, setOpened] = useState<Partial<Record<Page, boolean>>>({})
  const [grassTab, setGrassTab] = useState<'mow' | 'tex'>('tex')
  // The surface being edited: its thumbnail or a click on the hole, kept until another one is chosen.
  const [slot, setSlot] = useState(0)
  const [quality, setQ] = useState<QualityTier>(getQuality)
  const pickQuality = (t: QualityTier): void => {
    setQuality(t) // the generators hear this through the storage event and reload themselves
    setQ(t)
  }
  const [present, setPresent] = useState<Set<number> | null>(null)
  // A click on the 3D hole opens that spot's textures.
  const pickSurface = useCallback((i: number) => {
    setSlot(i)
    setGrassTab('tex')
  }, [])
  const goTo = (p: Page): void => {
    setPage(p)
    setOpened((o) => ({ ...o, [p]: true }))
  }

  // The labs save into the same storage: keep the lists fresh.
  useEffect(() => {
    const refresh = (): void => setLib(readLibrary())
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

  const look = useMemo(() => tickedLook(ticked, groundToBag(ground), lib), [ticked, lib, ground])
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
        const add = (kind: 'trees' | 'rocks'): TickedType[] =>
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
        setTicked({ trees, rocks })
      } else setTicked(NONE_TICKED)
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
    <div className="sim-ui h-full w-full flex flex-col bg-[#101613] text-[#f4efdf] text-sm overflow-hidden">
      {/* ---------------- Header: name, code, Make course (stays put while the page scrolls) ---------------- */}
      <header className="shrink-0 flex flex-wrap items-end gap-x-6 gap-y-3 px-6 py-4 border-b border-white/10">
        <div className="flex-1 min-w-[320px]">
          <div className="flex items-center gap-3">
            <button onClick={onBack} className="flex items-center gap-1 text-[#b5c2b8] hover:text-white"><ArrowLeft size={14} /> Game modes</button>
            <span className="text-xs uppercase tracking-[0.16em] text-gold-500">Course design</span>
          </div>
          <div className="flex items-center gap-3 mt-1">
            <PencilLine size={18} className="text-gold-500 shrink-0" />
            <input
              value={shownName}
              onChange={(e) => { setName(e.target.value.slice(0, 40)); dirty() }}
              onBlur={() => { if (name !== null && name.trim() === '') setName(null) }}
              placeholder={defaultName}
              aria-label="Course name"
              title={name === null ? 'A name made from the layout. Type over it to make it yours.' : 'Your name rides in the course code.'}
              className="flex-1 min-w-0 max-w-[560px] bg-transparent font-serif text-3xl leading-tight text-[#f4efdf] outline-none border-b border-transparent hover:border-gold-500/40 focus:border-gold-400"
              data-no-global-hotkeys
            />
            <Btn onClick={() => { setName(courseName(randomSeed(), design.biome)); dirty() }} title="Another random name"><Dices size={14} /> New name</Btn>
          </div>
          <div className="text-[#b5c2b8] mt-1">
            {BIOME_NAMES[design.biome]} · {design.count} holes{design.mode === CourseMode.ParThree ? ' · par 3' : design.mode === CourseMode.Championship ? ' · championship' : ''} ·{' '}
            {look.trees.length || look.rocks.length
              ? `${look.trees.length} tree type${look.trees.length === 1 ? '' : 's'} and ${look.rocks.length} rock type${look.rocks.length === 1 ? '' : 's'} of your own`
              : "biome's own trees and rocks"}
            {customTuning > 0 && ` · ${customTuning} course slider${customTuning === 1 ? '' : 's'} moved`}
            {handDay > 0 && ` · ${handDay} day value${handDay === 1 ? '' : 's'} set by hand`}
            {groundChanged > 0 && ' · custom grass'}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <input
            value={loadText}
            onChange={(e) => setLoadText(e.target.value)}
            placeholder="Paste a course code"
            aria-label="Course code to load"
            title="Loads every setting from the code. Change anything and Make course gives a new code."
            className="font-mono w-48 h-11 px-3 rounded-lg bg-[#101613] border border-[#4a5a50] focus:border-gold-400 outline-none"
            data-no-global-hotkeys
          />
          <button onClick={loadCode} className="h-11 px-5 rounded-lg border border-gold-500 font-medium hover:bg-gold-500/10">Load code</button>
          <button onClick={make} disabled={!code} className="h-11 px-6 rounded-lg bg-gold-500 text-[#101613] font-semibold hover:bg-gold-400 disabled:opacity-40 flex items-center gap-2">
            <Wand2 size={16} /> Make course
          </button>
        </div>
        {error && <div className="w-full text-red-300">{error}</div>}
        {made && (
          <div className="w-full flex flex-wrap items-center gap-3 rounded-xl bg-[#1c2521] border border-gold-500/50 px-4 py-3">
            <Check size={16} className="text-gold-400 shrink-0" />
            <div className="flex-1 min-w-[260px]">
              <div className="font-mono text-xs break-all max-h-16 overflow-y-auto">{made}</div>
              <div className="text-[#b5c2b8] mt-1">Anyone with this code gets this exact course and day. The preview opens in Test → Course.</div>
            </div>
            <Btn onClick={() => { void navigator.clipboard.writeText(made); setCopied(true); setTimeout(() => setCopied(false), 1200) }}>
              {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy code'}
            </Btn>
            <Btn primary onClick={preview}><Eye size={14} /> Preview course</Btn>
          </div>
        )}
      </header>

      {/* ---------------- Pages, and the Randomizer (a new layout seed, nothing else) ---------------- */}
      <nav className="shrink-0 grid grid-cols-[1fr_auto_1fr] items-center gap-x-4 px-6 border-b border-white/10" aria-label="Course design pages">
        <div className="flex gap-2 whitespace-nowrap">
          {PAGES.map((p, i) => (
            <button
              key={p.id}
              onClick={() => goTo(p.id)}
              aria-current={page === p.id ? 'page' : undefined}
              className={`px-4 pt-3 pb-2.5 text-base border-b-[3px] -mb-px ${page === p.id ? 'border-gold-500 font-semibold' : 'border-transparent text-[#b5c2b8] hover:text-white'}`}
            >
              <span className="text-gold-500 mr-2">{i + 1}</span>{p.label}
            </button>
          ))}
        </div>
        <div className="text-center text-base font-medium text-gold-200">{page === 'grass' && 'Click surface to edit texture'}</div>
        <div className="justify-self-end flex items-center gap-3 py-2 whitespace-nowrap">
          <label className="flex items-center gap-2 text-[#b5c2b8]" title={QUALITY_TIERS.find((t) => t.id === quality)?.blurb}>
            Quality
            <select value={quality} onChange={(e) => pickQuality(e.target.value as QualityTier)} className="h-9 px-2 rounded-lg bg-[#101613] border border-[#4a5a50] text-[#f4efdf] outline-none focus:border-gold-400">
              {QUALITY_TIERS.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </label>
          <span className="text-[#b5c2b8]">Seed <span className="font-mono text-[#f4efdf]">{hex(design.seed)}</span></span>
          <button
            onClick={() => change({ seed: randomSeed() })}
            title="Rolls a new layout seed. Every setting and slider stays where it is."
            className="h-9 px-4 rounded-lg border border-gold-500 font-medium hover:bg-gold-500/10 flex items-center gap-2"
          >
            <Shuffle size={15} /> Randomize
          </button>
        </div>
      </nav>

      <div className="relative flex-1 min-h-0">
        {/* ---------------- Page 1: course setup, layout, conditions ---------------- */}
        <div className={`absolute inset-0 overflow-y-auto p-5 ${page === 'course' ? '' : 'invisible'}`}>
          <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-4 items-start">
            <Card title="Course setup">
              <Field label="Holes">
                <Segmented label="Holes" options={['9', '18']} value={design.count === 9 ? 0 : 1} onChange={(v) => change({ count: v === 0 ? 9 : 18 })} />
              </Field>
              <Field label="Format">
                <Segmented label="Format" options={['Par 3', 'Normal', 'Championship']} value={[1, 0, 2].indexOf(design.mode)} onChange={(v) => change({ mode: [1, 0, 2][v] as CourseMode })} />
              </Field>
              <Field label="Biome">
                <Segmented label="Biome" options={DESIGN_BIOMES.map((b) => BIOME_NAMES[b])} value={DESIGN_BIOMES.indexOf(design.biome)} onChange={(i) => pickBiome(DESIGN_BIOMES[i] as BiomeId)} />
              </Field>
              {askBiome !== null && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-gold-500/60 bg-gold-500/10 px-3 py-2">
                  <span className="flex-1 min-w-[200px]">
                    Switch to {BIOME_NAMES[askBiome]}? That puts the course, conditions and grass settings back to {BIOME_NAMES[askBiome]}'s defaults. Your name, holes, type and seeds stay.
                  </span>
                  <Btn primary onClick={() => switchBiome(askBiome)}>Switch and reset</Btn>
                  <Btn onClick={() => setAskBiome(null)}>Cancel</Btn>
                </div>
              )}
            </Card>

            <Card title="Layout" tall>
              <StepSlider label="Hole length" steps={LENGTH} value={design.length} onChange={(v) => change({ length: v as DesignSettings['length'] })} />
              <NumSlider label="Fairway width" min={0.5} max={1.8} step={0.05} value={tuning.fairwayWidth} def={1} show={(v) => `${Math.round(v * 100)}%`} onChange={(v) => tune({ fairwayWidth: v })} />
              <NumSlider label="Green size" min={0.6} max={1.6} step={0.05} value={tuning.greenSize} def={1} show={(v) => `${Math.round(v * 100)}%`} onChange={(v) => tune({ greenSize: v })} />
              <NumSlider label="Doglegs" min={0} max={2} step={0.05} value={tuning.doglegScale} def={DEFAULT_TUNING.doglegScale} show={(v) => (v === 0 ? 'None' : `${Math.round((v / DEFAULT_TUNING.doglegScale) * 100)}%`)} onChange={(v) => tune({ doglegScale: v })} />
              <More label="More layout settings" count={customTuning - easyMoved}>
                <Chips label="Character" options={CHARACTER} value={design.character} onChange={(v) => change({ character: v as DesignSettings['character'] })} />
                <StepSlider label="Terrain" steps={TERRAIN} value={design.terrain} onChange={(v) => change({ terrain: v as DesignSettings['terrain'] })} />
                <StepSlider label="Water" steps={AMOUNT} value={design.water} onChange={(v) => change({ water: v as DesignSettings['water'] })} />
                <StepSlider label="Sand" steps={AMOUNT} value={design.sand} onChange={(v) => change({ sand: v as DesignSettings['sand'] })} />
                <StepSlider label="Trees" steps={AMOUNT} value={design.trees} onChange={(v) => change({ trees: v as DesignSettings['trees'] })} />
                <StepSlider label="Island greens" steps={ISLANDS} value={design.islands} onChange={(v) => change({ islands: v as DesignSettings['islands'] })} />
                {tuningGroups.map((g) => (
                  <Section key={g} title={g}>
                    <div className="flex flex-col gap-3">
                      {TUNING_KNOBS.filter((k) => k.group === g && !EASY_TUNING.includes(k.key)).map((k) => (
                        <NumSlider key={k.key} label={k.label} min={k.min} max={k.max} step={k.step} value={tuning[k.key]} def={DEFAULT_TUNING[k.key]} onChange={(v) => tune({ [k.key]: v })} />
                      ))}
                    </div>
                  </Section>
                ))}
                <Section title="Seeds">
                  <SeedRow label="Layout" value={design.seed} onChange={(v) => change({ seed: v })} />
                  <SeedRow label="Day" value={design.conditionsSeed} onChange={(v) => change({ conditionsSeed: v })} />
                </Section>
                <div>
                  <Btn onClick={() => { setTuning({ ...DEFAULT_TUNING }); dirty() }}><RotateCcw size={14} /> Course sliders back to default</Btn>
                </div>
              </More>
            </Card>

            <Card title="Conditions">
              <StepSlider label="Firmness" steps={setup('Softer', 'Firmer')} value={design.firmness} onChange={(v) => change({ firmness: v as DesignSettings['firmness'] })} />
              <StepSlider label="Green speed" steps={setup('Slower', 'Faster')} value={design.speed} onChange={(v) => change({ speed: v as DesignSettings['speed'] })} />
              <StepSlider label="Wind" steps={setup('Calmer', 'Windier')} value={design.wind} onChange={(v) => change({ wind: v as DesignSettings['wind'] })} />
              <More label="More conditions" count={handDay} action={<Btn onClick={() => { change({ conditionsSeed: randomSeed() }); setDay({}) }} title="Same course, a different day"><Shuffle size={14} /> New day</Btn>}>
                <StepSlider label="Pins" steps={setup('Easier', 'Harder')} value={design.pins} onChange={(v) => change({ pins: v as DesignSettings['pins'] })} />
                <StepSlider label="Fairway grass" steps={setup('Shorter', 'Longer')} value={design.grass} onChange={(v) => change({ grass: v as DesignSettings['grass'] })} />
                <StepSlider label="Rough" steps={setup('Shorter', 'Longer')} value={design.rough} onChange={(v) => change({ rough: v as DesignSettings['rough'] })} />
                <StepSlider label="Moisture" steps={setup('Drier', 'Wetter')} value={design.moisture} onChange={(v) => change({ moisture: v as DesignSettings['moisture'] })} />
                <DaySliders rolled={null} day={day} setDay={(d) => { setDay(d); dirty() }} />
              </More>
            </Card>
          </div>
        </div>

        {/* ---------------- Page 2: the tree and rock generators ---------------- */}
        {opened.assets && (
          <div className={`absolute inset-0 overflow-y-auto p-5 ${page === 'assets' ? '' : 'invisible'}`}>
            <OwnAssets
              active={page === 'assets'}
              lib={lib} setLib={setLib} ticked={ticked} setTicked={(t) => { setTicked(t); dirty() }}
            />
          </div>
        )}

        {/* ---------------- Page 3: grass, shown live on this course's own holes ---------------- */}
        {opened.grass && (
          <div className={`absolute inset-0 p-5 grid grid-cols-[minmax(0,1fr)_380px] 2xl:grid-cols-[minmax(0,1fr)_460px] grid-rows-[minmax(0,1fr)] gap-4 ${page === 'grass' ? '' : 'invisible'}`}>
            <LiveHole design={design} tuning={tuning} day={day} ground={ground} look={look} active={page === 'grass'} quality={quality} editing={grassTab === 'tex' ? slot : null} onSurface={pickSurface} onHole={setPresent} />
            <div className="min-h-0 flex flex-col rounded-xl bg-[#1c2521] border border-white/10">
              <div className="shrink-0 flex items-center gap-2 px-5 border-b border-white/10">
                {([['tex', 'Textures'], ['mow', 'Mowing and blades']] as const).map(([id, l]) => (
                  <button key={id} onClick={() => setGrassTab(id)} aria-pressed={grassTab === id} className={`px-2 pt-3 pb-2.5 text-base border-b-[3px] -mb-px ${grassTab === id ? 'border-gold-500' : 'border-transparent text-[#b5c2b8] hover:text-white'}`}>
                    {l}
                  </button>
                ))}
                {groundChanged > 0 && (
                  <button onClick={() => { setGround(groundFromBag({})); dirty() }} title="All grass settings and textures back to the defaults" className="ml-auto flex items-center gap-1.5 text-gold-400 hover:text-gold-300">
                    <RotateCcw size={13} /> Default
                  </button>
                )}
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto p-5 flex flex-col gap-4">
                {grassTab === 'mow' ? (
                  <GrassSections ground={ground} setGround={(g) => { setGround(g); dirty() }} />
                ) : (
                  <TexturePicker ground={ground} setGround={(g) => { setGround(g); dirty() }} biome={design.biome} slot={slot} setSlot={setSlot} present={present} />
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ pieces

/** tall = two rows high in the two-column layout, so the shorter panels stack beside it. */
function Card({ title, right, tall, children }: { title: string; right?: React.ReactNode; tall?: boolean; children: React.ReactNode }) {
  return (
    <section className={`min-w-0 flex flex-col gap-4 rounded-xl bg-[#1c2521] border border-white/10 p-5 ${tall ? 'lg:row-span-2 2xl:row-span-1' : ''}`}>
      <div className="flex items-center justify-between gap-4 min-h-[32px]">
        <h2 className="text-lg font-semibold">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  )
}

/** The rest of a panel's settings, folded away, with the panel's shuffle button beside the fold. */
function More({ label: l, count, action, children }: { label: string; count?: number; action?: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="border-t border-white/10 pt-4">
      <div className="flex items-center justify-between gap-3 min-h-[32px]">
        <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex items-center gap-1.5 text-gold-400 hover:text-gold-300">
          <ChevronDown size={16} className={`transition-transform ${open ? '' : '-rotate-90'}`} />
          {l}
          {count ? <span className="ml-1 px-2 rounded-full bg-gold-500/20 text-gold-200 text-xs">{count} changed</span> : null}
        </button>
        {action}
      </div>
      {open && <div className="flex flex-col gap-4 mt-4">{children}</div>}
    </div>
  )
}

function Field({ label: l, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
      <span className="w-14 shrink-0">{l}</span>
      <div className="flex-1 min-w-[220px]">{children}</div>
    </div>
  )
}

/** One choice out of a few, as one joined control. */
function Segmented({ label: l, options, value, onChange }: { label: string; options: string[]; value: number; onChange: (v: number) => void }) {
  return (
    <div role="group" aria-label={l} className="inline-flex flex-wrap max-w-full rounded-lg border border-[#4a5a50] bg-[#101613] p-0.5">
      {options.map((o, i) => (
        <button
          key={o}
          onClick={() => onChange(i)}
          aria-pressed={i === value}
          className={`px-3 min-w-[52px] h-9 rounded-md ${i === value ? 'bg-gold-500 text-[#101613] font-semibold' : 'hover:bg-white/5'}`}
        >
          {o}
        </button>
      ))}
    </div>
  )
}

function Chips({ label: l, options, value, onChange }: { label: string; options: string[]; value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span>{l}</span>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o, i) => (
          <button
            key={o}
            onClick={() => onChange(i)}
            aria-pressed={i === value}
            className={`px-3 h-9 rounded-lg border ${i === value ? 'border-gold-500 bg-gold-500/20 text-gold-200' : 'border-[#4a5a50] bg-[#101613] text-[#b5c2b8] hover:text-white'}`}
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
  return (
    <label className="flex flex-col gap-1">
      <span className="flex justify-between gap-2">
        <span>{l}</span>
        <span className="text-[#b5c2b8]">{steps[i][1]}</span>
      </span>
      <SimRange min={0} max={steps.length - 1} step={1} value={i} onChange={(v) => onChange(steps[v][0])} />
    </label>
  )
}

function NumSlider({
  label: l, min, max, step, value, def, show, onChange,
}: {
  label: string
  min: number
  max: number
  step: number
  value: number
  def: number
  show?: (v: number) => string
  onChange: (v: number) => void
}) {
  const changed = Math.abs(value - def) > 1e-9
  const text = show ? show(value) : step >= 1 ? String(value) : value.toFixed(step < 0.01 ? 3 : 2)
  return (
    <label className="flex flex-col gap-1">
      <span className="flex justify-between gap-2">
        <span>{l}</span>
        <span className="flex items-center gap-2 text-[#b5c2b8] tabular-nums">
          {changed && (
            <button onClick={(e) => { e.preventDefault(); onChange(def) }} title="Back to default" aria-label={`${l} back to default`} className="text-gold-500 hover:text-gold-300">
              <RotateCcw size={12} />
            </button>
          )}
          {text}
        </span>
      </span>
      <SimRange min={min} max={max} step={step} value={value} onChange={onChange} />
    </label>
  )
}

/** Everything on the Mowing and blades tab, one box per part of the course. Each setting appears once. */
function GrassSections({ ground, setGround }: { ground: GroundSettings; setGround: (g: GroundSettings) => void }) {
  const tier = COURSE_ART[getQuality()]
  const groups = [...new Set(GROUND_KNOBS.map((k) => k.group))]
  return (
    <>
      {groups.map((g) => {
        const pattern = PATTERN_OF[g]
        const blades = g === 'Grass blades'
        // No stripes or no blades: their sliders have nothing to change.
        const off = pattern ? ground[pattern] === 3 : blades && (!ground.blades || tier.blades === 0)
        return (
          <section key={g} aria-label={g} className="shrink-0 rounded-lg border border-white/10 bg-[#161e1a] p-4 flex flex-col gap-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold">{g}</h3>
              {blades && (tier.blades === 0
                ? <span className="text-[#b5c2b8]">Off at this quality</span>
                : <input type="checkbox" role="switch" aria-label="Grass blades near the camera" className="sim-switch" checked={ground.blades} onChange={(e) => setGround({ ...ground, blades: e.target.checked })} />)}
            </div>
            {pattern && (
              <div role="group" aria-label={`${g} mowing pattern`} className="flex flex-wrap gap-1.5">
                {PATTERNS.map((p, i) => (
                  <button
                    key={p} onClick={() => setGround({ ...ground, [pattern]: i })} aria-pressed={ground[pattern] === i}
                    className={`flex-auto px-2.5 h-9 rounded-lg border ${ground[pattern] === i ? 'border-gold-500 bg-gold-500/20 text-gold-200' : 'border-[#4a5a50] bg-[#101613] text-[#b5c2b8] hover:text-white'}`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            )}
            {!off && GROUND_KNOBS.filter((k) => k.group === g).map((k) => {
              // Blade count and reach stop at what this PC's quality can draw.
              const cap = k.key === 'density' ? tier.blades : k.key === 'radius' ? tier.bladeRadius : k.max
              const max = Math.max(k.min, Math.min(k.max, cap))
              const show = (v: number): string =>
                k.max === 0.4 ? `${Math.round(v * 250)}%` : k.unit === '×' ? `${Math.round(v * 100)}%` : `${Math.round(v * 100) / 100}${k.unit ? ' ' + k.unit : ''}`
              return (
                <NumSlider
                  key={k.key} label={k.label} min={k.min} max={max} step={k.step} value={Math.min(ground[k.key], max)} def={Math.min(DEFAULT_GROUND[k.key], max)}
                  show={show} onChange={(v) => setGround({ ...ground, [k.key]: v })}
                />
              )
            })}
          </section>
        )
      })}
    </>
  )
}

type Kind = 'trees' | 'rocks'
const MAX: Record<Kind, number> = { trees: MAX_TREE_TYPES, rocks: MAX_ROCK_TYPES }
const SHOW_KEY = 'sas-library-show'

function OwnAssets({ active, lib, setLib, ticked, setTicked }: { active: boolean; lib: BuildLibrary; setLib: (l: BuildLibrary) => void; ticked: Ticked; setTicked: (t: Ticked) => void }) {
  const [tab, setTab] = useState<Kind>('trees')
  // Each generator loads the first time its tab is opened, then stays loaded (hidden) while the menu is open.
  const [opened, setOpened] = useState<Record<string, boolean>>({ trees: true })
  const toggle = (kind: Kind, id: string): void => {
    const list = ticked[kind]
    setTicked({ ...ticked, [kind]: list.some((t) => t.id === id) ? list.filter((t) => t.id !== id) : list.length < MAX[kind] ? [...list, { id, for: '' }] : list })
  }

  // The star: it draws only the course's feature trees (or rock formations). Starring ticks it too.
  const feature = (kind: Kind, id: string): void => {
    const list = ticked[kind]
    const on = list.find((t) => t.id === id)
    if (!on && list.length >= MAX[kind]) return
    setTicked({ ...ticked, [kind]: on ? list.map((t) => (t.id === id ? { id, for: t.for === FEATURED ? '' : FEATURED } : t)) : [...list, { id, for: FEATURED }] })
  }

  return (
    <div className="h-full min-h-[560px] flex flex-col gap-4">
      <div className="flex gap-6 border-b border-white/10">
        {(['trees', 'rocks'] as const).map((t) => (
          <button
            key={t}
            onClick={() => { setTab(t); setOpened({ ...opened, [t]: true }) }}
            className={`px-3 pb-2.5 text-base border-b-[3px] -mb-px ${tab === t ? 'border-gold-500' : 'border-transparent text-[#b5c2b8] hover:text-white'}`}
          >
            {t === 'trees' ? 'Trees' : 'Rocks'} <span className="ml-1.5 text-gold-400">{ticked[t].length}/{MAX[t]}</span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)] gap-4 lg:flex-1 lg:min-h-0 lg:grid-rows-[minmax(0,1fr)]">
        <SavedStrip
          kind={tab}
          saved={lib[tab]}
          picked={ticked[tab]}
          max={MAX[tab]}
          onToggle={(id) => toggle(tab, id)}
          onFeature={(id) => feature(tab, id)}
          onOpen={(t) => {
            const frame = document.querySelector<HTMLIFrameElement>(`iframe[title="${tab === 'trees' ? 'Tree generator' : 'Rock generator'}"]`)
            frame?.contentWindow?.postMessage({ sasLoadType: { base: t.base, p: t.p, name: t.name } }, '*')
          }}
          onDelete={(id) => {
            deleteType(tab, id)
            setLib(readLibrary())
            if (ticked[tab].some((t) => t.id === id)) toggle(tab, id)
          }}
        />
        <div className="relative h-[640px] lg:h-full rounded-xl overflow-hidden border border-white/10 bg-black">
          {(['trees', 'rocks'] as const).map((t) =>
            opened[t] ? (
              <div key={t} className="absolute inset-0" style={{ visibility: active && tab === t ? 'visible' : 'hidden' }}>
                <LabFrame page={`sim-labs/${t}/index.html?simple=1`} title={t === 'trees' ? 'Tree generator' : 'Rock generator'} active={active && tab === t} />
              </div>
            ) : null,
          )}
        </div>
      </div>
    </div>
  )
}

/** Saved types beside the generator: tick to use on this course, open one to start from it. */
function SavedStrip({ kind, saved, picked, max, onToggle, onFeature, onOpen, onDelete }: { kind: Kind; saved: SavedType[]; picked: TickedType[]; max: number; onToggle: (id: string) => void; onFeature: (id: string) => void; onOpen: (t: SavedType) => void; onDelete: (id: string) => void }) {
  const one = kind === 'trees' ? 'tree' : 'rock'
  const me = usePlayerStore((s) => s.activePlayer) ?? 'Guest'
  const [mineOnly, setMineOnly] = useState(() => localStorage.getItem(SHOW_KEY) === 'mine')
  const show = (mine: boolean): void => {
    setMineOnly(mine)
    localStorage.setItem(SHOW_KEY, mine ? 'mine' : 'all')
  }
  const isMine = (t: SavedType): boolean => t.by?.toLowerCase() === me.toLowerCase()
  const list = mineOnly ? saved.filter(isMine) : saved
  const hiddenPicks = picked.filter((p) => !list.some((t) => t.id === p.id)).length
  return (
    <div className="min-h-0 flex flex-col gap-3 rounded-xl border border-white/10 bg-[#151d19] p-4">
      <div className="text-base font-semibold">{kind === 'trees' ? 'Tree' : 'Rock'} library</div>
      <div><Segmented label="Whose to show" options={['Mine', 'Everyone']} value={mineOnly ? 0 : 1} onChange={(v) => show(v === 0)} /></div>
      <div className="flex-1 min-h-0 max-h-[320px] lg:max-h-none overflow-y-auto flex flex-col gap-2">
        {list.length === 0 && (
          <div className="text-[#b5c2b8]">
            {saved.length > 0 ? `None saved by ${me} yet. Everyone shows the ${saved.length} on this PC.` : `No saved ${kind} yet. Shape one, name it at the top of the panel and press Save ${one}. It shows up here.`}
          </div>
        )}
        {list.map((t) => {
          const p = picked.find((x) => x.id === t.id)
          const full = !p && picked.length >= max
          const star = p?.for === FEATURED
          return (
            <div key={t.id} className={`rounded-lg border bg-[#101613] p-3 flex flex-col gap-2 ${p ? 'border-gold-500' : 'border-[#34423b]'}`}>
              <div className="flex items-start gap-2">
                <div className="flex-1 min-w-0">
                  <div className="truncate font-medium">{t.name}</div>
                  <div className="text-[#b5c2b8] truncate">{label(t.base)}{t.by && ` · by ${isMine(t) ? 'you' : t.by}`}</div>
                  {star && <div className="text-gold-300">Featured {one}</div>}
                </div>
                <button
                  onClick={() => onFeature(t.id)} disabled={full} aria-pressed={star} aria-label={`Featured ${one}: ${t.name}`}
                  title={star ? `Featured ${one}: draws only the course's feature ${kind}. Click to make it an ordinary one.` : `Make it a featured ${one}: the big one that stands out in play`}
                  className={`p-0.5 disabled:opacity-40 ${star ? 'text-gold-400' : 'text-[#6d7d73] hover:text-gold-300'}`}
                >
                  <Star size={18} fill={star ? 'currentColor' : 'none'} />
                </button>
                <input type="checkbox" className="sim-check" aria-label={`Use ${t.name} on this course`} title="Use it on this course" checked={!!p} disabled={full} onChange={() => onToggle(t.id)} />
              </div>
              <div className="flex gap-1.5">
                <Btn onClick={() => onOpen(t)} title="Load it into the generator to tweak it (save it again as a new one)">Open</Btn>
                <Btn onClick={() => onDelete(t.id)} title="Delete from your saved list (courses already made keep it)"><Trash2 size={14} /></Btn>
              </div>
            </div>
          )
        })}
      </div>
      <div className="text-[#b5c2b8]">{picked.length === 0 ? `None ticked: the course uses the biome's own ${kind}.` : `${picked.length} of ${max} ticked${hiddenPicks ? ` (${hiddenPicks} not shown here)` : ''}`}</div>
    </div>
  )
}
