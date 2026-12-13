/**
 * The Sim tab's handle on its course worker: one worker, started on first use, one request at a time.
 * A hole someone is waiting for always goes first; the rest of the course is made in the background,
 * when the app is idle and no hole is being built in 3D.
 */
import type { GenTuning } from '../../../../shared/course/tuning'
import type { CourseInfo, CourseRequest, CourseResponse, HoleView } from './courseTypes'

type Body = CourseRequest extends infer R ? (R extends CourseRequest ? Omit<R, 'id'> : never) : never
interface Job { body: Body; resolve: (r: CourseResponse) => void; reject: (e: Error) => void }

let worker: Worker | null = null
let nextId = 1
let running: Job | null = null
const first: Job[] = []
const later: Job[] = []
let held = 0
let idle = false

function getWorker(): Worker {
  if (worker) return worker
  worker = new Worker(new URL('./courseWorker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (e: MessageEvent<CourseResponse>) => {
    const job = running
    running = null
    job?.resolve(e.data)
    pump()
  }
  // A worker that can't start or crashes must not leave the queue stuck.
  worker.onerror = (e) => {
    const job = running
    running = null
    worker?.terminate()
    worker = null
    job?.reject(new Error(e.message || 'The course generator stopped'))
    pump()
  }
  return worker
}

function start(job: Job): void {
  running = job
  getWorker().postMessage({ ...job.body, id: nextId++ } as CourseRequest)
}

function pump(): void {
  if (running) return
  const job = first.shift()
  if (job) return start(job)
  if (!later.length || held > 0 || idle) return
  idle = true
  requestIdleCallback(
    () => {
      idle = false
      if (running || first.length || held > 0) return pump()
      const next = later.shift()
      if (next) start(next)
    },
    { timeout: 1500 },
  )
}

/** Background holes wait until the returned function is called (a hole is being built in 3D). */
export function holdBackground(): () => void {
  held++
  let done = false
  return () => {
    if (done) return
    done = true
    held--
    pump()
  }
}

function ask(body: Body, background = false): Promise<CourseResponse> {
  return new Promise((resolve, reject) => {
    ;(background ? later : first).push({ body, resolve, reject })
    pump()
  })
}

export async function loadCourse(code: string, tuning: GenTuning | null = null): Promise<CourseInfo> {
  const r = await ask({ kind: 'course', code, tuning })
  if (r.kind === 'error') throw new Error(r.message)
  if (r.kind !== 'course') throw new Error('Unexpected answer')
  const { id: _id, kind: _kind, ...info } = r
  return info
}

export async function loadHole(code: string, hole: number, aspect: number, tuning: GenTuning | null = null, background = false): Promise<HoleView> {
  const r = await ask({ kind: 'hole', code, hole, aspect, tuning }, background)
  if (r.kind === 'error') throw new Error(r.message)
  if (r.kind !== 'hole') throw new Error('Unexpected answer')
  return r.hole
}
