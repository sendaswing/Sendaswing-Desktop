/**
 * The Swing Database: one folder the user picks (first launch or Settings),
 * organized so it makes sense in File Explorer without the app:
 *
 *   <Swing Database>\
 *     swing-index.json                 ← the app's index (tags, favorites, …)
 *     Brendan\
 *       2026-11-28\
 *         capture.FO.01.Driver.mp4     ← swing 1, face-on, club known at capture
 *         capture.DL.01.Driver.mp4     ← same swing, down-the-line
 *         import.01.mp4                ← Quick Import (angle unknown)
 *         import.FO.02.mp4             ← Trim & Import (angle picked)
 *     Guest\…                          ← no player picked
 *     Tour Library\                    ← Pro Library downloads, real names,
 *       Tiger Woods - FO - Driver - 2014.mp4   mirroring the Drive subfolders
 *
 * File names carry the important facts (kind, angle, swing number, club), so a
 * lost or damaged index can be rebuilt from the folders by a rescan. The index
 * (swing-index.json, plain text like V1's) holds what names can't: favorites,
 * tags, notes, the original name of an import, Drive ids of tour swings.
 */
import { ipcMain, app, dialog, shell } from 'electron'
import { existsSync, mkdirSync, readdirSync } from 'fs'
import { readFile, writeFile, rename } from 'fs/promises'
import { join, relative, sep } from 'path'
import log from 'electron-log/main'
import { getRecordingsDir, isSwingRootChosen, setSwingRoot } from './settings'

export const TOUR_FOLDER = 'Tour Library'
export const GUEST_FOLDER = 'Guest'
export const INDEX_FILE = 'swing-index.json'

export type SwingKind = 'capture' | 'import' | 'tour'

export function swingRoot(): string {
  return getRecordingsDir()
}

/** Folder-safe name for Windows: no \ / : * ? " < > |, no trailing dots/spaces. */
export function safeName(name: string): string {
  return name
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 80)
}

export function playerFolderName(player?: string | null): string {
  const n = safeName(player ?? '')
  return n && n.toLowerCase() !== TOUR_FOLDER.toLowerCase() ? n : GUEST_FOLDER
}

