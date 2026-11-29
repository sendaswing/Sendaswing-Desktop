import { ipcMain, app } from 'electron'
import { readFile, writeFile, rename, mkdir } from 'fs/promises'
import { join, dirname } from 'path'
import log from 'electron-log/main'

/**
 * Player profiles (Home screen player card). Stored as one JSON file in the
 * app's data folder (%APPDATA%\sendaswing-desktop\players.json) so they survive
 * reinstalls and can be backed up or copied to another PC by hand.
 *
 * The renderer owns the shape (see renderer store/playerStore.ts); main only
 * reads and writes the list. Writes go to a temp file first, then replace the
 * real file, so a crash mid-save never leaves a half-written file.
 */
const PLAYERS_PATH = join(app.getPath('userData'), 'players.json')

async function loadPlayers(): Promise<unknown[]> {
  try {
    const raw = await readFile(PLAYERS_PATH, 'utf-8')
    const data = JSON.parse(raw)
    return Array.isArray(data?.players) ? data.players : []
  } catch (err: any) {
    if (err?.code !== 'ENOENT') log.warn('[players] could not read players.json:', err?.message ?? err)
    return []
  }
}

async function savePlayers(players: unknown[]): Promise<boolean> {
  if (!Array.isArray(players)) return false
  try {
    await mkdir(dirname(PLAYERS_PATH), { recursive: true })
    const tmp = PLAYERS_PATH + '.tmp'
    await writeFile(tmp, JSON.stringify({ version: 1, players }, null, 2), 'utf-8')
    await rename(tmp, PLAYERS_PATH)
    return true
  } catch (err: any) {
    log.error('[players] could not save players.json:', err?.message ?? err)
    return false
  }
}

export function registerPlayerHandlers(): void {
  ipcMain.handle('players:load', () => loadPlayers())
  ipcMain.handle('players:save', (_e, players: unknown[]) => savePlayers(players))
}
