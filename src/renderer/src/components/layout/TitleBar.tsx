import React, { useEffect, useState } from 'react'
import { Minus, Square, X } from 'lucide-react'
import { cn } from '../../lib/utils/cn'

export function TitleBar() {
  const api = (window as any).electronAPI?.titlebar
  // "Beta 1" from a version like 1.0.0-beta.1 (Dec 2 2026); full version + build on hover
  const [ver, setVer] = useState<{ label: string; title: string } | null>(null)
  useEffect(() => {
    Promise.resolve((window as any).electronAPI?.appInfo?.get?.()).then((i: Record<string, string> | undefined) => {
      if (!i?.version) return
      const beta = i.version.match(/-beta\.(\d+)/)
      setVer({ label: beta ? `Beta ${beta[1]}` : `v${i.version}`, title: `Version ${i.version} · ${i.build}` })
    }).catch(() => {})
  }, [])

  return (
    <div className="drag-region h-9 flex items-center justify-between bg-forest-950 border-b border-gold-500/10 px-4 select-none shrink-0">
      <div className="flex items-center gap-2">
        <div className="w-3 h-3 rounded-full bg-gold-500 opacity-90" />
        <span className="text-xs font-semibold text-gold-300/80 tracking-widest uppercase">Sendaswing</span>
        {ver && <span title={ver.title} className="px-1.5 py-px rounded bg-gold-500/15 text-[10px] font-semibold text-gold-400 tracking-wide">{ver.label}</span>}
      </div>
      <div className="no-drag flex items-center">
        <TitleBarButton onClick={() => api?.minimize()} title="Minimize">
          <Minus size={12} />
        </TitleBarButton>
        <TitleBarButton onClick={() => api?.maximize()} title="Maximize">
          <Square size={11} />
        </TitleBarButton>
        <TitleBarButton onClick={() => api?.close()} title="Close" danger>
          <X size={12} />
        </TitleBarButton>
      </div>
    </div>
  )
}

function TitleBarButton({
  children,
  onClick,
  title,
  danger
}: {
  children: React.ReactNode
  onClick: () => void
  title: string
  danger?: boolean
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={cn(
        'w-8 h-8 flex items-center justify-center rounded transition-colors text-white/50',
        danger ? 'hover:bg-red-500/80 hover:text-white' : 'hover:bg-white/10 hover:text-white'
      )}
    >
      {children}
    </button>
  )
}
