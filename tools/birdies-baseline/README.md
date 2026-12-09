# Birdies baseline (Sim tab, stage 0)

A record of how the old Birdies engine behaves, made so the TypeScript port in the Sim tab can be
checked against it. Made with the Birdies engine **unchanged** (`C:\dev\birdies-unity`, engine as of
Dec 5 2026). Nothing in the Birdies project is written to.

## How to rebuild it

```
powershell -File tools/birdies-baseline/run.ps1 -Seeds 10
node tools/birdies-baseline/summarize.mjs
```

Needs Unity 6000.6.7f1 installed (it uses Unity's own C# compiler and .NET 8 runtime; the Unity
editor is not opened). About an hour on bbgolf for 10 seeds.

## What's in `data/`

| File | What it is |
|---|---|
| `generator-comparison.csv` / `.md` | Every hole of generations 3, 4 and 5 for the same seeds: lengths, doglegs, hole type, bunkers, water, rocks, trees (area, top and canopy base heights), green area, pin spots, attempts and fallbacks |
| `latest-fingerprints.json` | Generation 5 (the design-menu generator, SAS1 codes), Normal / Par 3 / Championship × 5 biomes × 10 courses of 18. Per hole: code, seed, par, yards, hole type, attempts, tee, pin, pin spots and the hole **fingerprint** (SHA-256 of every yard's surface, feature, elevation, firmness, tree base/top and the conditions; `CourseIdentity.HoleFingerprint`). The port must reproduce these exactly |
| `latest-full-holes.zip` | 15 complete holes (hole 1 of each mode and biome) with the whole grid, for debugging a fingerprint mismatch cell by cell |
| `saved-courses.json` + `saved-*.txt` | The 8 shipped courses (Season 1 venues and Ironstone Ledge, all generation 3): their recipe files and the fingerprint of every hole as built |
| `putting-d20.json` | d20 putting v2 as the game uses it: the make ladder (DC per foot), make range per total, the leave table, and reads plus outcomes (every total 1–20) on real greens |

## Checks run at the same time (all passed, Dec 9 2026)

Birdies' own suites, run outside Unity with `Tools/MeasuredEngineChecks/run-checks.ps1`:
33,219 golden checks, 55 putting checks, 119 simulator bridge checks, 204 measured engine checks.
