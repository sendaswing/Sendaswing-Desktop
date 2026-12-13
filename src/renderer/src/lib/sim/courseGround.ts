/**
 * Course ground (Dec 10 2026, Brendan: "push the grass changes as well"): the Ground lab's turf on
 * the course 3D view. CC0 photo textures with normal maps per surface, blended through soft surface
 * masks; mowing stripes in one direction, tee to green (fairway), a cross cut on greens, tee and rough
 * cuts, raked bunkers with a damp lip, bunkers and lake beds carved down, shader water, and blade
 * grass round the camera on rough, fescue and fringe.
 *
 * The shaders, slot presets and texture loader are the lab's own code (kit/groundGen.js, built by
 * tools/sim-labs/build-kits.mjs), so the course looks like the lab. The quality tier
 * (COURSE_ART) sets texture size, blade density and radius, and mesh spacing.
 */
import * as THREE from 'three'
import { createGroundKit } from './kit/groundGen'
import type { GroundKit } from './kit/groundGen'
import type { CourseArt } from './quality'
import type { HoleView } from './courseTypes'
import { DEFAULT_GROUND, LAB_BIOME } from './groundSettings'
import type { GroundSettings } from './groundSettings'

const WATER = 8

export class CourseGround {
  readonly group = new THREE.Group()
  readonly sky = { top: new THREE.Color(), hor: new THREE.Color() }
  private kit: GroundKit
  private elev: Float32Array | null = null
  private W = 1
  private H = 1
  private blades: THREE.Mesh | null = null
  private biome = -1
  private settings: GroundSettings = { ...DEFAULT_GROUND, textures: {} }
  private windMph = 10
  private hole: HoleView | null = null
  private bladeKey = ''
  /** Called when a texture finishes loading (the view draws on demand). */
  onChange: (() => void) | null = null

  constructor(private tier: CourseArt) {
    this.kit = createGroundKit(tier.groundTex, tier.normalTex, new URL('sim-labs/ground/tex/', document.baseURI).href)
    this.kit.groundMat.uniforms.uFogR.value.set(600, 2200)
    // The surface just clicked glows gold for a moment (highlight()).
    const gm = this.kit.groundMat
    gm.uniforms.uHiSlot = { value: 0 }
    gm.uniforms.uHiK = { value: 0 }
    gm.fragmentShader = gm.fragmentShader
      .replace('void main(){', 'uniform int uHiSlot;uniform float uHiK;\n  void main(){')
      .replace('gl_FragColor=vec4(col,1.);', 'if(uHiK>0.){float hw=0.;for(int i=0;i<11;i++)if(i==uHiSlot)hw=w[i];col=mix(col,vec3(1.,.62,.16),uHiK*hw);}\n    gl_FragColor=vec4(col,1.);')
    if (tier.hero) this.patchShade()
    this.apply(this.settings)
  }

  /** Ultra: the sun's shadow map on the turf and the grass blades (SimScene draws the map). */
  private patchShade(): void {
    const u = { uShMap: { value: null as THREE.Texture | null }, uShMat: { value: new THREE.Matrix4() }, uShTexel: { value: 1 / 4096 }, uShOn: { value: 0 } }
    const look = `#include <packing>
  uniform sampler2D uShMap;uniform mat4 uShMat;uniform float uShTexel,uShOn;
  float shTap(vec3 c,vec2 o){return step(c.z-.0008,unpackRGBAToDepth(textureLod(uShMap,c.xy+o*uShTexel,0.)));}
  // Fades out at the edge of the map, so shade never ends in a line.
  float shEdge(vec3 c){vec2 e=min(c.xy,1.-c.xy);return uShOn*smoothstep(0.,.08,min(e.x,e.y))*step(c.z,1.);}
`
    const gm = this.kit.groundMat
    const bm = this.kit.bladeMat
    const swap = (src: string, a: string, b: string): string => {
      if (!src.includes(a)) throw new Error('courseGround: shade marker moved: ' + a)
      return src.replace(a, b)
    }
    Object.assign(gm.uniforms, u)
    Object.assign(bm.uniforms, u)
    gm.fragmentShader = swap(gm.fragmentShader, 'uniform sampler2DArray uAlb', look + 'uniform sampler2DArray uAlb')
    gm.fragmentShader = swap(gm.fragmentShader, 'float dif=max(dot(N,uSun),0.);', `float dif=max(dot(N,uSun),0.);
    if(uShOn>0.){vec3 sc=(uShMat*vec4(vW,1.)).xyz;float sk=shEdge(sc);if(sk>0.){float s=0.;float rr=h21(floor(p*37.))*6.283;vec2 cs=vec2(cos(rr),sin(rr))*1.1;
      for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){vec2 o=vec2(float(i),float(j))*1.15;s+=shTap(sc,vec2(o.x*cs.x-o.y*cs.y,o.x*cs.y+o.y*cs.x));}
      dif*=mix(1.,.36+.64*s/9.,sk);}}`)
    bm.vertexShader = swap(bm.vertexShader, 'attribute vec2 aLat;', look + 'varying float vSh;attribute vec2 aLat;')
    bm.vertexShader = swap(bm.vertexShader, 'vW=wp;vY=y;', 'vW=wp;vY=y;vSh=1.;if(uShOn>0.){vec3 sc=(uShMat*vec4(xz.x,g+.1,xz.y,1.)).xyz;float sk=shEdge(sc);if(sk>0.)vSh=mix(1.,(shTap(sc,vec2(0.))+shTap(sc,vec2(2.,1.))+shTap(sc,vec2(-1.,-2.)))/3.,sk);}')
    bm.fragmentShader = swap(bm.fragmentShader, 'varying vec3 vC;', 'varying float vSh;varying vec3 vC;')
    bm.fragmentShader = swap(bm.fragmentShader, 'uSunCol*.55*', 'uSunCol*.55*(.36+.64*vSh)*')
  }

