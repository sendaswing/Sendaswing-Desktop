/**
 * "Right- or left-handed?" for a golfer whose profile doesn't say (Brendan,
 * Dec 1 2026: every Scorecard reading — draw vs fade, open vs closed — needs
 * it, and a profile could be saved without it). Two buttons; the choice is
 * saved to the profile straight away. Shows nothing for Guest or once set.
 */
import React, { useState } from 'react'
import { Hand } from 'lucide-react'
import { usePlayerStore } from '../../store/playerStore'

export function HandednessPrompt({ player }: { player: string | null | undefined }) {
  const profile = usePlayerStore((s) => s.byName(player ?? null))
  const upsert = usePlayerStore((s) => s.upsert)
  const [saving, setSaving] = useState(false)
  if (!player || !profile || profile.handedness) return null
  const pick = async (h: 'Right' | 'Left'): Promise<void> => {
    setSaving(true)
    await upsert({ ...profile, handedness: h })
    setSaving(false)
  }
  return (
    <div className="flex items-center gap-3 rounded-xl border border-amber-400/40 bg-amber-400/[0.08] px-3 py-2">
      <Hand size={16} className="text-amber-300 shrink-0" />
      <span className="text-xs text-white/80 flex-1">Is <b>{profile.name}</b> right- or left-handed? The Scorecard needs it to read draws, fades and the clubface.</span>
      <button disabled={saving} onClick={() => void pick('Right')} className="px-3 py-1 rounded-lg text-xs font-semibold bg-white/10 hover:bg-white/20 text-white disabled:opacity-40">Right-handed</button>
      <button disabled={saving} onClick={() => void pick('Left')} className="px-3 py-1 rounded-lg text-xs font-semibold bg-white/10 hover:bg-white/20 text-white disabled:opacity-40">Left-handed</button>
    </div>
  )
}
