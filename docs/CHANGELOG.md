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

## [0.20.0] — 2026-12-23

- **card#15456** — **The 3-D floor's `motion` check reads the elevator walk from the first paint, so it measures the walk on a slow or heavily loaded machine too.** The check now reads the walker, the leaves and the cab before it reads a pulse of the sleeper's marks. On a loaded host each reading takes seconds, and the walk used to finish while the marks were still being read, so the check reported that no walker had set out. The floor itself is unchanged: characters leave for the elevator as before.
- **card#15453** — **The 3-D floor's desk-fade checks read the fade from the floor code itself, so rewording the fade needs no test changes.** The offline-desk fade is written once, in `floor3d/desk-light.js`, and the furniture-ink and degraded-desk checks find it in the compiled shader through that one source. The degraded-desk check now runs the fade over sample colours under every lighting and compares the result with the 2-D floor's saturate-then-fade, so it still catches a desk faded toward black or saturated by the wrong weights. The floor itself is unchanged.
- **card#15437** — **Mezzanine now ships the patched release of its Markdown library, league/commonmark 2.11.1, which fixes security advisory GHSA-3jp3-hwvj-8g9p.** The normal update installs it: `bin/deploy.sh` runs `composer install` from the committed lockfile, so there is nothing extra to do.
- **card#15142** — **A floor holding one room is labelled by that room's name, and the admin Agents page names each room once.** Renaming a room on Admin → Rooms now relabels its floor's elevator button and lobby plaque when the floor has no name of its own (its name is the room's key). A floor named on Admin → Building keeps its name, and so does a floor of two rooms or more; placing a second room on a floor labelled by its room's name gives the floor that name, so its label stays. The Agents page's Room list reads "The Burrow (solo-agents)" instead of "solo-agents (solo-agents)", and the upgrade names each unnamed room after the one-room floor it sits on.
- **card#15108** — **The 3-D floor opens with its room furnished: the characters first appear in the frame that stands the furniture, and each desk, chair, couch and shelf stands as a plain box until its model loads.** The boxes are as big as the pieces they stand for and give way to the models as each file arrives.
- **card#15107** — **On the 3-D floor an offline or stale desk now looks quiet and switched off, faded toward the floor like the 2-D floor's, instead of near-black.** The desk's furniture, screen and seated bodies are mixed toward the floor's boards by the lighting's fade rather than darkened.
- **card#15106** — **On the 3-D floor a desk's thought bubble stays small: at most 160 px of text wide, its title at most two lines and its source one, each cut with an ellipsis.** The bubble wraps the title as one string at its own width, where it used to rewrap each of the 2-D drawing's three lines and stand about six lines tall; the title as the 2-D floor cut it stays in the page for a screen reader. A walker's thought shows its whole line, as before.
- **card#15103** — **On the 3-D floor each desk's screen text now lies on its monitor's screen, inside the frame, and tilts and turns with the monitor from every angle.** Before, the text was drawn on an upright card standing a few hundredths of a unit in front of the screen, which leans back, so it read as a separate panel floating in front of the monitor. The 2-D floor is unchanged.
- **card#15102** — **On the 3-D floor every character sits on its chair, and a sleeping one rests on its desk or leans back in its chair, clear of the furniture.** A seated character's legs swing forward onto the chair's seat, its chair widens or moves back to fit it, and its whole face shows above its desk; a sleeper slumps forward with its head resting on the desk where its body reaches it, and otherwise leans back in its chair, each clear of the desk, the chair, the monitor and the lamp. An empty chair stays at its desk.

## [0.19.1] — 2026-12-20

- **card#15336** — **Mezzanine now ships patched versions of the libraries that had open security advisories: the Symfony web components (http-foundation, http-kernel, routing, serializer, mime, mailer and error-handler, all v8.1.15), the Guzzle HTTP client (8.8.1, with psr7 3.7.0), the Vite build tool (8.3.7) and the `ws` WebSocket library (8.23.4).** The normal update installs them: `bin/deploy.sh` runs `composer install` and `npm ci` from the committed lockfiles, so there is nothing extra to do.
- **card#15104** — **On the 3-D floor, clicking the call buttons beside the elevator now opens the elevator, as clicking its doors does.** Both sets of call buttons, the agents' and the lower subagents', are part of the elevator; the 2-D floor already behaved this way.
