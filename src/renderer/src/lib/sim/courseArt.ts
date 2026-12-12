/**
 * Course art (Dec 10 2026, Brendan approved the split): the layout says what goes where
 * (shared/course/obstaclePlan.ts), the tree and rock generators say what it looks like.
 *
 * For each course (layout seed) and species, a few tree shapes are grown with the tree lab's own
 * code (kit/treeGen.js, built from the lab by tools/sim-labs/build-kits.mjs); every planted tree
 * reuses one of them, sized to the layout's height and turned. Each shape has a full, a lite and
 * an impostor (3 baked views in one atlas per species). Rocks work the same way with the rock
 * lab's code. The quality tier (lib/sim/quality.ts COURSE_ART) sets how many shapes are built,
 * leaf density, rock detail and how far out the full / lite trees reach. Shapes are cached for the
 * course, so other holes of the same course load faster.
 *
 * A course code can carry its own tree and rock types (the build profile, courseCode.ts). Each
 * type stands in for one course species / rock type, or for any ('' = any): a planted tree of
 * that species is drawn by one of those types (picked by its variant), at the layout's size. A
 * starred type (FEATURED) draws only feature trees, or the main rock of a rock formation.
 */
import * as THREE from 'three'
import { SPECIES as LAB_TREES, buildBark, buildLeaves, grow, patchLeaf, recolor } from './kit/treeGen'
import { MAN, SPECIES as LAB_ROCKS, makeRock } from './kit/rockGen'
import { COURSE_ART, getQuality } from './quality'
import type { CourseArt as ArtTier } from './quality'
import { TreeRole, VARIANTS } from '../../../../shared/course/obstaclePlan'
import { FEATURED } from '../../../../shared/course/courseCode'
import { hashSeed } from '../../../../shared/course/noise'
import type { HoleView } from './courseTypes'
import type { CourseLook, LookType } from '../../../../shared/course/courseCode'

/** Course species → the tree lab preset that draws it (and a leaf or bark to swap in). */
const TREE_LOOKS: Record<string, { lab: string; leaf?: string; bark?: string }> = {
  oak: { lab: 'oak' }, maple: { lab: 'maple' }, pine: { lab: 'pine' }, spruce: { lab: 'spruce' }, fir: { lab: 'fir' },
  aspen: { lab: 'aspen' }, cottonwood: { lab: 'poplar', leaf: 'round' }, elm: { lab: 'linden', leaf: 'elm' },
  cedar: { lab: 'cypress' }, palm: { lab: 'palm' }, coconut: { lab: 'palm' }, seagrape: { lab: 'island' },
  banyan: { lab: 'tropical' }, saguaro: { lab: 'cactus' }, mesquite: { lab: 'mesquite' }, joshua: { lab: 'acacia' },
}

const strHash = (s: string): number => [...s].reduce((h, c) => hashSeed(h, c.charCodeAt(0)), 7)
const base = (): string => new URL('sim-labs/', document.baseURI).href
const nextTick = (): Promise<void> => new Promise((r) => setTimeout(r, 0))

interface TreeShape {
  b0: THREE.BufferGeometry
  l0: THREE.BufferGeometry
  b1: THREE.BufferGeometry
  l1: THREE.BufferGeometry
  imp: THREE.BufferGeometry
  top: number
}
interface TreeArt {
  bark: THREE.MeshStandardMaterial
  leaf: THREE.MeshStandardMaterial
  imp: THREE.MeshBasicMaterial
  atlas: THREE.WebGLRenderTarget
  shapes: TreeShape[]
}
interface RockShape {
  g: [THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry]
  size: THREE.Vector3
}
interface RockArt {
  mats: THREE.Material[]
  far: THREE.Material
  shapes: Map<number, RockShape>
  p: Record<string, unknown>
}

export class CourseArtKit {
  private seed = -1
  private lookKey = ''
  private look: CourseLook = { ground: {}, trees: [], rocks: [] }
  private trees = new Map<string, Promise<TreeArt>>()
  private rocks = new Map<string, Promise<RockArt>>()
  private textures = new Map<string, Promise<THREE.Texture>>()
  private loader = new THREE.TextureLoader()
  readonly tier: ArtTier = COURSE_ART[getQuality()]

