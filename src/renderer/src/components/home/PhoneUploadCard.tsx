import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Smartphone, RefreshCw, Loader2, QrCode, X } from 'lucide-react'
import { makeQrMatrix, qrSvgPath } from '../../lib/qr/qrcode'
import { cn } from '../../lib/utils/cn'
import { usePlayerStore } from '../../store/playerStore'

const api = (): any => (window as any).electronAPI

/** player = the golfer the code was made for; their folder gets every video (null = Guest) */
type Open = { url: string; expiresAt: number; closesAt: number; player: string | null }
type StartResult =
  | ({ ok: true; host: string } & Open)
  | { ok: false; code: 'not-configured' | 'unavailable'; error: string }
type Usage = { ok: true; objects: number; bytes: number; limitBytes: number } | { ok: false; error: string }

interface Activity { name: string; state: 'receiving' | 'received' | 'failed'; pct?: number }

function fmtBytes(n: number): string {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1)} GB`
  if (n >= 1024 ** 2) return `${Math.round(n / 1024 ** 2)} MB`
  if (n >= 1024) return `${Math.round(n / 1024)} KB`
  return `${n} B`
}

function fmtLeft(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function QrSvg({ text, size, className }: { text: string; size: number; className?: string }) {
  const { path, n } = useMemo(() => {
    const m = makeQrMatrix(text)
    return { path: qrSvgPath(m, 4), n: m.length + 8 }
  }, [text])
  return (
    <svg viewBox={`0 0 ${n} ${n}`} width={size} height={size} shapeRendering="crispEdges" className={cn('rounded-md', className)} aria-label="QR code">
      <rect width={n} height={n} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  )
}

/**
 * "Send from phone". Opening this card (Home's From phone button) makes a code
 * on the Sendaswing relay (Cloudflare) straight away, or shows the one that's
 * already open; nothing talks to the relay until the card is opened. After
 * Close (or an error) a "New QR code" button makes another. The code closes itself after 15 quiet minutes (a phone
 * opening it or sending a video restarts the clock), or with Close. Videos are
 * Quick Imported for the golfer who was picked when the code was made (D23),
 * even if someone else is picked by the time they arrive. If the golfer changes
 * while a code is open, the card says so and offers a new code for the new one.
 * (AppShell listens for phone:received.)
 * Up to 400 MB per code.
 */
export function PhoneUploadCard({ compact = false, onClose }: {
  compact?: boolean
  /** Called after Close, so Home can fold the From phone panel away */
  onClose?: () => void
}) {
  const [open, setOpen] = useState<Open | null>(null)
  const [error, setError] = useState<{ code: string; error: string } | null>(null)
  const [usage, setUsage] = useState<Usage | null>(null)
  const [busy, setBusy] = useState(false)
  const [activity, setActivity] = useState<Activity | null>(null)
  const [now, setNow] = useState(Date.now())
  const activePlayer = usePlayerStore((s) => s.activePlayer) ?? null
  const who = (p: string | null): string => p ?? 'Guest'

  const refreshUsage = (): void => {
    api()?.phone?.usage?.().then((u: Usage) => setUsage(u)).catch(() => setUsage(null))
  }

  /** Pick up a code that's already open (e.g. after switching tabs) and its latest close time. */
  const refreshStatus = (): void => {
    api()?.phone?.status?.().then((s: any) => {
      if (s?.open) setOpen({ url: s.url, expiresAt: s.expiresAt, closesAt: s.closesAt, player: s.player ?? null })
      else setOpen(null)
    }).catch(() => {})
  }

  const generate = async (fresh = false): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      // Read the golfer at the moment of the click (not a stale render value)
      const player = usePlayerStore.getState().activePlayer ?? null
      const r: StartResult = fresh ? await api().phone.newKey(player) : await api().phone.start(player)
      if (r.ok) {
        setOpen({ url: r.url, expiresAt: r.expiresAt, closesAt: r.closesAt, player: r.player ?? null })
        refreshUsage()
      } else {
        setOpen(null)
        setError({ code: r.code, error: r.error })
      }
    } catch (err) {
      setError({ code: 'unavailable', error: String(err) })
    } finally {
      setBusy(false)
    }
  }

  const close = (): void => {
    void api()?.phone?.stop?.()
    setOpen(null)
    onClose?.()
  }

  // Opening the card is the click: show the open code, or make one right away
  const autoStarted = useRef(false)
  useEffect(() => {
    api()?.phone?.status?.().then((s: any) => {
      if (s?.open) {
        setOpen({ url: s.url, expiresAt: s.expiresAt, closesAt: s.closesAt, player: s.player ?? null })
      } else if (!autoStarted.current) {
        autoStarted.current = true
        void generate()
      }
    }).catch(() => {
      if (!autoStarted.current) { autoStarted.current = true; void generate() }
    })
    const offClosed = api()?.phone?.onClosed?.(() => setOpen(null))
    const offActivity = api()?.phone?.onActivity?.((a: Activity) => {
      setActivity(a)
      refreshStatus()
      if (a.state === 'received') refreshUsage()
    })
    return () => { offClosed?.(); offActivity?.() }
  }, [])

  // Countdown tick while a code is open; re-sync with the main process every 15 s
  // (a phone opening the link pushes the close time later).
  useEffect(() => {
    if (!open) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    const s = setInterval(refreshStatus, 15_000)
    return () => { clearInterval(t); clearInterval(s) }
  }, [open !== null])

  // Clear "Got …" after a few seconds
  useEffect(() => {
    if (!activity || activity.state === 'receiving') return
    const t = setTimeout(() => setActivity(null), 5000)
    return () => clearTimeout(t)
  }, [activity])

  const qrSize = compact ? 168 : 152

  return (
    <div className={cn('flex flex-col items-center gap-2 text-center', compact && 'w-56')}>
      <div className="flex items-center gap-1.5 text-sm font-semibold text-white/85">
        <Smartphone size={15} className="text-white/50" /> Send from your phone
      </div>

      {busy ? (
        <div style={{ width: qrSize, height: qrSize }} className="flex items-center justify-center rounded-md bg-white/5">
          <Loader2 size={18} className="animate-spin text-white/40" />
        </div>
      ) : open ? (
        <>
          <QrSvg text={open.url} size={qrSize} />
          <p className="text-xs text-white/75">Videos go to <span className="font-semibold text-white">{who(open.player)}</span></p>
          {open.player !== activePlayer && (
            <div className="max-w-[16rem] rounded-md border border-amber-400/40 bg-amber-400/10 px-2 py-1.5 text-[11px] text-amber-200">
              This code is for {who(open.player)}, but {who(activePlayer)} is picked now.
              <button
                onClick={() => generate(true)}
                className="mt-1 block w-full rounded bg-amber-400/20 px-2 py-0.5 font-medium text-amber-100 hover:bg-amber-400/30"
              >
                New code for {who(activePlayer)}
              </button>
            </div>
          )}
          <p className="text-[11px] text-white/45">Scan with the phone’s camera. Any Wi-Fi or cellular.</p>
          <p className="text-[10px] text-white/30">
            Closes in {fmtLeft(open.closesAt - now)} · up to 400 MB
            {usage && usage.ok && usage.bytes > 64 * 1024 ? ` · ${fmtBytes(usage.bytes)} on relay` : ''}
          </p>
        </>
      ) : (
        // After Close or an error: a faded sample code with a button to make a new one
        <button
          onClick={() => generate()}
          style={{ width: qrSize, height: qrSize }}
          className="group relative rounded-md overflow-hidden"
          title="Make a QR code for sending videos from a phone"
        >
          <QrSvg text="https://sendaswing.com" size={qrSize} className="opacity-15 blur-[1.5px] group-hover:opacity-25 transition-opacity" />
          <span className="absolute inset-0 flex flex-col items-center justify-center gap-1.5">
            <QrCode size={22} className="text-white/80" />
            <span className="px-2.5 py-1 rounded-md bg-surface-800/90 border border-white/15 text-xs font-medium text-white/85 group-hover:border-white/35">
              {error ? 'Try again' : 'New QR code'}
            </span>
          </span>
        </button>
      )}

      {!open && !busy && (
        error ? (
          <p className={cn('text-xs max-w-[16rem]', error.code === 'not-configured' ? 'text-white/50' : 'text-red-300/90')}>
            {error.code === 'not-configured' ? error.error : `Phone upload is unavailable right now. ${error.error}`}
          </p>
        ) : (
          <p className="text-[11px] text-white/40 max-w-[16rem]">Pick videos on your phone and they import here. Any Wi-Fi or cellular.</p>
        )
      )}

      {activity && (
        <p className={cn('text-xs max-w-[16rem] truncate',
          activity.state === 'failed' ? 'text-red-300/90' : activity.state === 'received' ? 'text-accent-400' : 'text-white/70')}>
          {activity.state === 'receiving'
            ? `Receiving ${activity.name}${activity.pct !== undefined ? ` · ${Math.round(activity.pct * 100)}%` : '…'}`
            : activity.state === 'received' ? `Got ${activity.name}, importing` : `${activity.name} didn’t arrive`}
        </p>
      )}

      {open && !busy && (
        <div className="flex items-center gap-3">
          <button
            onClick={() => generate(true)}
            title="Make a new code. The old one stops working."
            className="flex items-center gap-1 text-[11px] text-white/35 hover:text-white/70"
          >
            <RefreshCw size={11} /> New code
          </button>
          <button
            onClick={close}
            title="Close the code now. Phones can’t send until you make a new one."
            className="flex items-center gap-1 text-[11px] text-white/35 hover:text-white/70"
          >
            <X size={11} /> Close
          </button>
        </div>
      )}
    </div>
  )
}
