/** The Sim tab's handle on its course worker: one worker, started on first use, requests answered in order. */
import type { GenTuning } from '../../../../shared/course/tuning'
import type { CourseInfo, CourseRequest, CourseResponse, HoleView } from './courseTypes'

let worker: Worker | null = null
let nextId = 1
const waiting = new Map<number, { resolve: (r: CourseResponse) => void }>()

function getWorker(): Worker {
  if (worker) return worker
  worker = new Worker(new URL('./courseWorker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (e: MessageEvent<CourseResponse>) => {
    const w = waiting.get(e.data.id)
    waiting.delete(e.data.id)
    w?.resolve(e.data)
  }
  return worker
}

type Body = CourseRequest extends infer R ? (R extends CourseRequest ? Omit<R, 'id'> : never) : never

function ask(body: Body): Promise<CourseResponse> {
  const id = nextId++
  return new Promise((resolve) => {
    waiting.set(id, { resolve })
    getWorker().postMessage({ ...body, id } as CourseRequest)
  })
}

export async function loadCourse(code: string, tuning: GenTuning | null = null): Promise<CourseInfo> {
  const r = await ask({ kind: 'course', code, tuning })
  if (r.kind === 'error') throw new Error(r.message)
  if (r.kind !== 'course') throw new Error('Unexpected answer')
  const { id: _id, kind: _kind, ...info } = r
  return info
}

export async function loadHole(code: string, hole: number, aspect: number, tuning: GenTuning | null = null): Promise<HoleView> {
  const r = await ask({ kind: 'hole', code, hole, aspect, tuning })
  if (r.kind === 'error') throw new Error(r.message)
  if (r.kind !== 'hole') throw new Error('Unexpected answer')
  return r.hole
}
