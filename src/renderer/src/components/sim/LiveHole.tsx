import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Loader2 } from 'lucide-react'
import { designCode } from '../../../../shared/course/codes'
import type { DesignSettings } from '../../../../shared/course/types'
import { tuningDiff, withTuning } from '../../../../shared/course/tuning'
import type { GenTuning } from '../../../../shared/course/tuning'
import { rolledDay, withDay } from '../../../../shared/course/dayOverrides'
import type { DayOverrides } from '../../../../shared/course/dayOverrides'
import type { CourseLook } from '../../../../shared/course/courseCode'
import { loadHole } from '../../lib/sim/courseClient'
import type { HoleView } from '../../lib/sim/courseTypes'
import { GROUND_SLOTS, SLOT_SURFACE } from '../../lib/sim/groundSettings'
import type { GroundSettings } from '../../lib/sim/groundSettings'
import { Hole3D } from './SimView'
import { SIM_CAMERAS } from './simCameras'
import type { SimCamera } from './simCameras'

/**
 * The course being designed, one hole at a time in 3D (Dec 11 2026, Brendan: the grass page "will
 * show the live seed as it's being changed"). Grass changes show at once; a new seed or layout
 * setting rebuilds the hole a moment later, and the old hole stays up (marked) until the new one is
 * ready. While `active` is false nothing is built. A click on the hole picks the surface to edit
 * (`onSurface`); it glows for a moment and `editing` stays named at the bottom of the view.
 */
export function LiveHole({ design, tuning, day, ground, look, active, quality, editing, onSurface, onHole }: { design: DesignSettings; tuning: GenTuning; day: DayOverrides; ground: GroundSettings; look: CourseLook; active: boolean; quality: string; editing: number | null; onSurface?: (slot: number) => void; onHole?: (slots: Set<number>) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [aspect, setAspect] = useState<number | null>(null)
  const [index, setIndex] = useState(0)
  const [camera, setCamera] = useState<SimCamera>('landing')
  const [shown, setShown] = useState<{ key: string; hole: HoleView } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const run = useRef(0)

  const code = useMemo(() => designCode(design), [design])
  const tuningKey = JSON.stringify(tuningDiff(tuning))
  const at = Math.min(index, design.count - 1)
  const key = `${code}|${tuningKey}|${at}|${aspect}`

  // The view's shape, so the scenery fills it.
  useEffect(() => {
    const el = box.current
    if (!el) return
    let t: ReturnType<typeof setTimeout> | undefined
    const measure = (): void => {
      if (el.clientWidth > 50 && el.clientHeight > 50) setAspect(Math.round((el.clientWidth / el.clientHeight) * 10) / 10)
    }
    measure()
    const ro = new ResizeObserver(() => {
      clearTimeout(t)
      t = setTimeout(measure, 300)
    })
    ro.observe(el)
    return () => {
      ro.disconnect()
      clearTimeout(t)
    }
  }, [])

  const shownKey = shown?.key
  useEffect(() => {
    if (!active || aspect === null || shownKey === key) return
    const token = ++run.current
    const diff = JSON.parse(tuningKey) as Partial<GenTuning>
    const t = setTimeout(() => {
      loadHole(code, at, aspect, Object.keys(diff).length > 0 ? withTuning(diff) : null).then(
        (hole) => {
          if (run.current !== token) return
          setShown({ key, hole })
          setError(null)
        },
        (e: Error) => run.current === token && setError(e.message),
      )
    }, 250)
    return () => {
      clearTimeout(t)
      run.current++
    }
  }, [active, key, shownKey, code, at, aspect, tuningKey])

  const hole = shown?.hole
  // Which surfaces are in view, scenery included (all of it can be clicked).
  useEffect(() => {
    if (!hole || !onHole) return
    const ids = new Set(hole.surround.surface)
    onHole(new Set(SLOT_SURFACE.map((s, i) => (ids.has(s) ? i : -1)).filter((i) => i >= 0)))
  }, [hole, onHole])
  const busy = shownKey !== key && !error
  const step = (d: number): void => setIndex((at + d + design.count) % design.count)
  const pill = 'rounded-lg bg-[#101613]/90 border border-[#4a5a50]'
  return (
    <div ref={box} className="relative h-full w-full overflow-hidden rounded-xl border border-white/10 bg-[#151d19]">
      {hole && (
        <Hole3D key={quality} hole={hole} trees camera={camera} ground={ground} look={look} windMph={withDay(rolledDay(hole.conditions, hole.biome), day).windMph} editing={editing ?? undefined} onSurface={onSurface} />
      )}
      <div className="absolute inset-x-3 top-3 flex flex-wrap justify-between gap-2 pointer-events-none">
      <div className={`pointer-events-auto flex items-center gap-1 px-1 h-10 ${pill}`}>
        <button onClick={() => step(-1)} aria-label="Previous hole" className="p-1.5 rounded hover:bg-white/10"><ChevronLeft size={16} /></button>
        <span className="min-w-[150px] text-center tabular-nums">
          Hole {at + 1}{hole && !busy ? ` · Par ${hole.par} · ${hole.yards} yd` : ''}
        </span>
        <button onClick={() => step(1)} aria-label="Next hole" className="p-1.5 rounded hover:bg-white/10"><ChevronRight size={16} /></button>
      </div>
      <div className={`pointer-events-auto flex p-0.5 ${pill}`} role="group" aria-label="Camera">
        {SIM_CAMERAS.map((c) => (
          <button
            key={c.id}
            onClick={() => setCamera(c.id)}
            aria-pressed={c.id === camera}
            className={`px-2.5 h-9 rounded-md ${c.id === camera ? 'bg-gold-500 text-[#101613] font-semibold' : 'hover:bg-white/5'}`}
          >
            {c.label}
          </button>
        ))}
      </div>
      </div>
      {editing !== null && (
        <div className="absolute inset-x-0 bottom-3 flex justify-center pointer-events-none" aria-live="polite">
          <div className="rounded-lg bg-[#101613]/95 border-2 border-gold-500 px-5 py-2 text-base">
            <span className="text-[#b5c2b8]">Editing</span> <span className="font-semibold text-gold-200">{GROUND_SLOTS[editing]}</span>
          </div>
        </div>
      )}
      {(busy || error) && (
        <div className={`absolute left-3 bottom-3 flex items-center gap-2 px-3 h-9 ${pill} ${error ? 'text-red-300' : ''}`}>
          {error ? `This hole couldn't be built: ${error}` : <><Loader2 size={14} className="animate-spin text-gold-400" /> Building the hole…</>}
        </div>
      )}
    </div>
  )
}
