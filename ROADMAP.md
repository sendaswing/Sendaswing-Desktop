# Sendaswing Desktop — Roadmap

**Goal: Beta 1 installer on Mon Dec 14, 2026.** Everything planned for the beta is built. What's
left: test it, fix what breaks, build the installer, install it at the bays.

*Updated Dec 1 2026. Done items are removed (history is in AI-NOTES). This is Brendan's list. Claude's notes, decisions and change log are in
[`AI-NOTES.md`](AI-NOTES.md); code rules are in [`CLAUDE.md`](CLAUDE.md).*

---

## 1. Test what's built · Dec 1–7

Before testing, in VS Code: `npm run typecheck:node`, `npm run typecheck:web`, then `npm run dev`.
When something works, tell Claude and it comes off the list. Anything broken goes in **Bugs found** below.

- [ ] **Capture at the garage (BEEF):** Buffered swing saves both angles and replays · Standard mode with a flipped camera records smoothly at full frame rate *(cameras known to work — test on BEEF with the installer)*
- [ ] **Scorecard:** both popups work — maybe edit their wording/art later · enter 3 shots → "Your numbers" fills in · Scorecard panel shows on Capture · club picker shows your bag's badges · a 52° or a 4H gets graded too
- [ ] **Profile:** Scorecard and Swings sections fill in · only basic info / handicap / coaching to type *(more work wanted — see Profile + scoring below)*
- [ ] *Optional, new:* **Launch monitors** (Settings → Launch Monitors, everything starts off). At BEEF: turn on **Garmin R10**, in the Garmin Golf app pick E6 Connect with the IP/port shown → hit a few → shots appear in the Scorecard under the R10's club. Then try **GSPro OpenConnect → In front of GSPro** (set your connector's port to 9921) and check GSPro still plays every shot. Press **Test** on each to check the link
- [ ] Commit + push in GitHub Desktop, then pull on BEEF

### Changes wanted from testing

- [ ] **Home theme:** update Home to the new look (forest green + gold, like the Scorecard)
- [ ] **Profile + scoring** *(next, once the test list above is done)*: use the Scorecard to summarize each session and the golfer's whole profile · keep **records**: fastest ball speed, longest carry, highest score, number of 100s (per club and overall)

- [ ] **Scorecard after the GSPro session (Dec 1):** pick a shot → **More numbers** shows Face angle, Club path, Face to path with a * · "What happened" starts with the shot's shape (e.g. "Push draw that over-curved") · Strike shows **—** not 0 · no-club shots have no Flight score · club + session summaries say how the ball curved
- [ ] **Scorecard header:** no Live/Test switch any more · **Combine test · Coming soon** button is greyed out · a new club's target moves to your own carry within ~3 shots
- [ ] **Shot + swing together (BEEF):** Buffered capture with screen reading on → hit a few → each one says "Shot tied to swing N" · open a swing in Analyze → its numbers + grade sit in the bottom bar, click it for the details popup · a swing with no shot shows the Scorecard strip instead
- [ ] **Scorecard footer + popup (Capture and Analyze):** club picker sits just left of the Scorecard strip · click the strip → the popup opens above it (‹ › through shots, click away or Esc closes) · no club picked → "looks like a 7i" on each shot · All-time rating shows in the strip, popup and Scorecard tab
- [ ] **Costing you the most:** once a club has 20 shots on this PC (any golfers), the popup and the club's summary list the numbers costing the most points vs everyone's good shots (e.g. "smash 1.28 vs 1.37 on good shots −6")
- [ ] **Profiles:** a second profile with the same email is refused · Right/Left-handed are two buttons and must be picked · a profile without it gets asked in the Scorecard
- [ ] **Read the sim screen — Trackman at GLGC:** Settings → Launch Monitors → Read the sim screen → Trackman (TPS or Range) on the bay PC → **Check tiles now** → hit 5 shots, each lands in the Scorecard once *(GSPro at home works ✓ Dec 1)*

### Clean-up from the first-time test (Dec 1) — built, check it

