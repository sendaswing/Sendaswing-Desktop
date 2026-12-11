/**
 * Build library and build profiles (Dec 10 2026, Brendan: "design a bunch of tree and rock types
 * that get saved and used in the build of the course generator").
 *
 * - Library (`sas-build-library`): tree and rock types saved from the Trees and Rocks labs
 *   (public/sim-labs/buildLibrary.js writes the same format): the lab preset + only the numbers
 *   that differ.
 * - Profiles (`sas-build-profiles`): a named set of up to 12 tree types, 8 rock types and grass
 *   settings, picked in Sim → Quickplay → Advanced. A profile is copied INTO the course code when a
 *   course is made (courseCode.ts), so the code alone rebuilds the course; editing a profile later
 *   never changes a course already made.
 */
import type { Bag, CourseLook, LookType } from '../../../../shared/course/courseCode'
import { MAX_ROCK_TYPES, MAX_TREE_TYPES } from '../../../../shared/course/courseCode'

export interface SavedType {
  id: string
  name: string
  base: string
  p: Bag
  saved: string
}

export interface BuildLibrary {
  trees: SavedType[]
  rocks: SavedType[]
}

export interface ProfileType {
  /** Library id it came from (for showing which are picked). */
  id: string
  /** Course species / rock type it stands in for ('' = any). */
  for: string
}

export interface BuildProfile {
  id: string
  name: string
  trees: ProfileType[]
  rocks: ProfileType[]
  ground: Bag
}

const LIB_KEY = 'sas-build-library'
const PROFILES_KEY = 'sas-build-profiles'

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

export function readProfiles(): BuildProfile[] {
  try {
    const v = JSON.parse(localStorage.getItem(PROFILES_KEY) ?? '[]') as BuildProfile[]
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}

export function saveProfile(p: BuildProfile): void {
  const list = readProfiles().filter((x) => x.id !== p.id)
  list.push({ ...p, trees: p.trees.slice(0, MAX_TREE_TYPES), rocks: p.rocks.slice(0, MAX_ROCK_TYPES) })
  localStorage.setItem(PROFILES_KEY, JSON.stringify(list))
}

export function deleteProfile(id: string): void {
  localStorage.setItem(PROFILES_KEY, JSON.stringify(readProfiles().filter((x) => x.id !== id)))
}

export const newId = (): string => Date.now().toString(36) + Math.random().toString(36).slice(2, 6)

/** The look a profile puts in a course code (types it names that were deleted are skipped). */
export function profileLook(p: Pick<BuildProfile, 'trees' | 'rocks' | 'ground'>, lib: BuildLibrary = readLibrary()): CourseLook {
  const conv = (list: ProfileType[], saved: SavedType[], max: number): LookType[] =>
    list
      .map((t) => {
        const s = saved.find((x) => x.id === t.id)
        return s ? { base: s.base, for: t.for, p: { ...s.p } } : null
      })
      .filter((x): x is LookType => x !== null)
      .slice(0, max)
  return { ground: { ...p.ground }, trees: conv(p.trees, lib.trees, MAX_TREE_TYPES), rocks: conv(p.rocks, lib.rocks, MAX_ROCK_TYPES) }
}

export const LIBRARY_KEYS = [LIB_KEY, PROFILES_KEY]
