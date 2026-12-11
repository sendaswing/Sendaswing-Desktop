/**
 * The procedural hole generator (HoleGenerator.cs + HoleGenerator5.cs), generations 1–5, plus
 * Sendaswing's generation 6 (layout apart from conditions, more doglegs, real trees: see trees.ts).
 *
 * Hole grammar: pick a par and a yardage for the biome, lay out the line of play (straight,
 * one dogleg or two), paint the terrain grid around it (rough corridor → trees / native →
 * fairway → water → fringe → bunkers → green → tee), then build the ground.
 *
 * Same seed + same options = the same hole, every time. The order of random draws is the
 * engine's; don't reorder them (checks.ts compares every hole with the recorded Birdies holes).
 */
import { getBiome, yardsFor } from './biomes'
import type { Biome, Range } from './biomes'
import { cellFirmness, defaultConditions, rollConditions } from './conditions'
import { add, distance, distanceToPolyline, dot, fromAngle, headingAt, pathLength, pointAlong, projectOnPath, rightOf, scale, sub } from './geometry'
import type { Vec2 } from './geometry'
import * as Gen3 from './gen3'
import { greenHeight, makeGreenShape } from './green'
import { resolvedGeneration } from './hole'
import type { Hole, HoleOptions } from './hole'
import { clamp, jsRound, lerp, sign, smoothstep } from './jsmath'
import { field, hashSeed, noise1 } from './noise'
import { Rng } from './rng'
import { DEG, Fairway2, blobValue, chance, ellipseRadius, forBlobCells, forBoxCells, intRange, lobesValue, pushClear, rangeOf, between, signOf } from './shapes'
import { SURFACE_INFO, TerrainGrid, elevationAt, slopeAt } from './terrain'
import { placeTrees } from './trees'
import { FAIRWAY_STYLE_NAMES, Fairway6, IslandRole, islandLayout6, islandSmooth, cornerBunkers, hairpinCorner, inPlayFeatures, layoutSegments6, sideLake } from './gen6'
import { DEFAULT_TUNING } from './tuning'
import {
  BiomeId, Blob, Bunker, BunkerKind, CourseAmount, CourseLength, CourseSetup, CourseTerrain, CLEAN_GENERATION, HoleArchetype, PondPlacement, Stakes, Surface,
  WaterKind, adjust, isDesignGeneration, waterFeature,
} from './types'
import type { DesignSettings, Dogleg, HoleConditions, PlacedTree, PlayFeature, WaterFeature } from './types'

