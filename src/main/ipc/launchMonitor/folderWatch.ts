/**
 * Export folder: watches the folder a launch monitor's software saves CSV
 * exports to (Trackman, FSX, Uneekor, FS Golf, Rapsodo, SkyTrak, Garmin …).
 * Files already there when watching starts are left alone; new rows added to
 * a file afterwards, and every row of a new file, become shots.
 *
 * fs.watch on Windows can miss or double events (and doesn't work on some
 * network drives), so it only speeds things up: a 3-second check of each
 * file's size and time is what decides.
 */
import { promises as fsp, watch, type FSWatcher } from 'fs'
import { join, basename, extname } from 'path'
import { readCsv, type LaunchMonitorConfig } from '../../../shared/launchMonitor'
import type { ConnectorHost } from './host'

type Cfg = LaunchMonitorConfig['folder']

interface Seen { size: number; mtimeMs: number; rows: number }

const POLL_MS = 3000
const EXTS = new Set(['.csv', '.tsv', '.txt'])

export class FolderWatch {
  private cfg: Cfg | null = null
  private watcher: FSWatcher | null = null
  private poll: ReturnType<typeof setInterval> | null = null
  private seen = new Map<string, Seen>()
  /** Size each file had at the last look: a file is read only once it stops growing (no half-written rows) */
  private lastSize = new Map<string, number>()
  private busy = false
  private again = false
  private shots = 0

  constructor(private host: ConnectorHost) {}

  async start(cfg: Cfg): Promise<void> {
    this.stop()
    if (!cfg.dir) {
      this.host.status('folder', { state: 'error', detail: 'Choose the folder your launch monitor saves exports to' })
      return
    }
    this.cfg = { ...cfg }
    try {
      await fsp.access(cfg.dir)
    } catch {
      this.host.status('folder', { state: 'error', detail: `Can't open ${cfg.dir}` })
      this.cfg = null
      return
    }
    // What's there now is history: remember it without importing
    await this.scan(true)
    if (!this.cfg) return
    try {
      this.watcher = watch(cfg.dir, () => { void this.scan(false) })
      this.watcher.on('error', () => { this.watcher?.close(); this.watcher = null })
    } catch { /* polling still works */ }
    this.poll = setInterval(() => { void this.scan(false) }, POLL_MS)
    this.host.status('folder', { state: 'listening', detail: `Watching ${cfg.dir}`, shots: this.shots })
  }

  stop(): void {
    this.watcher?.close()
    this.watcher = null
    if (this.poll) clearInterval(this.poll)
    this.poll = null
    this.seen.clear()
    this.lastSize.clear()
    this.cfg = null
    this.host.status('folder', { state: 'off', detail: 'Off' })
  }

  private async scan(initial: boolean): Promise<void> {
    if (this.busy) { this.again = true; return }
    this.busy = true
    try {
      do {
        this.again = false
        await this.scanOnce(initial)
        initial = false
      } while (this.again && this.cfg)
    } finally {
      this.busy = false
    }
  }

  private async scanOnce(initial: boolean): Promise<void> {
    const cfg = this.cfg
    if (!cfg) return
    let names: string[]
    try {
      names = await fsp.readdir(cfg.dir)
    } catch {
      this.host.status('folder', { state: 'error', detail: `Can't read ${cfg.dir} any more` })
      return
    }
    for (const name of names) {
      if (!EXTS.has(extname(name).toLowerCase()) || name.startsWith('~$')) continue
      const full = join(cfg.dir, name)
      let st
      try { st = await fsp.stat(full) } catch { continue }
      if (!st.isFile() || st.size > 50 * 1024 * 1024) continue
      const prev = this.seen.get(full)
      if (prev && prev.size === st.size && prev.mtimeMs === st.mtimeMs) continue
      if (!initial && this.lastSize.get(full) !== st.size) {
        // Still being written (or just appeared): look again on the next pass
        this.lastSize.set(full, st.size)
        continue
      }
      this.lastSize.set(full, st.size)
      let text: string
      try { text = await fsp.readFile(full, 'utf8') } catch { continue } // still being written: next pass
      const read = readCsv(text)
      const rows = read.shots.length
      if (initial || (prev && rows < prev.rows)) {
        // History, or the file was rewritten shorter: nothing new to add
        this.seen.set(full, { size: st.size, mtimeMs: st.mtimeMs, rows })
        continue
      }
      const fresh = read.shots.slice(prev?.rows ?? 0)
      this.seen.set(full, { size: st.size, mtimeMs: st.mtimeMs, rows })
      if (!fresh.length) continue
      const device = `${read.format} · ${basename(name)}`
      for (const s of fresh) {
        this.shots++
        this.host.shot({
          connector: 'folder',
          device,
          club: s.club,
          clubRaw: s.clubRaw,
          metrics: s.metrics,
          extra: s.extra,
          at: new Date().toISOString()
        })
      }
      this.host.status('folder', { shots: this.shots, lastShotAt: new Date().toISOString(), detail: `Watching ${cfg.dir} · last: ${basename(name)}` })
    }
  }
}
