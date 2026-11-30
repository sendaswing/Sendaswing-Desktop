/**
 * System Check numbers for Home: CPU, RAM and GPU usage.
 *
 *   CPU  — from os.cpus() time counters, as the change since the last request
 *          (Home asks every 2 s, so it's a 2-second average).
 *   RAM  — os.totalmem / os.freemem, plus how much this app itself uses.
 *   GPU  — Windows only: one hidden PowerShell process reads the
 *          "GPU Engine … 3D Utilization Percentage" counters every 2 s (the
 *          same numbers Task Manager shows) and prints them. It starts the
 *          first time Home asks and stops after 15 s with no requests, so
 *          nothing runs while Home isn't showing.
 */
import { ipcMain, app } from 'electron'
import os from 'os'
import { spawn, type ChildProcess } from 'child_process'
import log from 'electron-log/main'

export interface SystemStats {
  /** 0–100 */
  cpuPct: number
  cpuModel: string
  cores: number
  ramUsedBytes: number
  ramTotalBytes: number
  /** Memory used by Sendaswing Desktop itself (all its processes) */
  appRamBytes: number
  /** 0–100, null while unknown / not on Windows */
  gpuPct: number | null
  gpuName: string | null
}

// ── CPU ──────────────────────────────────────────────────────────────────────

function cpuTimes(): { idle: number; total: number } {
  let idle = 0
  let total = 0
  for (const c of os.cpus()) {
    const t = c.times
    idle += t.idle
    total += t.user + t.nice + t.sys + t.irq + t.idle
  }
  return { idle, total }
}

let lastCpu = cpuTimes()
let lastCpuPct = 0

function cpuPct(): number {
  const now = cpuTimes()
  const dTotal = now.total - lastCpu.total
  const dIdle = now.idle - lastCpu.idle
  // Too soon after the last read: keep the previous number
  if (dTotal > 0 && dTotal > os.cpus().length * 200) {
    lastCpuPct = Math.max(0, Math.min(100, (1 - dIdle / dTotal) * 100))
    lastCpu = now
  }
  return lastCpuPct
}

// ── GPU (Windows) ────────────────────────────────────────────────────────────

const GPU_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
$inv = [Globalization.CultureInfo]::InvariantCulture
$n = (Get-CimInstance Win32_VideoController | Where-Object { $_.Name -notmatch 'Basic Display|Remote|Virtual' } | Select-Object -ExpandProperty Name) -join ' + '
[Console]::Out.WriteLine('NAME:' + $n)
[Console]::Out.Flush()
while ($true) {
  $v = -1
  try {
    $s = (Get-Counter '\\GPU Engine(*engtype_3D)\\Utilization Percentage' -ErrorAction Stop).CounterSamples
    $v = ($s | Measure-Object -Property CookedValue -Sum).Sum
  } catch { $v = -1 }
  [Console]::Out.WriteLine('GPU:' + ([double]$v).ToString($inv))
  [Console]::Out.Flush()
  Start-Sleep -Seconds 2
}
`

let gpuProc: ChildProcess | null = null
let gpuPct: number | null = null
let gpuName: string | null = null
let gpuFailed = false
let lastRequest = 0
let idleTimer: NodeJS.Timeout | null = null

function stopGpu(): void {
  if (idleTimer) { clearInterval(idleTimer); idleTimer = null }
  if (gpuProc) {
    try { gpuProc.kill() } catch { /* already gone */ }
    gpuProc = null
  }
}

function startGpu(): void {
  if (process.platform !== 'win32' || gpuProc || gpuFailed) return
  try {
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', GPU_SCRIPT], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore']
    })
    gpuProc = p
    let buf = ''
    p.stdout?.setEncoding('utf8')
    p.stdout?.on('data', (chunk: string) => {
      buf += chunk
      let i: number
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim()
        buf = buf.slice(i + 1)
        if (line.startsWith('NAME:')) gpuName = line.slice(5).trim() || null
        else if (line.startsWith('GPU:')) {
          const v = Number(line.slice(4))
          gpuPct = Number.isFinite(v) && v >= 0 ? Math.min(100, v) : null
        }
      }
    })
    p.on('error', (err) => {
      log.warn('[system] GPU counter process failed:', err.message)
      gpuFailed = true
      gpuProc = null
    })
    p.on('exit', () => { if (gpuProc === p) gpuProc = null })
  } catch (err) {
    log.warn('[system] could not start GPU counters:', err)
    gpuFailed = true
    return
  }
  // Stop when Home stops asking
  idleTimer = setInterval(() => {
    if (Date.now() - lastRequest > 15_000) stopGpu()
  }, 5_000)
}

// ── IPC ──────────────────────────────────────────────────────────────────────

function appRamBytes(): number {
  try {
    return app.getAppMetrics().reduce((n, m) => n + (m.memory?.workingSetSize ?? 0) * 1024, 0)
  } catch {
    return 0
  }
}

export function registerSystemStatsHandlers(): void {
  ipcMain.handle('system:stats', (): SystemStats => {
    lastRequest = Date.now()
    startGpu()
    const cpus = os.cpus()
    const total = os.totalmem()
    return {
      cpuPct: cpuPct(),
      cpuModel: (cpus[0]?.model ?? '').replace(/\s+/g, ' ').trim(),
      cores: cpus.length,
      ramUsedBytes: total - os.freemem(),
      ramTotalBytes: total,
      appRamBytes: appRamBytes(),
      gpuPct,
      gpuName
    }
  })
  app.on('will-quit', stopGpu)
}