export function generateHole(seed: number, options: HoleOptions): Hole {
  seed = seed >>> 0
  let biome: Biome = getBiome(options.biome)
  const par = options.par
  const rng = new Rng(seed)
  const generation = resolvedGeneration(options)
  const design = options.design
  if (generation < 1 || generation > CLEAN_GENERATION) throw new Error(`Unsupported hole generator ${generation}.`)
  if (isDesignGeneration(generation) !== (design !== null) || (design !== null && (options.biome !== design.biome || design.generation !== generation)))
    throw new Error('Generations 5 and 6 require matching course design settings.')
  const v2 = generation >= 2
  const rng2 = new Rng(hashSeed(seed, 4242))
  const v3 = generation >= 3
  const rng3 = new Rng(hashSeed(seed, 4343))
  const v4 = generation >= 4
  const rng4 = new Rng(hashSeed(seed, 4444))
  // Generation 6: the layout never reads the day's conditions.
  const v6 = generation >= CLEAN_GENERATION
  const rng6 = new Rng(hashSeed(seed, 4646))
  const tuning = options.tuning ?? DEFAULT_TUNING
  let arch = v3 ? options.archetype : HoleArchetype.Standard
  const island = v3 && options.island && par === 3 && !options.safe
  if (island) arch = HoleArchetype.Island
  if (v3) biome = Gen3.biomeFor(biome, par, arch, options.safe)
  const notes: string[] = []
  if (design !== null) applyDesignProfile(biome, design)

  // 1. Line of play
  const yards = jsRound(rangeOf(rng, yardsFor(biome, par)))
  const lay = v6 ? layoutSegments6(rng6, biome, par, yards, tuning) : { ...layoutSegments(rng, biome, par, yards), hairpin: false }
  const { segments, turns } = lay

  let heading = -90 * DEG + (rng.next() * 2 - 1) * 6 * DEG
  const teeDirection = fromAngle(heading)
  const rawPath: Vec2[] = [{ x: 0, y: 0 }]
  const doglegs: Dogleg[] = []
  let walked = 0
  for (let i = 0; i < segments.length; i++) {
    const len = segments[i]
    rawPath.push(add(rawPath[i], fromAngle(heading, len)))
    walked += len
    if (i < turns.length) {
      heading += turns[i] * DEG
      doglegs.push({ at: jsRound(walked), turn: jsRound(turns[i]) })
    }
  }

  // 2. Widths and the green
  const fairwayWidth = rangeOf(rng, biome.fairwayWidth)
  const hw = fairwayWidth / 2
  const roughW = rangeOf(rng, biome.roughWidth)
  const outerW = rangeOf(rng, biome.outerBand)
  const fairwayStart = par === 3 ? Infinity : rangeOf(rng, biome.fairwayStart)
  let greenR = rangeOf(rng, biome.greenRadius)
  const parThreeApron = par === 3 && chance(rng, 0.55)
  let fw2: Fairway2 | null = null
  if (v2) {
    greenR *= between(rng2, 1.08, 1.28)
    fw2 = v6 ? new Fairway6(rng2, biome, seed, rng6, tuning, par, yards) : new Fairway2(rng2, biome, seed)
  }
  // Generation 6: green size × tuning.greenSize (1 = as designed, no extra draws).
  if (v6 && (tuning.greenSize ?? 1) !== 1) greenR *= Math.min(1.6, Math.max(0.6, tuning.greenSize))
  if (v3) {
    if (arch === HoleArchetype.ShortStrategic || (par === 3 && yards < 150)) greenR *= 0.88
    if (biome.id === BiomeId.Mountain && par !== 3) fw2!.forceWide(Math.min(Gen3.teeLanding(rng3), yards - 130), between(rng3, 66, 80))
  }

  // 3. Fit a grid around the hole
  let margin = Math.ceil(Math.max(hw + roughW + outerW + 12, greenR + 40))
  if (v2) margin = Math.ceil(Math.max(fw2!.maxHalf + 20 + roughW + outerW + 12, greenR * 2.1 + 40))
  const minX = Math.min(...rawPath.map((p) => p.x)) - margin
  const minY = Math.min(...rawPath.map((p) => p.y)) - margin
  const width = Math.ceil(Math.max(...rawPath.map((p) => p.x)) + margin - minX)
  const height = Math.ceil(Math.max(...rawPath.map((p) => p.y)) + margin - minY)
  const path = rawPath.map((p) => ({ x: p.x - minX, y: p.y - minY }))
  const tee = path[0]
  const greenCenter = path[path.length - 1]
  const finalHeading = headingAt(path, yards)

  const green = new Blob({ center: greenCenter })
  green.ra = greenR * between(rng, 0.9, 1.15)
  green.rb = greenR * between(rng, 0.85, 1.1)
  green.angle = Math.atan2(finalHeading.y, finalHeading.x)
  green.wobble = 0.12
  green.seed = hashSeed(seed, 1)
  const lobes: Blob[] = [green]
  if (v2) {
    green.wobble = 0.08
    const stretch = between(rng2, 0.75, 1.45)
    green.ra *= Math.sqrt(stretch)
    green.rb /= Math.sqrt(stretch)
    lobes.push(...makeGreenLobes(rng2, green, seed))
  }
  const longApproach = (par === 3 && yards >= 190) || (par === 4 && yards >= 440)
  if (v3 && !island && longApproach) {
    green.ra *= 1.12
    for (const l of lobes.slice(1)) l.center = add(green.center, scale(sub(l.center, green.center), 1.08))
  }
  let islandShape: string | null = null
  if (island) {
    lobes.length = 0
    lobes.push(green)
    islandShape = Gen3.islandGreen(rng3, green, lobes, seed)
    notes.push(`island green (${islandShape})`)
  }
  if (design !== null && !island) buildApproachGreen(seed, options.greenFamily, yards, green, lobes, notes)
  const greenV = (p: Vec2): number => (v2 ? lobesValue(lobes, p, 0) : blobValue(green, p))

  // 4. Features
  const obSide = chance(rng, biome.obChance) ? signOf(rng) : 0
  const bunkers: Bunker[] = []
  const sandRng = design === null ? rng : new Rng(hashSeed(seed, 5208))
  const waterRng = design === null ? rng : new Rng(hashSeed(seed, 5209))
  const rockRng = design === null ? rng2 : new Rng(hashSeed(seed, 5210))
  bunkers.push(...placeGreensideBunkers(sandRng, biome, green, finalHeading, seed))
  bunkers.push(...placeFairwayBunkers(sandRng, biome, par, path, yards, hw, doglegs, seed))
  const water = placeWater(waterRng, biome, par, path, yards, hw, green, finalHeading, fairwayStart, obSide, seed)
  let rocks: Blob[] = []
  if (v2) {
    for (const b of bunkers) if (b.kind === BunkerKind.Greenside) pushClear(lobes, green.center, b, Math.min(b.ra, b.rb))
    for (const w of water)
      if (w.kind === WaterKind.Pond && w.placement === PondPlacement.Greenside) pushClear(lobes, green.center, w.blob!, Math.min(w.blob!.ra, w.blob!.rb) * 0.9)
    water.push(...placeMoreWater(design === null ? rng2 : waterRng, biome, par, path, yards, fw2!, lobes, green, finalHeading, fairwayStart, obSide, seed))
    rocks = placeRocks(rockRng, biome, par, path, yards, fw2!, fairwayStart, greenR, seed)
    if (v4) {
      rocks = shapeRocks(rng4, rocks, seed, 610, false)
      shapePonds(rng4, water)
    }
  }
  const g3 = v3 ? new Gen3.Features() : null
  if (v3) {
    Gen3.compose(
      {
        rng: rng3, biome, par, yards, path, tee, teeDirection, green, lobes, forward: finalHeading, fairwayStart, fairway: fw2,
        archetype: arch, island, seed, obSide, profile: v6 ? null : options.conditions, longApproach, safe: options.safe, notes,
      },
      bunkers, water, rocks, g3!,
    )
  }

  let internalBunker: Bunker | null = null
  const islandPlan = design?.biome === BiomeId.Islands && v6 ? islandLayout6(seed, par, yards, path, green, design.water, tuning) : null
  if (islandPlan !== null) {
    // Nothing touches the edge of the map (Brendan, Dec 10): scattered islands that would run off
    // it are left out (the tee, landing and green islands sit on the line of play, well inside).
    const pad = 4
    for (let k = islandPlan.blobs.length - 1; k >= 0; k--) {
      const role = islandPlan.roles[k]
      if (role !== IslandRole.Side && role !== IslandRole.Islet) continue
      const b = islandPlan.blobs[k]
      const r = Math.max(b.ra, b.rb) * (1 + b.wobble) + pad
      if (b.center.x - r < 0 || b.center.y - r < 0 || b.center.x + r > width || b.center.y + r > height) {
        islandPlan.blobs.splice(k, 1)
        islandPlan.roles.splice(k, 1)
      }
    }
  }
  const islands = design?.biome === BiomeId.Islands ? (islandPlan?.blobs ?? islandTargets(seed, par, yards, path, green, design.water)) : null
  // Generation 6 islands blend where lobes meet (a smooth minimum), so joins are rounded, not creased.
  const islandField = (p: Vec2): number => (islandPlan !== null ? islandSmooth(islandPlan.blobs, p) : Math.min(...islands!.map((t) => blobValue(t, p))))
  if (islandPlan) {
    if (islandPlan.link !== 'carry') notes.push(islandPlan.link === 'linked' ? 'islands link the tee to the fairway' : 'short carry off the tee')
    if (islandPlan.shortcut) notes.push('par 5 choice: big safe island or a shortcut island by the green')
  }
  if (design !== null) {
    if (design.water === CourseAmount.None || islands !== null) water.length = 0
    if (design.sand === CourseAmount.None) bunkers.length = 0
    if (design.biome === BiomeId.Desert && !options.safe) {
      const rockRandom = new Rng(hashSeed(seed, 5207))
      for (let k = 0; k < 5; k++) {
        const at = yards * (0.28 + k * 0.13)
        const side = rightOf(headingAt(path, at))
        const center = add(pointAlong(path, at), scale(side, signOf(rockRandom) * rangeOf(rockRandom, { min: 36, max: 54 })))
        const ra = between(rockRandom, 4, 9)
        const rb = between(rockRandom, 2, 5)
        const angle = rockRandom.next() * Math.PI
        const rock = new Blob({ center, ra, rb, angle, seed: hashSeed(seed, 5400 + k), wobble: 0.22, detail: 3 })
        if (water.every((w) => w.kind === WaterKind.Pond && blobValue(w.blob!, rock.center) > 1.6)) rocks.push(rock)
      }
    }
    if (islands !== null) {
      Gen3.removeAll(bunkers, (b) => islands.every((t) => blobValue(t, b.center) > 0.55))
      Gen3.removeAll(rocks, (r) => islands.every((t) => blobValue(t, r.center) > 0.55))
    }
    if (options.interiorSandRoll && !options.safe && !island && design.sand !== CourseAmount.None) {
      internalBunker = interiorSand(seed, green)
      if (internalBunker !== null) bunkers.push(internalBunker)
    }
  }

  // Generation 6 extras (after the design menu's own changes, so None still means none).
  const clearings: Blob[] = []
  const groves: Blob[] = []
  const marshRings: Blob[] = []
  const features: PlayFeature[] = []
  const featureTrees: PlacedTree[] = []
  if (v6 && !options.safe && fw2 !== null && design !== null) {
    const noSand = design.sand === CourseAmount.None
    const waterOk = design.water !== CourseAmount.None && islands === null
    if (par !== 3 && !noSand) bunkers.push(...cornerBunkers(rng6, path, fw2, arch, seed, tuning, lay.hairpin))
    if (lay.hairpin) {
      const corner = hairpinCorner(new Rng(hashSeed(seed, 6550)), path, fw2, seed, tuning, noSand ? false : !waterOk, waterOk)
      if (!(noSand && corner.water.length === 0)) {
        water.push(...corner.water)
        bunkers.push(...corner.bunkers)
        clearings.push(...corner.clearings)
        features.push(...corner.features)
      }
      notes.push(`near-90° dogleg (${corner.water.length > 0 ? 'water' : 'sand'} in the corner)`)
    }
    if (!island && islands === null) {
      const lake = sideLake(new Rng(hashSeed(seed, 6551)), biome, design, par, yards, path, fw2, roughW, obSide, seed, tuning)
      water.push(...lake.water)
      if (lake.feature) {
        features.push(lake.feature)
        notes.push('lake along the hole')
      }
    }
    const extra = inPlayFeatures(new Rng(hashSeed(seed, 6552)), biome, design, par, yards, path, fw2, fairwayStart, green, lobes, seed, tuning)
    featureTrees.push(...extra.trees)
    groves.push(...extra.groves)
    rocks.push(...extra.rocks)
    if (waterOk) {
      water.push(...extra.water)
      marshRings.push(...extra.marshRings)
    }
    for (const f of extra.features) if (f.kind !== 'swamp' || waterOk) features.push(f)
    if (fw2 instanceof Fairway6) notes.push(FAIRWAY_STYLE_NAMES[fw2.style] + ' fairway')
  }
  // Island holes: features stand on (or at the edge of) an island, never out in the water.
  if (v6 && islands !== null) {
    const onIsland = (c: Vec2, k = 0.9): boolean => islandField(c) <= k
    Gen3.removeAll(bunkers, (b) => !onIsland(b.center, 0.95))
    Gen3.removeAll(rocks, (r) => !onIsland(r.center))
    Gen3.removeAll(groves, (g) => !onIsland(g.center, 0.8))
    Gen3.removeAll(featureTrees, (t) => !onIsland(t.center, 0.85))
    Gen3.removeAll(features, (f) => !onIsland(f.center, f.kind === 'grove' ? 0.8 : 0.9))
  }
  const inAny = (list: readonly Blob[], p: Vec2): boolean => {
    for (const b of list) if (blobValue(b, p) <= 1) return true
    return false
  }

  // 5. Paint the surfaces
  const grid = new TerrainGrid(width, height, 1)
  const edgeNoise = field(hashSeed(seed, 10), 14, 3)
  const treeNoise = field(hashSeed(seed, 11), 22, 3)
  const smoothEdge = field(hashSeed(seed, 13), 42, 2)
  const palmNoise = field(hashSeed(seed, 6720), 9, 2)
  const beachNoise = field(hashSeed(seed, 6721), 34, 2)
  const sandNoise = field(hashSeed(seed, 6722), 16, 2)
  const widthSeed = hashSeed(seed, 12)
  const treeThreshold = 0.3 - biome.treeDensity * 0.6
  const right0 = rightOf(teeDirection)
  const along = new Float32Array(width * height)
  const waterId = new Int8Array(width * height).fill(-1)
  const S = grid.surface

  for (let cy = 0; cy < height; cy++) {
    for (let cx = 0; cx < width; cx++) {
      const i = cy * width + cx
      const p = { x: cx + 0.5, y: cy + 0.5 }
      const proj = projectOnPath(path, p)
      const s = proj.along
      let d = proj.distance
      along[i] = s
      let e = edgeNoise(p.x, p.y) * 3.5
      let eF = e

      let hwS = hw * (1 + 0.15 * noise1(s / 70, widthSeed))
      if (v2) {
        if (par !== 3) hwS = fw2!.halfWidth(s)
        const drift = par === 3 ? 0 : fw2!.drift(s) * (1 - smoothstep(yards - 90, yards - greenR, s))
        d = Math.abs(proj.distance * proj.side - drift)
        eF = smoothEdge(p.x, p.y) * 2.2
        e *= 0.7
      }
      hwS = lerp(hwS, Math.max(greenR * 0.75, 9), smoothstep(yards - 70, yards - greenR, s))
      const corridor = (fw2 instanceof Fairway6 && par !== 3 ? Math.max(hwS, fw2.corridorHalf(s)) : hwS) + roughW

      let surface: number
      if (d <= corridor + e * 1.3) surface = Surface.Rough
      else {
        const isTree = treeNoise(p.x, p.y) > treeThreshold - (d > corridor + outerW ? 0.15 * biome.treeDensity : 0)
        surface = isTree ? Surface.Trees : Surface.DeepRough
        if (obSide !== 0 && proj.side === obSide && d > corridor + outerW * 0.6 + e) surface = Surface.OutOfBounds
      }

      if (par !== 3 && s >= fairwayStart + e * 2 && d + eF <= hwS) surface = Surface.Fairway
      if (parThreeApron && s >= yards - greenR - 22 && d + eF * 0.5 <= greenR * 0.8) surface = Surface.Fairway
      if (g3 !== null && g3.apron > 0 && s >= yards - greenR - g3.apron && s <= yards && d + eF * 0.5 <= Math.max(greenR * 0.85, 9)) surface = Surface.Fairway

      if (design?.trees === CourseAmount.None && surface === Surface.Trees) surface = Surface.DeepRough
      if (design !== null && par !== 3 && islands === null && s >= fairwayStart) {
        const landing = Math.min(250, yards - 120)
        const emphasis = Math.max(0, 1 - Math.abs(s - landing) / 46)
        const flank = proj.side === ((seed & 1) === 0 ? 1 : -1) ? 1 : -1
        if (surface === Surface.Rough && flank > 0 && d <= hwS + emphasis * 8) surface = Surface.Fairway
        if (surface === Surface.Fairway && flank < 0 && d > hwS - emphasis * 4) surface = Surface.Rough
      }
      if (v6) {
        if (clearings.length > 0 && (surface === Surface.Trees || surface === Surface.DeepRough) && inAny(clearings, p)) surface = Surface.Rough
        if (groves.length > 0 && (surface === Surface.Rough || surface === Surface.DeepRough) && inAny(groves, p)) surface = Surface.Trees
        if (marshRings.length > 0 && surface !== Surface.Fairway && inAny(marshRings, p)) surface = Surface.DeepRough
      }
      if (islands !== null && (islandPlan !== null ? islandField(p) > 1 : islands.every((t) => blobValue(t, p) > 1))) {
        surface = Surface.Water
        waterId[i] = 0
      } else if (islands !== null && islandPlan !== null) {
        // Generation 6: every island is a whole target, not a strip of the hole cut off by the
        // water. Landing islands are fairway with a rough border; the tee and green islands keep
        // rough round the tee box and the green; islets are rough. Beaches on part of the shore,
        // palm clumps on the island edges (never by the tee).
        let k = 0
        let bv = Infinity
        islands.forEach((t, j) => {
          const v = blobValue(t, p)
          if (v < bv) {
            bv = v
            k = j
          }
        })
        bv = islandField(p)
        const role = islandPlan.roles[k]
        const landing = role === IslandRole.Landing || role === IslandRole.Shortcut || role === IslandRole.Side
        surface = landing && bv <= ISLAND_FAIRWAY ? Surface.Fairway : Surface.Rough
        const byTee = distance(p, tee) < 26
        const palms = palmNoise(p.x, p.y)
        if (!byTee && tuning.palmAmount > 0) {
          if (role === IslandRole.Islet && bv <= 0.8 && palms > 0.35 - tuning.palmAmount) surface = Surface.Trees
          else if (!landing || bv > ISLAND_FAIRWAY + 0.04) {
            if (bv > 0.74 && bv < 0.9 && palms > 1.05 - tuning.palmAmount) surface = Surface.Trees
          }
        }
        if (!byTee && bv > 0.88 && beachNoise(p.x, p.y) > 0.6 - tuning.beachAmount * 1.2) surface = Surface.Bunker
        // Sandy waste areas in the rough (never on the fairway, the tee or round the green).
        const nearGreen = distance(p, greenCenter) < greenR + 12
        if (!byTee && !nearGreen && surface === Surface.Rough && sandNoise(p.x, p.y) > 1.05 - tuning.sandyAreas * 0.9) surface = Surface.Bunker
      }
      S[i] = surface
    }
  }

  // Stamp features over the base, each only inside its own bounding box.
  for (let k = 0; k < water.length; k++) {
    const w = water[k]
    const id = k
    if (w.kind === WaterKind.Pond) {
      const b = w.blob!
      forBlobCells(grid, b, 1, (i, p) => {
        if (blobValue(b, p) <= 1) {
          S[i] = Surface.Water
          waterId[i] = id
        }
      })
      continue
    }
    const line = w.line!
    for (let j = 0; j < line.length - 1; j++) {
      const seg = [line[j], line[j + 1]]
      const pad = w.width / 2 + 2
      forBoxCells(
        grid,
        Math.min(seg[0].x, seg[1].x) - pad, Math.min(seg[0].y, seg[1].y) - pad, Math.max(seg[0].x, seg[1].x) + pad, Math.max(seg[0].y, seg[1].y) + pad,
        (i, p) => {
          if (distanceToPolyline(seg, p) <= w.width / 2 + edgeNoise(p.x, p.y) * 0.9) {
            S[i] = Surface.Water
            waterId[i] = id
          }
        },
      )
    }
  }
  if (islands !== null) water.push(waterFeature({ kind: WaterKind.Pond, stakes: Stakes.Red, placement: PondPlacement.Lateral }))
  for (const r of rocks)
    forBlobCells(grid, r, 1, (i, p) => {
      if (blobValue(r, p) <= 1 && S[i] !== Surface.Water) S[i] = Surface.Rock
    })
  if (g3 !== null && islands === null) Gen3.paintPatches(grid, g3)
  const fringeEdge = 1 + 2.2 / greenR
  if (v2) {
    for (const lobe of lobes)
      forBlobCells(grid, lobe, 1 + 2.6 / Math.min(lobe.ra, lobe.rb), (i, p) => {
        if (lobesValue(lobes, p, 2.6) <= 1) S[i] = Surface.Fringe
      })
  } else
    forBlobCells(grid, green, fringeEdge, (i, p) => {
      if (blobValue(green, p) <= fringeEdge) S[i] = Surface.Fringe
    })
  for (const b of bunkers)
    forBlobCells(grid, b, 1, (i, p) => {
      if (blobValue(b, p) <= 1 && (islands === null || S[i] !== Surface.Water)) S[i] = Surface.Bunker
    })
  for (const lobe of lobes)
    forBlobCells(grid, lobe, 1, (i, p) => {
      if (greenV(p) <= 1 && (internalBunker === null || blobValue(internalBunker, p) > 1)) S[i] = Surface.Green
    })
  forBoxCells(grid, tee.x - 8, tee.y - 8, tee.x + 8, tee.y + 8, (i, p) => {
    const rel = sub(p, tee)
    if (Math.abs(dot(rel, teeDirection)) <= 6 && Math.abs(dot(rel, right0)) <= 4.5) S[i] = Surface.Tee
  })
  if (g3 !== null) {
    Gen3.clearTeeTrees(grid, tee, teeDirection)
    let shore = Gen3.shoreRocks(rng3, grid, biome, path, tee, island, seed)
    if (v4) shore = shapeRocks(rng4, shore, seed, 680, true)
    for (const r of shore)
      forBlobCells(grid, r, 1, (i, p) => {
        const su = S[i]
        if (blobValue(r, p) <= 1 && (su === Surface.Rough || su === Surface.DeepRough || su === Surface.Trees)) S[i] = Surface.Rock
      })
    rocks.push(...shore)
    g3.shoreRocks = shore.length
  }

  // 6. Build the ground
  const relief = field(hashSeed(seed, 20), biome.reliefScale, 4)
  const trend = rangeOf(rng, biome.teeToGreen)
  let padHeight = rangeOf(rng, biome.greenPad)
  const land = v3 ? new Gen3.Landform(seed, biome, par, yards, path, fw2, options.safe, terrainScale(design)) : null
  const baseAt = (p: Vec2, s: number): number =>
    land === null
      ? trend * clamp(s / yards, 0, 1) + relief(p.x, p.y) * biome.reliefFeet
      : trend * clamp(s / yards, 0, 1) + land.at(p, s, relief(p.x, p.y) * biome.reliefFeet)
  if (g3 !== null && arch === HoleArchetype.Elevated) padHeight += between(rng3, 5, 9)
  let basin = NaN
  if (island) basin = Gen3.basinLevel(lobes, green, (p) => baseAt(p, projectOnPath(path, p).along))

  let greenBase = island ? basin : baseAt(greenCenter, yards)
  if (islands !== null) greenBase = 1.5 + greenBase * 0.32
  // Generation 6 island tees sit up high to see the islands from the player view.
  const teeBase = baseAt(tee, 0) + 1.5 + (islandPlan !== null ? tuning.islandTeeLift : 0)
  const greenShape = makeGreenShape(rng, biome, greenCenter, green.angle, green.ra, green.rb, greenBase + padHeight, seed)
  if (v2) greenShape.crownCap = 1.0
  if (v3) Gen3.shapeGreen(rng3, greenShape, biome, arch)

  for (let cy = 0; cy < height; cy++) {
    for (let cx = 0; cx < width; cx++) {
      const i = cy * width + cx
      const p = { x: cx + 0.5, y: cy + 0.5 }
      let elev = baseAt(p, along[i])
      if (island) elev = lerp(elev, basin, Gen3.basinWeight(lobes, p))
      if (islands !== null) {
        let edge = Infinity
        if (islandPlan !== null) edge = islandField(p)
        else for (const t of islands) edge = Math.min(edge, blobValue(t, p))
        const plateau = 1.5 + elev * 0.32
        elev = lerp(plateau, -2, smoothstep(0.84, 1.14, edge))
      }

      const gv = greenV(p)
      if (gv < 1.8) elev = lerp(elev, greenHeight(greenShape, p), 1 - smoothstep(1, 1.7, gv))
      if (g3 !== null) elev -= Gen3.hollows(g3, p, gv)

      const rel = sub(p, tee)
      const tv = Math.max(Math.abs(dot(rel, teeDirection)) / 6, Math.abs(dot(rel, right0)) / 4.5)
      if (!v3 && tv < 1.8) elev = lerp(elev, teeBase, 1 - smoothstep(1, 1.8, tv))

      for (const b of bunkers) {
        const bv = blobValue(b, p)
        if (bv < 1.15) elev -= b.depth * (1 - smoothstep(0.6, 1.15, bv))
      }
      for (const r of rocks) {
        const rv = blobValue(r, p)
        if (rv < 1.3) elev += Math.min(r.ra, r.rb) * 1.2 * (1 - smoothstep(0.2, 1.3, rv))
      }
      if (v3 && tv < 3.2) elev = lerp(elev, teeBase, 1 - smoothstep(1.08, 3.2, tv))
      grid.elevation[i] = elev
    }
  }
  if (v3) Gen3.mergeWater(grid, water, waterId, notes)
  else flattenWater(grid, water, waterId)
  for (let i = 0; i < waterId.length; i++) if (S[i] === Surface.Water) grid.feature[i] = waterId[i]

  // 7. Firmness
  const firmness = rangeOf(rng, biome.firmness)
  const profile = v6 ? defaultConditions(biome.id) : v3 ? (options.conditions ?? rollConditions(seed, biome.id)) : null
  for (let i = 0; i < S.length; i++) grid.firmness[i] = profile !== null ? cellFirmness(profile, S[i] as Surface) : firmness * SURFACE_INFO[S[i]].firmness

  // 8. Pin and conditions
  let pinReach = Math.max(green.ra, green.rb) * 1.3
  for (const lobe of lobes) pinReach = Math.max(pinReach, distance(lobe.center, green.center) + Math.max(lobe.ra, lobe.rb) * 1.2)
  let pin = choosePin(rng, grid, green, pinReach)
  let pinCandidates: Vec2[] | null = null
  if (v3) {
    pinCandidates = Gen3.pinCandidates(rng3, grid, lobes, green, pinReach, island || islands !== null ? 9 : 0)
    if (pinCandidates.length > 0) pin = pinCandidates[rng3.int(0, pinCandidates.length - 1)]
  }
  if (design !== null && !v6 && design.pins !== CourseSetup.Default && pinCandidates!.length > 0) {
    const dir = design.pins === CourseSetup.Low ? 1 : -1
    let best = pinCandidates![0]
    let bestKey = distance(best, greenCenter) * dir
    for (const p of pinCandidates!) {
      const key = distance(p, greenCenter) * dir
      if (key < bestKey) {
        bestKey = key
        best = p
      }
    }
    pin = best
  }
  const conditions: HoleConditions = {
    grassHeightMm: 12, roughHeightMm: 50, moisture: 0.25, stimp: 0, windMph: 0, windFromDeg: 0, firmness: 0, grainDeg: null, fairwaySpeed: 1, spinGrip: 1, profile: null,
  }
  conditions.stimp = jsRound(rangeOf(rng, biome.stimp) * 2) / 2
  conditions.windMph = jsRound(rangeOf(rng, biome.windMph))
  conditions.windFromDeg = rng.int(0, 359)
  if (design !== null) {
    conditions.windMph = Math.max(0, conditions.windMph + adjust(design.wind, 5))
    conditions.grassHeightMm += adjust(design.grass, 5)
    conditions.roughHeightMm += adjust(design.rough, 18)
    conditions.moisture += adjust(design.moisture, 0.2)
  }
  conditions.firmness = jsRound(firmness * 100) / 100
  conditions.grainDeg = biome.grain ? rng.int(0, 359) : null
  if (profile !== null) {
    conditions.profile = profile
    conditions.stimp = profile.stimp
    conditions.firmness = jsRound((profile.fairwayFirmness / 0.9) * 100) / 100
    conditions.fairwaySpeed = profile.fairwaySpeed
    conditions.spinGrip = profile.spinGrip
  }

  const trees = v6 && !options.noTrees ? placeTrees(seed, biome.id, grid, design!.trees, tuning.treeSpacing, featureTrees) : null

  return {
    seed,
    biome: biome.id,
    par,
    number: options.number === 0 ? 1 : options.number,
    name: '',
    yards: jsRound(pathLength(path)),
    path,
    doglegs,
    tee,
    teeDirection,
    green,
    greenLobes: lobes,
    greenFamily: options.greenFamily,
    interiorSandRoll: options.interiorSandRoll,
    rocks,
    generation,
    greenShape,
    pin,
    fairwayWidth: jsRound(fairwayWidth),
    fairwayStart,
    bunkers,
    water,
    obSide,
    conditions,
    elevationChange: jsRound((elevationAt(grid, pin) - elevationAt(grid, tee)) * 10) / 10,
    grid,
    archetype: arch,
    island,
    islandShape,
    pinCandidates: pinCandidates ?? [pin],
    collections: g3?.collections ?? [],
    shoreRocks: g3?.shoreRocks ?? 0,
    fallback: options.safe,
    notes,
    // With noTrees the feature trees wait here until plantTrees() stands the woods around them.
    placedTrees: trees?.trees ?? featureTrees,
    treeHeights: trees?.cells ?? null,
    fairwayStyle: fw2 instanceof Fairway6 ? FAIRWAY_STYLE_NAMES[fw2.style] : '',
    features,
  }
}

