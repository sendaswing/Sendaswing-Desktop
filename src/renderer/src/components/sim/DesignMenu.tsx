import React, { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Check, Copy, Dices, Eye, Save, Trash2, Wand2 } from 'lucide-react'
import { useUiStore } from '../../store/uiStore'
import { DESIGN_BIOMES, makeDesign } from '../../../../shared/course/codes'
import { BIOME_NAMES, CourseMode } from '../../../../shared/course/types'
import type { BiomeId, DesignSettings } from '../../../../shared/course/types'
import { SPECIES } from '../../../../shared/course/trees'
import { ROCK_TYPES } from '../../../../shared/course/obstaclePlan'
import { MAX_ROCK_TYPES, MAX_TREE_TYPES, courseCode, emptyLook, parseCourseCode } from '../../../../shared/course/courseCode'
import type { Bag } from '../../../../shared/course/courseCode'
import type { DayOverrides } from '../../../../shared/course/dayOverrides'
import { groundFromBag, groundToBag } from '../../lib/sim/groundSettings'
import {
  LIBRARY_KEYS, deleteProfile, deleteType, newId, profileLook, readLibrary, readProfiles, saveProfile,
} from '../../lib/sim/buildLibrary'
import type { BuildLibrary, BuildProfile, ProfileType } from '../../lib/sim/buildLibrary'
import {
  Btn, COURSE_SETTINGS, ChoiceRow, DAY_SETTINGS, DaySliders, GrassPanel, SECTION_KEY, SIM_CODE_KEY, SeedRow, Section, hex, randomSeed, selectCls,
} from './SimView'

/**
 * Course design menu (Dec 10 2026, Brendan): Sim → Quickplay. Simple = biome, course and day
 * settings with the biome's own trees, rocks and grass. Advanced = also a build profile: up to 12
 * tree types and 8 rock types saved from the Trees and Rocks labs, plus grass settings. Make course
 * turns it all into ONE locked course code (courseCode.ts): the code carries the layout, the day,
 * the grass and the tree and rock types, so anyone with it gets the same course. Editing = load a
 * code, change it, make a new code. The Test tab keeps one section per generator for tweaking.
 */
const label = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1).replace(/([a-z])([A-Z])/g, '$1 $2')