  constructor(private renderer: THREE.WebGLRenderer) {}

  /** A new course: drop the last course's shapes. */
  useCourse(layoutSeed: number, look?: CourseLook): void {
    const key = JSON.stringify([look?.trees ?? [], look?.rocks ?? []])
    if (layoutSeed === this.seed && key === this.lookKey) return
    this.seed = layoutSeed
    this.lookKey = key
    this.look = { ground: {}, trees: look?.trees ?? [], rocks: look?.rocks ?? [] }
    void this.clearShapes()
  }

  /** The art key that draws a tree of this course species with this variant ('#n' = the code's type n). */
  treeKey(species: string, variant: number, feature = false): string {
    return pick(this.look.trees, species, variant, '#', feature) ?? species
  }

  /** Same for rocks ('#n' = the code's rock type n). */
  rockKey(type: string, variant: number, feature = false): string {
    return pick(this.look.rocks, type, variant, '#', feature) ?? type
  }

  private treeType(key: string): LookType | null {
    return key.startsWith('#') ? (this.look.trees[Number(key.slice(1))] ?? null) : null
  }

  private rockType(key: string): LookType | null {
    return key.startsWith('#') ? (this.look.rocks[Number(key.slice(1))] ?? null) : null
  }

  private async clearShapes(): Promise<void> {
    const trees = [...this.trees.values()]
    const rocks = [...this.rocks.values()]
    this.trees.clear()
    this.rocks.clear()
    for (const t of trees) {
      const a = await t.catch(() => null)
      if (!a) continue
      a.shapes.forEach((s) => [s.b0, s.l0, s.b1, s.l1, s.imp].forEach((g) => g.dispose()))
      a.atlas.dispose()
      a.bark.dispose()
      a.leaf.dispose()
      a.imp.dispose()
    }
    for (const r of rocks) {
      const a = await r.catch(() => null)
      if (!a) continue
      a.shapes.forEach((s) => s.g.forEach((g) => g.dispose()))
      a.mats.forEach((m) => m.dispose())
      a.far.dispose()
    }
  }

  dispose(): void {
    void this.clearShapes()
    this.textures.forEach((t) => void t.then((x) => x.dispose()).catch(() => undefined))
    this.textures.clear()
  }

  private texture(url: string, srgb: boolean): Promise<THREE.Texture> {
    let t = this.textures.get(url)
    if (!t) {
      t = this.loader.loadAsync(url).then((x) => {
        x.wrapS = x.wrapT = THREE.RepeatWrapping
        x.anisotropy = 4
        if (srgb) x.colorSpace = THREE.SRGBColorSpace
        return x
      })
      this.textures.set(url, t)
    }
    return t
  }

  // ---------- trees ----------

  treeArt(species: string): Promise<TreeArt> {
    let a = this.trees.get(species)
    if (!a) {
      a = this.buildTreeArt(species)
      this.trees.set(species, a)
    }
    return a
  }