  /** The shadow map to read. Returns true when it wasn't set before (draw once more to show it). */
  setShade(map: THREE.Texture, matrix: THREE.Matrix4, size: number): boolean {
    const u = this.kit.groundMat.uniforms
    if (!u.uShMap) return false
    const fresh = u.uShMap.value !== map
    u.uShMap.value = map
    u.uShMat.value = matrix
    u.uShTexel.value = 1 / size
    u.uShOn.value = 1
    return fresh
  }

  /**
   * The Test tab's grass sliders. Most are shader numbers (instant); blades rebuild when their
   * count changes. Returns true when the ground's shape changed (bunker / lake depth): the caller
   * then calls build() again and re-seats trees and markers.
   */
  apply(g: GroundSettings): boolean {
    const old = this.settings
    this.settings = { ...g, textures: { ...g.textures } }
    const u = this.kit.groundMat.uniforms
    u.uPattern.value = g.pattern
    u.uStripeW.value = g.stripeW
    u.uStripeK.value = g.stripeK
    u.uGreenW.value = g.greenW
    u.uGreenK.value = g.greenK
    u.uRoughPattern.value = g.roughPattern
    u.uRoughW.value = g.roughW
    u.uRoughK.value = g.roughK
    u.uSharp.value = g.sharp
    u.uWarp.value = g.warp
    u.uNormK.value = g.normalK
    this.kit.bladeMat.uniforms.uScale.value = g.bladeScale
    this.setWind(this.windMph)
    const density = Math.min(g.density, this.tier.blades)
    const radius = Math.min(g.radius, this.tier.bladeRadius)
    const key = g.blades && density > 0 && radius > 0 ? `${density}|${radius}` : ''
    if (key !== this.bladeKey) {
      this.bladeKey = key
      if (this.blades) {
        this.group.remove(this.blades)
        this.blades.geometry.dispose()
        this.blades = null
      }
      if (key) {
        this.buildBlades(density, radius)
        if (this.hole) this.group.add(this.blades!)
      }
    }
    if (JSON.stringify(old.textures) !== JSON.stringify(g.textures) && this.biome >= 0) this.loadTextures()
    // A depth change needs build() again (the caller does it, so trees re-seat too).
    return old.bunkerDepth !== g.bunkerDepth || old.waterDepth !== g.waterDepth
  }

  /** Blade sway follows the day's wind (the sway slider is the amount at 10 mph). */
  setWind(mph: number): void {
    this.windMph = mph
    this.kit.bladeMat.uniforms.uWind.value = this.settings.sway * Math.max(0.15, Math.min(3, mph / 10))
  }

  /** Tints one surface gold, k = 0 (off) to 1. */
  highlight(slot: number, k: number): void {
    const u = this.kit.groundMat.uniforms
    u.uHiSlot.value = slot
    u.uHiK.value = k
  }

