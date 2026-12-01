/**
 * The club catalog: every club a player can put in their bag, shared by main
 * (file names in the Swing Database) and the renderer (badges, bag, capture,
 * Scorecard). Brendan, Nov 30 2026 (decision D19):
 *
 *  - Each club has a KEY that is safe in a file name and never changes:
 *    DR, 3W, 4H, 7i, PW, 52deg, PT … Swings tagged with a club are saved as
 *    <Key>-<Angle>-NN.mp4 (7i-FO-01.mp4, 52deg-DL-03.mp4).
 *  - The LABEL is what the badge shows (7i, 52°).
 *  - The list matches the SendASwing Club Badges V4 pack (manifest.json): DR,
 *    1–9W, 1–9H, 1–9i, PW/GW/AW/UW/SW/LW/XW, PT/PUTT/CHIP/DI/UT/MINI,
 *    40°–72°, OTHER.
 *  - A bag can hold any number of clubs. The Scorecard learns and grades each
 *    club on its own, so the same club always compares with itself.
 *
 * Older data used broad tags (Driver, FW, Hybrid, Iron, Wedge, Putt in file
 * names) and engine names (7 Iron, 3 Wood). toClubKey() turns those into
 * keys where the meaning is exact (Driver → DR, 7 Iron → 7i; Putt is the
 * PUTT badge, since Windows names ignore letter case); the
 * broad FW / Hybrid / Iron / Wedge stay as LEGACY keys so old files keep
 * their tag until someone picks the exact club.
 *
 * Pure TypeScript, no imports: main and renderer both compile it.
 */

export type ClubKind = 'wood' | 'hybrid' | 'iron' | 'wedge' | 'putter' | 'other'
export type ClubGroup = 'Woods' | 'Hybrids' | 'Irons' | 'Wedges' | 'Lofts' | 'Specialty'

export interface ClubDef {
  /** File-name safe, unique (case-insensitive): DR, 3W, 7i, 52deg */
  key: string
  /** What the badge shows: 7i, 52° */
  label: string
  /** Spoken name: "7 iron", "52° wedge" */
  name: string
  group: ClubGroup
  kind: ClubKind
  /**
   * Typical loft in degrees, used to order the bag and to estimate the
   * Scorecard's starting numbers for clubs it has no table row for. Not a
   * claim about any real club; the golfer's own data takes over.
   */
  loft: number | null
  /** Graded by the Scorecard (putters, chippers and OTHER are logged, not graded) */
  scored: boolean
}

const W = (n: number, loft: number): ClubDef => ({ key: `${n}W`, label: `${n}W`, name: `${n} wood`, group: 'Woods', kind: 'wood', loft, scored: true })
const H = (n: number, loft: number): ClubDef => ({ key: `${n}H`, label: `${n}H`, name: `${n} hybrid`, group: 'Hybrids', kind: 'hybrid', loft, scored: true })
const I = (n: number, loft: number): ClubDef => ({ key: `${n}i`, label: `${n}i`, name: `${n} iron`, group: 'Irons', kind: 'iron', loft, scored: true })
const WG = (key: string, name: string, loft: number): ClubDef => ({ key, label: key, name, group: 'Wedges', kind: 'wedge', loft, scored: true })
const LOFT = (deg: number): ClubDef => ({ key: `${deg}deg`, label: `${deg}°`, name: `${deg}° wedge`, group: 'Lofts', kind: deg >= 45 ? 'wedge' : 'iron', loft: deg, scored: true })

/** Every badge, in the order the bag editor shows them. */
export const CLUBS: ClubDef[] = [
  { key: 'DR', label: 'DR', name: 'Driver', group: 'Woods', kind: 'wood', loft: 10.5, scored: true },
  W(1, 10.5), W(2, 13), W(3, 15), W(4, 16.5), W(5, 18), W(6, 19.5), W(7, 21), W(8, 22.5), W(9, 24),
  H(1, 14), H(2, 17), H(3, 19), H(4, 22), H(5, 25), H(6, 28), H(7, 31), H(8, 34), H(9, 37),
  I(1, 16), I(2, 18), I(3, 20), I(4, 22), I(5, 25), I(6, 28), I(7, 31), I(8, 35), I(9, 40),
  WG('PW', 'Pitching wedge', 45), WG('GW', 'Gap wedge', 50), WG('AW', 'Approach wedge', 50),
  WG('UW', 'Utility wedge', 50), WG('SW', 'Sand wedge', 56), WG('LW', 'Lob wedge', 60), WG('XW', 'Extra-loft wedge', 64),
  ...Array.from({ length: 33 }, (_, i) => LOFT(40 + i)),
  { key: 'MINI', label: 'MINI', name: 'Mini driver', group: 'Specialty', kind: 'wood', loft: 12, scored: true },
  { key: 'DI', label: 'DI', name: 'Driving iron', group: 'Specialty', kind: 'iron', loft: 18, scored: true },
  { key: 'UT', label: 'UT', name: 'Utility club', group: 'Specialty', kind: 'iron', loft: 21, scored: true },
  { key: 'CHIP', label: 'CHIP', name: 'Chipper', group: 'Specialty', kind: 'other', loft: 37, scored: false },
  { key: 'PT', label: 'PT', name: 'Putter', group: 'Specialty', kind: 'putter', loft: null, scored: false },
  { key: 'PUTT', label: 'PUTT', name: 'Putter (alternate)', group: 'Specialty', kind: 'putter', loft: null, scored: false },
  { key: 'OTHER', label: 'OTHER', name: 'Other club', group: 'Specialty', kind: 'other', loft: null, scored: false }
]

