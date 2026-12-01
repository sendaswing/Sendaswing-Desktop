/**
 * Windows' built-in text reading (Windows.Media.Ocr) through one Windows
 * PowerShell process that stays open (starting PowerShell per image would
 * cost ~1 s). Nothing to install on English Windows: the OCR language comes
 * with the language pack. If it's missing, `ready` resolves with an error and
 * the screen reader shows how to add it.
 *
 * Protocol: we write one JSON line {id, path}; it answers one JSON line
 * {id, ok, lines:[{words:[{t,x,y,w,h}]}]} (pixels of that image).
 * The process runs at Below Normal priority so it never competes with capture.
 * Must be Windows PowerShell 5.1 (powershell.exe): PowerShell 7 can't load
 * WinRT types this way.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process'
import { writeFileSync, mkdirSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import type { OcrLine } from '../../../shared/screenTiles'

const SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
try { [System.Diagnostics.Process]::GetCurrentProcess().PriorityClass = 'BelowNormal' } catch {}
function Say($o) { [Console]::Out.WriteLine(($o | ConvertTo-Json -Depth 8 -Compress)); [Console]::Out.Flush() }
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
  $null = [Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
  $null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
  $null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics, ContentType = WindowsRuntime]
  $null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
  $null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
  $asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation` + '`' + String.raw`1' })[0]
  function Await($op, [Type]$type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $t.Wait(-1) | Out-Null; $t.Result }
  $engine = $null
  try { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new('en-US')) } catch {}
  if ($engine -eq $null) { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() }
  if ($engine -eq $null) { Say @{ ready = $false; error = 'no-ocr' }; exit 0 }
  Say @{ ready = $true; lang = $engine.RecognizerLanguage.LanguageTag; max = [Windows.Media.Ocr.OcrEngine]::MaxImageDimension }
} catch { Say @{ ready = $false; error = $_.Exception.Message }; exit 0 }
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($line -eq $null) { break }
  $req = $null; $stream = $null; $bmp = $null
  try {
    $req = $line | ConvertFrom-Json
    $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($req.path)) ([Windows.Storage.StorageFile])
    $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bmp = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $res = Await ($engine.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
    $lines = New-Object System.Collections.ArrayList
    foreach ($l in $res.Lines) {
      $words = New-Object System.Collections.ArrayList
      foreach ($w in $l.Words) { $r = $w.BoundingRect; [void]$words.Add(@{ t = $w.Text; x = $r.X; y = $r.Y; w = $r.Width; h = $r.Height }) }
      [void]$lines.Add(@{ words = $words.ToArray() })
    }
    Say @{ id = $req.id; ok = $true; lines = $lines.ToArray() }
  } catch {
    $id = 0; if ($req -ne $null) { $id = $req.id }
    Say @{ id = $id; ok = $false; error = $_.Exception.Message }
  } finally {
    # Always let go of the picture, so Sendaswing can delete it
    if ($bmp -ne $null) { try { $bmp.Dispose() } catch {} }
    if ($stream -ne $null) { try { $stream.Dispose() } catch {} }
  }
}
`

export interface OcrReady { ok: boolean; error?: string; lang?: string; max?: number }

/** One word list per image, or an error. */
export class WindowsOcr {
  private proc: ChildProcessWithoutNullStreams | null = null
  private buf = ''
  private nextId = 1
  private waiting = new Map<number, (r: { ok: boolean; lines?: OcrLine[]; error?: string }) => void>()
  private readyResolve: ((r: OcrReady) => void) | null = null
  ready: Promise<OcrReady> = Promise.resolve({ ok: false, error: 'not started' })
  info: OcrReady = { ok: false, error: 'not started' }

  start(): Promise<OcrReady> {
    if (this.proc) return this.ready
    if (process.platform !== 'win32') {
      this.info = { ok: false, error: 'Screen reading uses Windows\' built-in OCR (Windows only)' }
      this.ready = Promise.resolve(this.info)
      return this.ready
    }
    const dir = join(tmpdir(), 'sendaswing-scan')
    mkdirSync(dir, { recursive: true })
    const script = join(dir, 'ocr.ps1')
    // UTF-8 with BOM so Windows PowerShell 5.1 reads the script correctly
    writeFileSync(script, '﻿' + SCRIPT, 'utf8')
    this.ready = new Promise((resolve) => { this.readyResolve = resolve })
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script], { windowsHide: true })
    this.proc = p
    p.stdout.setEncoding('utf8')
    p.stdout.on('data', (d: string) => this.onData(d))
    p.stderr.on('data', () => { /* PowerShell progress noise */ })
    p.on('error', (err) => this.finish({ ok: false, error: `PowerShell could not start: ${err.message}` }))
    p.on('exit', () => {
      this.proc = null
      this.finish({ ok: false, error: 'OCR stopped' })
      for (const cb of this.waiting.values()) cb({ ok: false, error: 'OCR stopped' })
      this.waiting.clear()
    })
    setTimeout(() => this.finish({ ok: false, error: 'Windows OCR took too long to start' }), 20000)
    return this.ready
  }

  stop(): void {
    this.proc?.stdin.end()
    this.proc?.kill()
    this.proc = null
  }

  private finish(r: OcrReady): void {
    if (!this.readyResolve) return
    this.info = r
    this.readyResolve(r)
    this.readyResolve = null
  }

  private onData(d: string): void {
    this.buf += d
    let nl: number
    while ((nl = this.buf.indexOf('\n')) >= 0) {
      const text = this.buf.slice(0, nl).trim()
      this.buf = this.buf.slice(nl + 1)
      if (!text.startsWith('{')) continue
      let msg: any
      try { msg = JSON.parse(text) } catch { continue }
      if ('ready' in msg) {
        this.finish(msg.ready ? { ok: true, lang: msg.lang, max: msg.max } : { ok: false, error: msg.error })
        continue
      }
      const cb = this.waiting.get(msg.id)
      if (!cb) continue
      this.waiting.delete(msg.id)
      cb(msg.ok ? { ok: true, lines: normalise(msg.lines) } : { ok: false, error: msg.error })
    }
  }

  /** Read one PNG file. */
  async read(path: string): Promise<{ ok: boolean; lines?: OcrLine[]; error?: string }> {
    const r = await this.ready
    if (!r.ok || !this.proc) return { ok: false, error: r.error ?? 'OCR not running' }
    const id = this.nextId++
    return new Promise((resolve) => {
      const t = setTimeout(() => { this.waiting.delete(id); resolve({ ok: false, error: 'OCR timed out' }) }, 15000)
      this.waiting.set(id, (res) => { clearTimeout(t); resolve(res) })
      this.proc!.stdin.write(JSON.stringify({ id, path }) + '\n')
    })
  }
}

/** ConvertTo-Json turns one-item arrays into objects in some cases: put them back. */
function normalise(lines: unknown): OcrLine[] {
  const arr = (v: unknown): any[] => (Array.isArray(v) ? v : v ? [v] : [])
  return arr(lines).map((l: any) => ({
    words: arr(l?.words).map((w: any) => ({ t: String(w.t ?? ''), x: Number(w.x) || 0, y: Number(w.y) || 0, w: Number(w.w) || 0, h: Number(w.h) || 0 }))
  }))
}
