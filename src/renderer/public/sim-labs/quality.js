// Graphics quality tiers for the Sim labs (Dec 10 2026, Brendan: "tiers of quality, like ultra,
// high, medium, low, potato, each with its own settings ... cap them by tier").
//
// The tier is picked in the Test tab's bar (SimWorkbench) and saved in localStorage
// 'sas-sim-quality'. The labs are same-origin iframes, so they read it here and reload when it
// changes. Keep these numbers in step with src/renderer/src/lib/sim/quality.ts.
//
// Budget for a mid-range PC at 60 fps: about 1.5–2M triangles and under 500 draw calls.
// Medium sits around there; High is for a good gaming card; Ultra lifts every cap.

export const KEY = 'sas-sim-quality'
export const ORDER = ['ultra', 'high', 'medium', 'low', 'potato']

export const TIERS = {
  ultra: {
    name: 'Ultra', pixelRatio: 2, antialias: true, shadows: true, shadowSize: 4096, softShadows: true, fps: 0,
    anisotropy: 16, texCache: 48,
    hero: true, // close-up trees and rocks: 45-60k triangles, moss, light through the leaves, wind
    trees: { shape: { density: 2.5, branches: 40, sub: 10 }, forest: { count: 6000, vars: 6, near: 300, mid: 600, far: 1000 } },
    rocks: { shape: { detail: 24 }, course: { count: 3000, near: 150, mid: 400 } },
    ground: { blades: true, density: 150, radius: 60, stepMin: 1 },
  },
  high: {
    name: 'High', pixelRatio: 1.5, antialias: true, shadows: true, shadowSize: 2048, softShadows: true, fps: 0,
    anisotropy: 8, texCache: 24,
    trees: { shape: { density: 2, branches: 30, sub: 8 }, forest: { count: 3000, vars: 5, near: 80, mid: 300, far: 800 } },
    rocks: { shape: { detail: 18 }, course: { count: 1500, near: 60, mid: 250 } },
    ground: { blades: true, density: 100, radius: 40, stepMin: 1 },
  },
  medium: {
    name: 'Medium', pixelRatio: 1.25, antialias: true, shadows: true, shadowSize: 2048, softShadows: false, fps: 60,
    anisotropy: 4, texCache: 12,
    trees: { shape: { density: 1.5, branches: 20, sub: 6 }, forest: { count: 1500, vars: 4, near: 40, mid: 150, far: 600 } },
    rocks: { shape: { detail: 14 }, course: { count: 600, near: 35, mid: 110 } },
    ground: { blades: true, density: 60, radius: 25, stepMin: 2 },
  },
  low: {
    name: 'Low', pixelRatio: 1, antialias: false, shadows: true, shadowSize: 1024, softShadows: false, fps: 60,
    anisotropy: 2, texCache: 6,
    trees: { shape: { density: 1.1, branches: 14, sub: 4 }, forest: { count: 600, vars: 3, near: 15, mid: 80, far: 400 } },
    rocks: { shape: { detail: 10 }, course: { count: 300, near: 15, mid: 60 } },
    ground: { blades: true, density: 25, radius: 15, stepMin: 2 },
  },
  potato: {
    name: 'Potato', pixelRatio: 0.75, antialias: false, shadows: false, shadowSize: 512, softShadows: false, fps: 30,
    anisotropy: 1, texCache: 3,
    trees: { shape: { density: 0.7, branches: 10, sub: 3 }, forest: { count: 250, vars: 2, near: 0, mid: 40, far: 250 } },
    rocks: { shape: { detail: 8 }, course: { count: 120, near: 5, mid: 30 } },
    ground: { blades: false, density: 10, radius: 8, stepMin: 3 },
  },
}

export function tierKey() {
  try { const k = localStorage.getItem(KEY); return TIERS[k] ? k : 'medium' } catch { return 'medium' }
}
export const Q = TIERS[tierKey()]

/** Slider rows are [key, label, min, max, step, unit]: lower each max to the tier's cap. */
export function capRows(rows, caps) {
  for (const r of rows) if (caps[r[0]] != null) r[3] = Math.max(r[2], Math.min(r[3], caps[r[0]]))
  return rows
}
/** Pull saved or preset values down to the tier's caps. */
export function clampObj(obj, caps) {
  if (obj) for (const k in caps) if (typeof obj[k] === 'number' && obj[k] > caps[k]) obj[k] = caps[k]
  return obj
}

export function pixelRatio() { return Math.min(window.devicePixelRatio || 1, Q.pixelRatio) }

export function setupShadows(THREE, renderer, light) {
  renderer.shadowMap.enabled = Q.shadows
  renderer.shadowMap.type = Q.softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap
  if (light) light.shadow.mapSize.set(Q.shadowSize, Q.shadowSize)
}

// Texture cache: most recently used last. Keep at most Q.texCache sets, never the ones in use.
export function touch(cache, key) { const v = cache[key]; delete cache[key]; cache[key] = v; return v }
export function trimTex(cache, inUse) {
  const keep = new Set(inUse.filter(Boolean))
  const keys = Object.keys(cache)
  for (const k of keys) {
    if (Object.keys(cache).length <= Q.texCache) break
    const v = cache[k]
    if (!v || keep.has(v.c) || keep.has(v.n)) continue
    v.c?.dispose(); v.n?.dispose(); delete cache[k]
  }
}

// Render loop that stops while the section is hidden (the parent posts {sasActive}) or the
// window is minimised, and holds the tier's frame-rate cap. Hidden sections used to keep
// drawing at full speed, which is what slowed the whole app down.
let active = true
const loops = []
function restart() { for (const l of loops) l.renderer.setAnimationLoop(active && !document.hidden ? l.tick : null) }
window.addEventListener('message', (e) => {
  if (e.source === window.parent && e.data && typeof e.data.sasActive === 'boolean') { active = e.data.sasActive; restart() }
})
document.addEventListener('visibilitychange', restart)
window.addEventListener('storage', (e) => { if (e.key === KEY) location.reload() })

export function loop(renderer, fn) {
  let last = 0
  const minGap = Q.fps ? 1000 / Q.fps - 1.5 : 0
  const tick = (t) => { if (minGap && t - last < minGap) return; last = t; fn(t) }
  loops.push({ renderer, tick })
  restart()
}
