# Sendaswing Desktop — project guide for Claude

Read this first in every session. It is the shared memory for this project across
chats and across Brendan's two computers.

**Three docs (Nov 30 2026):** this file = code rules, architecture, gotchas.
[`AI-NOTES.md`](AI-NOTES.md) = agent quickstart, where things stand, all
decisions (D1–D18), change log, chat index. [`ROADMAP.md`](ROADMAP.md) =
**Brendan's** short to-do list in plain language (test pass, installer, ship,
ideas). Keep ROADMAP.md short and jargon-free; put detail in AI-NOTES.md.

## What this is

Sendaswing Desktop is a golf swing video analysis studio for Windows (Mac/Linux
builds are configured but not the priority). It is Brendan's own alternative to
V1 Pro Studio / GolfTec-style analysis software, built for his Send a Swing
coaching business. Brendan is a PGA instructor with strong Windows/hardware
experience but does not write code himself — explain things in plain language,
give exact commands to run, and never assume he will hand-edit code.

Core workflows the app supports:

- **Home** — first screen in the sidebar (and the default start screen;
  Settings → Start Screen can make Capture the start screen instead). Today's
  swings as cards from the recordings folder, FO + DL of the same swing number
  paired into one card; clicking a card opens it in Analyze (two angles side by
  side via `pairedStart`, like a fresh buffered capture). Each day is a list of
  collapsible **golfer rows** (`GolferRows` in HomeView: avatar, swings, ★
  count, last time); opening a row shows that golfer's swings as a sideways-
  scrolling strip. Rows start closed each app run (open state lives in a
  non-saved store, so it survives a trip to Analyze). Today's rows show
  straight away; earlier days are listed collapsed (last 30), each row tagged
  with the golfers who hit that day ("4+ users" when 4 or more). Cards have a
  favorite star top-left on each thumbnail and the angle/club tags under it,
  next to the time. The **golfer filter**
  (All golfers | one golfer from a dropdown, `GolferFilter` in HomeView,
  remembered in `homeLayoutStore.golferFilter`) applies to Today and Earlier. Layout top to bottom: **player header** (who this
  session is for: avatar, name, HCP, working on, Switch menu with Guest and
  New player, today / this week / last seen for that player; amber when it's a
  Guest session), the **start strip** (Capture · Import · From phone, always
  three equal segments across the full width; the whole page is a drop zone →
  Quick Import, "Trim first" = Trim & Import, From phone opens the QR panel
  below the strip), then session history (left) and the **right panel**
  (right). Right panel widgets (`home/Widget.tsx`) collapse to their title
  bar with a one-line summary, and the whole panel minimizes to an icon strip;
  both remembered in `store/homeLayoutStore.ts`. Widgets: **System Check**
  (`useReadyStatus` + `ReadyCheck` in `home/ReadyCheck.tsx`: cameras, capture
  mode, trigger mic, CPU / RAM / GPU usage via `system:stats`
  (`ipc/systemStats.ts`: CPU from os.cpus deltas, RAM incl. the app's own
  share, GPU from one hidden PowerShell reading the Windows "GPU Engine 3D"
  counters every 2 s, started on first request and stopped after 15 s with no
  requests), free disk via `fs:disk-space`), **<Player>'s
  practice** (`profile/PlayerStats.tsx`) and **Activity**
  (`home/ActivityCard.tsx` + `SessionMap.tsx`, everyone). Recordings load
  through `lib/home/useRecordings.ts`; opening swings goes through
  `lib/home/openSwing.ts`. All stats are computed live in `lib/home/stats.ts`
  (sessions = days with swings, weeks start Monday). Data comes from
  `fs:list-recordings` (main, two folders deep); grouping lives in
  `lib/home/swings.ts` and understands the Swing Database names (below); it
  can still read legacy pre-Nov-28 `MM.DD.YYYY.FO.3.mp4` files, but nothing
  writes dot dates any more — **all dates are YYYY-MM-DD (D1)**.
- **Profile tab** (`components/profile/ProfileView.tsx`; Dec 3 2026 laid out
  like a profile page in the forest/gold Scorecard look: Hero with avatar,
  name, chips, all-time rating, Make active, Edit profile → Working on → Bag
  full width → Practice / Scorecard / Swings beside About / Coach notes /
  Habits / Earlier notes; Edit profile shows the form at the top) — every
  player on the left (profiles A–Z, then player folders with no profile), the
  selected profile on the right: practice stats (`PlayerStats`), then **`PlayerData`**
  (Nov 29: filled in automatically, no typing: Scorecard card from the
  golfer's `scorecard.json` via `scorecard:load`, with sessions, grades, and
  per-club usual numbers + tendency from spin axis/offline; Swings card from
  the swing index, with club/angle mix, captures vs imports and favorites;
  "Earlier notes", the old typed fields shown read-only), then `ProfileForm`
  edited in place (no popup; a Save/Discard bar appears once something
  changed). The form only keeps **basic info** (name, handed, email, phone,
  client since, home course), **handicap** (index, GHIN) and **coaching**
  (working on, coach notes). Ball flight, usual miss, goals, drills, equipment
  and numbers are no longer edited, but stay in `players.json`; prefer adding
  data the app can work out itself over new fill-in fields. Profiles live in
  `store/playerStore.ts`, saved to `players.json` in userData via
  `players:load`/`players:save`, matched to recordings by player folder name
  (case-insensitive; "Guest" is reserved). `activePlayer` (persisted) is whose
  folder captures/imports go into; `openProfile(name | NEW_PROFILE)` picks what
  the tab shows next. Each profile has **staySignedIn**.
- **Golfers = sendaswing.com usernames** (Dec 3 2026, D28): no names. New golfers
  only via `signUpOrLogIn()` (lib/online/account.ts) → the sendaswing.com pop-up
  (Create your account first, Log in below; plugin `wordpress/sas-connect` 0.2.0,
  live). Profile name = username = Swing Database folder; ProfileForm has no
  Name field. Offline → Guest.
- **Launch flow** (`layout/SwingRootSetup.tsx` then `layout/LaunchGate.tsx`,
  once per app run via a sessionStorage flag): step 1 pick the Swing Database
  folder → step 2 create your profile (required when there are none) → on
  later launches, if the active player's `staySignedIn` is off (or it was a
  Guest session) ask "Who's hitting today?" (players, New player, Guest, plus a
  "Keep me signed in" switch).
- **SaS tab** (rebuilt Dec 4 2026, Brendan; D30) — Send a Swing online lessons, native
  (`components/sas/SasView.tsx`): **Get a lesson** (`GetLesson.tsx`: swings from the golfer's
  Swing Database via `SwingPicker` (FO + DL of one swing = one swing) → Quick $10 / Pro $30 / Elite
  $50 → handicap, goals, notes (no "type of miss" boxes: a Scorecard snapshot, `buildSummary`, goes
  with the order) → public/private, pay), **My lessons** (`MyLessons.tsx`: status per order; Ready →
  video saved to `<DB>/Lessons/<golfer>/<date> #<id> <Tier>/` and opened in Analyze), **Learn**
  (`LearnPane.tsx`), **Coach inbox** (`CoachInbox.tsx`, only when the site says the account is the
  coach: download swings, open in Analyze, send the analysis back), **Website** (`SiteView.tsx`:
  the old webview, `persist:sendaswing`, locked down by `setupSasWebview`; AppShell keeps the tab
  mounted, hidden with `visibility`, never `display:none`). Needs a linked sendaswing.com account
  (`NeedAccount.tsx`). Store: `store/lessonStore.ts`. Main: `main/ipc/lessons.ts` (Stripe Checkout
  in a small window `persist:sas-checkout`; uploads/downloads through the relay `/l/` in 50 MB parts
  with tickets signed by the site; waiting uploads remembered in `<userData>/lessons-local.json`;
  coach copies swings to the golfer's Google Drive private folder through Google Drive for desktop:
  `<Drive folder>/<display name>/<date> - <Tier> #<id>/`). Site: `wordpress/sas-connect/lessons.php`
  (plugin 0.4.0; Settings → Sendaswing Lessons holds the Stripe key, relay lesson secret, coach
  email/usernames). Relay: `relay/worker.js` `/l/…` needs the secret `LESSON_SECRET`. The
  `Lessons` folder in the Swing Database is skipped by every swing walker (`LESSONS_FOLDER`).
  Videos never pass through sendaswing.com.
- **Capture** — live webcam preview (multi-camera grid), record swings to disk,
  tagged by camera angle (FO = face-on, DL = down-the-line) and club. Two modes:
  **Standard** (countdown + Record/Stop) and **Buffered** (cameras keep a rolling
  pre-roll in memory; a strike heard on a separate trigger mic — or the Save
  Swing hotkey — saves pre-roll + post-roll, converts it to studio format, and
  jumps to Analyze playing it in slow motion).
