import React from 'react'
import { Flag, Shuffle, Target, Trophy } from 'lucide-react'
import { SIM_BRIDGE_VERSION } from '../../../../shared/simBridge'

/**
 * Sim tab — v1.0.1 PLACEHOLDER (Dec 3 2026).
 *
 * Will host the 2D course simulator (Birdies & Doubles: random hole + course
 * generator), built as a separate web app and embedded here later. Real shots
 * from the launch monitor are played on the generated holes; rounds go to the
 * golfer's profile and, once online profiles exist, to leaderboards.
 * Message contract: src/shared/simBridge.ts · docs/SIM-INTEGRATION.md.
 *
 * Until then this screen only says what's coming. Nothing loads, nothing
 * listens, no cameras or files are touched.
 */
export function SimView() {
  return (
    <div className="h-full w-full overflow-auto bg-forest-950 text-white/85">
      <div className="max-w-[760px] mx-auto px-8 py-12 flex flex-col gap-8">
        <header className="flex items-center gap-4">
          <span className="w-14 h-14 rounded-full bg-gold-500/15 text-gold-400 flex items-center justify-center">
            <Flag size={28} />
          </span>
          <div>
            <div className="text-[11px] uppercase tracking-[0.18em] text-gold-500/80">Coming soon</div>
            <h1 className="text-2xl font-semibold text-gold-200">Sim — play a course with your real shots</h1>
          </div>
        </header>

        <p className="text-sm text-white/60 leading-relaxed">
          A course simulator is on its way to this tab. Every round is a freshly generated course, played
          with the shots your launch monitor reads — the same shots the Scorecard grades.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Feature icon={<Shuffle size={18} />} title="New course every time"
            text="Random holes and courses, or replay one a friend shared." />
          <Feature icon={<Target size={18} />} title="Your real shots"
            text="Ball speed, launch, spin and curve from the bay fly the ball." />
          <Feature icon={<Trophy size={18} />} title="Scores that count"
            text="Rounds go on your profile and, later, online leaderboards." />
        </div>

        <div className="text-[11px] text-white/25">Sim bridge v{SIM_BRIDGE_VERSION} · not connected</div>
      </div>
    </div>
  )
}

function Feature({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <div className="p-4 rounded-xl bg-forest-800 border border-gold-500/15 flex flex-col gap-2">
      <span className="text-gold-400">{icon}</span>
      <div className="text-sm font-medium text-gold-200">{title}</div>
      <div className="text-xs text-white/50 leading-relaxed">{text}</div>
    </div>
  )
}
