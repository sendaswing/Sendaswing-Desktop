/**
 * Scoring engine registry. Nothing is installed yet, so the Scorecard tab
 * shows "not installed" and keeps shots unscored.
 *
 * To install Brendan's algorithm (beta):
 *   1. Put it in lib/scorecard/engines/<name>.ts, exporting a ScoringEngine
 *      (see types.ts).
 *   2. Import it below and call registerScoringEngine(thatEngine).
 */
import type { ScoringEngine } from './types'

let engine: ScoringEngine | null = null

export function registerScoringEngine(e: ScoringEngine): void {
  engine = e
}

export function getScoringEngine(): ScoringEngine | null {
  return engine
}

// ── Installed engines (none yet) ─────────────────────────────────────────────
// import { myEngine } from './engines/myEngine'
// registerScoringEngine(myEngine)
