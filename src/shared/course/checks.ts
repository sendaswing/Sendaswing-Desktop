/**
 * Course generator checks: rebuild holes from the Birdies generation 5 recordings and compare
 * them with what the Unity engine made (same seed → same hole, byte for byte).
 *
 *   npx tsx src/shared/course/checks.ts          a spread of holes (part of npm test)
 *   npx tsx src/shared/course/checks.ts --all    every recorded hole (2,700; takes a while)
 *
 * Fixtures: tools/birdies-baseline/data/latest-fingerprints.json (one record per hole).
 */
import { readFileSync } from 'fs'
import { join } from 'path'
import { designCode, parseDesignCode, planCourse } from './design'
import type { CoursePlan } from './design'
import { holeFingerprint } from './identity'
import { ARCHETYPE_NAMES } from './types'
import { runRecipeChecks } from './recipeChecks'
import { runGeneration6Checks } from './checks6'
import { runCourseCodeChecks } from './courseCodeChecks'

interface Fixture {
  code: string
  hole: number
  seed: number
  par: number
  yards: number
  archetype: string
  attempts: number
  fallback: boolean
  tee: [number, number]
  pin: [number, number]
  pins: [number, number][]
  fingerprint: string
}

const DATA = join(__dirname, '..', '..', '..', 'tools', 'birdies-baseline', 'data')
const all = process.argv.includes('--all')
const fixtures: Fixture[] = JSON.parse(readFileSync(join(DATA, 'latest-fingerprints.json'), 'utf8')).holes

let failures = 0
let passed = 0
const fail = (msg: string): void => {
  failures++
  console.log('  FAIL ' + msg)
}

// Codes round-trip.
const codes = [...new Set(fixtures.map((f) => f.code))]
for (const c of codes) if (designCode(parseDesignCode(c)) !== c) fail(`code does not round-trip: ${c}`)

// Which holes: all, or one hole from every 5th course (a different hole number each time).
const picked = all ? fixtures : fixtures.filter((f) => {
  const c = codes.indexOf(f.code)
  const holes = fixtures.filter((x) => x.code === f.code).length
  return c % 5 === 0 && f.hole === 1 + ((c / 5) % holes)
})
const plans = new Map<string, CoursePlan>()
const started = Date.now()
for (const f of picked) {
  let plan = plans.get(f.code)
  if (!plan) plans.set(f.code, (plan = planCourse(parseDesignCode(f.code))))
  const where = `${f.code} hole ${f.hole}`
  let g
  try {
    g = plan.make(f.hole - 1)
  } catch (e) {
    fail(`${where}: ${(e as Error).message}`)
    continue
  }
  const h = g.hole
  const same = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9
  const problems: string[] = []
  if (h.seed !== f.seed) problems.push(`seed ${h.seed} ≠ ${f.seed}`)
  if (h.par !== f.par) problems.push(`par ${h.par} ≠ ${f.par}`)
  if (h.yards !== f.yards) problems.push(`yards ${h.yards} ≠ ${f.yards}`)
  if (ARCHETYPE_NAMES[h.archetype] !== f.archetype) problems.push(`archetype ${ARCHETYPE_NAMES[h.archetype]} ≠ ${f.archetype}`)
  if (g.attempts !== f.attempts) problems.push(`attempts ${g.attempts} ≠ ${f.attempts}`)
  if (g.fallback !== f.fallback) problems.push(`fallback ${g.fallback} ≠ ${f.fallback}`)
  if (!same(h.tee.x, f.tee[0]) || !same(h.tee.y, f.tee[1])) problems.push('tee moved')
  if (!same(h.pin.x, f.pin[0]) || !same(h.pin.y, f.pin[1])) problems.push('pin moved')
  if (h.pinCandidates.length !== f.pins.length || h.pinCandidates.some((p, i) => !same(p.x, f.pins[i][0]) || !same(p.y, f.pins[i][1]))) problems.push('pin positions differ')
  const fp = holeFingerprint(h)
  if (fp !== f.fingerprint) problems.push('fingerprint differs')
  if (problems.length) fail(`${where}: ${problems.join(', ')}`)
  else passed++
}
console.log(`course generator: ${passed} of ${picked.length} recorded holes identical to Birdies (${((Date.now() - started) / 1000).toFixed(0)} s), ${codes.length} codes round-trip`)

failures += runRecipeChecks(DATA, all)
failures += runGeneration6Checks()
failures += runCourseCodeChecks()

if (failures > 0) {
  console.log(`course checks: ${failures} failed`)
  process.exit(1)
}
console.log('course checks: all passed')
