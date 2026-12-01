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

- [ ] **Read the sim screen — GSPro at home:** Settings → Launch Monitors → Read the sim screen → GSPro, pick the projector screen, press **Check tiles now**. If a popup asks for tiles, change them in GSPro. Then hit 5 shots → each lands in the Scorecard once, numbers match GSPro
- [ ] **Read the sim screen — Trackman at GLGC:** same with Trackman (TPS or Range) on the bay PC

### Clean-up from the first-time test (Dec 1)

**First launch**
- [ ] Swing Database folder screen: a normal "choose a folder" step — drop the file-path diagram
- [ ] Create your profile: only **name, email and right/left-handed** are required
- [ ] Create your profile: add the **bag setup** (optional) above the "Keep me signed in" switch, which moves below the fields · skipped = default bag

**Capture**
- [ ] First-time tips by the tags: tag the camera angle and club · file names change when the tags change

**Library**
- [ ] Opens on **Pro Library** by default
- [ ] Small note at the top of Pro Library: "Click a tour swing to download and analyze it"

**Profile**
- [ ] Wider page so 14 club badges fit on one line; a 15th club starts a second line

**Settings**
- [ ] Group the page into fold-open sections by category
- [ ] Launch Monitors section lower down the page

### Bugs found
*(write them here as you test: what you did, what happened)*

-

---

## 2. Build the installer · Dec 8–13

**You**
- [ ] Look at the Granite Links bay PCs: Windows version, can you install programs (admin), cameras plugged in, internet access
- [ ] *Optional:* art for the Scorecard intro popup (a placeholder is there now)

- [ ] ⚠️ **Before building the installer:** wipe the test data (or point the app at a fresh Swing Database folder) so the first-launch screens and intro popups show again — test them once more before compiling

**Claude**
- [ ] Version `1.0.0-beta.1`, "Beta 1" shown in the title bar
- [ ] "Open log folder" button in Settings, so testers can send you logs
- [ ] Shrink the installer (move packages it doesn't need)
- [ ] Build the installer → you install it on the *other* PC and spot-check: Home, Capture, Import, scrubbing, Library, Scorecard
- [ ] One-page tester note: how to install (Windows will warn "unknown publisher": click **More info → Run anyway**), what to try, how to report problems

---

## 3. Ship Beta 1 · Mon Dec 14

- [ ] Put the installer on GitHub as release `v1.0.0-beta.1`
- [ ] Install on your home sim, then the **2 bays at Granite Links**
- [ ] Semi-private location after the first round of fixes
- [ ] Start a feedback list (bottom of this file)

**If time runs short, cut:** the log-folder button. **Never cut:** the test pass, the installer test on the second PC.

---

## 4. After the beta → v1.0 · January

- [ ] Fix what testers report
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

- **Scorecard:** high-score test · pop-out Scorecard window · estimate clubs a golfer hasn't hit yet · group shots by numbers when no club is picked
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
