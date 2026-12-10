/* Types for the generated kit (tools/sim-labs/build-kits.mjs): the lab code is untyped. */
/* eslint-disable @typescript-eslint/no-explicit-any */
export const SPECIES: Record<string, any>
export const BIOMES: Record<string, string[]>
export function rng(seed: number): () => number
export const MAN: { rocks: { id: string; avg: string }[]; covers: { id: string; avg: string }[] }
export function makeRock(p: any, seed: number): { g: { l0: import('three').BufferGeometry; l1: import('three').BufferGeometry; l2: import('three').BufferGeometry }; hulls: unknown[]; parts: number }
