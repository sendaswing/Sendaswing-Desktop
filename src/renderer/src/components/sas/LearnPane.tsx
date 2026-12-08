import React from 'react'
import { BookOpen, Camera, ChevronRight, Film, Globe, Play, Trophy } from 'lucide-react'
import { useLessonStore, shortDate } from '../../store/lessonStore'
import { usePlayerStore } from '../../store/playerStore'
import { useUiStore } from '../../store/uiStore'
import { useSettingsStore } from '../../store/settingsStore'
import { openVideoInAnalyze } from './MyLessons'

/**
 * Learn: the start of the "video learning hub" (Brendan, Dec 4 2026). How to record, the tour swing
 * library (Library → Pro Library), the golfer's own returned lessons, and the member page.
 */

function Tile({ icon, title, text, onClick }: { icon: React.ReactNode; title: string; text: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="group flex items-start gap-3 p-4 rounded-2xl bg-forest-850 border border-white/[0.07] hover:border-gold-500/40 text-left transition-colors">
      <span className="w-10 h-10 rounded-xl bg-gold-500/15 text-gold-400 flex items-center justify-center shrink-0">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-serif text-base text-gold-300">{title}</span>
        <span className="block text-xs text-white/55 leading-relaxed mt-0.5">{text}</span>
      </span>
      <ChevronRight size={16} className="text-white/25 group-hover:text-gold-400 mt-1" />
    </button>
  )
}

export function LearnPane({ onOpenSite, onShowLessons }: { onOpenSite: (url?: string) => void; onShowLessons: () => void }) {
  const howToRecord = useLessonStore((s) => s.howToRecord)
  const lessons = useLessonStore((s) => s.lessons)
  const results = useLessonStore((s) => s.results)
  const activePlayer = usePlayerStore((s) => s.activePlayer)
  const ready = lessons.filter((l) => l.status === 'ready')
  const site = howToRecord.replace(/\/how-to-record\/?$/, '')

  return (
    <div className="h-full overflow-y-auto pr-1">
      <div className="max-w-4xl flex flex-col gap-5">
        <div className="grid grid-cols-2 gap-3">
          <Tile icon={<Camera size={18} />} title="How to record" text="Face-on and down-the-line: where to put the camera so your lesson shows everything." onClick={() => onOpenSite(howToRecord)} />
          <Tile icon={<Film size={18} />} title="Tour swing library" text="150+ tour swings, face-on and down-the-line. Download one and compare it with yours."
            onClick={() => { useSettingsStore.getState().setLibrarySource('pro'); useUiStore.getState().setRoute('library') }} />
          <Tile icon={<Globe size={18} />} title="Your member page" text="Your private folder, Scorecard summary and everything you've sent, on sendaswing.com." onClick={() => onOpenSite(`${site}/user/`)} />
          <Tile icon={<BookOpen size={18} />} title="Swing library on the site" text="Watch the tour swings in your browser, no download." onClick={() => onOpenSite(`${site}/swing-library/`)} />
        </div>

        <section className="flex flex-col gap-2">
          <h3 className="flex items-center gap-2 text-[11px] uppercase tracking-[0.08em] font-semibold text-gold-500"><Trophy size={12} /> Your lessons</h3>
          {!ready.length ? (
            <p className="text-sm text-white/45">Lessons your coach sends back collect here.</p>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {ready.map((l) => (
                <button key={l.id}
                  onClick={() => (results[l.id]?.[0] ? openVideoInAnalyze(results[l.id][0], activePlayer ?? null) : onShowLessons())}
                  className="flex items-center gap-3 p-3 rounded-xl bg-forest-850 border border-white/[0.07] hover:border-gold-500/40 text-left">
                  <Play size={16} className="text-gold-400 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-white/85">{l.tierName} lesson · {shortDate(l.readyAt)}</span>
                    <span className="block text-xs text-white/45 truncate">{l.goals}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
