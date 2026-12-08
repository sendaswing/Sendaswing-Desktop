import React, { useState } from 'react'
import { CreditCard, FolderOpen, Loader2, Play, RefreshCw, Send, Upload, X } from 'lucide-react'
import { cn } from '../../lib/utils/cn'
import { usePlayerStore } from '../../store/playerStore'
import { dollars, mb, payLesson, sendSwings, shortDate, STATUS_LABEL, useLessonStore, type Lesson } from '../../store/lessonStore'
import { openClips } from '../../lib/home/openSwing'
import { toClip } from '../../lib/home/swings'
import { useUiStore } from '../../store/uiStore'
import { SwingPicker, swingsToFiles } from './SwingPicker'
import type { Swing } from '../../lib/home/swings'

/**
 * My lessons: every order with where it stands. Paid but not sent (app closed, no internet) →
 * Send swings. Ready → Watch (saved into <Swing Database>/Lessons/<golfer>/… and opened in Analyze).
 */

const api = (): any => (window as any).electronAPI?.lessons

const STATUS_STYLE: Record<string, string> = {
  checkout: 'bg-amber-500/15 text-amber-200',
  paid: 'bg-amber-500/15 text-amber-200',
  sent: 'bg-white/10 text-white/70',
  in_review: 'bg-sky-500/15 text-sky-200',
  ready: 'bg-accent-500/20 text-accent-400',
  cancelled: 'bg-white/5 text-white/40'
}

export function openVideoInAnalyze(path: string, player: string | null): void {
  const name = path.split(/[\\/]/).pop() ?? path
  openClips(toClip({ name, filePath: path, relDir: [], mtimeMs: Date.now() }, '', player), null)
}

function Progress({ lessonId }: { lessonId: string }) {
  const p = useLessonStore((s) => s.progress[lessonId])
  if (!p || p.done || p.failed || !p.total) return null
  const pct = Math.min(100, Math.round((p.sent / p.total) * 100))
  return (
    <div className="mt-3">
      <div className="flex justify-between text-[11px] text-white/50 mb-1">
        <span>{p.receiving ? 'Downloading' : 'Sending'}{p.count ? ` ${(p.index ?? 0) + 1} of ${p.count}` : ''}…</span>
        <span>{mb(p.sent)} of {mb(p.total)} · {pct}%</span>
      </div>
      <div className="h-1.5 rounded-full bg-white/10 overflow-hidden"><div className="h-full bg-gold-500 transition-all" style={{ width: `${pct}%` }} /></div>
    </div>
  )
}

function RepickDialog({ lesson, player, accountId, onClose }: { lesson: Lesson; player: string; accountId: string; onClose: () => void }) {
  const [picked, setPicked] = useState<Swing[]>([])
  const [busy, setBusy] = useState(false)
  const send = async (): Promise<void> => {
    setBusy(true)
    const r = await sendSwings(accountId, lesson.id, swingsToFiles(picked))
    setBusy(false)
    if (r.ok) onClose()
  }
  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-8" onClick={onClose}>
      <div className="w-full max-w-3xl max-h-full flex flex-col rounded-2xl bg-forest-900 border border-gold-500/25" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center px-5 py-3 border-b border-white/[0.06]">
          <h3 className="font-serif text-lg text-gold-300">Pick the swings for lesson #{lesson.id}</h3>
          <button onClick={onClose} className="ml-auto p-1 text-white/50 hover:text-white"><X size={16} /></button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto p-5">
          <SwingPicker player={player} picked={picked} onChange={setPicked} max={lesson.maxSwings} />
        </div>
        <div className="flex items-center px-5 py-3 border-t border-white/[0.06]">
          <span className="text-xs text-white/40">{picked.length} of {lesson.maxSwings} picked</span>
          <button onClick={() => void send()} disabled={!picked.length || busy}
            className="ml-auto flex items-center gap-2 px-4 py-2 rounded-xl bg-accent-500 text-black text-sm font-bold disabled:opacity-40">
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} Send swings
          </button>
        </div>
      </div>
    </div>
  )
}

