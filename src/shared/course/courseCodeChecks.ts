/**
 * Checks for full course codes (courseCode.ts): round trips, SAS2 stays SAS2, damage is caught,
 * the look never changes the layout part. Run by checks.ts.
 */
import { courseCode, designPart, emptyLook, parseCourseCode, MAX_TREE_TYPES } from './courseCode'
import type { FullCourse } from './courseCode'
import { designCode, makeDesign } from './codes'
import { BiomeId, CourseMode } from './types'

export function runCourseCodeChecks(): number {
  let failures = 0
  const check = (ok: boolean, what: string): void => {
    if (!ok) {
      failures++
      console.error('FAIL course code: ' + what)
    }
  }
  const design = makeDesign({ seed: 0x1234abcd, conditionsSeed: 0x0badf00d, biome: BiomeId.Desert, mode: CourseMode.Normal, count: 18 })
  const sas2 = designCode(design)
  check(courseCode({ design, day: {}, look: emptyLook() }) === sas2, 'nothing set by hand = the SAS2 code')
  check(parseCourseCode(sas2).design.seed === design.seed, 'SAS2 codes still read')

  const full: FullCourse = {
    design,
    day: { windMph: 18, windFromDeg: 270, tempF: 95, stimp: 13.5, greenFirmness: 0.71 },
    look: {
      ground: { pattern: 2, stripeW: 4.5, blades: 0, tex0: 'grass002' },
      trees: [
        { base: 'oak', for: '', p: { height: 18, gnarl: 0.72, leaf: 'maple', name: 'Big oak' } },
        { base: 'cactus', for: 'saguaro', p: { hue: -0.03 } },
      ],
      rocks: [{ base: 'butte', for: '', p: { erosion: 0.55, tex: 'rock022' } }],
    },
  }
  const code = courseCode(full)
  check(code.startsWith('SAS3-'), 'something set by hand = SAS3')
  check(code.length < 260, `SAS3 code stays short (${code.length} chars)`)
  const back = parseCourseCode(code)
  check(JSON.stringify(back) === JSON.stringify(full), 'SAS3 round-trips exactly')
  check(courseCode(back) === code, 'SAS3 code is stable')
  check(parseCourseCode(code.toLowerCase()).day.windMph === 18, 'lower case still reads')
  check(designPart(code) === sas2, 'the generator part of a SAS3 code is the SAS2 code')

  const damaged = code.slice(0, 30) + (code[30] === 'A' ? 'B' : 'A') + code.slice(31)
  let threw = false
  try {
    parseCourseCode(damaged)
  } catch {
    threw = true
  }
  check(threw, 'a damaged SAS3 code is caught')

  const many: FullCourse = { design, day: {}, look: { ground: {}, trees: Array.from({ length: 20 }, () => ({ base: 'pine', for: '', p: {} })), rocks: [] } }
  check(parseCourseCode(courseCode(many)).look.trees.length === MAX_TREE_TYPES, `tree types are capped at ${MAX_TREE_TYPES}`)

  console.log(`course codes: ${failures === 0 ? 'all passed' : failures + ' failed'} (example SAS3 ${code.length} chars)`)
  return failures
}