  private async buildTreeArt(species: string): Promise<TreeArt> {
    const custom = this.treeType(species)
    const look = TREE_LOOKS[species] ?? { lab: 'oak' }
    const preset = LAB_TREES[custom?.base ?? look.lab] ?? LAB_TREES.oak
    const p = custom ? { ...preset, ...custom.p } : { ...preset, leaf: look.leaf ?? preset.leaf, bark: look.bark ?? preset.bark }
    // Saved types keep full (Ultra) detail; each PC trims them to its own tier here.
    p.density = Math.min(p.density, this.tier.density)
    p.branches = Math.min(p.branches, this.tier.branches)
    p.sub = Math.min(p.sub, this.tier.sub)
    const seed = this.seed
    const root = base() + 'trees/tex/'
    const [bc, bn] = await Promise.all([
      this.texture(`${root}bark_${p.bark}_c.jpg`, true),
      this.texture(`${root}bark_${p.bark}_n.jpg`, false),
    ])
    const bark = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, map: bc, normalMap: bn })
    bark.color.setScalar(p.barkB ?? 1)
    const leaf = patchLeaf(new THREE.MeshStandardMaterial({ alphaTest: 0.45, side: THREE.DoubleSide, vertexColors: true, roughness: 0.78, metalness: 0 }))
    if (p.leaf) leaf.map = await this.leafTexture(p.leaf, p.hue ?? 0, p.bright ?? 1, p.autumn ?? 0)

    const n = Math.max(1, Math.min(VARIANTS, this.tier.variants))
    const shapes: TreeShape[] = []
    for (let v = 0; v < n; v++) {
      const S = grow(p, hashSeed(seed, strHash(custom ? JSON.stringify(custom) : species), v) % 1000003)
      const b0 = buildBark(S, 0)
      const l0 = buildLeaves(S, 0, p)
      const box = new THREE.Box3().setFromBufferAttribute(b0.attributes.position as THREE.BufferAttribute)
      if (l0.attributes.position.count) box.union(new THREE.Box3().setFromBufferAttribute(l0.attributes.position as THREE.BufferAttribute))
      shapes.push({ b0, l0, b1: buildBark(S, 1), l1: buildLeaves(S, 1, p), imp: new THREE.BufferGeometry(), top: Math.max(0.5, box.max.y) })
      await nextTick()
    }
    const tile = this.tier.tile
    const atlas = new THREE.WebGLRenderTarget(tile * 3, tile * n)
    atlas.texture.colorSpace = THREE.SRGBColorSpace
    shapes.forEach((s, row) => (s.imp = this.bakeImpostor(s, bark, leaf, atlas, row, n, tile)))
    const imp = new THREE.MeshBasicMaterial({ map: atlas.texture, alphaTest: 0.5, side: THREE.DoubleSide })
    return { bark, leaf, imp, atlas, shapes }
  }

  private async leafTexture(name: string, hue: number, bright: number, autumn: number): Promise<THREE.Texture> {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image()
      i.onload = () => res(i)
      i.onerror = () => rej(new Error('Could not load leaf ' + name))
      i.src = base() + (name === 'frond' ? 'trees/tex/leaf_frond.png' : `trees/tex/leaf_${name}.webp`)
    })
    const cv = document.createElement('canvas')
    cv.width = img.width
    cv.height = img.height
    const g = cv.getContext('2d', { willReadFrequently: true })!
    g.drawImage(img, 0, 0)
    const out = document.createElement('canvas')
    out.width = img.width
    out.height = img.height
    const tex = new THREE.CanvasTexture(out)
    tex.colorSpace = THREE.SRGBColorSpace
    recolor({ src: g.getImageData(0, 0, img.width, img.height), out, tex, key: '' }, hue, bright, autumn)
    return tex
  }

  /** Three views of one shape into its row of the species atlas; returns the crossed-quad mesh. */
  private bakeImpostor(s: TreeShape, bark: THREE.Material, leaf: THREE.Material, rt: THREE.WebGLRenderTarget, row: number, rows: number, tile: number): THREE.BufferGeometry {
    const box = new THREE.Box3().setFromBufferAttribute(s.b0.attributes.position as THREE.BufferAttribute)
    if (s.l0.attributes.position.count) box.union(new THREE.Box3().setFromBufferAttribute(s.l0.attributes.position as THREE.BufferAttribute))
    const R = Math.max(Math.abs(box.min.x), box.max.x, Math.abs(box.min.z), box.max.z) * 1.02 + 0.1
    const yb = Math.min(0, box.min.y)
    const yt = box.max.y + 0.1
    const yc = (yb + yt) / 2
    const hh = (yt - yb) / 2
    const scene = new THREE.Scene()
    scene.add(new THREE.HemisphereLight(0xd6e8ff, 0x75875a, 1.35))
    const sun = new THREE.DirectionalLight(0xfff0d8, 2.4)
    sun.position.set(30, 50, 22)
    scene.add(sun, new THREE.Mesh(s.b0, bark), new THREE.Mesh(s.l0, leaf))
    const cam = new THREE.OrthographicCamera(-R, R, hh, -hh, 0.1, R * 4 + 20)
    const r = this.renderer
    const prevTarget = r.getRenderTarget()
    const prevColor = r.getClearColor(new THREE.Color())
    const prevAlpha = r.getClearAlpha()
    r.setClearColor(0x000000, 0)
    rt.scissorTest = true
    for (let k = 0; k < 3; k++) {
      const th = (k * Math.PI) / 3
      cam.position.set(Math.sin(th) * (R * 2 + 5), yc, Math.cos(th) * (R * 2 + 5))
      cam.lookAt(0, yc, 0)
      rt.viewport.set(k * tile, row * tile, tile, tile)
      rt.scissor.set(k * tile, row * tile, tile, tile)
      r.setRenderTarget(rt)
      r.clear()
      r.render(scene, cam)
    }
    rt.scissorTest = false
    r.setRenderTarget(prevTarget)
    r.setClearColor(prevColor, prevAlpha)
    const P: number[] = []
    const N: number[] = []
    const U: number[] = []
    const I: number[] = []
    for (let k = 0; k < 3; k++) {
      const th = (k * Math.PI) / 3
      const rx = Math.cos(th)
      const rz = -Math.sin(th)
      const b = P.length / 3
      for (const [x, y] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
        P.push(rx * R * x, yb + y * (yt - yb), rz * R * x)
        N.push(Math.sin(th) * 0.5, 0.85, Math.cos(th) * 0.5)
        U.push((k + (x + 1) / 2) / 3, (row + y) / rows)
      }
      I.push(b, b + 1, b + 2, b, b + 2, b + 3)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2))
    g.setIndex(I)
    return g
  }

  // ---------- rocks ----------

  rockArt(type: string): Promise<RockArt> {
    let a = this.rocks.get(type)
    if (!a) {
      a = this.buildRockArt(type)
      this.rocks.set(type, a)
    }
    return a
  }

  private async buildRockArt(type: string): Promise<RockArt> {
    const custom = this.rockType(type)
    const p = { ...(LAB_ROCKS[custom?.base ?? type] ?? LAB_ROCKS.boulder), ...(custom?.p ?? {}) } as Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
    p.detail = Math.min(p.detail, this.tier.rockDetail)
    const root = base() + 'rocks/tex/'
    const [rc, rn] = await Promise.all([this.texture(`${root}rock_${p.tex}_c.jpg`, true), this.texture(`${root}rock_${p.tex}_n.jpg`, false)])
    const rock = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: p.rough ?? 0.9, metalness: 0, map: rc, normalMap: rn })
    let cover: THREE.Material = rock
    if (p.cover) {
      const [cc, cn] = await Promise.all([this.texture(`${root}cover_${p.cover}_c.jpg`, true), this.texture(`${root}cover_${p.cover}_n.jpg`, false)])
      cover = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, map: cc, normalMap: cn })
    }
    void MAN
    return { mats: [rock, cover], far: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }), shapes: new Map(), p }
  }

  rockShape(type: string, art: RockArt, variant: number): RockShape {
    const n = Math.max(1, Math.min(VARIANTS, this.tier.variants))
    const v = variant % n
    let s = art.shapes.get(v)
    if (!s) {
      const custom = this.rockType(type)
      const r = makeRock(art.p, hashSeed(this.seed, strHash(custom ? JSON.stringify(custom) : type), v) % 1000003)
      r.g.l0.computeBoundingBox()
      const size = r.g.l0.boundingBox!.getSize(new THREE.Vector3())
      s = { g: [r.g.l0, r.g.l1, r.g.l2], size }
      art.shapes.set(v, s)
    }
    return s
  }
}

