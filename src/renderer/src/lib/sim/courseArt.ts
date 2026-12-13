/**
 * Course art (Dec 10 2026, Brendan approved the split): the layout says what goes where
 * (shared/course/obstaclePlan.ts), the tree and rock generators say what it looks like.
 *
 * For each course (layout seed) and species, a few tree shapes are grown with the tree lab's own
 * code (kit/treeGen.js, built from the lab by tools/sim-labs/build-kits.mjs); every planted tree
 * reuses one of them, sized to the layout's height and turned. Each shape has a full, a lite and
 * an impostor: pictures lit by the scene's own sun on Medium and up (relitImpostor.ts), 3 flat views in
 * one atlas per species on Low and Potato. Rocks work the same way with the rock
 * lab's code. The quality tier (lib/sim/quality.ts COURSE_ART) sets how many shapes are built,
 * leaf density, rock detail and how far out the full / lite trees reach. Shapes are cached for the
 * course, so other holes of the same course load faster.
 *
 * A course code can carry its own tree and rock types (the build profile, courseCode.ts). Each
 * type stands in for one course species / rock type, or for any ('' = any): a planted tree of
 * that species is drawn by one of those types (picked by its variant), at the layout's size. A
 * starred type (FEATURED) draws only feature trees, or the main rock of a rock formation.
 *
 * Ultra (tier.hero, Dec 12 2026, Brendan): the front-row trees and the rocks near the camera use the
 * labs' close-up builds. Tree close-ups are built in the background, nearest first, once the forest is
 * up (Forest.onHero), from the same skeleton as the normal tree, so they swap in without a jump.
 */
import * as THREE from 'three'
import { SPECIES as LAB_TREES, buildBark, buildHero, buildLeaves, grow, heroMoss, heroUniforms, patchHeroBark, patchHeroLeaf, patchLeaf, patchUltraLeaf, recolor, windDepth, windPatch, windUniforms } from './kit/treeGen'
import type { HeroUniforms } from './kit/treeGen'
import { MAN, SPECIES as LAB_ROCKS, heroRockUniforms, makeHeroRock, makeRock, patchHeroRock } from './kit/rockGen'
import { HYSTERESIS, pickLevel, screenPercent } from './treeLod'
import { bakeRelit, relitLook } from './relitImpostor'
import type { RelitAtlas, RelitLook } from './relitImpostor'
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
  /** Medium and up: far-off pictures lit by the scene (instead of `imp`). */
  relit?: RelitLook & { atlas: RelitAtlas }
  top: number
  seed: number
  hero?: { bark: THREE.BufferGeometry; leaf: THREE.BufferGeometry }
}
interface TreeArt {
  bark: THREE.MeshStandardMaterial
  leaf: THREE.MeshStandardMaterial
  imp: THREE.Material
  atlas?: THREE.WebGLRenderTarget
  shapes: TreeShape[]
  p: Record<string, unknown>
  /** Ultra: what the shadow map draws, swaying like the tree: [bark, leaf]. */
  depth?: [THREE.Material, THREE.Material]
  hero?: { bark: THREE.Material; leaf: THREE.Material; depth: [THREE.Material, THREE.Material]; u: HeroUniforms }
}
interface RockShape {
  g: [THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry]
  size: THREE.Vector3
  hero?: THREE.BufferGeometry
}
interface RockArt {
  hero?: THREE.Material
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
  /** All swaying trees (Medium and up) share one clock and one wind. */
  private time = { value: 0 }
  private windK = { value: 0.6 }

  constructor(private renderer: THREE.WebGLRenderer) {}

  setTime(seconds: number): void {
    this.time.value = seconds
  }

  /** Trees sway with the day's wind. */
  setWind(mph: number): void {
    this.windK.value = Math.max(0.12, Math.min(2.6, mph / 10)) * 0.8
  }

