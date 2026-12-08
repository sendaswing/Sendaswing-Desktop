import React, { useEffect, useMemo, useState } from 'react'
import { Check, Download, Eye, EyeOff, FileVideo, FolderOpen, HardDrive, Loader2, Play, RefreshCw, Send, Trophy } from 'lucide-react'
import { cn } from '../../lib/utils/cn'
import { usePlayerStore } from '../../store/playerStore'
import { dollars, mb, shortDate, useLessonStore, type Lesson } from '../../store/lessonStore'
import { useUiStore } from '../../store/uiStore'
import { openClips } from '../../lib/home/openSwing'
import { toClip } from '../../lib/home/swings'
import type { CameraAngle } from '../../types/clip'
import { clubLabel } from '../../../../shared/clubs'

/**
 * Coach inbox (only for the coach's sendaswing.com account). New lessons → Download swings (into
 * <Swing Database>/Lessons/<golfer>/… and the golfer's Google Drive private folder) → Open in Analyze
 * (or V1) → record the analysis → Send back (uploads it, marks Ready, the site emails the golfer).
 */

const api = (): any => (window as any).electronAPI?.lessons

const GROUPS: Array<{ title: string; match: (l: Lesson) => boolean }> = [
  { title: 'New', match: (l) => l.status === 'sent' || l.status === 'paid' },
  { title: 'In review', match: (l) => l.status === 'in_review' },
  { title: 'Sent back', match: (l) => l.status === 'ready' }
]

/** Open the swings of a downloaded lesson: "Swing 1 - FO - 7i.mp4" + "Swing 1 - DL - 7i.mp4" side by side. */
function openLessonSwing(files: string[], swing: number, golfer: string): void {
  const mine = files
    .map((p) => ({ p, name: p.split(/[\\/]/).pop() ?? p }))
    .map((f) => ({ ...f, m: f.name.match(/^Swing (\d+)(?: - (FO|DL|Other))?/i) }))
    .filter((f) => f.m && Number(f.m[1]) === swing)
  if (!mine.length) return
  const clip = (f: { p: string; name: string; m: RegExpMatchArray | null }) =>
    toClip({ name: f.name, filePath: f.p, relDir: [], mtimeMs: Date.now() }, ((f.m?.[2] ?? '').toUpperCase().replace('OTHER', 'Other') as CameraAngle), golfer || null)
  const fo = mine.find((f) => f.m?.[2]?.toUpperCase() === 'FO') ?? mine[0]
  const other = mine.find((f) => f !== fo)
  openClips(clip(fo), other ? clip(other) : null)
}

