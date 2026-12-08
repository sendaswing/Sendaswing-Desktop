/**
 * The 3D range behind the Scorecard's range view (Dec 8 2026).
 *
 * Plain three.js, no React inside: RangeView owns one RangeScene per mount and
 * feeds it shots, the selected shot, the camera preset and the view mode.
 * It only draws when something changed (camera move, animation, new shots),
 * so it sits idle at no cost while nothing moves.
 *
 * World axes: three's x = right of the target line, y = up, −z = down range.
 * 1 unit = 1 yard. The tee is fixed at the origin; the target line is −z.
 *
 * Look: the range is a dark forest-green map with a 10-yard grid, radial
 * distance arcs every 25 yards from the tee (gold every 50, labelled) and
 * spokes every 10°. No physics lives here: flight paths come from
 * lib/scorecard/range3d/shotFlight.ts (the app's own flight model, fitted to
 * the sim's numbers).
 */
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { pointAt, type ShotFlight } from '../../../lib/scorecard/range3d/shotFlight'

export type CameraPreset = 'tee' | 'high' | 'side' | 'landing' | 'top' | 'follow'
export type ViewMode = 'flight' | 'dispersion'

export interface SceneShot {
  id: string
  flight: ShotFlight
  /** Line colour (grade colour) */
  color: string
}

export interface SceneEllipse {
  /** Centre: yards along the line / right of it */
  along: number
  side: number
  /** 1-SD radii (yards) along the ellipse's own axes and its tilt (degrees, from the target line toward right) */
  rAlong: number
  rSide: number
  angleDeg: number
}

const COLORS = {
  bg: 0x0b110e,
  ground: 0x101a15,
  grid: 0x1f2d26,
  arc: 0x2c3c34,
  arcGold: 0xa8843f,
  spoke: 0x1a2520,
  line: 0xc9a15a,
  tee: 0xd9b56c
}

const FAN_DEG = 40
const toWorld = (along: number, side: number, up: number): THREE.Vector3 => new THREE.Vector3(side, up, -along)

/** A text sprite (distance labels) */
function label(text: string, size: number, color = '#d9b56c'): THREE.Sprite {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 128
  const g = c.getContext('2d')!
  g.font = '600 72px Georgia, "Times New Roman", serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.lineWidth = 10
  g.strokeStyle = 'rgba(11,17,14,0.9)'
  g.strokeText(text, 128, 64)
  g.fillStyle = color
  g.fillText(text, 128, 64)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }))
  s.scale.set(size * 2, size, 1)
  return s
}

function disposeTree(o: THREE.Object3D): void {
  o.traverse((c) => {
    const m = c as THREE.Mesh
    m.geometry?.dispose()
    const mat = m.material as THREE.Material | THREE.Material[] | undefined
    for (const x of Array.isArray(mat) ? mat : mat ? [mat] : []) {
      const map = (x as THREE.SpriteMaterial).map
      map?.dispose()
      x.dispose()
    }
  })
}

interface Tween { fromPos: THREE.Vector3; toPos: THREE.Vector3; fromTarget: THREE.Vector3; toTarget: THREE.Vector3; start: number; ms: number }

