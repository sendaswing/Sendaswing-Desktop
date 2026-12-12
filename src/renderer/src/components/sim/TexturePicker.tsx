import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react'
import { GROUND_SLOTS, SLOT_GROUPS, biomeTextures, groundLibrary, textureThumb } from '../../lib/sim/groundSettings'
import type { GroundSettings, GroundTexture } from '../../lib/sim/groundSettings'

/**
 * Ground textures as pictures (Dec 11 2026, Brendan: every texture in "tiled scrollable sections …
 * all panels for scrollable selection, or other creative idea"). Both layouts are here to compare:
 *  - One surface: pick the surface first (its tile, or a click on the 3D hole), then one big panel
 *    holds every texture.
 *  - All surfaces: every surface has its own strip of every texture, scrolled sideways.
 * Textures that suit the surface come first (SLOT_GROUPS). The first tile is the biome's own choice.
 */
type Layout = 'one' | 'all'
// Names that fit a small tile, in GROUND_SLOTS order.
const SHORT = ['Fairway', 'Green', 'Fringe', 'Tee', 'Rough', 'Native', 'Bunker', 'Woods', 'Rock', 'O.B.', 'Lake bed']
const LAYOUT_KEY = 'sas-texture-layout'

export function TexturePicker({
  ground, setGround, biome, slot, setSlot, present, canClick,
}: {
  ground: GroundSettings
  setGround: (g: GroundSettings) => void
  biome: number
  slot: number
  setSlot: (i: number) => void
  /** Surfaces on the hole being shown (null = not known). */
  present?: Set<number> | null
  /** The 3D view beside it picks the surface on a click. */
  canClick?: boolean
}) {
  const [lib, setLib] = useState<GroundTexture[]>([])
  useEffect(() => {
    groundLibrary().then(setLib, () => setLib([]))
  }, [])
  const [layout, setLayout] = useState<Layout>(() => (localStorage.getItem(LAYOUT_KEY) === 'all' ? 'all' : 'one'))
  const pickLayout = (l: Layout): void => {
    setLayout(l)
    localStorage.setItem(LAYOUT_KEY, l)
  }
  const own = biomeTextures(biome)
  const nameOf = (id: string): string => lib.find((t) => t.id === id)?.name ?? id
  const set = (i: number, id: string | null): void => {
    const textures = { ...ground.textures }
    if (id) textures[i] = id
    else delete textures[i]
    setGround({ ...ground, textures })
  }
  const changed = Object.keys(ground.textures).length

  return (
    <div className="flex-1 flex flex-col gap-3 min-h-0 text-sm text-[#f4efdf]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Texture layout" className="inline-flex rounded-lg border border-[#4a5a50] bg-[#101613] p-0.5">
          {([['one', 'One surface'], ['all', 'All surfaces']] as const).map(([id, l]) => (
            <button key={id} onClick={() => pickLayout(id)} aria-pressed={layout === id} className={`px-3 h-8 rounded-md whitespace-nowrap ${layout === id ? 'bg-gold-500/20 text-gold-200' : 'text-[#b5c2b8] hover:text-white'}`}>
              {l}
            </button>
          ))}
        </div>
        {changed > 0 && (
          <button onClick={() => setGround({ ...ground, textures: {} })} title="Every surface back to the biome's own texture" className="flex items-center gap-1.5 whitespace-nowrap text-gold-400 hover:text-gold-300">
            <RotateCcw size={13} /> Reset {changed}
          </button>
        )}
      </div>

      {layout === 'one' ? (
        <>
          <div className="grid grid-cols-6 gap-1 shrink-0">
            {GROUND_SLOTS.map((name, i) => (
              <Tile
                key={i}
                thumb={textureThumb(ground.textures[i] ?? own[i])}
                name={SHORT[i]}
                on={i === slot}
                dot={!!ground.textures[i]}
                faded={present ? !present.has(i) : false}
                title={`${name}: ${nameOf(ground.textures[i] ?? own[i])}${present && !present.has(i) ? ' (not on this hole)' : ''}`}
                onClick={() => setSlot(i)}
                wide
              />
            ))}
          </div>
          {canClick && <div className="text-[#b5c2b8]">Or click any spot on the hole to choose its surface.</div>}
          <div className="flex items-baseline justify-between gap-2 border-t border-white/10 pt-3">
            <span className="text-base font-semibold">{GROUND_SLOTS[slot]}</span>
            <span className="text-[#b5c2b8] truncate">
              {present && !present.has(slot) ? 'Not on this hole' : ground.textures[slot] ? nameOf(ground.textures[slot]) : `Biome: ${nameOf(own[slot])}`}
            </span>
          </div>
          <OneGrid key={slot} lib={lib} slot={slot} value={ground.textures[slot] ?? null} own={own[slot]} onPick={(id) => set(slot, id)} />
        </>
      ) : (
        GROUND_SLOTS.map((name, i) => (
          <Strip
            key={i} name={name} lib={lib} slot={i} value={ground.textures[i] ?? null} own={own[i]}
            note={present && !present.has(i) ? 'Not on this hole' : ground.textures[i] ? nameOf(ground.textures[i]) : `Biome: ${nameOf(own[i])}`}
            onPick={(id) => set(i, id)}
          />
        ))
      )}
    </div>
  )
}

