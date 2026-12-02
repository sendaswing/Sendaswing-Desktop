/**
 * Tie launch-monitor shots to the swing videos they were hit with (Brendan,
 * Dec 1 2026: "if recording shots in capture mode, the scorecard should tie
 * the video with the recorded swings and display the data in Analyze").
 *
 * Both sides tell this module what happened and when:
 *  - a Buffered swing was saved (all angles) — with the moment it was
 *    triggered (the strike);
 *  - a Standard recording was saved — with when it started and stopped;
 *  - a launch-monitor shot came in (GSPro OpenConnect, R10, screen reading…).
 *
 * Whichever arrives second makes the pair: a shot counts for a Buffered swing
 * when it lands from SHOT_BEFORE_MS before the strike to SHOT_AFTER_MS after
 * it (screen reading waits for the sim's numbers to stop counting, so it can
 * be 10–20 s late); for a Standard recording, anywhere from its start to
 * SHOT_AFTER_MS after its stop (several shots can share one recording). The
 * same golfer only. The pair is written to the swing index
 * (swings:link-shot), where Analyze reads it back.
 *
 * Nothing here touches the cameras or the capture buffers.
 */

const api = (): any => (window as any).electronAPI

export const LINK_TUNING = {
  /** A shot can arrive this long before the strike is known to the app */
  shotBeforeMs: 4000,
  /** …and this long after it (screen reading is the slow one) */
  shotAfterMs: 25000,
  /** Forget unmatched swings / shots after this long */
  keepMs: 90000
}

interface PendingSwing {
  paths: string[]
  player: string | null
  /** Buffered: strike time. Standard: recording start → stop. Epoch ms. */
  from: number
  to: number
  /** Standard recordings take every shot in their window; a Buffered swing takes one */
  many: boolean
  taken: number
  noted: number
  label: string
}

interface PendingShot {
  id: string
  player: string | null
  date: string
  at: number
  linked: boolean
}

let swings: PendingSwing[] = []
let shots: PendingShot[] = []
let onLinked: ((label: string) => void) | null = null

/** The toast to show when a pair is made (set once by the app). */
export function setLinkNotifier(fn: (label: string) => void): void {
  onLinked = fn
}

function prune(now: number): void {
  swings = swings.filter((s) => now - Math.max(s.to, s.noted) < LINK_TUNING.keepMs)
  shots = shots.filter((s) => now - s.at < LINK_TUNING.keepMs)
}

function fits(sw: PendingSwing, sh: PendingShot): boolean {
  if ((sw.player ?? null) !== (sh.player ?? null)) return false
  if (!sw.many && sw.taken > 0) return false
  return sh.at >= sw.from - LINK_TUNING.shotBeforeMs && sh.at <= sw.to + LINK_TUNING.shotAfterMs
}

/** Distance in time used to pick the best pair (a Buffered swing's strike vs the shot). */
function gap(sw: PendingSwing, sh: PendingShot): number {
  if (sh.at >= sw.from && sh.at <= sw.to) return 0
  return sh.at < sw.from ? sw.from - sh.at : sh.at - sw.to
}

async function link(sw: PendingSwing, sh: PendingShot): Promise<void> {
  sw.taken++
  sh.linked = true
  try {
    const r = await api()?.swings?.linkShot?.(sw.paths, { id: sh.id, player: sh.player, date: sh.date })
    if (r?.ok) onLinked?.(sw.label)
  } catch (err) {
    console.warn('[swingLink] could not link', err)
  }
}

function match(): void {
  const now = Date.now()
  prune(now)
  // Oldest shot first, each to its closest free swing
  for (const sh of [...shots].filter((x) => !x.linked).sort((a, b) => a.at - b.at)) {
    const best = swings.filter((sw) => fits(sw, sh)).sort((a, b) => gap(a, sh) - gap(b, sh))[0]
    if (best) void link(best, sh)
  }
}

/** A Buffered swing was saved (every angle's file). `strikeAt` = epoch ms of the trigger. */
export function noteSwing(paths: string[], strikeAt: number, player: string | null, label = 'Swing'): void {
  if (!paths.length) return
  swings.push({ paths, player: player ?? null, from: strikeAt, to: strikeAt, many: false, taken: 0, noted: Date.now(), label })
  match()
}

/** A Standard recording was saved (every angle's file), recorded from `start` to `stop` (epoch ms). */
export function noteRecording(paths: string[], start: number, stop: number, player: string | null, label = 'Recording'): void {
  if (!paths.length) return
  swings.push({ paths, player: player ?? null, from: start, to: Math.max(start, stop), many: true, taken: 0, noted: Date.now(), label })
  match()
}

/** A launch-monitor shot was added to the Scorecard. */
export function noteShot(id: string, player: string | null, date: string, atIso: string): void {
  const at = Date.parse(atIso)
  if (!id || !date || !Number.isFinite(at)) return
  shots.push({ id, player: player ?? null, date, at, linked: false })
  match()
}

/** For the checks */
export function _resetLinks(): void {
  swings = []
  shots = []
}
