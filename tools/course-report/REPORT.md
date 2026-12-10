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
