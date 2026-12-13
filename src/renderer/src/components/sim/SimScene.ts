/**
 * Sim tab 3D view (Stage 2 preview): the hole and its scenery as a plain three.js terrain, with
 * camera presets to switch between (Player, Landing, Green, Overhead, Free). The ground is the Ground
 * lab's turf (lib/sim/courseGround.ts: photo textures, mowing stripes, raked bunkers, shader water,
 * blade grass near the camera); trees and rocks are the generators' own art placed by the obstacle
 * plan (lib/sim/courseArt.ts). Both Dec 10 2026, detail set by the quality tier.
 *
 * Units: 1 = 1 yard. Grid x → world x, grid y → world z, elevation feet ÷ 3 → world y.
 * Draws only when something changed (one rAF loop at most), like the Scorecard range. On Medium and up
 * the trees and grass move in the wind, so it keeps drawing at about 30 frames a second while it's on
 * screen and near the ground. On Ultra the sun casts shade from trees and rocks onto each other and the
 * turf, and the shade sways too.
 */
import { eased, getQuality, qualitySpec } from '../../lib/sim/quality'
import type { CourseArt as ArtTier } from '../../lib/sim/quality'
import { holdBackground } from '../../lib/sim/courseClient'
import { CardTimer, EASE_STEPS, FrameBudget } from '../../lib/sim/frameBudget'
import { CourseArtKit, Forest, buildRocks } from '../../lib/sim/courseArt'
import { CourseGround } from '../../lib/sim/courseGround'
import { SLOT_SURFACE } from '../../lib/sim/groundSettings'
import type { GroundSettings } from '../../lib/sim/groundSettings'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import type { HoleView } from '../../lib/sim/courseTypes'
import type { CourseLook } from '../../../../shared/course/courseCode'

import type { SimCamera } from './simCameras'

