import { create } from 'zustand'
import {
  DEFAULT_LM_CONFIG, cleanLmConfig,
  type ConnectorStatus, type LaunchMonitorConfig, type LmShot
} from '../../../shared/launchMonitor'
import { clubLabel } from '../../../shared/clubs'
import { useScorecardStore } from './scorecardStore'
import { useSettingsStore } from './settingsStore'
import { useUiStore } from './uiStore'
import { selectClub } from '../lib/clubSelection'
import { bufferedCapture } from '../lib/recording/BufferedCaptureController'

/**
 * Launch monitor connections, renderer side (Nov 30 2026). Main runs the
 * connections (src/main/ipc/launchMonitor/) and sends every shot here; this
 * store files it in the Scorecard for the active player:
 *  - club: the monitor's club when Settings says so (and it named one),
 *    otherwise the club picked in Sendaswing. A club from the monitor also
 *    becomes the session club, so the next swing video is tagged with it.
 *  - optional: in Buffered capture a shot also saves the swing, dated back by
 *    the monitor's usual delay (Settings → triggerLatencyMs).
 *  - test shots (Settings → Test) are shown, never saved.
 */

const api = (): any => (window as any).electronAPI?.launchMonitor

export interface ReceivedShot extends LmShot {
  /** Club it was filed under ('' = no club) */
  filedClub: string
  test: boolean
}

interface LaunchMonitorStore {
  config: LaunchMonitorConfig
  statuses: Record<string, ConnectorStatus>
  addresses: string[]
  /** Newest first, last 10 */
  recent: ReceivedShot[]
  loaded: boolean
  init: () => () => void
  update: (fn: (c: LaunchMonitorConfig) => LaunchMonitorConfig) => Promise<void>
}

// Shots are added one after another so a burst (export file) can't race the saves
let queue: Promise<unknown> = Promise.resolve()

function handleShot(shot: LmShot, set: (fn: (s: LaunchMonitorStore) => Partial<LaunchMonitorStore>) => void, get: () => LaunchMonitorStore): void {
  const { config } = get()
  const test = shot.extra?.test === 1
  const sc = useScorecardStore.getState()
  const club = config.clubFrom === 'monitor' ? shot.club || sc.currentClub : sc.currentClub || shot.club

  // Save the swing video first: timing matters, the shot already arrived late
  if (!test && config.triggerCapture) {
    const { route } = useUiStore.getState()
    if (route === 'capture' && useSettingsStore.getState().captureMode === 'buffered') {
      void bufferedCapture.trigger(performance.now() - config.triggerLatencyMs)
    }
  }

  set((s) => ({ recent: [{ ...shot, filedClub: club, test }, ...s.recent].slice(0, 10) }))

  const m = shot.metrics
  const bits = [
    club ? clubLabel(club) : 'No club',
    m.ballSpeed !== undefined ? `${Math.round(m.ballSpeed)} mph` : '',
    m.carry !== undefined ? `${Math.round(m.carry)} yd` : ''
  ].filter(Boolean).join(' · ')
  if (test) {
    useUiStore.getState().showToast(`Test shot received ✓ ${bits} (not saved)`)
    return
  }

  // The monitor's club becomes the session club (Capture tags the next swing with it)
  if (config.clubFrom === 'monitor' && shot.club && shot.club !== sc.currentClub) selectClub(shot.club)

  queue = queue.then(() =>
    useScorecardStore.getState().addShot({
      source: 'launch-monitor',
      club,
      metrics: { ...m },
      extra: { ...(shot.extra ?? {}), device: shot.device, ...(shot.clubRaw ? { monitorClub: shot.clubRaw } : {}) }
    })
  ).catch((err) => console.error('[LaunchMonitor] could not add shot', err))
  useUiStore.getState().showToast(`${shot.device}: ${bits}`)
}

export const useLaunchMonitorStore = create<LaunchMonitorStore>()((set, get) => ({
  config: DEFAULT_LM_CONFIG,
  statuses: {},
  addresses: [],
  recent: [],
  loaded: false,

  /** Called once by AppShell. Returns the unsubscribe. */
  init: () => {
    const a = api()
    if (!a) return () => {}
    void a.get().then((r: { config: unknown; statuses: ConnectorStatus[]; addresses: string[] }) => {
      set({
        config: cleanLmConfig(r?.config),
        statuses: Object.fromEntries((r?.statuses ?? []).map((s) => [s.id, s])),
        addresses: r?.addresses ?? [],
        loaded: true
      })
    }).catch(() => set({ loaded: true }))
    const offStatus = a.onStatus((list: ConnectorStatus[]) => {
      set({ statuses: Object.fromEntries(list.map((s) => [s.id, s])) })
    })
    const offShot = a.onShot((shot: LmShot) => handleShot(shot, (fn) => set(fn(get())), get))
    return () => { offStatus?.(); offShot?.() }
  },

  update: async (fn) => {
    const next = cleanLmConfig(fn(get().config))
    set({ config: next })
    const saved = await api()?.setConfig(next)
    if (saved) set({ config: cleanLmConfig(saved) })
  }
}))
