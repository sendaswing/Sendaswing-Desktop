/* Types for the generated ground kit (tools/sim-labs/build-kits.mjs): the lab code is untyped. */
/* eslint-disable @typescript-eslint/no-explicit-any */
import type * as THREE from 'three'
export interface GroundSlot { t: string; c: string; r: number; h: number; d: number }
export interface GroundKit {
  SLOTS: [string, string, number][]
  NS: number
  SURF2SLOT: number[]
  APP: number[][]
  BIOMES: { key: string; id: number; name: string; sky: [number, number]; water: [number, number]; slots: GroundSlot[] }[]
  oldSlots(b: any): GroundSlot[]
  SUN: THREE.Vector3
  albTex: THREE.DataArrayTexture
  nrmTex: THREE.DataArrayTexture
  setLayer(i: number, id: string): Promise<void>
  groundMat: THREE.ShaderMaterial
  waterMat: THREE.ShaderMaterial
  bladeMat: THREE.ShaderMaterial
  blur(src: Uint8Array, W: number, H: number, ch: number): void
  softField(surf: Uint8Array, W: number, H: number, want: number, r: number): Float32Array
  waterLevel(x: number, y: number, W: number, H: number, surf: Uint8Array, el: Float32Array): number
}
export function createGroundKit(AL: number, NL: number, TEX: string): GroundKit
