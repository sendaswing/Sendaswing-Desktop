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
import { targetGrade } from './engines/targetGrade'

let engine: ScoringEngine | null = null

export function registerScoringEngine(e: ScoringEngine): void {
  engine = e
}

export function getScoringEngine(): ScoringEngine | null {
  return engine
}

// ── Installed engine ─────────────────────────────────────────────────────────
// Target Grade v3 (Nov 30 2026, D20): learned per-golfer targets, filled-in
// numbers (*), cause of each miss + session patterns, target tracking.
// To go back to Golf Skill Rating v2, register golfSkillRating instead.
registerScoringEngine(targetGrade)
void golfSkillRating
