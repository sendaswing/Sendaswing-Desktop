/**
 * Course names (Dec 10 2026, Brendan: "name a course to attach to the seed. use a random name
 * generator as placeholder, but user can edit name").
 *
 * Every layout has a default name worked out from its layout seed and biome, so a code needs no
 * room for it. A name the player types (or a re-rolled one) rides in the SAS3 code. Word lists
 * are APPEND ONLY: changing them renames every course that kept its default name.
 */
import { BiomeId } from './types'
import { Rng } from './rng'
import { hashSeed } from './noise'

const FIRST: Record<number, string[]> = {
  [BiomeId.Parkland]: ['Oak', 'Elm', 'Maple', 'Willow', 'Ash', 'Linden', 'Chestnut', 'Hawthorn', 'Birch', 'Hollow', 'Kings', 'Abbey', 'Fox', 'Heron', 'Mill', 'Briar'],
  [BiomeId.Mountain]: ['Granite', 'Eagle', 'Timber', 'Summit', 'Cedar', 'Elk', 'Aspen', 'Bear', 'Stone', 'Falcon', 'Spruce', 'Glacier', 'Hawk', 'Larch', 'Iron', 'Silver'],
  [BiomeId.Plains]: ['Prairie', 'Bison', 'Golden', 'Windy', 'Meadow', 'Harvest', 'Sage', 'Long', 'Thunder', 'Sunflower', 'Barley', 'Plover', 'Wheat', 'Lark', 'Open', 'Red'],
  [BiomeId.Tropical]: ['Palm', 'Coral', 'Mango', 'Orchid', 'Jade', 'Parrot', 'Banyan', 'Lagoon', 'Hibiscus', 'Monsoon', 'Cocoa', 'Toucan', 'Fern', 'Emerald', 'Pearl', 'Tiki'],
  [BiomeId.Islands]: ['Pelican', 'Coral', 'Driftwood', 'Tide', 'Gull', 'Sandpiper', 'Lighthouse', 'Reef', 'Breaker', 'Osprey', 'Salt', 'Harbor', 'Conch', 'Mariner', 'Sea', 'Dolphin'],
  [BiomeId.Desert]: ['Saguaro', 'Mesa', 'Coyote', 'Canyon', 'Sun', 'Agave', 'Copper', 'Rattlesnake', 'Dune', 'Sandstone', 'Ocotillo', 'Roadrunner', 'Painted', 'Mirage', 'Quail', 'Ironwood'],
}
const SECOND: Record<number, string[]> = {
  [BiomeId.Parkland]: ['wood', 'brook', ' Park', ' Hill', 'field', ' Grove', 'bridge', ' Glen', 'ford', ' Lane'],
  [BiomeId.Mountain]: [' Ridge', ' Peak', ' Pass', ' Valley', ' Crest', ' Canyon', ' Lake', ' Pines', ' Basin', ' Falls'],
  [BiomeId.Plains]: [' Creek', ' Meadows', ' Prairie', ' Fields', ' Run', ' Hollow', ' Flats', ' Springs', ' Bend', ' Plains'],
  [BiomeId.Tropical]: [' Bay', ' Cove', ' Lagoon', ' Gardens', ' Jungle', ' Falls', ' Point', ' Grove', ' Springs', ' Coast'],
  [BiomeId.Islands]: [' Point', ' Cay', ' Key', ' Shoals', ' Harbor', ' Sound', ' Isle', ' Bluff', ' Beach', ' Strand'],
  [BiomeId.Desert]: [' Ridge', ' Wash', ' Springs', ' Mesa', ' Canyon', ' Butte', ' Flats', ' Oasis', ' Rock', ' Trails'],
}
const LAST = ['Golf Club', 'Golf Club', 'Golf Links', 'Country Club', 'National', 'Golf Course', 'Links', 'Club', 'Golf Resort', 'Golf Club']

const pick = <T>(rng: Rng, list: readonly T[]): T => list[Math.floor(rng.next() * list.length) % list.length]

/** A course name from a number (a layout seed for the default name, any number for a re-roll). */
export function courseName(seed: number, biome: number): string {
  const rng = new Rng(hashSeed(seed >>> 0, 7100))
  const b = FIRST[biome] ? biome : BiomeId.Parkland
  let a = pick(rng, FIRST[b])
  let s = pick(rng, SECOND[b])
  if (s.startsWith(' ') === false && a.length > 7) s = ' ' + s.charAt(0).toUpperCase() + s.slice(1)
  if (s.trim().toLowerCase() === a.toLowerCase()) a = pick(rng, FIRST[b])
  return `${a}${s} ${pick(rng, LAST)}`
}

/** The name a course code stands for: the code's own name, else the layout's default. */
export const nameOf = (c: { design: { seed: number; biome: number }; name?: string }): string =>
  c.name?.trim() || courseName(c.design.seed, c.design.biome)