Do the user data wipe again first so you see the first-launch screens.
- [ ] **First launch:** folder step is a plain folder box + Browse… · Create your profile: name, email and handed are required (marked *) · bag setup (optional) sits above "Stay signed in", which is now below the fields · skip the bag → default bag
- [ ] **Capture:** a tip pops up over the club picker and one over CAM 1's angle buttons · "Got it" hides each for good
- [ ] **Library:** opens on Pro Library (now the first tab) with the note at the top
- [ ] **Profile:** page is wider · 14 clubs fit on one line, a 15th starts a second line
- [ ] **Settings:** fold-open groups (General, Folders, Capture, Hotkeys, Stream Window, Launch Monitors last) · the app remembers which ones you left open

### Bugs found
*(write them here as you test: what you did, what happened)*

-

## 1b. Fix before Beta 1 · Dec 2–10 *(from the Dec 2 review)*

Claude builds these one at a time; you test each one.

- [ ] **Imports stay with their golfer.** Drop 5 videos as Mike, switch to Sarah while they convert → all 5 are Mike's. The import card shows "→ Mike". Phone videos go to whoever was picked when the QR code was opened *(built Dec 2 ✓ typechecks — keep testing in the beta)*
- [ ] **Phone videos can't get lost.** Removed from the relay only after the import works; close the app mid-import → on restart it finishes *(built Dec 2 ✓ typechecks — keep testing in the beta)*
- [ ] **Wrong golfer? Fix it.** Switch golfer during a session · in session history, move a whole session or single swings to another golfer (files, folders and that day's scorecard move too) · renaming a golfer renames their folder and files *(built Dec 2 ✓ typechecks — more testing at Granite)*
- [ ] **Login + shared PCs** *(built Dec 2 night — test it)*: one login list (names + all-time rating medallion, New player, Guest) at launch, from the gold **Log in** banner on Home, Switch, and Capture's gold player box · **Log out** button on Home · golfers not set to stay signed in are logged out after 30 min idle (hitting counts as activity) · new profiles need name + handed, email optional · new profiles start with "stay signed in" off
- [ ] **Profile saves are safe** *(built Dec 2 night — test)*: saves go one at a time · last good copy kept as `players.json.bak` · an unreadable players.json is set aside (never overwritten) and the backup loads · a failed save says so and the screen goes back
- [ ] **Real frame rate** *(built Dec 2 night — test on BEEF)*: every Standard recording is now converted to the studio format like Buffered (scrubs smoothly), at the frame rate the camera REALLY delivered (counted from the file). A camera delivering well under its setting (e.g. 60 of 120 in low light) shows a warning
- [ ] **Failed saves say so** *(built Dec 2 night)*: disk full / folder missing / conversion failed → a red message instead of "saved"; raw footage is kept as `*.unconverted.*` beside the swings instead of deleted (Standard and Buffered)
- [ ] **One test command** *(built Dec 2 night)*: run `npm install --legacy-peer-deps` once (adds `tsx`), then `npm test` runs all the built-in checks and stops on a failure · `npm run lint` removed (ESLint was never set up)
- [ ] **Version + Open log folder** *(built Dec 2 night)*: version is `1.0.0-beta.1`, "Beta 1" in the title bar (hover = build: git commit + date) · Settings → **About & help**: version, build, PC, Swing Database, **Open log folder**, **Copy diagnostics** · every crash and screen error now goes to the log, with a "Something went wrong · Reload" page

Decided: drawings stay on a clip while the app is open, clean after a restart · phone-relay per-PC keys wait until after Beta 1 (before the semi-private round)

---

## 2. Build the installer · Dec 8–13

**You**
- [ ] Look at the Granite Links bay PCs: Windows version, can you install programs (admin), cameras plugged in, internet access
- [ ] *Optional:* art for the Scorecard intro popup (a placeholder is there now)

- [ ] ⚠️ **Before building the installer:** wipe the test data (or point the app at a fresh Swing Database folder) so the first-launch screens and intro popups show again — test them once more before compiling

**Claude**
- [x] Version `1.0.0-beta.1`, "Beta 1" shown in the title bar *(done Dec 2)*
- [ ] Shrink the installer (move packages it doesn't need)
- [ ] Build the installer → you install it on the *other* PC and spot-check: Home, Capture, Import, scrubbing, Library, Scorecard
- [ ] One-page tester note: how to install (Windows will warn "unknown publisher": click **More info → Run anyway**), what to try, how to report problems

---

## 3. Ship Beta 1 · Mon Dec 14

- [ ] Put the installer on GitHub as release `v1.0.0-beta.1`
- [ ] Install on your home sim, then the **2 bays at Granite Links**
- [ ] Semi-private location after the first round of fixes
- [ ] Start a feedback list (bottom of this file) · first round is mostly **staff** (they make their own profiles, give direct feedback, and pile up swings to stress-test the system) · keep testing: imports keep their golfer, phone uploads, moving sessions/swings

**Never cut:** the log-folder button, the test pass, the installer test on the second PC.

---

## 4. After the beta → v1.0 · January

- [ ] Fix what testers report
- [ ] **Home: filters + search** by tags and by student (golfer), like Library → Favorites has
- [ ] Scorecard: tune the grades on real sessions
- [ ] Scorecard: try the new grading — enter a few 7-irons (some pulled with a closed face) and check: each shot's "What happened" names the cause, numbers the sim didn't give show with *, the session summary names the pattern, the club card shows the target. Next day: it remembers
- [ ] Scorecard: hit a baseline test session (every club) so the app has your scratch numbers to start from
- [ ] Scorecard: read the numbers off the sim screen automatically (for monitors with no open connection — listed in Settings as "Coming soon")
- [ ] Stream window: real OBS test with GSPro fullscreen
- [ ] Trim & Import several files in a row ("2 of 5")
- [ ] Release **v1.0**

## 5. Later

- **v1.1:** "I'm a coach / I'm a student" choice at first launch · Send a Swing upload tab (swings + lesson notes, with the website rebuild, payments later) · launch offer (on hold)
- **v1.2:** Students tab (built on today's profiles) · first-vs-latest swing comparison · coaches pay to see students looking for a coach

---

## Ideas (not scheduled)

- **Scorecard:** Combine test (a set test like the Trackman Combine; button already shows Coming soon) · pop-out Scorecard window · estimate clubs a golfer hasn't hit yet · group shots by numbers when no club is picked
- **Scorecard that teaches itself:** shots from every golfer (Granite Links bays, home sim) go to sendaswing.com, the scoring re-tunes itself from them, and every app gets the update · live stats page on the site
- **Shot data on video:** OpenFlight or GC3 numbers stamped on clips · shot tracer drawn from real numbers
- **Lessons:** export an annotated video with voice-over to send back to a student
- **Import:** pick an FO + DL pair and open them side by side
- **Install:** auto-update · code signing (removes the Windows warning, costs yearly)
- **Players:** GHIN handicap lookup (needs USGA approval) · share profiles between PCs
- **Garage:** faster shutter once more light is up (1/250 → 1/1000)
- **First-launch tour** of Capture / Import / Analyze
- **Android capture app** (paused until v1 is solid)

## Still to decide (after v1)

- Lesson notes fields for the Send a Swing tab
- Folder name for student submissions in Drive
- Launch offer: how many, deadline, when
- Coach pricing: pay to see the student list, or a trial

## Already decided (don't revisit)

Dates in folders use dashes (`2026-12-01`) · Clubs are the badge set: each player has a bag (any number of clubs), files are named by the exact club (`7i-FO-01`), every club gets graded and learns on its own · MIT open-source license · Swing Database: one folder, Golfer → Date · Pro Library reads your public Drive folder · Phone upload goes through the Cloudflare relay only · Library keeps Favorites + Pro Library + one folder · SaS tab shows the live website until after v1 · Beta order: home sim → Granite Links → semi-private

---

## Beta feedback
*(after Dec 14: who, what happened, fixed?)*

-
