/* Types for the generated kit (tools/sim-labs/build-kits.mjs): the lab code is untyped. */
/* eslint-disable @typescript-eslint/no-explicit-any */
export const SPECIES: Record<string, any>
export const BIOMES: Record<string, string[]>
export function rng(seed: number): () => number
export function grow(p: any, seed: number): any
export function buildBark(S: any, lod: number, wind?: boolean): import('three').BufferGeometry
export function buildLeaves(S: any, lod: number, p: any, wind?: boolean): import('three').BufferGeometry
export function recolor(L: any, hue: number, bright: number, autumn: number): void
export function patchLeaf<T>(m: T): T
/** Ultra close-up tree from the same skeleton as buildBark / buildLeaves. */
export function buildHero(S: any, p: any, seed: number): { bark: import('three').BufferGeometry; leaf: import('three').BufferGeometry }
export interface HeroUniforms { [k: string]: { value: any } }
export function heroUniforms(): HeroUniforms
export function heroMoss(kind: string, bark: string): number
export function patchHeroLeaf<T>(m: T, u: HeroUniforms): T
export function patchHeroBark<T>(m: T, u: HeroUniforms): T
export function patchUltraLeaf<T>(m: T): T
export function geom(A: any, col?: boolean): import('three').BufferGeometry
/** Wind: every swaying tree carries the same "wind" attribute (build with wind = true) and shares these. */
export function windUniforms(): HeroUniforms
export function windPatch<T>(m: T, u: HeroUniforms): T
export function windDepth(m: import('three').MeshStandardMaterial, u: HeroUniforms): import('three').MeshDepthMaterial
