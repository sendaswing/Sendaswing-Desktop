# Sendaswing Desktop — Roadmap

*Brendan's list, in plain language. Only open items: anything done comes off (any chat in this project
ticks it off by removing it). History lives in [`AI-NOTES.md`](AI-NOTES.md) (change log) and the patch notes;
code rules are in [`CLAUDE.md`](CLAUDE.md).*

---

## Reminders (every version)

**Checks** — VS Code terminal, in `C:\SaS-Desktop\Sendaswing-Desktop`
1. Pull in GitHub Desktop
2. `npm install --legacy-peer-deps`
3. `npm run typecheck:node` and `npm run typecheck:web`
4. `npm test`
5. `npm run dev`

**Fresh first launch (wipe), if needed:** close the app, rename `%APPDATA%\sendaswing-desktop` to
`sendaswing-desktop.backup-<date>` (nothing is deleted), open the app, test, then rename it back.

**Before each version push:** Claude writes the **tester note** and the **patch notes**.

**Build:** commit + push, then GitHub → **Actions** → **Build Windows installer** → **Run workflow**
(or push the tag `v<version>`). ~10–15 min → **Artifacts** → `Sendaswing-Desktop-installer`. Red ✗ → copy the red step's text to Claude.

---

## Beta testing list (staff + you)

Remove a line once it works. Anything broken → **Bugs found** below, written like:
*PC · who was logged in · what you did · what you expected · what happened · how often* — plus **Copy diagnostics** (Settings → About & help) and the `main.log` from **Open log folder**.

### Install + first launch
- [ ] Installs on each bay PC; opens with no developer setup
- [ ] First launch: choose the Swing Database folder → create a profile (name + handed; email optional) → lands on Home
- [ ] Title bar says **Beta 1**; About & help shows the version, build, log file

### Log in, log out, profiles
- [ ] **Stay signed in + one-click switch (Dec 4):** launch → opens as **Guest** (no list in the way) unless a golfer is set to **Open the app as me on this PC** (Log in list, or their Profile) — only one golfer per PC · log 2–3 golfers in → each shows as a button in Home's header and Capture's footer → one click switches, no sign-in again · **Guest** button → Guest; hover a golfer's button → × signs them out on this PC · Home with no one logged in keeps the header ("Guest", small **Log in** link) · **Sign out** on Home takes the golfer off the list
- [ ] Log in from: Home's **Log in** link or **+** · Capture's **+** · the **Who's hitting?** list shows every golfer with their rating medallion
- [ ] Leave a bay alone 30 min → back to Guest (toast says so), the golfer stays one click away. Hitting balls / saving swings keeps them active. The "open as me" golfer is never switched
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
- [ ] **Home shows the logged-in golfer's sessions (Dec 4):** log in → Today and Earlier show only your swings · logged out → only Guest swings · **All golfers** or another golfer can still be picked, and that lasts until someone logs in or out (also after a restart it starts on the logged-in golfer)
- [ ] Settings groups open/close and are remembered
- [ ] **One look everywhere (Dec 4):** every screen is forest green + gold like the Scorecard (Capture, Analyze, Library, Settings, Import, Compare, first launch) · Library and Settings have the gold banner header · the left tab panel is a bit bigger · art icons: My Folder + Folders (video folder), Launch Monitors + the Capture light (screen scan), Analyze's Angle tool (gold angle)
- [ ] **Window fits the screen (Dec 3):** 4K projector looks like a 1080p screen (everything 2× bigger) · drag to another screen → resizes to suit · Settings → General → **Interface size** · opens where you left it

### Stress (let the beta run)
- [ ] A full lesson: 45 minutes, 30+ saved swings, lots of review → still smooth, nothing missing after a restart
- [ ] A week of staff use on one bay → Home and Library still load fast
- [ ] Stream window + OBS (only if you plan to use it in the beta)

### Bugs found
*(what you did → what happened; Claude moves fixed ones to AI-NOTES)*

