import { create } from 'zustand'
import {
  DEFAULT_LM_CONFIG, cleanLmConfig,
  type ConnectorStatus, type LaunchMonitorConfig, type LmShot
} from '../../../shared/launchMonitor'
import { clubLabel } from '../../../shared/clubs'
import type { ScanIssue } from '../../../shared/screenTiles'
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
 *  - the club read off the sim screen (`simClub`, Dec 4 2026) is only a
 *    suggestion: with no club picked in Sendaswing, a small popup asks
 *    "Switch to 7i?". Yes = that club for the session (and the shots that
 *    showed it are filed under it). No = no more club popups this app run.
 *    A club picked in Sendaswing always wins; nothing is asked then.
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
  /** Screen reading's current problem (null = none) */
  scanIssue: ScanIssue | null
  /** Warnings the golfer closed this run ("don't show again"), by signature */
  scanDismissed: string[]
  dismissScanIssue: () => void
  /** "Switch to 7i?" (club seen on the sim screen, no club picked here). null = nothing to ask */
  clubSuggestion: { club: string; raw: string; shotIds: string[] } | null
  /** "No" was picked: don't ask again this app run (never saved) */
  clubSuggestOff: boolean
  acceptClubSuggestion: () => void
  declineClubSuggestion: () => void
  clearClubSuggestion: () => void
  init: () => () => void
  update: (fn: (c: LaunchMonitorConfig) => LaunchMonitorConfig) => Promise<void>
}

/** Same problem = same signature (a closed warning stays closed until it changes). */
export const issueSig = (i: ScanIssue): string => `${i.kind}|${i.severity}|${i.needed.join(',')}|${i.odd.join(',')}`

// Shots are added one after another so a burst (export file) can't race the saves
let queue: Promise<unknown> = Promise.resolve()
/** The last shot screen reading added: a re-read of the same shot updates it (Dec 5 2026) */
let lastScreenShotId: string | null = null

function handleShot(shot: LmShot, set: (fn: (s: LaunchMonitorStore) => Partial<LaunchMonitorStore>) => void, get: () => LaunchMonitorStore): void {
  const { config } = get()
  const test = shot.extra?.test === 1
  const sc = useScorecardStore.getState()
  const club = config.clubFrom === 'monitor' ? shot.club || sc.currentClub : sc.currentClub || shot.club

  // Screen reading read the same shot again with settled numbers: update it, don't add a shot
  if (shot.updates && !test) {
    queue = queue.then(async () => {
      if (lastScreenShotId) await useScorecardStore.getState().updateShotMetrics(lastScreenShotId, { ...shot.metrics })
    }).catch((err) => console.error('[LaunchMonitor] could not update shot', err))
    return
  }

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

  queue = queue.then(async () => {
    const saved = await useScorecardStore.getState().addShot({
      source: 'launch-monitor',
      club,
      metrics: { ...m },
      extra: { ...(shot.extra ?? {}), device: shot.device, ...(shot.clubRaw ? { monitorClub: shot.clubRaw } : {}) }
    })
    if (shot.connector === 'screen') lastScreenShotId = saved.id
    suggestSimClub(shot, saved.id, set, get)
  }).catch((err) => console.error('[LaunchMonitor] could not add shot', err))
  useUiStore.getState().showToast(`${shot.device}: ${bits}`)
}

/**
 * The sim screen shows a club and none is picked in Sendaswing: offer it
 * (unless the golfer said No this run). Same club again while the popup is
 * open = that shot joins the ones a Yes re-files.
 */
function suggestSimClub(
  shot: LmShot, shotId: string,
  set: (fn: (s: LaunchMonitorStore) => Partial<LaunchMonitorStore>) => void, get: () => LaunchMonitorStore
): void {
  const sim = shot.simClub
  if (!sim?.club || get().clubSuggestOff) return
  if (useScorecardStore.getState().currentClub) {
    if (get().clubSuggestion) set(() => ({ clubSuggestion: null }))
    return
  }
  set((s) => {
    const cur = s.clubSuggestion
    return { clubSuggestion: cur && cur.club === sim.club ? { ...cur, shotIds: [...cur.shotIds, shotId] } : { club: sim.club, raw: sim.raw, shotIds: [shotId] } }
  })
}

export const useLaunchMonitorStore = create<LaunchMonitorStore>()((set, get) => ({
  config: DEFAULT_LM_CONFIG,
  statuses: {},
  addresses: [],
  recent: [],
  loaded: false,
  scanIssue: null,
  scanDismissed: [],
  clubSuggestion: null,
  clubSuggestOff: false,

  acceptClubSuggestion: () => {
    const s = get().clubSuggestion
    if (!s) return
    set({ clubSuggestion: null })
    selectClub(s.club)
    void useScorecardStore.getState().setShotsClub(s.shotIds, s.club)
    useUiStore.getState().showToast(`Club set to ${clubLabel(s.club)}`)
  },

  declineClubSuggestion: () => set({ clubSuggestion: null, clubSuggestOff: true }),

  clearClubSuggestion: () => set({ clubSuggestion: null }),

  dismissScanIssue: () => {
    const i = get().scanIssue
    if (i) set({ scanDismissed: [...get().scanDismissed, issueSig(i)] })
  },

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
    const offIssue = a.onScanIssue?.((issue: ScanIssue | null) => set({ scanIssue: issue ?? null }))
    return () => { offStatus?.(); offShot?.(); offIssue?.() }
  },

  update: async (fn) => {
    const next = cleanLmConfig(fn(get().config))
    set({ config: next })
    const saved = await api()?.setConfig(next)
    if (saved) set({ config: cleanLmConfig(saved) })
  }
}))
