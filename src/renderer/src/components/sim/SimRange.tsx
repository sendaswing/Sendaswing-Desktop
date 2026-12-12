import React from 'react'

/** The Sim's slider: gold fill up to the thumb on a grey track (styles: .sim-range in globals.css). */
export function SimRange({ min, max, step, value, onChange, dim }: { min: number; max: number; step: number; value: number; onChange: (v: number) => void; dim?: boolean }) {
  const fill = max > min ? Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)) : 0
  return (
    <input
      type="range" min={min} max={max} step={step} value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className={`sim-range ${dim ? 'sim-range-dim' : ''}`}
      style={{ '--fill': `${fill}%` } as React.CSSProperties}
    />
  )
}
