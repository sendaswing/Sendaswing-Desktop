/**
 * Wrong golfer? Fix it (D23, Dec 2 2026, Brendan). Three tools:
 *
 *   swings:move-session  every swing of one golfer on one day → another golfer
 *                        (Home: the Move button on a golfer row)
 *   swings:move-swing    one swing (every angle) → another golfer
 *                        (Home: the move button on a swing card; also used for
 *                        any player change made through the swing editors)
 *   swings:rename-golfer a profile was renamed: rename their folder too
 *
 * Videos move through the Swing Database rules (swingStore.ts): a whole day
 * moves as one folder rename when the other golfer has nothing that day;
 * otherwise each swing goes through retagSwing (next free numbers, FO + DL
 * together, undone on failure). Scorecard shots of the day (or of the swing)
 * move with them (scorecard.ts) and the result lists the golfer-days the
 * renderer must regrade, so the shots are graded against the new golfer's own
 * numbers. Swing ↔ shot links in the index follow.
 */
import { ipcMain } from 'electron'
import { existsSync, mkdirSync, readdirSync, rmdirSync } from 'fs'
import { rename } from 'fs/promises'
import { join, extname, basename } from 'path'
import log from 'electron-log/main'
import {
  swingRoot, playerFolderName, parseFileName, retagSwing, getSwing,
  moveIndexPrefix, moveIndexEntry, relinkShots, indexPlayer
} from './swingStore'
import { moveScorecardShots, renameScorecardGolfer } from './scorecard'

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/
const VIDEO = /\.(mp4|mov|webm|m4v|avi|mkv)$/i

type Renames = Array<{ from: string; to: string }>
type Regrade = Array<{ player: string | null; date: string }>
export type MoveResult = { ok: true; renames: Renames; regrade: Regrade; moved: number } | { ok: false; error: string }

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()

function videosIn(dir: string): string[] {
  try { return readdirSync(dir).filter((n) => VIDEO.test(n)) } catch { return [] }
}

/** Remove a folder (and then its parent) if the move left it empty. */
function tidy(dir: string): void {
  for (const d of [dir, join(dir, '..')]) {
    try { if (!same(d, swingRoot()) && readdirSync(d).length === 0) rmdirSync(d) } catch { /* not empty */ }
  }
}

function friendly(err: any): string {
  const busy = err?.code === 'EBUSY' || err?.code === 'EPERM'
  return busy
    ? 'A video in that session is in use (open in Analyze or another program?). Close it and try again.'
    : String(err?.message ?? err)
}

/** Every swing of `from` on `date` → `to`. */
export async function moveSession(from: string | null, date: string, to: string | null): Promise<MoveResult> {
  if (!ISO_DAY.test(date)) return { ok: false, error: 'That session isn’t in a dated folder.' }
  const root = swingRoot()
  const fromF = playerFolderName(from)
  const toF = playerFolderName(to)
  if (same(fromF, toF)) return { ok: true, renames: [], regrade: [], moved: 0 }
  const src = join(root, fromF, date)
  if (!existsSync(src)) return { ok: false, error: 'That session’s folder is no longer there.' }
  const dst = join(root, toF, date)
  const renames: Renames = []

  try {
    if (!existsSync(dst)) {
      // The other golfer has nothing that day: move the whole folder in one step
      mkdirSync(join(root, toF), { recursive: true })
      const vids = videosIn(src)
      await rename(src, dst)
      for (const v of vids) renames.push({ from: join(src, v), to: join(dst, v) })
      await moveIndexPrefix(`${fromF}/${date}`, `${toF}/${date}`, to)
    } else {
      // Both have swings that day: move swing by swing (next free numbers there)
      for (let guard = 0; guard < 2000; guard++) {
        const next = videosIn(src).find((n) => parseFileName(n))
        if (!next) break
        const r = await retagSwing(join(src, next), { player: to })
        if (!r.ok) return { ok: false, error: `Stopped after moving ${renames.length} clip(s): ${r.error}` }
        renames.push(...r.renames)
      }
      // Videos renamed by hand (not app names): move as they are, never over another file
      for (const n of videosIn(src)) {
        let target = join(dst, n)
        for (let i = 2; existsSync(target); i++) target = join(dst, `${basename(n, extname(n))} (${i})${extname(n)}`)
        await rename(join(src, n), target)
        await moveIndexEntry(join(src, n), target, to)
        renames.push({ from: join(src, n), to: target })
      }
    }
  } catch (err: any) {
    log.warn('[golfer] move session failed:', err?.message ?? err)
    return { ok: false, error: friendly(err) }
  }

  let regrade: Regrade = []
  try {
    regrade = await moveScorecardShots(from, to, date)
    await relinkShots(from, to, date)
  } catch (err: any) {
    log.warn('[golfer] scorecard move failed:', err?.message ?? err)
  }
  tidy(src)
  log.info('[golfer] moved session', `${fromF}/${date}`, '→', toF, `(${renames.length} clips)`)
  return { ok: true, renames, regrade, moved: renames.length }
}