  /** Biome look: textures per surface, tints, blade heights, sky and water colours. */
  setBiome(biome: number): void {
    if (biome === this.biome) return
    this.biome = biome
    const k = this.kit
    const b = k.BIOMES.find((x) => x.id === (LAB_BIOME[biome] ?? 0)) ?? k.BIOMES[0]
    const u = k.groundMat.uniforms
    b.slots.forEach((s, i) => {
      u.uRep.value[i] = s.r
      ;(u.uTint.value[i] as THREE.Color).set(s.c)
      k.bladeMat.uniforms.uH.value[i] = s.h
      k.bladeMat.uniforms.uD.value[i] = s.d
      ;(u.uFlat.value[i] as THREE.Color).setRGB(...(k.APP[i].map((v) => (v / 255) ** 2.2) as [number, number, number]))
    })
    this.loadTextures()
    u.uMode.value = 0
    this.sky.top.setHex(b.sky[0]).convertSRGBToLinear()
    this.sky.hor.setHex(b.sky[1]).convertSRGBToLinear()
    ;(u.uFog.value as THREE.Color).copy(this.sky.hor)
    ;(u.uSky.value as THREE.Color).copy(this.sky.top).multiplyScalar(0.75)
    const w = k.waterMat.uniforms
    ;(w.uTop.value as THREE.Color).copy(this.sky.top)
    ;(w.uHor.value as THREE.Color).copy(this.sky.hor)
    ;(w.uDeep.value as THREE.Color).setHex(b.water[0]).convertSRGBToLinear()
    ;(w.uShal.value as THREE.Color).setHex(b.water[1]).convertSRGBToLinear()
  }

  /** Each slot's texture: the one picked in the Test tab, else the biome's own. */
  private loadTextures(): void {
    const k = this.kit
    const b = k.BIOMES.find((x) => x.id === (LAB_BIOME[this.biome] ?? 0)) ?? k.BIOMES[0]
    b.slots.forEach((s, i) => {
      const id = this.settings.textures[i] ?? s.t
      k.setLayer(i, id).then(() => this.onChange?.(), (e) => console.warn('[CourseGround]', e))
    })
  }

