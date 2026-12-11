/**
 * The baseline that ships with this scoring model (v3/baseline.ts).
 * WRITTEN BY `npm run baseline -- <master file> <version>` at release time; edit by hand only to reset it.
 *
 * 3.1 (Dec 5 2026): empty, physics only. Everything collected before 3.1 was BEEF
 * test data (to be wiped), so 3.1 starts clean and collects into
 * scorecard-master-3.1.json for the next release.
 *
 * 3.2 (Dec 10 2026): still physics only. The 3.1 master held one test session
 * (Granite Links, granitetest), too little to learn from; 3.2 collects into
 * scorecard-master-3.2.json.
 */
import type { BaselineFile } from './baseline'

export const SHIPPED_BASELINE: BaselineFile = {
  model: '3.2',
  builtAt: '2026-12-10T00:00:00.000Z',
  from: { shots: 0, golfers: 0, sessions: 0, models: [], note: 'Physics only: nothing learned yet (3.1 held one test session)' },
  clubs: {},
  profiles: {}
}