export class RangeScene {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera: THREE.PerspectiveCamera
  private controls: OrbitControls
  private range = new THREE.Group()
  private flights = new THREE.Group()
  private overlay = new THREE.Group()
  private ball: THREE.Mesh
  private ro: ResizeObserver
  private raf = 0
  private dirty = true
  private tween: Tween | null = null
  private rangeLength = 0
  private shots: SceneShot[] = []
  private selectedId: string | null = null
  private mode: ViewMode = 'flight'
  private preset: CameraPreset = 'tee'
  private anim: { id: string; start: number; tube?: THREE.Mesh; perSeg: number; segs: number } | null = null
  private targetCarry: number | null = null
  private ellipse: SceneEllipse | null = null
  private pickables: THREE.Object3D[] = []
  private down: { x: number; y: number } | null = null
  onPick: ((id: string) => void) | null = null

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setClearColor(COLORS.bg)
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    host.appendChild(this.renderer.domElement)
    this.renderer.domElement.style.display = 'block'

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.5, 4000)
    this.scene.fog = new THREE.Fog(COLORS.bg, 260, 900)
    this.scene.add(this.range, this.flights, this.overlay)

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.12
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02
    this.controls.minDistance = 4
    this.controls.maxDistance = 1500
    this.controls.screenSpacePanning = false
    this.controls.addEventListener('change', () => this.invalidate())
    this.controls.addEventListener('start', () => { this.tween = null })

    this.ball = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffffff }))
    this.ball.visible = false
    this.scene.add(this.ball)

    this.buildRange(320)
    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(host)
    this.resize()

    const el = this.renderer.domElement
    el.addEventListener('pointerdown', this.onDown)
    el.addEventListener('pointerup', this.onUp)
    this.applyPreset('tee', false)
  }

  dispose(): void {
    cancelAnimationFrame(this.raf)
    this.ro.disconnect()
    const el = this.renderer.domElement
    el.removeEventListener('pointerdown', this.onDown)
    el.removeEventListener('pointerup', this.onUp)
    this.controls.dispose()
    disposeTree(this.scene)
    this.renderer.dispose()
    el.remove()
  }

  // ── Public API ────────────────────────────────────────────────────────────

  setShots(shots: SceneShot[], selectedId: string | null): void {
    this.shots = shots
    this.selectedId = selectedId
    const furthest = Math.max(0, ...shots.map((s) => Math.max(s.flight.carry, s.flight.rest?.x ?? 0)), this.targetCarry ?? 0)
    const len = Math.max(320, Math.ceil((furthest + 60) / 50) * 50)
    if (len !== this.rangeLength) this.buildRange(len)
    this.buildFlights()
    this.buildOverlay()
    if (this.mode === 'dispersion') this.fitDispersion(true)
    this.invalidate()
  }

  setTarget(carry: number | null): void {
    this.targetCarry = carry && carry > 0 ? carry : null
    this.buildOverlay()
    this.invalidate()
  }

  setEllipse(e: SceneEllipse | null): void {
    this.ellipse = e
    this.buildOverlay()
    if (this.mode === 'dispersion') this.fitDispersion(true)
    this.invalidate()
  }

  setMode(mode: ViewMode): void {
    this.mode = mode
    this.buildFlights()
    this.buildOverlay()
    if (mode === 'dispersion') this.fitDispersion(true)
    else this.applyPreset(this.preset === 'follow' ? 'tee' : this.preset, true)
    this.invalidate()
  }

  setPreset(p: CameraPreset): void {
    this.preset = p
    if (this.mode === 'dispersion') this.mode = 'flight'
    this.buildFlights()
    this.buildOverlay()
    if (p === 'follow') this.replay()
    else this.applyPreset(p, true)
  }

  /** Fly the selected shot again (ball + growing trail) */
  replay(): void {
    const s = this.selected()
    if (!s) return
    this.startAnimation(s)
  }

  // ── Building ──────────────────────────────────────────────────────────────

  private buildRange(len: number): void {
    this.rangeLength = len
    disposeTree(this.range)
    this.range.clear()
    const width = Math.tan(FAN_DEG * (Math.PI / 180)) * len + 40

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(width * 2 + 400, len + 400),
      new THREE.MeshBasicMaterial({ color: COLORS.ground })
    )
    ground.rotation.x = -Math.PI / 2
    ground.position.set(0, -0.05, -(len / 2) + 60)
    this.range.add(ground)

    // 10-yard grid
    const grid: number[] = []
    const w10 = Math.ceil(width / 10) * 10
    for (let x = -w10; x <= w10; x += 10) grid.push(x, 0, 30, x, 0, -len)
    for (let z = -30; z <= len; z += 10) grid.push(-w10, 0, -z, w10, 0, -z)
    this.range.add(this.segments(grid, COLORS.grid, 0.9))

    // Spokes every 10° from the tee
    const spokes: number[] = []
    for (let a = -FAN_DEG; a <= FAN_DEG; a += 10) {
      if (a === 0) continue
      const r = a * (Math.PI / 180)
      spokes.push(0, 0.02, 0, Math.sin(r) * len, 0.02, -Math.cos(r) * len)
    }
    this.range.add(this.segments(spokes, COLORS.arc, 0.7))

    // Target line
    this.range.add(this.segments([0, 0.03, 0, 0, 0.03, -len], COLORS.line, 0.55))

    // Distance arcs every 25 yd, gold + labelled every 50
    for (let d = 25; d <= len; d += 25) {
      const gold = d % 50 === 0
      const pts: number[] = []
      const steps = 48
      for (let i = 0; i < steps; i++) {
        const a0 = (-FAN_DEG + (2 * FAN_DEG * i) / steps) * (Math.PI / 180)
        const a1 = (-FAN_DEG + (2 * FAN_DEG * (i + 1)) / steps) * (Math.PI / 180)
        pts.push(Math.sin(a0) * d, 0.04, -Math.cos(a0) * d, Math.sin(a1) * d, 0.04, -Math.cos(a1) * d)
      }
      this.range.add(this.segments(pts, gold ? COLORS.arcGold : COLORS.arc, gold ? 0.75 : 0.6))
      if (gold) {
        const size = 3 + d / 60
        for (const a of [d % 100 === 0 ? 16 : -16]) {
          const r = a * (Math.PI / 180)
          const l = label(String(d), size)
          l.position.set(Math.sin(r) * d, size * 0.45, -Math.cos(r) * d)
          this.range.add(l)
        }
      }
    }

    // Tee box
    const tee = new THREE.Mesh(new THREE.PlaneGeometry(4, 3), new THREE.MeshBasicMaterial({ color: COLORS.tee, transparent: true, opacity: 0.35 }))
    tee.rotation.x = -Math.PI / 2
    tee.position.y = 0.06
    this.range.add(tee)
  }

  private segments(arr: number[], color: number, opacity: number): THREE.LineSegments {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3))
    return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity }))
  }

  private selected(): SceneShot | undefined {
    return this.shots.find((s) => s.id === this.selectedId) ?? this.shots[this.shots.length - 1]
  }

  private buildFlights(): void {
    disposeTree(this.flights)
    this.flights.clear()
    this.pickables = []
    this.anim = null
    this.ball.visible = false
    const sel = this.selected()
    const disp = this.mode === 'dispersion'
    // Dispersion: landing dots sized to the spread so they stay readable at any zoom
    const span = this.landingSpan()
    const dotScale = disp ? Math.max(0.4, Math.min(2.5, span / 40)) : 1
    for (const s of this.shots) {
      const isSel = s === sel
      const f = s.flight
      const color = new THREE.Color(s.color)
      const pts = f.points.map((p) => toWorld(p.x, p.y, p.z))

      if (isSel && !disp) {
        const curve = new THREE.CatmullRomCurve3(pts)
        const segs = Math.min(400, Math.max(60, pts.length * 2))
        const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, segs, 0.25, 8, false), new THREE.MeshBasicMaterial({ color }))
        tube.userData.segs = segs
        this.flights.add(tube)
        // Shadow of the flight on the ground
        const shadow = new THREE.BufferGeometry().setFromPoints(f.points.map((p) => toWorld(p.x, p.y, 0.08)))
        this.flights.add(new THREE.Line(shadow, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.25 })))
        // Apex drop line
        let top = f.points[0]
        for (const p of f.points) if (p.z > top.z) top = p
        this.flights.add(this.dashed([toWorld(top.x, top.y, top.z), toWorld(top.x, top.y, 0)], color, 0.45))
      } else {
        const g = new THREE.BufferGeometry().setFromPoints(pts)
        this.flights.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: disp ? 0.12 : 0.35 })))
      }

      // Landing marker (clickable) + roll
      const land = f.points[f.points.length - 1]
      const r = (disp ? (isSel ? 1.0 : 0.75) : isSel ? 1.4 : 0.9) * dotScale
      const dot = new THREE.Mesh(new THREE.CircleGeometry(r, 24), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: isSel || disp ? 0.95 : 0.6 }))
      dot.rotation.x = -Math.PI / 2
      dot.position.copy(toWorld(land.x, land.y, 0.1 + (isSel ? 0.02 : 0)))
      dot.userData.shotId = s.id
      this.flights.add(dot)
      this.pickables.push(dot)
      if (isSel) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(r + 0.5 * dotScale, r + 0.9 * dotScale, 32), new THREE.MeshBasicMaterial({ color: COLORS.line, transparent: true, opacity: 0.9 }))
        ring.rotation.x = -Math.PI / 2
        ring.position.copy(dot.position).setY(0.12)
        this.flights.add(ring)
      }
      if (f.rest && !disp) {
        this.flights.add(this.dashed([toWorld(land.x, land.y, 0.1), toWorld(f.rest.x, f.rest.y, 0.1)], color, isSel ? 0.8 : 0.3))
      }
    }
  }

  /** Size of the area the landing spots cover (yards, the larger side) */
  private landingSpan(): number {
    if (!this.shots.length) return 40
    const xs = this.shots.map((s) => s.flight.offline)
    const zs = this.shots.map((s) => s.flight.carry)
    return Math.max(24, Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs))
  }

  private dashed(pts: THREE.Vector3[], color: THREE.Color, opacity: number): THREE.Line {
    const g = new THREE.BufferGeometry().setFromPoints(pts)
    const l = new THREE.Line(g, new THREE.LineDashedMaterial({ color, dashSize: 1.2, gapSize: 0.9, transparent: true, opacity }))
    l.computeLineDistances()
    return l
  }

  private buildOverlay(): void {
    disposeTree(this.overlay)
    this.overlay.clear()
    // Target: a flag + ring at the target carry on the line
    if (this.targetCarry) {
      const d = this.targetCarry
      const pole = this.segments([0, 0, -d, 0, 6, -d], 0xf3e6c4, 1)
      const flag = new THREE.Mesh(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 6, -d), new THREE.Vector3(2.6, 5.2, -d), new THREE.Vector3(0, 4.4, -d)]),
        new THREE.MeshBasicMaterial({ color: 0xc9a15a, side: THREE.DoubleSide })
      )
      const ring = new THREE.Mesh(new THREE.RingGeometry(4.75, 5, 64), new THREE.MeshBasicMaterial({ color: 0xf3e6c4, transparent: true, opacity: 0.3 }))
      ring.rotation.x = -Math.PI / 2
      ring.position.set(0, 0.08, -d)
      this.overlay.add(pole, flag, ring)
    }
    // Dispersion: a fine distance map around the landing spots (arcs every 5 yd,
    // labelled every 10; side lines every 5 yd, labelled L/R every 10)
    if (this.mode === 'dispersion' && this.shots.length) {
      const zs = this.shots.map((s) => s.flight.carry)
      const xs = this.shots.map((s) => s.flight.offline)
      const pad = Math.max(12, this.landingSpan() * 0.6)
      const z0 = Math.max(5, Math.floor((Math.min(...zs) - pad) / 5) * 5)
      const z1 = Math.ceil((Math.max(...zs) + pad) / 5) * 5
      const x0 = Math.floor((Math.min(...xs, 0) - pad) / 5) * 5
      const x1 = Math.ceil((Math.max(...xs, 0) + pad) / 5) * 5
      const fine: number[] = []
      const bold: number[] = []
      const ls = Math.max(1.2, this.landingSpan() / 28)
      for (let d = z0; d <= z1; d += 5) {
        if (d % 25 === 0) continue // the range's own arcs
        const out = d % 10 === 0 ? bold : fine
        const a0 = Math.asin(Math.max(-1, Math.min(1, x0 / d)))
        const a1 = Math.asin(Math.max(-1, Math.min(1, x1 / d)))
        const steps = 24
        for (let i = 0; i < steps; i++) {
          const p = a0 + ((a1 - a0) * i) / steps
          const q = a0 + ((a1 - a0) * (i + 1)) / steps
          out.push(Math.sin(p) * d, 0.05, -Math.cos(p) * d, Math.sin(q) * d, 0.05, -Math.cos(q) * d)
        }
      }
      for (let x = x0; x <= x1; x += 5) {
        if (x === 0) continue
        ;(x % 10 === 0 ? bold : fine).push(x, 0.05, -z0, x, 0.05, -z1)
      }
      this.overlay.add(this.segments(fine, COLORS.arc, 0.45), this.segments(bold, COLORS.arcGold, 0.35))
      for (let d = Math.ceil(z0 / 10) * 10; d <= z1; d += 10) {
        const l = label(String(d), ls, '#ecd9a8')
        l.position.set(Math.min(...xs) - this.landingSpan() * 0.3, 0.3, -d)
        this.overlay.add(l)
      }
      for (let x = Math.ceil(x0 / 10) * 10; x <= x1; x += 10) {
        if (x === 0) continue
        const l = label(`${Math.abs(x)}${x < 0 ? 'L' : 'R'}`, ls * 0.8, '#ecd9a8')
        l.position.set(x, 0.3, -(Math.min(...zs) - this.landingSpan() * 0.3))
        this.overlay.add(l)
      }
    }
    // Dispersion ellipses (1 SD + 2 SD) and the average landing spot
    const e = this.ellipse
    if (e && this.mode === 'dispersion') {
      for (const [k, op] of [[1, 0.85], [2, 0.45]] as const) {
        const pts: THREE.Vector3[] = []
        const a = e.angleDeg * (Math.PI / 180)
        for (let i = 0; i <= 64; i++) {
          const t = (i / 64) * Math.PI * 2
          const u = Math.cos(t) * e.rAlong * k
          const v = Math.sin(t) * e.rSide * k
          // rotate (along, side) by the tilt
          const along = e.along + u * Math.cos(a) - v * Math.sin(a)
          const side = e.side + u * Math.sin(a) + v * Math.cos(a)
          pts.push(toWorld(along, side, 0.15))
        }
        this.overlay.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xecd9a8, transparent: true, opacity: op })))
      }
      const c = toWorld(e.along, e.side, 0.16)
      this.overlay.add(this.segments([c.x - 2, c.y, c.z, c.x + 2, c.y, c.z, c.x, c.y, c.z - 2, c.x, c.y, c.z + 2], 0xf3e6c4, 1))
    }
  }

  // ── Camera ────────────────────────────────────────────────────────────────

  private refCarry(): { carry: number; offline: number; apex: number } {
    const s = this.selected()
    if (s) return { carry: s.flight.carry, offline: s.flight.offline, apex: s.flight.apex }
    return { carry: this.targetCarry ?? 180, offline: 0, apex: 30 }
  }

  private applyPreset(p: CameraPreset, animate: boolean): void {
    const { carry, offline, apex } = this.refCarry()
    let pos: THREE.Vector3
    let target: THREE.Vector3
    switch (p) {
      case 'high':
        pos = new THREE.Vector3(0, 40 + carry * 0.12, 45)
        target = new THREE.Vector3(offline * 0.5, 0, -carry * 0.6)
        break
      case 'side':
        pos = new THREE.Vector3(carry * 0.7 + 20, apex * 0.8 + 8, -carry * 0.5)
        target = new THREE.Vector3(offline * 0.5, apex * 0.5, -carry * 0.5)
        break
      case 'landing':
        pos = new THREE.Vector3(offline + 22, 14, -(carry + 38))
        target = new THREE.Vector3(offline * 0.6, apex * 0.35, -carry * 0.55)
        break
      case 'top':
        pos = new THREE.Vector3(0, this.rangeLength * 0.95, -this.rangeLength * 0.42 + 1)
        target = new THREE.Vector3(0, 0, -this.rangeLength * 0.42)
        break
      case 'follow':
      case 'tee':
      default:
        pos = new THREE.Vector3(0, 3.2, 15)
        target = new THREE.Vector3(offline * 0.3, 5, -carry * 0.75)
    }
    this.moveCamera(pos, target, animate)
  }

  /** Dispersion: look straight down and fill the view with the spread of landing spots */
  private fitDispersion(animate: boolean): void {
    const xs: number[] = [] // side
    const zs: number[] = [] // along
    for (const s of this.shots) {
      const l = s.flight.points[s.flight.points.length - 1]
      xs.push(l.y)
      zs.push(l.x)
    }
    const e = this.ellipse
    if (e) {
      const r = 2 * Math.max(e.rAlong, e.rSide)
      xs.push(e.side - r, e.side + r)
      zs.push(e.along - r, e.along + r)
    }
    if (this.targetCarry) zs.push(this.targetCarry)
    if (!xs.length) {
      xs.push(-20, 20)
      zs.push(130, 170)
    }
    let minX = Math.min(...xs), maxX = Math.max(...xs)
    let minZ = Math.min(...zs), maxZ = Math.max(...zs)
    const MIN = 24
    if (maxX - minX < MIN) { const c = (minX + maxX) / 2; minX = c - MIN / 2; maxX = c + MIN / 2 }
    if (maxZ - minZ < MIN) { const c = (minZ + maxZ) / 2; minZ = c - MIN / 2; maxZ = c + MIN / 2 }
    const PAD = 1.45 // room for the popups at the edges
    const halfW = ((maxX - minX) / 2) * PAD
    const halfH = ((maxZ - minZ) / 2) * PAD
    const tanV = Math.tan((this.camera.fov / 2) * (Math.PI / 180))
    const dist = Math.max(halfH / tanV, halfW / (tanV * this.camera.aspect))
    const cx = (minX + maxX) / 2
    const cz = -(minZ + maxZ) / 2
    this.moveCamera(new THREE.Vector3(cx, dist, cz + 0.01), new THREE.Vector3(cx, 0, cz), animate)
  }

  private moveCamera(pos: THREE.Vector3, target: THREE.Vector3, animate: boolean): void {
    if (!animate) {
      this.tween = null
      this.camera.position.copy(pos)
      this.controls.target.copy(target)
      this.controls.update()
    } else {
      this.tween = { fromPos: this.camera.position.clone(), toPos: pos, fromTarget: this.controls.target.clone(), toTarget: target, start: performance.now(), ms: 900 }
    }
    this.invalidate()
  }

  // ── Animation ─────────────────────────────────────────────────────────────

  private startAnimation(s: SceneShot): void {
    if (this.mode === 'dispersion') return
    const tube = this.flights.children.find((c) => (c as THREE.Mesh).geometry instanceof THREE.TubeGeometry) as THREE.Mesh | undefined
    const segs = (tube?.userData.segs as number) ?? 0
    const perSeg = 8 * 6
    this.anim = { id: s.id, start: performance.now(), tube, perSeg, segs }
    this.ball.visible = true
    if (this.preset !== 'follow') this.applyPreset(this.preset, true)
    this.invalidate()
  }

  /** Play the newest shot's flight (called when a new shot lands) */
  playSelected(): void {
    this.replay()
  }

  private stepAnimation(now: number): boolean {
    const a = this.anim
    if (!a) return false
    const s = this.shots.find((x) => x.id === a.id)
    if (!s) { this.anim = null; return false }
    const f = s.flight
    const t = Math.min(f.time, ((now - a.start) / 1000) * 1.0)
    const p = pointAt(f, t)
    this.ball.position.copy(toWorld(p.x, p.y, p.z + 0.3))
    if (a.tube) {
      const k = f.time > 0 ? t / f.time : 1
      const geo = a.tube.geometry as THREE.BufferGeometry
      geo.setDrawRange(0, Math.max(a.perSeg, Math.floor(a.segs * k) * a.perSeg))
    }
    if (this.preset === 'follow') {
      const ahead = pointAt(f, Math.min(f.time, t + 0.6))
      // Behind, a little to the side and above, so the trail never fills the screen
      const behind = toWorld(p.x - 22, p.y + 7, Math.max(4, p.z + 7))
      this.camera.position.lerp(behind, 0.12)
      this.controls.target.lerp(toWorld(ahead.x, ahead.y, ahead.z * 0.7), 0.2)
    }
    if (t >= f.time) {
      this.anim = null
      if (a.tube) (a.tube.geometry as THREE.BufferGeometry).setDrawRange(0, Infinity)
      this.ball.position.copy(toWorld(p.x, p.y, 0.3))
      return false
    }
    return true
  }

  // ── Loop ──────────────────────────────────────────────────────────────────

  invalidate(): void {
    this.dirty = true
    if (!this.raf) this.raf = requestAnimationFrame(this.frame)
  }

  private frame = (now: number): void => {
    this.raf = 0
    let busy = false
    if (this.tween) {
      const tw = this.tween
      const k = Math.min(1, (now - tw.start) / tw.ms)
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2
      this.camera.position.lerpVectors(tw.fromPos, tw.toPos, e)
      this.controls.target.lerpVectors(tw.fromTarget, tw.toTarget, e)
      if (k >= 1) this.tween = null
      busy = true
    }
    if (this.stepAnimation(now)) busy = true
    // Damping keeps moving for a moment after a drag; update() says if it changed
    if (this.controls.update()) busy = true
    if (this.dirty || busy) {
      // Keep the ball a readable size at any distance
      if (this.ball.visible) this.ball.scale.setScalar(Math.max(0.12, Math.min(3, this.camera.position.distanceTo(this.ball.position) / 90)))
      this.renderer.render(this.scene, this.camera)
      this.dirty = false
    }
    // (controls.update() may already have asked for the next frame through 'change': never run two loops)
    if ((busy || this.anim || this.tween || this.dirty) && !this.raf) this.raf = requestAnimationFrame(this.frame)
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

  // ── Picking a landing spot selects the shot ───────────────────────────────

  private onDown = (e: PointerEvent): void => { this.down = { x: e.clientX, y: e.clientY } }

  private onUp = (e: PointerEvent): void => {
    const d = this.down
    this.down = null
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4 || !this.onPick) return
    const rect = this.renderer.domElement.getBoundingClientRect()
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1)
    const ray = new THREE.Raycaster()
    ray.setFromCamera(ndc, this.camera)
    // Generous hit area: nearest landing spot within a few yards of the ray's ground point
    const hit = ray.intersectObjects(this.pickables, false)[0]
    if (hit) { this.onPick(hit.object.userData.shotId as string); return }
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
    const g = new THREE.Vector3()
    if (!ray.ray.intersectPlane(plane, g)) return
    let best: { id: string; d: number } | null = null
    for (const o of this.pickables) {
      const dd = o.position.distanceTo(g)
      if (dd < 4 && (!best || dd < best.d)) best = { id: o.userData.shotId as string, d: dd }
    }
    if (best) this.onPick(best.id)
  }
}
