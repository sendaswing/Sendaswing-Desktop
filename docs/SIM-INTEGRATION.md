# Sim integration — handoff for the course simulator

*For whoever builds the 2D course simulator (Birdies & Doubles web port), including other AI
assistants. Written Dec 3 2026 for Sendaswing Desktop v1.0.1. Brendan owns the decisions.*

## What the sim is

A 2D golf game with a **random hole + course generator**, built as a **plain web app**
(HTML/JS/TS, runs in a browser). Later it runs inside Sendaswing Desktop's **Sim** tab
(already in the sidebar as a "Coming soon" screen: `src/renderer/src/components/sim/SimView.tsx`).
Real shots from the golfer's launch monitor fly the ball on the generated holes.

Build it so it **also works on its own in a normal browser** (keyboard/mouse or fake shots), so it
can be developed and tested without the desktop app.

## Rules the sim must follow to drop in cleanly

1. **One page, no server needed.** Everything loads from its own folder (relative paths). No
   Node, no Electron APIs, no access to files or cameras. It may later be hosted on
   sendaswing.com as well — keep that possible.
2. **Talk to the app only with `window.postMessage`**, using the messages in
   `src/shared/simBridge.ts` (copy that file into the sim project; it has no dependencies).
   Every message has `tag: "sendaswing-sim"` and `v: 1`. Ignore anything without the tag.
3. **Startup:** the sim sends `sim:ready`. The app answers with `app:hello` (app version + who is
   playing). If no `app:hello` arrives within ~2 s, the sim is running standalone: offer a
   "test shot" mode.
4. **Shots:** when it's the golfer's turn the sim sends `sim:await-shot` (with a suggested club
   if it has one). The app sends `app:shot` when a real shot is read. Units: yards, mph, degrees,
   rpm. **+ = right of target** for launch direction and spin axis. Club keys like `7i`, `DR`,
   `52deg` (Sendaswing's club list).
5. **Ball flight:** use the shot's ball speed, launch angle, launch direction, spin and spin axis
   to fly the ball (the Scorecard already has a flight model ported from birdies-unity in
   `src/renderer/src/lib/scorecard/physics/` — reuse its numbers so carry matches what the
   Scorecard shows).
6. **Courses must be reproducible from a seed.** A course = `seed` + `generatorVersion` (see
   `SimCourse`). Same seed + same generator version → same course, on any PC. This is what
   makes shared courses and leaderboards possible. Never use `Math.random()` without the seed.
   Bump `generatorVersion` whenever a change would make an old seed produce a different course.
7. **End of round:** send `sim:round-complete` with the full `SimRound` (strokes per hole, the
   shot ids used). The app saves it to the golfer's profile; later it goes online.
8. **Handedness:** the app sends `handed`. Mirror anything left/right the same way the app does
   (directions in messages are always "+ = right", the sim decides what that means on screen).

## Online scores and shared profiles (later)

The sim never logs in or talks to a server by itself while it runs inside the app — the app does
that (see `docs/ONLINE-PROFILES.md`). If the sim is ever played directly on sendaswing.com, it
will use the same account and the same API, so keep score/round data in the `SimRound` shape.

## What to bring back when the sim is ready

- The built web folder (index.html + assets), and its `simVersion` / `generatorVersion`
- The copy of `simBridge.ts` it was built against (if anything had to change, say what)
- Brendan's design notes from Birdies & Doubles (hole rules, par logic, scoring) as markdown