- **Import** — bring in any client video (phone, camera, broadcast), trim it
  with In/Out points, and convert it to the "studio format": H.264 MP4 where
  EVERY frame is a keyframe (all-intra), constant frame rate at the source's
  native rate, capped at 720p/1080p/original, no audio. This is what makes
  scrubbing instant — raw phone/broadcast files have keyframes seconds apart
  and can never scrub cleanly. Runs bundled ffmpeg/ffprobe in the main process.
  Two ways in (Nov 2026): **Quick Import** (`convert:quick`, queue in
  `store/importQueueStore.ts`, progress card `import/ImportQueuePanel.tsx`) —
  whole clip, 1080p max, veryfast/CRF 18, many files in a row, saved as
  `Recordings/<YYYY-MM-DD>/import.NN.mp4`, first one opens in Analyze. Used by
  Home drop/Import, Analyze drop and the clip panel's Open button. **Trim &
  Import** (`convert:start`, `ImportView.tsx`, scissors buttons) — in/out points
  and options, saved through `importPath()` like Quick Import (same day
  folder, same `import.NN` / `<Club>-<Angle>-NN` names). Both go through
  `encodeStudio()` in `ipc/convert.ts` — use it for any new studio-format
  encode. The **Pro Library** (`ipc/proLibrary.ts`) also runs downloads through
  it, so tour swings scrub like imports; if that fails it keeps the original.
- **Swing Database** (Nov 2026, decision D13, `ipc/swingStore.ts`) — the one
  folder everything is saved in (settings `recordingsDir` + `swingRootChosen`;
  chosen on first launch by `layout/SwingRootSetup.tsx`):
  `<DB>/<Player>/<YYYY-MM-DD>/` with **untagged** `capture.<FO|DL|Other>.NN.mp4`
  / `import[.<Angle>].NN.mp4`, and **club-tagged** `<ClubKey>-<Angle>-NN.mp4`
  (`7i-FO-01.mp4`, `DR-DL-03.mp4`, `52deg-01.mp4` with no angle) for
  captures, Quick/Trim imports alike (Brendan, Nov 29; exact club keys Nov 30,
  D19, see **Clubs**). Files from before Nov 30 may say `Driver`/`FW`/
  `Hybrid`/`Iron`/`Wedge`/`Putt` and still parse (Driver → DR, Putt → PUTT;
  FW/Hybrid/Iron/Wedge stay broad tags); Rescan renames `Driver-…` to
  `DR-…`. Tagged NN counts that club's swings in the
  folder (`nextNumber(dir, kind, club)`; FO + DL of one swing share it);
  untagged NN counts that kind. Tagging/untagging later renames through
  `swings:retag`; whether a tagged file was a capture or import is kept in the
  index (`kind`). Rescan also converts older `capture.FO.01.Driver.mp4` names.
  Quick Import tags a club found in the source name ("… 7 Iron.mov" → 7i,
  `clubFromText`).
  `Guest/` when no player; `Tour Library/<Drive
  subfolders>/<real name>.mp4` for Pro Library downloads; `swing-index.json` in
  the root (keyed by path relative to the root, forward slashes) holds what names
  can't: favorites, tags, notes, original import name, Drive id. ALWAYS build
  paths with `capturePath()` / `importPath()` / `tourPath()` and call
  `recordSwing()` after writing a clip — never hand-build names. The player is
  `usePlayerStore.activePlayer` (picker: `layout/ActivePlayerPicker.tsx`), sent
  to main with each capture/import. File names alone must stay enough to rebuild
  the index (a rescan).
  **Editing (Nov 29 2026, stage 2):** `swings:list` (names + index merged),
  `swings:update` (favorite/tags/notes, index only), `swings:retag`
  (angle/club/player = rename/move: club and player move every angle of the
  capture together, a player change takes the next free number in
  `<Player>/<same date>/`, two-step rename via temp names, undone on failure,
  index entries move with the file), `swings:rescan` (rebuild/repair the index
  from the folders). Renderer side: `store/swingDbStore.ts` (bumps `version`
  after every change; `useRecordings` and Analyze's star re-read on it;
  `applyRenames` re-points open clips in clipStore / Analyze / the right
  panel). Tags live only in `swing-index.json`, never in file names.
