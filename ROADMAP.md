# Sendaswing Desktop — Roadmap

**Goal: Beta 1 installer on Mon Dec 14, 2026.** Everything planned for Beta 1 is built (fixes 1–9
finished Dec 2). What's left: one clean check, build the installer, install it, test it with staff.

*Updated Dec 3 2026 (signed installer built by GitHub). This is Brendan's list, in plain language. Claude's notes, decisions
and change log are in [`AI-NOTES.md`](AI-NOTES.md); code rules are in [`CLAUDE.md`](CLAUDE.md).
Done items come off this list (history is in AI-NOTES).*

**Never cut:** the test pass · the installer test on a second PC · the log folder / Copy diagnostics button.

---

## 1. Before packing the installer · Dec 3–12

Do these in order. Each one is quick; tick it off as you go.

**On the laptop (bbgolf), in VS Code's terminal**
- [ ] 1. Pull in GitHub Desktop (if you worked on BEEF), then `npm install --legacy-peer-deps` — needed once: it adds `tsx` (for the checks) and picks up the packages that moved to "build only" (smaller installer)
- [ ] 2. `npm run typecheck:node` and `npm run typecheck:web` → both finish with no errors
- [ ] 3. `npm test` → every group passes, no "FAILED" at the end
- [ ] 4. `npm run dev` → quick look: log in from the list · log out (gold banner) · record one Standard swing (saves as .mp4, scrubs smoothly) · Settings → About & help shows **1.0.0-beta.1** and **Open log folder** works
- [ ] 5. Copy the two keys from `.env` (`MAIN_VITE_RELAY_TOKEN` for phone upload, `MAIN_VITE_GDRIVE_API_KEY` for the Pro Library) into **GitHub secrets** (step 11). GitHub builds the installer, so it needs them there — without them those features are off in the installer
- [ ] 6. **Commit + push** in GitHub Desktop — GitHub builds from what's pushed, and the installer stamps that commit (shows in About & help), so every bug report says exactly which code it was

**Fresh-install rehearsal (so first launch looks right for staff)**
- [ ] 7. Close the app. Rename `%APPDATA%\sendaswing-desktop` to `sendaswing-desktop.backup-2026-12-xx` (like you did Dec 1) — this keeps your profiles/settings safe, nothing is deleted
- [ ] 8. `npm run dev` → walk through first launch: pick a **new empty** Swing Database folder (not your real one) · create a profile with **no email** (name + right/left-handed only) · bag optional · the Scorecard intro and Capture tips show once
- [ ] 9. Close, then rename the backup folder back to `sendaswing-desktop` to get your own data back

