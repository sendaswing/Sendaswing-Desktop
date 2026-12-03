/**
 * Send from phone: Home shows a QR code; the phone opens it, picks videos, and
 * they arrive here through the Sendaswing relay (Cloudflare, see phoneRelay.ts),
 * so phone and PC can be on any networks. Each finished file lands in the
 * phone inbox and is handed to the renderer, which Quick Imports it for the
 * golfer the code was made for (convert:quick deletes the inbox copy afterwards).
 *
 * Relay only, on purpose: if the relay isn't set up or is down, the card just
 * says so. (A same-Wi-Fi server existed briefly on Nov 28 and was removed.)
 * Nothing talks to the relay until "Generate QR code" is clicked, and the code
 * closes itself after 15 quiet minutes (phoneRelay.ts).
 *
 * Nothing gets lost (D23, Dec 2 2026): each inbox video has a note beside it
 * (`<video>.json`: original name, golfer, tries). A video only leaves the inbox
 * after a successful import (`finishPhoneInboxFile`). At launch the renderer
 * asks `phone:pending` for anything left over (app closed mid-import, a failed
 * conversion) and imports it again for the same golfer, up to MAX_TRIES launches.
 */
import { ipcMain, app, type BrowserWindow } from 'electron'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'fs'
import { join } from 'path'
import { hostname } from 'os'
import log from 'electron-log/main'
import { initRelay, relayConfigured, startRelay, stopRelay, relayUsage, currentRelay } from './phoneRelay'

let win: BrowserWindow | null = null

/** Where phone uploads land before Quick Import converts them into the Swing Database. */
export function phoneInboxDir(): string {
  const dir = join(app.getPath('userData'), 'phone-inbox')
  mkdirSync(dir, { recursive: true })
  return dir
}

export function isPhoneInboxFile(filePath: string): boolean {
  return filePath.toLowerCase().startsWith(phoneInboxDir().toLowerCase())
}

/** "1764370000000-IMG_0042.MOV" → "IMG_0042.MOV" */
export function phoneOriginalName(fileName: string): string {
  return fileName.replace(/^\d{10,}-/, '')
}

/** A leftover video is retried at this many launches, then left in the inbox for a person to look at. */
const MAX_TRIES = 3

/** Inbox videos already handed to the import queue this app run (never hand one out twice). */
const handedOut = new Set<string>()

function notify(channel: string, payload: unknown): void {
  if (channel === 'phone:received') {
    const p = (payload as { path?: string })?.path
    if (p) handedOut.add(p.toLowerCase())
  }
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
}

interface InboxNote { name?: string; player?: string | null; receivedAt?: number; tries?: number }

function readNote(videoPath: string): InboxNote | null {
  try { return JSON.parse(readFileSync(`${videoPath}.json`, 'utf8')) as InboxNote } catch { return null }
}

const isNote = (name: string): boolean => name.toLowerCase().endsWith('.json')
const isPart = (name: string): boolean => name.toLowerCase().endsWith('.part')

/**
 * Tidy the inbox WITHOUT touching videos: only half-downloaded `.part` files
 * older than a day and notes whose video is gone. Videos leave only through a
 * successful import (or by hand).
 */
function cleanInbox(): void {
  try {
    const dir = phoneInboxDir()
    const cutoff = Date.now() - 24 * 60 * 60 * 1000
    for (const name of readdirSync(dir)) {
      const p = join(dir, name)
      try {
        if (isPart(name) && statSync(p).mtimeMs < cutoff) unlinkSync(p)
        else if (isNote(name) && !existsSync(p.slice(0, -'.json'.length))) unlinkSync(p)
      } catch { /* ignore */ }
    }
  } catch { /* ignore */ }
}

/** The import worked: the inbox video and its note can go. Called by convert:quick. */
export function finishPhoneInboxFile(videoPath: string): void {
  try { unlinkSync(videoPath) } catch { /* ignore */ }
  try { unlinkSync(`${videoPath}.json`) } catch { /* ignore */ }
}

/**
 * Videos left in the inbox from an earlier run, each with the golfer it was sent
 * for. Each call counts a try; after MAX_TRIES a video is skipped (kept, logged).
 */
function pendingInbox(): Array<{ path: string; name: string; player: string | null }> {
  const out: Array<{ path: string; name: string; player: string | null }> = []
  try {
    cleanInbox()
    const dir = phoneInboxDir()
    for (const file of readdirSync(dir)) {
      if (isNote(file) || isPart(file)) continue
      const p = join(dir, file)
      if (handedOut.has(p.toLowerCase())) continue
      const note = readNote(p) ?? {}
      const tries = (note.tries ?? 0) + 1
      if (tries > MAX_TRIES) {
        log.warn('[phone] leaving inbox video alone after', MAX_TRIES, 'tries:', p)
        continue
      }
      try { writeFileSync(`${p}.json`, JSON.stringify({ ...note, tries })) } catch { /* ignore */ }
      handedOut.add(p.toLowerCase())
      out.push({ path: p, name: note.name ?? phoneOriginalName(file), player: typeof note.player === 'string' ? note.player : null })
    }
  } catch (err) {
    log.warn('[phone] could not read the inbox', err)
  }
  if (out.length) log.info('[phone] finishing', out.length, 'video(s) left in the inbox')
  return out
}

type StartResult =
  | { ok: true; url: string; expiresAt: number; closesAt: number; host: string; player: string | null }
  | { ok: false; code: 'not-configured' | 'unavailable'; error: string }

async function start(fresh: boolean, player: unknown): Promise<StartResult> {
  if (!relayConfigured()) {
    return { ok: false, code: 'not-configured', error: 'Phone upload isn’t set up on this PC yet (MAIN_VITE_RELAY_TOKEN in .env).' }
  }
  try {
    cleanInbox()
    const s = await startRelay(fresh, typeof player === 'string' && player ? player : null)
    return { ok: true, url: s.url, expiresAt: s.expiresAt, closesAt: s.closesAt, host: hostname(), player: s.player }
  } catch (err) {
    log.warn('[phone] relay unavailable', err)
    return { ok: false, code: 'unavailable', error: err instanceof Error ? err.message : String(err) }
  }
}

export function registerPhoneUploadHandlers(mainWindow: BrowserWindow): void {
  win = mainWindow
  initRelay({ notify, inboxDir: phoneInboxDir })
  ipcMain.handle('phone:start', (_e, player?: unknown) => start(false, player))
  ipcMain.handle('phone:new-key', (_e, player?: unknown) => start(true, player))
  ipcMain.handle('phone:status', () => {
    const s = currentRelay()
    return s ? { open: true, url: s.url, expiresAt: s.expiresAt, closesAt: s.closesAt, host: hostname(), player: s.player } : { open: false, configured: relayConfigured() }
  })
  ipcMain.handle('phone:pending', () => pendingInbox())
  ipcMain.handle('phone:stop', () => {
    stopRelay()
    return true
  })
  ipcMain.handle('phone:usage', async () => {
    if (!relayConfigured()) return { ok: false, error: 'not configured' }
    try {
      return { ok: true, ...(await relayUsage()) }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })
}
