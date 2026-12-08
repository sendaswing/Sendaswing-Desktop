import { ipcMain, app, BrowserWindow, safeStorage, shell, net } from 'electron'
import { readFile, writeFile } from 'fs/promises'
import { createHash, randomBytes } from 'crypto'
import { hostname } from 'os'
import { join } from 'path'
import log from 'electron-log/main'

/**
 * One account for sendaswing.com and the app (v1.0.1, D25). Talks to the
 * "Sendaswing Connect" WordPress plugin (wordpress/sas-connect in this repo).
 *
 * Log in with sendaswing.com:
 *  1. Make a random verifier; send only its SHA-256 (challenge) to /connect/start → code + page URL.
 *  2. Open that page in a small locked window (this site only, no Node, no preload). The window
 *     gets a FRESH, signed-out session every time (Dec 5 2026, BEEF: it used the SaS tab's saved
 *     session, so after one golfer signed up, "New golfer" only offered to link that golfer again).
 *     The golfer logs in or signs up with the site's own forms and presses "Link this PC". The app
 *     never sees a password.
 *  3. The page lands on ...&done=1 (or /connect/status says approved) → /connect/exchange with the
 *     verifier → a device token, kept encrypted with Windows' own protection (safeStorage).
 * Guests never link; nothing is sent for them.
 *
 * Accounts are kept in <userData>/online-accounts.json keyed by account id; a local profile points
 * at one with PlayerProfile.onlineAccountId.
 */

/** A new in-memory (signed-out) session for each log-in window; nothing persists after it closes */
const freshPartition = (): string => `sas-connect-${Date.now()}-${randomBytes(4).toString('hex')}`
const FILE = (): string => join(app.getPath('userData'), 'online-accounts.json')
const CONNECT_TIMEOUT_MS = 15 * 60_000

/** The site to talk to: MAIN_VITE_SAS_SITE in .env (e.g. the staging copy while testing), else sendaswing.com. */
export function siteUrl(): string {
  const env = (import.meta.env as unknown as Record<string, unknown>)['MAIN_VITE_SAS_SITE']
  const v = typeof env === 'string' && /^https:\/\/[^/]+$/.test(env.trim().replace(/\/+$/, '')) ? env.trim().replace(/\/+$/, '') : ''
  return v || 'https://sendaswing.com'
}

export interface OnlineAccount {
  accountId: string
  username: string
  email: string
  displayName: string
  termsVersion: string
  linkedAt: string
  site: string
}

interface StoredAccount extends OnlineAccount { token: string /* base64 of safeStorage-encrypted token, or 'plain:' + token */ }
interface AccountsFile { version: 1; accounts: Record<string, StoredAccount> }

async function readAccounts(): Promise<AccountsFile> {
  try {
    const f = JSON.parse(await readFile(FILE(), 'utf-8')) as AccountsFile
    if (f && typeof f.accounts === 'object') return f
  } catch { /* none yet */ }
  return { version: 1, accounts: {} }
}

async function writeAccounts(f: AccountsFile): Promise<void> {
  await writeFile(FILE(), JSON.stringify(f, null, 2), 'utf-8')
}

function sealToken(token: string): string {
  if (safeStorage.isEncryptionAvailable()) return safeStorage.encryptString(token).toString('base64')
  return 'plain:' + token
}
function openToken(sealed: string): string {
  if (sealed.startsWith('plain:')) return sealed.slice(6)
  try { return safeStorage.decryptString(Buffer.from(sealed, 'base64')) } catch { return '' }
}

/** The device token for a linked account on this PC, or null (lessons.ts). */
export async function accountToken(accountId: string): Promise<string | null> {
  const a = (await readAccounts()).accounts[String(accountId)]
  const t = a ? openToken(a.token) : ''
  return t || null
}

const publicPart = (a: StoredAccount): OnlineAccount => {
  const { token: _t, ...rest } = a
  void _t
  return rest
}

const b64url = (b: Buffer): string => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/** Call the Sendaswing Connect plugin (also used by lessons.ts). */
export async function sasApi<T>(path: string, init: { method?: string; body?: unknown; token?: string } = {}): Promise<{ status: number; json: T | null }> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (init.body !== undefined) headers['Content-Type'] = 'application/json'
  if (init.token) headers['X-SAS-Token'] = init.token
  // Cache-buster: WordPress.com caches anonymous GETs at its edge
  const sep = path.includes('?') ? '&' : '?'
  const url = `${siteUrl()}/wp-json/sas/v1${path}${init.method && init.method !== 'GET' ? '' : `${sep}_=${Date.now()}`}`
  const res = await net.fetch(url, {
    method: init.method ?? 'GET',
    headers,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: 'no-store'
  })
  let json: T | null = null
  try { json = (await res.json()) as T } catch { /* not JSON */ }
  return { status: res.status, json }
}