export function DesignMenu({ onBack }: { onBack: () => void }) {
  const setRoute = useUiStore((s) => s.setRoute)
  const [advanced, setAdvanced] = useState(false)
  const [design, setDesign] = useState<DesignSettings>(() => makeDesign({ seed: randomSeed(), conditionsSeed: randomSeed(), biome: DESIGN_BIOMES[0], mode: CourseMode.Normal, count: 18 }))
  const [day, setDay] = useState<DayOverrides>({})
  const [lib, setLib] = useState<BuildLibrary>(readLibrary)
  const [profiles, setProfiles] = useState<BuildProfile[]>(readProfiles)
  const [profile, setProfile] = useState<BuildProfile>({ id: '', name: '', trees: [], rocks: [], ground: {} })
  const [loadText, setLoadText] = useState('')
  const [made, setMade] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  // The labs save into the same storage: keep the lists fresh.
  useEffect(() => {
    const onStorage = (e: StorageEvent): void => {
      if (e.key && LIBRARY_KEYS.includes(e.key)) {
        setLib(readLibrary())
        setProfiles(readProfiles())
      }
    }
    window.addEventListener('storage', onStorage)
    const onFocus = (): void => setLib(readLibrary())
    window.addEventListener('focus', onFocus)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('focus', onFocus)
    }
  }, [])

  const change = (c: Partial<DesignSettings>): void => {
    try {
      setDesign(makeDesign({ ...design, ...c }))
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
    setMade(null)
  }

  const look = useMemo(() => (advanced ? profileLook(profile, lib) : emptyLook()), [advanced, profile, lib])
  const code = useMemo(() => {
    try {
      return courseCode({ design, day, look })
    } catch {
      return null
    }
  }, [design, day, look])

  const loadCode = (): void => {
    try {
      const f = parseCourseCode(loadText)
      setDesign(f.design)
      setDay(f.day)
      const hasLook = f.look.trees.length > 0 || f.look.rocks.length > 0 || Object.keys(f.look.ground).length > 0
      if (hasLook) {
        // The code's own types go in as library entries, so they can be kept or swapped.
        const l = readLibrary()
        const add = (kind: 'trees' | 'rocks'): ProfileType[] =>
          f.look[kind].map((t) => {
            const found = l[kind].find((s) => s.base === t.base && JSON.stringify(s.p) === JSON.stringify(t.p))
            if (found) return { id: found.id, for: t.for }
            const id = newId()
            const saved = { id, name: String(t.p.name ?? label(t.base)), base: t.base, p: t.p, saved: new Date().toISOString() }
            l[kind].push(saved)
            return { id, for: t.for }
          })
        const trees = add('trees')
        const rocks = add('rocks')
        localStorage.setItem('sas-build-library', JSON.stringify(l))
        setLib(readLibrary())
        setProfile({ id: '', name: '', trees, rocks, ground: f.look.ground })
        setAdvanced(true)
      }
      setError(null)
      setMade(null)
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

  const speciesFor = SPECIES[design.biome] ?? []
  const rocksFor = ROCK_TYPES[design.biome] ?? []
  const toggle = (kind: 'trees' | 'rocks', id: string): void => {
    const list = profile[kind]
    const max = kind === 'trees' ? MAX_TREE_TYPES : MAX_ROCK_TYPES
    const next = list.some((t) => t.id === id) ? list.filter((t) => t.id !== id) : list.length < max ? [...list, { id, for: '' }] : list
    setProfile({ ...profile, [kind]: next })
    setMade(null)
  }
  const setFor = (kind: 'trees' | 'rocks', id: string, v: string): void => {
    setProfile({ ...profile, [kind]: profile[kind].map((t) => (t.id === id ? { ...t, for: v } : t)) })
    setMade(null)
  }

  return (
    <div className="h-full w-full overflow-auto bg-forest-950 text-white/85">
      <div className="max-w-[1200px] mx-auto px-8 py-8 flex flex-col gap-6">
        <header className="flex items-end justify-between gap-4 flex-wrap">
          <div>
            <button onClick={onBack} className="text-xs text-white/50 hover:text-white flex items-center gap-1 mb-2">
              <ArrowLeft size={13} /> Game modes
            </button>
            <div className="text-[11px] uppercase tracking-[0.18em] text-gold-500/80">Quickplay</div>
            <h1 className="text-3xl font-semibold text-gold-200 mt-1">Design a course</h1>
            <p className="text-sm text-white/55 mt-1">Set it up, then make the course. Its code carries everything, so anyone with the code plays the same course on the same day.</p>
          </div>
          <div className="flex rounded-lg border border-gold-500/25 overflow-hidden text-sm">
            {(['Simple', 'Advanced'] as const).map((m) => (
              <button
                key={m}
                onClick={() => {
                  setAdvanced(m === 'Advanced')
                  setMade(null)
                }}
                className={`px-4 py-2 ${advanced === (m === 'Advanced') ? 'bg-gold-500/25 text-gold-100' : 'text-white/55 hover:text-white'}`}
              >
                {m}
              </button>
            ))}
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_1fr_320px] gap-5 text-xs">
          {/* Course */}
          <div className="flex flex-col gap-4 rounded-2xl bg-forest-900 border border-gold-500/15 p-5">
            <Section title="Course">
              <ChoiceRow label="Biome" options={DESIGN_BIOMES.map((b) => BIOME_NAMES[b])} value={DESIGN_BIOMES.indexOf(design.biome)} onChange={(i) => change({ biome: DESIGN_BIOMES[i] as BiomeId })} />
              <ChoiceRow label="Mode" options={['Normal', 'Par 3', 'Championship']} value={design.mode} onChange={(v) => change({ mode: v as CourseMode })} />
              <ChoiceRow label="Holes" options={['9 holes', '18 holes']} value={design.count === 9 ? 0 : 1} onChange={(v) => change({ count: v === 0 ? 9 : 18 })} />
              {COURSE_SETTINGS.map((s) => (
                <ChoiceRow key={s.key} label={s.label} options={s.options} value={design[s.key] as number} onChange={(v) => change({ [s.key]: v })} />
              ))}
            </Section>
            <Section title="Seeds">
              <SeedRow label="Layout" value={design.seed} onChange={(v) => change({ seed: v })} />
              <SeedRow label="Day" value={design.conditionsSeed} onChange={(v) => change({ conditionsSeed: v })} />
              <div className="flex gap-1">
                <Btn onClick={() => change({ seed: randomSeed() })}><Dices size={12} /> New layout</Btn>
                <Btn onClick={() => { change({ conditionsSeed: randomSeed() }); setDay({}) }}><Dices size={12} /> New day</Btn>
              </div>
            </Section>
            <Section title="Start from a code">
              <div className="flex gap-1">
                <input
                  value={loadText}
                  onChange={(e) => setLoadText(e.target.value)}
                  placeholder="Paste a course code to change it"
                  className="font-mono flex-1 min-w-0 px-2 py-1 rounded bg-forest-950 border border-gold-500/20 outline-none"
                  data-no-global-hotkeys
                />
                <Btn onClick={loadCode}>Load</Btn>
              </div>
            </Section>
          </div>

          {/* Day */}
          <div className="flex flex-col gap-4 rounded-2xl bg-forest-900 border border-gold-500/15 p-5">
            <Section title="Day">
              {DAY_SETTINGS.map((s) => (
                <ChoiceRow key={s.key} label={s.label} options={s.options} value={design[s.key] as number} onChange={(v) => change({ [s.key]: v })} />
              ))}
            </Section>
            <DaySliders rolled={null} day={day} setDay={(d) => { setDay(d); setMade(null) }} />
          </div>

          {/* Make */}
          <div className="flex flex-col gap-4 rounded-2xl bg-forest-800 border border-gold-500/25 p-5 h-fit lg:sticky lg:top-4">
            <Section title="Your course">
              <div className="text-white/70 leading-relaxed">
                {BIOME_NAMES[design.biome]}, {design.count} holes{design.mode === CourseMode.ParThree ? ', par 3' : design.mode === CourseMode.Championship ? ', championship' : ''}.{' '}
                {advanced && (look.trees.length || look.rocks.length)
                  ? `${look.trees.length} tree type${look.trees.length === 1 ? '' : 's'} and ${look.rocks.length} rock type${look.rocks.length === 1 ? '' : 's'} of your own.`
                  : "The biome's own trees and rocks."}
                {Object.keys(day).length > 0 && ` ${Object.keys(day).length} day value${Object.keys(day).length === 1 ? '' : 's'} set by hand.`}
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
          </div>
        </div>

        {advanced && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 text-xs">
            {/* Profile */}
            <div className="flex flex-col gap-4 rounded-2xl bg-forest-900 border border-gold-500/15 p-5">
              <Section title="Build profile">
                <div className="text-white/45 leading-relaxed">A saved set of tree types, rock types and grass. It's copied into the course code, so changing the profile later never changes a course already made.</div>
                <select
                  value={profile.id}
                  onChange={(e) => {
                    const p = profiles.find((x) => x.id === e.target.value)
                    setProfile(p ? { ...p } : { id: '', name: '', trees: [], rocks: [], ground: {} })
                    setMade(null)
                  }}
                  className={selectCls}
                >
                  <option value="">New profile</option>
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
                <div className="flex gap-1">
                  <input
                    value={profile.name}
                    onChange={(e) => setProfile({ ...profile, name: e.target.value.slice(0, 40) })}
                    placeholder="Profile name"
                    className="flex-1 min-w-0 px-2 py-1 rounded bg-forest-950 border border-gold-500/20 outline-none"
                    data-no-global-hotkeys
                  />
                  <Btn
                    onClick={() => {
                      const p = { ...profile, id: profile.id || newId(), name: profile.name.trim() || 'My profile' }
                      saveProfile(p)
                      setProfile(p)
                      setProfiles(readProfiles())
                    }}
                  >
                    <Save size={12} /> Save
                  </Btn>
                  {profile.id && (
                    <Btn
                      title="Delete this profile (courses already made keep their look)"
                      onClick={() => {
                        deleteProfile(profile.id)
                        setProfiles(readProfiles())
                        setProfile({ id: '', name: '', trees: [], rocks: [], ground: {} })
                      }}
                    >
                      <Trash2 size={12} />
                    </Btn>
                  )}
                </div>
              </Section>
              <TypeList
                title={`Tree types (${profile.trees.length} of ${MAX_TREE_TYPES})`}
                empty="No tree types saved yet. Make one in Test → Trees and press Save tree."
                saved={lib.trees} picked={profile.trees} max={MAX_TREE_TYPES}
                forOptions={[['', 'Any tree'], ...speciesFor.map((s) => [s.key, s.name] as [string, string])]}
                onToggle={(id) => toggle('trees', id)} onFor={(id, v) => setFor('trees', id, v)}
                onDelete={(id) => { deleteType('trees', id); setLib(readLibrary()) }}
              />
              <TypeList
                title={`Rock types (${profile.rocks.length} of ${MAX_ROCK_TYPES})`}
                empty="No rock types saved yet. Make one in Test → Rocks and press Save rock."
                saved={lib.rocks} picked={profile.rocks} max={MAX_ROCK_TYPES}
                forOptions={[['', 'Any rock'], ...rocksFor.map((r) => [r, label(r)] as [string, string])]}
                onToggle={(id) => toggle('rocks', id)} onFor={(id, v) => setFor('rocks', id, v)}
                onDelete={(id) => { deleteType('rocks', id); setLib(readLibrary()) }}
              />
            </div>
            {/* Grass */}
            <div className="lg:col-span-2 flex flex-col gap-4 rounded-2xl bg-forest-900 border border-gold-500/15 p-5">
              <div className="text-[11px] uppercase tracking-[0.14em] text-gold-500/80">Grass</div>
              <GrassPanel
                ground={groundFromBag(profile.ground)}
                setGround={(g) => {
                  setProfile({ ...profile, ground: groundToBag(g) as Bag })
                  setMade(null)
                }}
              />
            </div>
          </div>
        )}
        <div className="text-[11px] text-white/35">Course codes: {hex(design.seed)} is the layout seed; everything else rides in the code.</div>
      </div>
    </div>
  )
}

