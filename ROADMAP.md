# Sendaswing Desktop — Roadmap

> **What this file is:** Brendan's planning doc: where the app is headed, what's next, open
> decisions, the idea parking lot, and a running change log. It's built to travel: paste or
> attach it to any new chat or agent and they're up to speed in a couple of minutes.
>
> **What it is not:** the technical guide. Architecture, code rules and gotchas live in
> [`CLAUDE.md`](CLAUDE.md). This file says *what* and *why*; CLAUDE.md says *how*.
>
> **Last updated:** 2026-11-29 · **GitHub `main`:** `cfb2fc5` · **Version:** 1.0.0 (pre-release, not tagged) · **License:** MIT
>
> **🎯 Current goal: public BETA installer by Mon Dec 14, 2026.** Solidify what exists, tighten
> the Library (connect the public Google Drive "Swing Database"), and package it. Online lessons
> use the live sendaswing.com in the SaS tab; the in-app Send a Swing upload tab comes after v1.
> Payments, promotions and giveaways are on hold.

---

## 1. Agent quickstart (read this first)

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

**The beta rule:** until Dec 14, only work on items in section 3. Anything else goes in the
parking lot (section 7).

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
5. One feature or bug per chat. At the end of each session, update the **Change log** below.

**Things that have bitten us before**
- Windows files are CRLF. Strip `\r` before diffing against a Linux clone, or every file looks changed.
- GitHub Desktop once **stashed** a whole feature during a pull (the Stream window, Oct 2026). If local and GitHub "should" differ but don't, check *Stashed Changes*.
- The cloud sandbox usually can't reach npm, so it can't run `tsc` or `npm run build`. Say so, and have Brendan run the typechecks.
- Clone with `GIT_LFS_SKIP_SMUDGE=1`.

---

## 2. Where things stand (Nov 24 2026)

- ✅ **Home tab (design D)** tested and committed (Nov 24).
- 🟡 **Home v3 + Profile tab + launch flow** built Nov 29, waiting on Brendan's test: player header across the top, Capture · Import · From phone strip under it, session history + collapsible right panel (Ready check, player's practice, Activity). New **Profile** sidebar tab (inline editing, no popup). First launch = Swing Database folder → create your profile; later launches ask "Who's hitting today?" unless the player chose Stay signed in. Guest allowed.
- 🟡 **SaS tab** (Nov 28) shows sendaswing.com in the app.
- ✅ **Cameras** confirmed working after the Oct 29 crash fix (PRs #20, #21).
- ✅ Oct 20 import/folders/player plan: built as the **Swing Database** (Nov 28–29). **D1 = dashes (`2026-12-01`)** everywhere: captures, Quick Import and Trim & Import all write `<Player>\2026-12-01\…`. The only dot-date code left reads legacy pre-Nov-28 files (checked Nov 29).
- ✅ Working in real use: buffered capture + trigger mic, `.mov` import/convert, Stream window.
- ✅ Installer config is mostly ready: `electron-builder.yml` builds an NSIS installer and already unpacks ffmpeg/ffprobe. Missing: `build/icon.ico`, `author`, a test build.

---

## 3. NOW: Beta 1 — target Mon Dec 14

**Version:** `1.0.0-beta.1` · **Who gets it (D9):** Brendan's home simulator (BEEF) + bbgolf laptop → the **2 simulator bays at Granite Links** → later the **semi-private commercial location** (less used, can be set up)

### Week 1 · Nov 24 – 30 (Thanksgiving week: keep it light)
- [x] **Test + commit the Home tab** on bbgolf (`npm run typecheck:web`, `npm run typecheck:node`, `npm run dev`), push, pull on BEEF
- [x] **Garage test on BEEF:** Camera Driver Mode (cameras open, Compatibility mode holds) + buffered capture re-check (~60 fps preview, pre-roll timing)
- [x] Decide D1 (dashes), D2 (MIT), D8 (public Drive link), D10 (Send a Swing tab → Drive)
- [x] Decide D9: home sim first, then Granite Links' 2 sim bays, then the semi-private location
- ~~Brendan sends the lesson form field list~~ *(not needed for beta: Send a Swing tab moved after v1)*
- [x] Brendan creates a free Google Cloud project + **API key** (Drive API, read-only) for the Pro Library. Key lives in a gitignored `.env` (`MAIN_VITE_GDRIVE_API_KEY`) on each PC; template in `.env.example`. Tested Nov 24: lists the Swing Database folder
- [x] Submissions folder: Drive [`SaS-Desktop`](https://drive.google.com/drive/folders/1sjiCKkA-Mb2VdkQUU-wT2z1Zr5S0I_Ek) (private, owned by brendan@bbgolf.academy)
- [x] Add MIT `LICENSE` file + `license` field in package.json
- [ ] **Test the Home redesign + SaS tab** (built Nov 28): `npm run typecheck:web`, `npm run typecheck:node`, `npm run dev`. Check: drop a video on Home, SaS tab signs in and stays signed in after restart, add/edit/delete a player, session map click opens that day

### Week 2 · Dec 1 – 7 — Solidify
**Import (simplified for beta)**
- [x] **Quick Import** button: whole clip, downscaled to 1080 if larger, default quality, opens straight into Analyze *(Nov 28, needs testing)*
- [x] **Trim & Import** button: today's trim screen (scissors button on Home and in Analyze's clip panel)
- [x] Multi-file: Quick Import converts them all in a row (progress card bottom-right, first one opens). *(Trim & Import stepping through files "2 of 5" → after beta)*
- [x] Imports named `import.01.mp4`, `import.02.mp4` … in that day's folder (`<Player>\2026-11-28\`). Trim & Import uses the same folders and names (club-tagged: `Driver-FO-01.mp4`)
- [x] Make Import obvious: Home's Today area is a drop zone (whole page accepts drops) with Capture + Import buttons *(Nov 28)*
- [x] Home's drop zone and Import button use Quick Import (so do Analyze's drop and clip-panel Open)