/** Today's date folder, YYYY-MM-DD (decision D1). */
export function todayFolderName(): string {
  const now = new Date()
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const dd = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${mm}-${dd}`
}

/** <root>/<Player>/<today>, created if needed. */
export function sessionDir(player?: string | null): string {
  const dir = join(swingRoot(), playerFolderName(player), todayFolderName())
  mkdirSync(dir, { recursive: true })
  return dir
}

// ── File names ───────────────────────────────────────────────────────────────

const CLUB_NAMES = ['Driver', 'FW', 'Hybrid', 'Iron', 'Wedge', 'Putt']
const NAME_RE = /^(capture|import)(?:\.(FO|DL|Other))?\.(\d+)(?:\.([A-Za-z]+))?\.([A-Za-z0-9]+)$/i

export interface ParsedName {
  kind: 'capture' | 'import'
  angle: string
  number: number
  club: string
  ext: string
}

function normAngle(a?: string | null): string {
  const up = (a ?? '').toUpperCase()
  if (up === 'FO' || up === 'DL') return up
  return up === 'OTHER' ? 'Other' : ''
}

function normClub(c?: string | null): string {
  const hit = CLUB_NAMES.find((x) => x.toLowerCase() === (c ?? '').toLowerCase())
  return hit ?? ''
}

/** capture.FO.01.Driver.mp4 / import.03.mp4 */
export function buildFileName(o: { kind: 'capture' | 'import'; angle?: string; number: number; club?: string; ext?: string }): string {
  const parts: string[] = [o.kind]
  const angle = normAngle(o.angle)
  if (angle) parts.push(angle)
  parts.push(String(Math.max(1, o.number)).padStart(2, '0'))
  const club = normClub(o.club)
  if (club) parts.push(club)
  return `${parts.join('.')}.${(o.ext || 'mp4').replace(/^\./, '')}`
}

export function parseFileName(name: string): ParsedName | null {
  const m = name.match(NAME_RE)
  if (!m) return null
  return {
    kind: m[1].toLowerCase() as 'capture' | 'import',
    angle: normAngle(m[2]),
    number: parseInt(m[3], 10),
    club: normClub(m[4]),
    ext: m[5]
  }
}

/** Highest swing number of this kind in a folder, + 1. */
export function nextNumber(dir: string, kind: 'capture' | 'import'): number {
  let max = 0
  try {
    for (const name of readdirSync(dir)) {
      const p = parseFileName(name)
      if (p && p.kind === kind) max = Math.max(max, p.number)
    }
  } catch { /* new folder */ }
  return max + 1
}

/** Path for a capture clip; bumps the number if that angle's file already exists. */
export function capturePath(player: string | null | undefined, angle: string, number: number, club: string, ext = 'mp4'): { path: string; number: number } {
  const dir = sessionDir(player)
  let n = Math.max(1, number)
  let p = join(dir, buildFileName({ kind: 'capture', angle, number: n, club, ext }))
  while (existsSync(p)) {
    n++
    p = join(dir, buildFileName({ kind: 'capture', angle, number: n, club, ext }))
  }
  return { path: p, number: n }
}

/** Path for the next import in today's folder. */
export function importPath(player: string | null | undefined, angle = '', club = ''): string {
  const dir = sessionDir(player)
  let n = nextNumber(dir, 'import')
  let p = join(dir, buildFileName({ kind: 'import', angle, number: n, club }))
  while (existsSync(p)) {
    n++
    p = join(dir, buildFileName({ kind: 'import', angle, number: n, club }))
  }
  return p
}

/** <root>/Tour Library/<Drive subfolders>/<name>.mp4 */
export function tourPath(folder: string, fileName: string): string {
  const segments = folder.split(/\s*\/\s*/).map(safeName).filter(Boolean)
  const dir = join(swingRoot(), TOUR_FOLDER, ...segments)
  mkdirSync(dir, { recursive: true })
  const base = safeName(fileName.replace(/\.[^.]+$/, '')) || 'swing'
  return join(dir, `${base}.mp4`)
}

// ── Index (swing-index.json in the root) ─────────────────────────────────────

export interface SwingEntry {
  kind: SwingKind
  player: string | null
  /** YYYY-MM-DD */
  date: string
  angle: string
  club: string
  number: number | null
  favorite: boolean
  tags: string[]
  notes: string
  /** Original file name of an import, or the Drive name of a tour swing. */
  originalName?: string
  /** Drive file id of a tour swing. */
  driveId?: string
  duration?: number
  fps?: number
  createdAt: string
}

interface IndexFile {
  version: 1
  /** Keyed by path relative to the root, with forward slashes. */
  swings: Record<string, SwingEntry>
}

let index: IndexFile | null = null
let indexRoot = ''
let saveChain: Promise<void> = Promise.resolve()

function relKey(absPath: string): string {
  return relative(swingRoot(), absPath).split(sep).join('/')
}

async function loadIndex(): Promise<IndexFile> {
  const root = swingRoot()
  if (index && indexRoot === root) return index
  indexRoot = root
  try {
    const raw = JSON.parse(await readFile(join(root, INDEX_FILE), 'utf-8'))
    index = { version: 1, swings: raw && typeof raw.swings === 'object' ? raw.swings : {} }
  } catch (err: any) {
    if (err?.code !== 'ENOENT') log.warn('[swings] could not read the index, starting a new one:', err?.message ?? err)
    index = { version: 1, swings: {} }
  }
  return index
}

/** Save the index (serialized; temp file + rename so a crash never leaves half a file). */
function saveIndex(): Promise<void> {
  saveChain = saveChain.then(async () => {
    if (!index) return
    const file = join(indexRoot, INDEX_FILE)
    try {
      mkdirSync(indexRoot, { recursive: true })
      await writeFile(`${file}.tmp`, JSON.stringify(index, null, 2), 'utf-8')
      await rename(`${file}.tmp`, file)
    } catch (err: any) {
      log.error('[swings] could not save the index:', err?.message ?? err)
    }
  })
  return saveChain
}

/** Record a new or changed clip in the index. Never throws (the video is what matters). */
export async function recordSwing(absPath: string, entry: Partial<SwingEntry> & { kind: SwingKind }): Promise<void> {
  try {
    const idx = await loadIndex()
    const key = relKey(absPath)
    const prev: SwingEntry | undefined = idx.swings[key]
    const defaults: SwingEntry = {
      kind: entry.kind,
      player: null,
      date: todayFolderName(),
      angle: '',
      club: '',
      number: null,
      favorite: false,
      tags: [],
      notes: '',
      createdAt: new Date().toISOString()
    }
    // Keep favorites/tags/notes from an earlier entry for the same file
    idx.swings[key] = { ...defaults, ...(prev ?? {}), ...entry }
    await saveIndex()
  } catch (err) {
    log.warn('[swings] could not record', absPath, err)
  }
}

export async function forgetSwing(absPath: string): Promise<void> {
  try {
    const idx = await loadIndex()
    delete idx.swings[relKey(absPath)]
    await saveIndex()
  } catch { /* ignore */ }
}

// ── IPC ──────────────────────────────────────────────────────────────────────

export function registerSwingStoreHandlers(): void {
  ipcMain.handle('swings:root-status', () => ({
    root: swingRoot(),
    chosen: isSwingRootChosen(),
    suggested: join(app.getPath('documents'), 'Sendaswing Swing Database')
  }))

  /** Use this folder (the suggested default, or one the user typed/picked). */
  ipcMain.handle('swings:set-root', (_e, dir: string) => {
    if (typeof dir !== 'string' || !dir.trim()) return null
    try {
      setSwingRoot(dir.trim())
      index = null
      return swingRoot()
    } catch (err) {
      log.error('[swings] could not use folder', dir, err)
      return null
    }
  })

  ipcMain.handle('swings:choose-root', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Choose where your Swing Database lives',
      defaultPath: isSwingRootChosen() ? swingRoot() : app.getPath('documents'),
      properties: ['openDirectory', 'createDirectory']
    })
    if (result.canceled || !result.filePaths[0]) return null
    setSwingRoot(result.filePaths[0])
    index = null
    return swingRoot()
  })

  ipcMain.handle('swings:open-root', async () => {
    mkdirSync(swingRoot(), { recursive: true })
    await shell.openPath(swingRoot())
  })

  /** The whole index (for My Swings / Home). */
  ipcMain.handle('swings:index', async () => {
    const idx = await loadIndex()
    return { root: swingRoot(), swings: idx.swings }
  })
}
