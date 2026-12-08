/**
 * Grades are history (Brendan, Dec 5 2026: "once a shot or session grade has
 * been scored, it is history. the engine is always changing so having an old
 * score being changed by others results is odd").
 *
 * When a shot is first graded, its grade is saved on the shot (Shot.graded)
 * with the scoring model and the club + numbers it was graded on. From then on
 * the engine hands back that saved grade instead of a fresh one, for the club
 * and session grades, the all-time rating, the plot and the website alike.
 *
 * Graded again only when the SHOT changes (club fixed, numbers re-read: its
 * signature no longer matches) or when it moves to another golfer (D23,
 * scorecardStore.regradeDay drops the saved grades). Learning (the golfer's
 * targets, the master) still reads every shot's numbers as before.
 *
 * Shots saved before 3.1 have no saved grade: they're graded fresh each time
 * (and saved the next time their day is written).
 */
import type { FrozenGrade, SessionGrade, Shot, ShotGrade } from '../types'

/** Short, stable signature of what a shot was graded on: its club + measured numbers */
export function shotSig(shot: Pick<Shot, 'club' | 'metrics'>): string {
  const m = shot.metrics ?? {}
  const keys = Object.keys(m).filter((k) => typeof (m as Record<string, unknown>)[k] === 'number').sort()
  const text = `${shot.club ?? ''}|${keys.map((k) => `${k}=${(m as Record<string, number>)[k]}`).join(',')}`
  // FNV-1a, 32-bit, as 8 hex digits
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

/** The shot's saved grade, if it still matches the shot */
export function frozenFor(shot: Shot): FrozenGrade | undefined {
  const g = shot.graded
  if (!g || typeof g !== 'object' || !g.score || typeof g.score.total !== 'number' || !Number.isFinite(g.score.total)) return undefined
  return g.sig === shotSig(shot) ? g : undefined
}

/** A saved grade as the engine hands it back */
export function frozenShotGrade(g: FrozenGrade, fresh?: ShotGrade): ShotGrade {
  return {
    ...(fresh ?? {}),
    status: 'graded',
    live: g.score,
    final: g.score,
    diagnosis: g.diagnosis ?? fresh?.diagnosis,
    ...(g.guess ? { guess: g.guess } : {}),
    frozen: { model: g.model, at: g.at }
  }
}

/**
 * Save the grade on every graded shot that doesn't have one yet (or whose club /
 * numbers changed). Returns the shots to save; unchanged shots come back as they were.
 */
export function stampGrades(shots: Shot[], grade: SessionGrade | null, model: string, now = new Date().toISOString()): Shot[] {
  if (!grade) return shots
  return shots.map((s) => {
    if (frozenFor(s)) return s
    const g = grade.shots[s.id]
    const score = g?.status === 'graded' ? g.final ?? g.live : undefined
    if (!score) {
      // No grade now and the saved one no longer fits the shot: drop it
      if (!s.graded) return s
      const { graded: _old, ...rest } = s
      return rest
    }
    const frozen: FrozenGrade = {
      model,
      at: now,
      sig: shotSig(s),
      score,
      ...(g!.diagnosis ? { diagnosis: g!.diagnosis } : {}),
      ...(g!.guess ? { guess: g!.guess } : {})
    }
    return { ...s, graded: frozen }
  })
}

/** Shots with their saved grades taken off (they moved to another golfer: grade them again for that golfer) */
export function unfreeze(shots: Shot[]): Shot[] {
  return shots.map((s) => {
    if (!s.graded) return s
    const { graded: _old, ...rest } = s
    return rest
  })
}