// ---------- the planted forest ----------

interface Planted {
  x: number
  z: number
  matrix: THREE.Matrix4
  role: number
  shape: number
  art: number
}

/** Every tree of a hole, drawn as instances of the course's shapes with distance-based detail. */
export class Forest {
  readonly group = new THREE.Group()
  private planted: Planted[] = []
  private meshes: THREE.InstancedMesh[][][] = [] // [art][shape][level 0..4]
  private lastAt = new THREE.Vector3(1e9, 0, 1e9)

  static async build(kit: CourseArtKit, h: HoleView, groundAt: (x: number, z: number) => number, alive: () => boolean): Promise<Forest | null> {
    const f = new Forest()
    // One art per key in use: course species, or the code's own tree types standing in for them.
    const keys: string[] = []
    const artOf = (sp: number, variant: number, feature: boolean): number => {
      const key = kit.treeKey(h.species[sp] ?? 'oak', variant, feature)
      let i = keys.indexOf(key)
      if (i < 0) i = keys.push(key) - 1
      return i
    }
    const sets: { t: Float32Array; dx: number; dy: number; role: (k: number) => number; variant: Uint8Array }[] = [
      { t: h.trees, dx: h.surround.hole.x, dy: h.surround.hole.y, role: (k) => h.treeRole[k], variant: h.treeVariant },
      { t: h.surround.trees, dx: 0, dy: 0, role: () => TreeRole.Fill, variant: h.surround.treeVariant },
    ]
    const pending: { sp: number; set: (typeof sets)[number]; i: number; k: number; a: number }[] = []
    for (const set of sets)
      for (let i = 0, k = 0; i < set.t.length; i += 6, k++) {
        const sp = Math.round(set.t[i + 5]) % 10
        if (sp >= h.species.length) continue
        pending.push({ sp, set, i, k, a: artOf(sp, set.variant[k], set.role(k) === TreeRole.Feature) })
      }
    const arts: TreeArt[] = []
    for (const key of keys) {
      arts.push(await kit.treeArt(key))
      if (!alive()) return null
    }
    const q = new THREE.Quaternion()
    const up = new THREE.Vector3(0, 1, 0)
    for (const { set, i, k, a } of pending) {
      {
        const art = arts[a]
        const shape = set.variant[k] % art.shapes.length
        const x = set.t[i] + set.dx
        const z = set.t[i + 1] + set.dy
        const height = set.t[i + 3]
        const s = height / art.shapes[shape].top
        q.setFromAxisAngle(up, (hashSeed(Math.round(x * 8), Math.round(z * 8)) % 6283) / 1000)
        const m = new THREE.Matrix4().compose(new THREE.Vector3(x, groundAt(x, z) - 0.1, z), q, new THREE.Vector3(s, s, s))
        f.planted.push({ x, z, matrix: m, role: set.role(k), shape, art: a })
      }
    }
    f.meshes = arts.map((art, ai) =>
      art.shapes.map((shape, si) => {
        const n = Math.max(1, f.planted.filter((p) => p.art === ai && p.shape === si).length)
        const parts: [THREE.BufferGeometry, THREE.Material][] = [
          [shape.b0, art.bark], [shape.l0, art.leaf], [shape.b1, art.bark], [shape.l1, art.leaf], [shape.imp, art.imp],
        ]
        return parts.map(([g, m]) => {
          const im = new THREE.InstancedMesh(g, m, n)
          im.count = 0
          im.frustumCulled = false
          f.group.add(im)
          return im
        })
      }),
    )
    f.lastAt.set(1e9, 0, 1e9)
    return f
  }

