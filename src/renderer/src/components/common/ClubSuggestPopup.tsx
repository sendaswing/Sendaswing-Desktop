import { useEffect } from 'react'
import { useLaunchMonitorStore } from '../../store/launchMonitorStore'
import { useScorecardStore } from '../../store/scorecardStore'
import { clubLabel, clubName } from '../../../../shared/clubs'
import { ClubBadge } from './ClubBadge'

/**
 * "Switch to 7i?" (Dec 4 2026, Brendan). Screen reading saw a club on the
 * sim and no club is picked in Sendaswing. Small, top right, doesn't block
 * anything. Yes = that club for the session (and the shots that showed it).
 * No = no more club popups until the app is restarted. Goes away by itself
 * when a club is picked in the app (the app's club always wins).
 */
export function ClubSuggestPopup() {
  const suggestion = useLaunchMonitorStore((s) => s.clubSuggestion)
  const currentClub = useScorecardStore((s) => s.currentClub)
  const accept = useLaunchMonitorStore((s) => s.acceptClubSuggestion)
  const decline = useLaunchMonitorStore((s) => s.declineClubSuggestion)

  // A club was picked in the app meanwhile: nothing to ask
  useEffect(() => {
    if (currentClub && suggestion) useLaunchMonitorStore.getState().clearClubSuggestion()
  }, [currentClub, suggestion])

  if (!suggestion || currentClub) return null
  const n = suggestion.shotIds.length
  return (
    <div className="fixed top-12 right-4 z-[59] w-[300px] max-w-[92vw]" data-no-global-hotkeys>
      <div className="rounded-xl border border-gold-500/50 shadow-2xl backdrop-blur bg-forest-900/95 p-3 flex items-center gap-3">
        <ClubBadge club={suggestion.club} size={40} />
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold text-white/95">Switch to {clubLabel(suggestion.club)}?</div>
          <div className="text-[11px] text-white/55 leading-snug">
            The sim shows {clubName(suggestion.club) || suggestion.raw}. No club is picked here{n > 1 ? ` (${n} shots)` : ''}.
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <button onClick={accept} className="px-3 py-1 rounded-lg text-xs font-semibold bg-gold-500 hover:bg-gold-400 text-forest-900">Yes</button>
          <button onClick={decline} className="px-3 py-1 rounded-lg text-xs font-semibold bg-white/10 hover:bg-white/20 text-white/80">No</button>
        </div>
      </div>
    </div>
  )
}
