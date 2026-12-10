/**
 * Sim tab 3D view (Stage 2 preview): the hole and its scenery as a plain three.js terrain, with
 * camera presets to switch between (Player, Landing, Green, Overhead, Free). Ground is still surface
 * colours and flat water; trees and rocks are the generators' own art placed by the obstacle plan
 * (lib/sim/courseArt.ts, Dec 10 2026), detail set by the quality tier.
 *
 * Units: 1 = 1 yard. Grid x → world x, grid y → world z, elevation feet ÷ 3 → world y.
 * Draws only when something changed (one rAF loop at most), like the Scorecard range.
 */
import { qualitySpec } from '../../lib/sim/quality'
import { CourseArtKit, Forest, buildRocks } from '../../lib/sim/courseArt'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { HoleView } from '../../lib/sim/courseTypes'
import { SURFACE_RGB } from '../../lib/sim/drawHole'

import type { SimCamera } from './simCameras'

const WATER = 8
const TREES = 9
/** Terrain mesh step, yards (the grid itself is 1 yard). */
const STEP = 2

function disposeTree(o: THREE.Object3D): void {
  o.traverse((c) => {
    const m = c as THREE.Mesh
    m.geometry?.dispose()
    const mat = m.material as THREE.Material | THREE.Material[] | undefined
    if (Array.isArray(mat)) mat.forEach((x) => x.dispose())
    else mat?.dispose()
  })
}

export class SimScene {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(50, 1, 0.5, 6000)
  private controls: OrbitControls
  private world = new THREE.Group()
  private ro: ResizeObserver
  private raf = 0
  private hole: HoleView | null = null
  private preset: SimCamera = 'overhead'
  private kit: CourseArtKit
  private forest: Forest | null = null
  private build = 0
  /** Called when the trees and rocks for the current hole are in (or failed). */
  onArt: ((state: 'building' | 'ready' | string) => void) | null = null
  private tween: { from: THREE.Vector3; to: THREE.Vector3; fromT: THREE.Vector3; toT: THREE.Vector3; start: number } | null = null

