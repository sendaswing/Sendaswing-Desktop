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

/* Simple mode (Dec 10 2026, Brendan): the design menu opens the labs with ?simple=1 — just the
   3D view and the sliders. The Test tab keeps the full lab. `hide` = panel headings to drop
   (each heading and everything after it up to the next heading). Build profile moves to the top. */
export const isSimple = () => new URLSearchParams(location.search).has('simple')

export function simpleMode(hide) {
  if (!isSimple()) return
  document.documentElement.classList.add('sas-simple')
  // Always 3D on the left, sliders on the right, even in a narrow frame.
  const css = document.createElement('style')
  css.textContent = 'html.sas-simple body{overflow:hidden}html.sas-simple .app{display:grid!important;grid-template-columns:minmax(0,1fr) min(340px,45%)!important;height:100vh!important}html.sas-simple .view{height:auto!important;min-height:0!important}html.sas-simple .panel{border-top:0!important;border-left:1px solid var(--line)!important}'
  document.head.appendChild(css)
  const panel = document.querySelector('.panel')
  for (const sel of ['.top', '#perf', '.panel h1', '.panel .lede']) document.querySelectorAll(sel).forEach((el) => el.classList.add('hide'))
  const heads = [...panel.querySelectorAll(':scope > h2')]
  const section = (h) => {
    const out = [h]
    for (let el = h.nextElementSibling; el && el.tagName !== 'H2'; el = el.nextElementSibling) out.push(el)
    return out
  }
  for (const h of heads) if (hide.includes(h.textContent.trim())) section(h).forEach((el) => el.classList.add('hide'))
  const bp = heads.find((h) => h.textContent.trim() === 'Build profile')
  if (bp) {
    const els = section(bp)
    els.slice().reverse().forEach((el) => panel.prepend(el))
    bp.style.marginTop = '0'
    const note = els.find((el) => el.classList.contains('note') && !el.id)
    if (note) note.textContent = 'Name it and save it. Saved ones show in the library on the left, ready to use on your course or to start from.'
  }
  document.querySelector('#modes [data-m=full]')?.click()
}

/** The design menu sends { sasLoadType: { base, p, name } } to open a saved type in the lab. */
export function onLoadType(fn) {
  window.addEventListener('message', (e) => {
    const t = e.data && e.data.sasLoadType
    if (t && typeof t.base === 'string') fn(t)
  })
}
