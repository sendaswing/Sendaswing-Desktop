/**
 * Release step (Dec 5 2026, scoring model releases): condense one or more master
 * files into the baseline the next scoring model ships with.
 *
 *   npm run baseline -- <master file> [<more master files> …] <next version>
 *   npm run baseline -- "I:\data\scorecard-master-3.1.json" 3.2
 *
 * Writes src/renderer/src/lib/scorecard/v3/baselineData.ts and prints what went
 * in. Then: set MODEL_VERSION in src/shared/scoringModel.ts to the same version,
 * run `npm test`, and ship. Masters from several PCs can be given together.
 */
import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { asMasterFile, type MasterFile } from '../src/renderer/src/lib/scorecard/v3/master'
import { condenseMaster } from '../src/renderer/src/lib/scorecard/v3/baseline'

const args = process.argv.slice(2)
const version = args[args.length - 1]
const files = args.slice(0, -1)
if (!files.length || !/^\d+(\.\d+)*[a-z0-9.-]*$/i.test(version ?? '')) {
  console.error('Usage: npm run baseline -- <master file> [<more master files> …] <next version, e.g. 3.2>')
  process.exit(1)
}

const merged: MasterFile = { version: 1, updatedAt: new Date().toISOString(), sessions: {} }
files.forEach((path, i) => {
  const m = asMasterFile(JSON.parse(readFileSync(path, 'utf-8')))
  if (!m) throw new Error(`Not a master file: ${path}`)
  for (const [key, s] of Object.entries(m.sessions)) merged.sessions[files.length > 1 ? `${i}:${key}` : key] = s
})

const base = condenseMaster(merged, version, `Condensed from ${files.length} master file${files.length === 1 ? '' : 's'}`)
const out = join(__dirname, '..', 'src', 'renderer', 'src', 'lib', 'scorecard', 'v3', 'baselineData.ts')
writeFileSync(out, `/**
 * The baseline that ships with this scoring model (v3/baseline.ts).
 * WRITTEN BY \`npm run baseline -- <master file> <version>\` at release time; edit by hand only to reset it.
 *
 * ${version} (${base.builtAt.slice(0, 10)}): ${base.from.shots} shots, ${base.from.golfers} golfers, ${base.from.sessions} sessions, graded by model ${base.from.models.join(', ') || '?'}.
 */
import type { BaselineFile } from './baseline'

export const SHIPPED_BASELINE: BaselineFile = ${JSON.stringify(base, null, 2)}
`, 'utf-8')

const clubs = Object.keys(base.clubs).sort()
console.log(`Baseline ${version}: ${base.from.shots} shots, ${base.from.golfers} golfers, ${base.from.sessions} sessions`)
console.log(`Clubs: ${clubs.join(' ') || '(none)'}`)
console.log(`Good-shot profiles: ${Object.keys(base.profiles).sort().join(' ') || '(none, a club needs 20 shots)'}`)
console.log(`Wrote ${out}`)
console.log(`Next: set MODEL_VERSION = '${version}' in src/shared/scoringModel.ts, then npm test.`)