function TypeList({
  title, empty, saved, picked, max, forOptions, onToggle, onFor, onDelete,
}: {
  title: string
  empty: string
  saved: { id: string; name: string; base: string }[]
  picked: ProfileType[]
  max: number
  forOptions: [string, string][]
  onToggle: (id: string) => void
  onFor: (id: string, v: string) => void
  onDelete: (id: string) => void
}) {
  return (
    <Section title={title}>
      {saved.length === 0 && <div className="text-white/45">{empty}</div>}
      {saved.map((t) => {
        const p = picked.find((x) => x.id === t.id)
        const full = !p && picked.length >= max
        return (
          <div key={t.id} className="flex items-center gap-2">
            <input type="checkbox" checked={!!p} disabled={full} onChange={() => onToggle(t.id)} />
            <span className={`flex-1 min-w-0 truncate ${p ? 'text-white/85' : 'text-white/50'}`} title={`From ${label(t.base)}`}>
              {t.name}
            </span>
            {p ? (
              <select value={p.for} onChange={(e) => onFor(t.id, e.target.value)} className={`${selectCls} w-32`} title="Which trees on the course it draws">
                {forOptions.map(([k, n]) => (
                  <option key={k} value={k}>{n}</option>
                ))}
              </select>
            ) : (
              <button onClick={() => onDelete(t.id)} title="Delete from the library" className="text-white/30 hover:text-red-300">
                <Trash2 size={12} />
              </button>
            )}
          </div>
        )
      })}
    </Section>
  )
}