  /** Pick full / lite / impostor for each tree by distance from the camera. Cheap to call often. */
  update(cam: THREE.Vector3, tier: ArtTier, force = false): void {
    if (!force && Math.hypot(cam.x - this.lastAt.x, cam.z - this.lastAt.z) < 6) return
    this.lastAt.copy(cam)
    const counts = this.meshes.map((s) => s.map(() => [0, 0, 0]))
    for (const p of this.planted) {
      const d = Math.hypot(p.x - cam.x, p.z - cam.z)
      let level = 2
      if (p.role === TreeRole.Feature || p.role === TreeRole.Edge) level = d < tier.full ? 0 : d < tier.lite ? 1 : 2
      else if (p.role === TreeRole.Woods && tier.woodsLite) level = d < tier.full ? 1 : 2
      const set = this.meshes[p.art][p.shape]
      const i = counts[p.art][p.shape][level]++
      if (level === 2) set[4].setMatrixAt(i, p.matrix)
      else {
        set[level * 2].setMatrixAt(i, p.matrix)
        set[level * 2 + 1].setMatrixAt(i, p.matrix)
      }
    }
    this.meshes.forEach((sp, a) =>
      sp.forEach((set, b) => {
        const c = counts[a][b]
        ;[c[0], c[0], c[1], c[1], c[2]].forEach((n, k) => {
          set[k].count = n
          set[k].instanceMatrix.needsUpdate = true
        })
      }),
    )
  }