- **BEEF Dec 5 — fix built, check it:** grades were way too low → gentler accuracy (a 10% miss ≈ 80, 15% ≈ 65; within 3 yd = 100), the target no longer jumps after one soft swing, a solid hard swing that flies long counts half, all-time rating takes off ¼ of the spread (not ½) and climbs easier under 80. Your Dec 5 session re-graded: 70 → 87, all-time 57 → 83; the friend's (with tops) 53 → 70.
- **BEEF Dec 5 — fix built, check it:** a new golfer's shots went to the golfer already logged in → signing up/logging in makes them the golfer hitting now. Profile list: **one click = that golfer is hitting**, newest players at the top (Who's hitting list too).
- **BEEF Dec 5 — fix built, check it:** **New golfer** only offered to link the last account → the sign-up window opens signed out every time.
- **BEEF Dec 5 — fix built, check it:** screen reading counted one swing twice (carry misread) → the same ball speed + launch + spin within 30 s updates that shot instead; reads under 20 mph (putts, ghosts) are skipped; a carry that can't be real for the ball speed is dropped and worked out (*).
- **BEEF Dec 5 — built, check it:** pick a club → the Scorecard map shows only that club, fresh (history off), with **"8i · target 134 yd"** before the first swing (a club you haven't hit = a starting guess from your speed). The This club box shows the target too.
- **BEEF Dec 5 — built, check it:** Buffered capture: replay in Analyze, then **back to Capture after 10 s** (Settings → Capture → Then back to Capture: 5–30 s or Stay in Analyze). Touching Analyze keeps it there.
- **BEEF Dec 7 — built, check it: every number (D32).** On Trackman (once v1.0.2 is on the bays) put extra tiles up (Spin Loft, Low Point, Hang Time, Swing Plane …): they show under More numbers on the shot and go into the master. A CSV export from Trackman should bring its whole row in.
- **BEEF Dec 5 — built, check it: scoring model 3.1 (D31).** Hit a few shots: the grades should stay put when you hit more, switch golfers and come back, or restart the app. Fixing a shot's club regrades only that shot. A new file `scorecard-master-3.1.json` appears in the Swing Database folder (the old `scorecard-master.json` is left alone). "Costing you the most" won't show this version (the 3.1 baseline is empty until the next release condenses real data).
- **BEEF Dec 5 — built, test against screen reading:** **Read a window** — Settings → Launch Monitors → Read the sim screen → **Or read one window** → pick **GSPro x Foresight Sports & Bushnell Golf** (Shot Data tab showing) → Check tiles now → hit shots with GSPro full-screen on top of it. Don't minimize the connector. Compare with picking the screen GSPro is on. Carry comes from the Visual Data window instead (pick that window to try it); club numbers fill in if you Enable Club Data in the connector.
- **BEEF Dec 5 — built, check it:** "What happened" says **ball speed** (not swing speed) when the sim shows no club speed · Scorecard header shows **Reading the sim screen** instead of "Scan screen · soon" · `main.log` names the club picked for each screen-read shot.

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

## Send a Swing lessons in the app (built Dec 4, set up + test)

The SaS tab is now: **Get a lesson · My lessons · Learn · Coach inbox · Website**. Three one-time set-up steps, then a test order:
- [ ] **Website plugin:** upload **Sendaswing Connect 0.4.0** (`Claude outputs\sas-connect-0.4.0.zip`) on sendaswing.com → Plugins → Add New → Upload → *Replace current*
- [ ] **Stripe key:** Stripe → Developers → API keys → **Create restricted key**, give it *Checkout Sessions: Write*, paste it in sendaswing.com → **Settings → Sendaswing Lessons**. Also check *Email new lessons to* and add `sendaswing` under *Coach usernames* if that account isn't a site admin
- [ ] **Relay:** copy the **Relay lesson secret** from that same page → Cloudflare → the Worker → Settings → Variables and Secrets → add secret **LESSON_SECRET**; paste the new `relay/worker.js` in the editor and Deploy. In R2 → the bucket → Lifecycle: make the 1-day rule apply to prefix `s/` only and add a **30-day** rule for prefix `l/`
- [ ] **Test:** `npm run typecheck:node` + `npm run typecheck:web`, `npm run dev` → SaS → Get a lesson as a test golfer → pay $10 → swings upload → your **Coach inbox** (as sendaswing) → Download swings → Send to golfer with any video → the golfer's My lessons → Watch. Refund the $10 in Stripe
- [ ] Coach inbox: choose your Google Drive **Swing Submissions** folder (Drive for desktop) so lessons also land in the golfer's private folder on the member page
- [ ] Ideas next: Learn tab with your numbered lesson library · lesson add-ons · send-the-lesson export from Analyze (drawings + voice) instead of V1 + Streamlabs

## Online accounts + website (in v1.0.1)

Merged into main Dec 3; the **Sendaswing Connect** plugin (0.3.0) is **live** on sendaswing.com (sign-up pop-up, usernames, leaderboards, member hub).
- [ ] **Try it against the live site:** take `MAIN_VITE_SAS_SITE` out of `.env` (if it's there), `npm run dev` → **New golfer · sign up or log in** → create a test account → the profile is named by the username · your **member home** on sendaswing.com shows the Scorecard summary after a few shots
- [ ] Website homepage section ("Have a golf simulator? Download Sendaswing Desktop", `sas-desktop-section.html`): goes live once an installer is posted for download
- [ ] Website: look over the 3 **draft** pages (Sendaswing Desktop, Leaderboards, Tournaments) → publish + add to the menu when ready
- [ ] Guest: should guest **swing videos** also be cleared (Scorecard shots already aren't kept)?
- [ ] **Screen-reading reports to sendaswing.com** (Brendan, Dec 4: **on in the beta, off switch in Settings**): each PC sends what screen reading saw — sim, screen size, where the tiles were, misreads (no pictures, no golfer names). Claude builds it next (plugin update + app side)
- [ ] Scorecard engine updates as beta testing finds them
- [ ] Clean-up items (tell Claude which ones)

---

## After the beta → v1.0 · January

- [ ] Fix what testers report
- [ ] **Home: filters + search** by tags and by student, like Library → Favorites
- [ ] **Profile + scoring:** session summaries and the golfer's whole profile from the Scorecard · **records**: fastest ball speed, longest carry, highest score, number of 100s (per club and overall)
- [ ] **Scorecard 3D range (Dec 8, now the only Scorecard view):** Try it on the bay PCs with real shots: camera buttons (Tee, High, Side, Landing, Overhead, Follow), drag/scroll to move, **Dispersion** (camera fills the view with your spread), popups (move, fold, close; ↺ puts them back), **Club data** pictures. Grade, All numbers, History, Session and Your numbers are popups in the bar at the top. Say what to change
- [ ] Scorecard: tune the grades on real sessions · hit a baseline session (every club) for your scratch numbers · check the grading on real misses (closed-face pulls etc.)
- [ ] **Compare: impact marker** — mark impact on each clip so two swings line up at the same moment (today it matches clip progress)
- [ ] **Backup + restore** of everything (profiles, swings, Scorecard) and a restore test
- [ ] Stream window: real OBS test with GSPro fullscreen
- [ ] Security tightening before strangers get the installer (Claude's list: Electron settings, what the app's windows may open)
- [ ] Release notes + what was actually tested, published with **v1.0**

## Before the semi-private round

- [ ] **Phone upload keys per PC** — today every installer shares one relay password. Fine for your own PCs and Granite; before handing installers to people you don't know, each PC gets its own key (or phone upload is switched off in those builds)

## Business mode (after the beta) — how the app makes money

**Free:** the full app, up to **3 golfer profiles per PC** — one golfer (plus family) at home, who may also buy online lessons.
**Business mode:** a paid license on sendaswing.com for **4+ profiles per PC** (unlimited) — coaches, courses, places with lots of golfers.

- [ ] **License on sendaswing.com:** bought and checked through the website (the same account system as golfer log-in); the limit is enforced there, not only in the app (the app's code is public)
- [ ] **Offline grace:** a licensed PC keeps working without internet for a while (e.g. checked every 7 days), so a lesson never stops
- [ ] **License admin = the buyer's sendaswing.com account:** the business owner (coach/course) must be **signed in to their sendaswing.com account when buying** the license; that account becomes the license's **admin**. Activating the license on a PC means the admin signs in there. The admin sees **every** golfer and swing linked to the license
- [ ] **Students:** every other golfer profile on a licensed PC is a **student** of that business, linked to its license on sendaswing.com
- [ ] **Each golfer sees only their own swings** (and Guest swings) — Home, Library, Analyze, Scorecard
- [ ] **Home: the business/coach can switch to any golfer linked to their license**; students can't pick other golfers (the logged-in-golfer default is already built)
- [ ] **Settings (admin only): golfers stay signed in on this PC** — on = one-click switching for everyone signed in (as now); off = golfers sign in each time
- [ ] Beta sites (Granite Links, beta testers) over 3 profiles when this lands get a free license

## Later (v1.1 and on)

- **v1.1 — send the lesson:** export a swing with drawings + voice-over · a one-takeaway card (observation, drill, what to check next time) · hand it to sendaswing.com · first / best / latest swing for the session
- **v1.1:** "I'm a coach / I'm a student" choice at first launch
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
- Read two windows at once (connector Shot Data for launch / start line / spin axis + Visual Data for carry) — after the window-vs-screen test
- Scoring model 3.2 (D31): once real (non-test) shots build up in `scorecard-master-3.1.json` on BEEF / bbgolf / the Granite bays, study them (flagged `x` shots, how targets settle, the plausibility limits), tune, `npm run baseline -- <masters> 3.2`, bump MODEL_VERSION. Later: merge masters across PCs from the online records
- Trackman at GLGC: numbers screen on its own display, then Check tiles now (send a screenshot of it first)
- Impact graphics like the GSPro Visual Data window: from above (start line, curve), spin axis, from the side (launch, spin loft), with your usual as a ghost line (Dec 5)
- Keep buffered capture armed behind Analyze during the replay, so a swing hit then isn't missed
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

## Known limits (tell testers)

- The installer is signed (Brendan Barry). Windows SmartScreen may still say "Windows protected your PC" for the first few weeks while the signature builds reputation → **More info → Run anyway**
- Drawings are cleared when the app restarts (on purpose)
- Compare lines clips up by progress, not by impact
- Screen reading starts set to GSPro — pick Trackman on the bays
- Screen-reading reports go to sendaswing.com (no pictures, no golfer names); Settings can turn them off
- Phone upload uses one shared relay key (fine for staff PCs)
- Mac / Linux not tested

## Yearly reminders (signing)

- **Client secret** for the GitHub build expires **Dec 2027** → make a new one in Azure, paste it into the GitHub secret `AZURE_CLIENT_SECRET`
- **Identity check** (your ID with Microsoft) expires **Dec 3 2027** → redo it in the Azure portal a few weeks before
- Azure Artifact Signing is a monthly charge on your Azure subscription (Basic plan)

## Still to decide (after v1)

- Launch offer: how many, deadline, when
- Coach pricing: pay to see the student list, or a trial
- Rating tier names and cut-offs
- Business mode: how profiles are counted (active golfers in the last 30 days, or profiles that exist) · license per PC, per coach, or both · price · how long the offline grace lasts · Guest use on free PCs (a coach could run every lesson as Guest)

## Already decided (don't revisit)

Dates in folders use dashes (`2026-12-01`) · Clubs are the badge set: each player has a bag, files are named by the exact club (`7i-FO-01`), every club is graded and learns on its own · MIT open-source license · Swing Database: one folder, Golfer → Date · Pro Library reads your public Drive folder · Phone upload goes through the Cloudflare relay only · Library keeps Favorites + Pro Library + one folder · SaS tab = Send a Swing lessons in the app (Dec 4): swings → Quick/Pro/Elite → goals + notes (no miss checkboxes, the Scorecard goes along) → public/private → Stripe; your Coach inbox downloads them and copies to the golfer's Drive folder · Beta order: home sim → Granite Links (staff first) → semi-private · Drawings last for the app run only · Imports and phone videos stay with the golfer they were started for · Email optional on profiles in Beta 1 (**required from v1.0.1, with a username**), right/left-handed required · Golfers log out after 30 min idle unless they stay signed in · **No coach PIN** (Dec 2) · Read the sim screen is **on by default** (Dec 2) · Every Standard recording is converted to the studio format at its real frame rate · **Installers are built by GitHub and signed with Azure** in your name (Dec 3) — no building on bbgolf or BEEF, no Smart App Control changes · Screen-reading popups: none until new numbers are read, each warning once per run (Dec 3) · Analyze shows only shots tied to the swing(s) open (Dec 3) · Scorecard mini window (always on top, 4 versions) instead of pinning the whole app on top (Dec 3) · Screen-reading reports to sendaswing.com: **on in the beta, can be turned off in Settings** (Dec 4) · **Business mode** (Dec 4): free = 3 profiles per PC, paid license on sendaswing.com = 4+; offline grace; the sendaswing.com account signed in when buying the license is its admin and sees everyone linked to it; the other golfers on licensed PCs are its students; each golfer sees only their own (and Guest) swings; Home shows the logged-in golfer's sessions by default
