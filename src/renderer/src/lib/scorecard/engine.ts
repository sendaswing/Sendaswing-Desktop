/**
 * Scoring engine registry. The Scorecard tab uses whichever engine is
 * registered here.
 *
 * To swap or add an engine:
 *   1. Put it in lib/scorecard/engines/<name>.ts, exporting a ScoringEngine
 *      (see types.ts).
 *   2. Import it below and call registerScoringEngine(thatEngine).
 */
import type { ScoringEngine } from './types'
import { golfSkillRating } from './engines/golfSkillRating'

let engine: ScoringEngine | null = null

export function registerScoringEngine(e: ScoringEngine): void {
  engine = e
}

export function getScoringEngine(): ScoringEngine | null {
  return engine
}

// ── Installed engine ─────────────────────────────────────────────────────────
// Golf Skill Rating v2 (Brendan's golf-flight-rankings algorithm, beta)
registerScoringEngine(golfSkillRating)