export const CLUB_GROUPS: ClubGroup[] = ['Woods', 'Hybrids', 'Irons', 'Wedges', 'Lofts', 'Specialty']

/**
 * Broad tags from before Nov 30 2026 that can't be made exact (which wood?
 * which iron?). They still name files (FW-FO-01.mp4) and show as text chips;
 * they aren't in the bag editor. Hybrid keeps the Scorecard's old "Hybrid" row.
 */
export const LEGACY_CLUBS: ClubDef[] = [
  { key: 'FW', label: 'FW', name: 'Fairway wood', group: 'Woods', kind: 'wood', loft: null, scored: false },
  { key: 'Hybrid', label: 'Hybrid', name: 'Hybrid', group: 'Hybrids', kind: 'hybrid', loft: 21, scored: true },
  { key: 'Iron', label: 'Iron', name: 'Iron', group: 'Irons', kind: 'iron', loft: null, scored: false },
  { key: 'Wedge', label: 'Wedge', name: 'Wedge', group: 'Wedges', kind: 'wedge', loft: null, scored: false }
]

/**
 * "No club" (Brendan, Nov 30 2026): picking a club is optional. Shots hit with
 * no club picked, or with the OTHER badge, go in one pool: the Scorecard still
 * grades them (by ball flight) and learns the golfer's overall pattern from
 * them, kept apart from the per-club numbers (main: ipc/scorecard.ts writes it
 * to scorecard-noclub.json beside swing-index.json). NO_CLUB is that pool's key
 * in grades and learned numbers; it never names a file.
 */
export const NO_CLUB = 'NOCLUB'

/** True for no club ('' / NOCLUB) and for OTHER: the Scorecard's no-club pool. */
export function isNoClub(key: string | null | undefined): boolean {
  if (!key) return true
  const k = key.trim().toUpperCase()
  return k === '' || k === NO_CLUB || k === 'OTHER'
}

const ALL = [...CLUBS, ...LEGACY_CLUBS]
const BY_LOWER = new Map(ALL.map((c) => [c.key.toLowerCase(), c]))

export function getClub(key: string | null | undefined): ClubDef | undefined {
  return key ? BY_LOWER.get(key.toLowerCase()) : undefined
}

/** Badge text for a key (7i, 52°); unknown text comes back as it was. */
export function clubLabel(key: string | null | undefined): string {
  if (!key) return ''
  if (key.toUpperCase() === NO_CLUB) return 'No club'
  return getClub(key)?.label ?? key
}

/** Spoken name for a key ("7 iron"); unknown text comes back as it was. */
export function clubName(key: string | null | undefined): string {
  if (!key) return ''
  if (key.toUpperCase() === NO_CLUB) return 'No club'
  return getClub(key)?.name ?? key
}

const KIND_ORDER: Record<ClubKind, number> = { wood: 0, hybrid: 1, iron: 2, wedge: 3, other: 4, putter: 5 }

/** Bag order: longest club first (by loft), putters last. */
export function compareClubs(a: string, b: string): number {
  const ca = getClub(a)
  const cb = getClub(b)
  if (!ca || !cb) return ca ? -1 : cb ? 1 : a.localeCompare(b)
  const la = ca.loft ?? 999
  const lb = cb.loft ?? 999
  if (la !== lb) return la - lb
  if (KIND_ORDER[ca.kind] !== KIND_ORDER[cb.kind]) return KIND_ORDER[ca.kind] - KIND_ORDER[cb.kind]
  return ALL.indexOf(ca) - ALL.indexOf(cb)
}

export function sortClubs(keys: string[]): string[] {
  return [...keys].sort(compareClubs)
}

/** Exact spellings of the old Scorecard / file names */
const ALIASES: Record<string, string> = {
  driver: 'DR', dr: 'DR', '1 wood': '1W',
  putter: 'PT', pt: 'PT',
  'pitching wedge': 'PW', pitching: 'PW', p: 'PW',
  'gap wedge': 'GW', gap: 'GW', g: 'GW',
  'approach wedge': 'AW', approach: 'AW', a: 'AW',
  'utility wedge': 'UW',
  'sand wedge': 'SW', sand: 'SW', s: 'SW',
  'lob wedge': 'LW', lob: 'LW', l: 'LW',
  'extra loft wedge': 'XW',
  'mini driver': 'MINI', mini: 'MINI',
  'driving iron': 'DI',
  utility: 'UT', 'utility club': 'UT',
  chipper: 'CHIP',
  other: 'OTHER',
  fw: 'FW', fairway: 'FW', 'fairway wood': 'FW', wood: 'FW', woods: 'FW',
  hybrid: 'Hybrid', hybrids: 'Hybrid', rescue: 'Hybrid', h: 'Hybrid',
  iron: 'Iron', irons: 'Iron',
  wedge: 'Wedge', wedges: 'Wedge'
}

