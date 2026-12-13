/**
 * Generation 6 checks (run by checks.ts): conditions never move the layout, SAS2 codes round-trip,
 * every hole passes the bot, trees keep their punch-out room, the tree shapes stop a ball, and the
 * round 2 pieces work (tuning, the near-90° dogleg, in-play features, screen-fill scenery).
 */
import { designCode, layoutKey, makeDesign, parseDesignCode, planCourse } from './design'
import { holeFingerprint } from './identity'
import { firstTreeHit, groundZ } from './obstacles'
import { PUNCH_BASE, PUNCH_EDGE, PUNCH_GAP } from './trees'
import { BiomeId, CLEAN_GENERATION, CourseMode, CourseSetup, DESIGN_GENERATION, Surface } from './types'
import type { Hole } from './hole'
import { buildSurround } from './surround'
import { DEFAULT_TUNING } from './tuning'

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
    if (biome === BiomeId.Parkland || biome === BiomeId.Islands) {
      // The Sim makes the hole on screen first and the rest in the background: the order must not matter.
      const jumbled = planCourse(d)
      const back = [7, 2, 4, 0].map((i) => [i, holeFingerprint(jumbled.make(i).hole)] as const)
      const inOrder = planCourse(d)
      for (const [i, print] of [...back].sort((p, q) => p[0] - q[0])) check(holeFingerprint(inOrder.make(i).hole) === print, `${code} hole ${i + 1}: the same whatever order the holes are made in`)
    }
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
      // Feature trees stand in the rough or on the fairway, with room to punch under unless solid.
      if (t.feature) {
        if ((t.base ?? 0) < PUNCH_BASE && t.radius > (t.trunk ?? 0)) bad++
        continue
      }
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

  // Round 2 (Dec 2026): tuning, fairway styles, the hairpin, features, screen-fill scenery.
  {
    const d = makeDesign({ seed: 0x6a11ce, biome: BiomeId.Parkland, mode: CourseMode.Normal, count: 9 })
    const plain = planCourse(d).make(1).hole
    const same = planCourse(d, { ...DEFAULT_TUNING }).make(1).hole
    check(holeFingerprint(plain) === holeFingerprint(same), 'default tuning passed in = no tuning')
    const other = planCourse(d, { ...DEFAULT_TUNING, styleClassic: 0, styleLanding: 0, styleTarget: 1, styleWide: 0 }).make(1).hole
    check(other.fairwayStyle === 'target fairways' || other.par === 3, 'tuning reaches the generator (all target fairways)')
    // A hairpin on every par 4/5 that is long enough: every one turns 78–92° and still passes the bot.
    const sharp = planCourse(makeDesign({ seed: 0x90de, biome: BiomeId.Parkland, mode: CourseMode.Normal, count: 9 }), { ...DEFAULT_TUNING, hairpinChance: 1 })
    let hairpins = 0
    for (let i = 0; i < 9; i++) {
      const r = sharp.make(i)
      check(r.validation.ok, `hairpin course hole ${i + 1} passes the bot`)
      if (r.hole.notes.some((n) => n.startsWith('near-90'))) {
        hairpins++
        const t = Math.abs(r.hole.doglegs[0]?.turn ?? 0)
        check(t >= 78 && t <= 92, `hairpin hole ${i + 1} turns ${t}°`)
        check(r.hole.features.some((f) => f.kind === 'hairpinWater' || f.kind === 'hairpinSand'), `hairpin hole ${i + 1} has its risk-reward corner`)
      }
    }
    check(hairpins > 0, 'hairpin tuning makes near-90° doglegs')
    // Features: feature trees stand where they were put (rough or fairway) and are in the tree list.
    const busy = planCourse(d, { ...DEFAULT_TUNING, featuresPerHole: 3 })
    let feats = 0
    for (let i = 0; i < 4; i++) {
      const h = busy.make(i).hole
      feats += h.features.length
      for (const f of h.features.filter((x) => x.kind === 'bigTree'))
        check(h.placedTrees.some((t) => t.feature && Math.hypot(t.center.x - f.center.x, t.center.y - f.center.y) < 0.01), 'a feature tree is planted')
    }
    check(feats > 0, 'busy tuning makes in-play features')
    // Scenery fills the screen shape and leaves the hole alone.
    const before = holeFingerprint(plain)
    const sur = buildSurround(plain, d, 16 / 9)
    check(Math.abs(sur.width / sur.height - 16 / 9) < 0.01 && sur.height === plain.grid.height, 'scenery widens the hole to 16:9 at the same height')
    check(holeFingerprint(plain) === before, 'scenery does not touch the hole')
    let sameCells = true
    for (let y = 0; y < plain.grid.height && sameCells; y += 7)
      for (let x = 0; x < plain.grid.width; x += 7)
        if (sur.surface[(y + sur.hole.y) * sur.width + x + sur.hole.x] !== plain.grid.surface[y * plain.grid.width + x]) sameCells = false
    check(sameCells, 'the hole sits unchanged in the middle of the scenery')
    check(buildSurround(plain, d, 16 / 9).trees.length === sur.trees.length, 'same hole, same scenery')
  }
  // Islands (Dec 10, Brendan): every landing island is a whole fairway with a rough border, and
  // features stand on the islands, never out in the water.
  {
    const isl = planCourse(makeDesign({ seed: 0x15a0, biome: BiomeId.Islands, mode: CourseMode.Normal, count: 9 }), { ...DEFAULT_TUNING, featuresPerHole: 2 })
    let wet = 0
    let landings = 0
    for (let i = 0; i < 9; i++) {
      const r = isl.make(i)
      const g = r.hole.grid
      const at = (p: { x: number; y: number }): number => g.surface[Math.floor(p.y) * g.width + Math.floor(p.x)]
      check(r.validation.ok, `island hole ${i + 1} passes the bot`)
      for (const t of r.hole.placedTrees) if (at(t.center) === Surface.Water) wet++
      for (const f of r.hole.features) if (at(f.center) === Surface.Water) wet++
      let edge = 0
      for (let x = 0; x < g.width; x++) for (const y of [0, g.height - 1]) if (g.surface[y * g.width + x] !== Surface.Water) edge++
      for (let y = 0; y < g.height; y++) for (const x of [0, g.width - 1]) if (g.surface[y * g.width + x] !== Surface.Water) edge++
      check(edge === 0, `island hole ${i + 1}: nothing touches the edge of the map (${edge} cells)`)
      if (r.hole.par !== 3) {
        const mid = r.hole.path[0]
        landings += at(mid) !== Surface.Water ? 0 : 1
        // The first landing island's middle (a drive's distance out) is fairway.
        const s = Math.min(240, r.hole.yards - 110) - 20
        let left = s
        let p = r.hole.path[0]
        for (let k = 0; k < r.hole.path.length - 1; k++) {
          const q = r.hole.path[k + 1]
          const l = Math.hypot(q.x - p.x, q.y - p.y)
          if (left <= l) {
            p = { x: p.x + ((q.x - p.x) * left) / l, y: p.y + ((q.y - p.y) * left) / l }
            break
          }
          left -= l
          p = q
        }
        check(at(p) === Surface.Fairway, `island hole ${i + 1}: the landing island is fairway`)
      }
    }
    check(wet === 0 && landings === 0, 'island features stand on the islands')
  }

  console.log(`generation 6: ${passed} of ${passed + failures} checks passed on ${holes.length} holes, ${trees} trees (${((Date.now() - started) / 1000).toFixed(0)} s)`)
  return failures
}