/** Library groups with the ones that suit this surface first. */
function useGroups(lib: GroundTexture[], slot: number): [string, GroundTexture[]][] {
  return useMemo(() => {
    const by = new Map<string, GroundTexture[]>()
    for (const t of lib) by.set(t.group, [...(by.get(t.group) ?? []), t])
    const first = SLOT_GROUPS[slot] ?? []
    const rank = (g: string): number => (first.includes(g) ? first.indexOf(g) : 99)
    return [...by.entries()].sort((a, b) => rank(a[0]) - rank(b[0]))
  }, [lib, slot])
}

/** Opens scrolled to the picked texture (once, when the library is in; never while you browse). */
function useShowPicked(lib: GroundTexture[]): React.RefObject<HTMLDivElement> {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current
    const on = el?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!el || !on) return
    const a = el.getBoundingClientRect()
    const b = on.getBoundingClientRect()
    if (b.right > a.right) el.scrollLeft += b.left - a.left - 90
    if (b.bottom > a.bottom) el.scrollTop += b.top - a.top - 60
  }, [lib])
  return box
}

interface PickProps {
  lib: GroundTexture[]
  slot: number
  value: string | null
  own: string
  onPick: (id: string | null) => void
}

function OneGrid({ lib, slot, value, own, onPick }: PickProps) {
  const groups = useGroups(lib, slot)
  const box = useShowPicked(lib)
  return (
    <div ref={box} className="flex-1 min-h-[280px] max-h-[900px] overflow-y-auto rounded-lg border border-[#4a5a50] bg-[#101613] p-2 flex flex-col gap-2">
      {groups.map(([g, list], k) => (
        <div key={g}>
          <div className="text-xs font-semibold text-[#b5c2b8] mb-1.5">{g}</div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(84px,1fr))] gap-1.5">
            {k === 0 && <Tile thumb={textureThumb(own)} name="Biome's own" on={value === null} onClick={() => onPick(null)} />}
            {list.map((t) => (
              <Tile key={t.id} thumb={textureThumb(t.id)} name={t.name} on={value === t.id} onClick={() => onPick(t.id)} />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

function Strip({ name, note, lib, slot, value, own, onPick }: PickProps & { name: string; note: string }) {
  const groups = useGroups(lib, slot)
  const row = useShowPicked(lib)
  const page = (d: number): void => row.current?.scrollBy({ left: d * row.current.clientWidth * 0.85, behavior: 'smooth' })
  return (
    <section className="rounded-lg border border-white/10 bg-[#151d19] p-2.5 min-w-0">
      <div className="flex items-center gap-2 mb-2">
        <span className="font-semibold shrink-0">{name}</span>
        <span className="flex-1 truncate text-[#b5c2b8]">{note}</span>
        <button onClick={() => page(-1)} aria-label={`${name}: earlier textures`} className="p-1 rounded hover:bg-white/10"><ChevronLeft size={16} /></button>
        <button onClick={() => page(1)} aria-label={`${name}: more textures`} className="p-1 rounded hover:bg-white/10"><ChevronRight size={16} /></button>
      </div>
      <div ref={row} className="flex gap-1.5 overflow-x-auto pb-1.5">
        <Tile strip thumb={textureThumb(own)} name="Biome's own" on={value === null} onClick={() => onPick(null)} />
        {groups.flatMap(([, list]) => list).map((t) => (
          <Tile key={t.id} strip thumb={textureThumb(t.id)} name={t.name} on={value === t.id} onClick={() => onPick(t.id)} />
        ))}
      </div>
    </section>
  )
}

function Tile({ thumb, name, on, dot, faded, strip, wide, title, onClick }: { thumb: string; name: string; on: boolean; dot?: boolean; faded?: boolean; strip?: boolean; wide?: boolean; title?: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      title={title ?? name}
      aria-pressed={on}
      className={`relative min-w-0 rounded-lg border-2 p-0.5 ${strip ? 'w-[78px] shrink-0' : ''} ${on ? 'border-gold-500' : 'border-transparent hover:border-[#6d7d73]'} ${faded && !on ? 'opacity-45' : ''}`}
    >
      <img src={thumb} alt="" loading="lazy" draggable={false} className={`block w-full object-cover rounded-[5px] bg-[#26312b] ${wide ? 'aspect-[3/2]' : 'aspect-square'}`} />
      {dot && <span className="absolute right-1.5 top-1.5 w-2.5 h-2.5 rounded-full bg-gold-400 border border-[#101613]" title="Changed from the biome's own" />}
      <span className="block text-[11px] leading-tight mt-1 truncate text-center">{name}</span>
    </button>
  )
}
