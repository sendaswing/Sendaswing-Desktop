# Online profiles + leaderboards — plan (D25)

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

## Setup — Brendan's choice (Dec 3): hosted on sendaswing.com

The data lives **in WordPress on sendaswing.com**, so the site can use it for member pages,
leaderboards, tournament registration and anything else later. Cloudflare stays available as a
front-door cache if traffic ever grows.

**1. A small "Sendaswing Connect" WordPress plugin** (one plugin, no page builder work):
- Its **own database tables** (accounts ↔ app links, ratings, records, rounds, devices) — not
  posts or post meta, which get slow and messy with this kind of data.
- A small API under `/wp-json/sas/v1/…` (link, push, me, leaderboard).
- The site's pages read the same tables (shortcodes / Elementor widgets for leaderboards,
  member stats, tournament entries).

**2. Login = the golfer's sendaswing.com account.** The plugin adds a "Connect the app" page:
log in as usual → the page gives the app a device token. The app never sees the password.

**3. Keeping the website fast** (it doesn't need to be instant, so it's easy):
- Each PC sends **one small batch at the end of a session** (and at most every ~15 minutes while
  hitting), only what changed. A busy bay day is a few dozen tiny requests — less than one
  visitor browsing a few pages.
- Leaderboards are **worked out on a schedule** (WP-Cron every ~10 min) and served from a cache,
  never recalculated per visitor. The app also keeps its last copy.
- The API never touches videos; nothing big ever goes up.
- If the host is ever slow or down, the app just keeps its queue and retries later.

**4. Trust:** each PC has its own device token; bay PCs registered by Brendan are marked
**bay-verified** on leaderboards.

**5. Move-ready:** the app talks to one address (`api.sendaswing.com`, pointed at the site).
If the API ever moves — another host, Cloudflare, or a server at home — only that address
changes, not the app.

### Hosting it at home later (possible)

Yes, in principle: the Unraid server could run the API (or all of WordPress) in Docker, reached
through a **Cloudflare Tunnel**, so no ports are opened on the home router and the home IP stays
hidden. Things to accept first: it's down whenever the house loses power or internet (the app
just waits; the website would be down too if WordPress moves); home upload speed; your own
backups and security updates; and checking the internet provider allows it. A middle path:
the website stays hosted, only the API runs at home.

### Before building, check

- Where sendaswing.com is hosted and whether it allows **custom plugins and database tables**
  (most paid hosts do; WordPress.com needs a Business plan or higher).

## Build order (when it's time)

1. "Sendaswing Connect" plugin: tables + `/wp-json/sas/v1/` (link, profile, me, leaderboard) + Connect the app page
3. App: link button on the Profile tab's Online profile card, push queue, leaderboard view
4. Sim rounds online (needs the Sim tab working)
5. Site pages: leaderboards, member stats, tournament registration
6. Later, D21: opt-in anonymous shot sharing for the self-tuning Scorecard (same plugin, or a Cloudflare store if it gets large)

## Questions for Brendan

- ~~Where it lives~~ — decided Dec 3: WordPress on sendaswing.com, Cloudflare optional in front
- Public name: free text, or first name + last initial by default?
- ~~Juniors~~ — decided Dec 3: **18+ use, stated in the Terms & Conditions.** The only sign-up checkbox (app and website) is "I agree to the Terms & Conditions"; no separate age box. The plugin refuses to link an account that hasn't agreed
