# Sendaswing Desktop — AI notes

> **For Claude and other agents.** Read this, then [`CLAUDE.md`](CLAUDE.md) (code rules,
> architecture, gotchas). Brendan's own to-do list is [`ROADMAP.md`](ROADMAP.md): keep it short,
> plain language, checkboxes only, **done items removed** (Brendan, Nov 30; record them in this file's change log instead). Technical detail, history and reasoning go here instead.
>
> **Last updated:** 2026-11-30 (launch monitors) · **Goal:** Beta 1 installer Mon Dec 14, 2026 · **Version:** 1.0.0 (target `1.0.0-beta.1`) · **License:** MIT

---

## 1. Agent quickstart

**The app:** a Windows desktop golf swing video studio (Electron + React + TypeScript). It's
Brendan's own alternative to V1 Pro Studio / GolfTec-style software, built for his **Send a
Swing** coaching business (sendaswing.com). Core screens: **Home**, **Capture** (multi-camera,
Standard + Buffered/trigger-mic modes), **Import** (trim + convert to an all-intra "studio
format"), **Analyze** (frame-accurate scrubbing + drawing), **Compare**, **Library**,
**Settings**, and a **Stream window** for OBS.

**Who Brendan is:** a PGA instructor with strong Windows/hardware/networking skills who does
**not** write code. Explain in plain language, give exact commands, and don't expect him to
hand-edit code.

**The #1 rule:** scrubbing quality comes before everything else.

**The beta rule:** until Dec 14, only work on what's in `ROADMAP.md` sections 1–3 (test, installer, ship). New ideas go in its **Ideas** list.

**Where the code lives**

| Place | Path | Notes |
|---|---|---|
| GitHub | github.com/sendaswing/Sendaswing-Desktop | Public repo, branch `main` |
| bbgolf (laptop) | `C:\SaS-Desktop\Sendaswing-Desktop` | Main dev machine |
| BEEF (garage PC) | local clone, synced via GitHub | Has the range cameras, trigger mic, GSPro and OBS. Real-world testing happens here |

**Environment:** Node **20** via NVM (Node 24 breaks it) · `npm install --legacy-peer-deps` · `npm run dev`

**How work flows**
1. Pull in GitHub Desktop before starting, on whichever computer.
2. Claude edits files in the connected folder, or pushes a `claude/<feature>` branch and opens a PR.
3. Brendan runs `npm run dev` in VS Code and tests.
4. Brendan commits/pushes (or merges the PR) with GitHub Desktop.
5. One feature or bug per chat. At the end of each session: add a **Change log** line below, tick/adjust Brendan's `ROADMAP.md`, and keep code rules in `CLAUDE.md`.

**Things that have bitten us before**
- Windows files are CRLF. Strip `\r` before diffing against a Linux clone, or every file looks changed.
- GitHub Desktop once **stashed** a whole feature during a pull (the Stream window, Oct 2026). If local and GitHub "should" differ but don't, check *Stashed Changes*.
- The cloud sandbox usually can't reach npm, so it can't run `tsc` or `npm run build`. Say so, and have Brendan run the typechecks.
- Clone with `GIT_LFS_SKIP_SMUDGE=1`.

---

## 2. Where things stand (Nov 30 2026)

- All beta features are built. Most of the Nov 28–30 work is **written to bbgolf but not yet tested by Brendan, and may not be committed** (see change log). His test pass is `ROADMAP.md` section 1.
- **Brendan's test pass, Nov 30 evening (bbgolf):** first launch, Home, From phone (+ collapse), Import folders, bag, club tags + renames, Favorites, Scorecard intro popup, SaS tab all ✓. Library (Pro Library, My Folder) ✓ and both Scorecard popups ✓ (may edit them later); installer side picture done (`build/installerSidebar.bmp`). Still open: BEEF capture (waits for the installer), rest of Scorecard (incl. v3), Profile. Wanted next: **Home theme** to the forest/gold look; **Profile + scoring** (Scorecard summarizes sessions and the whole profile; records: fastest ball speed, longest carry, highest score, count of 100s). Before the installer: wipe test data / fresh Swing Database so first-launch popups can be re-tested.
- Packaging: `build/icon.ico` + `icon.png` done, `author` set (Nov 30). `build/installerSidebar.bmp` added (NSIS uses that file name by default). Still to do: version `1.0.0-beta.1`, Beta label in the title bar, Open log folder button in Settings, move renderer-only deps (react, react-dom, radix, lucide, mp4box, zustand, immer, tailwind-merge, clsx) to devDependencies, test build installed on the second PC.
- Real-world checks still owed on BEEF: buffered capture with both range cameras (timing, ~60 fps preview), flipped Standard-mode recording at 120 fps, Stream window in OBS over GSPro.

---

## 3. Decisions

**Open**

| # | Decision | Options | Leaning / notes |
|---|---|---|---|
| D11 | Lesson notes fields | Copy the sendaswing.com lesson form | After v1 (Send a Swing tab moved) |
| D12 | Submission subfolder name inside Drive `SaS-Desktop` | `2026-12-01 John Smith` vs `John Smith/2026-12-01` | `2026-12-01 John Smith` suggested (newest-first sorting in Drive) |
| D3 | Launch offer size and deadline | 25 / 50 / 100 + end date | On hold until v1.1 |
| D4 | Launch offer timing | With v1 or v1.1 | On hold — v1.1 |
| D5 | Coach mode pricing later | Student-list access (preferred) vs 3-month trial | Prefers student-list access |
| D7 | SendaSwing tab start page | Existing landing page vs `/app` page | v1.1. `/app` suggested |

---

**Decided**

| # | Decision | Answer | Date |
|---|---|---|---|
| D1 | Date folder format | Dashes: `2026-12-01` | Nov 24 |
| D2 | Open-source license | **MIT** | Nov 24 |
| D8 | Library + Drive pro swings | In-app Pro Library reading the public "Swing Database" folder link (API key); local folders still allowed | Nov 24 |
| D9 | Who's in Beta 1 | Home sim → Granite Links' 2 sim bays → semi-private commercial location | Nov 24 |
| D10 | Online lessons | Send a Swing tab: up to 2 swings per session + lesson notes → new folder in Brendan's Google Drive. Payments later. **Moved after v1** (Nov 29); beta uses the live site in the SaS tab | Nov 24 / Nov 29 |
| D13 | Swing storage | **Swing Database** folder chosen at first launch. **Player → Date** folders, readable names (`capture.FO.01.Driver.mp4`, `import.01.mp4`), `Guest` when no player, **Tour Library** folder for Pro Library downloads (real names). Index = `swing-index.json` text file in the root (like V1's), names alone are enough to rebuild it. Existing recordings can be wiped (no migration) | Nov 28 |
| D14 | Phone upload route | Cloudflare relay only (no same-Wi-Fi server); relay down = feature off; nothing contacts the relay until a QR is opened | Nov 28 |
| D15 | Library folders | Favorites + Pro Library + one My Folder. No multi-folder list | Nov 29 |
| D16 | Club-tagged file names | `<Club>-<Angle>-NN.mp4` once tagged (captures, Quick Import, Trim & Import); untagged keep `capture.`/`import.` | Nov 29 |
| D17 | Stream window | Opened only from the sidebar button (no toggles in Settings / System Check) | Nov 29 |
| D18 | Profile fields | Type in only basic info, handicap, coaching; everything else comes from app data (Scorecard, Swing Database) | Nov 29 |
| D19 | Clubs = the badge set | Club Badges V4 catalog (`src/shared/clubs.ts`). Each player has a **bag** (any number of clubs). Files are named by the exact club key (`7i-FO-01`, `52deg-DL-02`). Capture's club is a badge popup of the bag and is the same club as the Scorecard's. **Every club is graded** and learns on its own (loft badges mostly used for wedges); reporting stays consistent per club per profile | Nov 30 |
| D20 | Scorecard engine v3 direction | (1) **Learning moves the target, never the strictness**: a golfer's history changes where they should land (target carry, ideal launch, usual miss), but dispersion zones stay tied to the scratch baseline. (2) **Progress charts regrade all history with the current model**; each session also keeps the grade it got on the day. (3) **Roll is supplementary only** (shown, never graded); grades are built on carry. The engine only READS a shot and works out its **target** (carry of a perfect 100 shot), then grades the real carry against it. **Club picked:** target = the golfer's usual ball speed with that club at the club's ideal launch + spin (physics) × their learned carry ratio — learns FAST (prior fades: 1 shot ⅓ of the way, 7 shots ~90%). **No club:** target = what the shot's OWN ball speed + launch + spin carry straight. **Sim numbers are never replaced; missing ones are filled in and shown with \*** (never saved into the shot). Learning = expected target vs actual over time; the grading scale stays fixed. Each shot names the **number that caused the miss** (clubface, face-to-path, strike, swing speed, launch/spin), each club and the session get a **summary + main pattern** (e.g. "clubface closed on 7 of 9 low-scoring shots → misses left"), remembered and flagged when it recurs. **Targets are tracked over time** per club. Handedness mirrors everything. Learning in layers: physics → scratch baseline (Brendan's tests) → master (all golfers) → player (each club + no-club, starts at zero experience, own shots take over fast — see above). Stages 1–3 built (v3 installed); 4–6 (scratch baseline, master model) next | Nov 30 |

---

## 4. Change log (newest first)

*One line per meaningful change. Agents: add an entry at the end of every session.*

| Date | Change | Commit / PR |
|---|---|---|
| 2026-11-30 | **Launch monitor connections** (Brendan asked for every open connection as an option; off the beta list, so all OFF by default). Settings → **Launch Monitors**: GSPro OpenConnect v1 (stand in for GSPro on 921, or **in front of GSPro** on 9921 passing everything through and using GSPro's club), Garmin R10 via the Garmin Golf app's **E6 Connect** (port 2483, optional forward to GSPro — replaces the separate R10 connector), export **folder watch** + one-off **CSV import** (Trackman, Garmin, Rapsodo, FS Golf, Foresight, Uneekor, SkyTrak column names, units rows, L/R signs), local **web inbox** (JSON POST, 2485). Screen reading listed as Coming soon. Shots go into the Scorecard (`source: 'launch-monitor'`, new `addShots` batch); monitor's club becomes the session club (tags Capture too) or Sendaswing's club wins (setting); optional: a shot saves the Buffered swing (latency setting). Protocols checked against gsprogolf.com's OpenConnect doc and the open-source travislang/gspro-garmin-connect-v2 + springbok/MLM2PRO-GSPro-Connector sources. Checks: 52 shared + 25 real-socket (fake connector, fake GSPro, fake Garmin app); new code strict-typechecked here with Node types / stand-in React types; Settings section server-rendered with real React. Not yet run on bbgolf: both project typechecks, `npm run dev`, a real R10/GSPro | not committed yet |
| 2026-11-30 | **Target Grade v3 installed (D20, Stage 3).** `engines/targetGrade.ts` replaces v2 in `engine.ts` (v2 kept: swap one line to go back; v2 helpers now exported, behaviour unchanged). Per shot: target (club: usual ball speed × ideal launch/spin × learned ratio, fast-fading prior; no club: own speed/launch/spin), grade on v2's scale (70% accuracy, tilted miss zone mirrored by hand, 30% strike/flight), **filled-in numbers** (`v3/fillIn.ts`: smash/club/ball speed, face/path/face-to-path, start direction from face, carry/height/landing angle/offline from physics, total = carry + expected roll; listed in `ShotGrade.estimated`, shown with \*; saved shot untouched), **cause of the miss** (`v3/diagnose.ts`: side = clubface start line + curve, merged into one clubface cause when both point the same way; depth = strike, swing speed, launch/spin — given to the face when it moves the way Brendan's rule says). Club + session **summaries and main pattern** of the low-scoring shots (<75), recurring check vs the last 5 sessions. **Memory** `<DB>/<Player>/scorecard-memory.json` (`v3/memory.ts`; one entry per date: learning aggs, end-of-session target, pattern) via `scorecard:load`/`scorecard:save` (`memory` field); handedness from the profile. UI: \* on filled tiles + note, expected roll line (supplementary), **What happened** box, session summary card, club summaries + target-over-time sparkline, Capture strip shows the last shot's main cause. Checks: `npx tsx src/renderer/src/lib/scorecard/v3/checks.ts` (13 pass: RH closed face → left, LH mirror → right, recurring, target tracking, fast learning, no-club fill-in) + physics checks (28). Lib strict typecheck clean here; UI/store/main checked against stand-in types only — run both project typechecks | not committed yet |
| 2026-11-30 | **Scorecard engine v3, Stages 1–2 (D20):** new folder `lib/scorecard/physics/` (not used by the grading yet; Golf Skill Rating v2 unchanged). `flight.ts` = birdies-unity ball flight (drag + lift + spin decay) ported, plus spin axis and launch direction (curve). `tourTable.ts` = birdies' TrackMan tour table per club (speed, launch, spin, apex, land angle, miss ellipse + tilt), every other club key by loft, `carryFit` so tour launch lands exactly on TrackMan carry, `idealLaunch` / `idealFlight` (the future target). `rollout.ts` = birdies roll-out on level ground (supplementary). `anatomy.ts` = handedness (`handFrom`, open-side signs), start line, curve, face read (face angle → launch direction → spin axis → offline), shape names (Pull hook, Push fade…), Brendan's face rule as launch/spin shifts (birdies draw/fade numbers), mirrored miss tilt. `checks.ts`: 28 checks pass (TrackMan carries, birdies green-response table to 0.1 yd, curve symmetry, lefty mirror, face rule); run `npx tsx src/renderer/src/lib/scorecard/physics/checks.ts`. Strict typecheck clean here; project typechecks not yet run on bbgolf | not committed yet |
| 2026-11-30 | **Clubs, bags and badges (D19):** new shared catalog `src/shared/clubs.ts` (75 badges from Club Badges V4 + old broad tags FW/Hybrid/Iron/Wedge; keys, labels, lofts, `toClubKey`, file-name parsing). Badges drawn in code (`common/ClubBadge.tsx` + `clubBadgePaths.ts`, lettering from the pack's SVGs; ring thickens below 64 px). One picker `common/ClubSelect.tsx` (bag tab + All clubs). **Bag** on profiles (`PlayerProfile.bag`, `profile/BagEditor.tsx`, saves straight away). **Capture** club row → badge popup of the active player's bag; picking a club also sets the Scorecard's club (`lib/clubSelection.ts`). **File names** use the exact key (`7i-FO-01.mp4`); old `Driver-…`/`Putt-…` still read (rescan renames to DR/PUTT); Quick Import finds "7 Iron" in a name → 7i. **Scoring:** `specFor()` gives every club numbers — the 13 table rows exactly, others along the wood/iron lines by loft; putters/CHIP/OTHER logged not graded; old saved "7 Iron" data folds into 7i. Checked: 19,000 random shots on the original clubs grade identically to before; parsing tests pass; both typechecks clean (run here against staged type definitions). Analyze, Favorites editor, Import, Library filters, Home/Stream labels use badges/labels | not committed yet |
| 2026-11-30 | **Roadmap split in two:** `ROADMAP.md` is now Brendan's short plain-language list (test pass, installer steps, ship, after-beta, ideas, decisions in one line each). Agent material moved to `AI-NOTES.md`: quickstart, full decisions table, change log, chat index. CLAUDE.md points to both. Noted: app icon + `author` done Nov 30 (another chat) | not committed yet |
| 2026-11-29 | **Profile rework, part 1:** analytics header kept. Profile form keeps only basic info (name, handed, email, phone, client since, home course), handicap (index, GHIN) and coaching (working on, coach notes). Ball flight, usual miss, goals, drills, equipment and typed numbers removed from the form (still in `players.json`, shown read-only under "Earlier notes"). New `profile/PlayerData.tsx` fills in on its own: **Scorecard** card (sessions, shots, latest/best grade, clubs known; per club usual carry, ball speed, launch, spin and tendency, e.g. "Fade · Misses right 9 yd", using handedness; recent session grades; follows live shots for the active golfer) and **Swings** card (clips, captured vs imported, favorites, most worked-on club, club + angle mix from the swing index) | not committed yet |
| 2026-11-29 | **Dashes vs dots, settled:** checked every place the app writes a date. Captures (Standard + Buffered), Quick Import, Trim & Import, scorecards and the index all use `YYYY-MM-DD` (D1). Removed the last leftovers: unused `todayDateStr()` (MM.DD.YYYY) in `ipc/recording.ts`, and the dot-dated placeholder name Standard recordings sent to main (only its extension was used). Home still reads legacy `MM.DD.YYYY` files. Stale roadmap/CLAUDE.md lines fixed | not committed yet |
| 2026-11-29 | **Scorecard onboarding, learning + files:** first-launch intro popup (art placeholder) → "Take 3 swings with a 7 iron" calibration prompt; calibration banner until the golfer's 7 iron has 3 shots. Club picker ("What club are you hitting?") tags every shot. Session moved to `store/scorecardStore.ts`; every shot saves `<DB>/<Player>/<date>/scorecard.json` and updates the golfer's `<DB>/<Player>/scorecard.json` (per-session summaries + learned numbers per club). Each shot lists the numbers furthest from that golfer's usual (once the club has 3 shots). "Your numbers" table per club (Known / Learning n/3). Small collapsible **Scorecard widget** on Capture (club, last grade, running grade, top deviations). High-score test button stubbed. New `ipc/scorecard.ts`, `lib/scorecard/profile.ts`, `useScorecard.ts`, `ClubPicker`, `ScorecardIntro`, `ScorecardWidget`. Learning math tested (merged sessions = all shots at once) | not committed yet |
| 2026-11-29 | All thumbnails 4:5 portrait (Home cards, Favorites, My Folder, Pro Library, Analyze clip panel as a 2-wide grid); frame grabs keep the clip's own shape instead of squashing to 16:9. System Check RAM shows Sendaswing's % of total. Closing the phone QR folds the From phone panel | not committed yet |
| 2026-11-29 | Stream window open/close removed from System Check and Settings (sidebar Stream button only; Settings keeps the OBS help + Show labels option) | not committed yet |
| 2026-11-29 | **Home:** clicking **From phone** now makes the QR code right away (no greyed-out Generate step; New QR code button only after Close/error). **Ready check → System Check**, with live **CPU** (model, threads), **RAM** (used/total + Sendaswing's own share; "Memory almost full" verdict at 92%) and **GPU** usage (Windows GPU counters, same as Task Manager; card name) refreshed every 2 s while Home shows. New `ipc/systemStats.ts` + `system:stats` | not committed yet |
| 2026-11-29 | **Club-tag file names:** once a swing has a club it's named `<Club>-<Angle>-NN.mp4` (`Driver-FO-01.mp4`; `Iron-01.mp4` with no angle) for captures, Quick Import and Trim & Import alike; NN counts that club's swings for the day (FO + DL share it). Untagged stay `capture.FO.01.mp4` / `import.01.mp4`. Tagging or untagging later (Analyze, Favorites editor) renames both angles; capture vs import kept in the index. Rescan converts older `capture.FO.01.Driver.mp4` names. Quick Import picks up a club from the source file name. Home cards read "Driver 01". Tested on a temp folder (tag, untag, move, rescan, favorites follow) | not committed yet |
| 2026-11-29 | Fixed the 2 `typecheck:node` errors (`import.meta.env` read as unknown in `ipc/phoneRelay.ts` and `ipc/proLibrary.ts`, from Nov 28). Decisions: iPhone HEVC `.mov` converts fine (warning item dropped); Send a Swing tab moved after v1 (SaS tab = live website for beta); multi-folder Library dropped | not committed yet |
| 2026-11-29 | **Library polish + faster thumbnails:** thumbnails on Home, Library and Analyze's clip panel go Windows thumbnail → frame grab streamed through `sas-media://` (CORS headers added to the protocol) → old whole-file copy only as a fallback (`lib/utils/videoThumb.ts`). **My Folder:** search by name/angle/club, angle + club filters, newest/oldest/name sort, tick two → Compare, angle/club tags + date under each thumbnail, Choose folder… / Refresh in the tab, clearer empty states. CLAUDE.md OneDrive note fixed; unused files deleted by Brendan | not committed yet |
| 2026-11-29 | **Scorecard: Golf Skill Rating v2 (golf-flight-rankings) installed.** New `lib/scorecard/engines/golfSkillRating.ts` built from Brendan's Claude Doc spec: per-golfer target carry from their own ball speed, 3-shot warm-up, live + final (session-median) grades, 70/30 shot split, session 65/15/15/5, Test mode downside weighting + shank kept out of consistency, Live mode EWMA running grade (shank cut-off applied there too), Check-club flags (out of range / out of order), overall by club group with Provisional rules. Matches every worked example in the doc. `types.ts` gains `gradeSession`/`SessionGrade`; ScorecardView gets Live/Test switch, full club list, baseline/invalid states, session + overall panel. New `lib/scorecard/simLayouts.ts`: data-tile locations for 12 sim screens + label matcher + value parser (L/R, In-Out, Open/Closed, ft-in, units) | not committed yet |
| 2026-11-29 | **Favorites + golfer rows + Scorecard frame:** Library tab renamed **Favorites** and shows only starred swings (Tour Library favorites too; Tour/kind filter). Small ★ top-left on every swing thumbnail (Home, Favorites, Pro Library once saved, Analyze clip panel) via `common/FavoriteStar.tsx`; angle + club tags moved under the thumbnail next to the time. **Home:** each day is a list of collapsible golfer rows (avatar, swings, ★ count, last time) that open into a sideways-scrolling strip; rows start closed each app run. **Sidebar:** Home, Capture, Analyze, Library, Scorecard, SaS, Profile, Settings. **Scorecard** tab (beta frame): shot list, data tiles, score panel, hand entry; `ScoringEngine` plug-in point in `lib/scorecard/` (not installed) | not committed yet |
| 2026-11-29 | **Swing Database stage 2:** Library → **My Swings** tab (filters: golfer, angle, club, captures/imports, tag, date range, favorites; search incl. notes; newest/oldest; tick two → Compare; editor drawer for player/angle/club/tags/notes; Rescan). **Favorites:** star on cards, Analyze toolbar star, **F** key. Changing angle/club/player **renames/moves the file** (club + player move both angles together; player change → next free number in that golfer's same-date folder); tags/notes/favorites stay in `swing-index.json`. **Rescan** rebuilds the index from the folders. Analyze clip panel grouped by day (today open). **Home:** All golfers / golfer dropdown filter for Today + Earlier; golfer tags on Earlier rows ("4+ users"). New `store/swingDbStore.ts`, `library/MySwingsPane.tsx`; IPC `swings:list/get/update/retag/rescan`. Rename/move/rescan logic tested on a temp folder | not committed yet |
| 2026-11-29 | **Home v3:** player header (avatar, HCP, working on, Switch menu with Guest/New, today · week · last seen) + full-width start strip (Capture · Import with Trim first · From phone QR panel) + session history + right panel of collapsible widgets (Ready check, player's practice, Activity; panel minimizes to an icon strip; remembered per PC). **Profile tab** in the sidebar: player list + profile edited in place (Save/Discard bar), stats, Make active. **Launch flow:** Step 1 Swing Database → Step 2 required profile; then "Who's hitting today?" each launch unless the active player has **Stay signed in** (new profile setting, also a switch on that screen). New profiles no longer take over the session by themselves. Old `home/PlayerCard.tsx` + `home/PlayerEditor.tsx` unused (delete) | not committed yet |
| 2026-11-29 | **Phone upload, usage-proofed:** Home shows a placeholder QR with **Generate QR code**; nothing contacts the relay until clicked. Code closes after 15 quiet minutes (phone opening/sending extends it) or with Close, with a countdown. Worker: 400 MB cap per code, 2 h max, waiting-file list kept in `session.json` so each check is one R2 read (Class B) instead of a listing (Class A); etag-guarded updates. New `phone:status` / `phone:closed`. Tested against a mock relay (11 + 7 checks) | not committed yet |
| 2026-11-28 | **Phone upload via Cloudflare relay (any network), relay only:** Worker + R2 deployed and tested live (multipart upload, byte-identical download, token check, limits, cleanup). Desktop client `ipc/phoneRelay.ts` (session, 3 s poll, download to phone inbox, delete, renew before 12 h expiry), `phone:usage` for monitoring, usage line on the phone card. Same-Wi-Fi server removed from `ipc/phoneUpload.ts` at Brendan's request. Worker source in `relay/worker.js`. `.env` needs `MAIN_VITE_RELAY_TOKEN` | not committed yet |
| 2026-11-28 | **Send from phone:** Home session area reorganized (Capture · Import · Phone); first built as a same-network upload page served by the PC (replaced by the relay, above); uploads land in `userData/phone-inbox` and are Quick Imported for the active player, inbox copy deleted after. Own QR generator (`lib/qr/qrcode.ts`, no dependency; verified by decoding with OpenCV, versions 1–14) | not committed yet |
| 2026-11-28 | **Swing Database stage 1:** first-launch folder choice; captures (standard + buffered) and imports saved as `<Player>/<YYYY-MM-DD>/capture.<Angle>.NN[.<Club>].mp4` / `import[.<Angle>].NN.mp4`, Guest when no player; Pro Library downloads go to `<DB>/Tour Library/` with real names; `swing-index.json` records every swing; Active player picker on Capture + Home; Home reads the new layout. New `ipc/swingStore.ts`, `layout/ActivePlayerPicker.tsx`, `layout/SwingRootSetup.tsx` | not committed yet |
| 2026-11-28 | **Quick Import:** drop or pick one or many videos (Home, Analyze, clip panel); each converts in a row (whole clip, 1080p max, all-intra) to `Recordings/<date>/import.NN.mp4` with a progress card and cancel; the first opens in Analyze. Trim & Import kept behind scissors buttons. **Pro Library swings are now optimized after download** (same studio format, 1080p max) so HQ tour clips scrub instantly; older cached downloads get optimized on next open. Shared `encodeStudio()` in `ipc/convert.ts` | not committed yet |
| 2026-11-28 | **Pro Library:** Library tab has a Pro Library / My Folder switch (saved). Pro Library lists the public Swing Database (and its subfolders) through the Drive API key, downloads a swing on first open with a progress bar and cancel, caches it in the app data folder (`pro-library/clips`) so it opens instantly after, falls back to the last list when offline, search + FO/DL filter, Saved badges, Clear saved swings. Angle and club are read from the file name. New `src/main/ipc/proLibrary.ts` | not committed yet |
| 2026-11-28 | **Home redesign:** whole page is an import drop zone (big box when today is empty, slim bar after); quick-action tiles removed; right side = **Ready check** (cameras, capture mode, trigger mic, stream, free disk space), **Player card** (editable profile: handicap, GHIN #, goals, working on, drills, equipment, numbers, notes; per-player sessions, 12-week map, latest swing, compare to last session) and **Activity** (this week vs last, day/week streaks, 18-week session map, swings per week, busiest day, biggest session, camera angles, top players). Profiles saved to `players.json` in the app data folder. **SaS tab** above Settings: sendaswing.com in a locked-down webview with its own saved sign-in | not committed yet |
| 2026-11-24 | Library defaults to `<Drive>:\My Drive\Swing Database` when no folder is chosen; Library clips are added to Analyze's clip panel (no duplicates). Drive API key created and tested; `.env` gitignored, `.env.example` added | not committed yet |
| 2026-11-24 | Fix: Library (non-studio, long-GOP / B-frame) clips glitched while scrubbing. Scrubber now numbers frames in display order and never skips reference frames when decoding | not committed yet |
| 2026-11-24 | Beta fixes: Standard-mode flips now done by ffmpeg on save (full frame rate, studio format; FlipProxy removed); ChunkDemuxer 5 s timer removed; useKeyboardShortcuts registers once. Home tab + camera test confirmed | committed by Brendan |
| 2026-11-24 | Beta sites set (home sim, Granite Links 2 bays, semi-private location); submissions go to Drive `SaS-Desktop` folder | — |
| 2026-11-24 | Decisions: dashes for date folders, MIT license (LICENSE file added), Pro Library from public Drive folder, Send a Swing tab uploads 2 swings + notes to Drive | — |
| 2026-11-24 | Re-planned for a public **Beta 1 by Dec 14**: 3-week plan, cut list, Library + lesson sharing added, promotions put on hold. New decisions D8–D10 | — |
| 2026-11-10 | Home tab (design D chosen from 5 mockups, replacing a first build of B): four big tiles, recent swings, Send a Swing card; Start Screen setting; `fs:list-recordings` IPC | not committed yet |
| 2026-11-10 | Created ROADMAP.md. Confirmed bbgolf and GitHub match at `cfb2fc5` | — |
| 2026-10-29 | Camera Driver Mode: auto-switch to DirectShow after a camera process crash, plus a Standard/Compatibility toggle in Settings | `24b88a3`, PR #21 |
| 2026-10-29 | Camera crash loop fix: guard auto-restore, close permission probe, log crashes | `dc589f7`, PR #20 |
| 2026-10-20 | Planning only: v1 import/folders/player plan, Coach/Student split, v1.1/v1.2/Later roadmap, launch offer | (no code) |
| 2026-10-15 | Recovered the stashed Stream window feature and merged it with the Sep 25 camera work | `09bbdc9` |
| 2026-09-25 | Camera settings saved per camera; buffered capture rewritten (one WebCodecs encoder per camera) | `d1703ea`, `1cb4f04` |
| 2026-09-23 | Hotkeys: Tab toggles Live/Replay, S saves a swing | `d3b5e55` |
| 2026-09-07 | Health check: frame cache rewrite, WebCodecs decoder fix, Import screen, CLAUDE.md added | `73cc0e4`, `90c7cae` |
| 2026-08-31 | Live camera flip H/V, flip baked into recordings, analysis flip button | PR #18, PR #19 |
| 2026-07-25 | Annotation defaults, pan/zoom, right-panel clear | PR #17 |
| 2026-06-06–07 | Library tab + search, recording timers, per-camera settings, faster thumbnails | PRs #13–#16 |
| 2026-05-30–31 | Scrubbing performance, dual-panel analysis, naming, swing tags, drag-and-drop | PRs #2–#12 |
| 2026-04-18 | Initial app: homebrew V1 Pro Studio–style clone | PR #1 |

---

## 5. Chat index (SaS-Desktop project)

| Date | Chat | Outcome |
|---|---|---|
| 2026-11-30 | Launch monitor connectors | GSPro OpenConnect (stand-in + pass-through), Garmin R10 E6, CSV import + watch folder, web inbox built; screen reading next. Brendan to test at BEEF |
| 2026-11-30 | Scorecard algorithm plan + physics | Engine v3 plan (D20) + Stages 1–3 built: birdies physics, handedness/face reading, Target Grade v3 installed (fast-learning targets, filled-in numbers with \*, cause of each miss, session patterns remembered, target tracking). Next: Brendan tests; Stage 4 scratch baseline |
| 2026-11-30 | App art gallery + club badges | ChatGPT art sorted (picks in Drive `Images/AI Generated/SendASwing Art - Picks`); club badges → bags, exact-club file names, every club graded (D19) |
| 2026-11-30 | Roadmap cleanup | Split into Brendan's ROADMAP.md + AI-NOTES.md |
| 2026-11-29 | Dashes vs dots + Profile rework | Dot-date leftovers removed; Profile form trimmed, Scorecard + Swings sections |
| 2026-11-29 | Scorecard onboarding + learning | Intro + 7-iron calibration popups, club tagging, per-golfer scorecard files, learned numbers + furthest-from-usual, Capture widget |
| 2026-11-29 | Roadmap sweep: Library + thumbnails | Streamed thumbnails, My Folder search/filters/sort/compare, empty states, housekeeping |
| 2026-11-29 | Golf Skill Rating into Scorecard + sim tile research | Engine installed + verified against the doc; Live/Test UI; 12 sim data-tile layouts for screen scan |
| 2026-11-29 | Favorites, golfer rows, Scorecard frame | Favorites-only Library tab, stars on thumbnails, golfer rows on Home, Profile below SaS, Scorecard tab scaffold |
| 2026-11-29 | Swing Database stage 2 + Home golfer filter | My Swings, favorites, rename on retag, rescan, grouped clip panel, golfer filter/tags |
| 2026-11-29 | Home v3 + Profile tab + launch flow | Header + strip + collapsible panel; Profile tab; required first profile; Who's hitting |
| 2026-11-28 | Home page redesign + SaS tab | Built the redesign, player profiles, SaS tab |
| 2026-11-24 | Beta re-plan | Rewrote this file around a Dec 14 beta; decided D1, D2, D8, D10 |
| 2026-11-10 | [Home page for recorded files](https://claude.ai/chat/a9f28826-9b2b-4890-aac5-6192c35d4067) | Five mockups; built B, then switched to D. Awaiting Brendan's test |
| 2026-11-10 | [Roadmap.md for development planning](https://claude.ai/chat/aa9f2a11-2a29-4dd2-8694-0062a5c32a95) | Created this file |
| 2026-10-29 | [Electron camera crash on live feed](https://claude.ai/chat/97c5db7b-9c69-4522-a1f6-07feca187220) | PRs #20 and #21. Awaiting garage test |
| 2026-10-20 | [To-do list before installer](https://claude.ai/chat/786c52a4-3d11-4e47-bc48-fc9fa391dee9) | Built the v1 / v1.1 / v1.2 / Later plan |
| 2026-10-15 | [OpenFlight background check](https://claude.ai/chat/1efc6f16-080d-49dd-a3e5-c9953399d248) | Integration ideas in the parking lot |
| 2026-10-15 | [SAS-desktop GitHub sync](https://claude.ai/chat/26b0e8d0-7c20-4601-8aee-341c9075c86c) | Restored the stashed Stream window, pushed `09bbdc9` |

---

## How to keep these files useful

- **Brendan's `ROADMAP.md`:** remove items once done (don't leave ticked boxes), add his bugs, move items between sections. One line per item; no file paths or code names unless he has to type them. New ideas get one line under **Ideas**.
- **This file:** a change-log line at the end of every session; update the decisions table when something is decided; add a chat-index line.
- **`CLAUDE.md`:** technical rules and gotchas only.