  dispose(): void {
    // Geometries and materials belong to the kit (shared by every hole of the course).
    this.group.children.forEach((c) => (c as THREE.InstancedMesh).dispose())
    this.group.clear()
  }
}

/** The hole's rocks, one LOD object each (there are only a handful per hole). */
export async function buildRocks(kit: CourseArtKit, h: HoleView, groundAt: (x: number, z: number) => number, alive: () => boolean): Promise<THREE.Group | null> {
  const g = new THREE.Group()
  const ox = h.surround.hole.x
  const oy = h.surround.hole.y
  const tier = kit.tier
  const main = mainRocks(h)
  for (let k = 0; k < h.rockTypes.length; k++) {
    const r = h.rocks.subarray(k * 6, k * 6 + 6)
    const type = kit.rockKey(h.rockTypes[k], r[5], main.has(k))
    const art = await kit.rockArt(type)
    if (!alive()) return null
    const shape = kit.rockShape(type, art, r[5])
    const x = r[0] + ox
    const z = r[1] + oy
    const sx = (2 * r[2]) / Math.max(0.2, shape.size.x)
    const sz = (2 * r[3]) / Math.max(0.2, shape.size.z)
    const sy = Math.min((sx + sz) / 2, Math.max(1.5, r[3] * 0.9) / Math.max(0.1, shape.size.y))
    const lod = new THREE.LOD()
    lod.addLevel(new THREE.Mesh(shape.g[0], art.mats), 0)
    lod.addLevel(new THREE.Mesh(shape.g[1], art.mats), Math.max(30, tier.full))
    lod.addLevel(new THREE.Mesh(shape.g[2], art.far), Math.max(80, tier.lite))
    lod.position.set(x, groundAt(x, z), z)
    lod.rotation.y = -r[4]
    lod.scale.set(sx, sy, sz)
    g.add(lod)
  }
  return g
}

/** The biggest rock of each in-play rock formation. */
function mainRocks(h: HoleView): Set<number> {
  const out = new Set<number>()
  for (const f of h.features) {
    if (f.kind !== 'rocks') continue
    let best = -1
    for (let k = 0; k < h.rockTypes.length; k++) {
      const at = k * 6
      if (Math.hypot(h.rocks[at] - f.center.x, h.rocks[at + 1] - f.center.y) > f.radius) continue
      if (best < 0 || h.rocks[at + 2] > h.rocks[best * 6 + 2]) best = k
    }
    if (best >= 0) out.add(best)
  }
  return out
}

/** The code's type that draws `want` with this variant: starred types for a feature, then types made for it, else types for any. */
function pick(types: LookType[], want: string, variant: number, prefix: string, feature: boolean): string | null {
  let pool = feature ? types.map((t, i) => (t.for === FEATURED ? i : -1)).filter((i) => i >= 0) : []
  if (!pool.length) pool = types.map((t, i) => (t.for === want ? i : -1)).filter((i) => i >= 0)
  if (!pool.length) pool = types.map((t, i) => (t.for === '' ? i : -1)).filter((i) => i >= 0)
  return pool.length ? prefix + pool[variant % pool.length] : null
}
