import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { ErrorBoundary, logToMain } from './components/common/ErrorBoundary'
import './globals.css'

// Any error the screen doesn't catch goes to main.log (Dec 2 2026)
window.addEventListener('error', (e) => logToMain('error', `${e.message} at ${e.filename}:${e.lineno}\n${e.error?.stack ?? ''}`))
window.addEventListener('unhandledrejection', (e) => logToMain('error', `Unhandled promise: ${(e.reason as any)?.stack ?? e.reason}`))

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
)
