/**
 * Build library (Dec 10 2026, Brendan: "design a bunch of tree and rock types that get saved and
 * used in the build of the course generator"): tree and rock types saved from the Trees and Rocks
 * labs (public/sim-labs/buildLibrary.js writes the same format): the lab preset + only the numbers
 * that differ. Stored in localStorage `sas-build-library`, so it's one list per PC; `by` = the
 * golfer who saved it (missing on types from before Dec 11 2026 and on ones out of a course code).
 *
 * Ticking a type is all it takes to use it (Dec 11 2026: build profiles are gone). The ticked types
 * are copied INTO the course code (courseCode.ts), so the code alone rebuilds the course.
 */
import type { Bag, CourseLook, LookType } from '../../../../shared/course/courseCode'
import { MAX_ROCK_TYPES, MAX_TREE_TYPES } from '../../../../shared/course/courseCode'

export interface SavedType {
  id: string
  name: string
  base: string
  p: Bag
  saved: string
  by?: string
}

export interface BuildLibrary {
  trees: SavedType[]
  rocks: SavedType[]
}

export interface TickedType {
  /** Library id. */
  id: string
  /** Course species / rock type it stands in for ('' = any, FEATURED = starred; only older course codes name a species). */
  for: string
}

export interface Ticked {
  trees: TickedType[]
  rocks: TickedType[]
}

export const NONE_TICKED: Ticked = { trees: [], rocks: [] }

const LIB_KEY = 'sas-build-library'

export function readLibrary(): BuildLibrary {
  try {
    const v = JSON.parse(localStorage.getItem(LIB_KEY) ?? 'null') as Partial<BuildLibrary> | null
    return { trees: Array.isArray(v?.trees) ? v!.trees : [], rocks: Array.isArray(v?.rocks) ? v!.rocks : [] }
  } catch {
    return { trees: [], rocks: [] }
  }
}

export function deleteType(kind: 'trees' | 'rocks', id: string): void {
  const lib = readLibrary()
  lib[kind] = lib[kind].filter((t) => t.id !== id)
  localStorage.setItem(LIB_KEY, JSON.stringify(lib))
}

export const newId = (): string => Date.now().toString(36) + Math.random().toString(36).slice(2, 6)

/** The look the ticked types put in a course code (deleted ones are skipped). */
export function tickedLook(t: Ticked, ground: Bag, lib: BuildLibrary = readLibrary()): CourseLook {
  const conv = (list: TickedType[], saved: SavedType[], max: number): LookType[] =>
    list
      .map((x) => {
        const s = saved.find((y) => y.id === x.id)
        return s ? { base: s.base, for: x.for, p: { ...s.p } } : null
      })
      .filter((x): x is LookType => x !== null)
      .slice(0, max)
  return { ground: { ...ground }, trees: conv(t.trees, lib.trees, MAX_TREE_TYPES), rocks: conv(t.rocks, lib.rocks, MAX_ROCK_TYPES) }
}

export const LIBRARY_KEYS = [LIB_KEY]
