/**
 * Full course codes (Dec 10 2026, Brendan: "that seed will carry all conditions so anyone with
 * that seed will have the exact same course and conditions"; the code carries the build profile).
 *
 * A course code is locked: it carries everything about the course, and editing anything makes a
 * new code. SAS1 / SAS2 (codes.ts) carry the layout seed, the day seed and the design settings.
 * SAS3 adds, after the same SAS2 part:
 *   - the day set by hand (dayOverrides.ts: wind, temperature, green speed, firmness …),
 *   - the look: grass settings, and the build profile's tree and rock types as generator
 *     parameters (the labs' own numbers, only those that differ from the type's preset),
 *   - the course name, if it isn't the layout's default name (courseName.ts),
 *   - the generator tuning set by hand (fairway width, green size, doglegs …; Dec 10 2026), which
 *     DOES change the layout: the code carries it, so the course is still the same for everyone.
 * Nothing is a mesh or a picture, so the code stays short; with nothing set by hand the code is
 * plain SAS2, so SAS2 codes keep working as they are.
 *
 * Layout and play never depend on the look: tree sizes and collision come from the layout; the
 * tree types only say what the trees look like. The extra part is base 32 (upper case, no dashes)
 * so a code survives being typed or upper-cased.
 *
 * Key lists below are APPEND ONLY: a key's position is how old codes name it.
 */
import { SAS2_PREFIX, codeChecksum, designCode, parseDesignCode } from './codes'
import type { DesignSettings } from './types'
import { DAY_KNOBS } from './dayOverrides'
import type { DayOverrides } from './dayOverrides'
import { tuningDiff } from './tuning'
import { courseName } from './courseName'
import type { GenTuning } from './tuning'

export const SAS3_PREFIX = 'SAS3-'
/** Most tree and rock types one course (one build profile) can carry. */
export const MAX_TREE_TYPES = 12
export const MAX_ROCK_TYPES = 8

/** `for` of a starred type: it draws only the feature trees / the main rock of a rock formation. */
export const FEATURED = 'feature'

export type Bag = Record<string, number | string>

/** A custom tree or rock type: a lab preset, the numbers changed from it, and what it stands in for. */
export interface LookType {
  /** The lab preset it starts from (tree or rock species key). */
  base: string
  /** The course species / rock type it draws ('' = any ordinary one, FEATURED = the feature ones). */
  for: string
  /** Lab parameters that differ from the preset (name included if renamed). */
  p: Bag
}

export interface CourseLook {
  /** Grass settings that differ from the defaults (GROUND_KEYS). */
  ground: Bag
  trees: LookType[]
  rocks: LookType[]
}

export interface FullCourse {
  design: DesignSettings
  day: DayOverrides
  look: CourseLook
  /** Generator tuning that differs from the defaults (fairway width, green size, doglegs …). It shapes the layout. */
  tuning?: Partial<GenTuning>
  /** The course name if the player changed it; left out = the layout's default (courseName.ts). */
  name?: string
}

export const emptyLook = (): CourseLook => ({ ground: {}, trees: [], rocks: [] })

export const TREE_KEYS = ['colHulls', 'lean', 'gnarl', 'crown', 'leader', 'branches', 'angle', 'length', 'droop', 'sub', 'shape', 'density', 'leafSize', 'weep', 'hue', 'bright', 'autumn', 'barkB', 'name', 'kind', 'leaf', 'bark', 'height', 'girth']
export const ROCK_KEYS = ['kind', 'length', 'height', 'width', 'round', 'irreg', 'facets', 'cut', 'noise', 'freq', 'ridge', 'grain', 'strata', 'bands', 'taper', 'undercut', 'flatTop', 'pits', 'erosion', 'tilt', 'embed', 'count', 'spread', 'sides', 'detail', 'tex', 'cover', 'coverAmt', 'texScale', 'bright', 'warm', 'ao', 'rough', 'name']
export const GROUND_KEYS = ['pattern', 'stripeW', 'stripeK', 'greenW', 'blades', 'density', 'radius', 'bladeScale', 'sway', 'sharp', 'warp', 'normalK', 'bunkerDepth', 'waterDepth', 'tex0', 'tex1', 'tex2', 'tex3', 'tex4', 'tex5', 'tex6', 'tex7', 'tex8', 'tex9', 'tex10', 'roughPattern', 'roughW', 'roughK', 'greenK']
/** Append only (tuning.ts keys in the order they were added). */
export const TUNING_KEYS = ['doglegScale', 'doubleDoglegPar5', 'doubleDoglegPar4', 'hairpinChance', 'hairpinWater', 'cornerBunker', 'styleClassic', 'styleLanding', 'styleTarget', 'styleWide', 'landingMin', 'landingMax', 'neckMin', 'neckMax', 'sideLake', 'featuresPerHole', 'featureBigTree', 'featureGrove', 'featureRocks', 'featureSwamp', 'bigTreeScale', 'treeSpacing', 'islandWidthMin', 'islandWidthMax', 'islandShortcut', 'isletsPerHole', 'islandTeeLift', 'sideIslandShare', 'sandyAreas', 'beachAmount', 'palmAmount', 'fairwayWidth', 'greenSize']
const DAY_KEYS = DAY_KNOBS.map((k) => k.key as string)
const FORMAT = 1

