/**
 * Keeps High and Medium smooth (Dec 13 2026, Brendan: High must hold a steady 60 fps on the laptop).
 * Reads how long the graphics card itself takes per frame; over budget for a while = one step down in
 * sharpness and tree detail. Steps only go down, so it can't flip back and forth; picking a quality
 * again starts over. Card time, not frames per second: a laptop on battery is held to 30 fps by its
 * own driver, and that must not cost any detail.
 */

/** What each step does: `sharp` x the tier's pixel ratio, `trees` x how tall a tree must look for real detail. */
export const EASE_STEPS = [
  { sharp: 1, trees: 1 },
  { sharp: 0.85, trees: 1.2 },
  { sharp: 0.72, trees: 1.45 },
  { sharp: 0.6, trees: 1.8 },
] as const

/** Card time allowed per frame, ms: 60 fps is 16.7, the rest is room for the odd slow one. */
export const BUDGET_MS = 13
const WINDOW = 45

export class FrameBudget {
  private ms: number[] = []
  constructor(public step = 0) {}

  /** One frame's card time. True = just went down a step. The middle value counts, so one hitch never does. */
  add(ms: number): boolean {
    this.ms.push(ms)
    if (this.ms.length < WINDOW) return false
    const mid = this.ms.sort((a, b) => a - b)[WINDOW >> 1]
    this.ms = []
    if (mid <= BUDGET_MS || this.step >= EASE_STEPS.length - 1) return false
    this.step++
    return true
  }

  /** Start the window again (a new hole, or the view stood still: an idle card runs slow). */
  clear(): void {
    this.ms = []
  }
}

interface TimerExt { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }

/** The graphics card's own stopwatch. Answers come a few frames late; null where the browser has none. */
export class CardTimer {
  private ext: TimerExt | null
  private waiting: WebGLQuery[] = []
  private running = false
  constructor(private gl: WebGL2RenderingContext) {
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExt | null
  }

  begin(): void {
    if (!this.ext || this.waiting.length > 8) return
    const q = this.gl.createQuery()
    if (!q) return
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q)
    this.waiting.push(q)
    this.running = true
  }

  /** Ends this frame's measurement and returns the finished ones, ms. */
  end(): number[] {
    const { gl, ext } = this
    if (!ext) return []
    if (this.running) gl.endQuery(ext.TIME_ELAPSED_EXT)
    this.running = false
    const out: number[] = []
    const upset = !!gl.getParameter(ext.GPU_DISJOINT_EXT)
    while (this.waiting.length && gl.getQueryParameter(this.waiting[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = this.waiting.shift()!
      if (!upset) out.push((gl.getQueryParameter(q, gl.QUERY_RESULT) as number) / 1e6)
      gl.deleteQuery(q)
    }
    return out
  }
}
