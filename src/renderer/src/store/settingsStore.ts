import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { immer } from 'zustand/middleware/immer'

/** 'standard' = countdown + Record button; 'buffered' = always-rolling pre-roll, saved on a trigger. */
export type CaptureMode = 'standard' | 'buffered'

/** Screen the app opens on. */
export type StartScreen = 'home' | 'capture'

/** Where the Library tab shows swings from: the online Pro Library or a folder on this PC.
 *  Not saved between runs: the Library always opens on the Pro Library (Brendan, Dec 1 2026). */
export type LibrarySource = 'mine' | 'pro' | 'folder'

interface SettingsStore {
  recordingsDir: string
  libraryDir: string
  librarySource: LibrarySource
  recordingDelay: number
  recordingDuration: number

  // Buffered capture
  captureMode: CaptureMode
  /** Seconds of video kept from BEFORE the trigger (the backswing). */
  preRollSec: number
  /** Seconds of video kept AFTER the trigger (follow-through). */
  postRollSec: number
  /** Audio input used to hear the strike. '' = sound trigger off (hotkey only). */
  triggerMicId: string
  /** Peak level (dBFS, -60..0) the trigger mic must reach to save a swing. */
  triggerThresholdDb: number
  /** After a buffered capture, jump to Analyze and play the swing. */
  autoReplay: boolean
  /**
   * After that replay, go back to Capture after this many seconds (Dec 5 2026, Brendan:
   * "show the swing in Analyze, then go back to Capture"). 0 = stay in Analyze. Touching
   * Analyze (drawing, scrubbing, a key) keeps it there.
   */
  replayReturnSec: number
  /** Speed clips auto-play at when they open in Analyze. */
  replaySpeed: number

  /** Stream window: show LIVE / REPLAY / FO·DL labels over the video. */
  streamOverlays: boolean

  /** Screen the app opens on. */
  startScreen: StartScreen

  // Hotkeys (KeyboardEvent.key values)
  toggleLiveKey: string
  saveSwingKey: string

  setRecordingsDir: (dir: string) => void
  setLibraryDir: (dir: string) => void
  setLibrarySource: (s: LibrarySource) => void
  setRecordingDelay: (n: number) => void
  setRecordingDuration: (n: number) => void
  setCaptureMode: (m: CaptureMode) => void
  setPreRollSec: (n: number) => void
  setPostRollSec: (n: number) => void
  setTriggerMicId: (id: string) => void
  setTriggerThresholdDb: (db: number) => void
  setAutoReplay: (v: boolean) => void
  setReplayReturnSec: (n: number) => void
  setReplaySpeed: (n: number) => void
  setStreamOverlays: (v: boolean) => void
  setStartScreen: (s: StartScreen) => void
  setToggleLiveKey: (k: string) => void
  setSaveSwingKey: (k: string) => void
}

export const useSettingsStore = create<SettingsStore>()(
  persist(
    immer((set) => ({
      recordingsDir: '',
      libraryDir: '',
      librarySource: 'pro',
      recordingDelay: 3,
      recordingDuration: 6,

      captureMode: 'standard',
      preRollSec: 3,
      postRollSec: 2,
      triggerMicId: '',
      triggerThresholdDb: -15,
      autoReplay: true,
      replayReturnSec: 10,
      replaySpeed: 0.25,
      streamOverlays: true,
      startScreen: 'home',

      toggleLiveKey: 'Tab',
      saveSwingKey: 's',

      setRecordingsDir: (dir) => { set((s) => { s.recordingsDir = dir }) },
      setLibraryDir: (dir) => { set((s) => { s.libraryDir = dir }) },
      setLibrarySource: (v) => { set((s) => { s.librarySource = v }) },
      setRecordingDelay: (n) => { set((s) => { s.recordingDelay = n }) },
      setRecordingDuration: (n) => { set((s) => { s.recordingDuration = n }) },
      setCaptureMode: (m) => { set((s) => { s.captureMode = m }) },
      setPreRollSec: (n) => { set((s) => { s.preRollSec = n }) },
      setPostRollSec: (n) => { set((s) => { s.postRollSec = n }) },
      setTriggerMicId: (id) => { set((s) => { s.triggerMicId = id }) },
      setTriggerThresholdDb: (db) => { set((s) => { s.triggerThresholdDb = db }) },
      setAutoReplay: (v) => { set((s) => { s.autoReplay = v }) },
      setReplayReturnSec: (n) => { set((s) => { s.replayReturnSec = n }) },
      setReplaySpeed: (n) => { set((s) => { s.replaySpeed = n }) },
      setStreamOverlays: (v) => { set((s) => { s.streamOverlays = v }) },
      setStartScreen: (v) => { set((s) => { s.startScreen = v }) },
      setToggleLiveKey: (k) => { set((s) => { s.toggleLiveKey = k }) },
      setSaveSwingKey: (k) => { set((s) => { s.saveSwingKey = k }) }
    })),
    {
      name: 'snds-settings',
      // Older saves still hold librarySource: ignore it so the Library opens on the Pro Library
      merge: (persisted, current) => ({ ...current, ...(persisted as Partial<SettingsStore>), librarySource: 'pro' }),
      partialize: (s) => ({
        recordingDelay: s.recordingDelay,
        recordingDuration: s.recordingDuration,
        captureMode: s.captureMode,
        preRollSec: s.preRollSec,
        postRollSec: s.postRollSec,
        triggerMicId: s.triggerMicId,
        triggerThresholdDb: s.triggerThresholdDb,
        autoReplay: s.autoReplay,
        replayReturnSec: s.replayReturnSec,
        replaySpeed: s.replaySpeed,
        streamOverlays: s.streamOverlays,
        startScreen: s.startScreen,
        toggleLiveKey: s.toggleLiveKey,
        saveSwingKey: s.saveSwingKey
      })
    }
  )
)
