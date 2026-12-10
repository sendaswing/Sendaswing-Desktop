/** Saved-course checks: every Birdies saved course rebuilds to the same ground (run by checks.ts). */
import { readFileSync } from 'fs'
import { join } from 'path'
import { holeFingerprint } from './identity'
import { buildRecipeHole, groundFingerprint, parseRecipe, recipeDrifted, resolveRecipeConditions } from './recipe'

interface SavedCourse {
  file: string
  name: string
  holes: { hole: number; par: number; yards: number; edited: boolean; fingerprint: string }[]
}

/** Returns the number of failures. Without `all`, checks holes 1, 2 and the last of each course. */
export function runRecipeChecks(dataDir: string, all: boolean): number {
  const saved: SavedCourse[] = JSON.parse(readFileSync(join(dataDir, 'saved-courses.json'), 'utf8')).courses
  let failures = 0
  let passed = 0
  let checked = 0
  const started = Date.now()
  for (const course of saved) {
    const recipe = parseRecipe(readFileSync(join(dataDir, 'saved-' + course.file), 'utf8'))
    if (recipe.name !== course.name) {
      failures++
      console.log(`  FAIL ${course.file}: name ${recipe.name} ≠ ${course.name}`)
    }
    const profile = resolveRecipeConditions(recipe)
    recipe.holes.forEach((h, i) => {
      if (!all && i > 1 && i !== recipe.holes.length - 1) return
      checked++
      const want = course.holes[i]
      const hole = buildRecipeHole(recipe, i, profile)
      const problems: string[] = []
      if (hole.par !== want.par) problems.push(`par ${hole.par} ≠ ${want.par}`)
      if (hole.yards !== want.yards || hole.yards !== h.yards) problems.push(`yards ${hole.yards} ≠ ${want.yards}`)
      if (h.fingerprint !== 0 && groundFingerprint(hole) !== h.fingerprint)
        problems.push(`ground ${groundFingerprint(hole).toString(16).padStart(8, '0')} ≠ ${h.fingerprint.toString(16).padStart(8, '0')}`)
      if (holeFingerprint(hole) !== want.fingerprint) problems.push('fingerprint differs')
      if (recipeDrifted(h, hole)) problems.push('drifted')
      if (problems.length) {
        failures++
        console.log(`  FAIL ${recipe.name} hole ${h.number}: ${problems.join(', ')}`)
      } else passed++
    })
  }
  console.log(`saved courses: ${passed} of ${checked} holes identical to Birdies across ${saved.length} courses (${((Date.now() - started) / 1000).toFixed(0)} s)`)
  return failures
}
