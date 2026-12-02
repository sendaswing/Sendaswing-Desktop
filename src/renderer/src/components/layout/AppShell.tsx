import React, { useEffect, useState } from 'react'
import { TitleBar } from './TitleBar'
import { Sidebar } from './Sidebar'
import { HomeView } from '../home/HomeView'
import { CaptureView } from '../capture/CaptureView'
import { AnalysisView } from '../analysis/AnalysisView'
import { LibraryView } from '../library/LibraryView'
import { SettingsView } from '../settings/SettingsView'
import { SasView } from '../sas/SasView'
import { ImportQueuePanel } from '../import/ImportQueuePanel'
import { ScanIssuePopup } from '../common/ScanIssuePopup'
import { SwingRootSetup } from './SwingRootSetup'
import { LaunchGate } from './LaunchGate'
import { ProfileView } from '../profile/ProfileView'
import { ScorecardView } from '../scorecard/ScorecardView'
import { useImportQueueStore } from '../../store/importQueueStore'
import { useScorecardStore } from '../../store/scorecardStore'
import { useLaunchMonitorStore } from '../../store/launchMonitorStore'
import { handFrom } from '../../lib/scorecard/physics/anatomy'
import { usePlayerStore } from '../../store/playerStore'
import { useUiStore } from '../../store/uiStore'
import { useGlobalHotkeys } from '../../hooks/useGlobalHotkeys'
import { useRestoreCameras } from '../../hooks/useRestoreCameras'
import { useCameraStore } from '../../store/cameraStore'
import { useCameraProfileStore } from '../../store/cameraProfileStore'
import { cn } from '../../lib/utils/cn'
import { setLinkNotifier } from '../../lib/scorecard/swingLink'
import { useSwingDbStore } from '../../store/swingDbStore'

export function AppShell() {
  // Scorecard follows the active player: load their personal scorecard + today's session
  const activePlayer = usePlayerStore((s) => s.activePlayer)
  useEffect(() => { void useScorecardStore.getState().loadFor(activePlayer ?? null) }, [activePlayer])
  // Launch monitor connections: shots arrive from main and go into the Scorecard
  useEffect(() => useLaunchMonitorStore.getState().init(), [])
  // A launch-monitor shot was tied to the swing video it was hit with (Analyze shows it)
  useEffect(() => setLinkNotifier((label) => {
    useUiStore.getState().showToast(`Shot tied to ${label} — its numbers show under the video in Analyze`)
    useSwingDbStore.setState((st) => ({ version: st.version + 1 }))
  }), [])
  // GSPro-style monitors are told the club picked here and the golfer's handedness
  const currentClub = useScorecardStore((s) => s.currentClub)
  const handedness = usePlayerStore((s) => s.byName(activePlayer ?? null)?.handedness)
  useEffect(() => {
    void (window as any).electronAPI?.launchMonitor?.setPlayer?.({ club: currentClub, handed: handFrom(handedness) === 'L' ? 'LH' : 'RH' })
  }, [currentClub, handedness])
  // Route lives in a store so capture and hotkeys can switch screens
  const route = useUiStore((s) => s.route)
  const setRoute = useUiStore((s) => s.setRoute)
  const toast = useUiStore((s) => s.toast)
  // The SaS tab stays mounted (hidden) after its first visit so the site
  // doesn't reload or lose a half-filled form when you switch tabs.
  const [sasMounted, setSasMounted] = useState(route === 'sas')
  useEffect(() => { if (route === 'sas') setSasMounted(true) }, [route])

  useGlobalHotkeys()
  // Reconnect the cameras used last time, with their saved settings
  useRestoreCameras()

  // Chromium's camera process crashed (a camera driver fault). Don't reopen the
  // same cameras automatically next launch, mark the live slots as failed, and
  // say what happened.
  useEffect(() => {
    const off = (window as any).electronAPI?.camera?.onServiceCrashed?.((info: { switched: boolean }) => {
      useCameraProfileStore.getState().clearSlots()
      const { slots, setSlotStatus } = useCameraStore.getState()
      for (const s of slots) {
        if (s.deviceId && s.status !== 'idle') setSlotStatus(s.index, 'error', 'Camera driver crashed')
      }
      useUiStore.getState().showToast(
        info.switched
          ? 'Camera driver crashed — switched to Compatibility mode. Restart the app.'
          : 'Camera driver crashed. Unplug/replug the camera and restart the app.',
        'error'
      )
    })
    return () => off?.()
  }, [])

  // A video sent from the phone (Home's QR code) arrived: Quick Import it for the active player
  useEffect(() => {
    const off = (window as any).electronAPI?.phone?.onReceived?.((f: { path: string; name: string }) => {
      useImportQueueStore.getState().quickImport([f.path])
    })
    return () => off?.()
  }, [])

  return (
    <div className="relative flex flex-col h-full w-full bg-surface-900">
      {/* First launch: choose where the Swing Database lives */}
      <SwingRootSetup />
      {/* Then: create a profile (first launch) or "Who's hitting today?" (not signed in) */}
      <LaunchGate />
      <TitleBar />
      <div className="flex flex-1 min-h-0">
        <Sidebar route={route} onNavigate={setRoute} />
        <main className="relative flex-1 min-w-0 overflow-hidden">
          {route === 'home' && <HomeView />}
          {route === 'profile' && <ProfileView />}
          {route === 'capture' && <CaptureView />}
          {route === 'analyze' && <AnalysisView />}
          {route === 'library' && <LibraryView onNavigate={setRoute} />}
          {route === 'scorecard' && <ScorecardView />}
          {route === 'settings' && <SettingsView />}
          {sasMounted && (
            // visibility, not display:none — a webview reloads when un-hidden from display:none
            <div className={cn('absolute inset-0', route === 'sas' ? 'visible' : 'invisible pointer-events-none')}>
              <SasView />
            </div>
          )}

          <ImportQueuePanel />
          <ScanIssuePopup />

          {toast && (
            <div
              className={cn(
                'absolute bottom-16 left-1/2 -translate-x-1/2 z-50 px-3 py-1.5 rounded-md text-xs shadow-lg pointer-events-none max-w-[80%] truncate',
                toast.kind === 'error' ? 'bg-red-600/90 text-white' : 'bg-surface-600/95 text-white/85 border border-white/10'
              )}
            >
              {toast.text}
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
