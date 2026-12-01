/**
 * First-launch intro to the Scorecard (once per PC), with art #117.
 * The 7-iron calibration step was removed Nov 30 2026: every score runs from
 * the first shot.
 */
import React from 'react'
import { Target, Brain, Flag, FolderOpen, MonitorPlay, ArrowRight } from 'lucide-react'
import { useScorecardStore } from '../../store/scorecardStore'
import { intro } from './scorecardArt'

/** Art #117 ("Practice with Purpose" gold-ball poster) from the SendASwing gallery */
function IntroArt() {
  return <img src={intro} alt="" className="w-full h-44 object-cover rounded-xl" />
}

export function ScorecardIntro() {
  const introSeen = useScorecardStore((s) => s.introSeen)
  const setIntroSeen = useScorecardStore((s) => s.setIntroSeen)

  if (introSeen) return null

  return (
    <div data-no-global-hotkeys className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-6">
        <div role="dialog" aria-labelledby="sc-intro-title" className="w-full max-w-lg rounded-2xl bg-forest-900 border border-gold-500/30 shadow-2xl overflow-hidden">
          <div className="px-6 pt-5"><IntroArt /></div>
          <div className="px-6 pb-6 flex flex-col gap-4">
            <div>
              <h2 id="sc-intro-title" className="flex items-center gap-2 font-serif text-2xl font-semibold text-gold-300">
                <Target size={20} className="text-gold-500" /> Welcome to Scorecard
              </h2>
              <p className="mt-1 text-sm text-white/55">Every shot gets a grade out of 100. 100 is a perfect shot for <em>you</em>: your own ball speed sets the target.</p>
            </div>
            <ul className="flex flex-col gap-2.5 text-sm text-white/70">
              <li className="flex gap-2.5"><Flag size={16} className="mt-0.5 shrink-0 text-white/40" /> Three scores from your first shot: each club, the whole session, and shots with no club picked.</li>
              <li className="flex gap-2.5"><Brain size={16} className="mt-0.5 shrink-0 text-white/40" /> Picking a club is optional. Pick one and it learns that club’s numbers; skip it and it learns your overall pattern. After a few shots it points out what was furthest from your usual.</li>
              <li className="flex gap-2.5"><FolderOpen size={16} className="mt-0.5 shrink-0 text-white/40" /> Your scorecard is saved in your folder, with every session in its dated folder.</li>
              <li className="flex gap-2.5"><MonitorPlay size={16} className="mt-0.5 shrink-0 text-white/40" /> It runs alongside Capture: your grades show in the middle of the Capture footer.</li>
            </ul>
            <div className="flex justify-end">
              <button onClick={() => setIntroSeen(true)} className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-accent-500 text-black text-sm font-semibold hover:bg-accent-400">
                Get started <ArrowRight size={15} />
              </button>
            </div>
          </div>
        </div>
    </div>
  )
}
