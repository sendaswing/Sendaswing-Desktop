import React from 'react'
import { Flag, MonitorPlay, PictureInPicture2 } from 'lucide-react'
import { cn } from '../../lib/utils/cn'
import { ArtIcon } from '../common/ArtIcon'
import {
  navHome, navCapture, navAnalyze, navLibrary, navScorecard, navSas, navProfile, navSettings
} from '../common/artIcons'
import { useUiStore } from '../../store/uiStore'
import { toggleStreamWindow } from '../stream/streamWindow'
import { toggleMiniWindow } from '../scorecard/mini/miniWindow'

export type AppRoute = 'home' | 'profile' | 'capture' | 'analyze' | 'library' | 'scorecard' | 'sim' | 'sas' | 'settings'

interface SidebarProps {
  route: AppRoute
  onNavigate: (route: AppRoute) => void
}

// Icons: the SendASwing art nav set (#6), drawn inverse (solid disc, drawing cut out) — Nov 30 2026
const NAV_ITEMS: Array<{ route: AppRoute; icon: string | null; label: string }> = [
  { route: 'home', icon: navHome, label: 'Home' },
  { route: 'capture', icon: navCapture, label: 'Capture' },
  { route: 'analyze', icon: navAnalyze, label: 'Analyze' },
  { route: 'library', icon: navLibrary, label: 'Library' },
  // Shot scoring (components/scorecard/ScorecardView.tsx)
  { route: 'scorecard', icon: navScorecard, label: 'Scorecard' },
  // 2D course simulator, placeholder until the web port lands (components/sim/SimView.tsx, v1.0.1).
  // No art icon yet: drawn like the Stream button (solid disc, symbol cut out)
  { route: 'sim', icon: null, label: 'Sim' },
  // sendaswing.com inside the app (components/sas/SasView.tsx)
  { route: 'sas', icon: navSas, label: 'SaS' },
  // Player profiles: list + inline editing (components/profile/ProfileView.tsx)
  { route: 'profile', icon: navProfile, label: 'Profile' },
  { route: 'settings', icon: navSettings, label: 'Settings' }
]

export function Sidebar({ route, onNavigate }: SidebarProps) {
  const streamOpen = useUiStore((s) => s.streamWindowOpen)
  const miniOpen = useUiStore((s) => s.miniWindowOpen)

  return (
    <aside className="w-16 shrink-0 flex flex-col items-center py-4 gap-2 bg-surface-800 border-r border-white/5">
      {NAV_ITEMS.map(({ route: r, icon, label }) => (
        <button
          key={r}
          onClick={() => onNavigate(r)}
          title={label}
          aria-current={route === r ? 'page' : undefined}
          className={cn(
            'w-12 h-[52px] flex flex-col items-center justify-center rounded-lg gap-1 transition-colors',
            route === r
              ? 'bg-gold-500/10 text-gold-500'
              : 'text-white/35 hover:text-white/75 hover:bg-white/5'
          )}
        >
          {icon ? (
            <ArtIcon src={icon} size={26} />
          ) : (
            <span className="w-[26px] h-[26px] rounded-full bg-current flex items-center justify-center">
              <Flag size={14} strokeWidth={2.5} className="text-surface-800" />
            </span>
          )}
          <span className={cn('text-[9px] font-medium tracking-wide', route === r ? 'text-gold-300' : '')}>{label}</span>
        </button>
      ))}

      <div className="flex-1" />

      {/* Scorecard mini window: a small box that stays on top of the sim (Dec 3 2026) */}
      <button
        onClick={toggleMiniWindow}
        title={miniOpen ? 'Close the Scorecard mini window' : 'Scorecard mini window: stays on top of the sim, drag it to any screen'}
        className={cn(
          'w-12 h-[52px] flex flex-col items-center justify-center rounded-lg gap-1 transition-colors',
          miniOpen
            ? 'bg-gold-500/10 text-gold-500'
            : 'text-white/35 hover:text-white/75 hover:bg-white/5'
        )}
      >
        <span className="w-[26px] h-[26px] rounded-full bg-current flex items-center justify-center">
          <PictureInPicture2 size={14} strokeWidth={2.5} className="text-surface-800" />
        </span>
        <span className={cn('text-[9px] font-medium tracking-wide', miniOpen ? 'text-gold-300' : '')}>Mini</span>
      </button>

      {/* OBS stream window: live cameras on Capture, synced replay on Analyze */}
      <button
        onClick={toggleStreamWindow}
        title={streamOpen ? 'Close the stream window' : 'Open the stream window (for OBS Window Capture)'}
        className={cn(
          'w-12 h-[52px] flex flex-col items-center justify-center rounded-lg gap-1 transition-colors',
          streamOpen
            ? 'bg-red-500/15 text-red-400'
            : 'text-white/35 hover:text-white/75 hover:bg-white/5'
        )}
      >
        {/* Same solid-disc look as the art icons: the symbol is cut out in the sidebar colour */}
        <span className="w-[26px] h-[26px] rounded-full bg-current flex items-center justify-center">
          <MonitorPlay size={14} strokeWidth={2.5} className="text-surface-800" />
        </span>
        <span className="text-[9px] font-medium tracking-wide">Stream</span>
      </button>
    </aside>
  )
}