  constructor(private host: HTMLElement) {
    const q = qualitySpec()
    this.renderer = new THREE.WebGLRenderer({ antialias: q.antialias, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.kit = new CourseArtKit(this.renderer)
    host.appendChild(this.renderer.domElement)
    this.renderer.domElement.style.display = 'block'
    this.scene.background = new THREE.Color(0x9cc4e4)
    this.scene.fog = new THREE.Fog(0x9cc4e4, 600, 2200)
    this.scene.add(new THREE.HemisphereLight(0xdfefff, 0x3a4a2a, 1.1))
    const sun = new THREE.DirectionalLight(0xfff2d8, 1.6)
    sun.position.set(-300, 500, -200)
    this.scene.add(sun)
    this.scene.add(this.world)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = false
    this.controls.maxPolarAngle = Math.PI * 0.495
    this.controls.addEventListener('change', () => this.invalidate())
    this.controls.addEventListener('start', () => { this.tween = null })
    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(host)
    this.resize()
  }

  dispose(): void {
    cancelAnimationFrame(this.raf)
    this.ro.disconnect()
    this.controls.dispose()
    this.build++
    this.forest?.dispose()
    this.forest = null
    this.world.clear()
    disposeTree(this.scene)
    this.kit.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  setHole(h: HoleView, trees: boolean): void {
    const token = ++this.build
    // The forest and rocks use the kit's shared shapes: take them out before disposing the rest.
    if (this.forest) {
      this.world.remove(this.forest.group)
      this.forest.dispose()
      this.forest = null
    }
    this.world.children.filter((c) => c.userData.art).forEach((c) => this.world.remove(c))
    disposeTree(this.world)
    this.world.clear()
    this.hole = h
    this.world.add(this.buildTerrain(h))
    this.world.add(this.buildMarkers(h))
    this.setCamera(this.preset, false)
    void this.buildArt(h, trees, token)
  }

  private async buildArt(h: HoleView, trees: boolean, token: number): Promise<void> {
    const alive = (): boolean => token === this.build
    this.kit.useCourse(h.layoutSeed)
    this.onArt?.('building')
    try {
      const ground = (x: number, z: number): number => this.groundAt(x, z)
      const rocks = await buildRocks(this.kit, h, ground, alive)
      if (!rocks || !alive()) return
      rocks.userData.art = true
      this.world.add(rocks)
      this.invalidate()
      if (trees) {
        const forest = await Forest.build(this.kit, h, ground, alive)
        if (!forest || !alive()) {
          forest?.dispose()
          return
        }
        forest.group.userData.art = true
        this.forest = forest
        forest.update(this.camera.position, this.kit.tier, true)
        this.world.add(forest.group)
      }
      this.invalidate()
      this.onArt?.('ready')
    } catch (err) {
      console.error('[SimScene] art', err)
      if (alive()) this.onArt?.((err as Error).message || 'Could not build the trees and rocks')
    }
  }

  setCamera(preset: SimCamera, animate = true): void {
    this.preset = preset
    const h = this.hole
    if (!h) return
    this.controls.enabled = true
    const ox = h.surround.hole.x
    const oy = h.surround.hole.y
    const world = (p: { x: number; y: number }, lift = 0): THREE.Vector3 => new THREE.Vector3(p.x + ox, this.groundAt(p.x + ox, p.y + oy) + lift, p.y + oy)
    const along = (s: number): { x: number; y: number } => pointAlong(h.path, s)
    const dirAt = (s: number): { x: number; y: number } => {
      const a = along(Math.max(0, s - 5))
      const b = along(s + 5)
      const l = Math.hypot(b.x - a.x, b.y - a.y) || 1
      return { x: (b.x - a.x) / l, y: (b.y - a.y) / l }
    }
    let pos: THREE.Vector3
    let target: THREE.Vector3
    if (preset === 'player' || preset === 'free') {
      // Behind the tee, eye height plus a little, looking down the first leg.
      const d = h.teeDirection
      pos = world({ x: h.tee.x - d.x * 14, y: h.tee.y - d.y * 14 }, 9)
      target = world(along(Math.min(170, h.yards * 0.55)), 0)
    } else if (preset === 'landing') {
      // Looking at where a good drive finishes, from behind at 45°.
      const s = h.par === 3 ? h.yards : Math.min(250, h.yards - 110)
      const c = along(s)
      const d = dirAt(s)
      target = world(c)
      pos = world({ x: c.x - d.x * 95, y: c.y - d.y * 95 }, 95)
    } else if (preset === 'green') {
      const d = dirAt(h.yards - 10)
      target = world(h.pin)
      pos = world({ x: h.pin.x - d.x * 45, y: h.pin.y - d.y * 45 }, 16)
    } else {
      // Straight down, fitted so the hole fills the view top to bottom (the tiny z offset keeps the
      // tee at the bottom of the screen, like the map).
      const cx = ox + h.surround.hole.width / 2
      const cz = oy + h.surround.hole.height / 2
      const fov = (this.camera.fov * Math.PI) / 180
      const height = h.surround.hole.height / 2 / Math.tan(fov / 2) + 20
      target = new THREE.Vector3(cx, 0, cz)
      pos = new THREE.Vector3(cx, height, cz + 0.01)
    }
    if (preset === 'free') {
      pos = world({ x: h.tee.x, y: h.tee.y }, 220)
      target = world(along(h.yards / 2))
    }
    if (!animate) {
      this.camera.position.copy(pos)
      this.controls.target.copy(target)
      this.controls.update()
      this.invalidate()
      return
    }
    this.tween = { from: this.camera.position.clone(), to: pos, fromT: this.controls.target.clone(), toT: target, start: performance.now() }
    this.invalidate()
  }

  private groundAt(x: number, z: number): number {
    const h = this.hole
    if (!h) return 0
    const S = h.surround
    const xi = Math.max(0, Math.min(S.width - 1, Math.round(x)))
    const zi = Math.max(0, Math.min(S.height - 1, Math.round(z)))
    return S.elevation[zi * S.width + xi] / 3
  }

  private buildTerrain(h: HoleView): THREE.Object3D {
    const S = h.surround
    const nx = Math.floor((S.width - 1) / STEP) + 1
    const nz = Math.floor((S.height - 1) / STEP) + 1
    const pos = new Float32Array(nx * nz * 3)
    const col = new Float32Array(nx * nz * 3)
    const ox = S.hole.x
    const oy = S.hole.y
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const x = i * STEP
        const z = j * STEP
        const k = z * S.width + x
        const v = (j * nx + i) * 3
        pos[v] = x
        pos[v + 1] = S.elevation[k] / 3
        pos[v + 2] = z
        const su = S.surface[k]
        const [r, g, b] = SURFACE_RGB[su === TREES ? 6 : su] ?? [255, 0, 255]
        const dim = x >= ox && z >= oy && x < ox + S.hole.width && z < oy + S.hole.height ? 1 : 0.85
        col[v] = ((r / 255) ** 2.2) * dim
        col[v + 1] = ((g / 255) ** 2.2) * dim
        col[v + 2] = ((b / 255) ** 2.2) * dim
      }
    const idx: number[] = []
    for (let j = 0; j < nz - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i
        idx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1)
      }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    const ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }))
    const group = new THREE.Group()
    group.add(ground)
    // A flat sheen over water cells (water is level in the grid already).
    const wpos: number[] = []
    for (let j = 0; j < nz - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const k = j * STEP * S.width + i * STEP
        if (S.surface[k] !== WATER) continue
        const y = S.elevation[k] / 3 + 0.15
        const x0 = i * STEP
        const z0 = j * STEP
        wpos.push(x0, y, z0, x0, y, z0 + STEP, x0 + STEP, y, z0, x0 + STEP, y, z0, x0, y, z0 + STEP, x0 + STEP, y, z0 + STEP)
      }
    if (wpos.length) {
      const wg = new THREE.BufferGeometry()
      wg.setAttribute('position', new THREE.Float32BufferAttribute(wpos, 3))
      wg.computeVertexNormals()
      group.add(new THREE.Mesh(wg, new THREE.MeshPhongMaterial({ color: 0x3f86c0, transparent: true, opacity: 0.85, shininess: 90, side: THREE.DoubleSide })))
    }
    return group
  }

  private buildMarkers(h: HoleView): THREE.Object3D {
    const group = new THREE.Group()
    const ox = h.surround.hole.x
    const oy = h.surround.hole.y
    const pinX = h.pin.x + ox
    const pinZ = h.pin.y + oy
    const g = this.groundAt(pinX, pinZ)
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }))
    pole.position.set(pinX, g + 1.3, pinZ)
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6), new THREE.MeshBasicMaterial({ color: 0xe2bd6a, side: THREE.DoubleSide }))
    flag.position.set(pinX + 0.45, g + 2.3, pinZ)
    const teeX = h.tee.x + ox
    const teeZ = h.tee.y + oy
    const tee = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }))
    tee.position.set(teeX, this.groundAt(teeX, teeZ) + 0.25, teeZ)
    group.add(pole, flag, tee)
    return group
  }

  private resize(): void {
    const w = Math.max(1, this.host.clientWidth)
    const h = Math.max(1, this.host.clientHeight)
    this.renderer.setSize(w, h, false)
    this.renderer.domElement.style.width = '100%'
    this.renderer.domElement.style.height = '100%'
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.invalidate()
  }

  private invalidate(): void {
    if (this.raf) return
    this.raf = requestAnimationFrame(() => this.frame())
  }

  private frame(): void {
    this.raf = 0
    let busy = false
    if (this.tween) {
      const t = Math.min(1, (performance.now() - this.tween.start) / 700)
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
      this.camera.position.lerpVectors(this.tween.from, this.tween.to, e)
      this.controls.target.lerpVectors(this.tween.fromT, this.tween.toT, e)
      if (t >= 1) this.tween = null
      else busy = true
    }
    this.controls.update()
    this.forest?.update(this.camera.position, this.kit.tier)
    this.renderer.render(this.scene, this.camera)
    if (busy) this.invalidate()
  }
}

function pointAlong(path: readonly { x: number; y: number }[], s: number): { x: number; y: number } {
  let left = Math.max(0, s)
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i]
    const b = path[i + 1]
    const l = Math.hypot(b.x - a.x, b.y - a.y)
    if (left <= l || i === path.length - 2) {
      const k = l > 0 ? Math.min(1, left / l) : 0
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }
    }
    left -= l
  }
  return path[path.length - 1]
}
