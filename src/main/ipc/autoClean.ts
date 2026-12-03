import { ipcMain, app, shell, type BrowserWindow } from 'electron'
import { readFile, writeFile } from 'fs/promises'
import { join } from 'path'
import log from 'electron-log/main'
import { listSwings, forgetSwing, type SwingRecord } from './swingStore'
import { isBufferedSaveBusy } from './bufferedCapture'

/**
 * Auto-clean old swings (v1.0.1, Brendan Dec 3 2026). OFF by default.
 *
 * When on, swing videos older than N days (default 30) that are NOT
 * favorited go to the Windows Recycle Bin — never deleted outright, so a
 * mistake can be undone from the Recycle Bin. Kept no matter what:
 *  - favorites (★)
 *  - Tour Library downloads
 *  - Scorecard data (scorecard.json etc.: only video files are touched), so
 *    ratings, records and history stay
 *  - anything modified in the last 24 h (safety net for clock or date-folder
 *    oddities)
 * Age = the swing's date folder (YYYY-MM-DD), i.e. the day it was hit.
 *
 * Runs 3 minutes after launch (out of the way of camera start-up) and then
 * once a day while the app is open; skipped while a Buffered swing is saving.
 * A file that can't go to the Recycle Bin (open in Analyze, network drive with
 * no Recycle Bin) is skipped and tried again next run — never force-deleted.
 * Settings live in <userData>/auto-clean.json.
 */

export interface AutoCleanSettings {
  enabled: boolean
  days: number
  lastRun?: { at: string; moved: number; freedBytes: number; skipped: number }
}

export const AUTO_CLEAN_DAY_CHOICES = [14, 30, 60, 90] as const
const DEFAULTS: AutoCleanSettings = { enabled: false, days: 30 }
const FILE = (): string => join(app.getPath('userData'), 'auto-clean.json')
const FIRST_RUN_DELAY_MS = 3 * 60_000
const EVERY_MS = 24 * 60 * 60_000
const RECENT_GUARD_MS = 24 * 60 * 60_000

export async function readAutoClean(): Promise<AutoCleanSettings> {
  try {
    const raw = JSON.parse(await readFile(FILE(), 'utf-8')) as Partial<AutoCleanSettings>
    const days = Number(raw.days)
    return {
      enabled: raw.enabled === true,
      days: Number.isFinite(days) && days >= 7 ? Math.round(days) : DEFAULTS.days,
      lastRun: raw.lastRun
    }
  } catch {
    return { ...DEFAULTS }
  }
}

async function writeAutoClean(s: AutoCleanSettings): Promise<void> {
  await writeFile(FILE(), JSON.stringify(s, null, 2), 'utf-8')
}

/** YYYY-MM-DD for `days` days before today (local time). */
function cutoffDay(days: number, now = Date.now()): string {
  const d = new Date(now - days * 24 * 60 * 60_000)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Swings the cleaner would remove right now with this many days. */
export async function findOldSwings(days: number, now = Date.now()): Promise<SwingRecord[]> {
  const cutoff = cutoffDay(days, now)
  const swings = await listSwings()
  return swings.filter((s) =>
    s.kind !== 'tour' &&
    !s.favorite &&
    !!s.date && s.date < cutoff &&
    now - s.mtimeMs > RECENT_GUARD_MS
  )
}

let running = false

/** Move old, unfavorited swings to the Recycle Bin. Returns what happened. */
export async function runAutoClean(force = false): Promise<{ ran: boolean; moved: number; freedBytes: number; skipped: number; reason?: string }> {
  const settings = await readAutoClean()
  if (!settings.enabled && !force) return { ran: false, moved: 0, freedBytes: 0, skipped: 0, reason: 'off' }
  if (running) return { ran: false, moved: 0, freedBytes: 0, skipped: 0, reason: 'busy' }
  if (isBufferedSaveBusy()) return { ran: false, moved: 0, freedBytes: 0, skipped: 0, reason: 'saving' }
  running = true
  let moved = 0, freedBytes = 0, skipped = 0
  try {
    const old = await findOldSwings(settings.days)
    for (const s of old) {
      if (isBufferedSaveBusy()) { skipped += 1; continue }
      try {
        await shell.trashItem(s.filePath)
        await forgetSwing(s.filePath)
        moved += 1
        freedBytes += s.sizeBytes
      } catch (err) {
        skipped += 1
        log.warn('[auto-clean] could not move to the Recycle Bin, will try next time:', s.relPath, (err as Error)?.message ?? err)
      }
    }
    settings.lastRun = { at: new Date().toISOString(), moved, freedBytes, skipped }
    await writeAutoClean(settings)
    log.info(`[auto-clean] ${moved} swing video(s) moved to the Recycle Bin (${Math.round(freedBytes / 1e6)} MB), ${skipped} skipped; older than ${settings.days} days`)
    return { ran: true, moved, freedBytes, skipped }
  } finally {
    running = false
  }
}

export function registerAutoCleanHandlers(win: BrowserWindow): void {
  ipcMain.handle('autoclean:get', () => readAutoClean())
  ipcMain.handle('autoclean:set', async (_e, patch: { enabled?: boolean; days?: number }) => {
    const s = await readAutoClean()
    if (typeof patch?.enabled === 'boolean') s.enabled = patch.enabled
    if (typeof patch?.days === 'number' && (AUTO_CLEAN_DAY_CHOICES as readonly number[]).includes(patch.days)) s.days = patch.days
    await writeAutoClean(s)
    return s
  })
  /** How many videos (and how much space) the cleaner would remove now. */
  ipcMain.handle('autoclean:preview', async (_e, days?: number) => {
    const d = typeof days === 'number' ? days : (await readAutoClean()).days
    const old = await findOldSwings(d)
    return { count: old.length, bytes: old.reduce((n, s) => n + s.sizeBytes, 0) }
  })
  ipcMain.handle('autoclean:run-now', async () => {
    const r = await runAutoClean(false)
    if (r.ran && r.moved > 0 && !win.isDestroyed()) win.webContents.send('autoclean:done', r)
    return r
  })

  const tick = async (): Promise<void> => {
    try {
      const r = await runAutoClean(false)
      if (r.ran && r.moved > 0 && !win.isDestroyed()) win.webContents.send('autoclean:done', r)
    } catch (err) {
      log.warn('[auto-clean] run failed:', (err as Error)?.message ?? err)
    }
  }
  setTimeout(() => {
    void tick()
    setInterval(() => void tick(), EVERY_MS)
  }, FIRST_RUN_DELAY_MS)
}
