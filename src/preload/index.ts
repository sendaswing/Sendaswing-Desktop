import { contextBridge, ipcRenderer, webUtils } from 'electron'

type PhoneStartResult =
  | { ok: true; url: string; expiresAt: number; closesAt: number; host: string; player: string | null }
  | { ok: false; code: 'not-configured' | 'unavailable'; error: string }

type GolferMoveResult =
  | { ok: true; renames: Array<{ from: string; to: string }>; regrade: Array<{ player: string | null; date: string }>; moved: number }
  | { ok: false; error: string }

const electronAPI = {
  /** Version, build (commit + date) and where the log is: Settings → About & help. */
  appInfo: {
    get: (): Promise<Record<string, string>> => ipcRenderer.invoke('app:info'),
    openLogs: (): Promise<boolean> => ipcRenderer.invoke('app:open-logs')
  },
  /** Write a line to main.log (renderer errors; see renderer main.tsx). */
  log: (level: 'info' | 'warn' | 'error', msg: string): void => ipcRenderer.send('log:renderer', level, msg),
  recording: {
    init: (opts: { filename: string; cameraLabel: string; cameraAngle: string; club: string; flipH?: boolean; flipV?: boolean; fps?: number; player?: string | null; swingNumber?: number }) =>
      ipcRenderer.invoke('recording:init', opts),
    chunk: (sessionId: string, chunk: Uint8Array) =>
      ipcRenderer.invoke('recording:chunk', { sessionId, chunk }),
    finalize: (sessionId: string) =>
      ipcRenderer.invoke('recording:finalize', { sessionId }),
    /** Next swing number in today's folder for this player (null = Guest); per club when a club is tagged. */
    nextSwingNumber: (player?: string | null, club?: string | null): Promise<number> =>
      ipcRenderer.invoke('recording:next-swing-number', player ?? null, club ?? null)
  },
  scorecard: {
    /** Every golfer's latest all-time rating, keyed by player folder (login list). */
    ratings: (): Promise<Record<string, { name: string | null; overall?: number; provisional: boolean; shots: number; updatedAt: string }>> =>
      ipcRenderer.invoke('scorecard:ratings'),
    /** Save a golfer's all-time rating (worked out by the Scorecard) for the login list. */
    saveRating: (player: string | null, r: { overall?: number; provisional: boolean; shots: number }): Promise<boolean> =>
      ipcRenderer.invoke('scorecard:save-rating', player ?? null, r),
    /** The player's personal scorecard + today's session file (Swing Database). */
    load: (player: string | null): Promise<{ date: string; profile: unknown; session: unknown; profilePath: string; noClub?: unknown; memory?: unknown }> =>
      ipcRenderer.invoke('scorecard:load', player ?? null),
    /** Save today's session file and fold its summary into the personal scorecard (+ engine v3 memory entry; the master entry is only collected, never sent back). */
    save: (req: { player: string | null; date: string; session: unknown; summary: unknown; memory?: unknown; master?: unknown; masterKey?: string }): Promise<{ ok: boolean; profile?: unknown; noClub?: unknown; memory?: unknown; error?: string }> =>
      ipcRenderer.invoke('scorecard:save', req),
    /** Every earlier day's session file for the player (shots), oldest first. */
    history: (player: string | null): Promise<Array<{ date: string; shots: unknown[] }>> =>
      ipcRenderer.invoke('scorecard:history', player ?? null),
    /** One day's session + memory (Analyze footer) */
    day: (player: string | null, date: string): Promise<{ date: string; session: unknown; memory: unknown } | null> =>
      ipcRenderer.invoke('scorecard:day', player ?? null, date)
  },
  launchMonitor: {
    /** Settings, every connection's status, and this PC's network addresses. */
    get: (): Promise<{ config: unknown; statuses: unknown[]; addresses: string[] }> => ipcRenderer.invoke('lm:get'),
    /** Save + apply the settings (connections start/stop). Resolves the cleaned settings. */
    setConfig: (config: unknown): Promise<unknown> => ipcRenderer.invoke('lm:set-config', config),
    /** The club picked in Sendaswing + handedness (sent to GSPro-style monitors). */
    setPlayer: (p: { club: string; handed: 'RH' | 'LH' }): Promise<boolean> => ipcRenderer.invoke('lm:set-player', p),
    /** Folder dialog for the export folder. null if cancelled. */
    chooseFolder: (): Promise<string | null> => ipcRenderer.invoke('lm:choose-folder'),
    /** Pick a CSV export and read it. null if cancelled. */
    readFile: (): Promise<unknown> => ipcRenderer.invoke('lm:read-file'),
    /** Screens for the sim-screen picker (with small pictures). */
    scanDisplays: (): Promise<unknown[]> => ipcRenderer.invoke('lm:scan-displays'),
    /** Read the sim screen now: what tiles are showing, and any problem. */
    scanCheck: (): Promise<unknown> => ipcRenderer.invoke('lm:scan-check'),
    /** A strike was heard on Capture: screen reading looks fast for a few seconds. */
    scanHint: (): void => ipcRenderer.send('lm:scan-hint'),
    /** Screen reading found a problem (null = fixed). Returns an unsubscribe function. */
    onScanIssue: (cb: (issue: unknown) => void): (() => void) => {
      const handler = (_e: unknown, i: unknown) => cb(i)
      ipcRenderer.on('scan:issue', handler)
      return () => { ipcRenderer.removeListener('scan:issue', handler) }
    },
    /** Send a made-up shot through a connection (not saved). */
    testShot: (id: string): Promise<boolean> => ipcRenderer.invoke('lm:test-shot', id),
    /** A shot arrived from a launch monitor. Returns an unsubscribe function. */
    onShot: (cb: (shot: unknown) => void): (() => void) => {
      const handler = (_e: unknown, s: unknown) => cb(s)
      ipcRenderer.on('lm:shot', handler)
      return () => { ipcRenderer.removeListener('lm:shot', handler) }
    },
    /** Connection statuses changed (the whole list). Returns an unsubscribe function. */
    onStatus: (cb: (statuses: unknown[]) => void): (() => void) => {
      const handler = (_e: unknown, s: unknown[]) => cb(s)
      ipcRenderer.on('lm:status', handler)
      return () => { ipcRenderer.removeListener('lm:status', handler) }
    }
  },
  system: {
    /** CPU / RAM / GPU usage for Home's System Check (GPU: Windows, may be null at first). */
    stats: (): Promise<{
      cpuPct: number; cpuModel: string; cores: number
      ramUsedBytes: number; ramTotalBytes: number; appRamBytes: number
      gpuPct: number | null; gpuName: string | null
    }> => ipcRenderer.invoke('system:stats')
  },
  fs: {
    openVideo: (defaultPath?: string): Promise<string[]> => ipcRenderer.invoke('fs:open-video', defaultPath),
    getRecordingsDir: (): Promise<string> => ipcRenderer.invoke('fs:get-recordings-dir'),
    /** Every video in the recordings folder (two folders deep), newest first. For the Home screen. */
    listRecordings: (): Promise<Array<{ name: string; filePath: string; relDir: string[]; mtimeMs: number }>> =>
      ipcRenderer.invoke('fs:list-recordings'),
    /** Free/total bytes on the drive holding the recordings folder (-1 if unknown). */
    diskSpace: (): Promise<{ dir: string; freeBytes: number; totalBytes: number }> =>
      ipcRenderer.invoke('fs:disk-space'),
    readFileAsBuffer: (filePath: string): Promise<ArrayBuffer> =>
      ipcRenderer.invoke('fs:read-file-as-buffer', filePath),
    scanFolder: (): Promise<{ folderPath: string; files: Array<{ name: string; filePath: string }> } | null> =>
      ipcRenderer.invoke('fs:scan-folder'),
    scanDirectory: (dirPath: string): Promise<{ folderPath: string; files: Array<{ name: string; filePath: string }> } | null> =>
      ipcRenderer.invoke('fs:scan-directory', dirPath),
    /** Downloaded tour swings: every video under <Swing Database>/Tour Library, newest first */
    listTourSwings: (): Promise<Array<{ name: string; filePath: string; folder: string; mtimeMs: number }>> =>
      ipcRenderer.invoke('fs:list-tour'),
    getThumbnail: (filePath: string): Promise<string | null> =>
      ipcRenderer.invoke('fs:get-thumbnail', filePath),
    /** Size in bytes, or -1 if the file can't be read. */
    fileSize: (filePath: string): Promise<number> => ipcRenderer.invoke('fs:file-size', filePath),
    /** Absolute path of a File dropped from the OS (File.path was removed from Electron). */
    getPathForFile: (file: File): string => {
      try { return webUtils.getPathForFile(file) } catch { return '' }
    },
    /** URL that streams a local video into a <video> element (see sas-media protocol in main). */
    mediaUrl: (filePath: string): string =>
      'sas-media:///' + encodeURIComponent(filePath.replace(/\\/g, '/')).replace(/%2F/g, '/')
  },
  convert: {
    probe: (filePath: string): Promise<{
      width: number; height: number; fps: number; duration: number; codec: string; sizeBytes: number; rotation: number
    }> => ipcRenderer.invoke('convert:probe', filePath),
    start: (req: {
      srcPath: string; startSec: number; endSec: number
      resolution: '720' | '1080' | 'original'; quality: 'fast' | 'balanced' | 'best'
      cameraAngle: string; club: string; player?: string | null
    }): Promise<{ ok: true; clip: any } | { ok: false; error: string }> =>
      ipcRenderer.invoke('convert:start', req),
    /** Quick Import: whole clip, 1080p max, saved to Recordings/<today>/import.NN.mp4. */
    quick: (srcPath: string, player?: string | null): Promise<{ jobId: string; ok: true; clip: any } | { jobId: string; ok: false; error: string }> =>
      ipcRenderer.invoke('convert:quick', srcPath, player ?? null),
    cancel: (jobId?: string): Promise<boolean> => ipcRenderer.invoke('convert:cancel', jobId),
    /** Subscribe to progress (0..1). Returns an unsubscribe function. */
    onProgress: (cb: (p: { pct: number; fps?: number }) => void): (() => void) => {
      const handler = (_e: unknown, p: { pct: number; fps?: number }) => cb(p)
      ipcRenderer.on('convert:progress', handler)
      return () => { ipcRenderer.removeListener('convert:progress', handler) }
    }
  },
  capture: {
    /** Trim a buffered segment around the trigger and save it in studio format. */
    saveBuffered: (req: {
      data: Uint8Array; ext: 'mp4' | 'webm' | 'mkv'; startSec: number; durationSec: number; fps: number
      flipH?: boolean; flipV?: boolean; swingNumber: number; cameraAngle: string; cameraLabel: string; club: string
      player?: string | null
    }): Promise<{ ok: true; clip: any } | { ok: false; error: string }> =>
      ipcRenderer.invoke('capture:save-buffered', req)
  },
  /** Settings → Interface size (main/windowFit.ts). scale = the golfer's setting, auto = this screen's own size, zoom = what's used */
  uiScale: {
    get: (): Promise<{ scale: number; auto: number; zoom: number }> => ipcRenderer.invoke('ui-scale:get'),
    set: (scale: number): Promise<{ scale: number; auto: number; zoom: number }> => ipcRenderer.invoke('ui-scale:set', scale)
  },
  /** Scorecard overlay over the sim (Dec 4 2026): true = clicks pass through to the sim */
  overlay: {
    clickThrough: (through: boolean) => ipcRenderer.send('overlay:click-through', through)
  },
  titlebar: {
    minimize: () => ipcRenderer.send('titlebar:minimize'),
    maximize: () => ipcRenderer.send('titlebar:maximize'),
    close: () => ipcRenderer.send('titlebar:close')
  },
  settings: {
    getRecordingsDir: (): Promise<string> => ipcRenderer.invoke('settings:get-recordings-dir'),
    setRecordingsDir: (): Promise<string | null> => ipcRenderer.invoke('settings:set-recordings-dir'),
    openRecordingsDir: (): Promise<void> => ipcRenderer.invoke('settings:open-recordings-dir'),
    getLibraryDir: (): Promise<string> => ipcRenderer.invoke('settings:get-library-dir'),
    setLibraryDir: (): Promise<string | null> => ipcRenderer.invoke('settings:set-library-dir'),
    openLibraryDir: (): Promise<void> => ipcRenderer.invoke('settings:open-library-dir'),
    getCameraBackend: (): Promise<{ saved: 'standard' | 'compatibility'; running: 'standard' | 'compatibility' }> =>
      ipcRenderer.invoke('settings:get-camera-backend'),
    setCameraBackend: (backend: 'standard' | 'compatibility'): Promise<'standard' | 'compatibility'> =>
      ipcRenderer.invoke('settings:set-camera-backend', backend)
  },
  app: {
    relaunch: (): Promise<void> => ipcRenderer.invoke('app:relaunch')
  },
  swings: {
    /** Swing Database folder, whether the user has chosen it, and the suggested default. */
    rootStatus: (): Promise<{ root: string; chosen: boolean; suggested: string }> => ipcRenderer.invoke('swings:root-status'),
    /** Use this folder as the Swing Database. Resolves the folder, or null if it couldn't be used. */
    setRoot: (dir: string): Promise<string | null> => ipcRenderer.invoke('swings:set-root', dir),
    /** Pick the folder with a folder dialog. Resolves null if cancelled. */
    chooseRoot: (): Promise<string | null> => ipcRenderer.invoke('swings:choose-root'),
    openRoot: (): Promise<void> => ipcRenderer.invoke('swings:open-root'),
    /** Everything in swing-index.json, keyed by path relative to the root. */
    index: (): Promise<{ root: string; swings: Record<string, unknown> }> => ipcRenderer.invoke('swings:index'),
    /** Every clip in the Swing Database (Tour Library left out), names + index merged, newest first. */
    list: (): Promise<unknown[]> => ipcRenderer.invoke('swings:list'),
    /** Favorite/tags/notes for one file, or null if it isn't in the Swing Database. */
    get: (path: string): Promise<{
      favorite: boolean; tags: string[]; notes: string
      kind?: string; player?: string | null; date?: string; createdAt?: string; duration?: number
      shots: Array<{ id: string; player: string | null; date: string }>
    } | null> => ipcRenderer.invoke('swings:get', path),
    /** Tie a Scorecard shot to the saved swing videos it was hit with */
    linkShot: (paths: string[], link: { id: string; player: string | null; date: string }): Promise<{ ok: boolean; linked: number }> =>
      ipcRenderer.invoke('swings:link-shot', paths, link),
    /** Save favorite / tags / notes (index only; the file isn't touched). */
    update: (path: string, patch: { favorite?: boolean; tags?: string[]; notes?: string }): Promise<unknown> =>
      ipcRenderer.invoke('swings:update', path, patch),
    /** Change angle / club / player: renames or moves the file (both angles for club/player). */
    retag: (path: string, changes: { angle?: string; club?: string; player?: string | null }): Promise<unknown> =>
      ipcRenderer.invoke('swings:retag', path, changes),
    /** Rebuild/repair swing-index.json from the folders. */
    rescan: (): Promise<{ total: number; added: number; removed: number; renamed: number }> => ipcRenderer.invoke('swings:rescan'),
    /** Wrong golfer (D23): every swing of `from` on `date` (YYYY-MM-DD) → `to`, with that day's Scorecard shots. */
    moveSession: (from: string | null, date: string, to: string | null): Promise<GolferMoveResult> =>
      ipcRenderer.invoke('swings:move-session', from, date, to),
    /** Wrong golfer (D23): one swing (every angle) → `to`, with the Scorecard shots tied to it. */
    moveSwing: (path: string, to: string | null): Promise<GolferMoveResult> => ipcRenderer.invoke('swings:move-swing', path, to),
    /** A profile was renamed: rename its Swing Database folder too. */
    renameGolfer: (oldName: string, newName: string): Promise<GolferMoveResult> => ipcRenderer.invoke('swings:rename-golfer', oldName, newName)
  },
  phone: {
    /** Open (or reuse) a phone upload code on the relay (any network). Closes itself after 15 quiet minutes.
     *  A new code belongs to `player` (videos go into their folder); an open code keeps its golfer. */
    start: (player?: string | null): Promise<PhoneStartResult> => ipcRenderer.invoke('phone:start', player ?? null),
    /** The open code, if any (closesAt moves later whenever a video arrives). */
    status: (): Promise<{ open: true; url: string; expiresAt: number; closesAt: number; host: string; player: string | null } | { open: false; configured: boolean }> =>
      ipcRenderer.invoke('phone:status'),
    /** The code closed (quiet too long, or Close was clicked). Returns an unsubscribe function. */
    onClosed: (cb: () => void): (() => void) => {
      const handler = () => cb()
      ipcRenderer.on('phone:closed', handler)
      return () => { ipcRenderer.removeListener('phone:closed', handler) }
    },
    /** Make a new link/QR code (old ones stop working). */
    newKey: (player?: string | null): Promise<PhoneStartResult> => ipcRenderer.invoke('phone:new-key', player ?? null),
    stop: (): Promise<boolean> => ipcRenderer.invoke('phone:stop'),
    /** Phone videos left from an earlier run (app closed mid-import), each with its golfer. Each is handed out once per run. */
    pending: (): Promise<Array<{ path: string; name: string; player: string | null }>> => ipcRenderer.invoke('phone:pending'),
    /** How much is waiting on the relay right now (for monitoring the free-tier limit). */
    usage: (): Promise<{ ok: true; objects: number; bytes: number; limitBytes: number } | { ok: false; error: string }> =>
      ipcRenderer.invoke('phone:usage'),
    /** A video finished arriving from the phone. Returns an unsubscribe function. */
    onReceived: (cb: (f: { path: string; name: string; player: string | null }) => void): (() => void) => {
      const handler = (_e: unknown, f: { path: string; name: string; player: string | null }) => cb(f)
      ipcRenderer.on('phone:received', handler)
      return () => { ipcRenderer.removeListener('phone:received', handler) }
    },
    /** Upload progress from the phone (receiving / received / failed). Returns an unsubscribe function. */
    onActivity: (cb: (a: { name: string; state: 'receiving' | 'received' | 'failed'; pct?: number }) => void): (() => void) => {
      const handler = (_e: unknown, a: { name: string; state: 'receiving' | 'received' | 'failed'; pct?: number }) => cb(a)
      ipcRenderer.on('phone:activity', handler)
      return () => { ipcRenderer.removeListener('phone:activity', handler) }
    }
  },
  proLibrary: {
    /** Whether this PC has the Google Drive API key (.env). */
    status: (): Promise<{ hasKey: boolean }> => ipcRenderer.invoke('pro:status'),
    /** Every swing in the public Swing Database (falls back to the last list when offline). */
    list: (): Promise<unknown> => ipcRenderer.invoke('pro:list'),
    /** Download a swing to the local cache (instant if already there). Resolves with its file path. */
    download: (req: { id: string; name: string; folder?: string; sizeBytes: number }): Promise<{ ok: true; filePath: string } | { ok: false; error: string; cancelled?: boolean }> =>
      ipcRenderer.invoke('pro:download', req),
    cancel: (id: string): Promise<boolean> => ipcRenderer.invoke('pro:cancel', id),
    cacheInfo: (): Promise<{ count: number; bytes: number; dir: string }> => ipcRenderer.invoke('pro:cache-info'),
    clearCache: (): Promise<boolean> => ipcRenderer.invoke('pro:clear-cache'),
    /** Download / optimize progress (pct 0..1). Returns an unsubscribe function. */
    onProgress: (cb: (p: { id: string; phase: 'download' | 'optimize'; pct: number }) => void): (() => void) => {
      const handler = (_e: unknown, p: { id: string; phase: 'download' | 'optimize'; pct: number }) => cb(p)
      ipcRenderer.on('pro:progress', handler)
      return () => { ipcRenderer.removeListener('pro:progress', handler) }
    }
  },
  players: {
    /** Saved player profiles (players.json in the app data folder). */
    load: (): Promise<unknown[]> => ipcRenderer.invoke('players:load'),
    /** Replace the saved list. Resolves false if the file couldn't be written. */
    save: (players: unknown[]): Promise<boolean> => ipcRenderer.invoke('players:save', players)
  },
  /** One account for sendaswing.com + the app (v1.0.1, D25): main/ipc/online.ts */
  online: {
    site: (): Promise<string> => ipcRenderer.invoke('online:site'),
    /** Opens the small locked "Log in with sendaswing.com" window; resolves when linked, closed or failed. */
    connect: (): Promise<unknown> => ipcRenderer.invoke('online:connect'),
    accounts: (): Promise<unknown[]> => ipcRenderer.invoke('online:accounts'),
    me: (accountId: string): Promise<unknown> => ipcRenderer.invoke('online:me', accountId),
    unlink: (accountId: string): Promise<unknown> => ipcRenderer.invoke('online:unlink', accountId),
    /** Numbers for the golfer's sendaswing.com member page (Dec 3 2026) */
    push: (accountId: string, summary: unknown): Promise<unknown> => ipcRenderer.invoke('online:push', accountId, summary)
  },
  /** Send a Swing lessons from the SaS tab (Dec 4 2026): main/ipc/lessons.ts. Results are { ok, … } or { ok: false, error }. */
  lessons: {
    tiers: (): Promise<any> => ipcRenderer.invoke('lessons:tiers'),
    list: (accountId: string): Promise<any> => ipcRenderer.invoke('lessons:list', accountId),
    create: (accountId: string, order: unknown): Promise<any> => ipcRenderer.invoke('lessons:create', accountId, order),
    /** Opens the Stripe payment window; resolves with the lesson once it closes. */
    pay: (accountId: string, lessonId: string, checkoutUrl?: string | null): Promise<any> => ipcRenderer.invoke('lessons:pay', accountId, lessonId, checkoutUrl ?? null),
    cancel: (accountId: string, lessonId: string): Promise<any> => ipcRenderer.invoke('lessons:cancel', accountId, lessonId),
    send: (accountId: string, lessonId: string, files?: unknown[]): Promise<any> => ipcRenderer.invoke('lessons:send', accountId, lessonId, files),
    getResult: (accountId: string, lesson: unknown, golfer: string): Promise<any> => ipcRenderer.invoke('lessons:get-result', accountId, lesson, golfer),
    showFile: (path: string): Promise<void> => ipcRenderer.invoke('lessons:show-file', path),
    openDir: (dir: string): Promise<void> => ipcRenderer.invoke('lessons:open-dir', dir),
    coachList: (accountId: string): Promise<any> => ipcRenderer.invoke('lessons:coach-list', accountId),
    /** true = pick the Drive folder, '' = stop copying to Drive. Resolves with the folder now set. */
    coachDriveDir: (choose: boolean | string): Promise<string> => ipcRenderer.invoke('lessons:coach-drive-dir', choose),
    coachFetch: (accountId: string, lesson: unknown): Promise<any> => ipcRenderer.invoke('lessons:coach-fetch', accountId, lesson),
    coachPickVideo: (): Promise<string | null> => ipcRenderer.invoke('lessons:coach-pick-video'),
    coachReturn: (accountId: string, lesson: unknown, videoPath: string, note: string, ready: boolean): Promise<any> =>
      ipcRenderer.invoke('lessons:coach-return', accountId, lesson, videoPath, note, ready),
    coachStatus: (accountId: string, lessonId: string, status: 'sent' | 'in_review'): Promise<any> => ipcRenderer.invoke('lessons:coach-status', accountId, lessonId, status),
    /** Upload / download progress. Returns an unsubscribe function. */
    onProgress: (cb: (p: any) => void): (() => void) => {
      const handler = (_e: unknown, p: unknown) => cb(p)
      ipcRenderer.on('lessons:progress', handler)
      return () => { ipcRenderer.removeListener('lessons:progress', handler) }
    }
  },
  /** Clean up old swings (Settings → Folders; off by default, v1.0.1). */
  autoClean: {
    get: (): Promise<unknown> => ipcRenderer.invoke('autoclean:get'),
    set: (patch: { enabled?: boolean; days?: number }): Promise<unknown> => ipcRenderer.invoke('autoclean:set', patch),
    preview: (days?: number): Promise<{ count: number; bytes: number }> => ipcRenderer.invoke('autoclean:preview', days),
    runNow: (): Promise<unknown> => ipcRenderer.invoke('autoclean:run-now'),
    /** Old swings were moved to the Recycle Bin. Returns an unsubscribe function. */
    onDone: (cb: (r: { moved: number; freedBytes: number; skipped: number }) => void): (() => void) => {
      const handler = (_e: unknown, r: { moved: number; freedBytes: number; skipped: number }) => cb(r)
      ipcRenderer.on('autoclean:done', handler)
      return () => { ipcRenderer.removeListener('autoclean:done', handler) }
    }
  },
  camera: {
    /** Chromium's camera process crashed. Returns an unsubscribe function. */
    onServiceCrashed: (cb: (info: { switched: boolean }) => void): (() => void) => {
      const handler = (_e: unknown, info: { switched: boolean }) => cb(info)
      ipcRenderer.on('camera:service-crashed', handler)
      return () => { ipcRenderer.removeListener('camera:service-crashed', handler) }
    }
  }
}

contextBridge.exposeInMainWorld('electronAPI', electronAPI)
