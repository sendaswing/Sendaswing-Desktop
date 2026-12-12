import React, { useEffect, useMemo, useRef, useState } from 'react'
import { MousePointerClick, RotateCcw } from 'lucide-react'
import { GROUND_SLOTS, SLOT_GROUPS, biomeTextures, groundLibrary, textureThumb } from '../../lib/sim/groundSettings'
import type { GroundSettings, GroundTexture } from '../../lib/sim/groundSettings'

/**
 * Ground textures as pictures (Dec 11 2026, Brendan), one surface at a time. In the design menu the
 * surface comes from a click on the 3D hole (`slot`, null until the first click) and every texture
 * click changes that surface until another one is clicked. Test → Course passes `setSlot` and gets
 * surface chips instead. Textures that suit the surface come first (SLOT_GROUPS); the first tile is
 * the biome's own choice.
 */

// Names that fit a small tile, in GROUND_SLOTS order.
const SHORT = ['Fairway', 'Green', 'Fringe', 'Tee', 'Rough', 'Native', 'Bunker', 'Woods', 'Rock', 'O.B.', 'Lake bed']

export function TexturePicker({
  ground, setGround, biome, slot, setSlot, present,
}: {
  ground: GroundSettings
  setGround: (g: GroundSettings) => void
  biome: number
  slot: number | null
  setSlot?: (i: number) => void
  /** Surfaces on the hole being shown (null = not known). */
  present?: Set<number> | null
}) {
  const [lib, setLib] = useState<GroundTexture[]>([])
  useEffect(() => {
    groundLibrary().then(setLib, () => setLib([]))
  }, [])
  const own = biomeTextures(biome)
  const nameOf = (id: string): string => lib.find((t) => t.id === id)?.name ?? id
  const set = (i: number, id: string | null): void => {
    const textures = { ...ground.textures }
    if (id) textures[i] = id
    else delete textures[i]
    setGround({ ...ground, textures })
  }
  const changed = Object.keys(ground.textures).length
  const reset = changed > 0 && (
    <button onClick={() => setGround({ ...ground, textures: {} })} title="Every surface back to the biome's own texture" className="self-end shrink-0 flex items-center gap-1.5 whitespace-nowrap text-gold-400 hover:text-gold-300">
      <RotateCcw size={13} /> Reset {changed} changed surface{changed === 1 ? '' : 's'}
    </button>
  )

  return (
    <div className="flex-1 flex flex-col gap-3 min-h-0 text-sm text-[#f4efdf]">
      {setSlot && (
        <div className="grid grid-cols-6 gap-1 shrink-0">
          {GROUND_SLOTS.map((name, i) => (
            <Tile
              key={i}
              thumb={textureThumb(ground.textures[i] ?? own[i])}
              name={SHORT[i]}
              on={i === slot}
              dot={!!ground.textures[i]}
              title={`${name}: ${nameOf(ground.textures[i] ?? own[i])}`}
              onClick={() => setSlot(i)}
              wide
            />
          ))}
        </div>
      )}
      {slot === null ? (
        <div className="flex-1 min-h-[200px] flex flex-col items-center justify-center gap-3 text-center text-[#b5c2b8]">
          <MousePointerClick size={32} className="text-gold-500" />
          <div className="max-w-[260px] text-base">Click a surface on the hole, such as the fairway, a bunker or the woods. Its textures show here.</div>
        </div>
      ) : (
        <>
          <div className="shrink-0 flex items-center gap-3">
            <img src={textureThumb(ground.textures[slot] ?? own[slot])} alt="" className="w-14 h-14 rounded-lg object-cover border-2 border-gold-500" />
            <div className="min-w-0">
              <div className="text-lg font-semibold leading-tight">{GROUND_SLOTS[slot]}</div>
              <div className="text-[#b5c2b8] truncate">
                {ground.textures[slot] ? nameOf(ground.textures[slot]) : `Biome's own: ${nameOf(own[slot])}`}
                {present && !present.has(slot) && ' · not on this hole'}
              </div>
            </div>
          </div>
          <Grid key={slot} lib={lib} slot={slot} value={ground.textures[slot] ?? null} own={own[slot]} onPick={(id) => set(slot, id)} />
        </>
      )}
      {reset}
    </div>
  )
}

function Grid({ lib, slot, value, own, onPick }: { lib: GroundTexture[]; slot: number; value: string | null; own: string; onPick: (id: string | null) => void }) {
  // Library groups with the ones that suit this surface first.
  const groups = useMemo(() => {
    const by = new Map<string, GroundTexture[]>()
    for (const t of lib) by.set(t.group, [...(by.get(t.group) ?? []), t])
    const first = SLOT_GROUPS[slot] ?? []
    const rank = (g: string): number => (first.includes(g) ? first.indexOf(g) : 99)
    return [...by.entries()].sort((a, b) => rank(a[0]) - rank(b[0]))
  }, [lib, slot])
  // Opens scrolled to the picked texture (once, when the library is in; never while you browse).
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current
    const on = el?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!el || !on) return
    const a = el.getBoundingClientRect()
    const b = on.getBoundingClientRect()
    if (b.bottom > a.bottom) el.scrollTop += b.top - a.top - 60
  }, [lib])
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

function Tile({ thumb, name, on, dot, wide, title, onClick }: { thumb: string; name: string; on: boolean; dot?: boolean; wide?: boolean; title?: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      title={title ?? name}
      aria-pressed={on}
      className={`relative min-w-0 rounded-lg border-2 p-0.5 ${on ? 'border-gold-500' : 'border-transparent hover:border-[#6d7d73]'}`}
    >
      <img src={thumb} alt="" loading="lazy" draggable={false} className={`block w-full object-cover rounded-[5px] bg-[#26312b] ${wide ? 'aspect-[3/2]' : 'aspect-square'}`} />
      {dot && <span className="absolute right-1.5 top-1.5 w-2.5 h-2.5 rounded-full bg-gold-400 border border-[#101613]" title="Changed from the biome's own" />}
      <span className="block text-[11px] leading-tight mt-1 truncate text-center">{name}</span>
    </button>
  )
}