/** Generation 6: plant the trees on a hole made with noTrees (the same trees generateHole would plant). */
export function plantTrees(hole: Hole, design: DesignSettings, tuning = DEFAULT_TUNING): void {
  const trees = placeTrees(hole.seed, hole.biome, hole.grid, design.trees, tuning.treeSpacing, hole.placedTrees.filter((t) => t.feature))
  hole.placedTrees = trees.trees
  hole.treeHeights = trees.cells
}

// ------------------------------------------------------------------ layout pieces

function layoutSegments(rng: Rng, biome: Biome, par: number, yards: number): { segments: number[]; turns: number[] } {
  const angle = (): number => rangeOf(rng, biome.doglegAngle)
  const segments: number[] = []
  const turns: number[] = []
  if (par === 3) {
    segments.push(yards)
    return { segments, turns }
  }
  if (par === 4) {
    if (!chance(rng, biome.doglegPar4)) {
      segments.push(yards)
      return { segments, turns }
    }
    const first = clamp(between(rng, 225, 275), yards * 0.5, yards - 110)
    segments.push(first, yards - first)
    turns.push(signOf(rng) * angle())
    return { segments, turns }
  }
  if (!chance(rng, biome.doglegPar5)) {
    segments.push(yards)
    return { segments, turns }
  }
  if (yards >= 520 && chance(rng, biome.doglegPar5Second)) {
    const s1 = between(rng, 235, 270)
    let s2 = between(rng, 190, 235)
    let s3 = yards - s1 - s2
    if (s3 < 70) {
      s2 -= 70 - s3
      s3 = 70
    }
    const t1 = signOf(rng) * angle()
    const t2 = (chance(rng, 0.55) ? sign(t1) : -sign(t1)) * angle()
    segments.push(s1, s2, s3)
    turns.push(t1, t2)
    return { segments, turns }
  }
  const one = chance(rng, 0.5) ? between(rng, 240, 275) : yards - between(rng, 130, 190)
  segments.push(one, yards - one)
  turns.push(signOf(rng) * angle())
  return { segments, turns }
}

