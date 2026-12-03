import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Loader2 } from 'lucide-react'
import { usePlayerStore, sameName } from '../../store/playerStore'
import { Avatar } from '../profile/ProfileView'
import { cn } from '../../lib/utils/cn'

/**
 * "Move to golfer…" (D23, Dec 2 2026): pick who these swings really belong to,
 * then confirm. Used by Home's golfer rows (a whole session) and swing cards
 * (one swing). Drawn in a portal with fixed position so the sideways-scrolling
 * rows can't clip it; clicks inside never reach the card underneath.
 */
export function MoveGolferMenu({ anchor, current, what, onMove, onClose }: {
  /** The button the menu hangs from */
  anchor: HTMLElement
  /** Whose they are now (null = Guest); left out of the list */
  current: string | null
  /** For the confirm line, e.g. "6 swings" or "this swing" */
  what: string
  /** Do the move. Resolve an error message, or null when it worked (the menu closes). */
  onMove: (to: string | null) => Promise<string | null>
  onClose: () => void
}) {
  const players = usePlayerStore((s) => s.players)
  const [pick, setPick] = useState<{ to: string | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 })
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const r = anchor.getBoundingClientRect()
    const w = 256
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w))
    const below = r.bottom + 6
    const top = below + 320 > window.innerHeight ? Math.max(8, r.top - 326) : below
    setPos({ top, left })
  }, [anchor])

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (busy) return
      if (ref.current && !ref.current.contains(e.target as Node) && !anchor.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose() }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey) }
  }, [onClose, anchor, busy])

  const options: Array<string | null> = [
    ...players.map((p) => p.name).filter((n) => !sameName(n, current)).sort((a, b) => a.localeCompare(b)),
    ...(current ? [null] : [])
  ]
  const label = (n: string | null): string => n ?? 'Guest'

  const confirm = async (): Promise<void> => {
    if (!pick) return
    setBusy(true)
    setError(null)
    const err = await onMove(pick.to)
    setBusy(false)
    if (err) setError(err)
    else onClose()
  }

  const row = 'w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-sm hover:bg-white/5'

  return createPortal(
    <div
      ref={ref}
      data-no-global-hotkeys
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      style={{ position: 'fixed', top: pos.top, left: pos.left, width: 256 }}
      className="z-[60] max-h-80 overflow-y-auto p-1.5 rounded-xl bg-surface-800 border border-white/10 shadow-2xl"
    >
      {!pick ? (
        <>
          <p className="px-3 pt-1.5 pb-1 text-[11px] uppercase tracking-wide text-white/40">Move {what} to…</p>
          {options.length === 0 && <p className="px-3 py-2 text-xs text-white/45">No other golfers yet. Make a profile first.</p>}
          {options.map((n) => (
            <button key={n ?? '__guest'} onClick={() => setPick({ to: n })} className={row}>
              <Avatar name={n} size={26} />
              <span className="flex-1 truncate text-white/85">{label(n)}</span>
            </button>
          ))}
        </>
      ) : (
        <div className="flex flex-col gap-2 p-2">
          <p className="text-sm text-white/85">
            Move {what} from <span className="font-semibold">{label(current)}</span> to <span className="font-semibold">{label(pick.to)}</span>?
          </p>
          <p className="text-[11px] text-white/45">The videos, and any Scorecard shots that go with them, move to {label(pick.to)}’s folder. Shots are regraded for {label(pick.to)}.</p>
          {error && <p className="text-[11px] text-red-300/90 break-words">{error}</p>}
          <div className="flex gap-2 pt-1">
            <button
              onClick={() => void confirm()}
              disabled={busy}
              className={cn('flex-1 flex items-center justify-center gap-1.5 h-8 rounded-lg bg-accent-500 text-sm font-semibold text-white hover:bg-accent-400 disabled:opacity-60')}
            >
              {busy && <Loader2 size={13} className="animate-spin" />} Move
            </button>
            <button
              onClick={() => { setPick(null); setError(null) }}
              disabled={busy}
              className="h-8 px-3 rounded-lg border border-white/15 text-sm text-white/70 hover:bg-white/5 disabled:opacity-60"
            >
              Back
            </button>
          </div>
        </div>
      )}
    </div>,
    document.body
  )
}
