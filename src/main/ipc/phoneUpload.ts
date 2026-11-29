/**
 * Send from phone: Home shows a QR code; the phone opens it, picks videos, and
 * they arrive here through the Sendaswing relay (Cloudflare, see phoneRelay.ts),
 * so phone and PC can be on any networks. Each finished file lands in the
 * phone inbox and is handed to the renderer, which Quick Imports it for the
 * active player (convert:quick deletes the inbox copy afterwards).
 *
 * Relay only, on purpose: if the relay isn't set up or is down, the card just
 * says so. (A same-Wi-Fi server existed briefly on Nov 28 and was removed.)
 * Nothing talks to the relay until "Generate QR code" is clicked, and the code
 * closes itself after 15 quiet minutes (phoneRelay.ts).
 */
import { ipcMain, app, type BrowserWindow } from 'electron'
import { mkdirSync, readdirSync, statSync, unlinkSync } from 'fs'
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

function notify(channel: string, payload: unknown): void {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
}

/** Inbox files left behind (app closed mid-import) are removed after a day. */
function cleanInbox(): void {
  try {
    const dir = phoneInboxDir()
    const cutoff = Date.now() - 24 * 60 * 60 * 1000
    for (const name of readdirSync(dir)) {
      const p = join(dir, name)
      try { if (statSync(p).mtimeMs < cutoff) unlinkSync(p) } catch { /* ignore */ }
    }
  } catch { /* ignore */ }
}

type StartResult =
  | { ok: true; url: string; expiresAt: number; closesAt: number; host: string }
  | { ok: false; code: 'not-configured' | 'unavailable'; error: string }

async function start(fresh: boolean): Promise<StartResult> {
  if (!relayConfigured()) {
    return { ok: false, code: 'not-configured', error: 'Phone upload isn’t set up on this PC yet (MAIN_VITE_RELAY_TOKEN in .env).' }
  }
  try {
    cleanInbox()
    const s = await startRelay(fresh)
    return { ok: true, url: s.url, expiresAt: s.expiresAt, closesAt: s.closesAt, host: hostname() }
  } catch (err) {
    log.warn('[phone] relay unavailable', err)
    return { ok: false, code: 'unavailable', error: err instanceof Error ? err.message : String(err) }
  }
}

export function registerPhoneUploadHandlers(mainWindow: BrowserWindow): void {
  win = mainWindow
  initRelay({ notify, inboxDir: phoneInboxDir })
  ipcMain.handle('phone:start', () => start(false))
  ipcMain.handle('phone:new-key', () => start(true))
  ipcMain.handle('phone:status', () => {
    const s = currentRelay()
    return s ? { open: true, url: s.url, expiresAt: s.expiresAt, closesAt: s.closesAt, host: hostname() } : { open: false, configured: relayConfigured() }
  })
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