// ---------------------------------------------------------------- bytes

class Out {
  b: number[] = []
  u(v: number): void {
    v = Math.max(0, Math.floor(v))
    while (v >= 0x80) {
      this.b.push((v & 0x7f) | 0x80)
      v = Math.floor(v / 128)
    }
    this.b.push(v)
  }
  i(v: number): void {
    this.u(v < 0 ? -2 * v - 1 : 2 * v)
  }
  s(v: string): void {
    const bytes = new TextEncoder().encode(v.slice(0, 40))
    this.u(bytes.length)
    for (const x of bytes) this.b.push(x)
  }
}

class In {
  p = 0
  constructor(private b: Uint8Array) {}
  u(): number {
    let v = 0
    let m = 1
    for (;;) {
      if (this.p >= this.b.length) throw new Error('short')
      const x = this.b[this.p++]
      v += (x & 0x7f) * m
      if (x < 0x80) return v
      m *= 128
      if (m > 2 ** 42) throw new Error('long')
    }
  }
  i(): number {
    const v = this.u()
    return v % 2 ? -(v + 1) / 2 : v / 2
  }
  s(): string {
    const n = this.u()
    if (this.p + n > this.b.length) throw new Error('short')
    const v = new TextDecoder().decode(this.b.subarray(this.p, this.p + n))
    this.p += n
    return v
  }
  get done(): boolean {
    return this.p >= this.b.length
  }
}

const SCALE = 1000

function putBag(o: Out, bag: Bag, keys: readonly string[]): void {
  const entries = Object.entries(bag).filter(([k, v]) => keys.includes(k) && (typeof v === 'string' || Number.isFinite(v)))
  o.u(entries.length)
  for (const [k, v] of entries) {
    const idx = keys.indexOf(k)
    if (typeof v === 'string') {
      o.u(idx * 2 + 1)
      o.s(v)
    } else {
      o.u(idx * 2)
      o.i(Math.round(v * SCALE))
    }
  }
}

function getBag(r: In, keys: readonly string[]): Bag {
  const out: Bag = {}
  const n = r.u()
  for (let i = 0; i < n; i++) {
    const t = r.u()
    const key = keys[t >> 1]
    const v = t & 1 ? r.s() : r.i() / SCALE
    if (key !== undefined) out[key] = v
  }
  return out
}

function putTypes(o: Out, list: LookType[], keys: readonly string[], max: number): void {
  const l = list.slice(0, max)
  o.u(l.length)
  for (const t of l) {
    o.s(t.base)
    o.s(t.for)
    putBag(o, t.p, keys)
  }
}

function getTypes(r: In, keys: readonly string[], max: number): LookType[] {
  const n = r.u()
  if (n > max) throw new Error('too many')
  const out: LookType[] = []
  for (let i = 0; i < n; i++) out.push({ base: r.s(), for: r.s(), p: getBag(r, keys) })
  return out
}

// ---------------------------------------------------------------- base 32

const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

function toB32(bytes: number[]): string {
  let out = ''
  let acc = 0
  let bits = 0
  for (const x of bytes) {
    acc = (acc << 8) | x
    bits += 8
    while (bits >= 5) {
      out += B32[(acc >>> (bits - 5)) & 31]
      bits -= 5
    }
    acc &= (1 << bits) - 1
  }
  if (bits > 0) out += B32[(acc << (5 - bits)) & 31]
  return out
}

