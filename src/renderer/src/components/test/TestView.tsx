import React from 'react'
import { FlaskConical, Map as MapIcon, Wind, Crosshair } from 'lucide-react'

/**
 * Test tab — TEMPORARY (Dec 4 2026, Brendan).
 *
 * A sandbox for trying ports of what Brendan is building outside the app
 * (with GPT) before they move to their real home:
 *  1. The rebuilt core engine (real flight data) + the 3D test range for ball
 *     flight, roll and conditions. Lands here first; the finished 3D range
 *     then moves into the Scorecard as a professional practice area.
 *  2. The course generator, and playing generated playgrounds and courses
 *     (then the Sim tab).
 *
 * Remove this tab (route 'test' in Sidebar.tsx + AppShell.tsx, and this
 * folder) once those have moved. Rule from CLAUDE.md still applies: nothing
 * here may open a camera or touch the capture buffers.
 *
 * For now it only says what's coming. Nothing loads, nothing listens.
 */
export function TestView() {
  return (
    <div className="h-full w-full overflow-auto bg-forest-950 text-white/85">
      <div className="max-w-[760px] mx-auto px-8 py-12 flex flex-col gap-8">
        <header className="flex items-center gap-4">
          <span className="w-14 h-14 rounded-full bg-gold-500/15 text-gold-400 flex items-center justify-center">
            <FlaskConical size={28} />
          </span>
          <div>
            <div className="text-[11px] uppercase tracking-[0.18em] text-gold-500/80">Temporary · testing</div>
            <h1 className="text-2xl font-semibold text-gold-200">Test</h1>
          </div>
        </header>

        <p className="text-sm text-white/60 leading-relaxed">
          New pieces get tried here first, then move to their real home in the app.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Feature icon={<Crosshair size={18} />} title="Flight engine"
            text="The rebuilt core engine, using real flight data." />
          <Feature icon={<Wind size={18} />} title="3D test range"
            text="Ball flight, roll and conditions. Moves into the Scorecard when finished." />
          <Feature icon={<MapIcon size={18} />} title="Course generator"
            text="Generated playgrounds and courses to play. Then on to the Sim tab." />
        </div>

        <div className="text-[11px] text-white/25">Nothing connected yet</div>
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
