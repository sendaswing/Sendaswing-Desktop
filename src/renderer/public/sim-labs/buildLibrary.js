/* Build library (Dec 10 2026, Brendan): tree and rock types saved from the labs, ticked for a course
   in Sim → Quickplay → Design a course. Shared with the app through localStorage
   `sas-build-library` (lib/sim/buildLibrary.ts reads the same format), so it's one list per PC; each
   type remembers the golfer who saved it (`by`). A type is the lab preset it started from plus only
   the numbers that differ from it, so it stays small inside a course code. */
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

/** The golfer signed in to the app ("Guest" when nobody is). Same storage as store/playerStore.ts. */
function golfer() {
  try {
    return JSON.parse(localStorage.getItem('snds-players-ui') || 'null')?.state?.activePlayer || 'Guest'
  } catch (e) {
    return 'Guest'
  }
}

/** Save a type ('trees' or 'rocks'); returns how many of that kind are saved. */
export function saveType(kind, name, base, p, preset) {
  const lib = readLibrary()
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
  const clean = (name || '').trim().slice(0, 40) || preset.name || base
  lib[kind].push({ id, name: clean, base, p: { ...diff(p, preset), name: clean }, saved: new Date().toISOString(), by: golfer() })
  localStorage.setItem(KEY, JSON.stringify(lib))
  return lib[kind].length
}

/* Simple mode (Dec 10 2026, Brendan): the design menu opens the labs with ?simple=1 — just the
   3D view and the sliders. The Test tab keeps the full lab. `hide` = panel headings to drop
   (each heading and everything after it up to the next heading). The panel reads, top to bottom:
   name and save (in a box), seed, species, then two tabs: Textures and Shape and colour (Dec 11 2026). */
export const isSimple = () => new URLSearchParams(location.search).has('simple')

export function simpleMode(hide) {
  if (!isSimple()) return
  document.documentElement.classList.add('sas-simple')
  // Always 3D on the left, sliders on the right, even in a narrow frame.
  const css = document.createElement('style')
  css.textContent = 'html.sas-simple body{overflow:hidden}html.sas-simple .app{display:grid!important;grid-template-columns:minmax(0,1fr) min(380px,45%)!important;height:100vh!important}html.sas-simple .view{height:auto!important;min-height:0!important}html.sas-simple .panel{border-top:0!important;border-left:1px solid var(--line)!important}html.sas-simple .chips button{padding:4px 10px;min-height:32px;font-size:13px}html.sas-simple h2{margin:14px 0 6px}.sas-save{border:1px solid #4a5a50;border-radius:10px;background:#161e1a;padding:12px}html.sas-simple .sas-save h2{margin:0 0 8px}.sas-tab-off{display:none!important}.sas-tabs{display:flex;gap:8px;margin:18px 0 10px;border-bottom:1px solid var(--line)}.sas-tabs button{all:unset;cursor:pointer;padding:8px 8px 7px;font-size:15px;color:var(--mute);border-bottom:3px solid transparent;margin-bottom:-1px}.sas-tabs button[aria-pressed=true]{color:var(--ink);border-color:var(--acc)}.sas-tabs button:focus-visible{outline:2px solid #e2bd6a}'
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
  const find = (t) => heads.find((h) => h.textContent.trim().startsWith(t))
  // Name and save in its own box on top, then the seed.
  const seed = find('Seed')
  if (seed) section(seed).reverse().forEach((el) => panel.prepend(el))
  const save = find('Save this')
  if (save) {
    const els = section(save)
    // The library beside it already says what saving does and how many there are.
    els.filter((el) => el.classList.contains('note')).forEach((el) => el.classList.add('hide'))
    const box = document.createElement('div')
    box.className = 'sas-save'
    box.append(...els)
    panel.prepend(box)
  }
  const tex = find('Textures')
  const tabs = { Textures: section(tex), 'Shape and colour': ['Shape', 'Colour', 'Surface'].flatMap((t) => (find(t) ? section(find(t)) : [])) }
  const bar = document.createElement('div')
  bar.className = 'sas-tabs'
  const open = (name) => {
    for (const [k, els] of Object.entries(tabs)) els.forEach((el) => el.classList.toggle('sas-tab-off', k !== name))
    for (const b of bar.children) b.setAttribute('aria-pressed', b.textContent === name)
  }
  for (const k of Object.keys(tabs)) {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = k
    b.onclick = () => open(k)
    bar.append(b)
  }
  tex.before(bar)
  tex.classList.add('hide')
  open('Textures')
  document.querySelector('#modes [data-m=full]')?.click()
}

/** The design menu sends { sasLoadType: { base, p, name } } to open a saved type in the lab. */
export function onLoadType(fn) {
  window.addEventListener('message', (e) => {
    const t = e.data && e.data.sasLoadType
    if (t && typeof t.base === 'string') fn(t)
  })
}