function fromB32(s: string): Uint8Array {
  const out: number[] = []
  let acc = 0
  let bits = 0
  for (const c of s) {
    const v = B32.indexOf(c === 'O' ? '0' : c === 'I' || c === 'L' ? '1' : c)
    if (v < 0) throw new Error('bad character')
    acc = (acc << 5) | v
    bits += 5
    if (bits >= 8) {
      out.push((acc >>> (bits - 8)) & 255)
      bits -= 8
    }
    acc &= (1 << bits) - 1
  }
  return new Uint8Array(out)
}

// ---------------------------------------------------------------- codes

const dayEmpty = (d: DayOverrides): boolean => Object.values(d).every((v) => v === undefined)
const lookEmpty = (l: CourseLook): boolean => Object.keys(l.ground).length === 0 && l.trees.length === 0 && l.rocks.length === 0

/** The code for a full course: SAS2 when nothing is set by hand, else SAS3. SAS1 designs stay SAS1. */
export function courseCode(c: FullCourse): string {
  const base = designCode(c.design)
  const tuning = tuningDiff(c.tuning ?? {}) as Bag
  // A name equal to the layout's default name costs nothing: it is not written.
  const name = (c.name ?? '').trim().slice(0, 40)
  const ownName = name !== '' && name !== courseName(c.design.seed, c.design.biome) ? name : ''
  if (!base.startsWith(SAS2_PREFIX) || (dayEmpty(c.day) && lookEmpty(c.look) && Object.keys(tuning).length === 0 && !ownName)) return base
  const o = new Out()
  o.u(FORMAT)
  const day = Object.entries(c.day).filter(([k, v]) => DAY_KEYS.includes(k) && typeof v === 'number' && Number.isFinite(v)) as [string, number][]
  o.u(day.length)
  for (const [k, v] of day) {
    o.u(DAY_KEYS.indexOf(k))
    o.i(Math.round(v * 100))
  }
  putBag(o, c.look.ground, GROUND_KEYS)
  putTypes(o, c.look.trees, TREE_KEYS, MAX_TREE_TYPES)
  putTypes(o, c.look.rocks, ROCK_KEYS, MAX_ROCK_TYPES)
  // Codes with no tuning end here (as the first SAS3 codes did).
  if (Object.keys(tuning).length > 0 || ownName) putBag(o, tuning, TUNING_KEYS)
  if (ownName) o.s(ownName)
  const head = base.split('-')[1]
  const extra = toB32(o.b)
  return SAS3_PREFIX + head + '-' + extra + '-' + codeChecksum(head + extra)
}

/** Read any course code (SAS1, SAS2 or SAS3). Throws with a message a player can read. */
export function parseCourseCode(code: string): FullCourse {
  code = (code ?? '').trim().toUpperCase()
  if (!code.startsWith(SAS3_PREFIX)) return { design: parseDesignCode(code), day: {}, look: emptyLook() }
  const parts = code.split('-')
  if (parts.length !== 4 || parts[3] !== codeChecksum(parts[1] + parts[2])) throw new Error('Damaged course code. Copy the full code and try again.')
  const design = parseDesignCode(SAS2_PREFIX + parts[1] + '-' + codeChecksum(parts[1]))
  try {
    const r = new In(fromB32(parts[2]))
    const format = r.u()
    if (format > FORMAT) throw new Error('newer')
    const day: DayOverrides = {}
    const n = r.u()
    for (let i = 0; i < n; i++) {
      const k = DAY_KEYS[r.u()]
      const v = r.i() / 100
      if (k !== undefined) (day as Record<string, number>)[k] = v
    }
    const ground = getBag(r, GROUND_KEYS)
    const trees = getTypes(r, TREE_KEYS, MAX_TREE_TYPES)
    const rocks = getTypes(r, ROCK_KEYS, MAX_ROCK_TYPES)
    const out: FullCourse = { design, day, look: { ground, trees, rocks } }
    if (!r.done) {
      const t = getBag(r, TUNING_KEYS) as Partial<GenTuning>
      if (Object.keys(t).length > 0) out.tuning = t
    }
    if (!r.done) out.name = r.s()
    return out
  } catch (e) {
    if ((e as Error).message === 'newer') throw new Error('This course code was made by a newer Sendaswing. Update to open it.')
    throw new Error('Damaged course code. Copy the full code and try again.')
  }
}

/** The SAS1 / SAS2 part: layout + day seed + settings. The generator also needs the code's tuning. */
export const designPart = (code: string): string => designCode(parseCourseCode(code).design)