/** One swing (every angle of it) → `to`, with any Scorecard shots tied to it. */
export async function moveSwing(absPath: string, to: string | null): Promise<MoveResult> {
  const info = await getSwing(absPath)
  // Whose it is now comes from the folder it's in (<Player>/<date>/file)
  const from = indexPlayer(basename(join(absPath, '..', '..')))
  const date = basename(join(absPath, '..'))
  const r = await retagSwing(absPath, { player: to })
  if (!r.ok) return r
  // Shots tied to any clip of this swing (FO and DL usually share them)
  const ids = new Set<string>()
  for (const link of info?.shots ?? []) if (link.date === date) ids.add(link.id)
  for (const x of r.renames) {
    const moved = await getSwing(x.to)
    for (const link of moved?.shots ?? []) if (link.date === date) ids.add(link.id)
  }
  let regrade: Regrade = []
  if (ids.size && ISO_DAY.test(date)) {
    try {
      regrade = await moveScorecardShots(from, to, date, ids)
      await relinkShots(from, to, date, ids)
    } catch (err: any) {
      log.warn('[golfer] moving the swing’s shots failed:', err?.message ?? err)
    }
  }
  return { ok: true, renames: r.renames, regrade, moved: r.renames.length }
}

/** A profile was renamed: its folder (and every link to it) follows. */
export async function renameGolfer(oldName: string, newName: string): Promise<MoveResult> {
  const root = swingRoot()
  const oldF = playerFolderName(oldName)
  const newF = playerFolderName(newName)
  if (oldF === newF) return { ok: true, renames: [], regrade: [], moved: 0 }
  if (!indexPlayer(newName)) return { ok: false, error: 'That name can’t be used for a golfer’s folder.' }
  const src = join(root, oldF)
  if (!existsSync(src)) return { ok: true, renames: [], regrade: [], moved: 0 } // no swings yet
  const dst = join(root, newF)
  const caseOnly = same(oldF, newF)
  if (!caseOnly && existsSync(dst)) {
    return { ok: false, error: `The Swing Database already has a folder called “${newF}”. Move those swings first, or pick another name.` }
  }

  // Every video under the folder, for re-pointing open clips
  const renames: Renames = []
  try {
    for (const day of readdirSync(src)) {
      for (const v of videosIn(join(src, day))) renames.push({ from: join(src, day, v), to: join(dst, day, v) })
    }
  } catch { /* still rename */ }

  try {
    if (caseOnly) {
      // Windows ignores case in names: go through a temporary name
      const tmp = join(root, `.renaming-${Date.now()}`)
      await rename(src, tmp)
      await rename(tmp, dst)
    } else {
      await rename(src, dst)
    }
  } catch (err: any) {
    log.warn('[golfer] rename failed:', err?.message ?? err)
    return { ok: false, error: friendly(err) }
  }

  try {
    await moveIndexPrefix(oldF, newF, newName)
    await relinkShots(oldName, newName, null)
    await renameScorecardGolfer(oldName, newName)
  } catch (err: any) {
    log.warn('[golfer] rename bookkeeping failed:', err?.message ?? err)
  }
  log.info('[golfer] renamed', oldF, '→', newF)
  return { ok: true, renames, regrade: [], moved: renames.length }
}

export function registerGolferMoveHandlers(): void {
  const who = (p: unknown): string | null => (typeof p === 'string' && p.trim() ? p : null)
  ipcMain.handle('swings:move-session', (_e, from: unknown, date: unknown, to: unknown) =>
    typeof date === 'string' ? moveSession(who(from), date, who(to)) : { ok: false, error: 'No date' })
  ipcMain.handle('swings:move-swing', (_e, path: unknown, to: unknown) =>
    typeof path === 'string' ? moveSwing(path, who(to)) : { ok: false, error: 'No file' })
  ipcMain.handle('swings:rename-golfer', (_e, oldName: unknown, newName: unknown) =>
    typeof oldName === 'string' && typeof newName === 'string' && newName.trim()
      ? renameGolfer(oldName, newName.trim())
      : { ok: false, error: 'No name' })
}
