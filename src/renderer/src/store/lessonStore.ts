import { create } from 'zustand'
import { useUiStore } from './uiStore'

/**
 * Send a Swing lessons (SaS tab, Dec 4 2026): the golfer's lessons, the coach inbox and upload /
 * download progress, shared by the SaS tab's panes. Everything comes from main/ipc/lessons.ts.
 */

export type LessonStatus = 'checkout' | 'paid' | 'sent' | 'in_review' | 'ready' | 'cancelled'

export interface LessonFileRef { key: string; name: string; size: number; angle: string; club: string; swing: number }

export interface Lesson {
  id: string
  tier: string
  tierName: string
  price: number
  maxSwings: number
  status: LessonStatus
  created: string | null
  paidAt: string | null
  sentAt: string | null
  readyAt: string | null
  handicap: string
  goals: string
  notes: string
  public: boolean
  swingCount: number
  swings: LessonFileRef[]
  coachNote: string
  result: LessonFileRef[]
  username?: string
  email?: string
  driveFolder?: string
  scorecard?: { rating?: { overall?: number | null; provisional?: boolean }; shots?: number; clubData?: Record<string, Record<string, number>> } | null
  deviceName?: string
}

export interface LessonTier {
  id: string
  name: string
  price: number
  swings: number
  popular: boolean
  blurb: string
  features: string[]
}

export interface LessonProgress {
  file?: string
  index?: number
  count?: number
  sent: number
  total: number
  receiving?: boolean
  done?: boolean
  failed?: boolean
  error?: string
}

/** One swing the golfer picked: every angle's file, numbered in order. */
export interface PickedFile { path: string; angle: string; club: string; swing: number }

const api = (): any => (window as any).electronAPI?.lessons

interface LessonStore {
  tiers: LessonTier[]
  payments: boolean
  howToRecord: string
  tiersError: string | null
  /** The golfer's lessons, for the account in `accountId`. */
  accountId: string | null
  lessons: Lesson[]
  coach: boolean
  /** lessonId → number of files waiting on this PC to be sent */
  pending: Record<string, number>
  /** lessonId → analysis videos saved on this PC */
  results: Record<string, string[]>
  loading: boolean
  error: string | null
  /** Coach inbox */
  inbox: Lesson[]
  fetched: Record<string, { dir: string; files: string[]; driveDir?: string }>
  driveDir: string
  inboxError: string | null
  inboxLoading: boolean
  progress: Record<string, LessonProgress>

  init: () => () => void
  loadTiers: () => Promise<void>
  load: (accountId: string | null) => Promise<void>
  loadInbox: (accountId: string) => Promise<void>
  upsertLesson: (l: Lesson) => void
  upsertInbox: (l: Lesson) => void
}

export const useLessonStore = create<LessonStore>()((set, get) => ({
  tiers: [],
  payments: true,
  howToRecord: 'https://sendaswing.com/how-to-record/',
  tiersError: null,
  accountId: null,
  lessons: [],
  coach: false,
  pending: {},
  results: {},
  loading: false,
  error: null,
  inbox: [],
  fetched: {},
  driveDir: '',
  inboxError: null,
  inboxLoading: false,
  progress: {},

  init: () => api()?.onProgress?.((p: LessonProgress & { lessonId: string }) => {
    set((s) => ({ progress: { ...s.progress, [p.lessonId]: { ...s.progress[p.lessonId], ...p } } }))
  }) ?? (() => {}),

  loadTiers: async () => {
    const r = await api()?.tiers?.().catch(() => null)
    if (r?.ok) set({ tiers: r.tiers as LessonTier[], payments: !!r.payments, howToRecord: r.howToRecord || get().howToRecord, tiersError: null })
    else set({ tiersError: r?.error ?? 'Can’t load the lessons right now.' })
  },

  load: async (accountId) => {
    if (!accountId) { set({ accountId: null, lessons: [], coach: false, pending: {}, results: {}, error: null }); return }
    if (get().accountId !== accountId) set({ accountId, lessons: [], coach: false })
    set({ loading: true })
    const r = await api()?.list?.(accountId).catch(() => null)
    if (get().accountId !== accountId) return
    if (r?.ok) set({ lessons: r.lessons, coach: !!r.coach, pending: r.pending ?? {}, results: r.results ?? {}, error: null, loading: false })
    else set({ error: r?.error ?? 'Can’t load your lessons.', loading: false })
  },

  loadInbox: async (accountId) => {
    set({ inboxLoading: true })
    const r = await api()?.coachList?.(accountId).catch(() => null)
    if (r?.ok) set({ inbox: r.lessons, fetched: r.fetched ?? {}, driveDir: r.driveDir ?? '', inboxError: null, inboxLoading: false })
    else set({ inboxError: r?.error ?? 'Can’t load the inbox.', inboxLoading: false })
  },

  upsertLesson: (l) => set((s) => ({ lessons: s.lessons.some((x) => x.id === l.id) ? s.lessons.map((x) => (x.id === l.id ? l : x)) : [l, ...s.lessons] })),
  upsertInbox: (l) => set((s) => ({ inbox: s.inbox.map((x) => (x.id === l.id ? { ...x, ...l } : x)) }))
}))

export const STATUS_LABEL: Record<LessonStatus, string> = {
  checkout: 'Waiting for payment',
  paid: 'Paid · swings not sent yet',
  sent: 'Sent · waiting for your coach',
  in_review: 'Your coach is on it',
  ready: 'Ready',
  cancelled: 'Cancelled'
}

export const dollars = (cents: number): string => `$${Math.round(cents / 100)}`

export function shortDate(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function mb(bytes: number): string {
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`
}

// ── Actions shared by Get a lesson and My lessons ──

function toast(text: string, kind: 'info' | 'error' = 'info'): void {
  useUiStore.getState().showToast(text, kind)
}

/** Send the swings of a paid lesson (the ones picked when ordering, or `files`). Runs on in main if the tab changes. */
export async function sendSwings(accountId: string, lessonId: string, files?: PickedFile[]): Promise<{ ok: boolean; needFiles?: boolean }> {
  const r = await api()?.send?.(accountId, lessonId, files).catch((e: Error) => ({ ok: false, error: e?.message ?? 'Sending failed' }))
  if (r?.ok) {
    useLessonStore.getState().upsertLesson(r.lesson)
    useLessonStore.setState((s) => { const p = { ...s.pending }; delete p[lessonId]; return { pending: p } })
    toast('Swings sent. Your coach has them.')
    return { ok: true }
  }
  if (r?.error && r.error !== 'Already sending.') toast(r.error, 'error')
  return { ok: false, needFiles: !!r?.needFiles }
}

/** Show the payment window; once paid, send the swings. */
export async function payLesson(accountId: string, lessonId: string, checkoutUrl?: string | null): Promise<Lesson | null> {
  const r = await api()?.pay?.(accountId, lessonId, checkoutUrl ?? null).catch(() => null)
  if (!r?.ok) { toast(r?.error ?? 'The payment window couldn’t open.', 'error'); return null }
  const lesson = r.lesson as Lesson
  useLessonStore.getState().upsertLesson(lesson)
  if (lesson.status === 'paid') void sendSwings(accountId, lessonId)
  return lesson
}