function placeGreensideBunkers(rng: Rng, biome: Biome, green: Blob, forward: Vec2, seed: number): Bunker[] {
  const slots = [
    { phi: -45, w: 3 },
    { phi: 45, w: 3 },
    { phi: -95, w: 2 },
    { phi: 95, w: 2 },
    { phi: 0, w: 0.7 },
    { phi: 160, w: 0.6 },
    { phi: -160, w: 0.6 },
  ]
  const count = intRange(rng, biome.greensideBunkers)
  const right = rightOf(forward)
  const output: Bunker[] = []
  for (let n = 0; n < count && slots.length > 0; n++) {
    let total = 0
    for (const x of slots) total += x.w
    let r = rng.next() * total
    let k = 0
    while (k < slots.length - 1) {
      r -= slots[k].w
      if (!(r > 0)) break
      k++
    }
    const slot = slots[k]
    slots.splice(k, 1)
    const phi = (slot.phi + (rng.next() * 2 - 1) * 12) * DEG
    const dir = add(scale(forward, -Math.cos(phi)), scale(right, Math.sin(phi)))
    const fromAxis = Math.atan2(dot(dir, rightOf(fromAngle(green.angle))), dot(dir, fromAngle(green.angle)))
    const br = rangeOf(rng, biome.bunkerRadius)
    const dist = ellipseRadius(green.ra, green.rb, fromAxis) + br * 0.55 + 1.5
    const bunker = new Bunker({ kind: BunkerKind.Greenside, center: add(green.center, scale(dir, dist)) })
    bunker.ra = br * between(rng, 1.2, 1.8)
    bunker.rb = br
    bunker.angle = Math.atan2(dir.y, dir.x) + Math.PI / 2
    bunker.wobble = 0.22
    bunker.seed = hashSeed(seed, 100 + n)
    bunker.depth = between(rng, 2.5, 4)
    output.push(bunker)
  }
  return output
}

