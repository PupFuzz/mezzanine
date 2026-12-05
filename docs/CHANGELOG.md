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

## [0.17.0] — 2026-12-05

- **card#14126** — **The nightly dependency audit accepts Laravel advisory GHSA-hr84-34m6-4g4j at 13.45.0, the advisory's own patched release.** The advisory states its affected range in a form the audit cannot read, so the audit reported it at every version; every other Laravel version and every other advisory stays reported, and the acceptance expires on 2027-02-03.
- **card#14077** — **The server's Laravel framework and Carbon date library are updated past the medium-severity advisories the nightly dependency audit reports.** Laravel goes to 13.45.0, which fixes three faults in the `distinct` validation rule (a request could exhaust resources, or pass the rule with invalid UTF-8 or empty array keys) and the client-IP spoofing that a wildcard (`*`) trusted-proxy setting allowed; this application trusts no proxy by default and its deploy refuses a wildcard. Carbon goes to 3.15.2, which fixes CPU exhaustion from long format strings in `isoFormat()` and `translatedFormat()` and from long duration strings in `CarbonInterval::fromString()`, and adds symfony/polyfill-time 1.42.0 as a new requirement. Every other locked package keeps its version, and no configuration change or migration is needed.
- **card#13845** — **The server's PHP libraries are updated past the security advisories the nightly dependency audit and `composer audit` report, including the high-severity ones against Laravel and email-validator.** Laravel goes to 13.44.1 (numeric validation could exhaust resources), egulias/email-validator to 4.0.5 (CRLF accepted after a domain literal), league/commonmark to 2.10.10, Laravel Fortify to 1.44.0 (login timing revealed whether an email address is registered), Guzzle to 8.6.2 (proxy credentials could reach a tunneled origin through the stream handler) and phpdotenv to 5.8.1. The same update takes the Symfony components to their latest 8.1 patch releases (Mailer STARTTLS and `require_tls`, URL-generator host, forwarded-header and serializer fixes) and web-auth/webauthn-lib to 5.3.17, with laravel/passkeys 0.3.0, doctrine/lexer, spomky-labs/cbor-php, web-auth/cose-lib, symfony/polyfill-intl-idn and guzzlehttp/psr7 3.6.0 moving as the fixed versions require. A failed login now takes at least Fortify's configured minimum time (`auth.timebox_duration`, 200 ms by default) whether or not the email address exists. No configuration change and no new migration is needed.
- **card#13794** — **A pull request that changes code must name its board card.** A new `dl-traceability` check fails a code PR whose title and head branch both lack a `card#<id>`, `card-<id>` or `DL-<n>` token; editing the title to add one re-runs the check with no push. Release (`release/`), back-merge (`sync/`) and Dependabot PRs pass without a token, as do PRs that change only documentation and fixes that name a `CVE-` or `GHSA-` advisory id. A second check, `dl-traceability-selftest`, runs the gate's own test suite against this repository's copy on every PR.
- **card#13794** — **Each dependency advisory the scheduled audit finds now gets its own GitHub issue, labelled `dependency-advisory`.** A new `Dependency advisory notices` workflow runs after each scheduled or dispatched audit on the default branch, reads the findings file each audited ref uploads, and opens one issue per advisory and package, updates it when the affected refs or versions change, and closes it when no audited ref reports the advisory any more. It creates the label on first use and runs on the repository's own token. Setting the repository Actions variable `DEPENDENCY_AUDIT_NOTICES` to `off` turns it off and stops the audit uploading its findings file. The `dependency-audit-selftest` check now also runs the notices workflow's two test suites on every PR.
- **card#13794** — **Every PR body now declares where its change came from, and the PR-body check judges it with the linter already on the target branch.** A PR body needs an `Origin:` line (`bin/change-pr-body.py --origin` writes it, with `--design-approved` for an agent-originated change), and a PR that edits `bin/pr-body-lint.py` is judged by the base branch's copy. The PR-body linter, its selftest and the dependency-advisory audit follow coord 0.79.0: the linter accepts `Origin: refactor card#<n>` for a change with no behaviour change; the audit reads comma-separated advisory ranges whose pieces share no version as either-or, names a 404 or 403 on a reviewed-record lookup, and passes a repository whose lockfiles are all of an ecosystem its second source does not read when it names them. The dependency audit opens no pull requests: it checks both branches nightly and reports every advisory. Every pull request runs a storage-cost guard: each CI upload keeps its files two days or less and states why it exists, and each cache key changes when its inputs do.
- **card#13756** — **The 3-D aquarium shows its fish.** On the 3-D floor the aquarium's water is now see-through, and its three fish, each with a body and a tail, swim slowly back and forth inside the tank and turn at each end. With reduced motion turned on, the fish are drawn still. The 2-D floor's aquarium is unchanged.
- **card#13756** — **On the shipped default floor the aquarium stands against the left wall, clear of the back wall's window.** Every floor drawn from the shipped default map now has its aquarium in the left strip, below the elevator, standing side-on to the left wall in 3-D, so the first back-wall window is no longer hidden behind it. Characters walking between the elevator and the desks now follow the back wall and the aisle between the first two back-row desks. Floors with a map authored in the admin console keep their own layout.
- **card#13754** — **A character on a snack break now gets a coffee or a donut at the table.** While it stands there it reaches for its break's item, holds it, and in turn lifts it to sip the coffee or take a bite of the donut, then sets the cup down or finishes the donut before it walks back to its desk. Each break's item is seeded, so every viewer and every reload see the same one. On the 3-D floor the character's arm and head move and the cup or donut is in its hand; on the 2-D floor the cup or donut is drawn at the character's hand and rises to its mouth. Interns do it too. Under reduced motion there are no snack trips, so nothing changes there.
- **card#13033** — **The elevator cab has a handrail on its back wall.** Looking into the cab through the open doors — on the 2-D floor, in the lobby and on the 3-D floor — a handrail now runs across the back wall at the same height as the side walls' rails, standing off the wall on a post at each end, in the same colours as the side rails.
- **card#13033** — **The 3-D building view is retired: `/building` now opens the lobby, and the floor pages link the lobby and the floor in 3-D directly.** The floor page's camera row reads *Lobby* and *3D* (formerly *Whole building* and *Floor in 3D*), and the lobby and the floor pages no longer carry the building's *3D* pill. A bookmark of `/building` lands on the lobby. The 3-D floor itself is unchanged.