**Swing Database (D13) — stage 1 built Nov 28, needs testing**
- [x] First launch asks where the **Swing Database** folder lives (suggests `Documents\Sendaswing Swing Database`); Settings → Swing Database Folder changes it
- [x] Layout **Player → Date**: `<DB>\John Smith\2026-11-28\capture.FO.01.Driver.mp4`, `import.01.mp4`, `import.FO.02.mp4`; no player = `Guest\`
- [x] **Tour Library** folder in the DB: Pro Library downloads saved with their real names (Drive subfolders mirrored), optimized, thumbnails in Explorer
- [x] `swing-index.json` in the DB root (text index like V1's): every capture/import/tour swing recorded with player, date, angle, club, number, original name; room for favorites/tags/notes
- [x] **Active player** picker on Capture and Home (Guest + saved player profiles): captures and imports go to that player's folder
- [x] Home reads the new layout (Tour Library left out of Today)

**Send from phone (built Nov 28, needs testing)**
- [x] Home's session area reorganized: **Capture · Import from this PC · Send from phone** side by side when today is empty; slim bar with a **Phone** popover once swings exist; Active player picker in the header
- [x] **Phone upload through the Cloudflare relay** (any network: Granite's wired bay PCs vs. guest Wi-Fi, or cellular): QR code → upload page on the phone → Quick Imported for the active player. Worker `sendaswing-relay` + R2 bucket `sendaswing-relay` on Brendan's free account (code in `relay/worker.js`). **Generate QR code** button (placeholder QR until clicked, so idle PCs never touch the relay); the code closes itself after **15 quiet minutes** (a phone opening it or sending restarts the clock) or with Close. Limits: **400 MB per code**, 40 videos per code, codes last 2 h max, 5 GB waiting on the relay in total, R2 deletes anything over 1 day old. While open, the PC checks every 3 s with one cheap R2 read (the waiting-file list lives in the session's own file, no bucket listing), downloads, deletes from the relay. **Relay only** (Brendan, Nov 28: the same-Wi-Fi server was removed; if Cloudflare is down, phone upload is just off). Needs `MAIN_VITE_RELAY_TOKEN` in `.env` on each PC. Monitor in the Cloudflare dashboard (Workers → sendaswing-relay → Metrics; R2 → sendaswing-relay)

**Swing Database — stage 2 (built Nov 29, needs testing)**
- [x] Home: From phone opens straight to a QR code; **System Check** (was Ready check) adds CPU / RAM / GPU usage *(Nov 29)*
- [x] Club-tagged swings named `<Club>-<Angle>-NN` (captures, imports, trims); untagged keep `capture.`/`import.` names *(Nov 29)*
- [x] **My Swings** in Library: filters (player, date range, angle, club, favorites, captures/imports, tags), search, sort; open one or pick two to compare
- [x] ⭐ **Favorites**: star on cards, in Analyze's toolbar, **F** key while scrubbing
- [x] Tag edits saved to the index; changing **angle/club/player** renames/moves the file (both angles of a swing together)
- [x] **Rescan**: rebuild/repair the index from the folders (files moved or renamed outside the app)
- [x] Analyze clip panel: today expanded, past days collapsed, newest first
- [x] Home session history: **All golfers / pick a golfer** filter (Today + Earlier); Earlier rows tagged with that day's golfers, "4+ users" when 4 or more
- [x] Library **My Swings → Favorites** (only starred swings, incl. Tour Library); star top-left on every swing thumbnail; angle + club tags under the thumbnail next to the time *(Nov 29)*
- [x] Home days as collapsible **golfer rows** with sideways-scrolling swings; rows start closed *(Nov 29)*
- [x] Sidebar: Profile moved below SaS; **Scorecard** tab framed (engine not installed) *(Nov 29)*
- [x] **Scorecard: Golf Skill Rating v2 installed** (golf-flight-rankings): live/final shot grades, warm-up baseline, Live/Test modes, per-club session grades, overall grade, Check-club flag *(Nov 29, needs real-session testing)*
- [ ] Scorecard: tune the grade curves on real sessions (doc assumptions A1–A8, B1 — all in `TUNING` / `CLUB_TABLE`); decide the open questions in the Golf Skill Rating doc (club-check hold-out, 70/30 and 65/15/15/5 splits, target line, data source)
- [x] **Scorecard onboarding + learning** *(Nov 29)*: first-launch intro popup + "3 swings with a 7 iron" calibration prompt; club picker tags every shot; personal `scorecard.json` in the golfer's folder + one per dated session folder, updated every shot; learns each golfer's numbers per club (known after 3 shots) and points out the numbers furthest from usual; small Scorecard widget on the Capture screen
- [x] **Profile rework, part 1** *(Nov 29)*: form trimmed to basic info + handicap + coaching (working on, notes); new auto sections: **Scorecard** (sessions, grades, clubs known, per-club carry/ball speed/launch/spin + shot shape/miss) and **Swings** (clips, captured vs imported, favorites, club + angle mix). Old typed fields kept read-only under "Earlier notes"
- [ ] 🎨 **Scorecard art:** Brendan to supply the illustration for the intro popup (placeholder SVG in `scorecard/ScorecardIntro.tsx`, marked `ART:`)
- [ ] Scorecard: screen scan feeds the Capture widget automatically while the sim runs (cameras first: low priority, throttled, never opens cameras)
- [ ] Scorecard: optional pop-out Scorecard window (like the Stream window) instead of the widget
- [ ] Scorecard: **High-score test** — Brendan's custom repeatable test with a high-score board (button stubbed in the header)
- [ ] Scorecard: expected numbers for **every club** — "Your numbers" table grows as clubs are hit; later use it to fill gaps (estimate unhit clubs) and flag gapping problems
- [ ] Scorecard: auto-group shots by launch/spin/smash when no club is entered (doc Live mode; not built yet — club is required for now)
- [ ] Scorecard: **Screen scan** — capture the sim window after each shot, OCR the tiles using `lib/scorecard/simLayouts.ts` (12 sim layouts researched Nov 29), one-time drag-to-calibrate per bay. GSPro first (garage)
- [x] Housekeeping: delete unused `library/MySwingsPane.tsx`, `home/PlayerCard.tsx`, `home/PlayerEditor.tsx` *(Nov 29)*

**Fixes that matter for beta testers**
- [x] Flipped Standard-mode recordings drop frames at 120 fps (`FlipProxy`): flip in ffmpeg like Buffered mode *(done Nov 24, needs a garage test with a flipped camera)*
- [x] Remove the leftover 5 s `setTimeout` in `ChunkDemuxer.load`
- [x] `useKeyboardShortcuts` re-registers on every render
- [x] Library/ClipBrowser thumbnails via `sas-media://` instead of buffer copies (speed with big folders) *(Nov 29, Home too)*
- [x] Confirm an iPhone HEVC `.mov` imports fine through ffmpeg. If so, **drop** the HEVC warning item *(converted fine, Nov 29: warning dropped)*
- [x] Housekeeping: fix the stale OneDrive path in CLAUDE.md *(Nov 29)*
- [x] Library clips (raw phone/tour video) glitch while scrubbing: display-order frame numbers + no skipped reference frames *(Nov 24)*

