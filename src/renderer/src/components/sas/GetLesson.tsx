import React, { useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, Camera, Check, CreditCard, Eye, EyeOff, Loader2, Lock, Trophy } from 'lucide-react'
import { cn } from '../../lib/utils/cn'
import { usePlayerStore } from '../../store/playerStore'
import { dollars, payLesson, useLessonStore, type LessonTier } from '../../store/lessonStore'
import type { Swing } from '../../lib/home/swings'
import { SwingPicker, swingsToFiles } from './SwingPicker'
import { useRating } from '../../lib/scorecard/useRating'
import { useScorecardHistory } from '../../lib/scorecard/useScorecardHistory'
import { useScorecard } from '../../lib/scorecard/useScorecard'
import { useScorecardStore } from '../../store/scorecardStore'
import { getScoringEngine } from '../../lib/scorecard/engine'
import { buildSummary, type GradedDay } from '../../lib/online/summary'

/**
 * Get a lesson (Brendan's online lesson flow, Dec 4 2026):
 *  1 Swings    from the golfer's Swing Database (How to record is a tip, not a step)
 *  2 Lesson    Quick $10 · Pro $30 · Elite $50 (what the site's pricing cards say)
 *  3 Your game handicap, goals, any other notes. No "type of miss" boxes: the Scorecard snapshot
 *              (rating, per-club numbers, sessions) goes with the order instead
 *  4 Send      public or private posting, pay, and the swings go up in the background
 */

const STEPS = ['Swings', 'Lesson', 'Your game', 'Send'] as const
const MAX_ANY = 3

function TierCard({ t, selected, disabled, why, onPick }: { t: LessonTier; selected: boolean; disabled: boolean; why?: string; onPick: () => void }) {
  return (
    <button
      onClick={onPick}
      disabled={disabled}
      title={why}
      className={cn(
        'relative flex flex-col text-left p-5 rounded-2xl border bg-forest-850 transition-all',
        selected ? 'border-gold-500 ring-2 ring-gold-500/40' : t.popular ? 'border-gold-500/40 hover:border-gold-500/70' : 'border-white/[0.08] hover:border-white/25',
        disabled && 'opacity-40 cursor-not-allowed'
      )}
    >
      {t.popular && <span className="absolute -top-2.5 left-5 px-2 py-0.5 rounded bg-gold-500 text-forest-950 text-[10px] font-bold uppercase tracking-wider">Most popular</span>}
      <span className="font-serif text-xl text-gold-300">{t.name}</span>
      <span className="text-3xl font-semibold text-white mt-1">{dollars(t.price)}</span>
      <span className="text-xs text-white/55 mt-2 min-h-[32px]">{t.blurb}</span>
      <ul className="mt-3 flex flex-col gap-1.5">
        {t.features.map((f) => (
          <li key={f} className="flex items-start gap-2 text-xs text-white/75"><Check size={13} className="text-gold-400 mt-0.5 shrink-0" />{f}</li>
        ))}
      </ul>
      {why && <span className="mt-3 text-[11px] text-amber-300/80">{why}</span>}
    </button>
  )
}

