import React, { useState } from 'react'
import { ArrowRight, Dices, Flag, Globe2, Trophy } from 'lucide-react'
import { useUiStore } from '../../store/uiStore'
import { SECTION_KEY } from './SimView'
import { DesignMenu } from './DesignMenu'
import { QuickplayView } from './QuickplayView'

/**
 * Sim tab (Dec 10 2026, Brendan): a quick, friendly page that says what each game mode is in a
 * glance and links into it. The builder's workbench (course generator, trees, rocks, ground,
 * performance) moved to the Test tab. Modes that aren't built yet say so.
 */
interface Mode {
  id: string
  name: string
  icon: React.ReactNode
  line: string
  points: string[]
  ready: boolean
  action?: { label: string; go: () => void }
  link?: { label: string; go: () => void }
}

export function SimHome() {
  const setRoute = useUiStore((s) => s.setRoute)
  const [designing, setDesigning] = useState(false)
  const [playing, setPlaying] = useState(false)
  const openCourses = (): void => {
    localStorage.setItem(SECTION_KEY, 'course')
    setRoute('test')
  }

  const modes: Mode[] = [
    {
      id: 'quick', name: 'Quickplay', icon: <Flag size={22} />,
      line: 'Pick a course and play now.',
      points: ['Design a course with easy sliders', 'Optional: your own trees and rocks', 'One code carries the whole course'],
      ready: false,
      action: { label: 'Design a course', go: () => setDesigning(true) },
      link: { label: 'Course preview in Test', go: openCourses },
    },
    {
      id: 'career', name: 'Career', icon: <Trophy size={22} />,
      line: 'Play a season and climb the ranks.',
      points: ['Events on new courses', 'Your Scorecard numbers as your caddie', 'Rounds saved to your profile'],
      ready: false,
    },
    {
      id: 'online', name: 'Online play', icon: <Globe2 size={22} />,
      line: 'Same course, other golfers.',
      points: ['Share a course code', 'Leaderboards on sendaswing.com', 'Your sendaswing.com account'],
      ready: false,
    },
    {
      id: 'dice', name: 'Dice golf', icon: <Dices size={22} />,
      line: 'Every shot rolled, no swing needed.',
      points: ['Roll a d20: high rolls hit it like a tour pro', 'A 20 is perfect, a 1 is a disaster', 'Test mode now: plays the course you designed'],
      ready: false,
      action: { label: 'Play d20 Quickplay', go: () => setPlaying(true) },
    },
  ]

  if (designing) return <DesignMenu onBack={() => setDesigning(false)} />
  if (playing) return <QuickplayView onBack={() => setPlaying(false)} />

  return (
    <div className="h-full w-full overflow-auto bg-forest-950 text-white/85">
      <div className="max-w-[1100px] mx-auto px-8 py-10 flex flex-col gap-8">
        <header>
          <div className="text-[11px] uppercase tracking-[0.18em] text-gold-500/80">Sendaswing Sim</div>
          <h1 className="text-3xl font-semibold text-gold-200 mt-1">Choose how you want to play</h1>
          <p className="text-sm text-white/55 mt-2">Real shots on generated courses. Pick a mode to start.</p>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {modes.map((m) => (
            <div key={m.id} className="flex flex-col rounded-2xl bg-forest-800 border border-gold-500/20 p-5 gap-3">
              <div className="flex items-center justify-between">
                <span className="w-11 h-11 rounded-full bg-gold-500/15 text-gold-300 flex items-center justify-center">{m.icon}</span>
                {!m.ready && <span className="text-[10px] uppercase tracking-wider text-white/40 border border-white/15 rounded-full px-2 py-0.5">Coming soon</span>}
              </div>
              <div>
                <h2 className="text-lg font-semibold text-gold-100">{m.name}</h2>
                <p className="text-sm text-white/70">{m.line}</p>
              </div>
              <ul className="text-xs text-white/50 space-y-1 flex-1">
                {m.points.map((p) => (
                  <li key={p} className="flex gap-2"><span className="text-gold-500">•</span>{p}</li>
                ))}
              </ul>
              {m.action ? (
                <button
                  onClick={m.action.go}
                  className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-gold-500/20 text-gold-100 hover:bg-gold-500/30 text-sm font-medium"
                >
                  {m.action.label} <ArrowRight size={14} />
                </button>
              ) : (
                <div className="px-3 py-2 rounded-lg border border-white/10 text-center text-sm text-white/35">Not ready yet</div>
              )}
              {m.link && (
                <button onClick={m.link.go} className="text-xs text-white/45 hover:text-white/80 underline-offset-2 hover:underline">
                  {m.link.label}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
