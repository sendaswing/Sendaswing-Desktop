/**
 * Generation 5 vs 6 comparison: plays the validation bot over whole courses in every biome and
 * mode and counts doglegs, double doglegs, trees, tries and fallbacks.
 * Run: npx tsx tools/course-report/compare.ts [coursesPerSetup] > report.json
 */
import { makeDesign, planCourse } from '../../src/shared/course/design'
import { BiomeId, CourseMode } from '../../src/shared/course/types'

const per = Number(process.argv[2] ?? 4)
const biomes = [BiomeId.Parkland, BiomeId.Mountain, BiomeId.Plains, BiomeId.Islands, BiomeId.Desert]
const modes = [CourseMode.Normal, CourseMode.Championship, CourseMode.ParThree]
type Row = { gen: number; biome: number; mode: number; par: number; yards: number; doglegs: number; trees: number; attempts: number; fallback: boolean; ok: boolean; base: number; ms: number; style?: string; features?: string[]; hairpin?: boolean }
const rows: Row[] = []
const started = Date.now()
for (const gen of [5, 6])
  for (const biome of biomes)
    for (const mode of modes)
      for (let c = 0; c < per; c++) {
        const d = makeDesign({ generation: gen, seed: 0x7e570000 + biome * 1000 + mode * 100 + c, biome, mode, count: 18 })
        const p = planCourse(d)
        for (let i = 0; i < 18; i++) {
          const t = Date.now()
          let r
          try {
            r = p.make(i)
          } catch {
            rows.push({ gen, biome, mode, par: p.pars[i], yards: 0, doglegs: 0, trees: 0, attempts: 40, fallback: true, ok: false, base: 0, ms: Date.now() - t })
            continue
          }
          const h = r.hole
          const withBase = h.placedTrees.filter((x) => (x.base ?? 0) >= 3).length
          rows.push({ gen, biome, mode, par: h.par, yards: h.yards, doglegs: h.doglegs.length, trees: h.placedTrees.length, attempts: r.attempts, fallback: r.fallback, ok: r.validation.ok, base: withBase, ms: Date.now() - t, style: h.fairwayStyle, features: h.features.map((x) => x.kind), hairpin: h.notes.some((n) => n.startsWith('near-90')) })
        }
        process.stderr.write(`gen ${gen} biome ${biome} mode ${mode} course ${c + 1}/${per} (${((Date.now() - started) / 60000).toFixed(1)} min)\n`)
      }
console.log(JSON.stringify(rows))
