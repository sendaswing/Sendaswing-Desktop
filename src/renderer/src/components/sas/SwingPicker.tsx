import React, { useEffect, useMemo, useState } from 'react'
import { Check, Film } from 'lucide-react'
import { useRecordings } from '../../lib/home/useRecordings'
import { sameName } from '../../store/playerStore'
import type { Swing } from '../../lib/home/swings'
import { videoThumbnail } from '../../lib/utils/videoThumb'
import { AngleClubTags } from '../common/FavoriteStar'
import { cn } from '../../lib/utils/cn'
import type { PickedFile } from '../../store/lessonStore'

/**
 * Pick swings for a lesson from the golfer's own Swing Database (newest first). A swing is every
 * angle hit together (FO + DL of one capture), so a two-camera swing counts once.
 */

const MAX_DAYS = 30

export function swingsToFiles(swings: Swing[]): PickedFile[] {
  return swings.flatMap((s, i) => s.clips.map((c) => ({ path: c.filePath, angle: c.cameraAngle || '', club: c.club || '', swing: i + 1 })))
}

function Thumb({ path }: { path: string }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    void videoThumbnail(path, { width: 240, height: 300, isCancelled: () => cancelled }).then((u) => { if (!cancelled) setSrc(u) })
    return () => { cancelled = true }
  }, [path])
  return src
    ? <img src={src} alt="" className="w-full h-full object-cover" draggable={false} />
    : <div className="w-full h-full flex items-center justify-center text-white/15"><Film size={22} /></div>
}

function dayTitle(dayKey: string): string {
  const today = new Date()
  const key = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  if (dayKey === key(today)) return 'Today'
  const y = new Date(today); y.setDate(y.getDate() - 1)
  if (dayKey === key(y)) return 'Yesterday'
  const [yy, mm, dd] = dayKey.split('-').map(Number)
  return new Date(yy, mm - 1, dd).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
}

export function SwingPicker({ player, picked, onChange, max }: {
  player: string
  picked: Swing[]
  onChange: (s: Swing[]) => void
  max: number
}) {
  const { days, files } = useRecordings()
  const mine = useMemo(() => days
    .slice(0, MAX_DAYS)
    .map((d) => ({ ...d, swings: d.swings.filter((s) => sameName(s.player, player)) }))
    .filter((d) => d.swings.length), [days, player])

  const toggle = (s: Swing): void => {
    if (picked.some((p) => p.key === s.key)) onChange(picked.filter((p) => p.key !== s.key))
    else if (picked.length < max) onChange([...picked, s])
  }

  if (files === null) return <p className="text-sm text-white/40 p-4">Loading your swings…</p>
  if (!mine.length) {
    return (
      <div className="p-6 rounded-2xl border border-dashed border-white/10 text-center text-sm text-white/50">
        No swings for {player} yet. Hit some on Capture, or bring a video in with <b>Import</b> or <b>From phone</b> on Home — they show up here.
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {mine.map((d) => (
        <section key={d.dayKey}>
          <h4 className="text-[11px] uppercase tracking-[0.08em] font-semibold text-gold-500/80 mb-2">{dayTitle(d.dayKey)}</h4>
          <div className="grid gap-2.5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(118px, 1fr))' }}>
            {d.swings.map((s) => {
              const n = picked.findIndex((p) => p.key === s.key)
              const on = n >= 0
              const full = !on && picked.length >= max
              return (
                <button
                  key={s.key}
                  onClick={() => toggle(s)}
                  disabled={full}
                  title={full ? `This lesson takes up to ${max} swings` : s.label}
                  className={cn(
                    'group relative text-left rounded-xl overflow-hidden border bg-forest-900 transition-all',
                    on ? 'border-gold-500 ring-2 ring-gold-500/40' : 'border-white/[0.07] hover:border-white/25',
                    full && 'opacity-40 cursor-not-allowed'
                  )}
                >
                  <div className="aspect-[4/5] bg-black/40">
                    <Thumb path={s.clips[0].filePath} />
                  </div>
                  {on && (
                    <span className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-gold-500 text-forest-950 text-xs font-bold flex items-center justify-center">{n + 1}</span>
                  )}
                  {!on && !full && (
                    <span className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full border border-white/40 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center"><Check size={12} className="text-white/70" /></span>
                  )}
                  <div className="px-2 py-1.5 flex items-center gap-1.5">
                    <AngleClubTags angles={s.clips.map((c) => c.cameraAngle)} club={s.clips[0].club} />
                    <span className="ml-auto text-[10px] text-white/40">{new Date(s.time).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span>
                  </div>
                </button>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}