### Week 3 · Dec 8 – 13 — Library + lesson sharing + packaging
**Tighten up the Library**
- ~~Library folders list (more than one folder)~~ *(dropped Nov 29: Favorites + Pro Library + one folder is enough)*
- [x] *(built Nov 28, pulled forward from week 3; needs testing)* **Pro Library** from the public Drive folder [Swing Database](https://drive.google.com/drive/folders/1cfkXZyQq5o1KNRkCHqPYoGVVZrlWBQHN) (anyone-with-link, view): the app lists its subfolders/videos with the API key, downloads a clip only when opened, and caches it locally so it opens instantly next time. Brendan adds videos in Drive as usual; every install sees them
- [x] On Brendan's own PCs, a local folder (e.g. `G:\My Drive\Swing Database`) can still be used as the My Folder folder
- [x] Search by name, angle (FO/DL) and club; sort newest/oldest *(Favorites + My Folder, Nov 29)*
- [x] Open from Library → Analyze, or send two clips to Compare *(Favorites + My Folder, Nov 29)*
- [x] Empty states that explain what to do ("Pick a folder" / "Connect the Pro Library") *(Nov 29: Choose folder… in the tab, no-favorites help, filter misses)*

**Send a Swing tab** — ✂️ **moved after v1** (Brendan, Nov 29): for the beta, students use the real sendaswing.com in the **SaS** tab (it already works). The plan (up to 2 swings + lesson notes → Brendan's Drive via Apps Script, D10/D11/D12) waits for the post-v1 SaS rebuild; see section 5.

**Package it**
- [ ] `build/icon.ico` (Brendan supplies 256×256), `author` in package.json, move renderer-only deps to devDependencies
- [ ] About box / title bar shows "Beta 1" and the version
- [ ] "Send logs" or "Open log folder" in Settings (electron-log already writes them) so testers can report problems
- [ ] `npm run dist` → install on the *other* PC → check Home, Capture, Import, scrubbing, Library, Export Lesson in the installed app
- [ ] Install on the Granite Links sim bay PCs (check: Windows version, cameras attached, admin rights to install, how they reach the internet)
- [ ] Short tester note: install steps (incl. the Windows SmartScreen "More info → Run anyway" step, since the installer isn't code-signed), what to test, how to send feedback

### Dec 14 · Ship Beta 1
- [ ] Tag `v1.0.0-beta.1` on GitHub and attach the installer to a GitHub Release
- [ ] Install at Granite Links bays; schedule the semi-private location after the first round of fixes
- [ ] Start a "Beta feedback" list in section 7

### ✂️ Cut from beta (moved later — chop more here if time runs short)
- Trim & Import multi-file stepping ("2 of 5")
- Setting for which import runs on drag-and-drop (Quick is the default)
- Stream window OBS tuning beyond "it works" (Brendan uses it; testers likely won't)
- Coach/Student mode split, payments, launch offer and giveaways (→ v1.1)
- Coach-side Export Lesson (annotated video + voice-over back to the student) (→ parking lot)
- Students tab (→ v1.2)
- Send a Swing upload tab: after v1, with the SaS rebuild (SaS tab shows the live website for beta)
- Multi-folder Library (dropped)

**If week 3 slips, cut:** the Send logs button. **Never cut:** Home commit, camera test, Quick Import, installer test.

---

## 4. Next: v1.0 final (Jan 2027, after beta feedback)

- [ ] Fix what beta testers report
- [ ] Trim & Import multi-file stepping; drag-and-drop import setting
- [ ] Stream window in OBS with GSPro fullscreen: smoothness, FO/DL replay sync, CPU load
- [ ] Tag **v1.0**

## 5. Then: v1.1 (Coach / Student modes + launch offer)

- [ ] First-launch welcome screen: **"I'm a coach / I'm a student"** (changeable in Settings)
- [ ] **Student mode:** Capture, Import, Analyze, SendaSwing tab. No Students tab
- [ ] **Coach mode:** everything, free and open source for any instructor
- [ ] **Send a Swing tab** (moved from beta): up to 2 swings + lesson notes → Brendan's Drive (Apps Script; D10–D12), built with the SaS rebuild
- [ ] **Send a Swing tab, phase 2:** payment before upload (ties into the website overhaul); sendaswing.com account login. *(In-app view of the site already exists: SaS tab, Nov 28)*
- [ ] Student onboarding: sendaswing.com registration → streamlined purchase (ties into the website overhaul)
- [ ] *Maybe:* "Send to SendaSwing" button on a clip
- [ ] **Launch offer (on hold):** first **N** players get a free swing analysis, live "32 of 50 claimed" counter on Home, deadline, follow-up discount code

## 6. Later: v1.2 (Students tab) and beyond

- [ ] Students tab: create/edit/archive students; Player dropdown pulls from it; renaming renames folders. **Build on the Home player profiles** (`players.json`, `store/playerStore.ts`, Nov 28) instead of starting over
- [ ] "All swings" per student, reference swing, first-vs-latest comparison
- [x] Profile fields: basics + handedness · handicap + GHIN number, home course · usual miss, ball flight, goals, working on · equipment · launch numbers · notes + drills *(Home player card, Nov 28)*
- [ ] Student "looking for a coach" opt-in on sendaswing.com; **coaches pay for access to that list**; app stays free
- [ ] Coach accounts via sendaswing.com login; sync with the client portal

---

## 7. Idea parking lot (not scheduled)

| Idea | Notes | Source |
|---|---|---|
| OpenFlight shot data on clips | Listen for OpenFlight's Socket.IO `shot` events, stamp clips with ball/club data, overlay while scrubbing. Network-only to avoid AGPL | Oct 2026 |
| Data-driven shot tracer | Draw a tracer from real launch/carry data (OpenTrace is MIT) | Oct 2026 |
| GC3 numbers on clips | Manual entry first, sync later | v1.2 ideas |
| Android capture app | Bare React Native + vision-camera. Scaffolded, **paused until Desktop v1 is stable** | Jul 2026 |
| Faster shutter in the garage | After more lighting above the FO camera, step 1/128 → 1/250 → 1/500 → 1/1000 | Sep 2026 |
| FO + DL pair import | Select 2 files → FO + DL of one swing → open side by side | Oct 20 |
| SendaSwing tab start page | Normal landing page vs a special `/app` page; editable allowed-sites list. Mockup E | Nov 10 |
| Auto-update | electron-updater from GitHub Releases, so testers don't reinstall by hand | Nov 24 |
| Coach Export Lesson | Analyze → render clip(s) with drawings + optional voice-over to `.mp4` → share back to the student (Drive link or sendaswing.com) | Nov 24 (was the first guess at "lesson sharing") |
| GHIN handicap sync | No public GHIN API. The USGA's **Golfer Product Access (GPA) program** licenses handicap lookup to approved third-party golfer apps: apply if worth it. Profiles already store the GHIN number + when the index was last changed | Nov 28 |
| Player profiles sync | Share `players.json` between PCs (BEEF, bbgolf, the bays) and/or the client portal / sendaswing.com accounts | Nov 28 |
| Code signing | Removes the SmartScreen warning. Costs money per year; worth it before a wide public release | Nov 24 |

**Beta feedback** *(add tester reports here after Dec 14)*

---

## 8. Open decisions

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
| D10 | Beta online lessons | Send a Swing tab: up to 2 swings per session + lesson notes → new folder in Brendan's Google Drive. Payments later | Nov 24 |
| D13 | Swing storage | **Swing Database** folder chosen at first launch. **Player → Date** folders, readable names (`capture.FO.01.Driver.mp4`, `import.01.mp4`), `Guest` when no player, **Tour Library** folder for Pro Library downloads (real names). Index = `swing-index.json` text file in the root (like V1's), names alone are enough to rebuild it. Existing recordings can be wiped (no migration) | Nov 28 |

---

## 9. Change log (newest first)

*One line per meaningful change. Agents: add an entry at the end of every session.*

| Date | Change | Commit / PR |
|---|---|---|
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

## 10. Chat index (SaS-Desktop project)

| Date | Chat | Outcome |
|---|---|---|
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

## How to keep this file useful

- **New idea?** Add it to the parking lot (section 7) with a source and date. During the beta push, that's where it stays.
- **Decided something?** Update section 8, put the item in the right section, and add a change-log line.
- **Finished something?** Tick the box and add a change-log line with the commit or PR.
- **Technical rule or gotcha?** It goes in CLAUDE.md, not here.
- Keep it short. If a section grows past a screen, summarize the old parts.