**Bay PCs at Granite Links (look, don't install yet)** — write the answers in AI-NOTES or tell Claude
- [ ] 10. For each bay: Windows version · can you install programs (admin password?) · which cameras are plugged in (USB 3?) · internet works · which sim is on screen (**Trackman TPS or Trackman Range**) and on which monitor · is the PC left on / shared with other software · **Smart App Control** on or off (Windows Security → App & browser control) — the installer is now **signed**, so it should install either way; note it anyway

**Build it — GitHub does it, nothing to switch off on your PCs** (how it works: AI-NOTES §3b)
- [ ] 11. **One-time:** on github.com/sendaswing/Sendaswing-Desktop → **Settings → Secrets and variables → Actions → New repository secret**, add these 5 (names exactly as written):
  - `AZURE_TENANT_ID` = `ea34949f-f5fd-4f4f-bb41-f8c8cfa5924c`
  - `AZURE_CLIENT_ID` = `31ab2750-c6e9-402f-940e-d2d018c0c88b`
  - `AZURE_CLIENT_SECRET` = the secret from Azure (sendaswing-build-signer → Certificates & secrets; shown once — if lost, make a new one)
  - `MAIN_VITE_RELAY_TOKEN` and `MAIN_VITE_GDRIVE_API_KEY` = copied from `.env` on the laptop
- [ ] 12. **Build:** GitHub → **Actions** → **Build Windows installer** → **Run workflow**. About 10–15 min. Green tick → open the run → **Artifacts** → download `Sendaswing-Desktop-installer` (a zip with `Sendaswing-Desktop-1.0.0-beta.1-win-x64.exe`). Red ✗ → copy the red step's text to Claude
- [ ] 13. Install it on **BEEF** and the laptop. Windows should show publisher **Brendan Barry** (no "unknown publisher"). A brand-new signature can still get one SmartScreen "Windows protected your PC" for the first few weeks — **More info → Run anyway**; it fades as installs build reputation. Right-click the .exe → Properties → **Digital Signatures** shows Brendan Barry. Then spot-check: first launch · Home · Capture (both cameras, Standard + Buffered) · Import · scrubbing · Library · Scorecard · About & help shows the build
- [ ] 14. Claude writes the **one-page tester note**: how to install, how to log in/out, what to try, how to report a problem (Copy diagnostics + the log)

---

## 2. Ship Beta 1 · Mon Dec 14

- [ ] Put the installer on GitHub as release `v1.0.0-beta.1` (Claude can draft the release notes + known limits). Pushing the tag `v1.0.0-beta.1` also starts the GitHub build by itself
- [ ] Install on your **home sim** first, then the **2 bays at Granite Links**
- [ ] On each bay: Settings → Launch Monitors → **Read the sim screen** → pick **Trackman TPS** or **Trackman Range** (it starts on GSPro) → **Check tiles now**
- [ ] Hand it to **staff first**: they make their own profiles, use it for real, tell you directly what's wrong, and pile up swings (a good stress test)
- [ ] Semi-private location after the first round of fixes (needs the phone-relay change in section 5 first)

---

## 3. Beta testing list (staff + you)

Tick what works. Anything broken → **Bugs found** below, written like:
*PC · who was logged in · what you did · what you expected · what happened · how often* — plus **Copy diagnostics** (Settings → About & help) and the `main.log` from **Open log folder**.

### Install + first launch
- [ ] Installs on each bay PC; opens with no developer setup
- [ ] First launch: choose the Swing Database folder → create a profile (name + handed; email optional) → lands on Home
- [ ] Title bar says **Beta 1**; About & help shows the version, build, log file

### Log in, log out, profiles
- [ ] Launch with nobody "staying signed in" → the **Who's hitting?** list shows every golfer with their rating medallion (or "No score yet")
- [ ] Log in from: the list at launch · Home's gold **Log in** banner · **Switch** · Capture's gold player box
- [ ] **Log out** on Home → gold banner, Capture box turns gold, swings save as Guest
- [ ] Leave a bay alone 30 min → the golfer is logged out (toast says so). Hitting balls / saving swings keeps them logged in
- [ ] "Keep me signed in on this PC" (for your own PC) skips the list next launch
- [ ] New player from the list: no email needed, handed required
- [ ] Same email on two profiles is refused
- [ ] Rename a golfer on the Profile tab → their swing folder is renamed, swings + Scorecard still show
- [ ] Quick edits (bag, notes) never undo each other; `players.json.bak` exists in `%APPDATA%\sendaswing-desktop`

### Capture
- [ ] **Standard**: record with and without flipped cameras → each saves as .mp4 and scrubs smoothly in Analyze
- [ ] If a camera can't keep up (e.g. set to 120 but low light gives 60), a warning says so
- [ ] **Buffered**: strike (trigger mic) or Save Swing key → both angles save and replay in slow motion; impact lands about the pre-roll time in
- [ ] Preview holds ~60 fps in Buffered mode (no stutter)
- [ ] Club picker → files named by club (`7i-FO-01`); no club → `capture.FO.01`
- [ ] Unplug a camera mid-session → a clear message, the app keeps running
- [ ] A failed save shows a **red message**, never "saved" (try a Swing Database folder on a USB stick, then pull it out)

### Import + phone
- [ ] Drop several videos on Home as golfer A, switch to B while they convert → **all go to A** (card shows "→ A")
- [ ] Trim & Import a long clip → in/out points respected, scrubs smoothly
- [ ] iPhone .mov, portrait video, 240 fps slow-mo, a screen recording → all import and play the right way up
- [ ] **From phone**: card says "Videos go to A" · upload from an iPhone and an Android → lands in A's folder
- [ ] Switch golfer with a phone code open → amber note + **New code for B**
- [ ] Close the app while a phone video is converting → reopen: "Finishing 1 phone video from last time", right golfer

### Wrong golfer? Fix it
- [ ] Hover a golfer row on Home → **Move** → whole session (videos + that day's Scorecard shots) goes to the right golfer
- [ ] Move one swing (⇄ on the card) → both angles move, numbered after the other golfer's swings
- [ ] After a move, the Scorecard is regraded for the new golfer

### Analyze + compare
- [ ] Frame stepping, slow motion, flip, drawing tools
- [ ] Drawings stay on a clip while the app is open; gone after a restart (on purpose)
- [ ] Two angles side by side from a Buffered swing start together
- [ ] Compare two clips of different lengths — note how sync feels (it matches progress, not impact yet)

### Scorecard + sim screen reading
- [ ] **Read the sim screen is on by default** — at a bay with Trackman: pick TPS or Range → **Check tiles now** → hit 5 shots → each lands in the Scorecard once
- [ ] On a PC with no sim open → no popups about missing tiles
- [ ] **Popups (Dec 3):** none at startup or when you open the Scorecard tab; a warning only after new numbers have been read, and each warning only once per run
- [ ] **Capture light (Dec 3):** left of Capture's footer — green "Watching the sim screen for the next shot" · gold "Strike heard · reading the shot…" · "Shot read ✓ 152 yd" · amber when paused or a problem
- [ ] **Analyze (Dec 3):** shows only the shot tied to the swing(s) open (two side by side = both); a swing with no shot says so
- [ ] **Scorecard mini window (Dec 3):** sidebar **Mini** → small box on top of GSPro · 4 versions on its top bar (all-time, session, last shot, all three) · drag it to any screen, it opens there next time · over the sim's numbers it turns amber ("drag me aside") and shots wait
- [ ] **4K projector (Dec 3):** **Check tiles now** finds the tiles; shots read like on a 1080p screen
- [ ] Home sim (GSPro) still works; GSPro OpenConnect / Garmin R10 if you use them
- [ ] Buffered capture + screen reading → "Shot tied to swing N"; open the swing in Analyze → its numbers sit in the bottom bar
- [ ] Club picker shows the golfer's bag; a 52° or 4H gets graded
- [ ] Shot details: **More numbers** shows estimated values with *; Strike shows — not 0; "What happened" starts with the shot shape
- [ ] No club picked → "looks like a 7i"; No-club row graded separately
- [ ] All-time rating shows in the strip, popup, Scorecard tab and the login list
- [ ] After 20 shots of a club (any golfers): "Costing you the most" appears

### Library, Home, Settings
- [ ] Library opens on Pro Library; downloads work; Favorites filters; My Folder
- [ ] Home: today's swings, earlier days, golfer filter, right panel widgets collapse
- [ ] Settings groups open/close and are remembered
- [ ] **Window fits the screen (Dec 3):** 4K projector looks like a 1080p screen (everything 2× bigger) · drag to another screen → resizes to suit · Settings → General → **Interface size** · opens where you left it

### Stress (let the beta run)
- [ ] A full lesson: 45 minutes, 30+ saved swings, lots of review → still smooth, nothing missing after a restart
- [ ] A week of staff use on one bay → Home and Library still load fast
- [ ] Stream window + OBS (only if you plan to use it in the beta)

### Bugs found
*(what you did → what happened; Claude moves fixed ones to AI-NOTES)*

- **GLGC Dec 3 — fix built, check it at the bay:** 9-iron shots with a high smash (1.37–1.43) got no grade → now graded; only a truly impossible smash is ignored, and the shot is still graded.
- **GLGC Dec 3 — fix built, check it at the bay:** Trackman numbers lost their decimal point (972 for 97.2) or minus sign → screen is now read in black and white, decimals put back, a wrong side number no longer throws the whole shot away.
- **GLGC Dec 3 — fix built, check it on the next installer:** "Only for me" now always installs to your own user folder (no folder page, no admin needed; "Anyone" goes to Program Files and asks for admin) · icons fixed (installer, uninstaller, shortcuts, taskbar). If an old icon still shows, unpin and re-pin the taskbar icon — Windows caches them.
- **GLGC Dec 3 — fix built, check it:** window didn't fit the screen it's on → now sized and zoomed to each screen.
- **Dec 3 — fix built, check it:** "missing data" popup every time the Scorecard tab opened (Sendaswing's own window was over the sim's numbers and got read) → reading pauses while Sendaswing covers the tiles.
- **Dec 4 — built, check it:** Scorecard tab and popup lead with the **All-time rating** (big) and the **Session** grade beside it; This club / No club are smaller underneath. Each shot gets **one line**, e.g. *"Pull draw, missed 22 yd left because the clubface was 3.5° closed."* — the full reasoning is under **Why ›**. The Capture strip shows the same line.
- **Dec 4 — built, check it:** starting targets are now an **18 handicap's** (carry a bit under ideal for your ball speed, smash 97% of tour) instead of tour numbers. Your own shots take over in about 3 shots.
- **Dec 4 — built, check it:** the **strike (smash) target learns too**: hit a hot cavity-back 9-iron at 1.40 and after a few shots it expects 1.40 from you. Recent sessions count more than old ones, so switching sets moves every target within a session or two.
- **Dec 4 — built, check it:** Analyze → **Library** tab now shows your downloaded **Tour swings** (from Pro Library) above My folder.
- **Dec 3 — fix built, check it:** with a 4K screen connected, the sim screen was grabbed at 4K and a whole 4K picture is too big for Windows' text reading → each screen at its own size, big pictures shrunk for reading.

### Beta feedback
*(who, what they said, fixed?)*

-

---

## v1.0.1 — started Dec 3 (separate branch, doesn't touch Beta 1)

Work happens on the GitHub branch **claude/v1.0.1**, so the Beta 1 installer is never affected.
Merge it into main only after Beta 1 has shipped.
- [x] Sim tab placeholder ("Coming soon") + the handoff note for the GPT simulator build: `docs/SIM-INTEGRATION.md`
- [x] Online profile placeholder card on the Profile tab
- [x] **Clean up old swings** setting (Settings → Folders, off by default): unstarred videos older than 30 days go to the Recycle Bin
- [x] Online profiles live on **sendaswing.com** (WordPress), login = your site account — plan in `docs/ONLINE-PROFILES.md`
- [x] **Terms & Conditions:** new profiles tick "I agree to the Terms & Conditions" (the terms say 18+ use; no separate age box). Older profiles are asked, not blocked. **Read the draft wording** (tap the link on the profile form) and tell Claude what to change
- [x] Plan: **one account** — sign up on the site or in the app (same email, name, terms); the other side picks it up
- [x] Website: Terms updated (18+, one account, usernames, leaderboards/tournaments) + sign-up form has the Terms checkbox
- [ ] Website: look over the 3 **draft** pages (Sendaswing Desktop, Leaderboards, Tournaments) → publish + add to the menu when ready
- [x] **Email + username required** on profiles; the username shows on leaderboards (older beta profiles are asked when next edited)
- [x] Website can run the **Sendaswing Connect** plugin (it's on the staging copy and works)
- [ ] **Try Log in with sendaswing.com** (on the branch): in `.env` add `MAIN_VITE_SAS_SITE=https://staging-0dfc-sendaswing.wpcomstaging.com`, run `npm run dev`, Who's hitting? → **Log in with sendaswing.com**
- [ ] When happy: Claude installs the plugin on the live site and puts the leaderboard codes on the Leaderboards page
- [ ] Guest: should guest **swing videos** also be cleared (Scorecard shots already aren't kept)?
- [ ] **Screen-reading reports to sendaswing.com** (Brendan, Dec 4: **on in the beta, off switch in Settings**): each PC quietly sends what screen reading saw — sim, screen size, where the tiles were, misreads (no pictures, no golfer names) — so the reader can be improved for every setup. Needs a sas-connect plugin update + the app side. Mention it in the tester note
- [ ] Scorecard engine updates as beta testing finds them
- [ ] Clean-up items (tell Claude which ones)

---

## 4. After the beta → v1.0 · January

- [ ] Fix what testers report
- [ ] **Home: filters + search** by tags and by student, like Library → Favorites
- [ ] **Home theme:** forest green + gold, like the Scorecard — then the rest of the app (one look everywhere)
- [ ] **Profile + scoring:** session summaries and the golfer's whole profile from the Scorecard · **records**: fastest ball speed, longest carry, highest score, number of 100s (per club and overall)
- [ ] Scorecard: tune the grades on real sessions · hit a baseline session (every club) for your scratch numbers · check the grading on real misses (closed-face pulls etc.)
- [ ] **Compare: impact marker** — mark impact on each clip so two swings line up at the same moment (today it matches clip progress)
- [ ] **Backup + restore** of everything (profiles, swings, Scorecard) and a restore test
- [ ] Stream window: real OBS test with GSPro fullscreen
- [ ] Security tightening before strangers get the installer (Claude's list: Electron settings, what the app's windows may open)
- [ ] Release notes + what was actually tested, published with **v1.0**

## 5. Before the semi-private round

- [ ] **Phone upload keys per PC** — today every installer shares one relay password. Fine for your own PCs and Granite; before handing installers to people you don't know, each PC gets its own key (or phone upload is switched off in those builds)

## 6. Later (v1.1 and on)

- **v1.1 — send the lesson:** export a swing with drawings + voice-over · a one-takeaway card (observation, drill, what to check next time) · hand it to sendaswing.com · first / best / latest swing for the session
- **v1.1:** "I'm a coach / I'm a student" choice at first launch · Send a Swing upload tab (swings + lesson notes, with the website rebuild; payments later)
- **v1.2:** Students tab (built on today's profiles) · first-vs-latest comparison · coaches pay to see students looking for a coach

---

## Ideas parking lot (not scheduled)

**Teaching**
- Camera alignment guide: FO / DTL silhouette + target line to place the camera, saved camera setups per bay
- Impact anchor + address / top / finish bookmarks on every clip
- My best / my last: today's swing vs this golfer's benchmark, same club + angle
- Session story: first, best, last swing with a short note
- Practice with purpose: club + target + a few shots, show dispersion against the task
- Shot receipt: open any grade → source, numbers measured vs estimated, why the grade changed
- Import: pick an FO + DL pair and open them side by side

**Scorecard**
- Combine test (button already says Coming soon) · pop-out Scorecard window
- Estimate clubs a golfer hasn't hit yet · group no-club shots by their numbers
- Scorecard that teaches itself: shots from every bay go to sendaswing.com, scoring re-tunes, every app updates · live stats page
- Rating tiers: rename / re-cut the medallion levels (Tour 90 · Scratch 80 · Single digit 70 · Club 60 · Developing)

**Shot data + video**
- Launch-monitor numbers stamped on clips · shot tracer from real numbers
- Lesson-aware stream scenes (camera / replay / compare / clean score) for OBS

**Bays + players**
- Full bay mode: big golfer/club buttons, unmistakable ready / recording / saved, pedal or keyboard trigger
- GHIN handicap lookup (needs USGA approval) · share profiles between PCs
- Phone upload page redesign (works fine now; nicer on the phone)
- **Google Drive backup of favorites** (Dec 3): golfer connects their own Google Drive on their Profile → every starred swing is copied to `Sendaswing / Favorites / <date>` in their Drive. Uses Google's narrowest permission (only files the app made). To decide: upload a smaller playback copy or the full studio file · keep or remove the Drive copy when a swing is unstarred · upload FO + DL together. Needs a Google Cloud project + sign-in screen set up (one time)
- **Sign in with Google to create a sendaswing.com account** (Dec 3): a "Continue with Google" button on the sendaswing.com sign-up / log-in pop-up. Pairs with the Drive backup (same Google setup)

**Install + app**
- Auto-update (signing is done, so this is the next install step)
- First-launch tour of Capture / Import / Analyze
- Mac / Linux builds (configured, not tested — don't advertise)

**Bigger projects**
- Android capture app (paused until v1 is solid)
- Playable course simulator from the random course generator, inside the app (after v1)
- Garage: faster shutter once more light is up (1/250 → 1/1000)

---

## Known limits in Beta 1 (tell testers)

- The installer is signed (Brendan Barry). Windows SmartScreen may still say "Windows protected your PC" for the first few weeks while the signature builds reputation → **More info → Run anyway**
- Drawings are cleared when the app restarts (on purpose)
- Compare lines clips up by progress, not by impact
- Screen reading starts set to GSPro — pick Trackman on the bays
- Phone upload uses one shared relay key (fine for staff PCs)
- Mac / Linux not tested

## Yearly reminders (signing)

- **Client secret** for the GitHub build expires **Dec 2027** → make a new one in Azure, paste it into the GitHub secret `AZURE_CLIENT_SECRET`
- **Identity check** (your ID with Microsoft) expires **Dec 3 2027** → redo it in the Azure portal a few weeks before
- Azure Artifact Signing is a monthly charge on your Azure subscription (Basic plan)

## Still to decide (after v1)

- Lesson notes fields for the Send a Swing tab
- Folder name for student submissions in Drive
- Launch offer: how many, deadline, when
- Coach pricing: pay to see the student list, or a trial
- Rating tier names and cut-offs

## Already decided (don't revisit)

Dates in folders use dashes (`2026-12-01`) · Clubs are the badge set: each player has a bag, files are named by the exact club (`7i-FO-01`), every club is graded and learns on its own · MIT open-source license · Swing Database: one folder, Golfer → Date · Pro Library reads your public Drive folder · Phone upload goes through the Cloudflare relay only · Library keeps Favorites + Pro Library + one folder · SaS tab shows the live website until after v1 · Beta order: home sim → Granite Links (staff first) → semi-private · Drawings last for the app run only · Imports and phone videos stay with the golfer they were started for · Email optional on profiles in Beta 1 (**required from v1.0.1, with a username**), right/left-handed required · Golfers log out after 30 min idle unless they stay signed in · **No coach PIN** (Dec 2) · Read the sim screen is **on by default** (Dec 2) · Every Standard recording is converted to the studio format at its real frame rate · **Installers are built by GitHub and signed with Azure** in your name (Dec 3) — no building on bbgolf or BEEF, no Smart App Control changes · Screen-reading popups: none until new numbers are read, each warning once per run (Dec 3) · Analyze shows only shots tied to the swing(s) open (Dec 3) · Scorecard mini window (always on top, 4 versions) instead of pinning the whole app on top (Dec 3) · Screen-reading reports to sendaswing.com: **on in the beta, can be turned off in Settings** (Dec 4)