function InboxCard({ l, accountId }: { l: Lesson; accountId: string }) {
  const fetched = useLessonStore((s) => s.fetched[l.id])
  const progress = useLessonStore((s) => s.progress[l.id])
  const [busy, setBusy] = useState<string | null>(null)
  const [video, setVideo] = useState<string>('')
  const [note, setNote] = useState(l.coachNote)
  const [open, setOpen] = useState(l.status !== 'ready')
  const swingNos = useMemo(() => [...new Set(l.swings.map((f) => f.swing))].sort((a, b) => a - b), [l.swings])
  const toast = useUiStore.getState().showToast

  const download = async (): Promise<void> => {
    setBusy('fetch')
    const r = await api()?.coachFetch?.(accountId, l).catch(() => null)
    setBusy(null)
    if (!r?.ok) { toast(r?.error ?? 'Download failed', 'error'); return }
    useLessonStore.setState((s) => ({ fetched: { ...s.fetched, [l.id]: { dir: r.dir, files: r.files, driveDir: r.driveDir } } }))
    if (l.status === 'sent') useLessonStore.getState().upsertInbox({ ...l, status: 'in_review' })
    toast(r.driveDir ? 'Swings saved here and in their Drive folder' : 'Swings saved')
  }

  const sendBack = async (ready: boolean): Promise<void> => {
    setBusy(ready ? 'ready' : 'note')
    const r = await api()?.coachReturn?.(accountId, l, video, note, ready).catch(() => null)
    setBusy(null)
    if (!r?.ok) { toast(r?.error ?? 'Couldn’t send it back', 'error'); return }
    useLessonStore.getState().upsertInbox(r.lesson)
    setVideo('')
    toast(ready ? `Sent to ${l.username}. They’ve been emailed.` : 'Saved')
  }

  const card = l.scorecard
  const uploading = progress && !progress.done && !progress.failed && !!progress.total
  const pct = uploading ? Math.round((progress.sent / progress.total) * 100) : 0

  return (
    <article className={cn('rounded-2xl border bg-forest-850', l.status === 'ready' ? 'border-white/[0.06] opacity-80' : 'border-gold-500/25')}>
      <button onClick={() => setOpen(!open)} className="w-full flex items-center gap-3 px-4 py-3 text-left">
        <span className="font-semibold text-white">{l.username}</span>
        <span className="text-sm text-gold-300">{l.tierName} {dollars(l.price)}</span>
        {l.public ? <Eye size={13} className="text-white/40" /> : <EyeOff size={13} className="text-amber-300/70" />}
        <span className="text-xs text-white/40">{l.public ? 'public OK' : 'private'}</span>
        <span className="ml-auto text-xs text-white/40">
          #{l.id} · {l.status === 'paid' ? 'paid, swings not in yet' : `sent ${shortDate(l.sentAt)}`}
          {l.status === 'ready' && ` · back ${shortDate(l.readyAt)}`}
        </span>
      </button>

      {open && (
        <div className="px-4 pb-4 grid grid-cols-[1fr_300px] gap-5">
          <div className="flex flex-col gap-3 min-w-0">
            <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              <span className="text-white/40">Handicap</span><span className="text-white/85">{l.handicap || '—'}</span>
              <span className="text-white/40">Email</span><span className="text-white/85 truncate">{l.email}</span>
            </div>
            <div>
              <span className="text-[10px] uppercase tracking-[0.08em] font-semibold text-gold-500">Goals</span>
              <p className="text-sm text-white/85 whitespace-pre-wrap">{l.goals || '—'}</p>
            </div>
            {l.notes && (
              <div>
                <span className="text-[10px] uppercase tracking-[0.08em] font-semibold text-gold-500">Notes</span>
                <p className="text-sm text-white/75 whitespace-pre-wrap">{l.notes}</p>
              </div>
            )}
            {card?.clubData && Object.keys(card.clubData).length > 0 && (
              <div className="p-3 rounded-xl bg-forest-950/70 border border-white/[0.06]">
                <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.08em] font-semibold text-gold-500 mb-2">
                  <Trophy size={12} /> Scorecard · rating {card.rating?.overall ?? '—'} · {card.shots ?? 0} shots
                </div>
                <div className="grid gap-x-4 gap-y-0.5 text-xs" style={{ gridTemplateColumns: 'auto repeat(4, auto)' }}>
                  <span className="text-white/35">Club</span><span className="text-white/35">Grade</span><span className="text-white/35">Carry</span><span className="text-white/35">Ball mph</span><span className="text-white/35">Offline</span>
                  {Object.entries(card.clubData).map(([club, d]) => (
                    <React.Fragment key={club}>
                      <span className="text-white/80 font-semibold">{clubLabel(club)}</span>
                      <span className="text-white/70">{d.grade ?? '—'}</span>
                      <span className="text-white/70">{d.carry ?? '—'}</span>
                      <span className="text-white/70">{d.ballSpeed ?? '—'}</span>
                      <span className="text-white/70">{d.offline != null ? `${d.offline > 0 ? 'R' : 'L'} ${Math.abs(d.offline)}` : '—'}</span>
                    </React.Fragment>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-3">
            {/* 1. The swings */}
            <section className="p-3 rounded-xl bg-forest-950/70 border border-white/[0.06] flex flex-col gap-2">
              <span className="text-[10px] uppercase tracking-[0.08em] font-semibold text-gold-500">
                Swings · {swingNos.length} ({l.swings.length} videos, {mb(l.swings.reduce((n, f) => n + f.size, 0))})
              </span>
              {!fetched ? (
                <button onClick={() => void download()} disabled={!!busy || !l.swings.length}
                  className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-gold-500 text-forest-950 text-sm font-semibold disabled:opacity-40">
                  {busy === 'fetch' ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                  {l.swings.length ? 'Download swings' : 'Waiting for the swings'}
                </button>
              ) : (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {swingNos.map((n) => (
                      <button key={n} onClick={() => openLessonSwing(fetched.files, n, l.username ?? '')}
                        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.06] text-xs text-white/85 hover:bg-white/10">
                        <Play size={12} /> Swing {n}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-3 text-xs">
                    <button onClick={() => void api()?.openDir?.(fetched.dir)} className="flex items-center gap-1 text-white/50 hover:text-white"><FolderOpen size={12} /> Folder</button>
                    {fetched.driveDir && <button onClick={() => void api()?.openDir?.(fetched.driveDir)} className="flex items-center gap-1 text-white/50 hover:text-white"><HardDrive size={12} /> Drive folder</button>}
                  </div>
                </>
              )}
              {busy === 'fetch' && progress?.receiving && progress.total > 0 && (
                <div className="h-1 rounded-full bg-white/10 overflow-hidden"><div className="h-full bg-gold-500" style={{ width: `${Math.round((progress.sent / progress.total) * 100)}%` }} /></div>
              )}
            </section>

            {/* 2. Send the lesson back */}
            <section className="p-3 rounded-xl bg-forest-950/70 border border-white/[0.06] flex flex-col gap-2">
              <span className="text-[10px] uppercase tracking-[0.08em] font-semibold text-gold-500">Your analysis</span>
              <button onClick={async () => { const p = await api()?.coachPickVideo?.(); if (p) setVideo(p) }}
                className="flex items-center gap-2 px-3 py-2 rounded-lg border border-white/10 text-xs text-white/75 hover:border-white/25 text-left">
                <FileVideo size={14} className="shrink-0" />
                <span className="truncate">{video ? video.split(/[\\/]/).pop() : l.result.length ? `Replace video (${l.result[0].name})` : 'Choose the analysis video…'}</span>
              </button>
              <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder={l.tier === 'elite' ? 'Written notes and drills (Elite)…' : 'A short note for the golfer (optional)'}
                className="px-2.5 py-2 rounded-lg bg-forest-950 border border-white/10 text-xs text-white outline-none focus:border-gold-500/50 resize-y" />
              {uploading && (
                <div>
                  <div className="text-[11px] text-white/45 mb-1">Uploading… {pct}%</div>
                  <div className="h-1 rounded-full bg-white/10 overflow-hidden"><div className="h-full bg-accent-500" style={{ width: `${pct}%` }} /></div>
                </div>
              )}
              <div className="flex gap-2">
                <button onClick={() => void sendBack(true)} disabled={!!busy || (!video && !l.result.length)}
                  className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-accent-500 text-black text-sm font-bold disabled:opacity-40">
                  {busy === 'ready' ? <Loader2 size={14} className="animate-spin" /> : l.status === 'ready' ? <Check size={14} /> : <Send size={14} />}
                  {l.status === 'ready' ? 'Update' : 'Send to golfer'}
                </button>
                {l.status !== 'ready' && (
                  <button onClick={() => void sendBack(false)} disabled={!!busy} title="Save the note (and video) without sending yet"
                    className="px-3 py-2 rounded-lg border border-white/10 text-xs text-white/60 hover:text-white disabled:opacity-40">
                    {busy === 'note' ? <Loader2 size={13} className="animate-spin" /> : 'Save'}
                  </button>
                )}
              </div>
            </section>
          </div>
        </div>
      )}
    </article>
  )
}

export function CoachInbox() {
  const activePlayer = usePlayerStore((s) => s.activePlayer) ?? ''
  const accountId = usePlayerStore((s) => s.byName(activePlayer)?.onlineAccountId) ?? ''
  const { inbox, inboxError, inboxLoading, driveDir, loadInbox } = useLessonStore()

  useEffect(() => { if (accountId) void loadInbox(accountId) }, [accountId, loadInbox])
  useEffect(() => {
    if (!accountId) return
    const t = setInterval(() => { void loadInbox(accountId) }, 60_000)
    return () => clearInterval(t)
  }, [accountId, loadInbox])

  const setDrive = async (choose: boolean | string): Promise<void> => {
    const d = await api()?.coachDriveDir?.(choose)
    useLessonStore.setState({ driveDir: d ?? '' })
  }

  return (
    <div className="h-full overflow-y-auto pr-1">
      <div className="max-w-5xl flex flex-col gap-4">
        <div className="flex items-center gap-3 p-3 rounded-xl bg-forest-850 border border-white/[0.06]">
          <HardDrive size={16} className="text-gold-400 shrink-0" />
          <div className="min-w-0 flex-1 text-xs">
            <span className="text-white/75 font-semibold">Copy to Google Drive</span>
            <p className="text-white/45 truncate">
              {driveDir ? driveDir : 'Off. Pick your "Swing Submissions" folder (Google Drive for desktop) and each lesson also lands in the golfer’s private folder.'}
            </p>
          </div>
          <button onClick={() => void setDrive(true)} className="px-3 py-1.5 rounded-lg border border-white/10 text-xs text-white/70 hover:text-white">{driveDir ? 'Change' : 'Choose folder'}</button>
          {driveDir && <button onClick={() => void setDrive('')} className="text-xs text-white/40 hover:text-white/70">Off</button>}
          <button onClick={() => void loadInbox(accountId)} className="flex items-center gap-1.5 text-xs text-white/50 hover:text-white">
            <RefreshCw size={13} className={cn(inboxLoading && 'animate-spin')} /> Refresh
          </button>
        </div>

        {inboxError && <p className="text-sm text-red-300">{inboxError}</p>}
        {!inboxLoading && !inbox.length && !inboxError && <p className="text-sm text-white/45 p-6 text-center">No lessons yet. New orders show up here (and in your email).</p>}

        {GROUPS.map((g) => {
          const list = inbox.filter(g.match)
          if (!list.length) return null
          return (
            <section key={g.title} className="flex flex-col gap-2">
              <h3 className="text-[11px] uppercase tracking-[0.08em] font-semibold text-gold-500">{g.title} · {list.length}</h3>
              {list.map((l) => <InboxCard key={l.id} l={l} accountId={accountId} />)}
            </section>
          )
        })}
      </div>
    </div>
  )
}
