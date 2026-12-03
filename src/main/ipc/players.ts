import { ipcMain, app } from 'electron'
import { readFile, writeFile, rename, mkdir, copyFile, unlink } from 'fs/promises'
import { existsSync } from 'fs'
import { join, dirname } from 'path'
import log from 'electron-log/main'

/**
 * Player profiles (Home screen player card). Stored as one JSON file in the
 * app's data folder (%APPDATA%\sendaswing-desktop\players.json) so they survive
 * reinstalls and can be backed up or copied to another PC by hand.
 *
 * The renderer owns the shape (see renderer store/playerStore.ts); main only
 * reads and writes the list.
 *
 * Safe saves (Dec 2 2026, Beta 1 fix 5):
 *  - saves run one at a time (a queue), each through its OWN temp file, then
 *    replace the real file in one step: quick edits can't overwrite each other
 *    and a crash mid-save never leaves a half-written file;
 *  - before each save the current good file is copied to players.json.bak;
 *  - a players.json that can't be read is never overwritten: it's renamed to
 *    players.corrupt-<time>.json and the backup is loaded instead;
 *  - a failed save answers false (the Profile screen says so and keeps your edits).
 */
const PLAYERS_PATH = join(app.getPath('userData'), 'players.json')
const BACKUP_PATH = PLAYERS_PATH + '.bak'

async function readList(path: string): Promise<unknown[] | null> {
  const raw = await readFile(path, 'utf-8')
  const data = JSON.parse(raw)
  if (Array.isArray(data?.players)) return data.players
  if (Array.isArray(data)) return data
  throw new Error('not a players file')
}

async function loadPlayers(): Promise<unknown[]> {
  try {
    return (await readList(PLAYERS_PATH)) ?? []
  } catch (err: any) {
    if (err?.code === 'ENOENT') {
      // No file: the backup if there is one (a save that died between steps), else nobody yet
      if (existsSync(BACKUP_PATH)) {
        try { return (await readList(BACKUP_PATH)) ?? [] } catch { /* fall through */ }
      }
      return []
    }
    // Unreadable: keep it aside (never overwrite the only copy) and use the backup
    log.error('[players] players.json could not be read:', err?.message ?? err)
    const aside = join(dirname(PLAYERS_PATH), `players.corrupt-${Date.now()}.json`)
    try { await rename(PLAYERS_PATH, aside); log.warn('[players] kept the unreadable file as', aside) } catch { /* ignore */ }
    if (existsSync(BACKUP_PATH)) {
      try {
        const list = (await readList(BACKUP_PATH)) ?? []
        log.warn('[players] loaded the backup (players.json.bak) instead')
        return list
      } catch (e: any) {
        log.error('[players] the backup could not be read either:', e?.message ?? e)
      }
    }
    return []
  }
}

let queue: Promise<unknown> = Promise.resolve()
let seq = 0

function savePlayers(players: unknown[]): Promise<boolean> {
  if (!Array.isArray(players)) return Promise.resolve(false)
  const run = queue.then(async () => {
    const tmp = `${PLAYERS_PATH}.${process.pid}.${++seq}.tmp`
    try {
      await mkdir(dirname(PLAYERS_PATH), { recursive: true })
      await writeFile(tmp, JSON.stringify({ version: 1, players }, null, 2), 'utf-8')
      // Keep the last good copy before replacing it
      if (existsSync(PLAYERS_PATH)) {
        try {
          await readList(PLAYERS_PATH)
          await copyFile(PLAYERS_PATH, BACKUP_PATH)
        } catch { /* current file unreadable: don't let it replace a good backup */ }
      }
      await rename(tmp, PLAYERS_PATH)
      return true
    } catch (err: any) {
      log.error('[players] could not save players.json:', err?.message ?? err)
      try { if (existsSync(tmp)) await unlink(tmp) } catch { /* ignore */ }
      return false
    }
  })
  queue = run.catch(() => {})
  return run
}

export function registerPlayerHandlers(): void {
  ipcMain.handle('players:load', () => loadPlayers())
  ipcMain.handle('players:save', (_e, players: unknown[]) => savePlayers(players))
}
