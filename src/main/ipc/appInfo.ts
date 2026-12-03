import { ipcMain, app, shell } from 'electron'
import { dirname } from 'path'
import { type, release, totalmem, cpus } from 'os'
import log from 'electron-log/main'
import { swingRoot } from './swingStore'

/** Set at build time in electron.vite.config.ts (git commit + build date). */
declare const __BUILD_ID__: string

/**
 * Which build this is and where its log lives (Dec 2 2026, Beta 1 fix 9):
 * Settings → About & help shows it, with Open log folder and Copy diagnostics,
 * so a tester can report exactly what they ran. No golfer data is included.
 */
export function buildId(): string {
  return typeof __BUILD_ID__ !== 'undefined' ? __BUILD_ID__ : 'dev'
}

function logFile(): string {
  try { return log.transports.file.getFile().path } catch { return '' }
}

export function appInfo(): Record<string, string> {
  let root = ''
  try { root = swingRoot() } catch { /* not chosen yet */ }
  return {
    version: app.getVersion(),
    build: buildId(),
    packaged: app.isPackaged ? 'installed' : 'development',
    os: `${type()} ${release()} (${process.arch})`,
    cpu: `${cpus()[0]?.model?.trim() ?? '?'} × ${cpus().length}`,
    memory: `${Math.round(totalmem() / 1024 ** 3)} GB`,
    electron: process.versions.electron ?? '',
    chrome: process.versions.chrome ?? '',
    swingDatabase: root,
    logFile: logFile()
  }
}

export function registerAppInfoHandlers(): void {
  log.info('[app] SaS Desktop', app.getVersion(), '·', buildId(), app.isPackaged ? '(installed)' : '(development)')
  ipcMain.handle('app:info', () => appInfo())
  ipcMain.handle('app:open-logs', async () => {
    const f = logFile()
    if (!f) return false
    return (await shell.openPath(dirname(f))) === ''
  })
}
