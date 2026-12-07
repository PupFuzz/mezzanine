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

## [0.17.1] — 2026-12-07

- **card#14179** — **The certificate and CBOR libraries that Laravel's passkey support installs are updated past the security advisories the nightly dependency audit reports.** spomky-labs/pki-framework goes to 1.6.4, which fixes five high-severity and seven medium-severity faults in how it parses and checks certificates (CPU exhaustion from small crafted certificates and PEM text, name-constraint and distinguished-name checks that could be evaded, an unbounded policy tree, malleable outer certificate fields, weak keys a signature policy could not refuse, and BER elements read differently from OpenSSL). spomky-labs/cbor-php goes to 3.4.3, which fixes a high-severity memory exhaustion in CBOR decoding. This application keeps passkey sign-in switched off, so the libraries are present because laravel/fortify requires them; the update clears the audit. Every other locked package keeps its version, and no configuration change or migration is needed.
- **card#14167** — **The private-reference guard reads an `rt` number only when the number ends the word, so advisory ids such as `PKSA-ckwp-rt7t-c46m` pass.** A number written after `rt` with a space, `#`, `:` or `-` between them is still flagged.
- **card#14167** — **The nightly dependency audit also reads advisories published only to Packagist, so a PHP dependency with such an advisory turns the check red.** The vendored PR-body lint, dependency-audit and board-traceability tooling and their selftests follow coord v0.81.0.
- **card#14167** — **The release-tagging and release card-promotion workflows pick their runner from the repository Actions variable `LINUX_RUNNER`, and the continue-on-error guard uses actions/setup-python v7.1.0.** Both runner lines use `ubuntu-latest` while the variable is unset.
