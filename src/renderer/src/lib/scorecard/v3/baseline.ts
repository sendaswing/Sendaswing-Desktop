/**
 * The baseline (Brendan, Dec 5 2026): what everyone's shots taught the model,
 * frozen for one scoring model version.
 *
 * The master file (v3/master.ts) collects every shot between releases. At
 * release time it's studied, the model tuned, and the master condensed into a
 * baseline (condenseMaster below; `npm run baseline -- <master file> <version>`
 * writes v3/baselineData.ts). The app grades against that baseline all version
 * long, so the same shot grades the same way in March and in June, and the
 * master never grades shots with grades it made itself.
 *
 * A baseline holds, per club: everyone's ball speed / launch / spin / carry,
 * what solid strikes carry vs the physics (ratio) and launch/spin vs ideal (the
 * MasterTotals the engine already used), and what good shots look like with
 * what each number costs (MasterProfile, "costing you the most"). A few KB.
 *
 * Pure TypeScript.
 */
import { MODEL_VERSION } from '../../../../../shared/scoringModel'
import { masterTotals, type MasterAggs, type MasterFile, type MasterProfile, type MasterTotals } from './master'
import { SHIPPED_BASELINE } from './baselineData'

export interface BaselineFile {
  /** Scoring model it ships with */
  model: string
  builtAt: string
  /** What it was condensed from (empty = physics only, nothing learned yet) */
  from: { shots: number; golfers: number; sessions: number; models: string[]; note?: string }
  clubs: Record<string, { picked: MasterAggs; guessed: MasterAggs }>
  /** Per club: what good shots look like and what drifting from them costs */
  profiles: Record<string, MasterProfile>
}

export function asBaseline(x: unknown): BaselineFile | null {
  const b = x as BaselineFile | null
  if (!b || typeof b !== 'object' || typeof b.model !== 'string' || !b.clubs || typeof b.clubs !== 'object') return null
  return b
}

/** The baseline that ships with this app (always the one for MODEL_VERSION) */
export function shippedBaseline(): BaselineFile {
  return SHIPPED_BASELINE
}

/**
 * Condense a master (or several, merged first) into a baseline for `model`.
 * Flagged shots (numbers that can't be real) were already left out of the
 * club numbers when collected, and are left out of the profiles here.
 */
export function condenseMaster(file: MasterFile, model: string, note?: string): BaselineFile {
  const t = masterTotals(file)
  const profiles: BaselineFile['profiles'] = {}
  const clubs = new Set<string>(Object.keys(t.clubs))
  for (const s of Object.values(file.sessions)) for (const sh of s?.shots ?? []) if (sh?.club) clubs.add(sh.club)
  for (const club of [...clubs].sort()) {
    const p = t.profile(club)
    if (p) profiles[club] = p
  }
  const models = new Set<string>()
  for (const s of Object.values(file.sessions)) {
    if (s?.model) models.add(s.model)
    for (const sh of s?.shots ?? []) if (sh?.v) models.add(sh.v)
  }
  return {
    model,
    builtAt: new Date().toISOString(),
    from: { shots: Math.round(t.shots * 10) / 10, golfers: t.golfers, sessions: Object.keys(file.sessions).length, models: [...models].sort(), ...(note ? { note } : {}) },
    clubs: t.clubs,
    profiles
  }
}

const cache = new WeakMap<BaselineFile, MasterTotals>()

/** The baseline as the engine reads it (same shape it read from the live master before 3.1) */
export function baselineTotals(b: BaselineFile | null | undefined): MasterTotals {
  const base = b ?? SHIPPED_BASELINE
  const hit = cache.get(base)
  if (hit) return hit
  let shots = 0
  for (const c of Object.values(base.clubs)) shots += (c.picked?.ballSpeed?.n ?? 0) + (c.guessed?.ballSpeed?.n ?? 0)
  const out: MasterTotals = {
    clubs: base.clubs,
    golfers: base.from?.golfers ?? 0,
    shots,
    profile: (club) => base.profiles?.[club]
  }
  cache.set(base, out)
  return out
}

/** True when the shipped baseline is for this app's model (a mismatch means a release step was missed) */
export function baselineMatches(): boolean {
  return SHIPPED_BASELINE.model === MODEL_VERSION
}