/**
 * Club key for whatever was typed or saved: a key ("7i"), a badge label
 * ("52°"), a name ("7 iron", "Pitching wedge"), an old engine name ("7 Iron",
 * "3 Wood") or an old broad tag ("Driver", "Iron"). '' when it isn't a club.
 */
export function toClubKey(text: string | null | undefined): string {
  if (!text) return ''
  const raw = text.trim()
  if (!raw) return ''
  const exact = getClub(raw)
  if (exact) return exact.key
  const s = raw.toLowerCase().replace(/[\s_-]+/g, ' ').replace(/\.$/, '')
  const byLabelOrName = ALL.find((c) => c.label.toLowerCase() === s || c.name.toLowerCase() === s)
  if (byLabelOrName) return byLabelOrName.key
  if (ALIASES[s]) return ALIASES[s]
  let m = s.match(/^(\d{2})\s*(?:°|deg|degs|degree|degrees)(?: wedge)?$/)
  if (m) return getClub(`${m[1]}deg`)?.key ?? ''
  m = s.match(/^([1-9])\s*(?:i|ir|iron)$/)
  if (m) return `${m[1]}i`
  m = s.match(/^([1-9])\s*(?:w|wd|wood)$/)
  if (m) return `${m[1]}W`
  m = s.match(/^([1-9])\s*(?:h|hy|hyb|hybrid|rescue)$/)
  if (m) return `${m[1]}H`
  return ''
}

/**
 * The club named somewhere in a free-form file name ("Tiger - FO - 7 Iron -
 * 2014.mp4", "rory 56 degree.mov"). Stricter than toClubKey: single letters
 * and short codes that are common words are ignored. '' when none is found.
 */
export function clubFromText(name: string): string {
  const words = name.replace(/\.[^.]+$/, '').split(/[^A-Za-z0-9°]+/).filter(Boolean)
  const lower = words.map((w) => w.toLowerCase())
  // Two words: "7 iron", "3 wood", "56 degree", "pitching wedge", "mini driver"
  for (let i = 0; i < lower.length - 1; i++) {
    const k = toClubKey(`${lower[i]} ${lower[i + 1]}`)
    if (k && !LEGACY_CLUBS.some((c) => c.key === k)) return k
  }
  // One word: 7i, 3W, 4H, PW, 56°, driver, putter
  const SKIP = new Set(['a', 's', 'p', 'g', 'l', 'h', 'di', 'ut', 'mini', 'other', 'chip', 'fo', 'dl', 'pt'])
  let broad = ''
  for (const w of lower) {
    if (SKIP.has(w)) continue
    const k = toClubKey(w)
    if (!k) continue
    if (LEGACY_CLUBS.some((c) => c.key === k)) { broad = broad || k; continue }
    return k
  }
  return broad
}

// ── Club in a Swing Database file name ──────────────────────────────────────

/** Old file-name words that now have an exact key */
const FILE_WORDS: Record<string, string> = { driver: 'DR' }

/**
 * The club key for the club part of a file name (7i-FO-01 → "7i"): a club
 * key in any letter case, an older broad tag (FW, Iron …), or the old word
 * Driver (old Putt files read as the PUTT badge). Stricter than toClubKey, so "a-01.mp4" isn't an AW.
 */
export function clubKeyFromNamePart(part: string | null | undefined): string {
  if (!part) return ''
  const c = getClub(part)
  if (c) return c.key
  return FILE_WORDS[part.toLowerCase()] ?? ''
}

/** <Club>-<Angle>-NN.ext (7i-FO-01.mp4, DR-01.mp4, older Driver-DL-02.mp4) */
const TAGGED_FILE = /^([A-Za-z0-9]+)(?:-(FO|DL|Other))?-(\d+)\.[A-Za-z0-9]+$/i
/** capture.FO.01.Driver.mp4 (club at the end, before Nov 28 2026) */
const SUFFIX_FILE = /^(?:capture|import)(?:\.(?:FO|DL|Other))?\.\d+\.([A-Za-z]+)\.[A-Za-z0-9]+$/i

/** A club-tagged file name: club key, angle (FO/DL/Other/''), number. null if it isn't one. */
export function parseTaggedFileName(name: string): { club: string; angle: string; number: number } | null {
  const m = name.match(TAGGED_FILE)
  const club = m ? clubKeyFromNamePart(m[1]) : ''
  if (!m || !club) return null
  const a = (m[2] ?? '').toUpperCase()
  return { club, angle: a === 'FO' || a === 'DL' ? a : a === 'OTHER' ? 'Other' : '', number: parseInt(m[3], 10) }
}

/** The club a Swing Database file name carries ('' when none). */
export function clubInFileName(name: string): string {
  const t = parseTaggedFileName(name)
  if (t) return t.club
  const s = name.match(SUFFIX_FILE)
  return s ? clubKeyFromNamePart(s[1]) : ''
}
