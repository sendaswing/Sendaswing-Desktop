import { makeDesign, planCourse } from '../../src/shared/course/design'
import { buildSurround } from '../../src/shared/course/surround'
import { CourseMode } from '../../src/shared/course/types'
export function makeHole(seed: number, biome: number, hole: number, aspect: number) {
  const d = makeDesign({ seed, mode: CourseMode.Normal, biome: biome as any, count: 18 })
  const plan = planCourse(d)
  const t = performance.now()
  const g = plan.make(hole)
  const h = g.hole
  const s = buildSurround(h, d, aspect)
  const pack = (trees: any[]) => trees.map((t) => [t.center.x, t.center.y, t.radius, t.height, t.base ?? 0, t.feature ? 1 : 0, t.species ?? ''])
  return { ms: performance.now() - t, par: h.par, yards: h.yards, biome: h.biome, name: plan.name, tee: h.tee, teeDirection: h.teeDirection, pin: h.pin, path: h.path,
    w: s.width, h: s.height, hole: s.hole, surface: s.surface, elevation: s.elevation, trees: pack(h.placedTrees).map((a) => { a[0] += s.hole.x; a[1] += s.hole.y; return a }).concat(pack(s.trees)),
    cond: { stimp: h.conditions.stimp, grassMm: h.conditions.grassHeightMm, roughMm: h.conditions.roughHeightMm, wind: h.conditions.windMph } }
}
