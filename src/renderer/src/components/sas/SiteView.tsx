import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, RotateCw, X, Home, ExternalLink, Lock, WifiOff } from 'lucide-react'
import { cn } from '../../lib/utils/cn'

/**
 * SaS tab → Website: sendaswing.com inside the app (the whole SaS tab until Dec 4 2026; lessons
 * are now native, see SasView.tsx).
 *
 * Uses Electron's <webview> (not an iframe) so the site works even if it sends
 * "don't frame me" headers. The webview has its own saved session
 * (persist:sendaswing), so a student stays signed in between launches. The main
 * process locks it down (no Node, https only) and opens non-sendaswing.com
 * popups in the default browser — see setupSasWebview in src/main/index.ts.
 *
 * AppShell keeps this view mounted after the first visit (just hidden), so
 * switching tabs doesn't reload the page or lose a half-filled form.
 *
 * Later (ROADMAP): a native "Send swings" panel for uploading up to 2 swings +
 * lesson notes lives alongside the site in this tab.
 */
export const SENDASWING_HOME = 'https://sendaswing.com/'
/** Must match SAS_PARTITION in src/main/index.ts. */
const SAS_PARTITION = 'persist:sendaswing'

function displayUrl(url: string): string {
  try {
    const u = new URL(url)
    const path = u.pathname === '/' ? '' : u.pathname
    return u.hostname.replace(/^www\./, '') + path + (u.search || '')
  } catch {
    return url
  }
}

function ToolButton({
  onClick, disabled, title, children
}: { onClick: () => void; disabled?: boolean; title: string; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      className="w-8 h-8 flex items-center justify-center rounded-md text-white/60 hover:text-white hover:bg-white/10 transition-colors disabled:opacity-30 disabled:hover:bg-transparent"
    >
      {children}
    </button>
  )
}

