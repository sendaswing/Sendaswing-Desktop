/* Texture tiles for the labs (Dec 11 2026, Brendan: "feature ALL textures … tiled scrollable sections").
   Every texture drop-down becomes a scrolling panel of pictures. The drop-down itself stays in the
   page (hidden) and stays the source of truth: a tile sets its value and fires its change, so the
   labs' own code is untouched. Pictures: thumb/ (tools/sim-labs/bake_thumbs.py). */
const KINDS = [
  ['#leafSel', (id) => `thumb/leaf_${id}.webp`],
  ['#barkSel', (id) => `thumb/bark_${id}.jpg`],
  ['#texSel', (id) => `thumb/rock_${id}.jpg`],
  ['#covSel', (id) => `thumb/cover_${id}.jpg`],
  ['#slots select', (id) => `thumb/${id}.jpg`],
]
const css = document.createElement('style')
css.textContent = `
select.sas-tiled{display:none!important}
.sas-tiles{grid-column:1/-1;max-height:264px;overflow-y:auto;margin-top:4px;padding:8px;border:1px solid #4a5a50;border-radius:10px;background:#101613}
.sas-tiles h4{margin:8px 0 6px;font-size:12px;font-weight:600;color:#b5c2b8}
.sas-tiles h4:first-child{margin-top:0}
.sas-tiles .sas-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(68px,1fr));gap:6px}
.sas-tiles button{all:unset;box-sizing:border-box;cursor:pointer;border-radius:8px;border:2px solid transparent;padding:2px;min-width:0}
.sas-tiles button:hover{border-color:#6d7d73}
.sas-tiles button[aria-pressed=true]{border-color:#c9a15a}
.sas-tiles button:focus-visible{outline:2px solid #e2bd6a;outline-offset:1px}
.sas-tiles img,.sas-tiles .sas-none{display:block;width:100%;aspect-ratio:1;object-fit:cover;border-radius:5px;background:#26312b}
.sas-tiles .sas-leaf{object-fit:contain;background:#cfd8cf}
.sas-tiles .sas-none{display:grid;place-items:center;font-size:12px;color:#b5c2b8}
.sas-tiles span{display:block;font-size:11px;line-height:1.35;margin-top:3px;color:#f4efdf;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center}
.sas-tiles.off{opacity:.4;pointer-events:none}
.sas-tiled-name{font-size:14px;color:#b5c2b8}`
document.head.appendChild(css)

const panels = new Map()

function build(select, url) {
  select.classList.add('sas-tiled')
  const box = document.createElement('div')
  box.className = 'sas-tiles'
  box.setAttribute('role', 'group')
  const label = select.labels?.[0]
  box.setAttribute('aria-label', label?.textContent || select.getAttribute('aria-label') || 'Texture')
  // The picked one's name sits beside the label (trees and rocks have a spare cell there).
  const name = document.createElement('span')
  name.className = 'sas-tiled-name'
  if (label) label.after(name)
  const add = (o, grid) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.dataset.id = o.value
    b.title = o.textContent
    const pic = document.createElement(o.value ? 'img' : 'div')
    if (o.value) {
      pic.loading = 'lazy'
      pic.alt = ''
      pic.src = url(o.value)
      if (select.id === 'leafSel') pic.className = 'sas-leaf'
    } else {
      pic.className = 'sas-none'
      pic.textContent = 'None'
    }
    const t = document.createElement('span')
    t.textContent = o.textContent
    b.append(pic, t)
    grid.append(b)
  }
  for (const c of select.children) {
    const grid = document.createElement('div')
    grid.className = 'sas-grid'
    if (c.tagName === 'OPTGROUP') {
      if (c.label !== 'None') {
        const h = document.createElement('h4')
        h.textContent = c.label
        box.append(h)
      }
      for (const o of c.children) add(o, grid)
    } else add(c, grid)
    box.append(grid)
  }
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button')
    if (!b) return
    select.value = b.dataset.id
    p.mine = true
    select.dispatchEvent(new Event('input', { bubbles: true }))
    select.dispatchEvent(new Event('change', { bubbles: true }))
    sync(select, p)
  })
  select.after(box)
  const p = { box, name, value: null, mine: false }
  panels.set(select, p)
  return p
}

function sync(select, p) {
  p.box.classList.toggle('off', select.disabled)
  if (p.value === select.value) return
  p.value = select.value
  p.name.textContent = select.disabled ? '' : select.selectedOptions[0]?.textContent ?? ''
  let on = null
  for (const b of p.box.querySelectorAll('button')) {
    const yes = b.dataset.id === select.value
    b.setAttribute('aria-pressed', yes)
    if (yes) on = b
  }
  // Picked from outside (another species, a saved type): bring it into view, inside the panel only.
  if (on && !p.mine) p.box.scrollTop += on.getBoundingClientRect().top - p.box.getBoundingClientRect().top - 60
  p.mine = false
}

function scan() {
  for (const [sel, url] of KINDS)
    for (const s of document.querySelectorAll(sel)) if (s.options.length > 0) sync(s, panels.get(s) ?? build(s, url))
  for (const s of panels.keys()) if (!s.isConnected) panels.delete(s)
}
// The labs set the drop-downs from code too (no event), so look a few times a second, like theme.js.
setInterval(scan, 250)
scan()
