// Turns data/generator-comparison.csv into data/generator-comparison.md.
// Run: node tools/birdies-baseline/summarize.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = join(dirname(fileURLToPath(import.meta.url)), 'data')
const [head, ...lines] = readFileSync(join(dir, 'generator-comparison.csv'), 'utf8').trim().split(/\r?\n/)
const cols = head.split(',')
const rows = lines.map((l) => Object.fromEntries(l.split(',').map((v, i) => [cols[i], v])))
const num = (r, k) => Number(r[k] || 0)
const avg = (rs, f) => (rs.length ? rs.reduce((s, r) => s + f(r), 0) / rs.length : NaN)
const pct = (rs, f) => (rs.length ? (100 * rs.filter(f).length) / rs.length : NaN)
const f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : '–')
const f0 = (v) => (Number.isFinite(v) ? Math.round(v).toLocaleString('en-US') : '–')

const groups = new Map()
for (const r of rows) {
  const key = `${r.generation}|${r.mode}|${r.biome}`
  if (!groups.has(key)) groups.set(key, [])
  groups.get(key).push(r)
}

const out = []
out.push('# Birdies generator comparison (generations 3, 4 and 5)', '')
out.push(`${rows.length.toLocaleString('en-US')} holes, made by the unchanged Birdies engine through its normal accept-and-retry pipeline (CourseBuilder for 3 and 4, CourseDesign for 5). Same seeds for every generation. Generations 3 and 4 use the old biome list (Tropical = what became Islands); generation 5 is the design-menu generator with Parkland, Mountain, Plains, Islands and Desert.`, '')

out.push('## Shape of the holes', '')
out.push('| Gen | Mode | Biome | Holes | Par 3 yd | Par 4 yd | Par 5 yd | Par 4 with a dogleg | Par 5 with 2 doglegs | Elev. change ft (avg ±) | Attempts | Fallback |')
out.push('|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|')
for (const [key, rs] of groups) {
  const [g, m, b] = key.split('|')
  const p = (n) => rs.filter((r) => num(r, 'par') === n)
  out.push(`| ${g} | ${m} | ${b} | ${rs.length} | ${f0(avg(p(3), (r) => num(r, 'yards')))} | ${f0(avg(p(4), (r) => num(r, 'yards')))} | ${f0(avg(p(5), (r) => num(r, 'yards')))} | ${f0(pct(p(4), (r) => num(r, 'doglegs') >= 1))}% | ${f0(pct(p(5), (r) => num(r, 'doglegs') >= 2))}% | ${f1(avg(rs, (r) => Math.abs(num(r, 'elevation_change_ft'))))} | ${f1(avg(rs, (r) => num(r, 'attempts')))} | ${f1(pct(rs, (r) => r.fallback === '1'))}% |`)
}

out.push('', '## Hazards, trees and greens (averages per hole)', '')
out.push('| Gen | Mode | Biome | Greenside bunkers | Fairway bunkers | Pot bunkers | Ponds + creeks | Water yd² | Rocks | Tree yd² | Tree top yd | Canopy base yd | Green yd² | Pin spots | Island holes |')
out.push('|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|')
for (const [key, rs] of groups) {
  const [g, m, b] = key.split('|')
  const tr = rs.filter((r) => r.tree_top_avg_yd)
  out.push(`| ${g} | ${m} | ${b} | ${f1(avg(rs, (r) => num(r, 'greenside_bunkers')))} | ${f1(avg(rs, (r) => num(r, 'fairway_bunkers')))} | ${f1(avg(rs, (r) => num(r, 'pot_bunkers')))} | ${f1(avg(rs, (r) => num(r, 'ponds') + num(r, 'creeks')))} | ${f0(avg(rs, (r) => num(r, 'water_cells')))} | ${f1(avg(rs, (r) => num(r, 'rocks') + num(r, 'shore_rocks')))} | ${f0(avg(rs, (r) => num(r, 'tree_cells')))} | ${f1(avg(tr, (r) => num(r, 'tree_top_avg_yd')))} | ${f1(avg(tr, (r) => num(r, 'tree_base_avg_yd')))} | ${f0(avg(rs, (r) => num(r, 'green_cells')))} | ${f1(avg(rs, (r) => num(r, 'pin_spots')))} | ${rs.filter((r) => r.island === '1').length} |`)
}

out.push('', '## Hole types (share of holes)', '')
const kinds = [...new Set(rows.map((r) => r.archetype))].sort()
out.push(`| Gen | Mode | Biome | ${kinds.join(' | ')} |`)
out.push(`|---|---|---|${kinds.map(() => '---:').join('|')}|`)
for (const [key, rs] of groups) {
  const [g, m, b] = key.split('|')
  out.push(`| ${g} | ${m} | ${b} | ${kinds.map((k) => f0(pct(rs, (r) => r.archetype === k)) + '%').join(' | ')} |`)
}

writeFileSync(join(dir, 'generator-comparison.md'), out.join('\n') + '\n')
console.log(`wrote generator-comparison.md from ${rows.length} holes`)
