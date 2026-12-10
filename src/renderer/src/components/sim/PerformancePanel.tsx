import React, { useMemo, useState } from 'react'
import { Gauge, Loader2, Play } from 'lucide-react'
import { DESIGN_BIOMES, designCode, makeDesign } from '../../../../shared/course/codes'
import { getBiome } from '../../../../shared/course/biomes'
import { CourseMode } from '../../../../shared/course/types'
import type { BiomeId } from '../../../../shared/course/types'
import { loadHole } from '../../lib/sim/courseClient'

/**
 * Sim tab → Performance: how fast the course generator makes holes (in its worker, per biome) and
 * what the graphics card offers. The tree forest lab has its own frame-rate readout (Trees).
 */
interface Row {
  biome: BiomeId
  holes: number
  avgMs: number
  maxMs: number
  avgTries: number
  fallbacks: number
}

export function PerformancePanel() {
  const [rows, setRows] = useState<Row[]>([])
  const [running, setRunning] = useState<string | null>(null)
  const [holes, setHoles] = useState(9)
  const gpu = useMemo(gpuFacts, [])

  const run = async (): Promise<void> => {
    setRows([])
    const out: Row[] = []
    for (const biome of DESIGN_BIOMES) {
      setRunning(getBiome(biome).name)
      // A fresh course each run, so the worker's hole cache doesn't hide the real time.
      const code = designCode(makeDesign({ seed: (Math.random() * 0x7fffffff) | 0, biome, mode: CourseMode.Normal, count: 18 }))
      const ms: number[] = []
      let tries = 0
      let fallbacks = 0
      for (let i = 0; i < holes; i++) {
        const h = await loadHole(code, i, 16 / 9)
        ms.push(h.ms)
        tries += h.attempts
        if (h.fallback) fallbacks++
      }
      out.push({ biome, holes, avgMs: ms.reduce((a, b) => a + b, 0) / ms.length, maxMs: Math.max(...ms), avgTries: tries / holes, fallbacks })
      setRows([...out])
    }
    setRunning(null)
  }

  return (
    <div className="absolute inset-0 overflow-auto p-6 text-sm">
      <div className="max-w-3xl space-y-6">
        <section className="rounded-lg border border-gold-500/20 bg-forest-900 p-4">
          <div className="flex items-center gap-2 mb-3">
            <Gauge size={18} className="text-gold-400" />
            <h2 className="text-base font-semibold text-gold-200">Course generator speed</h2>
          </div>
          <p className="text-white/60 mb-3">
            Makes a new course in every biome and times each hole, including the retries the test bots ask for.
            Holes are made in the background, so the app stays responsive while this runs.
          </p>
          <div className="flex items-center gap-3 mb-3">
            <label className="flex items-center gap-2 text-white/70">
              Holes per biome
              <select value={holes} onChange={(e) => setHoles(Number(e.target.value))} className="bg-forest-950 border border-white/15 rounded px-2 py-1">
                {[3, 9, 18].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>
            <button
              onClick={() => void run()}
              disabled={running !== null}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-gold-500/20 text-gold-100 hover:bg-gold-500/30 disabled:opacity-50"
            >
              {running ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
              {running ? `Testing ${running}…` : 'Run test'}
            </button>
          </div>
          {rows.length > 0 && (
            <table className="w-full text-left">
              <thead className="text-white/50">
                <tr>
                  <th className="py-1">Biome</th>
                  <th>Holes</th>
                  <th>Average</th>
                  <th>Slowest</th>
                  <th>Tries per hole</th>
                  <th>Safe fallbacks</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.biome} className="border-t border-white/10">
                    <td className="py-1">{getBiome(r.biome).name}</td>
                    <td>{r.holes}</td>
                    <td>{Math.round(r.avgMs)} ms</td>
                    <td>{Math.round(r.maxMs)} ms</td>
                    <td>{r.avgTries.toFixed(1)}</td>
                    <td className={r.fallbacks > 0 ? 'text-amber-300' : ''}>{r.fallbacks}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="rounded-lg border border-gold-500/20 bg-forest-900 p-4">
          <h2 className="text-base font-semibold text-gold-200 mb-3">Graphics</h2>
          <dl className="grid grid-cols-[180px_1fr] gap-y-1">
            {gpu.map(([k, v]) => (
              <React.Fragment key={k}>
                <dt className="text-white/50">{k}</dt>
                <dd>{v}</dd>
              </React.Fragment>
            ))}
          </dl>
          <p className="text-white/50 mt-3">The frame-rate readout for whole forests is in Trees → forest lab.</p>
        </section>
      </div>
    </div>
  )
}

function gpuFacts(): [string, string][] {
  const facts: [string, string][] = [
    ['Screen', `${screen.width} × ${screen.height} at ${window.devicePixelRatio}× scaling`],
    ['CPU threads', String(navigator.hardwareConcurrency ?? '?')],
  ]
  const gl = document.createElement('canvas').getContext('webgl2')
  if (!gl) return [...facts, ['WebGL 2', 'not available']]
  const dbg = gl.getExtension('WEBGL_debug_renderer_info')
  facts.push(['Graphics card', dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER))])
  facts.push(['Largest texture', `${gl.getParameter(gl.MAX_TEXTURE_SIZE)} px`])
  facts.push(['Texture layers', String(gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS))])
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  return facts
}
