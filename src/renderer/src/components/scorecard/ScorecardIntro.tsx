/**
 * First-launch prompts for the Scorecard (once per PC):
 *   1. A short intro to how it works (with room for artwork)
 *   2. A simpler prompt: take 3 swings with a 7 iron to start calibration
 * After that, a slim banner keeps track of calibration for each golfer until
 * their 7 iron has 3 shots.
 */
import React, { useState } from 'react'
import { Target, Brain, Flag, FolderOpen, MonitorPlay, ArrowRight } from 'lucide-react'
import { useScorecardStore } from '../../store/scorecardStore'
import { CALIBRATED_SHOTS, CALIBRATION_CLUB } from '../../lib/scorecard/profile'

/**
 * ART: placeholder illustration. Brendan is supplying artwork for this intro;
 * swap this component for an <img> (put the file in src/renderer/src/assets/).
 */
function IntroArt() {
  return (
    <svg viewBox="0 0 320 140" className="w-full h-36" aria-hidden="true">
      <defs>
        <linearGradient id="sc-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="rgba(255,255,255,0.06)" />
          <stop offset="1" stopColor="rgba(255,255,255,0)" />
        </linearGradient>
      </defs>
      <rect width="320" height="140" rx="12" fill="url(#sc-sky)" />
      <path d="M0 118 Q160 96 320 118 L320 140 L0 140 Z" fill="rgba(255,255,255,0.05)" />
      {[34, 24, 14, 5].map((r, i) => (
        <ellipse key={r} cx="238" cy="112" rx={r * 1.6} ry={r * 0.45} fill="none" stroke="currentColor" strokeOpacity={0.18 + i * 0.18} className="text-accent-400" />
      ))}
      <path d="M40 116 Q130 10 236 110" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="4 5" className="text-white/40" />
      <circle cx="236" cy="110" r="4" className="fill-white" />
      <circle cx="40" cy="116" r="3" className="fill-white/50" />
    </svg>
  )
}

export function ScorecardIntro() {
  const introSeen = useScorecardStore((s) => s.introSeen)
  const calibrationSeen = useScorecardStore((s) => s.calibrationSeen)
  const setIntroSeen = useScorecardStore((s) => s.setIntroSeen)
  const setCalibrationSeen = useScorecardStore((s) => s.setCalibrationSeen)
  const setClub = useScorecardStore((s) => s.setClub)
  const [step, setStep] = useState<'intro' | 'calibrate'>(introSeen ? 'calibrate' : 'intro')

  if (introSeen && calibrationSeen) return null

  const finishIntro = () => { setIntroSeen(true); setStep('calibrate') }
  const startCalibration = () => { setClub(CALIBRATION_CLUB); setCalibrationSeen(true) }

  return (
    <div data-no-global-hotkeys className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-6">
      {step === 'intro' ? (
        <div role="dialog" aria-labelledby="sc-intro-title" className="w-full max-w-lg rounded-2xl bg-surface-800 border border-white/10 shadow-2xl overflow-hidden">
          <div className="px-6 pt-5"><IntroArt /></div>
          <div className="px-6 pb-6 flex flex-col gap-4">
            <div>
              <h2 id="sc-intro-title" className="flex items-center gap-2 text-xl font-semibold text-white">
                <Target size={20} className="text-accent-400" /> Welcome to Scorecard
              </h2>
              <p className="mt-1 text-sm text-white/55">Every shot gets a grade out of 100. 100 is a perfect shot for <em>you</em>: your own ball speed sets the target.</p>
            </div>
            <ul className="flex flex-col gap-2.5 text-sm text-white/70">
              <li className="flex gap-2.5"><Brain size={16} className="mt-0.5 shrink-0 text-white/40" /> It learns your numbers for each club, and after a few shots it points out what was furthest from your usual.</li>
              <li className="flex gap-2.5"><Flag size={16} className="mt-0.5 shrink-0 text-white/40" /> Pick the club you’re hitting before you swing, so each club learns its own numbers.</li>
              <li className="flex gap-2.5"><FolderOpen size={16} className="mt-0.5 shrink-0 text-white/40" /> Your scorecard is saved in your folder, with every session in its dated folder.</li>
              <li className="flex gap-2.5"><MonitorPlay size={16} className="mt-0.5 shrink-0 text-white/40" /> It can run alongside Capture: a small Scorecard panel sits on the camera screen.</li>
            </ul>
            <div className="flex justify-end">
              <button onClick={finishIntro} className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-accent-500 text-black text-sm font-semibold hover:bg-accent-400">
                Next <ArrowRight size={15} />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div role="dialog" aria-labelledby="sc-cal-title" className="w-full max-w-sm rounded-2xl bg-surface-800 border border-white/10 shadow-2xl p-6 flex flex-col items-center text-center gap-4">
          <span className="w-14 h-14 rounded-full bg-accent-500/15 flex items-center justify-center text-accent-400 text-lg font-bold">7i</span>
          <div>
            <h2 id="sc-cal-title" className="text-lg font-semibold text-white">Let’s calibrate</h2>
            <p className="mt-1 text-sm text-white/60">Take {CALIBRATED_SHOTS} swings with a 7 iron.</p>
          </div>
          <div className="flex gap-2">
            {Array.from({ length: CALIBRATED_SHOTS }, (_, i) => <span key={i} className="w-3 h-3 rounded-full border border-white/30" />)}
          </div>
          <div className="flex w-full gap-2">
            <button onClick={() => setCalibrationSeen(true)} className="flex-1 px-4 py-2 rounded-lg text-sm text-white/50 hover:text-white hover:bg-white/5">Later</button>
            <button onClick={startCalibration} className="flex-1 px-4 py-2 rounded-lg bg-accent-500 text-black text-sm font-semibold hover:bg-accent-400">Start</button>
          </div>
        </div>
      )}
    </div>
  )
}