/** `open` = a page to show (changes when the SaS tab asks for another page, e.g. How to record). */
export function SiteView({ open }: { open?: { url: string; n: number } | null }) {
  const ref = useRef<any>(null) // Electron.WebviewTag
  const readyRef = useRef(false)
  const [startUrl] = useState(open?.url ?? SENDASWING_HOME)
  const [url, setUrl] = useState(startUrl)
  const [title, setTitle] = useState('Send a Swing')
  const [loading, setLoading] = useState(true)
  const [canBack, setCanBack] = useState(false)
  const [canForward, setCanForward] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const syncNav = useCallback(() => {
    const wv = ref.current
    if (!wv || !readyRef.current) return
    try {
      setCanBack(wv.canGoBack())
      setCanForward(wv.canGoForward())
      setUrl(wv.getURL() || SENDASWING_HOME)
    } catch { /* not attached yet */ }
  }, [])

  useEffect(() => {
    const wv = ref.current
    if (!wv) return
    const onReady = () => { readyRef.current = true; syncNav() }
    const onStart = () => { setLoading(true); setError(null) }
    const onStop = () => { setLoading(false); syncNav() }
    const onNav = () => syncNav()
    const onTitle = (e: any) => setTitle(e.title || 'Send a Swing')
    const onFail = (e: any) => {
      // -3 = aborted (a new navigation replaced this one) — not a real error
      if (!e.isMainFrame || e.errorCode === -3) return
      setLoading(false)
      setError(e.errorDescription || 'The page could not be loaded')
    }
    wv.addEventListener('dom-ready', onReady)
    wv.addEventListener('did-start-loading', onStart)
    wv.addEventListener('did-stop-loading', onStop)
    wv.addEventListener('did-navigate', onNav)
    wv.addEventListener('did-navigate-in-page', onNav)
    wv.addEventListener('page-title-updated', onTitle)
    wv.addEventListener('did-fail-load', onFail)
    return () => {
      wv.removeEventListener('dom-ready', onReady)
      wv.removeEventListener('did-start-loading', onStart)
      wv.removeEventListener('did-stop-loading', onStop)
      wv.removeEventListener('did-navigate', onNav)
      wv.removeEventListener('did-navigate-in-page', onNav)
      wv.removeEventListener('page-title-updated', onTitle)
      wv.removeEventListener('did-fail-load', onFail)
    }
  }, [syncNav])

  // Another page asked for (the first one is the webview's src)
  const firstOpen = useRef(open?.n)
  useEffect(() => {
    if (!open || open.n === firstOpen.current) return
    const wv = ref.current
    if (wv && readyRef.current) { try { wv.loadURL(open.url) } catch { /* not ready */ } }
  }, [open])

  const call = (fn: (wv: any) => void) => {
    const wv = ref.current
    if (!wv || !readyRef.current) return
    try { fn(wv) } catch { /* webview not ready */ }
  }

  const goHome = () => { setError(null); call((wv) => wv.loadURL(SENDASWING_HOME)) }
  const retry = () => { setError(null); call((wv) => wv.reload()) }
  // window.open from the app goes through main's window-open handler → default browser
  const openInBrowser = () => window.open(url || SENDASWING_HOME)

  return (
    <div className="h-full flex flex-col bg-surface-900">
      {/* Toolbar */}
      <div className="relative h-11 shrink-0 flex items-center gap-1 px-2 bg-surface-800 border-b border-white/5">
        <ToolButton title="Back" disabled={!canBack} onClick={() => call((wv) => wv.goBack())}><ArrowLeft size={16} /></ToolButton>
        <ToolButton title="Forward" disabled={!canForward} onClick={() => call((wv) => wv.goForward())}><ArrowRight size={16} /></ToolButton>
        {loading
          ? <ToolButton title="Stop loading" onClick={() => call((wv) => wv.stop())}><X size={16} /></ToolButton>
          : <ToolButton title="Reload" onClick={() => call((wv) => wv.reload())}><RotateCw size={15} /></ToolButton>}
        <ToolButton title="sendaswing.com home" onClick={goHome}><Home size={15} /></ToolButton>

        <div
          className="flex-1 min-w-0 mx-2 h-8 flex items-center gap-2 px-3 rounded-md bg-surface-900 border border-white/5"
          title={url}
        >
          <Lock size={12} className="text-gold-400/80 shrink-0" />
          <span className="text-xs text-white/70 truncate">{displayUrl(url)}</span>
          <span className="flex-1" />
          <span className="text-[11px] text-white/30 truncate max-w-[40%] hidden lg:block">{title}</span>
        </div>

        <ToolButton title="Open in your web browser" onClick={openInBrowser}><ExternalLink size={15} /></ToolButton>

        {loading && (
          <div className="absolute left-0 right-0 bottom-0 h-0.5 overflow-hidden">
            <div className="h-full w-1/3 bg-amber-400/80 animate-[sasload_1.1s_ease-in-out_infinite]" />
          </div>
        )}
      </div>

      {/* Site */}
      <div className="relative flex-1 min-h-0">
        <webview
          ref={ref}
          src={startUrl}
          partition={SAS_PARTITION}
          // React needs a string here; any value turns popups on (main decides where they go)
          allowpopups={'true' as any}
          className={cn('absolute inset-0 w-full h-full', error && 'invisible')}
        />
        {error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center px-6">
            <WifiOff size={30} className="text-white/25" />
            <p className="text-sm font-semibold text-white/80">Couldn't open sendaswing.com</p>
            <p className="text-xs text-white/45 max-w-sm">Check this PC's internet connection, then try again. ({error})</p>
            <div className="flex gap-2 mt-1">
              <button onClick={retry} className="px-4 py-2 rounded-lg bg-accent-500 text-black text-sm font-semibold hover:bg-accent-400 transition-colors">Try again</button>
              <button onClick={openInBrowser} className="px-4 py-2 rounded-lg border border-white/15 text-sm text-white/75 hover:text-white hover:border-white/30 transition-colors">Open in browser</button>
            </div>
          </div>
        )}
      </div>

      <style>{`@keyframes sasload { 0% { transform: translateX(-100%) } 100% { transform: translateX(300%) } }`}</style>
    </div>
  )
}
