import React from 'react'

/** Send a line to main.log (falls back to the console outside Electron). */
export function logToMain(level: 'info' | 'warn' | 'error', msg: string): void {
  try {
    const api = (window as any).electronAPI
    if (api?.log) api.log(level, msg)
    else console[level](msg)
  } catch { /* ignore */ }
}

/**
 * Catches a screen error (Dec 2 2026): instead of a blank window, show what
 * broke with a Reload button, and write the error + where it happened to
 * main.log so it can be fixed.
 */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    logToMain('error', `Screen error: ${error?.stack ?? error}\nIn:${info?.componentStack ?? ''}`)
  }

  render(): React.ReactNode {
    if (!this.state.error) return this.props.children
    return (
      <div style={{ position: 'fixed', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0f1512', color: '#f3e6c4', fontFamily: 'sans-serif' }}>
        <div style={{ maxWidth: 640, padding: 24 }}>
          <h1 style={{ fontSize: 20, marginBottom: 8 }}>Something went wrong on this screen</h1>
          <p style={{ fontSize: 13, opacity: 0.7, marginBottom: 12 }}>
            The details were saved to the log file. Your swings and profiles are safe.
          </p>
          <pre style={{ fontSize: 11, whiteSpace: 'pre-wrap', background: 'rgba(255,255,255,0.05)', padding: 10, borderRadius: 6, maxHeight: 240, overflow: 'auto' }}>
            {String(this.state.error?.message ?? this.state.error)}
          </pre>
          <button
            onClick={() => window.location.reload()}
            style={{ marginTop: 14, padding: '8px 16px', borderRadius: 8, background: '#c9a15a', color: '#0f1512', fontWeight: 600, border: 0, cursor: 'pointer' }}
          >
            Reload
          </button>
        </div>
      </div>
    )
  }
}
