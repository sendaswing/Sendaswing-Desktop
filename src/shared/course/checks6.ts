/**
 * Generation 6 checks (run by checks.ts): conditions never move the layout, SAS2 codes round-trip,
 * every hole passes the bot, trees keep their punch-out room, and the tree shapes stop a ball.
 */
import { designCode, layoutKey, makeDesign, parseDesignCode, planCourse } from './design'
import { holeFingerprint } from './identity'
import { firstTreeHit, groundZ } from './obstacles'
import { PUNCH_BASE, PUNCH_EDGE, PUNCH_GAP } from './trees'
import { BiomeId, CLEAN_GENERATION, CourseMode, CourseSetup, DESIGN_GENERATION, Surface } from './types'
import type { Hole } from './hole'

export function runGeneration6Checks(): number {
  let failures = 0
  let passed = 0
  const check = (ok: boolean, what: string): void => {
    if (ok) passed++
    else {
      failures++
      console.log('  FAIL ' + what)
    }
  }
  const started = Date.now()
  const biomes = [BiomeId.Parkland, BiomeId.Mountain, BiomeId.Plains, BiomeId.Islands, BiomeId.Desert]
  const holes: Hole[] = []
  for (const biome of biomes) {
    const d = makeDesign({ seed: 0x6a5e0000 + biome * 977, mode: biome === BiomeId.Desert ? CourseMode.Championship : CourseMode.Normal, biome, count: 9 })
    const code = designCode(d)
    check(code.startsWith('SAS2-') && designCode(parseDesignCode(code)) === code, `SAS2 code round-trips (${code})`)
    const other = makeDesign({
      ...d, conditionsSeed: 0x51de, firmness: CourseSetup.High, speed: CourseSetup.High, wind: CourseSetup.Low, pins: CourseSetup.High, grass: CourseSetup.Low,
      rough: CourseSetup.High, moisture: CourseSetup.High,
    })
    check(designCode(other) !== code && layoutKey(other) === layoutKey(d), 'other conditions = new code, same layout key')
    const a = planCourse(d)
    const b = planCourse(other)
    for (const i of [0, 4, 7]) {
      const x = a.make(i)
      const y = b.make(i)
      const gx = x.hole.grid
      const gy = y.hole.grid
      let same = gx.width === gy.width && gx.height === gy.height && x.hole.seed === y.hole.seed && x.attempts === y.attempts
      for (let j = 0; same && j < gx.length; j++) if (gx.surface[j] !== gy.surface[j] || gx.elevation[j] !== gy.elevation[j]) same = false
      same = same && JSON.stringify(x.hole.placedTrees) === JSON.stringify(y.hole.placedTrees) && JSON.stringify(x.hole.pinCandidates) === JSON.stringify(y.hole.pinCandidates)
      check(same, `${code} hole ${i + 1}: same layout under other conditions`)
      check(holeFingerprint(x.hole) !== holeFingerprint(y.hole), `${code} hole ${i + 1}: other conditions give another fingerprint`)
      check(x.validation.ok && x.hole.generation === CLEAN_GENERATION, `${code} hole ${i + 1}: passes the bot`)
      check(y.hole.conditions.stimp !== x.hole.conditions.stimp || y.hole.conditions.windMph !== x.hole.conditions.windMph, `${code} hole ${i + 1}: conditions really changed`)
      holes.push(x.hole)
    }
  }
  check(parseDesignCode('SAS1-17EF8C4E00100000000000000-39585E8B').generation === DESIGN_GENERATION, 'SAS1 codes stay generation 5')

  // Trees: inside tree areas, punch-out room at the edges.
  let trees = 0
  for (const hole of holes) {
    const g = hole.grid
    const open = (x: number, y: number): boolean => {
      if (x < 0 || y < 0 || x >= g.width || y >= g.height) return false
      const s = g.surface[y * g.width + x]
      return s !== Surface.Trees && s !== Surface.Water && s !== Surface.OutOfBounds && s !== Surface.Rock
    }
    let bad = 0
    const edge: typeof hole.placedTrees = []
    for (const t of hole.placedTrees) {
      trees++
      const cx = Math.floor(t.center.x)
      const cy = Math.floor(t.center.y)
      if (g.surface[cy * g.width + cx] !== Surface.Trees) bad++
      let near = false
      for (let dy = -PUNCH_EDGE; dy <= PUNCH_EDGE && !near; dy++) for (let dx = -PUNCH_EDGE; dx <= PUNCH_EDGE && !near; dx++) if (Math.abs(dx) + Math.abs(dy) <= PUNCH_EDGE - 1 && open(cx + dx, cy + dy)) near = true
      const solid = (t.base ?? 0) <= 0 && t.radius <= (t.trunk ?? 0)
      if (near && !solid) {
        if ((t.base ?? 0) < PUNCH_BASE) bad++
        edge.push(t)
      }
    }
    for (let i = 0; i < edge.length; i++)
      for (let j = i + 1; j < edge.length; j++)
        if (Math.hypot(edge[i].center.x - edge[j].center.x, edge[i].center.y - edge[j].center.y) < PUNCH_GAP + edge[i].trunk! + edge[j].trunk! - 1e-9) bad++
    check(bad === 0, `hole seed ${hole.seed}: ${bad} trees break the tree rules`)
  }
  check(trees > 0, 'generation 6 holes have trees')

  // Collision: a tall parkland tree with room under it.
  const parkland = holes.find((h) => h.biome === BiomeId.Parkland)!
  const tree = parkland.placedTrees.filter((t) => (t.base ?? 0) >= PUNCH_BASE).sort((p, q) => q.height - p.height)[0]
  // The tree on its own (its neighbours would get in the way of these test lines).
  const hole: Hole = { ...parkland, placedTrees: [tree] }
  const z0 = groundZ(hole, tree.center.x, tree.center.y)
  const across = (dz: number, off: number) => firstTreeHit(hole, { x: tree.center.x - 0.01, y: tree.center.y - 30 + off, z: z0 + dz }, { x: tree.center.x - 0.01, y: tree.center.y + off, z: z0 + dz })
  const lone = (h: ReturnType<typeof across>): boolean => h === null || h.tree !== tree
  check(across(1, 0)?.tree === tree && across(1, 0)?.part === 'trunk', 'a low ball into the trunk hits the trunk')
  check(across(((tree.base ?? 0) + tree.height) / 2, 0)?.tree === tree, 'a ball into the middle of the canopy hits the tree')
  check(lone(across(tree.height + 3, 0)), 'a ball over the top misses the tree')
  check(lone(across((tree.base ?? 0) * 0.6, -(tree.trunk ?? 0) - 30.6)), 'a ball short of the tree misses it')
  {
    const sx = tree.center.x + (tree.trunk ?? 0) + 0.8
    const h = firstTreeHit(hole, { x: sx, y: tree.center.y - 25, z: z0 + (tree.base ?? 0) * 0.5 }, { x: sx, y: tree.center.y + 25, z: z0 + (tree.base ?? 0) * 0.5 })
    check(h === null || h.tree !== tree, 'a punch under the canopy, beside the trunk, gets under this tree')
  }

  console.log(`generation 6: ${passed} of ${passed + failures} checks passed on ${holes.length} holes, ${trees} trees (${((Date.now() - started) / 1000).toFixed(0)} s)`)
  return failures
}