function placeFairwayBunkers(rng: Rng, biome: Biome, par: number, path: Vec2[], yards: number, hw: number, doglegs: Dogleg[], seed: number): Bunker[] {
  const output: Bunker[] = []
  if (par === 3) return output
  const zones: number[] = []
  const first = between(rng, 230, 275)
  if (first < yards - 110) zones.push(first)
  if (par === 5) {
    const second = between(rng, 440, 500)
    if (second < yards - 90) zones.push(second)
  }
  if (biome.potBunkers) zones.push(yards - between(rng, 70, 110))
  if (zones.length === 0) return output

  const count = intRange(rng, biome.fairwayBunkers)
  for (let n = 0; n < count; n++) {
    const s = zones[n % zones.length] + (rng.next() * 2 - 1) * 15
    const nearIndex = doglegs.findIndex((d) => Math.abs(d.at - s) < 60)
    const side = nearIndex >= 0 && chance(rng, 0.7) ? sign(doglegs[nearIndex].turn) : signOf(rng)
    const br = rangeOf(rng, biome.bunkerRadius)
    const pot = biome.potBunkers && chance(rng, 0.6)
    const offset = pot ? (rng.next() * 2 - 1) * hw * 0.7 : side * (hw + br * between(rng, -0.2, 0.5))
    const h = headingAt(path, s)
    const bunker = new Bunker({ kind: pot ? BunkerKind.Pot : BunkerKind.Fairway, center: add(pointAlong(path, s), scale(rightOf(h), offset)) })
    bunker.ra = pot ? br : br * between(rng, 1.4, 2.2)
    bunker.rb = br
    bunker.angle = Math.atan2(h.y, h.x)
    bunker.wobble = pot ? 0.08 : 0.2
    bunker.seed = hashSeed(seed, 200 + n)
    bunker.depth = pot ? 4 : between(rng, 2, 3)
    output.push(bunker)
  }
  return output
}

