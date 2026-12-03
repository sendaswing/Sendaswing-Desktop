# Online profiles + leaderboards — plan (D25, open)

*Dec 3 2026, for v1.0.1 onward. Nothing is built server-side yet. Types: `src/shared/online.ts`.*

## Goal

A golfer's profile follows them between PCs (home sims, Granite Links bays) and they can
compete: highest rating, fastest ball speed, longest carry, most 100s, Sim rounds on the same
course. Tied to their **sendaswing.com account**, so the app, the website and the Sim share one
identity.

## What goes online — and what doesn't

| Goes online (light, a few KB per golfer) | Stays on the PC |
|---|---|
| Public name (chosen by the golfer), handed | Swing videos, drawings |
| All-time rating (overall + per club), model version | Every raw shot (until D21's opt-in data sharing) |
| Records (ball speed, carry, highest grade, 100s) | Email/phone/coach notes |
| Sim rounds (course seed + scores) | |
| Which PC kind it came from (bay / home) | |

Off by default. A golfer turns it on by linking their account; leaderboards only show golfers
who chose to be public.

## Recommended setup

**1. Storage: a small Cloudflare Worker + D1 database** (e.g. `api.sendaswing.com`).
- Same Cloudflare account as the phone relay that already works; free tier is far above what
  this needs; nothing new to run on the WordPress host (which already carries the video player).
- The data is a handful of small tables (accounts, links, ratings, records, rounds, devices).

**2. Login: the sendaswing.com (WordPress) account is the identity.**
- A tiny WordPress plugin adds one "connect the app" page: the golfer logs in as usual, the
  page hands the app a signed token (via a `sendaswing://` link or a short code). The Worker
  trusts that token (shared secret), so it never sees passwords.
- Students who already have a Send a Swing account just log in; new golfers register on the
  site (the existing register-first flow).

**3. Trust:** scores are worked out on each PC, so they can be faked. Each PC gets its own device
key (also needed for the phone relay — ROADMAP §5). Leaderboards can filter **"bay-verified"**
(Granite Links PCs registered by Brendan) vs everyone.

**4. Offline-safe:** the app queues pushes and sends them when online; only what changed since
the last push is sent.

### Alternatives considered

- **Supabase** (hosted Postgres + its own logins): quicker to stand up, but a second login
  system next to WordPress and another vendor.
- **Store it in WordPress itself** (custom tables + REST API): one place, but PHP work on the
  site, and every bay's sync hits the same server as the website.

## Build order (when it's time)

1. Worker + D1 skeleton: `/v1/link`, `/v1/profile`, `/v1/me`, `/v1/leaderboard/:kind`
2. WordPress "connect the app" plugin (token)
3. App: link button on the Profile tab's Online profile card, push queue, leaderboard view
4. Sim rounds online (needs the Sim tab working)
5. Later, D21: opt-in anonymous shot sharing for the self-tuning Scorecard (same Worker)

## Questions for Brendan

- OK with Cloudflare (Worker + D1) holding this, with sendaswing.com as the login?
- Public name: free text, or first name + last initial by default?
- Juniors: leave them off public leaderboards unless a parent/coach turns it on?
