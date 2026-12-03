/**
 * Sim bridge — the contract between Sendaswing Desktop and the 2D course
 * simulator (Birdies & Doubles web port), v1.0.1 PLACEHOLDER (Dec 3 2026).
 *
 * The simulator is being built as a separate web app (Brendan + GPT). Later it
 * runs inside the app's **Sim** tab (components/sim/SimView.tsx) as an embedded
 * page. The two sides talk ONLY through window.postMessage with the messages
 * below — the sim never gets Node, files or the cameras.
 *
 * Nothing here is wired up yet. It exists so the web game can be written
 * against a fixed shape and dropped in later. Full write-up for the game side:
 * docs/SIM-INTEGRATION.md. Bump SIM_BRIDGE_VERSION on any breaking change.
 *
 * Units: yards, mph, degrees, rpm. Directions: + = right of target (the same
 * rule as the launch-monitor code). Clubs: keys from shared/clubs.ts (7i, DR, 52deg).
 */

export const SIM_BRIDGE_VERSION = 1

/** Every message carries this tag so either side can ignore stray postMessages. */
export const SIM_BRIDGE_TAG = 'sendaswing-sim'

// ── App → Sim ───────────────────────────────────────────────────────────────

/** Who is playing. Sent once after `sim:ready`, and again when the golfer changes. */
export interface SimPlayer {
  /** Stable id: the online profile id once accounts exist, else the local profile id. */
  id: string
  displayName: string
  handed: 'Right' | 'Left'
  /** Club keys, longest first (the golfer's bag). */
  bag: string[]
  /** All-time Scorecard rating (0–100) or null when they have no score yet. */
  rating: number | null
}

/** One real shot from the launch monitor / screen reading, as graded by the Scorecard. */
export interface SimShot {
  id: string
  club: string | null
  ballSpeed: number
  launchAngle: number
  /** Launch direction, degrees, + = right. */
  launchDirection: number
  totalSpin: number
  /** Spin axis, degrees, + = curving right (fade/slice for a right-hander). */
  spinAxis: number
  /** Carry as the monitor measured it (the sim may fly the ball itself instead). */
  carry: number | null
  /** Scorecard grade 0–100 for this shot, if graded. */
  grade: number | null
  /** ms since epoch. */
  at: number
}

export type AppToSim =
  | { tag: typeof SIM_BRIDGE_TAG; v: number; type: 'app:hello'; appVersion: string; player: SimPlayer | null }
  | { tag: typeof SIM_BRIDGE_TAG; v: number; type: 'app:player'; player: SimPlayer | null }
  | { tag: typeof SIM_BRIDGE_TAG; v: number; type: 'app:shot'; shot: SimShot }
  | { tag: typeof SIM_BRIDGE_TAG; v: number; type: 'app:club'; club: string | null }

// ── Sim → App ───────────────────────────────────────────────────────────────

/**
 * A course is fully described by its generator seed + settings, so a course
 * can be shared ("play this one") and scores on it compared on a leaderboard.
 */
export interface SimCourse {
  seed: string
  generatorVersion: string
  name: string
  holes: number
  par: number
}

export interface SimHoleScore { hole: number; par: number; strokes: number }

export interface SimRound {
  id: string
  playerId: string
  course: SimCourse
  holes: SimHoleScore[]
  totalStrokes: number
  /** Ids of the real shots (SimShot.id) used in the round. */
  shotIds: string[]
  startedAt: number
  finishedAt: number
}

export type SimToApp =
  | { tag: typeof SIM_BRIDGE_TAG; v: number; type: 'sim:ready'; simVersion: string }
  /** The sim wants the next real shot (shows "Hit your shot" in the app). */
  | { tag: typeof SIM_BRIDGE_TAG; v: number; type: 'sim:await-shot'; suggestedClub: string | null }
  | { tag: typeof SIM_BRIDGE_TAG; v: number; type: 'sim:round-complete'; round: SimRound }
  | { tag: typeof SIM_BRIDGE_TAG; v: number; type: 'sim:error'; message: string }

/** True when a postMessage payload is one of ours (either direction). */
export function isSimBridgeMessage(data: unknown): data is AppToSim | SimToApp {
  return typeof data === 'object' && data !== null && (data as { tag?: unknown }).tag === SIM_BRIDGE_TAG
}
