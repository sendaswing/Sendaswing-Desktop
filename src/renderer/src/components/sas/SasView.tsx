import React, { useEffect, useState } from 'react'
import { Globe, GraduationCap, Inbox, Send, Video } from 'lucide-react'
import { PageHeader } from '../common/PageHeader'
import { cn } from '../../lib/utils/cn'
import { usePlayerStore } from '../../store/playerStore'
import { useLessonStore } from '../../store/lessonStore'
import { useUiStore } from '../../store/uiStore'
import { SiteView, SENDASWING_HOME } from './SiteView'
import { GetLesson } from './GetLesson'
import { MyLessons } from './MyLessons'
import { CoachInbox } from './CoachInbox'
import { LearnPane } from './LearnPane'
import { NeedAccount } from './NeedAccount'

/**
 * SaS tab (rebuilt Dec 4 2026, Brendan): Send a Swing online lessons, native in the app.
 *
 *  Get a lesson  pick swings from the Swing Database → Quick / Pro / Elite → your game (handicap,
 *                goals, notes; the Scorecard snapshot replaces the old "type of miss" boxes) →
 *                public or private, pay (Stripe in a small window) → swings go up in the background
 *  My lessons    every order with its status; Ready = the analysis video plays in Analyze
 *  Learn         How to record, the tour swing library, your returned lessons
 *  Coach inbox   only for the coach's account: download swings (Swing Database + the golfer's Drive
 *                folder), open them in Analyze, send the analysis back
 *  Website       sendaswing.com in a locked-down webview (the old SaS tab, SiteView.tsx)
 *
 * Main side: main/ipc/lessons.ts; site side: wordpress/sas-connect/lessons.php; videos go through
 * the relay (relay/worker.js /l/). AppShell keeps this view mounted, so the website keeps its page.
 */

export type SasPane = 'order' | 'lessons' | 'learn' | 'coach' | 'site'

/**
 * v1.0.2 (Dec 8 2026, Brendan): the SaS tab shows the sendaswing.com website only, like Beta 1,
 * until the other areas are tested. The lessons code below stays as it is; set this to true to
 * bring Get a lesson / My lessons / Learn / Coach inbox back. While false the lessons store never
 * starts, so nothing talks to the lesson endpoints.
 */
const LESSONS_IN_APP = false

export function SasView() {
  if (!LESSONS_IN_APP) {
    return (
      <div className="h-full p-4 bg-surface-900 min-h-0">
        <div className="h-full rounded-2xl overflow-hidden border border-white/[0.06]">
          <SiteView />
        </div>
      </div>
    )
  }
  return <SasLessonsView />
}

const REFRESH_MS = 60_000

function SasLessonsView() {
  const [pane, setPane] = useState<SasPane>('order')
  const [site, setSite] = useState<{ url: string; n: number } | null>(null)
  const activePlayer = usePlayerStore((s) => s.activePlayer)
  const profile = usePlayerStore((s) => s.byName(activePlayer ?? null))
  const accountId = profile?.onlineAccountId || null
  const route = useUiStore((s) => s.route)
  const visible = route === 'sas'
  const { coach, lessons, init, loadTiers, load } = useLessonStore()

  useEffect(() => init(), [init])
  useEffect(() => { void loadTiers() }, [loadTiers])
  useEffect(() => { if (visible) void load(accountId) }, [accountId, visible, load])
  // While something is moving (payment, waiting for the coach), look again every minute
  const moving = lessons.some((l) => l.status === 'checkout' || l.status === 'sent' || l.status === 'in_review')
  useEffect(() => {
    if (!visible || !accountId || !moving) return
    const t = setInterval(() => { void load(accountId) }, REFRESH_MS)
    return () => clearInterval(t)
  }, [visible, accountId, moving, load])
  useEffect(() => { if (pane === 'coach' && !coach) setPane('order') }, [coach, pane])

  const openSite = (url: string = SENDASWING_HOME): void => {
    setSite((s) => ({ url, n: (s?.n ?? 0) + 1 }))
    setPane('site')
  }

  const ready = lessons.filter((l) => l.status === 'ready').length
  const tabs: Array<{ id: SasPane; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'order', label: 'Get a lesson', icon: <Send size={14} /> },
    { id: 'lessons', label: 'My lessons', icon: <Video size={14} />, badge: ready || undefined },
    { id: 'learn', label: 'Learn', icon: <GraduationCap size={14} /> },
    ...(coach ? [{ id: 'coach' as SasPane, label: 'Coach inbox', icon: <Inbox size={14} /> }] : []),
    { id: 'site', label: 'Website', icon: <Globe size={14} /> }
  ]

  const needsAccount = (pane === 'order' || pane === 'lessons' || pane === 'coach') && !accountId

  return (
    <div className="h-full flex flex-col gap-3 p-4 bg-surface-900 min-h-0">
      <PageHeader
        kicker="Send a Swing"
        title="Online lessons"
        sub="Send your swings, get a video lesson back from your coach"
        right={
          <nav className="flex items-center gap-1 p-1 rounded-xl bg-forest-950/80 border border-white/[0.06]">
            {tabs.map((t) => (
              <button
                key={t.id}
                onClick={() => (t.id === 'site' && !site ? openSite() : setPane(t.id))}
                className={cn(
                  'relative flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors',
                  pane === t.id ? 'bg-gold-500 text-forest-950' : 'text-white/60 hover:text-white hover:bg-white/5'
                )}
              >
                {t.icon}
                {t.label}
                {t.badge ? <span className="ml-0.5 min-w-[16px] h-4 px-1 rounded-full bg-accent-500 text-black text-[10px] leading-4 text-center">{t.badge}</span> : null}
              </button>
            ))}
          </nav>
        }
      />

      <div className="relative flex-1 min-h-0">
        {needsAccount ? (
          <NeedAccount />
        ) : (
          <>
            {pane === 'order' && <GetLesson onDone={() => setPane('lessons')} onOpenSite={openSite} />}
            {pane === 'lessons' && <MyLessons onOrder={() => setPane('order')} />}
            {pane === 'coach' && coach && <CoachInbox />}
          </>
        )}
        {pane === 'learn' && <LearnPane onOpenSite={openSite} onShowLessons={() => setPane('lessons')} />}
        {site && (
          <div className={cn('absolute inset-0 rounded-2xl overflow-hidden border border-white/[0.06]', pane === 'site' ? 'visible' : 'invisible pointer-events-none')}>
            <SiteView open={site} />
          </div>
        )}
      </div>
    </div>
  )
}