  /** The whole surround (hole + scenery) as one turf mesh, water and blade masks. */
  build(h: HoleView): void {
    this.clearMeshes()
    this.hole = h
    this.setBiome(h.biome)
    const k = this.kit
    const S = h.surround
    const W = S.width
    const H = S.height
    const surf = S.surface
    const el = S.elevation
    this.W = W
    this.H = H
    // Surface masks: one channel per slot, softened so edges blend.
    const A = new Uint8Array(W * H * 4)
    const Bm = new Uint8Array(W * H * 4)
    const C = new Uint8Array(W * H * 4)
    for (let i = 0; i < W * H; i++) {
      const s = k.SURF2SLOT[surf[i]] ?? 9
      const arr = s < 4 ? A : s < 8 ? Bm : C
      arr[i * 4 + (s % 4)] = 255
    }
    for (const [arr, n] of [[A, 4], [Bm, 4], [C, 3]] as const) for (let c = 0; c < n; c++) k.blur(arr, W, H, c)
    const tex = (d: Uint8Array<ArrayBuffer>): THREE.DataTexture => {
      const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat)
      t.magFilter = t.minFilter = THREE.LinearFilter
      t.needsUpdate = true
      return t
    }
    const u = k.groundMat.uniforms
    for (const key of ['uMA', 'uMB', 'uMC']) (u[key].value as THREE.Texture | null)?.dispose()
    u.uMA.value = tex(A)
    u.uMB.value = tex(Bm)
    u.uMC.value = tex(C)
    k.waterMat.uniforms.uMC.value = u.uMC.value
    ;(u.uGrid.value as THREE.Vector2).set(W, H)
    // One mowing direction for the whole hole (tee to green), so the stripes never bend or leave a
    // seam at a dogleg (Brendan, Dec 11 2026). The tee box is cut square to its own line.
    const P = h.path
    const heading = (a: { x: number; y: number }, b: { x: number; y: number }, out: THREE.Vector2): void => {
      const l = Math.hypot(b.x - a.x, b.y - a.y) || 1
      out.set((b.x - a.x) / l, (b.y - a.y) / l)
    }
    heading(P[0], P[P.length - 1], u.uMow.value as THREE.Vector2)
    heading(P[0], P[1], u.uTeeDir.value as THREE.Vector2)
    // Ground height in yards, bunkers and lake beds carved down.
    const bun = k.softField(surf, W, H, 7, 1)
    const wat = k.softField(surf, W, H, WATER, 2)
    const elev = new Float32Array(W * H)
    for (let i = 0; i < W * H; i++) elev[i] = el[i] / 3 - this.settings.bunkerDepth * Math.min(1, bun[i] * 1.6) - this.settings.waterDepth * Math.min(1, wat[i] * 1.3)
    this.elev = elev
    const bu = k.bladeMat.uniforms
    ;(bu.uElev.value as THREE.Texture | null)?.dispose()
    const et = new THREE.DataTexture(elev, W, H, THREE.RedFormat, THREE.FloatType)
    et.needsUpdate = true
    bu.uElev.value = et
    // Terrain mesh.
    const st = this.tier.step
    const nx = Math.floor((W - 1) / st) + 1
    const nz = Math.floor((H - 1) / st) + 1
    const pos = new Float32Array(nx * nz * 3)
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const v = (j * nx + i) * 3
        pos[v] = i * st
        pos[v + 1] = elev[j * st * W + i * st]
        pos[v + 2] = j * st
      }
    const idx = new Uint32Array((nx - 1) * (nz - 1) * 6)
    let q = 0
    for (let j = 0; j < nz - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i
        idx[q++] = a
        idx[q++] = a + nx
        idx[q++] = a + 1
        idx[q++] = a + 1
        idx[q++] = a + nx
        idx[q++] = a + nx + 1
      }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setIndex(new THREE.BufferAttribute(idx, 1))
    g.computeVertexNormals()
    this.group.add(new THREE.Mesh(g, k.groundMat))
    // Water: row runs of water cells (plus a margin so it meets the banks), one quad per run.
    const wp: number[] = []
    const isW = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < W && y < H && surf[y * W + x] === WATER
    const ws = 2
    const near = (x: number, y: number): boolean => {
      for (let dy = -1; dy <= ws; dy++) for (let dx = -1; dx <= ws; dx++) if (isW(x + dx, y + dy)) return true
      return false
    }
    for (let y = 0; y < H; y += ws) {
      let x = 0
      while (x < W) {
        if (!near(x, y)) {
          x += ws
          continue
        }
        const lvl = k.waterLevel(x, y, W, H, surf, el)
        let x1 = x + ws
        while (x1 < W && near(x1, y) && Math.abs(k.waterLevel(x1, y, W, H, surf, el) - lvl) <= 0.05) x1 += ws
        wp.push(x, lvl, y, x, lvl, y + ws, x1, lvl, y, x1, lvl, y, x, lvl, y + ws, x1, lvl, y + ws)
        x = x1
      }
    }
    if (wp.length) {
      const wg = new THREE.BufferGeometry()
      wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3))
      const wm = new THREE.Mesh(wg, k.waterMat)
      wm.renderOrder = 2
      this.group.add(wm)
    }
    if (this.blades) this.group.add(this.blades)
  }

  private buildBlades(density: number, radius: number): void {
    const cell = 1 / Math.sqrt(density)
    const R = Math.ceil(radius / cell)
    const lat: number[] = []
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) if (i * i + j * j <= R * R) lat.push(i, j)
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -0.55, 0.55, 0, 0.55, 0.55, 0, 0, 1, 0], 3))
    g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4])
    g.setAttribute('aLat', new THREE.InstancedBufferAttribute(new Float32Array(lat), 2))
    g.instanceCount = lat.length / 2
    const u = this.kit.bladeMat.uniforms
    u.uCell.value = cell
    u.uRad.value = radius
    this.blades = new THREE.Mesh(g, this.kit.bladeMat)
    this.blades.frustumCulled = false
  }

  /** Blades follow the camera; time drives wind and water (still between redraws). */
  update(cam: THREE.Vector3, seconds: number): void {
    ;(this.kit.bladeMat.uniforms.uCam.value as THREE.Vector2).set(cam.x, cam.z)
    this.kit.groundMat.uniforms.uTime.value = seconds
  }

  /** Carved ground height in yards at surround x, z (bilinear). */
  groundY(x: number, z: number): number {
    const e = this.elev
    if (!e) return 0
    const W = this.W
    x = Math.max(0, Math.min(W - 1.001, x))
    z = Math.max(0, Math.min(this.H - 1.001, z))
    const i = Math.floor(x)
    const j = Math.floor(z)
    const fx = x - i
    const fz = z - j
    const a = e[j * W + i]
    const b = e[j * W + i + 1]
    const c = e[(j + 1) * W + i]
    const d = e[(j + 1) * W + i + 1]
    return (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz
  }

  private clearMeshes(): void {
    for (const o of [...this.group.children]) {
      this.group.remove(o)
      if (o !== this.blades) (o as THREE.Mesh).geometry?.dispose()
    }
  }

  dispose(): void {
    this.clearMeshes()
    this.blades?.geometry.dispose()
    const k = this.kit
    for (const key of ['uMA', 'uMB', 'uMC']) (k.groundMat.uniforms[key].value as THREE.Texture | null)?.dispose()
    ;(k.bladeMat.uniforms.uElev.value as THREE.Texture | null)?.dispose()
    k.albTex.dispose()
    k.nrmTex.dispose()
    k.groundMat.dispose()
    k.waterMat.dispose()
    k.bladeMat.dispose()
  }
}