const WaterStyle = { Lateral: 0, Greenside: 1, Creek: 2 } as const

function placeWater(rng: Rng, biome: Biome, par: number, path: Vec2[], yards: number, hw: number, green: Blob, forward: Vec2, fairwayStart: number, obSide: number, seed: number): WaterFeature[] {
  const output: WaterFeature[] = []
  if (!chance(rng, biome.waterChance)) return output
  const features = chance(rng, biome.waterChance * 0.4) ? 2 : 1

  for (let n = 0; n < features; n++) {
    const wLateral = biome.waterLateral
    let wGreenside = biome.waterGreenside
    let wCreek = biome.waterCreek
    if (par === 3) wGreenside *= 2
    if (par === 5) wCreek *= 1.5
    if (output.some((w) => w.kind === WaterKind.Creek)) wCreek = 0
    const style = pickWeighted(rng, wLateral, wGreenside, wCreek)
    const side = obSide !== 0 ? -obSide : signOf(rng)
    const blobSeed = hashSeed(seed, 300 + n)

    if (style === WaterStyle.Creek) {
      let at: number
      if (par === 3) at = between(rng, yards * 0.35, yards * 0.6)
      else if (par === 4) at = chance(rng, 0.5) ? yards - between(rng, 55, 100) : between(rng, fairwayStart - 50, fairwayStart - 15)
      else at = clamp(between(rng, 315, 395), 200, yards - 100)
      const center = pointAlong(path, at)
      const h = headingAt(path, at)
      const across = fromAngle(Math.atan2(h.y, h.x) + Math.PI / 2 + (rng.next() * 2 - 1) * 25 * DEG)
      const line: Vec2[] = []
      for (let k = -260; k <= 260; k += 12) line.push(add(add(center, scale(across, k)), scale(h, noise1(k / 40.0, blobSeed) * 10)))
      output.push(waterFeature({ kind: WaterKind.Creek, at: jsRound(at), line, width: between(rng, 4, 7), stakes: Stakes.Yellow }))
      continue
    }

    if (style === WaterStyle.Greenside) {
      const phi = side * between(rng, 35, 100) * DEG
      const right = rightOf(forward)
      const dir = add(scale(forward, -Math.cos(phi)), scale(right, Math.sin(phi)))
      const radius = between(rng, 12, 22)
      const dist = Math.max(green.ra, green.rb) + radius * 0.75 + 3
      output.push(
        waterFeature({
          kind: WaterKind.Pond, placement: PondPlacement.Greenside, side,
          blob: new Blob({ center: add(green.center, scale(dir, dist)), ra: radius * 1.4, rb: radius, angle: Math.atan2(dir.y, dir.x) + Math.PI / 2, wobble: 0.18, seed: blobSeed }),
          stakes: Stakes.Red,
        }),
      )
      continue
    }

    const lo = par === 3 ? yards * 0.4 : Math.min(fairwayStart + 40, yards - 150)
    const atL = between(rng, lo, yards - 70)
    const hL = headingAt(path, atL)
    const rL = between(rng, 16, 30)
    const halfWidth = par === 3 ? Math.max(green.ra, green.rb) : hw
    const blob = new Blob({ center: add(pointAlong(path, atL), scale(rightOf(hL), side * (halfWidth + rL * between(rng, 0.55, 0.9)))) })
    blob.ra = rL * between(rng, 1.6, 2.6)
    blob.rb = rL
    blob.angle = Math.atan2(hL.y, hL.x)
    blob.wobble = 0.18
    blob.seed = blobSeed
    output.push(waterFeature({ kind: WaterKind.Pond, placement: PondPlacement.Lateral, side, blob, stakes: Stakes.Red }))
  }
  return output
}

function pickWeighted(rng: Rng, lateral: number, greenside: number, creek: number): number {
  const total = lateral + greenside + creek
  let r = rng.next() * total
  r -= lateral
  if (r <= 0) return WaterStyle.Lateral
  r -= greenside
  if (r <= 0) return WaterStyle.Greenside
  return WaterStyle.Creek
}

/** Ponds sit flat, just below the lowest ground they cover. Creeks are cut 2.5 ft in (before generation 3). */
function flattenWater(grid: TerrainGrid, water: WaterFeature[], waterId: Int8Array): void {
  if (water.length === 0) return
  const byFeature: number[][] = water.map(() => [])
  for (let i = 0; i < waterId.length; i++) if (waterId[i] >= 0 && grid.surface[i] === Surface.Water) byFeature[waterId[i]].push(i)
  for (let k = 0; k < water.length; k++) {
    const cells = byFeature[k]
    if (cells.length === 0) continue
    if (water[k].kind === WaterKind.Pond) {
      let level = Infinity
      for (const i of cells) level = Math.min(level, grid.elevation[i])
      for (const i of cells) grid.elevation[i] = level - 0.8
    } else for (const i of cells) grid.elevation[i] = grid.elevation[i] - 2.5
  }
}

/** A pin at least 4 yards from the green's edge on ground no steeper than 3%. */
function choosePin(rng: Rng, grid: TerrainGrid, green: Blob, pinReach: number): Vec2 {
  const candidates: Vec2[] = []
  const reach = Math.ceil(pinReach)
  const isGreen = (x: number, y: number): boolean => {
    const cx = Math.floor(x)
    const cy = Math.floor(y)
    if (cx < 0 || cy < 0 || cx >= grid.width || cy >= grid.height) return false
    return grid.surface[cy * grid.width + cx] === Surface.Green
  }
  for (let y = Math.floor(green.center.y - reach); y <= green.center.y + reach; y++)
    for (let x = Math.floor(green.center.x - reach); x <= green.center.x + reach; x++) {
      const p = { x: x + 0.5, y: y + 0.5 }
      if (!isGreen(p.x, p.y)) continue
      let clear = true
      for (let a = 0; a < 12 && clear; a++) {
        const o = fromAngle((a / 12.0) * Math.PI * 2, 4)
        clear = isGreen(p.x + o.x, p.y + o.y)
      }
      if (clear && slopeAt(grid, p).percent <= 3) candidates.push(p)
    }
  if (candidates.length === 0) return green.center
  const far = candidates.filter((c) => distance(c, green.center) > Math.min(green.ra, green.rb) * 0.35)
  const pool = far.length > 0 ? far : candidates
  return pool[rng.int(0, pool.length - 1)]
}

