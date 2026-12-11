/**
 * The scoring model version (Brendan, Dec 5 2026: "once a shot or session grade
 * has been scored, it is history … update the scoring model in version releases
 * only").
 *
 *  - Every shot keeps the grade it got when it was hit, with this version on it
 *    (Shot.graded, lib/scorecard/v3/frozen.ts). Old grades are never redone.
 *  - Within a version, grading uses the baseline that ships with it
 *    (lib/scorecard/v3/baselineData.ts), never the live master file, so the
 *    same shot grades the same way all version long.
 *  - The master file only collects: <DB>/scorecard-master-<version>.json, one
 *    per version (a new version starts a fresh one; old ones stay for study).
 *  - At release time: study the master, tune the model, condense the master into
 *    the next baseline (npm run baseline -- <master file> <next version>), and
 *    bump this number.
 *
 * Shared by main (master file name) and the renderer (engine, stamps).
 * History: 3.0-beta (Nov 30 – Dec 5 2026, live master, regraded history) → 3.1
 * → 3.2 (Dec 10 2026: stricter accuracy curve, the 90s need a near-perfect miss).
 */
export const MODEL_VERSION = '3.2'

/** File name of the master for a model version */
export function masterFileName(model: string = MODEL_VERSION): string {
  return `scorecard-master-${model.replace(/[^0-9a-z.-]/gi, '')}.json`
}