/** A point on the hole (grid yards) and a 3D point (z = yards up). Same shapes as lib/sim/playShot. */
interface P2 { x: number; y: number }
interface P3 { x: number; y: number; z: number }
/** What the d20 Quickplay asks the scene to draw for a shot. */
export interface ShotDrawing { path: P3[]; roll: P3[]; flightSeconds: number }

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
  private ground: CourseGround
  private t0 = performance.now()
  private trees = true
  private look: CourseLook | undefined
  private build = 0
  /** Called when the trees and rocks for the current hole are in (or failed). */
  onArt: ((state: 'building' | 'ready' | string) => void) | null = null
  private tween: { from: THREE.Vector3; to: THREE.Vector3; fromT: THREE.Vector3; toT: THREE.Vector3; start: number } | null = null
  // d20 Quickplay: the ball, the aim marker and the last shot's trail.
  private play = new THREE.Group()
  private ballMesh: THREE.Mesh
  private aimMesh: THREE.Mesh
  private aimLine: THREE.Line
  private trail: THREE.Group = new THREE.Group()
  private ballAt: P2 | null = null
  private aimAt: P2 | null = null
  private anim: { pts: THREE.Vector3[]; lens: number[]; total: number; split: number; flight: number; roll: number; start: number; done?: () => void } | null = null
  /** A click on the ground (not a drag), in hole yards. */
  onPick: ((p: P2) => void) | null = null
  /** A click on any surface, scenery included (design menu): its GROUND_SLOTS number. It glows. */
  onSurface: ((slot: number) => void) | null = null
  private glow: { slot: number; start: number } | null = null
  private down: { x: number; y: number } | null = null
  // Arrow keys held down, and when the last moving frame was drawn.
  private keys = new Set<string>()
  private fast = false
  private movedAt = 0
  private sun: THREE.DirectionalLight
  private breeze = 0
  private breaths = 0
  // High and Medium: the wind keeps the view drawing at an even pace, and a budget keeps it smooth.
  private windy = false
  /** Trees and rocks are all up. */
  private settled = false
  private drawnAt = 0
  private tierId = getQuality()
  private budget: FrameBudget | null = null
  private timer: CardTimer | null = null
  private artTier: ArtTier

  constructor(private host: HTMLElement) {
    const q = qualitySpec()
    this.renderer = new THREE.WebGLRenderer({ antialias: q.antialias, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    // Same look as the labs.
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.kit = new CourseArtKit(this.renderer)
    this.artTier = this.kit.tier
    if (this.kit.tier.screen && !this.kit.tier.hero) {
      this.budget = new FrameBudget(eased[this.tierId] ?? 0)
      const timer = (): void => {
        this.timer = new CardTimer(this.renderer.getContext() as WebGL2RenderingContext)
      }
      timer()
      // The driver restarted: the old stopwatch belongs to the lost picture.
      this.renderer.domElement.addEventListener('webglcontextlost', () => (this.timer = null))
      this.renderer.domElement.addEventListener('webglcontextrestored', timer)
      this.applyEase()
    }
    this.ground = new CourseGround(this.kit.tier)
    this.ground.onChange = () => this.invalidate()
    host.appendChild(this.renderer.domElement)
    this.renderer.domElement.style.display = 'block'
    this.scene.background = new THREE.Color(0x9cc4e4)
    this.scene.fog = new THREE.Fog(0x9cc4e4, 600, 2200)
    this.scene.add(new THREE.HemisphereLight(0xdfefff, 0x3a4a2a, 1.0))
    const sun = new THREE.DirectionalLight(0xfff2d8, 1.9)
    sun.position.copy(new THREE.Vector3(-0.45, 0.62, -0.35).normalize()).multiplyScalar(500)
    this.scene.add(sun)
    this.sun = sun
    const hero = this.kit.tier.hero
    if (hero) {
      this.renderer.shadowMap.enabled = true
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
      this.renderer.shadowMap.autoUpdate = false
      sun.castShadow = true
      sun.shadow.mapSize.set(hero.shadow, hero.shadow)
      sun.shadow.bias = -0.0005
      sun.shadow.normalBias = 0.06
      // Sky light reaches into the shade; full black shade looked like holes in the turf.
      sun.shadow.intensity = 0.8
      this.scene.add(sun.target)
    }
    if (this.kit.tier.wind) this.breathe()
    this.scene.add(this.world)
    this.scene.add(this.ground.group)
    this.ballMesh = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffffff }))
    this.aimMesh = new THREE.Mesh(new THREE.RingGeometry(1.6, 2.2, 32), new THREE.MeshBasicMaterial({ color: 0xe2bd6a, side: THREE.DoubleSide, depthTest: false, transparent: true, opacity: 0.9 }))
    this.aimMesh.rotation.x = -Math.PI / 2
    this.aimMesh.renderOrder = 10
    this.aimLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: 0xe2bd6a, dashSize: 2, gapSize: 1.5, depthTest: false, transparent: true, opacity: 0.8 }))
    this.aimLine.renderOrder = 10
    this.play.add(this.ballMesh, this.aimMesh, this.aimLine, this.trail)
    this.play.visible = false
    this.scene.add(this.play)
    const el = host
    el.addEventListener('pointerdown', (e) => { this.down = { x: e.clientX, y: e.clientY } })
    el.addEventListener('pointerup', (e) => {
      const d = this.down
      this.down = null
      if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return
      if (this.onSurface) {
        const slot = this.pickSurface(e.clientX, e.clientY)
        if (slot !== null) {
          this.glowSurface(slot)
          this.onSurface(slot)
        }
      }
      if (!this.onPick) return
      const p = this.pickGround(e.clientX, e.clientY)
      if (p) this.onPick(p)
    })
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = false
    this.controls.maxPolarAngle = Math.PI * 0.495
    this.controls.addEventListener('change', () => this.invalidate())
    this.controls.addEventListener('start', () => { this.tween = null })
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)
    window.addEventListener('blur', this.dropKeys)
    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(host)
    this.resize()
  }

  dispose(): void {
    cancelAnimationFrame(this.raf)
    clearTimeout(this.breeze)
    this.sun.shadow.map?.dispose()
    this.ro.disconnect()
    window.removeEventListener('keydown', this.onKeyDown)
    window.removeEventListener('keyup', this.onKeyUp)
    window.removeEventListener('blur', this.dropKeys)
    this.controls.dispose()
    this.build++
    this.forest?.dispose()
    this.forest = null
    this.world.clear()
    disposeTree(this.scene)
    this.scene.remove(this.ground.group)
    this.ground.dispose()
    this.kit.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }

  setHole(h: HoleView, trees: boolean, look?: CourseLook, keepView = false): void {
    const token = ++this.build
    this.trees = trees
    if (look) this.look = look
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
    this.anim = null
    this.clearTrail()
    this.ground.build(h)
    ;(this.scene.background as THREE.Color).copy(this.ground.sky.hor)
    ;(this.scene.fog as THREE.Fog).color.copy(this.ground.sky.hor)
    this.world.add(this.buildMarkers(h))
    if (!keepView) this.setCamera(this.preset, false)
    void this.buildArt(h, trees, token)
  }

  private async buildArt(h: HoleView, trees: boolean, token: number): Promise<void> {
    const alive = (): boolean => token === this.build
    this.kit.useCourse(h.courseSeed, this.look)
    this.settled = false
    this.onArt?.('building')
    // The other holes of the course wait until this one is up.
    const release = holdBackground()
    try {
      const ground = (x: number, z: number): number => this.groundAt(x, z)
      const show = (forest: Forest): void => {
        if (this.forest !== forest) {
          forest.group.userData.art = true
          this.forest = forest
          this.world.add(forest.group)
          forest.onHero = () => this.forest === forest && show(forest)
        }
        forest.update(this.camera, this.artTier, true)
        this.castShade()
        this.invalidate()
      }
      await Promise.all([
        trees && Forest.build(this.kit, h, ground, alive, show),
        buildRocks(this.kit, h, ground, alive).then((rocks) => {
          if (!rocks || !alive()) return
          rocks.userData.art = true
          this.world.add(rocks)
          this.castShade()
          this.invalidate()
        }),
      ])
      if (!alive()) return
      this.budget?.clear()
      this.settled = true
      this.onArt?.('ready')
    } catch (err) {
      console.error('[SimScene] art', err)
      if (alive()) this.onArt?.((err as Error).message || 'Could not build the trees and rocks')
    } finally {
      release()
    }
  }

  /** Grass sliders (Test tab). Bunker / lake depth reshapes the ground, so everything is re-seated. */
  setGround(g: GroundSettings): void {
    if (this.ground.apply(g) && this.hole) this.setHole(this.hole, this.trees, undefined, true)
    this.invalidate()
  }

  /** The day's wind speed (blade sway). */
  setWind(mph: number): void {
    this.ground.setWind(mph)
    this.kit.setWind(mph)
    this.invalidate()
  }

  /** Sharpness and tree detail for the budget's step. */
  private applyEase(): void {
    if (!this.budget) return
    const step = EASE_STEPS[this.budget.step]
    const t = this.kit.tier
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, qualitySpec(this.tierId).pixelRatio) * step.sharp)
    this.artTier = { ...t, screen: t.screen && [t.screen[0] * step.trees, t.screen[1] * step.trees] }
    eased[this.tierId] = this.budget.step
  }

  /** On screen and near enough to see leaves move. */
  private breathe = (): void => {
    const shown = !document.hidden && this.host.offsetParent !== null && getComputedStyle(this.host).visibility !== 'hidden'
    const p = this.camera.position
    const low = !!this.hole && p.y - this.groundAt(p.x, p.z) < 110
    if (shown && low) {
      // Shade moves slowly: a fresh shadow map every fourth drawing is enough, and it's the dear part.
      if (this.kit.tier.hero && ++this.breaths % 4 === 0) this.renderer.shadowMap.needsUpdate = true
      this.invalidate()
    }
    // Ultra draws on this timer; the others draw on every screen refresh that fits (see frame).
    this.windy = shown && low && !this.kit.tier.hero
    this.breeze = window.setTimeout(this.breathe, shown && low && this.kit.tier.hero ? 30 : 400)
  }

  /** Ultra: points the sun's shadow map at what the camera sees, and redraws it on the next frame. */
  private castShade(): void {
    const hero = this.kit.tier.hero
    if (!hero || !this.hole) return
    const p = this.camera.position
    const height = p.y - this.groundAt(p.x, p.z)
    const f = this.camera.getWorldDirection(new THREE.Vector3())
    // Low: the ground ahead. High: wherever the view meets the ground.
    const reach = height < 25 ? 75 : Math.min(400, height / Math.max(0.15, -f.y))
    const ext = height < 25 ? 105 : Math.min(330, Math.max(110, reach * 0.85))
    const flat = height < 25 ? f.setY(0).normalize() : f
    const step = (ext * 2) / hero.shadow
    const x = Math.round((p.x + flat.x * reach) / step) * step
    const z = Math.round((p.z + flat.z * reach) / step) * step
    const t = this.sun.target.position.set(x, this.groundAt(x, z), z)
    this.sun.position.set(-0.45, 0.62, -0.35).normalize().multiplyScalar(500).add(t)
    const c = this.sun.shadow.camera
    if (c.right !== ext) {
      c.left = c.bottom = -ext
      c.right = c.top = ext
      c.near = 50
      c.far = 1000
      c.updateProjectionMatrix()
    }
    this.renderer.shadowMap.needsUpdate = true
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
    if (preset === 'player' && this.ballAt && this.aimAt) {
      // d20 Quickplay: behind the ball, looking at the aim point.
      const b = this.ballAt, a = this.aimAt
      const l = Math.hypot(a.x - b.x, a.y - b.y) || 1
      const d = { x: (a.x - b.x) / l, y: (a.y - b.y) / l }
      pos = world({ x: b.x - d.x * 16, y: b.y - d.y * 16 }, 7)
      target = world({ x: b.x + d.x * Math.min(l, 200) * 0.6, y: b.y + d.y * Math.min(l, 200) * 0.6 }, 0)
    } else if (preset === 'landing' && this.aimAt && this.ballAt) {
      const b = this.ballAt, a = this.aimAt
      const l = Math.hypot(a.x - b.x, a.y - b.y) || 1
      const d = { x: (a.x - b.x) / l, y: (a.y - b.y) / l }
      target = world(a)
      pos = world({ x: a.x - d.x * 80, y: a.y - d.y * 80 }, 80)
    } else if (preset === 'player' || preset === 'free') {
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

  /** Ground height at a hole point (yards), the drawn ground: what the ball sits on. */
  groundHole = (x: number, y: number): number => {
    const h = this.hole
    return h ? this.groundAt(x + h.surround.hole.x, y + h.surround.hole.y) : 0
  }

  private toWorld(p: P2 | P3, lift = 0): THREE.Vector3 {
    const h = this.hole!
    const wx = p.x + h.surround.hole.x
    const wz = p.y + h.surround.hole.y
    const y = 'z' in p ? p.z : this.groundAt(wx, wz)
    return new THREE.Vector3(wx, y + lift, wz)
  }

  /** Pulses one surface gold (GROUND_SLOTS number), to show which one is being edited. */
  glowSurface(slot: number): void {
    this.glow = { slot, start: performance.now() }
    this.invalidate()
  }

  private rayAt(clientX: number, clientY: number): THREE.Ray {
    const r = this.renderer.domElement.getBoundingClientRect()
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1)
    const ray = new THREE.Raycaster()
    ray.setFromCamera(ndc, this.camera)
    return ray.ray
  }

  /** How far along the ray it meets the ground (marching), or null. */
  private marchGround({ origin: o, direction: d }: THREE.Ray): number | null {
    let prev = 0
    for (let t = 0.5; t < 4000; t += Math.max(0.5, t * 0.01)) {
      if (o.y + d.y * t < this.groundAt(o.x + d.x * t, o.z + d.z * t)) {
        // Halve back to the surface
        let lo = prev, hi = t
        for (let i = 0; i < 12; i++) {
          const m = (lo + hi) / 2
          if (o.y + d.y * m < this.groundAt(o.x + d.x * m, o.z + d.z * m)) hi = m
          else lo = m
        }
        return hi
      }
      prev = t
    }
    return null
  }

  /** The point on the ground under the mouse, in hole yards. */
  pickGround(clientX: number, clientY: number): P2 | null {
    const h = this.hole
    if (!h) return null
    const ray = this.rayAt(clientX, clientY)
    const t = this.marchGround(ray)
    if (t === null) return null
    const px = ray.origin.x + ray.direction.x * t - h.surround.hole.x
    const py = ray.origin.z + ray.direction.z * t - h.surround.hole.y
    return px < 0 || py < 0 || px >= h.width || py >= h.height ? null : { x: px, y: py }
  }

  /** The surface under the mouse (GROUND_SLOTS number). A click on a tree = the ground it stands on. */
  private pickSurface(clientX: number, clientY: number): number | null {
    const h = this.hole
    if (!h) return null
    const S = h.surround
    const ray = this.rayAt(clientX, clientY)
    const o = ray.origin, d = ray.direction
    let t = this.marchGround(ray) ?? Infinity
    let x = o.x + d.x * t, z = o.z + d.z * t
    if (this.trees) {
      // Canopies as ellipsoids, the same shapes the ball meets (shared/course/obstacles.ts).
      for (const [list, ox, oy] of [[h.trees, S.hole.x, S.hole.y], [S.trees, 0, 0]] as const)
        for (let i = 0; i + 5 < list.length; i += 6) {
          const cx = list[i] + ox, cz = list[i + 1] + oy, r = list[i + 2], top = list[i + 3], base = list[i + 4]
          const ry = (top - base) / 2
          if (r <= 0 || ry <= 0) continue
          const ax = (o.x - cx) / r, az = (o.z - cz) / r, ay = (o.y - this.groundAt(cx, cz) - base - ry) / ry
          const dx = d.x / r, dy = d.y / ry, dz = d.z / r
          const a = dx * dx + dy * dy + dz * dz, b = ax * dx + ay * dy + az * dz, c = ax * ax + ay * ay + az * az - 1
          const disc = b * b - a * c
          if (c <= 0 || disc < 0) continue
          const hit = (-b - Math.sqrt(disc)) / a
          if (hit > 0 && hit < t) { t = hit; x = cx; z = cz }
        }
    }
    const gx = Math.floor(x), gz = Math.floor(z)
    if (!(gx >= 0 && gz >= 0 && gx < S.width && gz < S.height)) return null
    const slot = SLOT_SURFACE.indexOf(S.surface[gz * S.width + gx])
    return slot < 0 ? null : slot
  }

  /** d20 Quickplay: where the ball is and where it's aimed (null hides them). */
  setPlay(ball: P2 | null, aim: P2 | null): void {
    this.ballAt = ball
    this.aimAt = aim
    this.play.visible = !!ball
    if (ball && !this.anim) this.ballMesh.position.copy(this.toWorld(ball, 0.12))
    this.aimMesh.visible = !!(ball && aim)
    this.aimLine.visible = !!(ball && aim)
    if (ball && aim) {
      this.aimMesh.position.copy(this.toWorld(aim, 0.15))
      // Small ring for a putt, full size for a long shot.
      this.aimMesh.scale.setScalar(Math.max(0.12, Math.min(1, Math.hypot(aim.x - ball.x, aim.y - ball.y) / 60)))
      const pts: THREE.Vector3[] = []
      for (let i = 0; i <= 40; i++) {
        const t = i / 40
        pts.push(this.toWorld({ x: ball.x + (aim.x - ball.x) * t, y: ball.y + (aim.y - ball.y) * t }, 0.4))
      }
      this.aimLine.geometry.dispose()
      this.aimLine.geometry = new THREE.BufferGeometry().setFromPoints(pts)
      this.aimLine.computeLineDistances()
    }
    this.invalidate()
  }

  /** Clears the last shot's trail. */
  clearTrail(): void {
    disposeTree(this.trail)
    this.trail.clear()
    this.invalidate()
  }

  /** Draws a shot (gold flight, white roll) and flies the ball along it. */
  showShot(s: ShotDrawing, done?: () => void): void {
    this.clearTrail()
    const flight = s.path.map((p) => this.toWorld(p, 0.2))
    const roll = s.roll.map((p) => this.toWorld(p, 0.3))
    if (flight.length > 1) this.trail.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(flight), new THREE.LineBasicMaterial({ color: 0xe2bd6a })))
    if (roll.length > 1) this.trail.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(roll), new THREE.LineBasicMaterial({ color: 0xffffff })))
    const pts = [...flight, ...roll]
    const lens = [0]
    for (let i = 1; i < pts.length; i++) lens.push(lens[i - 1] + pts[i].distanceTo(pts[i - 1]))
    this.aimMesh.visible = false
    this.aimLine.visible = false
    this.anim = { pts, lens, total: lens[lens.length - 1], split: lens[Math.max(0, flight.length - 1)], flight: Math.min(5, Math.max(1.2, s.flightSeconds)) * 1000, roll: roll.length > 1 ? 1200 : 0, start: performance.now(), done }
    this.invalidate()
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    this.fast = e.shiftKey
    if (!e.key.startsWith('Arrow') || e.ctrlKey || e.altKey || e.metaKey || !this.hole) return
    // Sliders, boxes and menus keep their own arrow keys; a hidden view doesn't move.
    if ((e.target as HTMLElement | null)?.closest?.('input, select, textarea, [contenteditable="true"]')) return
    if (!this.host.offsetParent || getComputedStyle(this.host).visibility === 'hidden') return
    e.preventDefault()
    if (this.keys.size === 0) this.movedAt = performance.now()
    this.keys.add(e.key)
    this.tween = null
    this.invalidate()
  }

  private onKeyUp = (e: KeyboardEvent): void => {
    this.fast = e.shiftKey
    this.keys.delete(e.key)
  }

  private dropKeys = (): void => this.keys.clear()

  /** Arrow keys: slide the camera and what it looks at over the ground, up = away from you. */
  private stepMove(): boolean {
    const h = this.hole
    if (!h || this.keys.size === 0) return false
    const now = performance.now()
    const dt = Math.min(0.1, (now - this.movedAt) / 1000)
    this.movedAt = now
    const on = (k: string): number => (this.keys.has(k) ? 1 : 0)
    const up = on('ArrowUp') - on('ArrowDown')
    const side = on('ArrowRight') - on('ArrowLeft')
    const pos = this.camera.position
    const tgt = this.controls.target
    // Straight down there's no "ahead": use the top of the screen instead.
    const f = this.camera.getWorldDirection(new THREE.Vector3()).setY(0)
    if (f.length() < 0.2) f.setFromMatrixColumn(this.camera.matrixWorld, 1).setY(0)
    f.normalize()
    const move = new THREE.Vector3(f.x * up - f.z * side, 0, f.z * up + f.x * side)
    if (move.lengthSq() === 0) return true
    // Faster from higher up, so it feels the same at every height.
    const height = Math.max(0, pos.y - this.groundAt(pos.x, pos.z))
    move.normalize().multiplyScalar(dt * Math.max(18, height * 0.5) * (this.fast ? 3 : 1))
    const x = Math.max(0, Math.min(h.surround.width, tgt.x + move.x))
    const z = Math.max(0, Math.min(h.surround.height, tgt.z + move.z))
    move.set(x - tgt.x, 0, z - tgt.z)
    // Near the ground, ride up and down with the hills.
    if (height < 40) move.y = this.groundAt(pos.x + move.x, pos.z + move.z) - this.groundAt(pos.x, pos.z)
    pos.add(move)
    tgt.add(move)
    return true
  }

  private stepAnim(): boolean {
    const a = this.anim
    if (!a || a.pts.length === 0) return false
    const el = performance.now() - a.start
    let dist: number
    if (el < a.flight) dist = (el / a.flight) * a.split
    else if (el < a.flight + a.roll) {
      const t = (el - a.flight) / a.roll
      dist = a.split + (1 - (1 - t) * (1 - t)) * (a.total - a.split)
    } else dist = a.total
    let i = 1
    while (i < a.lens.length - 1 && a.lens[i] < dist) i++
    const seg = a.lens[i] - a.lens[i - 1] || 1
    this.ballMesh.position.lerpVectors(a.pts[i - 1], a.pts[i], Math.min(1, (dist - a.lens[i - 1]) / seg))
    if (dist >= a.total) {
      const done = a.done
      this.anim = null
      done?.()
      return false
    }
    return true
  }

  private groundAt(x: number, z: number): number {
    return this.ground.groundY(x, z)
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
    const began = performance.now()
    if (this.windy) {
      // An even pace: every refresh on a 60 Hz screen, every second one at 120-165 Hz.
      if (began - this.drawnAt < 10.5) return this.invalidate()
    }
    // After a pause the card has slowed itself down: don't judge it by that.
    if (began - this.drawnAt > 500) this.budget?.clear()
    this.drawnAt = began
    let busy = this.windy
    if (this.tween) {
      const t = Math.min(1, (performance.now() - this.tween.start) / 700)
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
      this.camera.position.lerpVectors(this.tween.from, this.tween.to, e)
      this.controls.target.lerpVectors(this.tween.fromT, this.tween.toT, e)
      if (t >= 1) this.tween = null
      else busy = true
    }
    if (this.stepMove()) busy = true
    if (this.stepAnim()) busy = true
    if (this.glow) {
      const t = (performance.now() - this.glow.start) / 1300
      // Two soft pulses, then off, so the texture itself is easy to judge.
      this.ground.highlight(this.glow.slot, t >= 1 ? 0 : 0.65 * Math.sin(t * Math.PI * 2) ** 2)
      if (t >= 1) this.glow = null
      else busy = true
    }
    // Keep the ball visible from far away (a real ball is a few pixels at 100 yards).
    if (this.play.visible) this.ballMesh.scale.setScalar(Math.max(1, this.camera.position.distanceTo(this.ballMesh.position) / 25))
    this.controls.update()
    if (this.forest?.update(this.camera, this.artTier)) this.castShade()
    const now = (performance.now() - this.t0) / 1000
    this.ground.update(this.camera.position, now)
    this.kit.setTime(now)
    this.timer?.begin()
    this.renderer.render(this.scene, this.camera)
    // Judged only once the trees are up: building them keeps the card busy too.
    for (const ms of this.timer?.end() ?? []) {
      if (this.settled && this.forest && this.budget?.add(ms)) {
        this.applyEase()
        this.forest.update(this.camera, this.artTier, true)
        // A new size empties the picture: draw it again now, so nothing flashes.
        this.renderer.render(this.scene, this.camera)
      }
    }
    // The turf is its own shader: it reads the same shadow map (made by the first frame that has one).
    if (this.kit.tier.hero && this.sun.shadow.map && this.ground.setShade(this.sun.shadow.map.texture, this.sun.shadow.matrix, this.kit.tier.hero.shadow)) this.invalidate()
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