// ------------------------------------------------------------------ generation 2

function makeGreenLobes(rng: Rng, green: Blob, seed: number): Blob[] {
  const output: Blob[] = []
  const roll = rng.next()
  const count = roll < 0.12 ? 0 : roll < 0.55 ? 1 : roll < 0.88 ? 2 : 3
  const mean = (green.ra + green.rb) / 2
  let lastTheta = 0
  for (let k = 0; k < count; k++) {
    let theta: number
    let tries = 0
    do {
      theta = (rng.next() < 0.5 ? -1 : 1) * between(rng, 25, 125) * DEG
      tries++
    } while (k > 0 && Math.abs(theta - lastTheta) < 50 * DEG && tries < 6)
    lastTheta = theta
    const r = mean * between(rng, 0.42, 0.66)
    const reach = ellipseRadius(green.ra, green.rb, theta) * between(rng, 0.6, 0.9)
    const a = green.angle + theta
    const center = add(green.center, fromAngle(a, reach))
    const ra = r * between(rng, 1.0, 1.5)
    const angle = a + between(rng, -0.4, 0.4)
    output.push(new Blob({ center, ra, rb: r, angle, wobble: 0.08, seed: hashSeed(seed, 60 + k) }))
  }
  return output
}

function placeMoreWater(
  rng: Rng, biome: Biome, par: number, path: Vec2[], yards: number, fw: Fairway2, lobes: Blob[], green: Blob, forward: Vec2, fairwayStart: number, obSide: number, seed: number,
): WaterFeature[] {
  const output: WaterFeature[] = []
  const chanceOf = biome.id === BiomeId.Tropical ? 0.85 : biome.id === BiomeId.Parkland ? 0.5 : 0.35
  if (rng.next() >= chanceOf) return output
  const count = rng.next() < (biome.id === BiomeId.Tropical ? 0.45 : 0.15) ? 2 : 1
  let hasFront = false
  for (let n = 0; n < count; n++) {
    const blobSeed = hashSeed(seed, 340 + n)
    const pick = rng.next()
    const side = obSide !== 0 ? -obSide : rng.next() < 0.5 ? -1 : 1

    if (!hasFront && (par === 3 ? pick < 0.6 : par === 5 && pick < 0.3)) {
      hasFront = true
      const at = par === 3 ? between(rng, yards * 0.45, yards * 0.7) : yards - between(rng, 95, 140)
      const h = headingAt(path, at)
      const acrossR = between(rng, 22, 40)
      const alongR = between(rng, 9, 15)
      const center = add(pointAlong(path, at), scale(rightOf(h), between(rng, -0.35, 0.35) * acrossR))
      const angle = Math.atan2(h.y, h.x) + Math.PI / 2 + between(rng, -0.3, 0.3)
      const blob = new Blob({ center, ra: acrossR, rb: alongR, angle, wobble: 0.2, seed: blobSeed })
      if (lobesValue(lobes, blob.center, 0) < 1 + (alongR + 8) / Math.min(green.ra, green.rb)) continue
      if (at < 70) continue
      output.push(waterFeature({ kind: WaterKind.Pond, placement: PondPlacement.Front, side: 0, blob, stakes: Stakes.Red }))
      continue
    }

    if (pick < 0.75) {
      const lo = par === 3 ? yards * 0.3 : Math.min(fairwayStart + 20, yards - 160)
      const at = between(rng, lo, yards - 60)
      const h = headingAt(path, at)
      const r = between(rng, 16, 32)
      const half = par === 3 ? Math.max(green.ra, green.rb) : fw.halfWidth(at)
      const center = add(pointAlong(path, at), scale(rightOf(h), side * (half + fw.drift(at) * side + r * between(rng, 0.35, 0.85))))
      const ra = r * between(rng, 1.8, 3.4)
      const angle = Math.atan2(h.y, h.x) + between(rng, -0.25, 0.25)
      output.push(waterFeature({ kind: WaterKind.Pond, placement: PondPlacement.Lateral, side, blob: new Blob({ center, ra, rb: r, angle, wobble: 0.22, seed: blobSeed }), stakes: Stakes.Red }))
      continue
    }

    const phi = side * between(rng, 60, 160) * DEG
    const right = rightOf(forward)
    const dir = add(scale(forward, -Math.cos(phi)), scale(right, Math.sin(phi)))
    const r = between(rng, 10, 20)
    const blob = new Blob({ center: add(green.center, scale(dir, Math.max(green.ra, green.rb) + r)), ra: r * 1.5, rb: r, angle: Math.atan2(dir.y, dir.x) + Math.PI / 2, wobble: 0.2, seed: blobSeed })
    pushClear(lobes, green.center, blob, r * 0.95)
    output.push(waterFeature({ kind: WaterKind.Pond, placement: PondPlacement.Greenside, side, blob, stakes: Stakes.Red }))
  }
  return output
}

/** Generation 4 boulders: own size and craggier outline, sometimes a ridge or a knuckle. */
function shapeRocks(rng: Rng, rocks: Blob[], seed: number, salt: number, shore: boolean): Blob[] {
  const output: Blob[] = []
  const maxA = shore ? 3.6 : 6.5
  const maxB = shore ? 2.4 : 4.2
  for (let n = 0; n < rocks.length; n++) {
    const b = rocks[n]
    const size = (b.ra + b.rb) * 0.5 * between(rng, 0.8, 1.35)
    b.ra = Math.min(maxA, Math.max(0.9, size * between(rng, 0.95, 2.1)))
    b.rb = Math.min(maxB, Math.max(0.7, size * between(rng, 0.6, 1.1)))
    b.angle = rng.next() * Math.PI
    b.wobble = 0.3
    b.detail = between(rng, 2.2, 3.2)
    output.push(b)
    if (shore) continue
    const form = rng.next()
    const axis = fromAngle(b.angle)
    const side = rightOf(axis)
    if (form < 0.35) {
      const extra = rng.next() < 0.55 ? 1 : 2
      const dir = rng.next() < 0.5 ? -1 : 1
      let prev = b
      for (let k = 0; k < extra; k++) {
        const rb = Math.max(0.6, prev.rb * between(rng, 0.6, 0.9))
        const ra = Math.min(maxA, rb * between(rng, 1.0, 1.7))
        const c = add(add(prev.center, scale(axis, dir * (prev.ra * 0.7 + ra * 0.55))), scale(side, between(rng, -0.35, 0.35) * prev.rb))
        const angle = b.angle + between(rng, -0.45, 0.45)
        const detail = between(rng, 2.2, 3.2)
        const next = new Blob({ center: c, ra, rb, angle, wobble: 0.3, detail, seed: hashSeed(seed, salt + n * 4 + k) })
        output.push(next)
        prev = next
      }
    } else if (form < 0.55) {
      const rb = Math.max(0.6, b.rb * between(rng, 0.45, 0.75))
      const s = rng.next() < 0.5 ? -1 : 1
      const c = add(add(b.center, scale(side, s * (b.rb * 0.75 + rb * 0.5))), scale(axis, between(rng, -0.5, 0.5) * b.ra))
      const ra = rb * between(rng, 1.0, 1.5)
      const angle = rng.next() * Math.PI
      const detail = between(rng, 2.2, 3.2)
      output.push(new Blob({ center: c, ra, rb, angle, wobble: 0.3, detail, seed: hashSeed(seed, salt + n * 4 + 3) }))
    }
  }
  return output
}

