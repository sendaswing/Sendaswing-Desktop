/**
 * Which detail level a tree gets, by how tall it looks on screen (Dec 13 2026, Brendan: borrow from
 * ProcThreeTree). Going back up a level needs the tree to look a little taller than it did when it
 * dropped, so a tree near a limit doesn't flicker between two builds. Medium and up; Low and Potato keep
 * plain distances. Which trees may have real detail at all is still the front-row rule in courseArt.ts.
 *
 * Adapted from ProcThreeTree (https://github.com/SamG-Coder/ProcThreeTree), src/lod.js selectTreeLOD.
 * Copyright (c) 2026 SamG-Coder and contributors, MIT licence, full text in THIRD_PARTY_NOTICES.md.
 * Changed here: straight-line distance instead of depth, so turning the camera never changes a tree.
 */

/** How much taller (share) a tree has to look to go back up a level. */
export const HYSTERESIS = 0.08

/** Height on screen, percent of the view's height. `focal` = camera.projectionMatrix.elements[5]. */
export function screenPercent(height: number, distance: number, focal: number): number {
  return (height * 50 * focal) / Math.max(0.0001, distance)
}

/** Level 0 = most detail. `limits` fall from level to level; `previous` = the level it has now. */
export function pickLevel(limits: readonly number[], percent: number, previous: number): number {
  let i = Math.min(previous, limits.length)
  while (i < limits.length && percent < limits[i]) i++
  while (i > 0 && percent >= limits[i - 1] * (1 + HYSTERESIS)) i--
  return i
}