  /** A new course: drop the last course's shapes. */
  useCourse(courseSeed: number, look?: CourseLook): void {
    const key = JSON.stringify([look?.trees ?? [], look?.rocks ?? []])
    if (courseSeed === this.seed && key === this.lookKey) return
    this.seed = courseSeed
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
      a.shapes.forEach((s) => [s.b0, s.l0, s.b1, s.l1, s.imp, s.hero?.bark, s.hero?.leaf].forEach((g) => g?.dispose()))
      a.shapes.forEach(({ relit }) => {
        relit?.atlas.target.dispose()
        relit?.geometry.dispose()
        relit?.material.dispose()
        relit?.depth.dispose()
      })
      ;[a.hero?.bark, a.hero?.leaf, ...(a.hero?.depth ?? []), ...(a.depth ?? [])].forEach((m) => m?.dispose())
      a.atlas?.dispose()
      a.bark.dispose()
      a.leaf.dispose()
      a.imp.dispose()
    }
    for (const r of rocks) {
      const a = await r.catch(() => null)
      if (!a) continue
      a.shapes.forEach((s) => [...s.g, s.hero].forEach((g) => g?.dispose()))
      a.hero?.dispose()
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
        x.anisotropy = this.tier.hero ? 16 : 4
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
    const leafMat = new THREE.MeshStandardMaterial({ alphaTest: 0.45, side: THREE.DoubleSide, vertexColors: true, roughness: 0.78, metalness: 0 })
    const leaf = this.tier.hero ? patchUltraLeaf(leafMat) : patchLeaf(leafMat)
    if (p.leaf) leaf.map = await this.leafTexture(p.leaf, p.hue ?? 0, p.bright ?? 1, p.autumn ?? 0)

    const n = Math.max(1, Math.min(VARIANTS, this.tier.variants))
    const shapes: TreeShape[] = []
    for (let v = 0; v < n; v++) {
      const shapeSeed = hashSeed(seed, strHash(custom ? JSON.stringify(custom) : species), v) % 1000003
      const S = grow(p, shapeSeed)
      const sway = !!this.tier.wind
      const b0 = buildBark(S, 0, sway)
      const l0 = buildLeaves(S, 0, p, sway)
      const box = new THREE.Box3().setFromBufferAttribute(b0.attributes.position as THREE.BufferAttribute)
      if (l0.attributes.position.count) box.union(new THREE.Box3().setFromBufferAttribute(l0.attributes.position as THREE.BufferAttribute))
      shapes.push({ b0, l0, b1: buildBark(S, 1, sway), l1: buildLeaves(S, 1, p, sway), imp: new THREE.BufferGeometry(), top: Math.max(0.5, box.max.y), seed: shapeSeed })
      await nextTick()
    }
    const tile = this.tier.tile
    const relit = this.tier.relit
    let atlas: THREE.WebGLRenderTarget | undefined
    if (relit) {
      for (const s of shapes) {
        const shot = bakeRelit(this.renderer, [{ geometry: s.b0, material: bark, leaf: false }, { geometry: s.l0, material: leaf, leaf: true }], relit.grid, relit.tile, !!this.tier.hero)
        s.relit = { atlas: shot, ...relitLook(shot, { glow: !!this.tier.hero, trueDepth: relit.trueDepth }) }
        await nextTick()
      }
    } else {
      const rt = (atlas = new THREE.WebGLRenderTarget(tile * 3, tile * n))
      rt.texture.colorSpace = THREE.SRGBColorSpace
      shapes.forEach((s, row) => (s.imp = this.bakeImpostor(s, bark, leaf, rt, row, n, tile)))
    }
    const imp = new THREE.MeshBasicMaterial({ map: atlas?.texture ?? null, alphaTest: 0.5, side: THREE.DoubleSide })
    let depth: TreeArt['depth']
    const wind = (u: HeroUniforms): HeroUniforms => {
      u.uTime = this.time
      u.uWindK = this.windK
      u.uTreeH.value = p.height
      return u
    }
    if (this.tier.wind) {
      const u = wind(windUniforms())
      windPatch(bark, u)
      windPatch(leaf, u)
      if (this.tier.hero) depth = [windDepth(bark, u), windDepth(leaf, u)]
    }
    let hero: TreeArt['hero']
    if (this.tier.hero) {
      const u = wind(heroUniforms())
      u.uMoss.value = heroMoss(p.kind, p.bark)
      u.uDepth.value = p.kind === 'cactus' ? 0.15 : 1
      u.uMossMap.value = await this.texture(base() + 'rocks/tex/cover_moss002_c.jpg', true)
      const hb = patchHeroBark(new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, vertexColors: true, map: bc, normalMap: bn }), u)
      hb.color.copy(bark.color)
      const hl = patchHeroLeaf(new THREE.MeshStandardMaterial({ alphaTest: 0.45, side: THREE.DoubleSide, vertexColors: true, roughness: 0.7, metalness: 0, map: leaf.map }), u)
      hero = { bark: hb, leaf: hl, depth: [windDepth(hb, u), windDepth(hl, u)], u }
    }
    return { bark, leaf, imp, atlas, shapes, p, depth, hero }
  }

  /** Builds one shape's close-up (Ultra). About 50 ms: the forest asks for one at a time. */
  heroTree(art: TreeArt, shape: number): NonNullable<TreeShape['hero']> {
    const s = art.shapes[shape]
    return (s.hero ??= buildHero(grow(art.p, s.seed), art.p, s.seed))
  }

  private async leafTexture(name: string, hue: number, bright: number, autumn: number): Promise<THREE.Texture> {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image()
      i.onload = () => res(i)
      i.onerror = () => rej(new Error('Could not load leaf ' + name))
      i.src = base() + (name === 'frond' ? 'trees/tex/leaf_frond.png' : `trees/tex/leaf_${this.tier.hero && name === 'longpine' ? 'longpine_u' : name}.webp`)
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
    if (this.tier.hero) tex.anisotropy = 8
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
    let hero: THREE.Material | undefined
    if (this.tier.hero) {
      const u = heroRockUniforms()
      const c = cover as THREE.MeshStandardMaterial
      u.uTile.value = p.texScale
      u.uHasCov.value = p.cover && p.coverAmt > 0 ? 1 : 0
      u.uCovMap.value = c.map
      u.uCovN.value = c.normalMap
      hero = patchHeroRock(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: p.rough ?? 0.9, metalness: 0, map: rc, normalMap: rn }), u)
    }
    return { hero, mats: [rock, cover], far: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }), shapes: new Map(), p }
  }

  rockShape(type: string, art: RockArt, variant: number): RockShape {
    const n = Math.max(1, Math.min(VARIANTS, this.tier.variants))
    const v = variant % n
    let s = art.shapes.get(v)
    if (!s) {
      const custom = this.rockType(type)
      const seed = hashSeed(this.seed, strHash(custom ? JSON.stringify(custom) : type), v) % 1000003
      const r = makeRock(art.p, seed)
      r.g.l0.computeBoundingBox()
      const size = r.g.l0.boundingBox!.getSize(new THREE.Vector3())
      s = { g: [r.g.l0, r.g.l1, r.g.l2], size, hero: art.hero ? makeHeroRock(art.p, seed) : undefined }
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
  top: number
  /** Detail level by size on screen (0 full, 1 lite, 2 far), before the front-row rule; kept so it can't flicker. */
  level: number
  /** Drawn as a close-up last time (Ultra). */
  close: boolean
}

/** Every tree of a hole, drawn as instances of the course's shapes with distance-based detail. */
export class Forest {
  readonly group = new THREE.Group()
  private planted: Planted[] = []
  private meshes: THREE.InstancedMesh[][][] = [] // [art][shape][level 0..4]
  private lastAt = new THREE.Vector3(1e9, 0, 1e9)
  private lastDir = new THREE.Vector3()
  // Ultra close-ups: [bark, leaf] per "art|shape", built one at a time, nearest first.
  private hero = new Map<string, [THREE.InstancedMesh, THREE.InstancedMesh]>()
  private heroQueue: string[] = []
  private heroBusy = false
  private gone = false
  private arts: TreeArt[] = []
  private kit: CourseArtKit | null = null
  /** A close-up tree is ready: update and draw again. */
  onHero: (() => void) | null = null

  /** Plants one kind of tree at a time; `onPart` after each, so the first ones show while the rest are made. */
  static async build(kit: CourseArtKit, h: HoleView, groundAt: (x: number, z: number) => number, alive: () => boolean, onPart: (f: Forest) => void): Promise<Forest | null> {
    const f = new Forest()
    f.kit = kit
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
    const q = new THREE.Quaternion()
    const up = new THREE.Vector3(0, 1, 0)
    for (let a = 0; a < keys.length; a++) {
      const art = await kit.treeArt(keys[a])
      if (!alive()) return null
      for (const { set, i, k, a: its } of pending) {
        if (its !== a) continue
        const shape = set.variant[k] % art.shapes.length
        const x = set.t[i] + set.dx
        const z = set.t[i + 1] + set.dy
        const height = set.t[i + 3]
        const s = height / art.shapes[shape].top
        q.setFromAxisAngle(up, (hashSeed(Math.round(x * 8), Math.round(z * 8)) % 6283) / 1000)
        const m = new THREE.Matrix4().compose(new THREE.Vector3(x, groundAt(x, z) - 0.1, z), q, new THREE.Vector3(s, s, s))
        f.planted.push({ x, z, matrix: m, role: set.role(k), shape, art: a, top: height, level: 2, close: false })
      }
      f.arts.push(art)
      f.meshes.push(art.shapes.map((shape, si) => {
        const n = Math.max(1, f.planted.filter((p) => p.art === a && p.shape === si).length)
        const parts: [THREE.BufferGeometry, THREE.Material][] = [
          [shape.b0, art.bark], [shape.l0, art.leaf], [shape.b1, art.bark], [shape.l1, art.leaf], [shape.relit?.geometry ?? shape.imp, shape.relit?.material ?? art.imp],
        ]
        return parts.map(([g, m], level) => {
          const im = new THREE.InstancedMesh(g, m, n)
          im.count = 0
          im.frustumCulled = false
          im.castShadow = im.receiveShadow = !!kit.tier.hero && (level < 4 || !!shape.relit)
          if (level === 4 && shape.relit) im.customDepthMaterial = shape.relit.depth
          else if (art.depth && level < 4) im.customDepthMaterial = art.depth[level % 2]
          f.group.add(im)
          return im
        })
      }))
      onPart(f)
    }
    return f
  }

  /** Pick full / lite / impostor for each tree: by its size on screen (Medium and up) or its distance. Cheap to call often. */
  update(camera: THREE.PerspectiveCamera, tier: ArtTier, force = false): boolean {
    const cam = camera.position
    const dir = camera.getWorldDirection(new THREE.Vector3())
    const turned = !!tier.hero && dir.dot(this.lastDir) < 0.985
    if (!force && !turned && Math.hypot(cam.x - this.lastAt.x, cam.z - this.lastAt.z) < 6 && (!tier.screen || Math.abs(cam.y - this.lastAt.y) < (tier.hero ? 12 : 6))) return false
    this.lastAt.copy(cam)
    this.lastDir.copy(dir)
    const close = tier.hero ? this.pickHeroes(camera, tier.hero) : null
    const counts = this.meshes.map((s) => s.map(() => [0, 0, 0]))
    const focal = camera.projectionMatrix.elements[5]
    for (const p of this.planted) {
      // Which rows may have real detail: the same for every tier, whatever the size on screen.
      let level = 2
      if (tier.screen) {
        p.level = pickLevel(tier.screen, screenPercent(p.top, Math.hypot(p.x - cam.x, p.matrix.elements[13] + p.top / 2 - cam.y, p.z - cam.z), focal), p.level)
        if (p.role === TreeRole.Feature || p.role === TreeRole.Edge) level = p.level
        else if (p.role === TreeRole.Woods && tier.woodsLite && p.level === 0) level = 1
      } else {
        const d = Math.hypot(p.x - cam.x, p.z - cam.z)
        if (p.role === TreeRole.Feature || p.role === TreeRole.Edge) level = d < tier.full ? 0 : d < tier.lite ? 1 : 2
        else if (p.role === TreeRole.Woods && tier.woodsLite) level = d < tier.full ? 1 : 2
      }
      if (close?.has(p)) continue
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
    return true
  }

  /**
   * The front-row and feature trees that get the close-up build from here: in view, nearest first, up
   * to the tier's count. Ones whose shape isn't built yet stay normal and go to the front of the queue.
   */
  private pickHeroes(camera: THREE.PerspectiveCamera, h: NonNullable<ArtTier['hero']>): Set<Planted> {
    const cam = camera.position
    camera.updateMatrixWorld()
    const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const ball = new THREE.Sphere()
    const near: { p: Planted; d: number }[] = []
    const focal = camera.projectionMatrix.elements[5]
    for (const p of this.planted) {
      if (p.role !== TreeRole.Feature && p.role !== TreeRole.Edge) continue
      const y = p.matrix.elements[13]
      const d = Math.hypot(p.x - cam.x, y + p.top / 2 - cam.y, p.z - cam.z)
      // One that is a close-up already stays one until it looks clearly smaller.
      const keep = p.close ? 1 + HYSTERESIS : 1
      if (screenPercent(p.top, d, focal) * keep < (p.role === TreeRole.Feature ? h.feature : h.near)) continue
      // A little wider than the view, so a small turn doesn't show a tree changing.
      ball.center.set(p.x, y + p.top / 2, p.z)
      ball.radius = p.top * 0.8 + d * 0.18
      if (view.intersectsSphere(ball)) near.push({ p, d: d / keep })
    }
    near.sort((a, b) => a.d - b.d)
    const out = new Set<Planted>()
    for (const p of this.planted) p.close = false
    const counts = new Map<string, number>()
    const want: string[] = []
    for (const { p } of near.slice(0, h.max)) {
      const key = `${p.art}|${p.shape}`
      const im = this.hero.get(key)
      if (!im) {
        if (!want.includes(key)) want.push(key)
        continue
      }
      const i = counts.get(key) ?? 0
      counts.set(key, i + 1)
      im[0].setMatrixAt(i, p.matrix)
      im[1].setMatrixAt(i, p.matrix)
      p.close = true
      out.add(p)
    }
    this.hero.forEach((im, key) =>
      im.forEach((m) => {
        m.count = counts.get(key) ?? 0
        m.instanceMatrix.needsUpdate = true
      }),
    )
    this.heroQueue = want
    if (want.length && !this.heroBusy) void this.buildHeroes(h.max)
    return out
  }

  private async buildHeroes(max: number): Promise<void> {
    this.heroBusy = true
    while (this.heroQueue.length) {
      await new Promise((r) => setTimeout(r, 15))
      const key = this.heroQueue.shift()
      if (this.gone || !key || !this.kit) break
      const [a, s] = key.split('|').map(Number)
      const art = this.arts[a]
      if (!art.hero) break
      const g = this.kit.heroTree(art, s)
      const mk = (geo: THREE.BufferGeometry, m: THREE.Material, depth: THREE.Material): THREE.InstancedMesh => {
        const im = new THREE.InstancedMesh(geo, m, max)
        im.customDepthMaterial = depth
        im.count = 0
        im.frustumCulled = false
        im.castShadow = im.receiveShadow = true
        this.group.add(im)
        return im
      }
      this.hero.set(key, [mk(g.bark, art.hero.bark, art.hero.depth[0]), mk(g.leaf, art.hero.leaf, art.hero.depth[1])])
      // Redraw now and then, not for every one: each redraw re-sorts the whole forest.
      if (this.hero.size % 3 === 0 || !this.heroQueue.length) this.onHero?.()
    }
    this.heroBusy = false
  }

  dispose(): void {
    // Geometries and materials belong to the kit (shared by every hole of the course).
    this.gone = true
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
    if (tier.hero && shape.hero && art.hero) {
      lod.addLevel(new THREE.Mesh(shape.hero, art.hero), 0)
      lod.addLevel(new THREE.Mesh(shape.g[0], art.mats), tier.hero.dist)
      await nextTick()
      if (!alive()) return null
    } else lod.addLevel(new THREE.Mesh(shape.g[0], art.mats), 0)
    lod.addLevel(new THREE.Mesh(shape.g[1], art.mats), Math.max(30, tier.full))
    lod.addLevel(new THREE.Mesh(shape.g[2], art.far), Math.max(80, tier.lite))
    if (tier.hero) lod.children.forEach((c) => (c.castShadow = c.receiveShadow = true))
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
