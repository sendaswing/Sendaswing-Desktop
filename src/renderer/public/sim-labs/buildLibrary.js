/* Build library (Dec 10 2026, Brendan): tree and rock types saved from the labs, to put into a
   build profile in Sim → Quickplay → Advanced. Shared with the app through localStorage
   `sas-build-library` (lib/sim/buildLibrary.ts reads the same format). A type is the lab preset it
   started from plus only the numbers that differ from it, so it stays small inside a course code. */
const KEY = 'sas-build-library'

export function readLibrary() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null')
    return { trees: Array.isArray(v?.trees) ? v.trees : [], rocks: Array.isArray(v?.rocks) ? v.rocks : [] }
  } catch (e) {
    return { trees: [], rocks: [] }
  }
}

/** Numbers and texture names in `p` that differ from the preset `base`. */
export function diff(p, base) {
  const out = {}
  for (const [k, v] of Object.entries(p)) {
    if (k === 'name') continue
    if (typeof v === 'number' ? Math.abs(v - (base[k] ?? NaN)) > 1e-6 || !(k in base) : v !== base[k]) out[k] = typeof v === 'number' ? Math.round(v * 1000) / 1000 : v
  }
  return out
}

/** Save a type ('trees' or 'rocks'); returns how many of that kind are saved. */
export function saveType(kind, name, base, p, preset) {
  const lib = readLibrary()
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
  const clean = (name || '').trim().slice(0, 40) || preset.name || base
  lib[kind].push({ id, name: clean, base, p: { ...diff(p, preset), name: clean }, saved: new Date().toISOString() })
  localStorage.setItem(KEY, JSON.stringify(lib))
  return lib[kind].length
}