function LessonCard({ l, accountId, player }: { l: Lesson; accountId: string; player: string }) {
  const pending = useLessonStore((s) => s.pending[l.id] ?? 0)
  const saved = useLessonStore((s) => s.results[l.id])
  const sending = useLessonStore((s) => { const p = s.progress[l.id]; return !!p && !p.done && !p.failed && !p.receiving })
  const [busy, setBusy] = useState<string | null>(null)
  const [repick, setRepick] = useState(false)

  const watch = async (): Promise<void> => {
    let files = saved
    if (!files?.length) {
      setBusy('watch')
      const r = await api()?.getResult?.(accountId, l, player).catch(() => null)
      setBusy(null)
      if (!r?.ok) { useUiStore.getState().showToast(r?.error ?? 'Couldn’t download the video.', 'error'); return }
      files = r.files as string[]
      useLessonStore.setState((s) => ({ results: { ...s.results, [l.id]: files! } }))
    }
    if (files?.[0]) openVideoInAnalyze(files[0], player)
  }

  const pay = async (): Promise<void> => { setBusy('pay'); await payLesson(accountId, l.id); setBusy(null) }
  const cancel = async (): Promise<void> => {
    setBusy('cancel')
    const r = await api()?.cancel?.(accountId, l.id).catch(() => null)
    setBusy(null)
    if (r?.ok) useLessonStore.setState((s) => ({ lessons: s.lessons.filter((x) => x.id !== l.id) }))
  }
  const send = async (): Promise<void> => {
    setBusy('send')
    const r = await sendSwings(accountId, l.id)
    setBusy(null)
    if (r.needFiles) setRepick(true)
  }

  return (
    <article className={cn('p-4 rounded-2xl border bg-forest-850', l.status === 'ready' ? 'border-gold-500/40' : 'border-white/[0.07]')}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-serif text-lg text-gold-300">{l.tierName} lesson</span>
            <span className="text-sm text-white/50">{dollars(l.price)}</span>
            <span className={cn('px-2 py-0.5 rounded text-[11px] font-semibold', STATUS_STYLE[l.status])}>{STATUS_LABEL[l.status]}</span>
            {!l.public && <span className="px-2 py-0.5 rounded text-[10px] bg-white/5 text-white/45">Private</span>}
          </div>
          <p className="text-xs text-white/40 mt-0.5">
            #{l.id} · ordered {shortDate(l.created)}
            {l.sentAt && ` · sent ${shortDate(l.sentAt)}`}
            {l.readyAt && ` · ready ${shortDate(l.readyAt)}`}
            {(l.swings.length || l.swingCount) ? ` · ${l.swings.length ? new Set(l.swings.map((f) => f.swing)).size : l.swingCount} swing(s)` : ''}
          </p>
          {l.goals && <p className="text-sm text-white/70 mt-2 line-clamp-2">{l.goals}</p>}
          {l.status === 'ready' && l.coachNote && (
            <div className="mt-3 p-3 rounded-xl bg-gold-500/[0.07] border border-gold-500/20">
              <span className="text-[10px] uppercase tracking-[0.08em] font-semibold text-gold-500">From your coach</span>
              <p className="text-sm text-white/80 whitespace-pre-wrap mt-1">{l.coachNote}</p>
            </div>
          )}
        </div>

        <div className="flex flex-col items-end gap-2 shrink-0">
          {l.status === 'checkout' && (
            <>
              <button onClick={() => void pay()} disabled={!!busy} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-accent-500 text-black text-sm font-bold disabled:opacity-50">
                {busy === 'pay' ? <Loader2 size={15} className="animate-spin" /> : <CreditCard size={15} />} Pay {dollars(l.price)}
              </button>
              <button onClick={() => void cancel()} disabled={!!busy} className="text-xs text-white/40 hover:text-white/70">Cancel order</button>
            </>
          )}
          {l.status === 'paid' && !sending && (
            pending > 0
              ? <button onClick={() => void send()} disabled={!!busy} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-accent-500 text-black text-sm font-bold disabled:opacity-50">
                  {busy === 'send' ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />} Send swings
                </button>
              : <button onClick={() => setRepick(true)} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-accent-500 text-black text-sm font-bold">
                  <Upload size={15} /> Pick swings
                </button>
          )}
          {l.status === 'ready' && (
            <>
              <button onClick={() => void watch()} disabled={!!busy} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gold-500 text-forest-950 text-sm font-bold disabled:opacity-50">
                {busy === 'watch' ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />} Watch
              </button>
              {saved?.[0] && (
                <button onClick={() => void api()?.showFile?.(saved[0])} className="flex items-center gap-1.5 text-xs text-white/45 hover:text-white/75">
                  <FolderOpen size={13} /> Show in folder
                </button>
              )}
            </>
          )}
        </div>
      </div>
      <Progress lessonId={l.id} />
      {repick && <RepickDialog lesson={l} player={player} accountId={accountId} onClose={() => setRepick(false)} />}
    </article>
  )
}

export function MyLessons({ onOrder }: { onOrder: () => void }) {
  const activePlayer = usePlayerStore((s) => s.activePlayer) ?? ''
  const accountId = usePlayerStore((s) => s.byName(activePlayer)?.onlineAccountId) ?? ''
  const { lessons, loading, error, load } = useLessonStore()

  return (
    <div className="h-full overflow-y-auto pr-1">
      <div className="max-w-4xl flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <h3 className="font-serif text-lg text-gold-300">{activePlayer}’s lessons</h3>
          <button onClick={() => void load(accountId)} className="ml-auto flex items-center gap-1.5 text-xs text-white/50 hover:text-white">
            <RefreshCw size={13} className={cn(loading && 'animate-spin')} /> Refresh
          </button>
        </div>
        {error && <p className="text-sm text-red-300">{error}</p>}
        {!loading && !lessons.length && !error && (
          <div className="p-8 rounded-2xl border border-dashed border-white/10 text-center flex flex-col items-center gap-3">
            <p className="text-sm text-white/55">No lessons yet. Send a few swings and get a video lesson back.</p>
            <button onClick={onOrder} className="px-4 py-2 rounded-xl bg-gold-500 text-forest-950 text-sm font-semibold">Get a lesson</button>
          </div>
        )}
        {lessons.map((l) => <LessonCard key={l.id} l={l} accountId={accountId} player={activePlayer} />)}
      </div>
    </div>
  )
}