/** Generation 4 ponds: each gets its own length, width and size around generation 3's. */
function shapePonds(rng: Rng, water: WaterFeature[]): void {
  for (const w of water) {
    if (w.kind !== WaterKind.Pond || w.blob === null) continue
    const s = between(rng, 0.9, 1.12)
    w.blob.ra = Math.max(4, w.blob.ra * s * between(rng, 0.85, 1.2))
    w.blob.rb = Math.max(4, w.blob.rb * s * between(rng, 0.85, 1.2))
    w.blob.angle += between(rng, -0.15, 0.15)
  }
}

function placeRocks(rng: Rng, biome: Biome, par: number, path: Vec2[], yards: number, fw: Fairway2, fairwayStart: number, greenR: number, seed: number): Blob[] {
  const output: Blob[] = []
  const count =
    biome.id === BiomeId.Mountain ? rng.int(2, 6) : biome.id === BiomeId.Parkland ? rng.int(0, 3) : biome.id === BiomeId.Plains ? rng.int(1, 3) : rng.int(0, 2)
  const lo = par === 3 ? 40 : Math.max(60, fairwayStart - 30)
  const hi = yards - greenR - 30
  if (hi <= lo) return output
  for (let n = 0; n < count; n++) {
    const s = between(rng, lo, hi)
    const h = headingAt(path, s)
    const half = fw.halfWidth(s)
    const off = rng.next() < 0.6 ? between(rng, -0.75, 0.75) * half : (rng.next() < 0.5 ? -1 : 1) * half * between(rng, 0.9, 1.5)
    const r = 1.1 + 2.6 * Math.pow(rng.next(), 1.6)
    const c = add(pointAlong(path, s), scale(rightOf(h), off + fw.drift(s)))
    const ra = r * between(rng, 1.0, 1.6)
    const angle = rng.next() * Math.PI
    output.push(new Blob({ center: c, ra, rb: r, angle, wobble: 0.25, seed: hashSeed(seed, 400 + n) }))
    if (rng.next() < 0.45) {
      const r2 = r * between(rng, 0.4, 0.7)
      const c2 = add(c, fromAngle(rng.next() * Math.PI * 2, r + r2 * 0.9))
      const angle2 = rng.next() * Math.PI
      output.push(new Blob({ center: c2, ra: r2 * 1.2, rb: r2, angle: angle2, wobble: 0.25, seed: hashSeed(seed, 450 + n) }))
    }
  }
  return output
}

// ------------------------------------------------------------------ generation 5 (design menu)

function terrainScale(design: DesignSettings | null): number {
  if (design === null) return 1
  return design.terrain === CourseTerrain.Gentle ? 0.55 : design.terrain === CourseTerrain.Rolling ? 1.1 : design.terrain === CourseTerrain.Dramatic ? 1.45 : 1
}

function applyDesignProfile(biome: Biome, design: DesignSettings): void {
  const adjustAmount = (value: number, amount: CourseAmount): number =>
    amount === CourseAmount.None ? 0 : value * (amount === CourseAmount.Less ? 0.5 : amount === CourseAmount.More ? 1.5 : 1)
  const scaleRange = (range: Range, k: number): Range => ({ min: range.min * k, max: range.max * k })
  const selectLength = (range: Range): Range => {
    const middle = (range.min + range.max) / 2
    return design.length === CourseLength.Shorter ? { min: range.min, max: middle } : design.length === CourseLength.Longer ? { min: middle, max: range.max } : range
  }
  biome.yardsPar3 = selectLength(biome.yardsPar3)
  biome.yardsPar4 = selectLength(biome.yardsPar4)
  biome.yardsPar5 = selectLength(biome.yardsPar5)
  const relief = terrainScale(design)
  biome.reliefFeet *= relief
  biome.teeToGreen = scaleRange(biome.teeToGreen, relief)
  biome.waterChance = Math.min(1, adjustAmount(biome.waterChance, design.water))
  biome.treeDensity = Math.min(1, adjustAmount(biome.treeDensity, design.trees))
  const sand = adjustAmount(1, design.sand)
  biome.greensideBunkers = scaleRange(biome.greensideBunkers, sand)
  biome.fairwayBunkers = scaleRange(biome.fairwayBunkers, sand)
}

const GREEN_RATIOS = [0.66, 1.55, 1.28, 0.95, 1.2, 0.85]
export const GREEN_FAMILY_NAMES = ['broad', 'deep', 'diagonal', 'kidney', 'pear', 'lobed']

function buildApproachGreen(seed: number, family: number, yards: number, green: Blob, lobes: Blob[], notes: string[]): void {
  const rng = new Rng(hashSeed(seed, 5201))
  if (family < 0) family = hashSeed(seed, 5202) % 6
  let radius = Math.sqrt(green.ra * green.rb) * between(rng, 0.86, 1.16)
  if (yards > 190) radius = Math.max(12, radius)
  green.ra = radius * Math.sqrt(GREEN_RATIOS[family])
  green.rb = radius / Math.sqrt(GREEN_RATIOS[family])
  green.angle += family === 2 ? signOf(rng) * 0.65 : between(rng, -0.2, 0.2)
  green.wobble = family === 5 ? 0.15 : 0.07
  lobes.length = 1
  if (family >= 3) {
    const direction = green.angle + (family === 3 ? 1.1 : family === 4 ? 0.3 : 2.1) * signOf(rng)
    lobes.push(new Blob({ center: add(green.center, fromAngle(direction, radius * 0.64)), ra: radius * 0.72, rb: radius * 0.57, angle: direction, wobble: 0.12, seed: hashSeed(seed, 5203) }))
  }
  notes.push(GREEN_FAMILY_NAMES[family] + ' green')
}

function interiorSand(seed: number, green: Blob): Bunker | null {
  if (Math.min(green.ra, green.rb) < 16) return null
  return new Bunker({
    kind: BunkerKind.Greenside, center: add(green.center, fromAngle(green.angle + Math.PI / 2, green.rb * 0.5)),
    ra: 2.4, rb: 1.7, angle: green.angle, wobble: 0.12, depth: 1.4, seed: hashSeed(seed, 5205),
  })
}

/** Generation 6 landing islands: fairway inside this much of the island, rough round the edge. */
const ISLAND_FAIRWAY = 0.72

function islandTargets(seed: number, par: number, yards: number, path: Vec2[], green: Blob, water: CourseAmount): Blob[] {
  const rng = new Rng(hashSeed(seed, 5206))
  const targets: Blob[] = []
  const widthScale = water === CourseAmount.More ? 0.94 : water === CourseAmount.Less ? 1.1 : 1
  const addTarget = (alongS: number, len: number, w: number): void => {
    const direction = headingAt(path, alongS)
    targets.push(new Blob({ center: pointAlong(path, alongS), ra: len, rb: w * widthScale, angle: Math.atan2(direction.y, direction.x), wobble: 0.06, seed: hashSeed(seed, 5300 + targets.length) }))
  }
  addTarget(0, 29, 24)
  if (par === 3) {
    if (yards > 185) addTarget(yards - 82, 29, 24)
  } else {
    const first = Math.min(240, yards - 110)
    const firstStart = first - between(rng, 98, 110)
    const firstEnd = Math.min(yards - 65, first + between(rng, 66, 75))
    addTarget((firstStart + firstEnd) / 2, (firstEnd - firstStart) / 2, between(rng, 42, 51))
    if (yards - first > 218) {
      const secondStart = firstEnd + 19
      const secondEnd = Math.min(yards - 64, first + between(rng, 191, 211))
      addTarget((secondStart + secondEnd) / 2, (secondEnd - secondStart) / 2, between(rng, 35, 44))
    }
  }
  const len = Math.max(green.ra * 1.4 + 8, between(rng, 32, 44))
  const w = Math.max(green.rb * 1.4 + 8, between(rng, 28, 39))
  addTarget(yards, len, w)
  return targets
}


