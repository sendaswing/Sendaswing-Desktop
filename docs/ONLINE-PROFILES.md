# Online profiles + leaderboards — plan (D25)

*Dec 3 2026, for v1.0.1 onward. Nothing is built server-side yet. Types: `src/shared/online.ts`.*

## Goal

A golfer's profile follows them between PCs (home sims, Granite Links bays) and they can
compete: highest rating, fastest ball speed, longest carry, most 100s, Sim rounds on the same
course. Tied to their **sendaswing.com account**, so the app, the website and the Sim share one
identity.

## Dec 3 2026 update — usernames only (D28)

No more names anywhere: an account is a **username + email + password** (+ Terms), and in the
app a golfer *is* their username (profile, folder, everything shown). New golfers are made only
through the sendaswing.com pop-up, whose page shows **Create your account first and Log in right
below**; either one links the PC in one step. The site's `/login/` page uses the same form
(`[sas_account]`). Older profiles take their username (folder renamed) when they link. Offline →
Guest. Plugin 0.2.0 is on the **live** site. Where this file says "name" below, read "username".

## What goes online — and what doesn't

| Goes online (light, a few KB per golfer) | Stays on the PC |
|---|---|
| Username (required, shown on leaderboards), handed | Swing videos, drawings |
| All-time rating (overall + per club), model version | Every raw shot (until D21's opt-in data sharing) |
| Records (ball speed, carry, highest grade, 100s) | Email/phone/coach notes |
| Sim rounds (course seed + scores) | |
| Which PC kind it came from (bay / home) | |

Off by default. A golfer turns it on by linking their account; leaderboards show usernames, never real names or emails.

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

**2. One account, sign up once — on the site OR in the app** (Brendan, Dec 3). Email is the key:
one email = one golfer, on the site and in every copy of the app. **Email and username are
required** (Brendan, Dec 3); the username is what leaderboards show, unique across site + app.
- **Sign up on the website** (existing sign-up form): in the app, "Log in with sendaswing.com"
  → the app gets a device token plus the account's name, email and terms agreement, and makes
  (or matches, by email) the local profile. No second sign-up.
- **Sign up in the app** (profile form with an email): when the PC is online the plugin creates
  the sendaswing.com account with the same email + name + terms agreement, and WordPress emails
  a "set your password" link. Offline → queued and sent later. The profile works on the PC
  straight away either way.
- **Same email already on the site** → nothing new is created; the golfer gets a
  "this email already has an account — log in to link it" step (an email link), so nobody can
  take over an account by typing someone else's email at a bay.
- **Unconfirmed until the email link is clicked**: an app-made account can't appear on
  leaderboards or be logged into until the golfer confirms the email.
- **Name + handed + terms stay in step**: edited on either side, last change wins; a name change
  from the site renames the golfer's folder in the app (the existing rename-golfer step).
- **Terms agreed once** covers both (same terms text + version on the site and in the app).
- **Guest sessions** (no profile) stay local to that PC. Older beta profiles without an email or
  username are asked to add them the next time they're edited.
- **Username taken** on the site → the golfer picks another before the account is created.
- The app never sees or stores a password; logging in happens on the website's own page.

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

## Build order

*Status Dec 3: step 1 done (plugin 0.1.1 on the staging site); step 3 started (Log in with sendaswing.com + link/unlink; pushing scores next).*

1. "Sendaswing Connect" plugin: tables + `/wp-json/sas/v1/` (register, link, profile, me, leaderboard) + Log in with sendaswing.com page + hook on the site's sign-up so site accounts are app-ready
3. App: link button on the Profile tab's Online profile card, push queue, leaderboard view
4. Sim rounds online (needs the Sim tab working)
5. Site pages: leaderboards, member stats, tournament registration
6. Later, D21: opt-in anonymous shot sharing for the self-tuning Scorecard (same plugin, or a Cloudflare store if it gets large)

## Questions for Brendan

- ~~Where it lives~~ — decided Dec 3: WordPress on sendaswing.com, Cloudflare optional in front
- ~~Public name~~ — decided Dec 3: the required **username** (WordPress user_login / a plugin field)
- ~~Juniors~~ — decided Dec 3: **18+ use, stated in the Terms & Conditions.** The only sign-up checkbox (app and website) is "I agree to the Terms & Conditions"; no separate age box. The plugin refuses to link an account that hasn't agreed
