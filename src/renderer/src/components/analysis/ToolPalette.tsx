import React from 'react'
import { MousePointer, Minus, ArrowRight, Circle, Triangle, Pencil, Trash2 } from 'lucide-react'
import { useAnalysisStore } from '../../store/analysisStore'
import { TOOL_COLORS, TOOL_DEFINITIONS, STROKE_WIDTHS } from '../../lib/drawing/tools'
import { cn } from '../../lib/utils/cn'
import { ArtIcon } from '../common/ArtIcon'
import { scAngle } from '../common/artIcons'

const ICONS: Record<string, React.ComponentType<any>> = {
  MousePointer, Minus, ArrowRight, Circle, Triangle, Pencil
}

export function ToolPalette() {
  const { activeTool, activeStyle, setActiveTool, setActiveStyle, clearCurrentLayerAnnotations } = useAnalysisStore()

  return (
    <div className="flex flex-col gap-3 p-2 bg-surface-800 border-r border-gold-500/10 w-12 shrink-0">
      {TOOL_DEFINITIONS.map((tool) => {
        const Icon = ICONS[tool.icon]
        return (
          <button
            key={tool.type}
            onClick={() => setActiveTool(tool.type === activeTool ? null : tool.type)}
            title={tool.label}
            className={cn(
              'w-8 h-8 flex items-center justify-center rounded transition-colors',
              activeTool === tool.type
                ? 'bg-gold-500/30 text-gold-400 ring-1 ring-gold-500/60'
                : 'text-white/40 hover:text-white/80 hover:bg-white/5'
            )}
          >
            {/* Angle tool: the gold angle art (Dec 4 2026) */}
            {tool.type === 'angle' ? <ArtIcon src={scAngle} size={16} /> : Icon && <Icon size={14} />}
          </button>
        )
      })}

      {/* Stroke width picker */}
      <div className="border-t border-white/10 pt-2 flex flex-col items-center gap-2">
        {STROKE_WIDTHS.map((w) => (
          <button
            key={w}
            onClick={() => setActiveStyle({ strokeWidth: w })}
            title={`Line weight ${w}`}
            className={cn(
              'w-8 h-6 flex items-center justify-center rounded transition-colors',
              activeStyle.strokeWidth === w
                ? 'bg-gold-500/20 ring-1 ring-gold-500/60'
                : 'hover:bg-white/5'
            )}
          >
            <div
              className="w-5 rounded-full bg-white/60"
              style={{ height: Math.max(1, w / 2) }}
            />
          </button>
        ))}
      </div>

      {/* Color picker */}
      <div className="border-t border-white/10 pt-2 flex flex-col gap-1">
        {TOOL_COLORS.map((color) => (
          <button
            key={color}
            onClick={() => setActiveStyle({ color })}
            className={cn(
              'w-6 h-6 rounded-full mx-auto transition-transform',
              activeStyle.color === color ? 'scale-125 ring-2 ring-white/50' : 'hover:scale-110'
            )}
            style={{ background: color }}
            title={color}
          />
        ))}
      </div>

      <div className="mt-auto border-t border-white/10 pt-2">
        <button
          onClick={clearCurrentLayerAnnotations}
          title="Clear all annotations"
          className="w-8 h-8 flex items-center justify-center rounded text-white/30 hover:text-red-400 hover:bg-red-400/10 transition-colors"
        >
          <Trash2 size={13} />
        </button>
      </div>
    </div>
  )
}
