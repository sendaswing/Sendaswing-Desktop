# Course generator: generation 5 (Birdies) vs generation 6 (Sendaswing)

Run Dec 10 2026: `npx tsx tools/course-report/compare.ts 4 > report.json`, then
`node tools/course-report/summarize.js report.json`. 4 courses × 18 holes in every
biome and mode (Normal, Par 3, Championship) per generation = 1,080 holes each.

**Bot check:** all 2,160 holes pass the scratch + short-hitter bot, no safe-version
fallbacks. Average tries per hole 1.19 (gen 5) → 1.26 (gen 6); time per hole
~0.35 s → ~0.5 s (trees).

| Biome | Gen | Par 4 dogleg | Long par 4 (420+) double | Par 5 dogleg | Par 5 double | Trees / hole | Trees with punch-out room* | Tries |
|---|---|---|---|---|---|---|---|---|
| Parkland | 5 | 66% | 0% | 81% | 19% | areas only | – | 1.23 |
| Parkland | 6 | 76% | 0% (7 holes) | 91% | 50% | 1,669 | 99% | 1.34 |
| Mountain | 5 | 73% | 0% | 81% | 38% | areas only | – | 1.03 |
| Mountain | 6 | 79% | 17% | 97% | 44% | 2,663 | 74% | 1.06 |
| Plains | 5 | 54% | 0% | 63% | 25% | areas only | – | 1.11 |
| Plains | 6 | 56% | 7% | 78% | 47% | 453 | 92% | 1.14 |
| Islands | 5 | 55% | 0% | 50% | 19% | areas only | – | 1.47 |
| Islands | 6 | 71% | 27% | 78% | 47% | 26 | 95% | 1.65 |
| Desert | 5 | 50% | 0% | 53% | 19% | areas only | – | 1.12 |
| Desert | 6 | 56% | 23% | 53% | 19% | 323 | 75%† | 1.11 |

\* canopy base 3 yd or more (room to punch a low shot under). Interior trees deep in
the woods may sit lower; edge trees always keep the room.
† Desert counts saguaros as solid (no canopy to get under).

Notes: double doglegs on par 5s roughly doubled; par 4 doubles are new (long par 4s
only). Desert par 5s are often straight because the validator rejects doglegs that
cut across rocky washes. Islands takes the most retries (short-hitter landing check).

## Round 2 (Dec 10 2026, generation 6 changed in place)

Same run (4 courses × 18 holes, every biome and mode, 1,080 holes per generation).
Generation 5 unchanged. Generation 6: every hole passes the bot; 1 safe-version
fallback (Islands); average tries 1.27; ~0.55 s per hole.

| Biome | Par 4 dogleg | Par 5 dogleg | Par 5 double | Features / hole | Most common features | Near-90° holes |
|---|---|---|---|---|---|---|
| Parkland | 53% (was 76%) | 69% (91%) | 22% (50%) | 0.93 | feature tree, grove, rocks, swamp | 2 of 216 |
| Mountain | 60% (79%) | 47% (97%) | 16% (44%) | 0.89 | rocks, feature tree, grove | 0 of 216 |
| Plains | 43% (56%) | 63% (78%) | 13% (47%) | 0.97 | feature tree, rocks, grove, swamp, lake | 1 of 216 |
| Islands | 43% (71%) | 44% (78%) | 28% (47%) | 0.89 | feature tree, rocks, grove | 0 of 216 |
| Desert | 41% (56%) | 47% (53%) | 16% (19%) | 0.90 | rocks, feature tree | 2 of 216 |

Fairway styles on par 4s and 5s: classic 36%, landing zones 38%, wide open 19%,
target fairways 8%. Lakes along the hole: 30 of 1,080 holes.

Tuning notes: near-90° doglegs come out at ~0.5% of holes against the 1-in-36 draw,
because the short-hitter check rejects many of them and the retry picks another
layout. Target fairways (8% vs 15% drawn) lose to the same check. Raise
`hairpinChance` / `styleTarget` in tuning.ts, or loosen the check for those holes,
if they should show up more.
