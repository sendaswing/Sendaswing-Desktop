/**
 * A popup window floating over the 3D range (Dec 8 2026). Drag it by its
 * title bar, fold it to the title bar, close it (the dock brings it back).
 * Where each panel sits and whether it's folded is remembered on this PC
 * (localStorage `sas-range3d-panels`).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { cn } from '../../../lib/utils/cn'

const KEY = 'sas-range3d-panels'

interface Saved { x: number; y: number; folded?: boolean }
type Corner = 'tl' | 'tr' | 'bl' | 'br'

function loadAll(): Record<string, Saved> {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') as Record<string, Saved> } catch { return {} }
}
function saveOne(id: string, s: Saved): void {
  const all = loadAll()
  all[id] = s
  localStorage.setItem(KEY, JSON.stringify(all))
}
export function resetPanelPositions(): void {
  localStorage.removeItem(KEY)
}

export function Panel({ id, title, icon, width = 300, corner, offset = 0, onClose, right, children, className, resetKey }: {
  id: string
  title: React.ReactNode
  icon?: React.ReactNode
  width?: number | string
  /** Where it starts before it's been moved */
  corner: Corner
  /** Pixels down (top corners) or up (bottom corners) from the corner */
  offset?: number
  onClose?: () => void
  right?: React.ReactNode
  children: React.ReactNode
  className?: string
  /** Bump to forget the moved position */
  resetKey?: number
}) {
  const [pos, setPos] = useState<Saved | null>(() => loadAll()[id] ?? null)
  const [folded, setFolded] = useState<boolean>(() => !!loadAll()[id]?.folded)
  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef<{ dx: number; dy: number } | null>(null)

  useEffect(() => { if (resetKey) { setPos(null); setFolded(false) } }, [resetKey])

  const clamp = useCallback((x: number, y: number): Saved => {
    const parent = ref.current?.parentElement
    const w = ref.current?.offsetWidth ?? 300
    const pw = parent?.clientWidth ?? window.innerWidth
    const ph = parent?.clientHeight ?? window.innerHeight
    return { x: Math.max(0, Math.min(pw - Math.min(w, 120), x)), y: Math.max(0, Math.min(ph - 36, y)) }
  }, [])

  const onDown = (e: React.PointerEvent): void => {
    if ((e.target as HTMLElement).closest('button')) return
    const el = ref.current
    if (!el) return
    const parent = el.parentElement!.getBoundingClientRect()
    const box = el.getBoundingClientRect()
    drag.current = { dx: e.clientX - box.left + parent.left, dy: e.clientY - box.top + parent.top }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  const onMove = (e: React.PointerEvent): void => {
    if (!drag.current) return
    setPos(clamp(e.clientX - drag.current.dx, e.clientY - drag.current.dy))
  }
  const onUp = (): void => {
    if (!drag.current) return
    drag.current = null
    if (pos) saveOne(id, { ...pos, folded })
  }
  const toggleFold = (): void => {
    const f = !folded
    setFolded(f)
    const el = ref.current
    const parent = el?.parentElement?.getBoundingClientRect()
    const box = el?.getBoundingClientRect()
    const p = pos ?? (box && parent ? { x: box.left - parent.left, y: box.top - parent.top } : null)
    if (p) saveOne(id, { x: p.x, y: p.y, folded: f })
  }

  const M = 12
  const style: React.CSSProperties = pos
    ? { left: pos.x, top: pos.y, width }
    : {
        width,
        ...(corner[0] === 't' ? { top: M + offset } : { bottom: M + offset }),
        ...(corner[1] === 'l' ? { left: M } : { right: M })
      }

  return (
    <div
      ref={ref}
      style={style}
      className={cn('absolute z-10 flex flex-col rounded-2xl border border-gold-500/25 bg-forest-950/80 backdrop-blur-md shadow-[0_12px_40px_rgba(0,0,0,0.45)] max-h-[calc(100%-24px)]', className)}
    >
      <div
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        className="flex items-center gap-2 px-3 py-2 cursor-grab active:cursor-grabbing select-none border-b border-white/[0.06]"
      >
        {icon}
        <h3 className="text-[11px] uppercase tracking-[0.08em] font-semibold text-gold-400 truncate">{title}</h3>
        <span className="flex-1" />
        {right}
        <button onClick={toggleFold} title={folded ? 'Open' : 'Fold'} className="p-0.5 rounded text-white/40 hover:text-white hover:bg-white/10">
          {folded ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
        </button>
        {onClose && (
          <button onClick={onClose} title="Close (bring it back from the bar at the bottom)" className="p-0.5 rounded text-white/40 hover:text-white hover:bg-white/10">
            <X size={14} />
          </button>
        )}
      </div>
      {!folded && <div className="p-3 overflow-y-auto min-h-0">{children}</div>}
    </div>
  )
}
