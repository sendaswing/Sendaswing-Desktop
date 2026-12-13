/**
 * Builds course holes off the main thread (a hole takes ~0.5–1.5 s with its retries), so the app,
 * the cameras and Buffered capture never wait on the generator. The last two courses are kept (a
 * course made in the background must not push out the one being looked at) with their finished holes, so a new screen shape only rebuilds the scenery.
 */
import { designCode, parseDesignCode, planCourse } from '../../../../shared/course/design'
import type { CoursePlan, GeneratedHole } from '../../../../shared/course/design'
import { buildSurround } from '../../../../shared/course/surround'
import { SPECIES } from '../../../../shared/course/trees'
import { planFill, planRocks, planTrees } from '../../../../shared/course/obstaclePlan'
import type { GenTuning } from '../../../../shared/course/tuning'
import { ARCHETYPE_NAMES } from '../../../../shared/course/types'
import type { PlacedTree } from '../../../../shared/course/types'
import type { CourseRequest, CourseResponse, HoleView } from './courseTypes'

const ctx = self as unknown as { onmessage: ((e: MessageEvent<CourseRequest>) => void) | null; postMessage(m: CourseResponse, transfer?: Transferable[]): void }

interface Kept { key: string; code: string; plan: CoursePlan; holes: Map<number, { made: GeneratedHole; ms: number; surround?: { aspect: number; s: ReturnType<typeof buildSurround> } }> }
let kept: Kept[] = []

function planFor(code: string, tuning: GenTuning | null): Kept {
  const design = parseDesignCode(code)
  const canonical = designCode(design)
  const key = canonical + '|' + JSON.stringify(tuning)
  const c = kept.find((k) => k.key === key) ?? { key, code: canonical, plan: planCourse(design, tuning ?? undefined), holes: new Map() }
  kept = [c, ...kept.filter((k) => k !== c)].slice(0, 2)
  return c
}

function packTrees(trees: readonly PlacedTree[], species: string[], dx: number, dy: number): Float32Array {
  const out = new Float32Array(trees.length * 6)
  trees.forEach((t, k) => {
    out.set([t.center.x + dx, t.center.y + dy, t.radius, t.height, t.base ?? 0, Math.max(0, species.indexOf(t.species ?? '')) + (t.feature ? 10 : 0)], k * 6)
  })
  return out
}

ctx.onmessage = (e) => {
  const req = e.data
  try {
    const c = planFor(req.code, req.tuning)
    if (req.kind === 'course') {
      const p = c.plan.conditions
      ctx.postMessage({
        id: req.id, kind: 'course', code: c.code, name: c.plan.name, generation: c.plan.design.generation, pars: c.plan.pars,
        archetypes: c.plan.archetypes.map((a) => ARCHETYPE_NAMES[a]), islandHole: c.plan.islandHole,
        conditions: { name: p.name, stimp: p.stimp, greenFirmness: p.greenFirmness, fairwayFirmness: p.fairwayFirmness, fairwaySpeed: p.fairwaySpeed, spinGrip: p.spinGrip },
      })
      return
    }
    let entry = c.holes.get(req.hole)
    if (!entry) {
      const t = performance.now()
      const made = c.plan.make(req.hole)
      entry = { made, ms: Math.round(performance.now() - t) }
      c.holes.set(req.hole, entry)
    }
    const g = entry.made
    const h = g.hole
    const species = SPECIES[h.biome].map((s) => s.key)
    // Scenery is rebuilt only when the screen shape changes by more than a few percent.
    const aspect = Math.round(req.aspect * 20) / 20
    if (entry.surround?.aspect !== aspect) entry.surround = { aspect, s: buildSurround(h, c.plan.design, aspect, req.tuning ?? undefined) }
    const sur = entry.surround.s
    const trees = packTrees(h.placedTrees, species, 0, 0)
    const surTrees = packTrees(sur.trees, species, 0, 0)
    const plan = planTrees(h.placedTrees, h.grid, h.seed)
    const fill = planFill(sur.trees, h.seed)
    const planned = planRocks(h.rocks, h.biome, h.seed)
    const rocks = new Float32Array(planned.length * 6)
    planned.forEach((r, k) => rocks.set([r.x, r.y, r.ra, r.rb, r.angle, r.variant], k * 6))
    const surface = h.grid.surface.slice()
    const elevation = h.grid.elevation.slice()
    const view: HoleView = {
      code: c.code, index: req.hole, number: req.hole + 1, par: h.par, yards: h.yards, biome: h.biome, generation: h.generation,
      archetype: ARCHETYPE_NAMES[h.archetype], fairwayStyle: h.fairwayStyle, island: h.island, attempts: g.attempts, fallback: g.fallback,
      rejected: [...new Set(g.rejected)], ms: entry.ms,
      width: h.grid.width, height: h.grid.height, surface, elevation, trees, species,
      treeRole: plan.role, treeVariant: plan.variant, rocks, rockTypes: planned.map((r) => r.type), courseSeed: c.plan.design.seed,
      tee: h.tee, teeDirection: h.teeDirection, pin: h.pin, path: h.path, pinCandidates: h.pinCandidates, doglegs: h.doglegs, features: h.features, notes: h.notes,
      elevationChange: h.elevationChange,
      conditions: {
        stimp: h.conditions.stimp, windMph: h.conditions.windMph, windFromDeg: h.conditions.windFromDeg, firmness: h.conditions.firmness,
        fairwaySpeed: h.conditions.fairwaySpeed, spinGrip: h.conditions.spinGrip, grainDeg: h.conditions.grainDeg ?? null,
        grassMm: h.conditions.grassHeightMm, roughMm: h.conditions.roughHeightMm, moisture: h.conditions.moisture,
        greenFirmness: h.conditions.profile?.greenFirmness ?? 0, fairwayFirmness: h.conditions.profile?.fairwayFirmness ?? 0,
      },
      surround: { width: sur.width, height: sur.height, hole: sur.hole, surface: sur.surface.slice(), elevation: sur.elevation.slice(), trees: surTrees, treeVariant: fill.variant },
    }
    ctx.postMessage({ id: req.id, kind: 'hole', hole: view }, [surface.buffer, elevation.buffer, trees.buffer, view.surround.surface.buffer, view.surround.elevation.buffer, surTrees.buffer, plan.role.buffer, plan.variant.buffer, rocks.buffer, fill.variant.buffer])
  } catch (err) {
    ctx.postMessage({ id: req.id, kind: 'error', message: (err as Error).message })
  }
}
