# Sendaswing Desktop — Roadmap

**Goal: Beta 1 installer on Mon Dec 14, 2026.** Everything planned for the beta is built. What's
left: test it, fix what breaks, build the installer, install it at the bays.

*Updated Nov 30 2026. This is Brendan's list. Claude's notes, decisions and change log are in
[`AI-NOTES.md`](AI-NOTES.md); code rules are in [`CLAUDE.md`](CLAUDE.md).*

---

## 1. Test what's built · Dec 1–7

Before testing, in VS Code: `npm run typecheck:node`, `npm run typecheck:web`, then `npm run dev`.
Tick each line when it works. Anything broken goes in **Bugs found** below.

- [ ] **First launch:** asks for the Swing Database folder, then your profile. Next launch asks "Who's hitting today?" (unless Stay signed in is on)
- [ ] **Home:** golfer rows open and scroll sideways · All golfers filter · System Check shows CPU / RAM / GPU · drop a video on the page → it imports
- [ ] **From phone:** QR shows right away → send a video from your phone → it lands in the golfer's folder · Close folds the panel
- [ ] **Capture at the garage (BEEF):** Buffered swing saves both angles and replays · Standard mode with a flipped camera records smoothly at full frame rate
- [ ] **Import:** Quick Import and Trim & Import both save to `<Golfer>\<date>\`
- [ ] **Bag:** Profile tab → Edit bag → click badges in and out (any number) · it saves without a Save button
- [ ] **Club tags:** on Capture, click the club badge → your bag pops up → pick 7i → the swing saves as `7i-FO-01` (both angles) · Scorecard shows the same club · change it in Analyze → file renames · remove it → back to `capture.FO.01` · Library → Rescan turns old `Driver-FO-01` files into `DR-FO-01`
- [ ] **Library:** star a swing → it's in Favorites · Pro Library downloads and scrubs · My Folder search + compare two
- [ ] **Scorecard:** intro popup, then the 7-iron popup · enter 3 shots → "Your numbers" fills in · Scorecard panel shows on Capture · club picker shows your bag's badges · a 52° or a 4H gets graded too
- [ ] **Profile:** Scorecard and Swings sections fill in · only basic info / handicap / coaching to type
- [ ] **SaS tab:** sign in, restart the app, still signed in
- [ ] Commit + push in GitHub Desktop, then pull on BEEF

### Bugs found
*(write them here as you test: what you did, what happened)*

-

---

## 2. Build the installer · Dec 8–13

**You**
- [x] App icon *(done Nov 30)*
- [ ] Installer side picture (`build\installerSidebar.bmp`), if you want one *(in progress)*
- [ ] Look at the Granite Links bay PCs: Windows version, can you install programs (admin), cameras plugged in, internet access
- [ ] *Optional:* art for the Scorecard intro popup (a placeholder is there now)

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
- [ ] Scorecard: read the numbers off the sim screen automatically (GSPro first)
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