let connecting: Promise<ConnectResult> | null = null

export type ConnectResult =
  | { ok: true; account: OnlineAccount }
  | { ok: false; code: 'cancelled' | 'offline' | 'expired' | 'error'; error: string }

/** Open the locked log-in window and link this PC to the account the golfer logs into. */
function connect(parent: BrowserWindow): Promise<ConnectResult> {
  if (connecting) return connecting
  connecting = doConnect(parent).finally(() => { connecting = null })
  return connecting
}

async function doConnect(parent: BrowserWindow): Promise<ConnectResult> {
  const verifier = b64url(randomBytes(32))
  const challenge = b64url(createHash('sha256').update(verifier).digest())
  let start: { status: number; json: { code?: string; url?: string } | null }
  try {
    start = await sasApi('/connect/start', { method: 'POST', body: { challenge, deviceName: hostname().slice(0, 80) } })
  } catch (err) {
    log.warn('[online] start failed:', (err as Error)?.message ?? err)
    return { ok: false, code: 'offline', error: 'Can’t reach sendaswing.com. Check the internet connection and try again.' }
  }
  const code = start.json?.code
  const url = start.json?.url
  if (start.status !== 200 || !code || !url) {
    return { ok: false, code: 'error', error: start.status === 429 ? 'Too many tries. Wait a minute and try again.' : 'sendaswing.com didn’t answer as expected. Try again later.' }
  }
  const origin = new URL(siteUrl()).origin
  const sameSite = (u: string): boolean => { try { return new URL(u).origin === origin } catch { return false } }

  return new Promise<ConnectResult>((resolve) => {
    let settled = false
    const win = new BrowserWindow({
      parent, modal: true, width: 500, height: 860, resizable: false, minimizable: false, maximizable: false,
      title: 'Sendaswing: sign up or log in', autoHideMenuBar: true, backgroundColor: '#1C2521', show: false,
      webPreferences: { partition: freshPartition(), sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: !app.isPackaged }
    })
    win.removeMenu()
    win.once('ready-to-show', () => win.show())

    // Locked: only this site's pages; links elsewhere (or new windows like the Terms) open in the browser
    const guard = (e: Electron.Event, u: string): void => {
      if (!sameSite(u)) { e.preventDefault(); if (/^https:\/\//.test(u)) void shell.openExternal(u) }
    }
    win.webContents.on('will-navigate', guard)
    win.webContents.on('will-redirect', guard)
    win.webContents.setWindowOpenHandler(({ url: u }) => {
      if (/^https:\/\//.test(u)) void shell.openExternal(u)
      return { action: 'deny' }
    })

    const finish = (r: ConnectResult): void => {
      if (settled) return
      settled = true
      clearInterval(poll)
      clearTimeout(timeout)
      if (!win.isDestroyed()) win.destroy()
      resolve(r)
    }

    let exchanging = false
    const exchange = async (): Promise<void> => {
      if (exchanging || settled) return
      exchanging = true
      try {
        const ex = await sasApi<{ token?: string; account?: Omit<OnlineAccount, 'linkedAt' | 'site'> }>('/connect/exchange', { method: 'POST', body: { code, verifier } })
        if (ex.status === 409) { exchanging = false; return } // not approved yet
        if (ex.status !== 200 || !ex.json?.token || !ex.json.account) {
          finish({ ok: false, code: 'error', error: 'Linking didn’t finish. Try again.' })
          return
        }
        const account: OnlineAccount = { ...ex.json.account, linkedAt: new Date().toISOString(), site: siteUrl() }
        const f = await readAccounts()
        f.accounts[account.accountId] = { ...account, token: sealToken(ex.json.token) }
        await writeAccounts(f)
        log.info(`[online] linked account ${account.accountId} (${account.username})`)
        finish({ ok: true, account })
      } catch (err) {
        exchanging = false
        log.warn('[online] exchange failed:', (err as Error)?.message ?? err)
      }
    }

    const onUrl = (u: string): void => { if (sameSite(u) && u.includes('/app-connect') && /[?&]done=1\b/.test(u)) void exchange() }
    win.webContents.on('did-navigate', (_e, u) => onUrl(u))
    win.webContents.on('did-redirect-navigation', (_e, u) => onUrl(u))

    // Backup: ask the site every 3 s whether the code was approved (in case the page change is missed)
    const poll = setInterval(async () => {
      try {
        const s = await sasApi<{ status?: string }>(`/connect/status?code=${encodeURIComponent(code)}`)
        if (s.json?.status === 'approved') void exchange()
        if (s.json?.status === 'expired') finish({ ok: false, code: 'expired', error: 'The log-in window timed out. Try again.' })
      } catch { /* offline for a moment */ }
    }, 3000)
    const timeout = setTimeout(() => finish({ ok: false, code: 'expired', error: 'The log-in window timed out. Try again.' }), CONNECT_TIMEOUT_MS)
    win.on('closed', () => {
      // Closing the window right after "Link this PC" still links: give the exchange a moment
      if (settled) return
      setTimeout(() => { void exchange().finally(() => finish({ ok: false, code: 'cancelled', error: 'Log-in window closed.' })) }, 300)
    })

    void win.loadURL(url)
  })
}

export function registerOnlineHandlers(win: BrowserWindow): void {
  ipcMain.handle('online:site', () => siteUrl())
  ipcMain.handle('online:connect', () => connect(win))
  ipcMain.handle('online:accounts', async () => Object.values((await readAccounts()).accounts).map(publicPart))

  /** Refresh one account's details from the site (username/email changes); unlinked tokens are forgotten. */
  ipcMain.handle('online:me', async (_e, accountId: string) => {
    const f = await readAccounts()
    const a = f.accounts[String(accountId)]
    if (!a) return { ok: false, error: 'Not linked' }
    try {
      const r = await sasApi<{ account?: Omit<OnlineAccount, 'linkedAt' | 'site'>; stats?: unknown }>('/me', { token: openToken(a.token) })
      if (r.status === 401) { delete f.accounts[a.accountId]; await writeAccounts(f); return { ok: false, unlinked: true, error: 'This PC was unlinked on sendaswing.com' } }
      if (r.status !== 200 || !r.json?.account) return { ok: false, error: 'sendaswing.com didn’t answer' }
      f.accounts[a.accountId] = { ...a, ...r.json.account }
      await writeAccounts(f)
      return { ok: true, account: publicPart(f.accounts[a.accountId]), stats: r.json.stats ?? null }
    } catch {
      return { ok: false, offline: true, error: 'Offline' }
    }
  })

  /**
   * Send the golfer's numbers to their member page (Dec 3 2026, plugin 0.3.0): rating, per-club
   * averages, sessions, trend, records. Numbers only, a few KB. Offline = skipped quietly; the next
   * push carries everything anyway.
   */
  ipcMain.handle('online:push', async (_e, accountId: string, summary: unknown) => {
    const f = await readAccounts()
    const a = f.accounts[String(accountId)]
    if (!a || !summary || typeof summary !== 'object') return { ok: false, error: 'Not linked' }
    const body = JSON.stringify(summary)
    if (body.length > 200_000) return { ok: false, error: 'Summary too big' }
    try {
      const r = await sasApi<{ ok?: boolean }>('/stats', { method: 'POST', body: summary, token: openToken(a.token) })
      if (r.status === 401) { delete f.accounts[a.accountId]; await writeAccounts(f); return { ok: false, unlinked: true, error: 'This PC was unlinked on sendaswing.com' } }
      return r.status === 200 && r.json?.ok ? { ok: true } : { ok: false, error: `sendaswing.com answered ${r.status}` }
    } catch {
      return { ok: false, offline: true, error: 'Offline' }
    }
  })

  /** Unlink this PC: revoke the token on the site (best effort) and forget it here. */
  ipcMain.handle('online:unlink', async (_e, accountId: string) => {
    const f = await readAccounts()
    const a = f.accounts[String(accountId)]
    if (!a) return { ok: true }
    try { await sasApi('/unlink', { method: 'POST', body: {}, token: openToken(a.token) }) } catch { /* offline: still forget it here */ }
    delete f.accounts[a.accountId]
    await writeAccounts(f)
    return { ok: true }
  })
}