- **Clubs** (Nov 30 2026, decision D19) — one catalog in `src/shared/clubs.ts`
  (compiled by main AND renderer; both tsconfigs include `src/shared`): the
  SendASwing Club Badges V4 set — DR, 1–9W, 1–9H, 1–9i, PW/GW/AW/UW/SW/LW/XW,
  40°–72° (keys `40deg`…`72deg`), MINI/DI/UT/CHIP/PT/PUTT/OTHER. Each club
  has a file-safe **key** (`7i`, `52deg`), a badge **label** (`7i`, `52°`),
  a name, a group and a typical loft. ALWAYS store keys; show `clubLabel()`.
  `toClubKey()` reads anything typed or saved (old "7 Iron" → 7i);
  `clubKeyFromNamePart()` / `parseTaggedFileName()` are the strict file-name
  versions; `clubFromText()` finds a club in a free-form name. Badges are
  drawn by `common/ClubBadge.tsx` from the outlined lettering in
  `common/clubBadgePaths.ts` (ring gets thicker when small; selected = gold
  fill). `common/ClubSelect.tsx` is the one club picker (trigger badge →
  popup with the player's bag + All clubs; fixed-position so panels can't
  clip it). **Bag:** `PlayerProfile.bag` (keys, any number, longest first,
  `cleanBag`) edited on the Profile tab (`profile/BagEditor.tsx`, saves
  straight away; ProfileForm keeps the latest bag when it saves);
  `useBag(name)` reads it. **Default bag** (Nov 30 2026): new golfers, and
  any profile saved with no bag, get `DEFAULT_BAG` (DR 3W 3H 4–9i PW GW SW LW
  PT); the bag editor's "Reset to default bag" replaces "Clear bag". Bag
  changes go through `setBag(id, bag)` (reads the latest bag, so quick clicks
  don't undo each other). One profile per name: `load` merges same-name /
  same-id copies (newest fields, a real bag beats a default one) and writes
  the cleaned list back; `upsert` of a new profile with an existing name
  updates that one (duplicate profiles made the Profile list, bag and club
  pickers show twice). **Edit bag link** next to the club pickers
  (`ClubSelect bagLink`: Capture, Scorecard, Import) opens the Profile tab
  with the bag editor open (`openProfile(name, { bag: true })` → `focusBag`). **One club per session:** `lib/clubSelection.ts`
  `selectClub()` sets both Capture's `pendingClub` and the Scorecard's
  `currentClub`.
  **No club** (Nov 30 2026): picking a club is optional. Every app run
  starts on no club (the club is no longer saved between runs): the blank
  badge (pack's BLANK) with "Select Club" in a small gold box (`ClubSelect`
  `prompt`: Capture, Scorecard + widget, Import; editors just show the blank
  badge). Scorecard shots with no club or OTHER form one pool, `NO_CLUB`
  (`isNoClub()` / `poolKey()`): graded by `gradeNoClub()` in the engine
  (PLACEHOLDER for Brendan's own no-club algorithm: grades each shot as the
  club its flight looks like, `flightLikeSpec`; its own "No club" row, kept out
  of the per-club grades; in the overall grade each shot counts in the group of
  its look-alike club), learned like a club, and
  saved apart in `<DB>/scorecard-noclub.json` beside swing-index.json (by
  player folder), never in the golfer's own scorecard.json.
- **Art icons** (Nov 30 2026) — icons cut from Brendan's SendASwing art (Drive
  `SaS-Desktop/SendASwing Art - Picks`; numbers = the "SaS Desktop Art Gallery"
  artifact) live in `common/artIcons.ts` as embedded white-on-transparent PNGs,
  all in the same ticked ring at one line weight. Draw them with
  `common/ArtIcon.tsx` (CSS mask, so Tailwind text colours tint them). First
  use: Home start strip; the sidebar uses the #6 nav set drawn INVERSE (solid
  disc, drawing cut out: `nav*`, reads at 26 px). Earlier use: (Capture #6, Import #6, From phone #14; spare import
  icons `importFolder` #27 and `importScan` #157). Add new art icons the same
  way rather than as loose image files.
- **Send from phone** (Nov 2026, `ipc/phoneUpload.ts` IPC + `ipc/phoneRelay.ts`
  client + `home/PhoneUploadCard.tsx`) — **Cloudflare relay only** (Brendan's
  call: no same-Wi-Fi server; if the relay is down the feature is simply off).
  Worker + R2 at `sendaswing-relay.brendan-e43.workers.dev`, source in
  `relay/worker.js` (paste into the Cloudflare dashboard editor to deploy).
  Nothing talks to the relay until **From phone** is clicked on Home (keeps idle
  PCs off the free tier): opening the card makes the code straight away (or
  shows the one already open); after Close/an error a **New QR code** button
  makes another. Then the PC opens a session (Bearer
  `MAIN_VITE_RELAY_TOKEN` = the Worker's `APP_TOKEN` secret); the QR is the
  session link; the code closes after 15 quiet minutes (`OPEN_WINDOW_MS`;
  the Worker stamps `activeAt` when the phone opens the link or starts a
  video, which extends it) or on Close (`phone:stop` → `phone:closed`). The
  phone uploads in 50 MB R2 multipart parts; the PC polls
  `/api/session/<id>/files` every 3 s — this reads the waiting-file list kept
  inside `s/<id>/session.json` (one Class B read; never add a bucket listing to
  the poll path), updated with etag-conditional puts — then downloads to
  `userData/phone-inbox/<ms>-<name>`, deletes from the relay, emits
  `phone:received` → AppShell calls `importQueueStore.quickImport()`;
  `convert:quick` deletes inbox files after a successful import. Limits are
  enforced in the Worker (400 MB per code, 40 videos/code, 2 h max, 5 GB
  waiting in total).
  QR codes come from `lib/qr/qrcode.ts` (own encoder, byte mode, level M) — if
  you change it, re-verify by decoding real codes.
- **Analyze** — frame-accurate scrubbing with a WebCodecs-based decoder,
  play/pause/speed, horizontal flip, and drawing tools (lines, etc.) over the
  video on a canvas overlay.
- **Compare** — two clips side by side with sync controls.
- **Library** — three tabs: **Favorites** (`library/FavoritesPane.tsx`: only
  starred swings, incl. Tour Library ones; filters golfer / angle / club /
  kind / tag / date range, search incl. notes, newest/oldest, tick two →
  Compare, pencil → editor drawer for player/angle/club/tags/notes, Rescan),
  **Pro Library**, and **My Folder** (any folder of videos: search by name /
  angle / club, angle + club filters, newest / oldest / name sort, tick two →
  Compare, Choose folder… straight from the tab). The settings key
  is still `librarySource: 'mine'` for the Favorites tab.
- **Favorites** — a swing must be starred to appear in Library → Favorites.
  Every swing thumbnail has the star top-left (`common/FavoriteStar.tsx`,
  with `AngleClubTags` for the tags under a thumbnail): Home cards, Favorites
  cards, Pro Library cards once saved, Analyze's clip panel; plus Analyze's
  toolbar star and the **F** key (`useActiveFavorite` in AnalysisView). Star
  state comes from `useFavoritePaths()` (swingDbStore). Only for files inside
  the Swing Database (My Folder thumbnails have no star). Analyze's clip panel groups clips by day (today open,
  past days collapsed, newest first); its angle/club buttons rename saved
  swings through `swings:retag`.
- **Scorecard** (beta, Nov 29 2026, `components/scorecard/ScorecardView.tsx`;
  rebuilt Nov 30 in the art style: forest green + gold, Tailwind `forest-*` /
  `gold-*` colours — the rest of the app will follow) — header over art #84,
  three medallions (Session · This club · No club), shots list / **shot plot**
  + numbers tiles / shot grade panel, then session grades per club and Your
  numbers. **Shot plot** (`scorecard/ShotPlot.tsx`): each shot as its miss
  (x = offline, y = carry − the carry it was aimed at, `ShotScore.target` set
  by the engine), equal scale; toggles This club / All today, History off /
  7 / 30 days / all, Spread (1 SD + 2 SD ellipses, averages); below it today
  vs history numbers, a left/right vs long/short correlation line and the
  grade-per-session trend. Maths in `lib/scorecard/analysis.ts` (tested
  against known spreads); history = every earlier day's session file via
  `scorecard:history`, regraded in `lib/scorecard/useScorecardHistory.ts`.
  Art in `scorecard/scorecardArt.ts` (embedded JPEGs) + `sc*` icons in
  `common/artIcons.ts`. Engine installed: **Golf Skill Rating v2**
  (`lib/scorecard/engines/golfSkillRating.ts`, Brendan's golf-flight-rankings
  algorithm; spec = his Claude Doc "Golf Skill Rating v2", linked in the file
  header). 100 = a perfect shot for THAT golfer: target carry comes from their
  own ball speed (median of the session, first 3 shots per club = warm-up),
  shot grade = 70% accuracy to that target + 30% strike/flight; per-club
  session grade = 65% quality + 15% ball-speed CV + 15% smash SD + 5% distance
  check; overall = club groups weighted 25/15/15/25/20. **Live** mode (running
  grade, rolling 10-shot baseline) and **Test** mode (N shots per club,
  downside-weighted). All tuning numbers live in `TUNING` / `CLUB_TABLE` at the
  top of the engine — calibrate there, don't scatter constants. The engine
  reproduces every worked example in the doc (A 94.2, B 83.1, shank 12.8,
  15-shot test 86.3, wrong-club check 51) — re-check those after any change.
  Engines may implement `gradeSession` (whole session) or the older `score`
  (per shot); register in `lib/scorecard/engine.ts`.
  **Engine v3 (in progress, D20, Nov 30 2026):** physics in
  `lib/scorecard/physics/` — `flight.ts` (birdies-unity ball flight + spin
  axis/curve), `tourTable.ts` (TrackMan tour rows, every club by loft,
  `idealFlight` = target carry for a ball speed), `rollout.ts` (level-ground
  roll, SUPPLEMENTARY: never graded), `anatomy.ts` (handedness: world signs
  in, `…Open` = golfer-relative out; start line, curve, face read, face rule).
  Run `npx tsx src/renderer/src/lib/scorecard/physics/checks.ts` after any
  change there (28 checks). **Target Grade v3 is the installed engine**
  (`engines/targetGrade.ts`; v2 kept, swap the line in `engine.ts`). It
  reads the shot, works out the TARGET (club: usual ball speed × ideal
  launch/spin × learned ratio, prior fades fast; no club: the shot's own
  speed/launch/spin), grades the real carry against it. Sim numbers are
  NEVER replaced; missing ones are filled in (`v3/fillIn.ts`) and shown with
  \* — listed in `ShotGrade.estimated`, never saved into the shot.
  `v3/diagnose.ts` names the number behind each miss and the session
  pattern; `v3/memory.ts` + `<DB>/<Player>/scorecard-memory.json` remember
  learned targets, target history and patterns (one entry per date; the
  engine returns it as `SessionGrade.memory`, the store saves it). The engine
  gets handedness + memory through `SessionOptions.context`
  (`scoringContext()` in scorecardStore). Run
  `npx tsx src/renderer/src/lib/scorecard/v3/checks.ts` after changes.
  Rules: grades on carry; learning moves the TARGET,
  never the strictness (zones stay on the scratch baseline); progress charts
  regrade history with the current model. Shots are entered by hand
  for now. **Every club is graded** (Nov 30, D19): `specFor(key)` uses the
  13 CLUB_TABLE rows exactly (Driver = DR, 7 Iron = 7i …) and works out every
  other club along the wood line (woods/hybrids) or the iron line (irons,
  wedges, loft badges) by its loft; putters/CHIP/OTHER aren't graded. Each
  club key is its own pool (a 56° is not pooled with SW). Old saved data
  ("7 Iron") is folded into keys by `canonicalClub()`. **Session, learning,
  files** (Nov 29): the session lives in
  `store/scorecardStore.ts` (shared by the Scorecard tab and the Capture
  widget; AppShell calls `loadFor(activePlayer)` when the player changes).
  Every shot is saved through `scorecard:save` (`ipc/scorecard.ts`) to
  `<DB>/<Player>/<YYYY-MM-DD>/scorecard.json` (that day's shots + grades) and
  folded into the golfer's personal `<DB>/<Player>/scorecard.json` (one
  per-club metric summary per session date + combined `learned` numbers;
  Welford count/mean/spread, so re-saving a session never double-counts).
  Learning helpers in `lib/scorecard/profile.ts`, derived values in
  `lib/scorecard/useScorecard.ts`. Each shot is tagged with the club from
  `ClubPicker` ("What club are you hitting?": the player's bag as badges,
  or DR/3W/4H/5i/7i/9i/PW/SW until they have a bag); a club's numbers are **known**
  after 3 shots (`CALIBRATED_SHOTS`) and each new shot then lists up to 3
  metrics furthest from usual (≥ 1.5 spreads, `FLAG_Z`, with `MIN_SPREAD`
  floors). First launch (once per PC, `introSeen`): `ScorecardIntro` = a
  short intro (art placeholder, marked `ART:`). **No calibration** (removed
  Nov 30 2026, Brendan): three scores run from the first shot — each club,
  the overall session (no-club shots count in the group their flight looks
  like), and No club. **Capture strip** (`scorecard/ScorecardWidget.tsx`,
  centered in the top row of Capture's footer `RecordingControls`, between
  the club button and the player; hideable via `widgetOpen`; it used to float
  over the cameras): last shot grade, running grade for the current club (or
  No club), session grade, top deviation. It only reads the scorecard store. Rule for screen scan and
  anything else that runs beside Capture: cameras and capture/saving come
  FIRST — never open a camera, never touch the capture buffers, run at low
  priority and throttled, skip work while a buffered save/encode is running.
  **Screen scan** (later):
  `lib/scorecard/simLayouts.ts` has where 12 sim screens draw their data tiles
  (GSPro, Trackman TPS/Range, FSX Play/Pro, E6 Connect, Uneekor Refine/View,
  Awesome Golf, TGC 2019; normalised boxes, measured Nov 29) plus
  `matchTileLabel()` and `parseTileValue()` — match tiles by their LABEL, never
  by position (most sims let users reorder tiles).
- **Launch monitors** (Nov 30 2026, `src/shared/launchMonitor.ts` +
  `src/main/ipc/launchMonitor/` + `store/launchMonitorStore.ts` +
  `settings/LaunchMonitorSettings.tsx`): every way shot numbers reach the
  Scorecard, each switched on in Settings → Launch Monitors (all OFF by
  default; nothing listens until switched on). Settings in
  `<userData>/launch-monitors.json`. **GSPro OpenConnect v1**
  (`openConnect.ts`): *receive* = stand in for GSPro on 921 (answers
  `{"Code":200}` to every message, sends the Sendaswing club as a 201 player
  message); *relay* = listen on 9921 IN FRONT of GSPro, pass every byte both
  ways untouched, read shots on the way past, file them under GSPro's 201 club.
  **Garmin R10** (`garminE6.ts`): the Garmin Golf app's E6 Connect protocol on
  2483 (Handshake → Challenge → Authentication, Ping every 10 s, ACK every Set*,
  SendShot → ACK/ShotComplete/Disarm/Arm; R10 spin axis 0–360 flipped like the
  open-source connectors), optional forward to GSPro (`gsproClient.ts`).
  **Web inbox** (`httpInbox.ts`, 2485, localhost unless allowLan; JSON
  content type required, no CORS, so browser pages can't post). **Export
  folder** (`folderWatch.ts`: files present at start are history; a file is
  read only after its size holds for one 3 s pass) and **one-off CSV import**
  (`readCsv`: header aliases + units row + L/R signs; Trackman, Garmin, Rapsodo,
  FS Golf, Foresight, Uneekor, SkyTrak). **Read the sim screen** (Dec 1,
  `screenScan.ts` + `ocr.ts` + `src/shared/screenTiles.ts`): screen grab each
  1 s, OCR only after the tile areas change then hold still, Windows' built-in
  OCR via one persistent Windows PowerShell 5.1 process (not pwsh 7), paused
  while `isBufferedSaveBusy()`; problems go to `scan:issue` → `ScanIssuePopup`.
  Match tiles by LABEL, never position. `simLayouts.ts` now lives in
  `src/shared/` (renderer file re-exports). Checks:
  `npx tsx src/shared/screenTilesChecks.ts`. Renderer: club = the monitor's
  (and it becomes the session club via `selectClub`) or Sendaswing's, per
  `clubFrom`; optional `triggerCapture` saves a Buffered swing at
  `now − triggerLatencyMs`; Test shots (`extra.test`) are never saved.
  Directions everywhere: + = right of target. Checks:
  `npx tsx src/shared/launchMonitorChecks.ts` (52) and
  `npx tsx src/main/ipc/launchMonitor/checks.ts` (25, real sockets, no Electron).
- **Online account** (v1.0.1 branch, D25) — one account for sendaswing.com and
  the app. WordPress plugin `wordpress/sas-connect/` (REST `sas/v1`, `/app-connect/`
  page, leaderboards + shortcode); app side `main/ipc/online.ts` (locked log-in
  window, PKCE-style code exchange, token sealed with safeStorage) +
  `lib/online/account.ts` (`PlayerProfile.onlineAccountId`). Never handle site
  passwords in the app. Guests never link and keep nothing but the master
  learning. Test against staging with `MAIN_VITE_SAS_SITE` in `.env`.
- **Settings** — recordings folder and library folder, stored in
  `settings.json` under Electron's userData path. Capture/replay preferences
  and hotkeys live in the renderer's persisted `settingsStore` (localStorage).
- **Stream window** — a separate "SaS Stream" window (opened/closed ONLY with
  the Stream button at the bottom of the sidebar; Brendan, Nov 29: no toggle in
  System Check or Settings — Settings keeps just the OBS help text and the
  "Show labels on stream" option) for OBS Window Capture. On Capture it shows the
  live cameras laid out like the Capture grid (1 = full, 2 = side by side,
  3–4 = 2×2); on Analyze it replays the swing — every angle of the latest
  buffered swing, all starting together at the replay speed, looping, kept in
  sync. Optional LIVE / REPLAY / FO·DL labels. Double-click = fullscreen.
- **Course generator** (Dec 9 2026, Sim Stage 1, D26) — `src/shared/course/`:
  the Birdies Unity course engine ported to plain TypeScript (no Electron or
  React imports, so main, renderer or a worker can run it). `design.ts` =
  design settings + SAS1 share codes (`parseDesignCode`/`designCode`),
  `planCourse(design).make(i)` = hole i, validated (retry loop, safe fallback
  after 30 tries). `generator.ts` `generateHole(seed, options)` (generations
  1–5; 5 = the design menu), `validate.ts` = the scratch/short-hitter bot +
  landing roll-out, `recipe.ts` = saved course files (Season 1 venues), and
  `identity.ts` = Birdies' SHA-256 "world-…" hole fingerprint. RULE: same
  seed → same hole, byte for byte. Keep the random draws in the same order, use
  `jsRound` (half up) / `csRound` (banker's) exactly where Birdies did, keep
  grids Float32/Int8. After ANY change run
  `npx tsx src/shared/course/checks.ts` (in npm test; `--all` = all 2,700
  recorded holes, ~20 min); fixtures in `tools/birdies-baseline/data/`. A
  deliberate generator change (Stage 2) must become a new generation number,
  never alter generation 5, or saved courses and share codes change.
  **Generation 6** (Dec 10 2026, Stage 2, Brendan's seed rule): the LAYOUT
  comes only from the layout seed + layout settings; conditions never touch
  it. `planCourse.make` builds the layout on the biome's default day
  (`defaultConditions`), then `applyConditions` lays the day on top
  (firmness grid, stimp, wind, grain, grass, pin from the layout's own pin
  spots). Share codes: `codes.ts` (no generator imports): SAS1 = gen 5,
  **SAS2** = layout seed + conditions seed + settings; a SAS2 code is the
  course's records key (other conditions = new code, same `layoutKey`). Gen
  6 adds more doglegs, double doglegs (long par 4s, most long par 5s) with an
  inside-corner shortcut bunker, and real trees (`trees.ts`: species per
  biome, height, canopy radius, canopy base, trunk; edge trees keep
  punch-out room: canopy base ≥ 3 yd, trunks ≥ 3 yd apart). Ball vs tree:
  `obstacles.ts` (`firstTreeHit` / `firstHitOnPath`: trunk cylinder +
  canopy ellipsoid; rocks are ground). Gen 6 checks: `checks6.ts` (run by
  checks.ts). Gen 5 vs 6 report: `npx tsx tools/course-report/compare.ts`.
  **Gen 6 round 2** (Dec 10 2026, still unreleased, so changed in place):
  `gen6.ts` = rarer doglegs, corner bunkers on some corners only, a rare
  near-90° dogleg (~1 per 2 rounds) with a water or sand risk-reward corner,
  fairway styles (`Fairway6`: classic / landing zones / target fairways in
  rough / wide open), a lake along the hole, in-play features (feature trees,
  groves, rock formations, swamps; `hole.features`). EVERY number lives in
  `tuning.ts` (`DEFAULT_TUNING` + `TUNING_KNOBS` for the panel); codes always
  use the defaults, other tuning is a preview (`planCourse(d, tuning)`).
  Each gen 6 piece draws from its own `Rng(hashSeed(seed, 655x))` stream.
  `surround.ts` `buildSurround(hole, design, aspect)` = screen-fill scenery
  (Brendan: the full overhead view has no black space): the hole keeps its
  height, the sides get plain woods (sea on Islands; Brendan, Dec 10: no
  made-up holes); it never touches the hole, its checks or fingerprint.
  Gen 6 Islands: each landing island is all fairway with a rough border
  (`ISLAND_FAIRWAY`) and features are kept only on the islands.
  Islands round 3 (Dec 10): `islandLayout6` in gen6.ts (own stream
  6700): wild multi-lobe islands of every size, tee linked by stepping
  islands or a short carry, par 5 big safe island vs small shortcut island,
  islets, beaches (sand at the shore is allowed on gen 6 Islands), palm
  clumps, raised tees (`islandTeeLift`); knobs in the Islands tuning group.
  **Sim tab** = `components/sim/SimHome.tsx` (Dec 10 2026, Brendan): a quick
  game-mode page (Quickplay, Career, Online play, Dice golf; unbuilt ones say
  Coming soon; Quickplay links to the course preview). **Test tab** = the Sim
  workbench (`SimWorkbench` in `components/sim/SimView.tsx`, kept there for a
  while): Course · Trees · Rocks · Ground ·
  Performance (section bar, last one in localStorage `sas-sim-section`;
  each opens on first use, then stays loaded, hidden). Trees/Rocks/Ground are
  the prototype labs as self-contained pages in `src/renderer/public/sim-labs/`
  (own panels and saved settings, local three.js in `sim-labs/vendor/three`,
  CC0 + old Birdies textures in each `tex/`, ~65 MB; bake scripts in
  `tools/sim-labs/`). The Ground lab's `gen.js` is the course generator
  bundled by `node tools/sim-labs/build-gen.mjs`: rerun after generator
  changes. Performance = `PerformancePanel.tsx` (generator speed per biome,
  graphics card facts).
  **Quality tiers** (Dec 10 2026, Brendan): Ultra / High / Medium (default) /
  Low / Potato, picked in the workbench bar, saved in localStorage
  `sas-sim-quality`. Caps (tree + rock detail, forest/rock counts, LOD
  distances, grass density/radius, shadows, pixel ratio, fps, texture cache)
  live in `sim-labs/quality.js`; `lib/sim/quality.ts` is the app side (keep
  both in step). Labs reload on a tier change and draw ONLY while their
  section shows (`{sasActive}` message from `LabFrame`): hidden labs drawing
  at full speed was what slowed the app.
  **Obstacle plan + course art** (Dec 10 2026, Brendan approved): the layout
  says WHAT goes WHERE, the generators say what it LOOKS like.
  `src/shared/course/obstaclePlan.ts` gives every tree a role (feature / edge
  = within 12 yd of open ground / deep woods / scenery fill) and a variant,
  every rock blob a type from the biome's rock types (long blobs → ledge-like)
  and a variant, all from the layout seed; it never changes the layout,
  fingerprint or collision. `lib/sim/courseArt.ts` grows a few shapes per
  species / rock type per course with the LABS' OWN CODE (`lib/sim/kit/
  treeGen.js` + `rockGen.js`, generated: after changing a lab's generator run
  `node tools/sim-labs/build-kits.mjs`), bakes one impostor atlas per
  species, and instances them: full near, lite further, impostors for woods
  and scenery (distances per tier in `COURSE_ART`). Shapes come
  from the course's seed (`courseSeed`) and are shared by all its holes.
  **Course ground** (Dec 10 2026, Brendan): `lib/sim/courseGround.ts` puts
  the Ground lab's turf on the 3D course (CC0 photo textures + normal maps
  per surface, mowing stripes, green cross cut,
  one mowing direction
  per hole, tee to green, so no seam at doglegs (`uMow`; tee box `uTeeDir`),
  raked bunkers with a lip, bunkers and lake beds carved down, shader water,
  blade grass round the camera on rough/fescue/fringe). Shaders, slot
  presets and texture loader come from the lab itself (`kit/groundGen.js`,
  made by the same `build-kits.mjs`: rerun after changing the Ground lab).
  Texture size, blade density/radius and mesh step per tier in `COURSE_ART`.
  **Test → Course sliders** (Dec 10 2026, Brendan): the right panel has
  Hole & day / Tuning / **Grass**. Grass = the Ground lab's knobs (mowing
  pattern, stripes, blades, edges, depths, a photo texture per surface),
  `lib/sim/groundSettings.ts`, localStorage `sas-sim-ground`, blade caps
  from the tier. Tuning → **Day, exact** = `shared/course/dayOverrides.ts`:
  wind speed/direction, temperature (new, biome default, nothing uses it
  yet), stimp, firmness, roll, spin grip, moisture, grass/rough, grain, laid
  over what the day seed rolled (`withDay`); localStorage `sas-sim-day`; New
  day clears them. Both are part of the course code (below).
  **Course codes carry everything** (Dec 10 2026, Brendan): a code
  is LOCKED and self-contained; editing anything = a new code. SAS1/SAS2
  unchanged; **SAS3** (`shared/course/courseCode.ts`, `courseCode` /
  `parseCourseCode`) = the SAS2 part + base-32 extra: exact day values,
  grass (only what differs from defaults), the build profile's tree
  (max 12) and rock (max 8) types as lab preset + changed numbers, and
  generator TUNING that differs from `DEFAULT_TUNING` (fairway width,
  green size, doglegs …: this one DOES change the layout, so the worker
  gets `withTuning(code.tuning)`). Nothing set by hand = plain SAS2. Key
  lists in courseCode.ts are APPEND ONLY. The look never touches layout,
  collision or fingerprints. Gen 6 knobs `fairwayWidth` / `greenSize`
  (× 1 = unchanged, no extra draws) are the design menu's easy sliders. Checks:
  `courseCodeChecks.ts` (run by checks.ts). Test → Course keeps the code
  in localStorage `sas-sim-code`; every slider (tuning too) makes a new code.
  **Build library / profiles**: Trees and Rocks labs have Save tree / Save
  rock (`sim-labs/buildLibrary.js` → localStorage `sas-build-library`);
  named build profiles (`lib/sim/buildLibrary.ts`, `sas-build-profiles`)
  are picked in **Sim → Quickplay → Design a course** (`DesignMenu.tsx`,
  Brendan's 2nd pass: ONE menu in sections Course / Conditions / Grass /
  Your own trees and rocks (optional, with the Trees and Rocks labs
  embedded); each section = a few easy sliders + a "More" fold with every
  setting; Make course → code, Preview opens Test → Course). Round 3
  (Brendan): full width; top section = course NAME (default from the
  layout seed + biome, `shared/course/courseName.ts`, word lists APPEND
  ONLY; only a changed name rides in the code), big 9/18 and Par 3 /
  Normal / Championship buttons, biome (switching resets the settings to
  that biome's defaults, after asking). The menu embeds the labs with
  `?simple=1` (`simpleMode` in `sim-labs/buildLibrary.js`: 3D left,
  sliders right, Build profile on top; Test keeps the full labs); saved
  types sit above as cards (use / stands in for / Open = postMessage
  `sasLoadType` into the lab). Saved tree /
  rock types keep full Ultra detail (the labs' shape sliders reach Ultra,
  only the preview is trimmed); `courseArt.ts` trims density / branches /
  sub / rock detail to each PC's tier (`COURSE_ART`). A
  profile is COPIED into the code, so later edits never change a made
  course. Each type stands in for one course species / rock type or for
  any (`for`); `courseArt.ts` picks one per tree by its variant. The Test
  tab keeps one section per generator (Brendan).
  **Sim look** (Dec 11 2026, Brendan: only the UI ideas from his Course
  Designer mockups, NO tab changes, none of its new features): the design
  menu has a fixed header (serif name, Load code, Make course) over three
  PAGES (Brendan, later the same day): 1 Course (setup, layout, conditions),
  2 Trees and rocks (the labs; ticking a saved type switches "use my own"
  on), 3 Grass (sliders beside the course's own holes in 3D,
  `LiveHole.tsx`: grass changes show at once, a new seed or layout setting
  rebuilds the hole). **Randomize** on every page = a new LAYOUT SEED only;
  it must never touch another setting. Pages stay mounted (`invisible`); panels
  `#1c2521` on `#101613`, gold = active only. Sliders = `SimRange.tsx`,
  switches/ticks = `.sim-ui` in globals.css; the labs get the same look from
  `sim-labs/theme.css` + `theme.js`, loaded after each lab's own styles.
  **Ultra close-ups** (Dec 12 2026, Brendan: "the eye draws quality of
  display from how the trees look"): ULTRA ONLY, everything gated on
  `tier.hero` / `SAS.Q.hero`; lower tiers must keep drawing exactly the
  same. Trees `buildHero` (same skeleton + seed as the normal tree, so no
  jump), rocks `makeHeroRock`: both live in the labs, above their "three
  setup" line, and reach the course through build-kits. `Forest.pickHeroes`
  gives them to the nearest front-row and feature trees in view only, built
  one at a time after the forest is up (`onHero`). The sun's shadow map
  follows the camera (`castShade`) and the turf's own shader reads it
  (`patchShade`: it throws if a lab shader marker moved). Ultra redraws at
  ~30 fps while on screen (wind); Medium and High draw on every screen
  refresh that fits (about 60 fps).
  **Borrowed from ProcThreeTree** (Dec 13 2026, Brendan: "copy the pieces as
  we are going for the budget build"; MIT, keep `THIRD_PARTY_NOTICES.md` and
  the note at the top of each piece). All switched per tier in `COURSE_ART`;
  Low and Potato use none of it and must keep drawing as before. `relit` =
  far trees as one quad lit by the scene's own sun (`relitImpostor.ts`;
  Low keeps the crossed cards). `wind` = one 4-byte `wind` attribute and one
  shader for full, lite and close-up trees, and their shade (`windAttr`,
  `windPatch`, `windDepth` in the trees lab). `screen` = detail by size on
  screen with 8% slack (`treeLod.ts` + checks); the front-row rule still
  decides who may have real detail. Ultra only: main limbs are fitted into
  the trunk (`findJoint` / `fitJoint` in the trees lab, `b.root` = where on
  the trunk; finer branches only get a collar). `full` / `lite` yards now
  only matter for rocks on those tiers.
  **60 fps on High** (Dec 13 2026, Brendan: "at high i should be able to
  achieve a stable 60fps on this laptop"). `force_high_performance_gpu` in
  `main/index.ts`: without it Windows gave the app a laptop's slow built-in
  chip (High 24-32 fps; the RTX 3070 holds 60). `lib/sim/frameBudget.ts`
  (High and Medium): card time over 13 ms for a while = one step less
  sharpness and tree detail, never back up until a quality is picked. It
  reads card time, not fps: on battery the laptop itself limits 3D (about
  30 fps, and the slow chip when nearly empty), so always measure plugged in.
  **Hole on screen first** (same day): `courseClient.ts` is a queue. Waited-for
  holes go first; `loadHole(..., true)` = background, only when idle and no
  hole is being built in 3D (`holdBackground`). Trees show one kind at a time.
  **Texture tiles** (Dec 11 2026, Brendan: every texture as tiled,
  scrollable pictures, no drop-downs). Labs: `sim-labs/tiles.js` turns each
  texture `<select>` into a tile panel; the hidden select stays the source of
  truth, so lab code is untouched. Grass: `TexturePicker.tsx` (design menu
  page 3 → Textures tab, and Test → Course → Grass); two layouts to
  compare at first; Brendan's pick (same day): **the hole chooses the
  surface**. A click on the 3D hole (`SimScene.pickSurface`: scenery too, a
  tree = the ground it stands on) sets the surface, it glows gold, "Editing
  <surface>" stays on the view, and texture clicks change that surface until
  another is chosen. A thumbnail per surface sits above the textures (Brendan
  wanted that back) and picks it too. Pictures = each lab's `thumb/` from
  `tools/sim-labs/bake_thumbs.py`: rerun after adding a texture.
  `kit/groundBiomes.ts` (each biome's own textures) comes from build-kits.
  **No build profiles** (Dec 11 2026, Brendan; replaces what's said above):
  ticking a saved tree / rock is the only choice (`Ticked` in
  `lib/sim/buildLibrary.ts`; none ticked = the biome's own). The library is
  per PC; each type has `by` = the golfer who saved it, and the list has
  Mine / Everyone. **Star = featured** (`FEATURED` in courseCode.ts, stored
  in `LookType.for`): it draws only the layout's feature trees, or the main
  rock of a rock formation; their SIZE still comes from the layout
  (`bigTreeScale` 1.6 for trees, nothing for rocks yet; to be tuned with
  Brendan). The labs list every species / rock type in one
  `POPULAR` order (no biome step); simple mode = save (own box), seed, species, then
  Textures | Shape and colour tabs. Quality picker on every designer page.
  Grass page → Mowing and blades: one box per section (`GROUND_KNOBS` groups),
  each setting shown once; fairway and rough each have a pattern, width and
  strength. `roughK` / `greenK` missing from a code = derived from `stripeK`.
  **Course section** (`CourseSection` in `components/sim/SimView.tsx`) is the course preview:
  code box, New course (biome/mode/9-18), New day (same layout, new
  conditions), Map (`lib/sim/drawHole.ts`) or 3D (`SimScene.ts`, plain
  three.js, lazy loaded, render on demand; cameras in `simCameras.ts`:
  Player, Landing 45°, Green, Overhead, Free; C cycles; arrow keys move,
  Shift = faster, `stepMove`, also in Quickplay), both filling the
  view with the scenery. Right panel: Hole & day facts, and a deliberately
  plain Tuning panel (seeds, every course + day setting, every tuning knob;
  saved in localStorage `sas-sim-tuning`). Holes are made in a Web Worker
  (`lib/sim/courseWorker.ts` via `courseClient.ts`; it caches finished holes
  and rebuilds only the scenery when the view's shape changes), never on
  the main thread.
- **d20 Quickplay** (Dec 11 2026, Brendan; test mode, arcade, tour
  distances): Sim → Dice golf → Play d20 Quickplay (`components/sim/
  QuickplayView.tsx`) plays the course in `sas-sim-code`. A d20 roll
  becomes LAUNCH NUMBERS (`lib/sim/d20Shot.ts`, spreads in `ROLL_TABLE`:
  20 = perfect onto the target, 16–19 tour, 11–15 good amateur, 6–10 mid,
  2–5 high handicap, 1 = disaster: shank/top/chunk/duck hook; low rolls
  lose distance too). `lib/sim/playShot.ts` flies them with the Scorecard
  physics over the hole's ground, hits trees (trunk + canopy, same shapes
  as obstacles.ts), bounces/rolls with rollout.ts by surface (level for
  now), water/OOB = stroke penalty; tuning in `PLAY`. SimScene draws the
  ball, aim ring and trail (`setPlay`, `showShot`, `pickGround`). First
  pass: no wind, lie doesn't change the shot, putting is a placeholder
  roll. Checks: `d20Checks.ts` (`--table` prints the miss per roll) and
  `playChecks.ts`, both in npm test.
- **Scorecard 3D range** (Dec 8 2026; the Scorecard's ONLY view since the
  same day, Brendan: the classic layout and its toggle are gone; its cards
  live on as popups ScorecardView passes in as `extraPanels`: Grade, All
  numbers, History = ShotPlot, Session, Your numbers, closed until opened) —
  `components/scorecard/range3d/`: `RangeView.tsx` (lazy-loaded, so three.js
  is its own chunk, kept out of app start-up) fills the tab with
  the range and floats popups over it (`Panel.tsx`: drag, fold, close; spots in
  `sas-range3d-panels`, camera/mode/popups in `sas-range3d-prefs`): Scores,
  Shots, Shot, Club data (`ClubGraphics.tsx`: Sendaswing's own overhead
  path/face/start-line picture, side-on attack/loft/spin loft, strike on the
  face, spin axis, speed + smash dial; world signs in, golfer-relative words
  via anatomy.ts, angles drawn 2×), Spread. `RangeScene.ts` = plain three.js
  (no react-three-fiber): yards, tee fixed at the origin, 10-yd grid, arcs
  every 25 yd (gold + labelled every 50), spokes every 10°; camera presets
  Tee/High/Side/Landing/Overhead/Follow (OrbitControls for free camera);
  Dispersion = looking down, camera fitted to the landing spots + 2-SD
  ellipse, with a 5-yd map around them. Draws only when something changed
  (one rAF loop at most: never schedule a second). **Flight paths:**
  `lib/scorecard/range3d/shotFlight.ts` flies the shot's launch numbers through
  physics/flight.ts (`simulate(l, dt, path)` collects the path without
  changing any number) and fits the drawing to the sim's carry, offline,
  height and hang time, so the picture always matches the numbers; it never
  replaces a measured value and never touches grading (model 3.1 unchanged).
  Checks: `npx tsx src/renderer/src/lib/scorecard/range3d/checks.ts` (in npm test).
  Not ported from the Unity sim (its RangeFlight.cs disagrees with flight.ts).
- **Scorecard overlay** (Dec 4 2026, replaces the Dec 3 mini box and its four
  versions; files still `components/scorecard/mini/`, window name
  `sas-scorecard-mini`, title `SaS Scorecard`) — ONE round, see-through widget
  over the sim, made for one-screen bays (sim in **borderless windowed**;
  Sendaswing stays open behind it on Capture so Buffered capture + trigger mic
  keep saving swings — don't minimize it). Just the circle (Dec 4, 2nd pass):
  centre disc drawn like the INVERSE club badge (gold fill, dark-green serif
  score, small label above); four rings, one colour per score (Last shot gold,
  This club green, Session blue, All-time coral); the score in the middle gets
  the thicker ring hugging the disc, the rest keep their order outside;
  outlined "SES 76" labels at ~11:30; a small club circle (ClubBadge) attached
  outside the rings bottom-right; rotate (top-left) and close (top-right)
  buttons float outside the rings. Only the rings and `data-hit` parts take
  the mouse. Drag by the centre. Main (`src/main/index.ts`): `transparent`, `focusable:
  false` (never steals focus from the sim), `setAlwaysOnTop(true,
  'screen-saver')`, `setContentProtection(true)` (left out of screen captures,
  so screen reading reads the sim through it — `coveredByUs` ignores it; OBS
  won't show it either), click-through outside the circle
  (`setIgnoreMouseEvents(true, {forward:true})`, renderer flips it with
  `overlay:click-through` on mousemove). Sidebar **Mini** button / the strip's
  picture-in-picture button open it. Position + centre score in localStorage
  `sas-mini-scorecard`. Screen reading still pauses while the MAIN Sendaswing
  window is focused over the sim's tile areas (`coveredByUs`), and a problem
  found on a shot read must repeat on the next read before the popup opens
  (`raiseSteady`).
- **Screen reading: which sim + the club** (Dec 4 2026) — never assumes GSPro
  (default sim `auto`). Each run the whole screen is read once and matched
  against SIM_LAYOUTS (`identifySim` in `src/shared/screenTiles.ts`: tile
  positions, tile names, number above/below label); what was found and where
  the tiles were is saved in `<userData>/screen-scan.json` (`detected` per
  display@size, `history`) and logged (`[scan]` in main.log). A confident match
  beats the sim picked in Settings. The club shown on the sim (`findClubText`)
  rides along as `LmShot.simClub` — a SUGGESTION only: with no club picked in
  Sendaswing, `ClubSuggestPopup` asks "Switch to 7i?"; No = not again this run.
  No popups ever for a missing club.
- **Hotkeys** (rebindable in Settings): **Tab** toggles Live (Capture) ⇄
  Replay (Analyze); **S** on the Capture screen saves a buffered swing (or
  starts/stops a Standard recording). Handled in `hooks/useGlobalHotkeys.ts`.

## Tech stack

- Electron 41 + electron-vite 5 + Vite 5, TypeScript 5, React 18
- Tailwind CSS 3 (dark theme, `bg-surface-*` palette in `globals.css`)
- State: Zustand + immer (`src/renderer/src/store/*Store.ts`)
- UI primitives: Radix (dropdown, slider, tooltip), lucide-react icons
- Video: `mp4box` for demuxing, browser WebCodecs `VideoDecoder` for frames,
  MediaRecorder for Standard capture, WebCodecs `VideoEncoder` for Buffered
  capture. COOP/COEP headers are set in the Vite dev server so these APIs are
  available.
- Packaging: electron-builder 26 (`electron-builder.yml`), NSIS installer on
  Windows, output to `dist/`
- Logging: electron-log
- Video conversion: `ffmpeg-static` + `ffprobe-static` (spawned from
  `src/main/ipc/convert.ts`; unpacked from asar via `asarUnpack` in
  `electron-builder.yml`). Local files stream into `<video>` through the custom
  `sas-media://` protocol registered in `src/main/index.ts` (no IPC copy).

## Environment setup (both computers)

Node **20** via NVM. Node 24 is NOT compatible with this project's toolchain —
that was a real, already-solved problem; do not "upgrade" it.

```
nvm use 20
npm install --legacy-peer-deps
npm run dev
```

`--legacy-peer-deps` is required for install to succeed. Do not remove it.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Run the app with hot reload (main + preload + renderer) |
| `npm run build` | Compile to `out/` (no installer) |
| `npm run dist` | Build + produce the Windows installer in `dist/` |
| `npm run typecheck:node` | Type-check main/preload code |
| `npm run typecheck:web` | Type-check renderer (React) code |
| `npm test` | Every built-in check (physics, Target Grade v3, launch-monitor readers + sockets, screen tiles); stops with an error if any fail. Needs `tsx` (devDependency since Dec 2 2026). There is no lint command (ESLint was never set up) |

Before saying a change is done, run both typecheck scripts. If the change touches
the UI, run `npm run dev` and confirm the window opens without console errors.

## Project layout

```
src/
  main/               Electron main process (Node side)
    index.ts          Window creation (frameless, custom title bar), permissions
    ipc/              One file per IPC domain: recording, filesystem, settings, titlebar, convert, bufferedCapture, players
  preload/index.ts    contextBridge → exposes window.electronAPI to the renderer
  renderer/           React app (browser side, no Node access)
    src/
      components/     home/ profile/ capture/ import/ analysis/ comparison/ library/ layout/ sas/ settings/ stream/
      hooks/          useRecorder, useScrubber, useDrawing, useCameras, useVideoElement,
                      useBufferedCapture, useGlobalHotkeys…
      lib/
        scrubber/     ScrubberEngine, FrameDecoder, FrameCache, ChunkDemuxer, VideoFrameExtractor
        recording/    RecordingSession, FlipProxy, BufferedRecorder, SoundTrigger,
                      BufferedCaptureController (singleton)
        drawing/      tools, serializer
        replay/       pairedStart (start both Analyze panels at the same moment)
        home/         swings (recordings folder → days → swings), stats, useRecordings, openSwing
      store/          Zustand stores (analysis, camera, clip, comparison, recording, settings,
                      player = profiles + active player, homeLayout = collapsed widgets,
                      ui = current route + toast)
      types/          clip, camera, drawing, scrubber
electron-builder.yml  Installer config (appId com.sendaswing.desktop)
electron.vite.config.ts  Path aliases: @renderer @lib @store @hooks @components
```

## Architecture rules

- **Main ↔ renderer only through IPC.** `contextIsolation` is on and
  `nodeIntegration` is off. Anything that touches the filesystem, dialogs, or
  the OS lives in `src/main/ipc/`, is exposed in `src/preload/index.ts`, and is
  called from the renderer as `window.electronAPI.<domain>.<fn>()`. Adding a
  new native capability means touching all three places.
- **Recording** streams MediaRecorder chunks over IPC (`recording:init` →
  `recording:chunk` → `recording:finalize`) into a write stream. Files are
  named by `capturePath()` (Swing Database names above); the swing number comes
  from `recording:next-swing-number(player, club)` — per club when tagged.
- **Buffered capture** (`lib/recording/BufferedRecorder.ts`): ONE WebCodecs
  H.264 `VideoEncoder` per camera (hardware preferred) fed by
  `MediaStreamTrackProcessor` on a clone of the camera track. Encoded chunks go
  into a rolling list trimmed at keyframes to ~pre-roll + 1.25 s; a keyframe is
  forced every 0.5 s. On a trigger it waits out the post-roll, slices
  [keyframe <= trigger − pre .. trigger + post], wraps it in a minimal MKV
  (hand-written muxer at the bottom of the file, no dependency), and sends it to
  `capture:save-buffered`, which has ffmpeg cut [trigger − pre, trigger + post],
  apply the camera's flip (`hflip`/`vflip`), and encode straight to the
  all-intra studio format (`-preset superfast -crf 19`). The recorder records
  the raw camera — do NOT put `FlipProxy` (canvas redraw) in this path.
  Buffers only run while the Capture screen is showing in Buffered mode
  (`useBufferedCapture`), so Analyze gets the CPU.
  History: the first version ran 2–3 overlapping MediaRecorders per camera,
  restarted every ~1.5 s. With two 1080p/60 cameras the camera ran out of
  capture buffers ("Failed to reserve output capture buffer" spam) and the
  live preview fell from ~61 to ~28 fps. Don't go back to that design.
  The trigger mic (`SoundTrigger`) uses a Web Audio analyser with echo
  cancellation / noise suppression / AGC off, polled every 10 ms.
- **Camera profiles** (`store/cameraProfileStore.ts`, localStorage key
  `snds-cameras`): remembered per physical camera by `deviceId` — angle,
  flips, and image controls (shutter, gain, white balance, brightness,
  contrast, saturation, sharpness) — plus which camera was in which grid slot.
  `useRestoreCameras` (called in AppShell) reconnects them at launch;
  `startStream` re-applies the saved controls, or snapshots the camera's
  current values the first time a camera is seen. The settings panel saves
  every change. Both range cameras have the same name ("HD USB Camera
  (32e4:4689)"), so deviceId is the only way to tell them apart.
- **Camera crashes / driver mode** (Oct 2026): a camera driver can crash
  Chromium's separate camera process (`video_capture.mojom.VideoCaptureService`,
  exit code -1073741819 = access violation) — JS can't catch that. Main logs
  it (`main.log`), switches `cameraBackend` in `settings.json` to
  `compatibility` (DirectShow, via `disable-features=MediaFoundationVideoCapture`)
  for the next launch, and sends `camera:service-crashed` so the renderer
  forgets the slot assignments (no auto-reopen crash loop) and shows a toast.
  Settings → Camera Driver Mode flips it back. All disabled Chromium features
  must share ONE `disable-features` switch. `useRestoreCameras` also skips
  auto-restore if the app died mid-restore last launch.
- **Camera mode + picture check** (Dec 11 2026, Brendan): Chromium weighs size
  as much as frame rate, so "1080p, ideal 120 fps" opened a 90 fps camera at
  1080p/60. `lib/camera/cameraMode.ts`: every camera opens **Fastest** by
  default (top frame rate at 720p or taller; ELPs → 720p/120), or **Biggest
  picture** (old behaviour), chosen per camera in its settings panel
  (`CameraProfile.modePref`); decided from what the camera reports, never its
  name. `lib/camera/pictureCheck.ts` reads a few frames after opening: a black
  picture or no frames (some cameras in Standard/Media Foundation mode) →
  reopen once in Biggest picture, then the cell offers "Switch to
  Compatibility and restart". The panel warns when the shutter (longer than a
  frame) or auto exposure caps the frame rate. Buffered mode arms cameras
  with no angle too (saved as Other). `[camera]` / `[buffered]` lines in main.log.
- **Camera controls on Windows** (`lib/camera/cameraControls.ts`): Chromium
  reports `exposureTime` in 100 µs units and the driver only takes
  power-of-two steps (156.25 = 1/64 s, 78.125 = 1/128 s … 1.22 = 1/8192 s);
  10000 = "1 s", which the camera caps at the frame time. The panel shows
  shutter as buttons (1/60 … 1/8000) instead of a slider for that reason.
  `exposureCompensation` is really the camera's gain (0–176 on the ELPs).
- **Stream window** (`components/stream/`): opened with `window.open('', 'sas-stream')`
  from the main renderer; `src/main/index.ts` allows that one window name and
  sizes it 1920×1080 with background throttling off. It runs in the SAME
  process/JS realm, so `StreamView` is a second React root that reads the same
  Zustand stores and plays the very same camera `MediaStream`s — never open a
  camera twice (Windows usually allows one owner per USB camera). Styles are
  inline (the window doesn't get Tailwind). Replay uses plain `<video>` via
  `sas-media://`, not the ScrubberEngine; video 0 is the clock and the others
  are nudged with playbackRate (hard seek if > 0.25 s off). Key presses in the
  stream window are forwarded to `handleGlobalHotkey`. Main also disables
  Chromium's native window-occlusion detection and renderer backgrounding so
  OBS capture and the trigger mic keep running when GSPro covers the app.
- **Two-camera swings in Analyze**: `BufferedCaptureController.openInAnalyze`
  puts camera 1 left / camera 2 right (`comparisonStore.dualMode`, formerly
  local state in AnalysisView) and uses `pairedStart` so both panels hold on
  frame 0 until both are loaded, then play together at the replay speed.
  `recordingStore.lastSwingClips` holds every angle of the latest swing.
- **Navigation** goes through `useUiStore().setRoute` (not local state) so
  capture and hotkeys can switch screens. Routes (sidebar order): home,
  capture, analyze, library, scorecard, sas, profile, settings. The first route comes from `settingsStore.startScreen`
  (persisted). Tab from Home goes to Capture. Forms where Tab should move
  between fields (e.g. the profile form, the launch screens) put `data-no-global-hotkeys` on a
  wrapper so `useGlobalHotkeys` leaves keys alone inside it.
- **Scrubbing** is frame-based, not time-based: `ScrubberEngine` demuxes the
  whole file, decodes on demand into a `FrameCache` (180 frames), and draws to a
  canvas. WebM files without a usable decoder fall back to
  `VideoFrameExtractor`. Only one decode/seek is in flight at a time — keep it
  that way.
- **Clip** is the central type (`types/clip.ts`): id, filePath, fps, frameCount,
  cameraAngle (`FO`/`DL`/`Other`), club, tags, annotations.
- Path aliases (`@lib`, `@store`, …) are for the renderer only.

## Working conventions

- Small, focused changes. One feature or bug per chat.
- Keep the existing file organization; put new code where its neighbors are.
- Don't add dependencies without saying why; check `--legacy-peer-deps`
  install still works after adding one.
- `node_modules/`, `out/`, `dist/` are gitignored and per-machine. If the app
  behaves differently on the two computers, the first suspect is a stale
  `node_modules` — re-run `npm install --legacy-peer-deps`.
- Commit and push at the end of every session; pull before starting on the
  other computer. The repo lives at github.com/sendaswing/Sendaswing-Desktop.

## Known gotchas

- In main, read `import.meta.env` as `unknown` (it also holds booleans like
  DEV/PROD): `(import.meta.env as unknown as Record<string, unknown>)[name]`.
  Casting straight to `Record<string, string>` fails `typecheck:node`.
- Node 24 breaks the build — use Node 20 via `nvm use 20`.
- `npm install` fails without `--legacy-peer-deps`.
- VS Code may warn "Git not found" if only GitHub Desktop is installed — that is
  a VS Code integration warning, not a project error.
- Project folders: **bbgolf** (laptop) `C:\SaS-Desktop\Sendaswing-Desktop`;
  **BEEF** (garage PC) has its own local clone. Keep the project out of
  OneDrive/Google Drive folders: syncing `node_modules` makes installs crawl.

## Roadmap / open ideas

(Technical decisions and the pre-v1 engineering checklist. Product decisions
live in AI-NOTES.md section 3; Brendan's to-do list is ROADMAP.md.)

### Decisions (Sep 2026)

- **File size policy:** hard cap of 1 GB per video; anything over ~250 MB is
  discouraged. If a file is too big, Brendan trims it in a separate program
  before opening it in the app. The app should warn/refuse on oversized files
  rather than try to handle them.
- **Frame cache:** cap by memory budget (~1.5 GB), not by frame count, and keep
  a rolling window around the playhead instead of preloading whole clips.
  Large/high-quality clips (e.g. the "tour" folder) were stalling and lagging
  on the first frame — this is the primary fix.
- **File loading:** replace synchronous whole-file reads over IPC with async
  reads and remove the extra buffer copies. (Done.)
- **Scrubbing is the #1 priority — over everything else.** The engine
  (`ScrubberEngine`) keeps a memory-budgeted frame cache with a rolling preload
  window, decodes whole keyframe groups on seek, and pauses preload while the
  user drags. But for raw phone/broadcast files that is fundamentally limited
  by keyframe spacing. The real fix is the **Import → convert to all-intra**
  workflow; converted clips scrub instantly anywhere. Don't try to solve
  scrubbing of raw files with more cache tuning.
- **Health check finding (Sep 2026):** `extractAvcC` was stubbed, so WebCodecs
  decoding had ALWAYS failed and every MP4 silently fell back to the slow
  HTML5 extractor path. Fixed — MP4s now decode through WebCodecs.
- **App icon (done Nov 30 2026):** green-and-gold Vitruvian golfer. `build/icon.ico`
  (16–256 px) + `build/icon.png` (1024 px); electron-builder picks both up
  from `buildResources: build`, no yml entry needed.
- **Garage camera settings (Sep 25 2026, current lighting):** shutter 1/128 s
  (78.125), gain 176 (max), brightness 76, contrast 8, sharpness 25,
  saturation 48, white balance manual 5000K (matches the 5000K PAR38s). Dim
  but usable; club still blurs near impact. More light is coming (above the
  FO view, maybe overhead) — then step the shutter to 1/250 → 1/500 → 1/1000.
- **Buffered capture + hotkeys (Sep 2026):** built as above. Defaults:
  3 s before / 2 s after the strike, trigger threshold −15 dBFS, replay speed
  0.25×, auto-replay on. Clips from every armed camera share one swing number.
- **Stream window (Sep 2026):** SaS-Desktop owns the FO/DL cameras; OBS
  captures the "SaS Stream" window rather than opening the cameras itself.
  Built as above. Analyze drawings and scrubbing are NOT mirrored to the
  stream window (it loops the replay on its own); capture the main window in
  OBS for analysis recordings where the software should be visible.
- **Health check (Sep 2026) order of work:** frame cache → drag-drop + decoder
  fixes → async file loading → packaging → pre-v1 cleanup list below.

### Pre-v1 release checklist

- [x] Frame cache memory budget + rolling window (see above)
- [x] Oversized-file guard (1 GB hard cap, warn above 250 MB)
- [x] Native Explorer drag-and-drop uses `webUtils.getPathForFile` in preload
- [x] `extractAvcC` in `ChunkDemuxer.ts` — implemented (serializes avcC/hvcC box)
- [x] Async file reads (`fs.promises.readFile`) in `fs:read-file-as-buffer`
- [ ] Import feature (Sep 2026): test on iPhone HEVC .mov (✓ Nov 29), portrait video,
      240 fps slo-mo, and a VFR screen recording; verify preview seeking works
      through `sas-media://` (Range requests) in the packaged build
- [x] Opening/dropping a raw file in Analyze is converted first (Quick Import since Nov 2026)
- [ ] Introductory / welcome screen on first launch (logo, maybe a quick tour
      of Capture / Import / Analyze). Idea floated Sep 2026 — decide at
      pre-release time.
- [x] Library/ClipBrowser/Home thumbnails stream through `sas-media://`
      (`lib/utils/videoThumb.ts`: Windows thumbnail → frame grab via
      sas-media with CORS headers → old whole-file copy only as a last resort).
      Every thumbnail is shown **4:5 portrait** (`aspect-[4/5]` + object-cover;
      Brendan, Nov 29: most swing clips are cropped to that). Frame grabs keep
      the video's own shape; the card does the crop.
- [ ] Packaging: ~~`build/icon.ico`~~ (done), ~~`author`~~ (done), move renderer-only
      deps (react, radix, lucide, mp4box, zustand, immer, tailwind-merge, clsx)
      to devDependencies so the installer doesn't ship them twice
- [x] `FlipProxy` dropped frames at 120 fps. Fixed Nov 2026: Standard mode now
      records the raw stream and `recording:finalize` flips it with ffmpeg into
      the studio format (same encode as Buffered). `FlipProxy.ts` is unused —
      do NOT reintroduce canvas redraws into any recording path
- [x] `VideoFrameExtractor` allocates a new OffscreenCanvas per frame — reuse one
- [x] `useKeyboardShortcuts` re-registers its listener on every render (handlers ref)
- [x] iPhone HEVC `.mov`: imports fine through ffmpeg (Brendan, Nov 29 2026),
      so no warning needed — dropped
- [ ] Buffered capture: real-world test with the range cameras + trigger mic —
      tune threshold, confirm pre-roll timing lines up (impact lands ~pre-roll
      seconds in), and time the save→replay delay. First test (Sep 25 2026,
      garage, two ELP 1080p/60 cams) found the preview lag → rewrote to one
      WebCodecs encoder per camera. Re-test: preview should hold ~60 fps in
      Buffered mode, no "Failed to reserve output capture buffer" lines, and
      the DevTools console shows which encoder was picked
      (`[BufferedRecorder] encoding …`)
- [ ] Stream window: real-world test in OBS on the garage PC — Window Capture
      ("Windows 10 (1903 and up)") keeps updating with GSPro fullscreen on
      top; live 120 fps cameras stay smooth in both windows; FO/DL replay sync
      looks right; CPU with buffers + stream window + OBS encoding
- [x] Remove the leftover 5 s `setTimeout` in `ChunkDemuxer.load` that fires
      after resolve
