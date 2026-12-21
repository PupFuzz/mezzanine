# Changelog

Every PR whose title or branch carries a `card#NNNN` token owes a changelog note **in the same
PR** — and since card#12935 the note is a file of its own, `docs/changelog.d/<card>.md`, holding
the one line `- **card#NNNN** — …` exactly as it will appear here. **A change PR does not edit
this file**: two changes built side by side then never touch the same lines, so neither conflicts
with the other. A PR that names no card owes nothing. `docs/PLAN.md § 4` owns that rule and the
reasoning behind it, including why the bullet must be line-initial;
[`docs/changelog.d/README.md`](changelog.d/README.md) states the note's format;
`docs/VERSIONING.md` owns when a release gathers the notes into its section here.

⛔ **Enforced by `bin/release-pr-guard.py`**, on every PR. **R4** (since 2026-08-30 — for seven
days before that it was prose, and six cards' work merged with no entry at all) asks for the
note of every card the branch or title names; the two cases that owe nothing are a PR into `main`
(the release gathers the notes) and a PR that REMOVES a card's note (a revert of unreleased work),
both argued in that file's docstring. **R8** (card#12935) refuses a change PR that adds a line
under `## [Unreleased]` here, or that carries a malformed note. **R5** holds this file's SIZE under
`1 MiB − the bytes it grew in the last 14 days`, so it reds while there is still time to archive
released sections rather than after the contents API has begun returning it empty. **R6**
(card#9707) compares a release PR against `dev`, so a release cannot quietly ship with fewer
notes or cards than `dev` holds; it accepts the release deleting a note only when that note's line
is in the release's copy of this file. **R7** (card#9814) refuses a release PR whose copy of this
file carries more than two released sections, and so enforces the archiving below. **R9**
(card#12935) refuses a release PR that leaves a note in `docs/changelog.d/` unassembled.

Sections are newest-first. `## [Unreleased]` stays empty on `dev`: what has landed since the last
release is the set of notes in `docs/changelog.d/`, and a release writes them here as its own
section, highest card number first (`docs/VERSIONING.md § Release flow` step 4).

This file holds `[Unreleased]` and the latest released section only. Every older release is one
file per tag under [`docs/changelog/`](changelog/) — `ls docs/changelog/` lists them — moved there
verbatim by release flow step 13 (`docs/VERSIONING.md`), which R7 enforces. R5 gates this file's
size; `docs/PLAN.md § 4` says why the archive files need no gate of their own beyond R7's backstop.

## [Unreleased]

## [0.19.1] — 2026-12-20

- **card#15336** — **Mezzanine now ships patched versions of the libraries that had open security advisories: the Symfony web components (http-foundation, http-kernel, routing, serializer, mime, mailer and error-handler, all v8.1.15), the Guzzle HTTP client (8.8.1, with psr7 3.7.0), the Vite build tool (8.3.7) and the `ws` WebSocket library (8.23.4).** The normal update installs them: `bin/deploy.sh` runs `composer install` and `npm ci` from the committed lockfiles, so there is nothing extra to do.
- **card#15104** — **On the 3-D floor, clicking the call buttons beside the elevator now opens the elevator, as clicking its doors does.** Both sets of call buttons, the agents' and the lower subagents', are part of the elevator; the 2-D floor already behaved this way.

## [0.19.0] — 2026-12-14

- **card#14359** — **Sign-in is now limited to 20 attempts a minute from one IP address, on top of the existing 5 a minute for one address from one IP.** Adding an invisible character to an email still signs in to the same account but used to start a fresh 5-a-minute allowance, so one IP could guess a password without limit; the new per-IP limit holds whatever the email text, and also caps probing many addresses from one IP. An address with an account and one without get the same answers. The emailed two-factor reset now mails one account at most 3 codes an hour however its address is spelled; a request past that is answered as usual and sends nothing. Behind a reverse proxy, set trusted proxies as `docs/PLAN.md § 5` describes, or every visitor shares one 20-a-minute sign-in allowance.
- **card#14357** — **Laravel, Laravel Fortify and the ws WebSocket library are updated past the security advisories the nightly dependency audit reports.** laravel/framework goes to 13.46.0, which fixes six medium-severity faults: three in how an `X-Forwarded-Prefix` header from a trusted proxy reaches generated URLs, Vite asset tags and the password-reset link (GHSA-ghf7-h74p-xxrm, GHSA-584h-q53v-xhgf, GHSA-mgcq-m6gm-6rf9; this application trusts no proxy unless one is configured), memory exhaustion from placeholders in wildcard array keys of validation messages (GHSA-95r9-r7qm-3h5q), the two-argument `whereRelation()`, `wherePivot()` and `whereNot()` reading a value as an operator (GHSA-4829-mfp9-g3rr), and a backslash open redirect past `enforceSameOrigin()` (GHSA-fm9p-5jp3-v552). laravel/fortify goes to 1.45.0, past the low-severity login-throttle advisory GHSA-j2hx-42rj-gx4f; this application defines its own login rate limiter, which this update leaves as it is. Fortify 1.45.0 also limits password confirmation to six attempts a minute, and refuses a two-factor code from a time step at or before the last one the account used. ws goes to 8.23.2, past the high-severity GHSA-rx28-c24h-x234 and GHSA-w7p6-25gg-jppr; it arrives only through the optional `@laravel/multiplex` terminal runner behind `php artisan dev`, which loads it for React DevTools alone, and nothing in the browser bundle or the asset build uses it. The audit's two accepted advisories, GHSA-37g9-w4hg-h9qr and GHSA-hr84-34m6-4g4j, are removed from `.github/dependency-audit-accept.json`, because GitHub's records for both now carry ranges the audit reads. Every other locked package keeps its version, and no configuration change or migration is needed.
- **card#13529** — **Each desk on the floor now states which way its interns' seats face, the groundwork for turning the couches to face the desk.** Both floors look and behave exactly as before: the seats still face the viewer, and the 2-D walks, the 3-D floor's couches and interns, and an intern's step onto its seat all read that one statement instead of assuming it, so the turn itself becomes a change of one value. Tests read the router, the 3-D world and the 3-D page with every seat declared facing sideways (`TheLoungeFloorRoutesEveryWalkTest`, `TheFloorIsTheScenesThirdRendererTest`, `tools/design/floor3d.browser.mjs`'s `facing` row; `docs/design/plan-13033-stage2-3d-floor.md` § 15.7).
- **card#13525** — **On the 3-D floor the lamps glow after dark, the aquarium is lit, and each desk's top carries its screen's and its lamp's glow.** The glows come up at dawn, brighten at dusk and are full at night; a dimmed, dark or catching-up desk's glow is drawn under that desk's treatment, and a screen that is off throws none.
- **card#13117** — **The fleet snapshot and every fleet REST response now carry `api_version` 2, and a seat is read at `/api/fleet/seats/<seat_id>` alone.** Version 2 names the meaning change the earlier slices made: `installs[].install_id` is the room the admin console placed the seat in, a group `unassigned` holds every seat in no room, and `seat_id` is unique across the whole site; the body's shape is unchanged. The two-segment addresses `/api/fleet/seats/<install_id>/<seat_id>` and `…/<install_id>/<seat_id>/timeline` now answer `404`; read `/api/fleet/seats/<seat_id>` and `/api/fleet/seats/<seat_id>/timeline` instead. A bridge whose idle nudge reads Mezzanine's fleet snapshot needs `agent-webhook-bridge` v0.113.0 or later before this deploys: an older bridge reads only version 1 and reports every idle nudge as unmeasured until it is upgraded. The reporter is unaffected.