export function GetLesson({ onDone, onOpenSite }: { onDone: () => void; onOpenSite: (url?: string) => void }) {
  const activePlayer = usePlayerStore((s) => s.activePlayer) ?? ''
  const profile = usePlayerStore((s) => s.byName(activePlayer))
  const accountId = profile?.onlineAccountId ?? ''
  const { tiers, tiersError, payments, howToRecord, loadTiers } = useLessonStore()

  const [step, setStep] = useState(0)
  const [picked, setPicked] = useState<Swing[]>([])
  const [tierId, setTierId] = useState('pro')
  const [handicap, setHandicap] = useState(profile?.handicap ?? '')
  const [goals, setGoals] = useState('')
  const [notes, setNotes] = useState('')
  const [isPublic, setIsPublic] = useState<boolean | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Scorecard snapshot: the same numbers the member page gets (numbers only, never videos)
  const { rating } = useRating()
  const { graded } = useScorecardHistory()
  const { shots, session } = useScorecard()
  const date = useScorecardStore((s) => s.date)
  const snapshot = useMemo(() => {
    if (!rating) return null
    const days: GradedDay[] = [...graded]
    if (shots.length && date) days.push({ date, shots, grades: session })
    return buildSummary(days, rating, profile?.handedness ?? '', getScoringEngine()?.id ?? '')
  }, [rating, graded, shots, session, date, profile?.handedness])

  const tier = tiers.find((t) => t.id === tierId) ?? null
  const missingAngle = picked.length > 0 && picked.every((s) => s.clips.length === 1 && !s.clips[0].cameraAngle)

  const canNext = [
    picked.length > 0,
    !!tier && picked.length <= tier.swings,
    goals.trim().length >= 3,
    isPublic !== null && !!tier && payments
  ][step]

  const submit = async (): Promise<void> => {
    if (!tier || isPublic === null) return
    setError(null)
    setBusy('Making your payment page…')
    try {
      const r = await (window as any).electronAPI?.lessons?.create?.(accountId, {
        tier: tier.id, handicap: handicap.trim(), goals: goals.trim(), notes: notes.trim(), public: isPublic,
        scorecard: snapshot, files: swingsToFiles(picked)
      })
      if (!r?.ok) { setError(r?.error ?? 'The lesson couldn’t be made.'); return }
      useLessonStore.getState().upsertLesson(r.lesson)
      setBusy('Finish paying in the payment window…')
      await payLesson(accountId, r.lesson.id, r.checkoutUrl)
      // Fresh form for next time; the swings carry on uploading under My lessons
      setPicked([]); setGoals(''); setNotes(''); setIsPublic(null); setStep(0)
      onDone()
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="h-full flex flex-col rounded-2xl bg-forest-900/60 border border-white/[0.06] min-h-0">
      {/* Steps */}
      <div className="flex items-center gap-2 px-5 py-3 border-b border-white/[0.06]">
        {STEPS.map((s, i) => (
          <React.Fragment key={s}>
            <button
              onClick={() => i < step && setStep(i)}
              className={cn('flex items-center gap-2 text-xs font-semibold', i === step ? 'text-gold-300' : i < step ? 'text-white/70 hover:text-white' : 'text-white/30')}
            >
              <span className={cn('w-6 h-6 rounded-full flex items-center justify-center text-[11px]', i < step ? 'bg-gold-500 text-forest-950' : i === step ? 'border-2 border-gold-500 text-gold-300' : 'border border-white/20')}>
                {i < step ? <Check size={12} /> : i + 1}
              </span>
              {s}
            </button>
            {i < STEPS.length - 1 && <span className="flex-1 h-px bg-white/10 max-w-[60px]" />}
          </React.Fragment>
        ))}
        <span className="ml-auto text-xs text-white/40">for <b className="text-white/70">{activePlayer}</b></span>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-5">
        {step === 0 && (
          <div className="flex flex-col gap-4">
            <div className="flex items-start gap-4">
              <div className="flex-1">
                <h3 className="font-serif text-lg text-gold-300">Pick your swings</h3>
                <p className="text-sm text-white/55">Up to {MAX_ANY} swings (Quick takes 2). Both camera angles of one swing count as one.</p>
              </div>
              <button
                onClick={() => onOpenSite(howToRecord)}
                className="shrink-0 flex items-center gap-2 px-3 py-2 rounded-xl border border-gold-500/30 text-xs text-gold-300 hover:bg-gold-500/10"
              >
                <Camera size={14} /> How to record
              </button>
            </div>
            <SwingPicker player={activePlayer} picked={picked} onChange={setPicked} max={MAX_ANY} />
          </div>
        )}

        {step === 1 && (
          <div className="flex flex-col gap-4">
            <div>
              <h3 className="font-serif text-lg text-gold-300">Pick your lesson</h3>
              <p className="text-sm text-white/55">How long a video you get back, and how fast.</p>
            </div>
            {tiersError && (
              <div className="p-4 rounded-xl bg-red-500/10 border border-red-400/20 text-sm text-red-200 flex items-center gap-3">
                {tiersError}
                <button onClick={() => void loadTiers()} className="ml-auto text-xs underline">Try again</button>
              </div>
            )}
            <div className="grid grid-cols-3 gap-4 pt-2">
              {tiers.map((t) => {
                const tooMany = picked.length > t.swings
                return (
                  <TierCard key={t.id} t={t} selected={tierId === t.id} disabled={tooMany}
                    why={tooMany ? `Takes up to ${t.swings} swings: you picked ${picked.length}` : undefined}
                    onPick={() => setTierId(t.id)} />
                )
              })}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="grid grid-cols-[1fr_300px] gap-6 max-w-4xl">
            <div className="flex flex-col gap-4">
              <h3 className="font-serif text-lg text-gold-300">Tell your coach about your game</h3>
              <label className="flex flex-col gap-1.5 max-w-[200px]">
                <span className="text-xs text-white/60">Handicap index</span>
                <input value={handicap} onChange={(e) => setHandicap(e.target.value)} placeholder="e.g. 12.4 or +1.2"
                  className="px-3 py-2 rounded-lg bg-forest-950 border border-white/10 text-sm text-white focus:border-gold-500/60 outline-none" />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-xs text-white/60">Goals for this lesson <span className="text-gold-500">*</span></span>
                <textarea value={goals} onChange={(e) => setGoals(e.target.value)} rows={4} maxLength={2000}
                  placeholder="What do you want out of this lesson? e.g. Stop the slice off the tee, more distance with irons…"
                  className="px-3 py-2 rounded-lg bg-forest-950 border border-white/10 text-sm text-white focus:border-gold-500/60 outline-none resize-y" />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-xs text-white/60">Anything else? <span className="text-white/30">(optional)</span></span>
                <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={2000}
                  placeholder="Injuries, what you've tried, what your coach should know…"
                  className="px-3 py-2 rounded-lg bg-forest-950 border border-white/10 text-sm text-white focus:border-gold-500/60 outline-none resize-y" />
              </label>
            </div>
            <aside className="self-start p-4 rounded-2xl bg-forest-850 border border-gold-500/20 flex flex-col gap-2">
              <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.08em] font-semibold text-gold-500"><Trophy size={13} /> Sent with your lesson</div>
              {snapshot ? (
                <>
                  <p className="text-sm text-white/80">
                    Your Scorecard: rating <b className="text-gold-300">{snapshot.rating.overall ?? '—'}</b> · {snapshot.shots} shots · {Object.keys(snapshot.clubData).length} clubs
                  </p>
                  <p className="text-xs text-white/45 leading-relaxed">Your coach sees your usual numbers per club and your session history, so you don’t need to describe your misses.</p>
                </>
              ) : (
                <p className="text-xs text-white/45 leading-relaxed">No Scorecard shots yet, that’s fine. Hit a few with a launch monitor next time and your coach gets your numbers too.</p>
              )}
            </aside>
          </div>
        )}

        {step === 3 && tier && (
          <div className="grid grid-cols-[1fr_320px] gap-6 max-w-4xl">
            <div className="flex flex-col gap-4">
              <h3 className="font-serif text-lg text-gold-300">Can your lesson be posted?</h3>
              <div className="grid grid-cols-2 gap-3">
                {([[true, 'Public is OK', 'Your coach may share the analysis on sendaswing.com and social media to help other golfers learn.', <Eye key="e" size={18} />],
                  [false, 'Keep it private', 'Only you see the video: in the app and in your private folder on sendaswing.com.', <EyeOff key="o" size={18} />]] as const).map(([v, title, text, icon]) => (
                  <button key={String(v)} onClick={() => setIsPublic(v)}
                    className={cn('p-4 rounded-2xl border text-left flex flex-col gap-1.5 bg-forest-850',
                      isPublic === v ? 'border-gold-500 ring-2 ring-gold-500/40' : 'border-white/[0.08] hover:border-white/25')}>
                    <span className="flex items-center gap-2 text-sm font-semibold text-white">{icon}{title}</span>
                    <span className="text-xs text-white/55 leading-relaxed">{text}</span>
                  </button>
                ))}
              </div>
              {missingAngle && (
                <p className="text-xs text-amber-200/80">Tip: none of these swings has a camera angle. Face-on and down-the-line make the best lessons (How to record).</p>
              )}
              {!payments && <p className="text-sm text-amber-200">Lessons can’t take payment yet. Try again later.</p>}
              {error && <p className="text-sm text-red-300">{error}</p>}
            </div>
            <aside className="self-start p-5 rounded-2xl bg-forest-850 border border-gold-500/25 flex flex-col gap-3">
              <span className="text-[11px] uppercase tracking-[0.08em] font-semibold text-gold-500">Your order</span>
              <div className="flex items-baseline justify-between">
                <span className="font-serif text-lg text-gold-300">{tier.name} lesson</span>
                <span className="text-2xl font-semibold text-white">{dollars(tier.price)}</span>
              </div>
              <ul className="text-xs text-white/60 flex flex-col gap-1">
                <li>{picked.length} swing{picked.length === 1 ? '' : 's'} · {swingsToFiles(picked).length} video{swingsToFiles(picked).length === 1 ? '' : 's'}</li>
                <li>{tier.features[0]}</li>
                <li>{isPublic === null ? 'Pick public or private' : isPublic ? 'Public posting OK' : 'Private'}</li>
              </ul>
              <button
                onClick={() => void submit()}
                disabled={!canNext || !!busy}
                className="mt-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-accent-500 text-black text-sm font-bold hover:bg-accent-400 disabled:opacity-40"
              >
                {busy ? <Loader2 size={16} className="animate-spin" /> : <CreditCard size={16} />}
                {busy ?? `Pay ${dollars(tier.price)} and send`}
              </button>
              <p className="flex items-center gap-1.5 text-[11px] text-white/40"><Lock size={11} /> Secure payment by Stripe. Your swings upload once it’s paid.</p>
            </aside>
          </div>
        )}
      </div>

      {/* Back / Next */}
      <div className="flex items-center gap-3 px-5 py-3 border-t border-white/[0.06]">
        {step > 0 && (
          <button onClick={() => setStep(step - 1)} className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm text-white/60 hover:text-white">
            <ArrowLeft size={15} /> Back
          </button>
        )}
        <span className="text-xs text-white/40">
          {step === 0 && `${picked.length} of ${MAX_ANY} picked`}
          {step === 2 && goals.trim().length < 3 && 'Add your goals to go on'}
        </span>
        {step < 3 && (
          <button
            onClick={() => setStep(step + 1)}
            disabled={!canNext}
            className="ml-auto flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gold-500 text-forest-950 text-sm font-semibold hover:bg-gold-400 disabled:opacity-40"
          >
            Next <ArrowRight size={15} />
          </button>
        )}
      </div>
    </div>
  )
}
