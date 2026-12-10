/**
 * Builds course holes off the main thread (a hole takes ~0.5–1.5 s with its retries), so the app,
 * the cameras and Buffered capture never wait on the generator. One course is kept at a time.
 */
import { designCode, parseDesignCode, planCourse } from '../../../../shared/course/design'
import type { CoursePlan } from '../../../../shared/course/design'
import { SPECIES } from '../../../../shared/course/trees'
import { ARCHETYPE_NAMES } from '../../../../shared/course/types'
import type { CourseRequest, CourseResponse, HoleView } from './courseTypes'

const ctx = self as unknown as { onmessage: ((e: MessageEvent<CourseRequest>) => void) | null; postMessage(m: CourseResponse, transfer?: Transferable[]): void }

let current: { code: string; plan: CoursePlan } | null = null

function planFor(code: string): { code: string; plan: CoursePlan } {
  const design = parseDesignCode(code)
  const canonical = designCode(design)
  if (current?.code !== canonical) current = { code: canonical, plan: planCourse(design) }
  return current
}

ctx.onmessage = (e) => {
  const req = e.data
  try {
    if (req.kind === 'course') {
      const { code, plan } = planFor(req.code)
      const c = plan.conditions
      ctx.postMessage({
        id: req.id, kind: 'course', code, name: plan.name, generation: plan.design.generation, pars: plan.pars,
        archetypes: plan.archetypes.map((a) => ARCHETYPE_NAMES[a]), islandHole: plan.islandHole,
        conditions: { name: c.name, stimp: c.stimp, greenFirmness: c.greenFirmness, fairwayFirmness: c.fairwayFirmness },
      })
      return
    }
    const { code, plan } = planFor(req.code)
    const t = performance.now()
    const g = plan.make(req.hole)
    const h = g.hole
    const species = SPECIES[h.biome].map((s) => s.key)
    const trees = new Float32Array(h.placedTrees.length * 6)
    h.placedTrees.forEach((tree, k) => {
      trees.set([tree.center.x, tree.center.y, tree.radius, tree.height, tree.base ?? 0, Math.max(0, species.indexOf(tree.species ?? ''))], k * 6)
    })
    const surface = h.grid.surface.slice()
    const elevation = h.grid.elevation.slice()
    const view: HoleView = {
      code, index: req.hole, number: req.hole + 1, par: h.par, yards: h.yards, biome: h.biome, generation: h.generation,
      archetype: ARCHETYPE_NAMES[h.archetype], island: h.island, attempts: g.attempts, fallback: g.fallback, ms: Math.round(performance.now() - t),
      width: h.grid.width, height: h.grid.height, surface, elevation, trees, species,
      tee: h.tee, pin: h.pin, path: h.path, pinCandidates: h.pinCandidates, doglegs: h.doglegs, notes: h.notes,
      elevationChange: h.elevationChange,
      conditions: { stimp: h.conditions.stimp, windMph: h.conditions.windMph, windFromDeg: h.conditions.windFromDeg, firmness: h.conditions.firmness },
    }
    ctx.postMessage({ id: req.id, kind: 'hole', hole: view }, [surface.buffer, elevation.buffer, trees.buffer])
  } catch (err) {
    ctx.postMessage({ id: req.id, kind: 'error', message: (err as Error).message })
  }
}
