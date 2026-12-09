# Mezzanine — build plan

The full plan from specification to a running floor. This is the durable record of *what* gets
built, *in what order*, and *why the order is what it is*. The proposal (the operator-reviewed
artifact) owns the vision; this document owns the execution. Where the two disagree, this one
is newer and wins — and the disagreement should be fixed in the proposal.

⚠ **The proposal is NOT in this repository**, and every citation of it here and in `docs/design/`
should be read as pointing outside what a reader can open. That is a real limit rather than a
formality: on 2026-08-30 a load-bearing D3 rule was found attributed to *"the operator, via the
proposal"* — a rule the operator disclaims, cited to a source nobody could check, which is why nobody
had (`docs/design/FLOOR.md § 6.1`). **A citation a reader cannot open is not a citation.** Where a
decision rests on an operator ruling, cite the **card** it was given on;
`docs/design/FLEET-STATE.md § 14` item 3 is the worked example of the other honest response —
declining to invent the proposal's content rather than paraphrasing it from memory.

Status: **adopted 2026-08-23** · owner: aimla-pm · work tracked on kanban **board 14**.

---

## 0. Decisions register

Every load-bearing decision, with who made it. Nothing below is open for silent re-litigation —
reopen an entry by talking to its decider.

| # | Decision | Decider | Date |
|---|---|---|---|
| D-01 | Project name **Mezzanine**; office-building metaphor (floor per PM, solo agents share a floor) | operator | 2026-08-22 |
| D-02 | Separate public repo (`PupFuzz/mezzanine`), MIT | operator | 2026-08-22 |
| D-03 | Laravel host; public deployment behind **MFA** | operator | 2026-08-22 |
| D-04 | MFA is **rebuilt on stock packages** (Fortify + a standard TOTP package), not extracted from sola-inventory | operator | 2026-08-23 |
| D-05 | Telemetry is **programmatic end to end** — hooks fire, a script posts; no model self-report — and must run on **Linux and Windows** seats | operator | 2026-08-22 |
| D-06 | Telemetry payload is **minimized**: tool name + short sanitized descriptor, turn boundaries, context %, subagent task titles. Full args/outputs never transit. | operator | 2026-08-23 |
| D-07 | Floor art from **CC0 tilesets**; characters ported from munder-difflin's procedural generator (MIT, with attribution). The upstream's commercial tilesets are never vendored. | operator | 2026-08-22 |
| D-08 | App deploys to a **separate host** (operator provisions; target TBD) | operator | 2026-08-23 |
| D-09 | Human-readable docs live in `docs/`; repo root is reserved for AI-parsed `CLAUDE*.md` files (structure pending a fleet decision) | operator | 2026-08-23 |
| D-10 | **Aggregation plane lives in the Mezzanine app**, not the bridge — the analysis in § 1 | pm, under operator delegation ("best technical solution") | 2026-08-23 |
| D-11 | Changelog discipline adapted from agent-board-toolkit per kanban-solo's measured practice, **plus a size gate** they don't have (§ 4) | pm | 2026-08-23 |
| D-12 | Branch model: `dev` integrates (squash by convention), `main` releases (merge-commit, ruleset-enforced); `card-token-lint` is a required check on both | pm | 2026-08-23 |
| D-13 | After the P0 designs land, the project **splits to a dedicated Mezzanine agent** running a **sandbox** instance; **prod** is a separate deployment driven by `bin/deploy.sh` (pattern requested from kanban-solo's kanban-board project) | operator | 2026-08-23 |
| D-14 | Design docs are written to the **standalone-implementer standard** (§ 2, "The bar") — complete enough that an AI agent with no access to this project's conversational history implements from the document alone | operator | 2026-08-23 |
| D-15 | The fleet-state store is **MySQL on a dedicated DB host**; provisioning it is a deployment task downstream of D2's schema, owned by the Mezzanine build agent (D-13) | operator | 2026-08-23 |
| D-16 | The Laravel application lives in **`server/`**, not at the repo root — the root already owns `README.md`, `VERSION`, `bin/`, `docs/`, `tools/` and `fleet-reporter/`, and the downstream consumers (CI lanes #7344, `bin/deploy.sh` #7459, ingest #7338, store/feed #7339) each need one stable path to key on | pm | 2026-08-25 |

### Amendments — a decision is superseded by an APPEND, never by an edit

**A register records what was decided when.** Rewriting a row to say what is true now destroys
the only thing a register is for, so a superseding decision is recorded beneath the table with
its date, its decider and the scope of what it moved. The original row above stands as written.

- **D-07 · art direction superseded (the middle clause only) — operator, 2026-08-27.**
  D-07 reads *"Floor art from **CC0 tilesets**; characters ported from munder-difflin's
  procedural generator (MIT, with attribution). The upstream's commercial tilesets are never
  vendored."* The operator ratified a new art direction on **2026-08-26** (card#7898) and
  ratified a working reference for it on **2026-08-27** (`docs/design/floor-preview/`, card#7341),
  in these words: *"I actually don't want to copy the munder difflin 'minecraft' style. I want
  high resolution images that are whimsical but look modern."* **What moves:** the ported pixel
  generator's **art** is now **interim placeholder art**; the product ships original,
  high-resolution, resolution-independent art of its own, specified at
  [`docs/design/FLOOR.md § 10.4`](design/FLOOR.md#104-the-art-direction-as-a-specification).
  **What does NOT move, and each is load-bearing:** the **first** clause (floor art from CC0
  tilesets) is untouched; the **last** clause (*the upstream's commercial tilesets are never
  vendored*) is untouched and permanent; the port's MIT attribution obligations are untouched;
  and the **seed machinery** — appearance derived from `(install_id, seat_id)` — is what the port
  actually bought and is untouched, because the art direction changes what is drawn, never what
  selects it. **No rework of card#7340's lineage or licence work is owed.** The consequence for
  the asset gates is D3's to state and is stated at
  [`§ 10.1`](design/FLOOR.md#101-the-manifest-and-the-two-gates): they move from asserting an
  absence to asserting declared provenance, at a named cost.

- **D-07 · the first clause EXERCISED, not superseded — operator, 2026-09-12 (card#7341).**
  D-07's *"floor art from **CC0 tilesets**"* now names one: Kenney's **Furniture Kit**
  (<https://kenney.nl/assets/furniture-kit>, `CC0-1.0`), vendored under `resources/floor/` with a
  `docs/ATTRIBUTION.md` row per file and its terms, archive hash and omissions recorded in
  `resources/floor/LINEAGE.md`. This closes
  [`docs/design/FLOOR.md § 14`](design/FLOOR.md#14-open-questions-for-the-review-loop) item 7, whose
  generator half closed on 2026-08-25. **The decision is recorded as an append rather than left
  implicit because of the clause attached to it:** the operator chose this pack **explicitly as a
  bridge to first-party vector art**, and being pre-rendered raster it does **not** meet the
  2026-08-27 amendment's resolution-independence requirement. So the two appends stand together —
  the ported pixel art is interim, and so is this — and neither is a reading of the other.
  **What does NOT move:** the last clause (*the upstream's commercial tilesets are never vendored*)
  is untouched and permanent, and nothing here widens the licence allowlist, which remains an
  operator decision taken separately.

- **D-07 · the middle clause retired — operator, 2026-10-05 (card#11046).**
  The 2026-08-27 append made the ported pixel generator's art interim. The operator then ruled that
  every character is a cute animal or vegetable creature rather than a person, drawn at full
  resolution rather than in a block style, and approved the creature design sheet the seat drew
  from that ruling (card#11046 comments 9958 and 9963). **What moves:** the characters are original
  animal and vegetable creatures (the operator's ruling). Three things follow from it and are the
  maintainer's, not the operator's (FLOOR's decision 53): the creatures are drawn by first-party code as
  SVG documents, the munder-difflin port leaves the tree whole, and the lineage check re-keys from the
  character tree to a port in it — the port's retirement read file
  by file in [`docs/design/FLOOR.md § 10.2`](design/FLOOR.md#102-characters-original-creatures-drawn-by-code),
  nothing of upstream's ships once FLOOR's Appendix B row 19 lands, so its lineage file and attribution
  rows go with it. **What does NOT
  move, and each is load-bearing:** the **first** clause (floor art from CC0 tilesets) is untouched;
  the **last** clause (*the upstream's commercial tilesets are never vendored*) is untouched and
  permanent; and appearance is still derived from `(install_id, seat_id)` through the seed module's
  hash, which was first-party all along and stays. This append records the decision; the build that
  carries it out is FLOOR's Appendix B row 19.

- **D-07 · the floor-art clause superseded — operator, 2026-10-07 (card#11046).**
  D-07's *"floor art from **CC0 tilesets**"*, exercised on 2026-09-12 by Kenney's Furniture Kit as an
  explicit bridge, is superseded: the operator chose the room (card#11046 comments 10124 and 10137 — the
  A2+C picture, and a design per building floor), and the room is drawn by first-party code — a floor
  THEME, one module per theme drawing the band, the windows, the floor, the scenery and every desk's
  furniture as vector SVG ([`docs/design/FLOOR.md § 10.6`](design/FLOOR.md#106-themes--a-floors-design-and-the-house-theme),
  its decision 56). **What moves:** the kit, its `docs/ATTRIBUTION.md` rows and `resources/floor/LINEAGE.md`
  leave the tree at FLOOR's Appendix B row 22, and no licensed asset is left under `resources/floor/`.
  **What does NOT move, and each is load-bearing:** the **last** clause (*the upstream's commercial
  tilesets are never vendored*) is untouched and permanent, and nothing here vendors anything; the licence
  allowlist is untouched, an operator decision taken separately; and the asset gates still hold every
  file under `resources/` to a row.

- **D-07 · the CC0 clause exercised again, for the 3-D floor's furniture — operator, 2026-11-11 (card#13033,
  comment 17077, *"Q1. A"*).** The floor in 3-D takes its furniture models from Kenney's **Furniture Kit**
  (`CC0-1.0`) as `.glb` files under `resources/floor/models/`, recoloured per theme, with a first-party piece
  for each kind the kit lacks; the characters and the room stay first-party, and the asset gate admits `.glb`
  under a clause of its own ([`docs/design/FLOOR.md § 10.1`](design/FLOOR.md#101-the-manifest-and-the-two-gates)).
  **What moves:** licensed assets are back under `resources/floor/`, one `docs/ATTRIBUTION.md` row each, from
  the first slice of `docs/design/plan-13033-stage2-3d-floor.md`. **What does NOT move:** the 2-D floor's art
  is still the first-party themes of the 2026-10-07 append; the last clause is untouched; the licence allowlist
  is untouched.

- **D-08 · the target is named — operator, 2026-09-14.**
  D-08 reads *"App deploys to a **separate host** (operator provisions; target TBD)"*. The
  operator named the target on the 2026-09-14 Decision Docket: the production host is
  **`mezzanine.neeba.com`**, a clean Virtualmin install. **What moves:** *target TBD* only — the
  host is identified, and how the application gets onto it is stated: the operator runs the
  install, from commands this project's build agent supplies (D-13). **What does NOT move, and
  each is load-bearing:** the host is still *separate* and still the operator's to provision.
  Nothing has been deployed to it, so `bin/deploy.sh` has still never run against a host and every
  live-host leg § 5 names stays unexercised. Installing on the host and deploying
  to it both stay ask-first: this amendment records a target, and clears no act on it.

- **D-12 · the required-check clause only — measured, not re-decided; 2026-09-09 (card#9054).**
  D-12 records *"`card-token-lint` is a required check on both"*. That was the measured state on
  2026-08-23 and it is no longer the whole list — contexts have been added since, and a reader who
  takes the row for the current list reads *the only one* into it — the same reading that told
  reviewers a red `asset-provenance` did not block a merge while it did. **What moves:**
  nothing that was *decided*. The branch model, the merge methods and ruleset enforcement all
  stand as written. Only the membership of the list has moved, and it is **not this register's to
  carry**: it is a repository-settings fact no document in this repo can verify.
  [`docs/VERSIONING.md § Branch model`](VERSIONING.md) is its one home and carries the API command
  that re-derives it. Read the list there, never here.

- **D-15 · the engine only — operator, 2026-09-09 (card#7523).**
  D-15 reads *"The fleet-state store is **MySQL on a dedicated DB host**; provisioning it is a
  deployment task downstream of D2's schema, owned by the Mezzanine build agent (D-13)"*. The
  operator repinned the engine on **2026-09-09**: the store is **MariaDB**, at the version floor
  [`§ 6.1`](design/FLEET-STATE.md#61-deployment-posture) pins, replacing MySQL ≥ 8.0.12.
  **What moves:** the engine and its version floor, and nothing else. **What does NOT move,
  and each is load-bearing:** the *dedicated DB host* clause is untouched; provisioning
  is still downstream of D2's schema and still the build agent's (D-13); the pinned database names
  and the test-isolation posture of
  [`docs/design/FLEET-STATE.md § 6.2`](design/FLEET-STATE.md#62-database-names-pinned-and-published)
  are untouched. **Where the consequence is worked out:**
  [`§ 6.1`](design/FLEET-STATE.md#61-deployment-posture) — it re-argues every requirement against
  MariaDB rather than carrying it across, records the engine divergences that were checked and
  found unreachable from this schema, and records the one item that is **UNSOURCED** (quantified
  whole-column JSON read/write performance, which needs a benchmark and has not had one).
  ⚠ **Not settled by this amendment:** whether the application moves from Laravel's `mysql`
  connection to `config/database.php`'s `mariadb` connection. The app is wired to `mysql` today,
  `bin/deploy.sh` refuses anything else, and the test-isolation guards key on
  `database.connections.mysql.database` — so that is a separate decision with its own blast radius,
  and it is the operator's to take.

- **D-15 · SQLite is not a supported configuration — operator, 2026-09-13 (card#9328).**
  In the operator's words: *"website should use mysql, not sqlite. In fact, CI should be testing
  mysql and not sqlite"*, *"We will always use mariadb for the DB."* and *"sqllite will not be a
  supported configuration for website."* D-15 and its 2026-09-09 amendment pinned the PRODUCTION
  store; the test suite, CI's `php-tests` lane and a fresh local checkout still defaulted to
  SQLite. **What moves:** MariaDB is the only engine anywhere this application runs —
  production, sandbox, CI and local development — and SQLite is unsupported in all of them.
  `server/phpunit.xml`, `server/.env.example`, `server/config/database.php` and
  `.github/workflows/php-tests.yml` default to and run on it, and `Tests\TestCase`'s store guard
  now also aborts a suite whose default connection is anything but `mysql`. **This reverses
  card#9250's ruling** that MariaDB coverage in CI be an additional lane beside SQLite rather than
  a changed one. **What does NOT move:** the *dedicated DB host* clause, § 6.1's floor and § 6.2's
  pinned database names and isolation posture. ⚠ **Still not settled, and still the operator's:**
  the `mysql`-versus-`mariadb` Laravel connection question the 2026-09-09 amendment records. Its
  blast radius grew with this change — the guards, the CI template check and the round-trip harness
  now key on the connection name `mysql` too. Re-derive the sites rather than trusting a list:
  `git grep -nE "'mysql'|mysql\\||DB_CONNECTION=mysql" -- server .github bin`.

- **D-15 · the Laravel connection keeps the name `mysql` — operator, 2026-09-14.**
  In the operator's words, answering a decision brief: *"Keep mysql and close the question."* This
  takes the separate decision the 2026-09-09 amendment left open as the operator's to take, and
  the 2026-09-13 amendment carried forward: whether the application moves from Laravel's `mysql`
  connection to `config/database.php`'s `mariadb` connection. **What moves:** the question is
  closed, and the application stays on the `mysql` connection. **Why:** no defect has been traced
  to the name; a rename would move `bin/deploy.sh`'s refusal and the test-isolation guards that key
  on `database.connections.mysql.database`, for a cosmetic gain; and the engine is MariaDB either
  way, as the 2026-09-09 and 2026-09-13 amendments pin it. **What does NOT move:** the engine,
  [`§ 6.1`](design/FLEET-STATE.md#61-deployment-posture)'s version floor, the *dedicated DB host*
  clause, § 6.2's pinned database names and isolation posture, and SQLite's unsupported status.
  **Reopens:** a MariaDB-specific Laravel feature the application needs.

- **D-15 · TLS to the store is required only across a network — operator, 2026-09-14 (card#9561).**
  In the operator's words: *"database is local; there is no SSL support nor is it needed when mysql
  is on localhost"*. D-15 placed the store on a *dedicated DB host*, and
  [`§ 6.1`](design/FLEET-STATE.md#61-deployment-posture) required TLS to it, certificate verified, because
  the credential and every descriptor would cross a network; `bin/deploy.sh` A5 refused every host whose
  `.env` set no `MYSQL_ATTR_SSL_CA`, which refused production's local store. **What moves:** the store may
  be on the application's own host, and production's is. A store reached over its Unix socket or over
  loopback crosses no network, and TLS is not required for it; a store on another host still requires TLS
  with the certificate verified, and fails closed without it. `bin/deploy.sh` A5 enforces that split from
  `server/.env` alone: a `DB_URL` it does not follow counts as another host, a key written in a form it does
  not read exactly as Laravel does is refused by name, a `.env` Laravel's own parser does not read as the
  lines it is written in — or that carries a NUL byte, which Laravel reads and nothing in the script can, or
  that opened and could not be read to its end (card#9610) —
  is refused before any key is read, and a variable set in the process environment (a
  PHP-FPM pool's `env[DB_HOST]`, say), which Laravel prefers over `.env`, is outside what it reads. Every
  verdict whose answer could differ is on the value the app RECEIVES rather than the text of the line — a CA
  Laravel resolves to a value PHP treats as false is UNSET, because `server/config/database.php`'s
  `array_filter` drops it (`bin/deploy.sh`'s `env_app_falsy` states which values those are) — and where it
  does compare text (`APP_ENV`, `DB_CONNECTION`, a `/`-prefixed `DB_SOCKET`, the loopback host names), no
  text it ACCEPTS resolves to another value. Which host a `DB_URL` names is decided inside the `php` that
  parses it, so no byte of a URL is ever judged after a shell has had a chance to eat one. **Why:** the requirement was always a consequence of the
  network hop, and on one host there is none. **What does NOT move:** the engine,
  [`§ 6.1`](design/FLEET-STATE.md#61-deployment-posture)'s version floor, the `mysql` connection name,
  § 6.2's pinned database names and isolation posture, SQLite's unsupported status, and the full TLS
  requirement for a store on another host. **Reopens:** a store that moves off the application's host,
  which then carries the TLS requirement again with no further decision.

- **card#9070's D3 · superseded: an account is an observer or an operator — operator, 2026-09-13;
  the console's scope — pm, 2026-10-05 (card#9415).**
  card#9070 decided that *every authenticated user is an operator* (D3) and named the trigger that
  would void it: *the first time an account must exist that may NOT administer other accounts*. The
  operator's ruling of 2026-09-13 on card#9415 fired it: a user is **observer only, or read/write**.
  **What moves:** `users.role` is `observer` or `operator`, and one gate, `operate`, reads it. The
  pm decided on 2026-10-05 that the gate covers the **whole admin console**, not only the per-desk
  write controls card#9415 named, because an observer that reached user management could promote
  itself. Every account that existed when the column was added is an operator; a new account is an
  observer unless its creator chooses otherwise; the last active operator can be neither demoted nor
  retired. `README.md § The admin console` and `server/routes/admin.php` state the operative rule.
  **What does NOT move, and each is load-bearing:** D-10 stands — Mezzanine still owns no actuator,
  and of the write controls the role will gate, card#9416's console link hands the operator to
  Anthropic's console and card#9417's compose box writes into a channel the agent already reads;
  neither is a server→seat command path.
  Fleet read access stays all-or-nothing
  ([`docs/design/FLEET-STATE.md § 14`](design/FLEET-STATE.md#14-open-questions-for-the-review-loop)
  item 7): an observer reads every install an operator does.

## 1. The aggregation ruling (D-10) — standalone, and why

The operator's question: *can Mezzanine function without the bridge, and what is best technically —
efficiency (no code duplication) and best practice?*

**Answer: yes, fully — and standalone is also the better design, not just the feasible one.**

**Mezzanine needs three inputs, and none requires the bridge:**

1. **Seat telemetry** — new data that has never existed; `fleet-reporter` POSTs it wherever we
   point it. Pointing it at Mezzanine involves the bridge in nothing.
2. **GitHub events** (coord posts, PR lifecycle, pushes) — GitHub webhooks **natively fan out to
   multiple consumers per repo**. Mezzanine registers its own hooks beside the bridge's. That is
   the platform's intended multi-consumer mechanism, not duplication: the only code both apps then
   share in spirit is webhook receipt + HMAC verification, which is thin framework glue in Laravel
   (~a middleware), not business logic.
3. **Board state** — read-only kanban API polling with the patterns the fleet already runs.

**What the bridge actually owns that Mezzanine must NOT duplicate is its business logic** — the
classifiers, the card writeback, the channel push that wakes agents. Mezzanine needs none of it:
the bridge is the fleet's **actuator** (write-side: move cards, wake seats), Mezzanine is an
**observer** (read-side: aggregate, display). Keeping those separate is the actual best practice
at stake here — coupling a dashboard's deploy cadence and availability to a production actuator
owned by another team buys nothing and costs both directions (a dashboard bug can never take down
fleet coordination; a bridge deploy can never blank the floor).

**Efficiency favors it too.** The alternative — FRs into the bridge — puts Mezzanine's critical
path behind kanban-solo's queue, and their stated position is that they want
our prototype numbers *before* bridge features land. Duplicating ~50 lines of webhook glue is
cheaper than a cross-team dependency on every iteration.

**The integration point is an API, not shared code:** Mezzanine exposes a REST **fleet-snapshot
endpoint**. The bridge's future autonomy watchdog consumes it for exactly the
liveness signal kanban-solo said no one could give them — the seat-produced turn boundaries. One
producer, clean boundary, either side deployable alone.

## 2. Design-first gates — the order is the plan

Design artifacts precede their builds. The **D1 → D2 → D3 chain** below runs in strict order,
because each of the three is the contract the next consumes; a document that consumes the chain
rather than extending it (D4) is listed after it and is not in that ordering. Each is a PR into
`dev` reviewed like code. **No count is written here** — this section is the set a reader works
from, and a figure beside a set it counts is a second copy of that set, false at the next addition
(`docs/design/FLEET-STATE.md § 2.1` takes the same position about its process table, for the same
measured reason).

**The bar (D-14): every design doc must be implementable by an AI agent that has ONLY the
document.** The implementing agent — plan for a capable frontier model (Opus-class) — will not
have this session's context, the roundtable threads, or the proposal open. Concretely, each
design doc must carry:

- **Field-level tables** for every wire/store structure: name, type, units, nullability, size
  bounds, one realistic example value per field — never a prose gesture at "the obvious fields."
- **Every failure path enumerated** with its required behavior (reject/retry/drop/log) and its
  observable signal. "Handle errors appropriately" is a defect in a design doc.
- **Worked examples**: at least one complete example payload/flow per event kind or interaction,
  including one deliberately-invalid example and what the system must do with it.
- **Acceptance tests specified, with fixtures** — what to build, what to break, what RED looks
  like — so seen-to-fail is designed in, not improvised by the implementer.
- **Stated non-goals** per document, so an implementer cannot drift scope in good faith.
- **Inlined context**: where a requirement's reason lives in a coordination thread or a measured
  incident, the doc restates the reason in one or two sentences and cites the source — the cite
  is provenance, never the only carrier of the requirement.
- **No unstated defaults**: timeouts, limits, cadences, and retention windows appear as numbers
  with their derivation, not as adjectives ("short", "frequent", "a while").

A design doc that fails this bar fails review regardless of how right its ideas are — the review
question is "could a fresh agent build this correctly from the file alone," not "do we, who were
in the room, understand it."

**D1 — the wire schema (`docs/design/EVENT-SCHEMA.md`).** The keystone; everything downstream is
shaped by it, and it is the most expensive thing to get wrong because seats upgrade independently
of the server (`docs/VERSIONING.md § Wire compatibility` already owns the compatibility rules — this
artifact fills in the fields). Hard requirements it must satisfy:
- explicit `schema` version field; ingest declares accepted versions; unknown ⇒ **loud reject,
  never silent drop** (a floor that quietly looks idle is worse than one visibly broken);
- **minimized payload** (D-06) by construction — sanitization at the *reporter*, so secrets
  cannot transit even if the server misbehaves;
- **kill-vs-complete discrimination**: a `/clear` SIGKILLs an in-flight subagent tool call
  (measured by fleet seats); a killed call must be distinguishable from a completed turn
  or the busiest seats mint false idles. The schema carries what the acceptance test needs to
  prove this — break it on purpose, watch a killed call, confirm no idle transition;
- event kinds: session start/end, turn start/end, tool start/end (name + descriptor), subagent
  spawn/stop (with task title), compaction, context %, and a reporter heartbeat.

Status: **merged 2026-08-23** (PR #7).

**D2 — fleet-state model + feed contract (`docs/design/FLEET-STATE.md`).** What the store keeps
(per-seat current state + a short activity window, keyed by install/seat), retention, and what
the browser receives: **snapshot-on-connect, deltas after**, over native Server-Sent Events
(card#9287; Reverb until then); the REST snapshot for
non-browser consumers (the watchdog). Merge rules for the three sources (telemetry supplies the
live *action*; GitHub/board events supply the human-readable *task title*; the three-tier status
fallback from the proposal).

Status: **merged 2026-08-23** (PR #8).

**D3 — floor UI spec (`docs/design/FLOOR.md`).** Screens: lobby (building summary), floor, desk
drill-down panel (current task linked to card/thread, recent-activity timeline, context gauge,
subagents as interns at a side table — their titles from the Task dispatch, programmatic).
Identity mapping: how a seat becomes a desk and an install becomes a floor, stable across
restarts. The honesty principle binds every animation **that makes a claim**: driven by a real event,
or absent — **`docs/design/FLOOR.md § 6.1` owns that rule and its provenance**, and this line restates
neither. *Amended 2026-08-30:* it read *"the honesty principle **from the proposal**"*, sourcing a
load-bearing rule to a document no reader of this repository can open; D3 records what the rule
actually rests on and what the operator ruled on card#7953.

Status: **in review** — drafted; the adversarial review loop runs before merge.

**D4 — the board task-title producer (`docs/design/BOARD-TASK.md`).** Not part of the chain above:
it **consumes** D2 and extends nothing. It designs the producer behind tier 1 of D2 § 4.9's
task-title merge — the kanban poller, the seat→board-user join, the credential posture, and the
input table the fold derives the title from rather than a value written into `seat_state`, which is
what keeps a board-sourced title reproducible by D2 § 6.6's rebuild. **It exists as a document of
its own because D2 puts it there:** D2 § 1.2 lists the kanban poller among its non-goals by name,
and D2 § 14 item 3 asked for a ruling on where the board producer is designed — a question that item
now answers with this document's name, the ratification of 2026-09-12 having written the answer into
it. It is held to the D-14 bar above like every document listed before it.

Status: **designed, ratified and built** — designed on card#7582, built on card#11289. The D2
amendments every structural piece needed were ratified and applied on 2026-09-12, and the store shape
shipped with them because retirement clears the board-user mapping; the poller, the seat→board-user
command and the tier-1 branch of the merge followed. Tier 1 stays dark until an operator issues the
board credential and maps a seat (`docs/design/BOARD-TASK.md § 10`); § 13 there records where each
amendment landed and what is still deliberately not built.

## 3. Work breakdown

Board 14 is the queue; this table is the map. Order within a phase is by dependency; phases
overlap where the dependency arrows allow. "Accept:" lines are the review floor, not the ceiling.

| Phase | Work (board card) | Depends on | Accept |
|---|---|---|---|
| **P0 design** | D1 event schema (new card) | — | review + the kill-vs-complete test is *specified* |
| | D2 fleet-state + feed (new card) | D1 | review; snapshot+delta contract explicit |
| | D3 floor UI spec (card#7457) | D2 draft | review; identity mapping defined |
| **P1 telemetry** | `fleet-reporter` core: spool + flusher (#7335) | D1 | hermetic selftest; **never blocks the agent**; survives server down; sanitizer has RED fixtures |
| | installer, Linux, Windows and macOS (#7336, card#12571): `fleet-reporter/install.js`, run by a Claude Code agent from `fleet-reporter/AGENT-INSTALL.md` with the seat's token file; `fleet-reporter/INSTALL.md` is its reference (card#9368's runbook, card#12335's Windows section, Option A: no supervised start on Windows; a user launchd agent on macOS) | #7335 | a real install on a seat before anything trusts the signal. **Operator ruling 2026-09-13:** Windows validation is not required now, the validated Linux install satisfies this for the present, and Windows validation is owed at the Windows agent seat's onboarding (D1 § 16); a real install from the Windows section is that validation |
| | kill-vs-idle proof (#7337) | #7335 | the D1-specified test, run for real against a `/clear` |
| **P2 server** | Laravel skeleton + MFA on stock packages (#7334, re-scoped per D-04) | — | Fortify + TOTP; MFA gates page, **the feed** (SSE since card#9287), and REST snapshot; seat-token ingest is separate and never browser-facing |
| | ingest endpoint (#7338) | D1, skeleton | rejects unknown schema loudly; per-seat tokens; rate limits; statusLine sampled not streamed |
| | fleet-state store + SSE feed + REST snapshot (#7339) | D2, ingest | snapshot+delta observed in a browser; REST snapshot serves the watchdog case |
| | MariaDB provisioning (new card, D-15, as amended 2026-09-09 and 2026-09-14) | D2 schema | prod/sandbox/test databases created as `docs/design/FLEET-STATE.md § 6.2` pins them; TLS from the app host verified for a store on another host (a store on the app host needs none, D-15's 2026-09-14 amendment); the test-DB guard seen to refuse **under the one lever that moves the resolved value — deleting half a pin** (an intact pin correctly defeats a hostile export; corrected 2026-08-25, card#7334) before any suite is trusted |
| **P3 floor** | character port + ATTRIBUTION (#7340) | — | renders in a plain browser; lineage file complete |
| | floor v1 (#7341) | D3, P2 feed, #7340 | live desks from real telemetry; CC0 tiles; Tiled map |
| | drill-down + interns (#7342) | #7341 | subagent titles appear from real Task dispatches |
| **P4 building** | elevator, floor-per-PM, solo floor (#7343) | #7341 | schema already multi-install; second floor renders from a second install's feed |
| | CI lanes for app code (#7344) | first PHP/JS code | required-check list updated the same PR (see `docs/VERSIONING.md` — a new workflow is not auto-required) |
| **cont.** | changelog + card-entry gate (card#8174) — ✅ **landed 2026-08-30** as `release-pr-guard` R4 (the card's bullet) and R5 (the size gate § 4 had claimed since D-11) | — | § 4; every arm seen to red on a planted defect first — eight guard mutations, each producing a targeted failure |
| | `CLAUDE*.md` structure (new card, blocked on a fleet decision) | that decision | index + chapters per sola-inventory's pattern |
| | `bin/deploy.sh` prod deploy (#7459) | P2 server host (D-08) | prod moves only via the script; seen to fail on a broken precondition before trusted — `bin/deploy.selftest.sh` is that evidence, and the live-host leg stays unexercised until the first deploy to the prod host (D-08) |

Deliberately **not** in this plan: the autonomy watchdog (a separate fleet track, alongside our
`[WAKE]` prototype; Mezzanine's contribution to it is the REST snapshot), and the aimla
cutover work, which outranks all of this whenever it is live.

## 4. Documentation & release discipline

Adopted from kanban-solo's practice (measured, not folklore), with one deliberate addition.

⚠ **Every rule in this section was prose with nothing behind it until 2026-08-30.** A sweep of
`dev` that day found **30 cards named in commit subjects and 25 bulleted** — card#7335 (the whole
fleet-reporter), #7455, #7456, #7457, #7521 and #7929 had merged with **no changelog entry at
all**, and the first release would have collected a changelog missing an entire subsystem. The six
were backfilled in PR #44 and the hole was closed in card#8174: the rules below now name the check
that enforces each of them, and the ones nothing enforces say so. ⚠ **Replayed on the real commits
the six split three and three** — the gate refuses #7335, #7456 and #7929 as they merged, while
#7455, #7457 and #7521 predate the changelog file itself (created 2026-08-25) and are exit 2, not
rule violations anyone could have committed at the time.

- **The enforced unit is the card, not the PR.** A PR whose **head branch or title** carries
  `card#NNNN` owes a changelog note for that card **in the same PR**: a file of its own,
  `docs/changelog.d/<card>.md` (or `<card>-<slug>.md` for a further note on a card whose first
  is still unreleased), holding exactly one line — the line-initial `- **card#NNNN** — …`
  bullet as it will appear in `docs/CHANGELOG.md`. Tokenless PRs owe nothing. Bold-anywhere is
  not accepted — line-initial is the rule, and their incident log records why (a prose mention
  discharged another card's obligation). `docs/changelog.d/README.md` states the format to
  authors; `bin/changelog-fragments.py` is the one program that reads it, and both the guard
  and the release run it.
  ⛔ **Enforced by `bin/release-pr-guard.py` R4** on every PR. Two surfaces, not three: the
  branch and the title are the two the correlators parse
  (`bin/card-token-lint.py § SURFACES`), and keying on commit **subjects** — which this bullet
  said before card#8174 — would drag every back-merge into scope and demand it re-add notes
  the release had just gathered away. Two carve-outs, both argued in the guard's docstring: a PR
  whose base is `main` owes no note (step 4 has just gathered them), and a PR that **removes** a
  card's existing note is exempt for that card (a revert of unreleased work owes the deletion of
  an entry, not one more — and the removal is the only way to claim it).
- **A change PR never edits `docs/CHANGELOG.md`'s `## [Unreleased]`** (card#12935). Until then
  every change wrote its bullet at the top of that section, so any two PRs built side by side
  edited the same lines and the second to merge conflicted — about seven times in one day on
  2026-11-06, each costing a builder round-trip and a CI run. A note per change in its own file
  shares no lines with any other change's.
  ⛔ **Enforced by `bin/release-pr-guard.py` R8** on every PR into `dev`: it refuses a line ADDED
  under `## [Unreleased]` (removing one is allowed) and a malformed note among those the PR adds
  or changes, each with the exact file and line to write instead.
- **Written at PR time; the release only collects.** Release flow step 4 runs
  `bin/changelog-fragments.py assemble`, which writes the version's section directly under
  `## [Unreleased]` from every note — highest card number first, then file name, so the same
  notes give the same section on any machine — and deletes the notes. `## [Unreleased]` stays
  empty. ⛔ **`release-pr-guard` R9** refuses a release PR that still carries a note, and **R6**
  accepts the release deleting a note only when that note's exact line is in its changelog.
- **The gate fails closed on every unmeasurable state** (a history too truncated to see past the
  size window, no `[Unreleased]` heading, an unreadable authority — never a skip). Note the
  shape: it is *unmeasurable*, not *shallow* — R5 measures a shallow clone that can still answer,
  because refusing every one of them would red work that is fine. This is the property most worth
  copying, and it
  gets a seen-to-fail exercise before it is trusted. ⭐ **Ours splits the verdict further than
  theirs:** exit **1** is "this PR breaks a rule" and exit **2** is "the guard could not
  measure", because the two send different people to different files.
- **Our addition — a size gate.** The toolkit pairs "never truncate" with no size check; theirs
  is at 59.5% of the contents-API's silent 1 MiB truncation cliff. A new project should not adopt
  anti-trim without the check, so `docs/CHANGELOG.md`'s size is gated with headroom:
  **threshold = cliff − the bytes the file actually grew in the last 14 days**, so it reds while
  a fortnight of runway is still left to archive released sections.
  ⛔ **Enforced by `bin/release-pr-guard.py` R5** on every PR. It owns the numbers and this
  section deliberately does not restate them — the growth term is **measured from git history on
  every run**, never stored, because a written rate stops being a measurement the moment growth
  changes. R5 refuses only a PR that makes an over-threshold file **bigger**; over threshold
  while flat or shrinking is a loud warning, so the archiving PR is never blocked by the
  condition it fixes.
  ⚠ **The fortnight of runway is not there during the fortnight after an archive, and the
  clamp that removes it is correct.** The growth term is `growth = max(0, head_size -
  window_size)`, so it reads **zero** whenever the head is SMALLER than the file was 14 days ago
  — which is exactly the state an archive leaves behind. For those 14 days the threshold is the
  full cliff, and R5 gives its notice AT the cliff rather than a fortnight ahead of it. Keep the
  clamp: without it a shrinking file derives a threshold ABOVE the cliff, and R5 would license a
  file that is already past the truncation point. The notice window returns of its own accord
  once 14 days of post-archive history exist, and the margin an archive buys is large enough that
  nothing needs to happen in between — re-print it with `wc -c docs/CHANGELOG.md` against the
  1,048,576 B cliff.
  ⚠ **This bullet claimed the gate in the present tense from 2026-08-23 (D-11) until 2026-08-30,
  and no such gate existed** — every `CHANGELOG` reference in `bin/`, `tools/` and `.github/` was
  the release guard's section-existence check. It exists now; the note stays because a decisions
  register that asserted a shipped gate for a week is the more useful thing to remember than the
  gate. The `doc-size-threshold` prior art this was adapted from lives outside this repository
  and **its content is not readable from here** — per the ⚠ at the top of this document, treat
  the name as provenance and the formula above, which is implemented and tested, as the rule.
  ⚑ **Measured 2026-08-30, and it is closer than the wording suggests:** the file went 1,182 B →
  150,881 B in six days (mean ≈ 25 KB/day, peak day 43.5 KB). At that mean the 1 MiB cliff is
  roughly **five weeks** out, not years — the size gate is a live concern, which is why it was
  built rather than withdrawn.
  ⚑ **Measured again 2026-09-18, on the day of the first archive:** `docs/CHANGELOG.md` was
  509,802 B and 92.8 % of it was released sections, which is what card#9813 moved out. Re-derive
  both with the per-section census — `LC_ALL=C awk '/^## /{if(n!="")printf "%s\t%d\n",n,b; n=$0;
  b=0} {b+=length($0)+1} END{printf "%s\t%d\n",n,b}' docs/CHANGELOG.md` — and the live total with
  `wc -c docs/CHANGELOG.md`; the figures above are the reading on that date, not a standing claim.
- **Archived releases — one file per tag, and why their only size check is a backstop.** The live
  `docs/CHANGELOG.md` holds `## [Unreleased]` and **exactly the latest released section**. Every
  older released section lives verbatim at `docs/changelog/<tag>.md`, one file per tag
  (`v0.2.0.md`, `v0.3.0.md`, `v0.4.0.md` at the first archive, card#9813) — named by the tag
  because `docs/VERSIONING.md` core rule 3 makes the tag the unit that owes an entry. Moving a
  section is a **verbatim** move: `cmp` the extracted section against the same section on the
  base, and extract with `tail -n +6` rather than an `awk` range, because `awk` re-emits a
  trailing newline and so cannot see a missing one (measured on this card — the `awk` form passed
  a file whose final newline had been stripped).
  ✅ **Archiving is release flow step 13**, not a periodic act — `docs/VERSIONING.md § Release
  flow` owns it, including why it lands on `dev` in its own tokenless docs PR rather than on the
  release branch.
  ⛔ **Enforced by `bin/release-pr-guard.py` R7** on the release PR that follows: its
  `docs/CHANGELOG.md` may carry at most TWO released sections — the one it mints and the previous
  latest — and the refusal names the `docs/changelog/<tag>.md` file each excess section belongs
  in. Off the release path R7 only warns, because a feature PR's author did not skip the step.
  Before card#9814 the omission surfaced only as R5's notice on some later PR by some other
  author.
  ⭐ **The archive files need no size gate of their own, and that is an invariant rather than an
  omission.**
  Every byte in `docs/changelog/<tag>.md` was part of `docs/CHANGELOG.md` at the release commit
  that produced it, where R5 held the whole file under the cliff — so one section plus a
  five-line header is necessarily under the cliff too, and the file never receives bytes again
  because a release **collects** entries rather than authoring them. The invariant rests on
  **released sections being immutable**, which this repo states here for the first time: a
  released section is as fixed as the tag that carries it, and editing one post hoc is the single
  way to push an archive file at the cliff. That residual has a mechanical backstop in R7's
  second clause (card#9814): a `docs/changelog/*.md` past R5's own contents-API cliff constant is
  refused on a release PR and warned on any other.
  ⭐ **Enumerate the changelog's readers by derivation, never from a remembered directory list:**
  `grep -rn -i changelog bin tools .github docs CLAUDE.md README.md fleet-reporter resources
  server --exclude-dir=vendor | grep -v '^docs/CHANGELOG.md:'`. The `-i` is load-bearing — the
  archive directory is lowercase and a case-sensitive sweep misses every reference to it.
- **Cite only the card the PR is about.** The same `card#N` token drives the changelog obligation
  *and* the board writeback (the mention-vs-closure defect). A card cited "for context" is a
  spurious changelog obligation and a wrongly-moved card at once. Nothing enforces this yet —
  it is discipline, stated here so it is at least written.
- `CLAUDE.md` (root) will carry the last-10-changes snapshot table per the operator's structure
  direction; format details wait on the fleet's structure decision rather than being guessed.

## 5. Deployment

- **Two instances, two owners (D-13).** A **sandbox** instance run by a dedicated Mezzanine
  agent (stood up after the P0 designs land — see the handoff below), where all development and
  the first live-floor demos happen; and a **prod** instance on the operator-provisioned
  separate host (D-08), deployed only via **`bin/deploy.sh`** — hand-deploys to prod are not a
  path.
- **`bin/deploy.sh` exists (card#7459) and has never run against a host.** ⚠ The kanban-board
  sample it was to be adopted from — kanban-solo's `kanban-board-deploy.sh @ ee7df9b9` —
  **was not reachable from this seat** (no such path on this host, and the repository holding it
  answers 404 to this credential), so the fleet's deploy scripts are *not* yet demonstrably one
  shape and no line of the sample was copied. What was adopted is the card's own handover enumeration of the
  sample's load-bearing properties: forward-only migrations (the store's DDL is
  non-transactional), the load-bearing cache-rebuild order, down-and-stay-down on failure for operator review,
  re-exec-after-checkout, and every "fails once then silently succeeds on a bare re-run" state made
  loud. **Two things are outstanding**: handover item 5 — take the adapted script to kanban-solo on a
  fresh thread once the P2 host exists — and the first real run, which is the only place the
  live-host leg (the installed crontab and a real daemon restart, the FPM pool's opcache posture,
  MariaDB, `/up` through the real proxy) is exercised at all.
- **One divergence from the sample's topology, ruled binding by handover item 1:** the deploy
  restarts the long-lived daemons *inside* the window — the set `bin/supervision.sh` lists — and no
  feed daemon: card#9287 re-pinned the feed to Server-Sent Events served by PHP-FPM, whose workers the
  deploy does not restart; they pick up a release's code through opcache revalidation (next bullet),
  and a stream already open when the code moves holds the previous release until something ends it,
  which is `mezzanine:feed-reload`'s job (`docs/design/FLEET-STATE.md § 2.1`). The sample's
  host runs a host-scoped shared daemon serving several tenants and is silent about restarting it;
  this host is single-tenant, so every long-lived PHP process on it holds *this* app's code, and
  copying that silence would leave every deploy serving stale code invisibly — daemons up, floor
  rendering, payloads one release old. The Reverb unit `bin/deploy.sh` used to derive from
  `BROADCAST_CONNECTION` is retired, with systemd (next bullet), and the key itself went on
  card#9300. **The stream is built (card#9300)**: the window runs `mezzanine:feed-reload`
  immediately before the opcache wait and then ends the streams that missed it (the stream bullet
  below), and § 8.3's host checks that need no credential — R1's ini half and R2's pool half — are
  deploy refusals, each written only after its value was measured on this host.
- **No root, no sudo, no systemd — on prod as on the sandbox (operator ruling 2026-09-13).** *"The
  web app should not need root access"*; asked whether that binds prod: *"yes. prod is set up the
  same way as sandbox"* — a Virtualmin sub-server account with no sudo, no lingering systemd user
  manager, and a per-domain PHP-FPM pool whose workers run as that account under a master that is
  root's. `bin/deploy.sh` refuses to run as root and has no escalation mode. What follows from that is
  argued at each step in the script:
  - **Supervision is the application user's crontab.** `bin/supervision.sh` is the one statement of
    what is supervised — the long-lived daemons of `docs/design/FLEET-STATE.md § 2.1`, plus the
    `schedule:run` entry that drives the scheduled commands of `server/routes/console.php` — and
    renders their entries: every minute under `flock -n` on a per-checkout lock (a no-op while the running copy holds it), and at
    `@reboot`. **Install it as the application user when the host is stood up: `bin/supervision.sh
    install`.** Each deploy then installs its own release's block inside the window — a crontab missing
    an entry or carrying another release's lines included, which the dry run names line by line — so a
    release that adds or drops a daemon brings its crontab with it; a crontab that install would refuse
    is refused by the deploy before anything is touched. **The lock files do not move between
    releases:** they are how the deploy finds the daemons that are running, and it refuses a release
    that would change their path. Install replaces only its own marked block, and refuses —
    writing nothing — a crontab it cannot read, or one that already runs a supervised command outside
    that block. **Moving a hand-staged crontab onto it** (the sandbox's case) has an order that never
    runs two copies of a daemon — remove the hand-staged lines, stop the daemons they started by their
    own lock files, then install — and `bin/supervision.sh`'s header (§ MOVING A HAND-STAGED CRONTAB)
    owns it, with the sandbox's command.
    `bin/deploy.selftest.sh` reds when the list and § 2.1's long-lived daemon rows disagree.
  - **A restart is a signal, and it is proven.** Inside the window the deploy sends SIGTERM to
    whatever holds any of the checkout's daemon lock files — whichever release's crontab started it: a
    daemon the new release dropped, and, on a re-run after a deploy that failed in the window, every
    daemon the previous release still has up — relaunches the command cron runs, and fails the window
    unless each of its locks is held, a settle later, only by processes that started after the restart
    (their start read from `/proc/<pid>/stat` in the kernel's clock ticks, against the restart's own start on the same clock; a holder whose start cannot be read fails it), and every other lock
    file is held by nothing. No daemon registers a signal handler, so a kill
    mid-pass is a crash — which § 2.1 already requires every process to survive; a daemon added later
    must keep that property, and `bin/deploy.sh § restart_daemons` says how to re-measure it. The fold's guarantee is § 6.5's (the cursor advance is in the
    projections' transaction; every projection is an idempotent upsert), and a SIGTERM'd client's
    open transaction was measured rolled back on MariaDB. ⚠ AT-D2-9's real `SIGKILL`-the-fold build
    is still not driven; its test says why.
  - **PHP-FPM is not reloaded — the account cannot reload it.** Workers read the new code through
    opcache's timestamp validation. Measured on the sandbox host with its own FPM binary and php.ini,
    across an in-place `git checkout`: the old code 0.1 s later, the new code 3.1 s later at PHP's
    defaults (`validate_timestamps=1`, `revalidate_freq=2`); with `validate_timestamps=0`, still the
    old code 8 s later. So the deploy reads the FPM SAPI's opcache settings, every pool running as
    the deploy user, and every `.user.ini` over the app's scripts — in the vhost's document root
    (`MEZZ_DOCROOT`, default `$HOME/public_html`, warned about by name when it does not exist) and in
    the release's `server/public/` — refuses timestamps off or `opcache.preload` set, and waits out the
    longest `revalidate_freq` after the last code write before `php artisan up` — the previous
    release's `server/public/.user.ini` counted, because FPM keeps a directory's `.user.ini` values for
    `user_ini.cache_ttl` after the file changes. A long-lived request
    already open when the code moves keeps the old code until it ends, which is
    `mezzanine:feed-reload`'s job and the drain's (the stream bullet below).
- **A refusal is made only before the window opens** (card#9629). Its exit 1 and its closing promise — *"Nothing was changed. The previous release is still serving."* — are phase A's. The script reads its phase before anything can refuse, from the two halves of the re-exec: the `--internal-post-checkout` argument and the window flag phase A exports. With both present, every stop it would have made as a refusal is the in-window failure instead (the marker, the *DOWN AND STAYS DOWN* banner, exit 2), and `refuse` itself makes that choice, so a refusal added later inherits it. That covers a `MEZZ_DEPLOY_ROOT` that stops resolving between `artisan down` and the re-exec, and a re-exec that finds no marker. A marker the in-window failure cannot append to is named as not written in the banner, which still prints. **The promise also waits for the marker to be gone**: while a previous deploy's failure marker is on disk the app may still be down from that deploy, so every refusal, A2's included, keeps exit 1 and closes instead with *"This run changed nothing"* and the marker's path, saying the previous release may not be serving.
- **What the deploy refuses on** — every one of them seen to fail before it was trusted: root,
  an unreviewed failure marker, a modified prod tree, `.env` (missing, unreadable by the deploy user, **opened and not readable to its end** (card#9610), **not read at all because no usable scratch file could be had for the loader's read diagnostic** (card#9933, card#9932), world-readable, non-production,
  `APP_DEBUG=true`, empty `APP_KEY`, a `DB_CONNECTION` other than `mysql`, a store on another host without `MYSQL_ATTR_SSL_CA`, a
  non-persistent `CACHE_STORE`, a key A5 reads written in a form other than plain `KEY=value`, a file Laravel's
  own parser does not read as the lines it is written in, a file carrying a NUL byte), the PHP floor, a commit not contained in `origin/main` (`--allow-unreleased` is the deliberate escape), a
  same-commit no-op (`--redeploy`), `trustProxies('*')`, a missing npm lockfile, **a host whose
  `bash`, `git` or `npm` is too old** (card#9616 — each by name, in phase A, before anything is
  touched; the detail is the bullet below this list), a migration that
  ALTERs `events` without stating its algorithm (`docs/design/FLEET-STATE.md § 6.9` rule 1 —
  *"the deploy checks it"*, and this is that check), a missing `crontab`, `flock`, `fuser`
  or `setsid`, a crontab the deployed release's own install would refuse (an unreadable one included), a
  release with no `bin/supervision.sh` or one that no longer defines what the deploy runs from it, a
  release that would move the daemons' lock files, a PHP-FPM whose opcache would not re-read changed files (timestamps
  off in the ini, a pool or a `.user.ini`; preload set; no pool running as the deploy user; no FPM
  binary; an FPM whose `-i` prints no FPM phpinfo, with FPM's own stderr printed beneath it), **a pool
  file or pool directory the FPM config includes that the deploy user cannot read**, named as `cannot
  read <path>` (card#9815) — the ordinary shape is a `pool.d` file at 640 root:root, and the fix is to
  let the deploy user read it — a missing `cgi-fcgi` or `timeout`, a malformed `MEZZ_FEED_DRAIN_CEILING_S`, and a host
  that cannot serve or drain the feed's stream (card#9300): no `MEZZ_STREAM_POOL`, or one naming no
  pool, another user's pool, a `request_terminate_timeout` other than 0, no `pm.status_path` or
  `pm.status_listen`, a status that does not answer over that listener for that pool; and on that
  pool `zlib.output_compression`, `output_handler` or `ignore_user_abort` set in the ini, the pool
  or a `.user.ini`. `output_buffering` is reported and **not** refused — measured, the handler's
  flush defeats this host's 4096. And **a fetch git could not complete**, and **a repository git could not
  open**, each named as itself (card#9646). Both used to end phase A with git's own status and no refusal at
  all: a fetch that failed exited 1 for a ref of this checkout it could not read and 128 for a remote it
  could not reach, and `git status` exited 128 on an unreadable `.git/index` — so the operator got either a
  code the exit table does not list, or the code that MEANS "refused, nothing was touched" with neither the
  `⛔ REFUSED` banner nor the `Nothing was changed` promise on screen to confirm it. **And a repository git
  cannot open is told apart from a checkout that is not there**: `rev-parse --git-dir` exits 128 for both,
  and asserting the second for every 128 sent an operator whose prod checkout had been restored from backup
  — `detected dubious ownership`, which git prints its own repair line for — looking for a checkout that was
  right there. git's own wording is the discriminator, git's message is printed, and an unrecognised wording
  gets the generic refusal rather than a false specific one. And **a `MEZZ_REMOTE` that is not the NAME of a
  remote of the checkout** (card#9832), refused at A3c before the first line that would print it. The variable
  is documented as a name, but `git fetch` takes a URL as readily as one and a URL can carry a credential, so
  `MEZZ_REMOTE=https://user:token@host/org/repo` is a configuration git accepts — and every later mention of
  it put that credential on the operator's screen and in the deploy log: measured on the tree before the gate,
  five times over in a single refused run, in A7's step line and in four lines of the fetch refusal. **git's own
  redaction is no backstop**, being per-transport and not the deploy's to rely on: measured, git 2.53.0, an
  `https://` URL is reported with the credential stripped and a `git://` one verbatim, and either message is on
  screen before the script sees it — which is why redaction is the weaker half and refusal is the fix. The test
  is **MEMBERSHIP in `git remote`, never a pattern match for `://` or `@`**: `backup@nas` and a bare `@` are
  legal remote names (measured, git 2.53.0 — a remote name is a refname component), so a pattern would refuse a
  host configured exactly right. **What membership does NOT close is stated at the size it was measured**
  (review round 2, which found the first wording overclaiming): no name `git remote add` will CREATE can be a
  URL — a refname may not contain `:`, and every URL form with a place for a credential carries one — but `git config` writes a
  section name straight into `.git/config` with no such check, so `git config
  'remote.https://user:secret@host/o/r.git.url' <url>` exits 0, `git remote` lists that URL as a NAME, and the
  membership test passes it (all measured, git 2.53.0). That is a configured remote of the checkout, and the
  honest claim is the narrow one. **A second test closes it** (card#9991, the operator's decision): after
  membership passes, a `MEZZ_REMOTE` whose name contains `:` is refused, since `git remote add` and `git remote
  rename` both refuse such a name (measured, git 2.53.0) and every URL form with a place for a credential carries
  one — the accepted cost is that a checkout which deliberately named a remote with a URL stops deploying until
  it renames it. **And the list the gate prints marks such a name rather than printing it**, by its position in
  `git remote`'s list and the same predicate, because before card#9991 that list was `git remote`'s output
  verbatim and the refusal for a value naming no remote printed the credential on such a checkout, under a
  headline saying the value is not printed. The refusal says how to rename the remote without printing its name; a credential belongs in
  `remote.<name>.url`, never in the name, and `git remote` itself still prints it. A multi-line
  `MEZZ_REMOTE` equal to two or more ADJACENT names joined by newlines is refused before the list test, since
  the test is applied to the value and the value is not a name — nothing secret passed that way, but A7 would
  have claimed the gate had established a name for a value that names none, and then echoed it. **The refusal
  does not echo the value**, which is the whole of its point — a refusal that quoted the rejected value to
  explain itself would emit the credential it exists to keep out of the log — so it names the VARIABLE and
  lists the remotes the checkout HAS, which are names (`git remote` with no options prints no
  `remote.<name>.url`), each name containing `:` marked rather than printed. The cost is paid knowingly:
  an operator who merely mistyped a NAME does not see the typo echoed back, and the list of names that would
  have worked is what makes it findable; echoing "only when the value looks safe" would be the same guess by
  another route. `git remote`'s own status is read, and a `git remote` that FAILED is refused as *"whether
  MEZZ_REMOTE names a remote is NOT established"* rather than as a value that names nothing. And **a `.env` that OPENED and could not be read
  to its end** (card#9610), which is the one an earlier round could not see: bash's `read` returns the same
  status at end-of-file and on a read error, so a file the kernel refused mid-read came back as an EMPTY one
  and the deploy refused on `APP_ENV is 'unset'` — a cause nothing established. bash's own DIAGNOSTIC is what
  tells the two apart (a read error prints, an end-of-file is silent, the same rule the git reads use), it is
  printed back before anything is decided, and nothing read partway is used. The one shape no reader can see
  is stated in `bin/deploy.sh` rather than assumed away: an I/O error the kernel reports AS an end-of-file.
  **And the file the loader never READ is a refusal of its own, under a headline of its own** (card#9933).
  The loader needs a scratch file for that diagnostic, and where no usable one can be had —
  `mktemp` making none, a file `mktemp` made that this shell could not open, or one it opened that a
  byte written into did not read back (card#9932) — it closes the
  descriptor and returns before the read runs — one flag whichever it was, because every caller asking
  whether a key's value is established acts on one fact: the file was not read. The REFUSAL used to
  be shared too, and it was the read's: the operator was told the open had succeeded and the read had
  stopped short on a file no byte of which had been read, and was sent to `dmesg` and the mount for a
  `$TMPDIR` this deploy could not write to — every sentence of it pointing away from the cause the run had
  established, which sat one line below in the same refusal. A5 now names the scratch file in the headline
  and says outright that the finding is about neither the file nor the disk it sits on. **Which SCRATCH
  step failed is read off a status rather than assumed**, because each sends an operator to a different
  place: `mktemp` failing is a `$TMPDIR` finding, a scratch file that was created and could not be
  OPENED is not — `mktemp` worked, and what to look at is how many files the deploy may have open — and
  one that was opened and could not be WRITTEN is the free space (`df`) of the filesystem behind
  `$TMPDIR`.
  **After the window there is no refusal to make**, because the new release is already serving — so a
  `server/.env` the smoke check cannot read leaves the deploy **UNVERIFIED and says which reason it is**:
  `APP_URL` in a form the script does not read, a `server/.env` that stopped being readable between phase A
  and the smoke check, a `server/.env` that was never READ because that phase's own scratch file failed, or
  an `APP_URL` the host genuinely does not set. Only the last of those is "unset", and reporting the others
  as unset is what card#9610 ended. **The scratch one is a warning of its own and not a fourth way of
  saying the file went bad** (card#9933): phase B is a re-exec, so it makes a scratch file of its own,
  after `php artisan up` has closed the window — and a deploy that finished, `✔ DEPLOYED`, exit 0, used
  to report that failure as a
  `server/.env` whose open or read had failed and which had stopped being readable, with bash's reason
  "above" where no such diagnostic can exist. It now names the scratch file, says the `.env` may be
  perfectly readable, and says outright that the release IS serving and it is the CHECK that was not made.
  It also says what the `--dry-run` remedy is worth here: that run reaches the same loader at A5 and names
  the cause, but only while the cause is still there, so a `$TMPDIR` that was missing, unwritable or out
  of inodes or out of space during the deploy and has been put right since leaves the warning as the
  only record. ⛔ **A `$TMPDIR` out of BLOCKS is not a `mktemp` failure, and it is refused as what it
  is** (card#9932): `mktemp` creates an EMPTY file, so a filesystem with no space left can still give it
  one — measured on a 100%-full tmpfs, where `mktemp` returned 0 and the `<>` open succeeded, and what
  failed was the first byte written. So the scratch space is PROVED before it is used — one probe,
  `scratch_writable`, writes a byte and reads it back — and a space that fails it is refused as created
  and not writable, with free BLOCKS (`df`) as the number to read. INODE exhaustion is the "full" that
  makes `mktemp` itself fail. The advice on every scratch-file message about a `mktemp` that FAILED names
  `df -i` now; it used to say *"check … that it is not full"*, which sends an operator to the one number
  that does not decide that failure. ⛔ **The DENIAL that goes with it — that a `df` at 100% is not on its own the finding —
  is made for a scratch FILE and not for a scratch DIRECTORY** — A13's is the one live directory — because what
  was measured is that an EMPTY FILE costs an inode and no block; a directory can cost a block as well on
  a filesystem that allocates one for it, which is unmeasured, so `scratch_dir`'s advice names both
  numbers rather than ruling either out (on a block-full tmpfs `mktemp -d` succeeded too, and the probe
  refuses it; a filesystem that spends a block on a directory is unmeasured). ⚠ **A full-by-blocks
  `$TMPDIR` used to mis-certify the `.env` loader** — with a SECOND, coincident fault: the read of `.env`
  genuinely failing, its diagnostic lost into the full scratch file, and an empty diagnostic read as end of
  file, so a failed read became a complete read of an empty file (card#9932 comment 6034). The loader does
  not use `_scratch` (it runs in both phases and in the mirror, and answers for its own failure), so it
  runs the same probe when it opens its scratch file and refuses at A5 — or warns in phase B — under the
  scratch headline. ⚠ **The probe runs once per process, when that file is opened, and the gap is named
  in `bin/deploy.sh` (§ env_read_err_open)**: a filesystem that fills AFTER a process's first load, while
  a read of `.env` genuinely fails, is still unseen. Probing per load would close it at the price of the
  invariant the loader's callers are written on — that only a process's first load can come back with the
  scratch kind — and would put a scratch failure behind the refusal that says the `.env` stopped being
  readable. **git's stderr is read back with its status read too** (card#9932): `git_ref_oid` and
  `git_commit_of` decide a failing status on what git printed, so a `cat` of that file that FAILED is
  refused as *"git's error output could not be read back"* — claiming neither an absent ref nor a failed
  read — where its empty output used to pass for git's silence. And **a read of the release
  itself that git could not complete**: every
  precondition that judges the target tree reads it out of the object database before the checkout, and a
  read that FAILED is refused by name (card#9608) — *"the release does not carry this path"* and *"git could
  not read it"* are different answers, only the first is a finding about the release, and a gate handed the
  second as an empty string certifies a file it never opened. **A path in that tree which is not a regular
  file** is refused the same way, on its MODE: `ls-tree` calls a symlink's type `blob` exactly as it does a
  file's, and a symlink's blob is the PATH IT POINTS AT, so a type check passed one through and handed A11
  the string `../app.real.php` to grep — the same positive statement about a file never opened, reached from
  the other side. A tree, a symlink, a submodule and any other mode are each refused by name. **The REF it
  is asked for, and the ANCESTRY that says the commit is released, are read under that same rule**
  (card#9611): a ref whose object the checkout cannot read is refused as that, not as *"does not resolve to
  a commit on origin"*, and an ancestry git could not compute is refused as that, not as *"is not contained
  in `origin/main`"* — `--allow-unreleased` waives the FINDING that a commit is unreleased and does not
  apply where the question was never answered. Both named a cause that had never been established, which
  costs an operator the debugging path rather than the deploy. **What is READ, at either site, is what the
  refusal is allowed to claim**: resolving a ref NAME reads the refs alone, but `--ref` is the operator's
  own string, so rev syntax and an abbreviated id walk into the object store after all — there a failed
  read comes back as *"there is no ref of that name"* and is told apart by git's own SILENCE, which an
  absence answers with. **That discriminator has measured limits, and the refusals name them instead of
  claiming more than was read**: a checkout whose PACK is unreadable answers SILENTLY for every candidate
  that needs the pack — an abbreviated id, `main~1`, `:/subject` — which is the shape a real host is in, so
  A7 tells an operator which of the two their `--ref` is and what resolves without the store being read at
  all; and a REF FILE at mode 000 answers silently too, on a store where every object reads, which nothing
  here can see — not reachable today only because the fetch refuses on that ref first (card#9646), and
  written down in `bin/deploy.sh` beside the premise it falsifies rather than left as a premise. **A status that is
  neither 0 nor 1 is split by that same silence**: git exits 128 without printing anything for `@{…}` reflog
  syntax on a completely healthy store — `--ref HEAD@{1}` does it on any host — so that refusal states the
  status, claims no failed read, and says what to deploy from instead. **A LOUD answer is named as the
  failed read it is, unless git's own message says otherwise**: a peel to a type the object is not is
  loud on a store where every object reads — `--ref 'main^{blob}'` at status 1, an annotated tag over a
  TREE at 128, the same wording at both — so one function reads that wording and refuses it as what it
  is, at both of the sites that can meet it, rather than each site re-deriving a rule out of the status.
  And a `origin/main` that is **not there at all** is an ANSWER rather than a read that failed — nothing
  is released, so neither is this commit — so `--allow-unreleased` applies to it exactly as to any other
  unreleased commit, and where the graph truly could not be read the refusal names the repair, because
  the in-window recovery deploy meets it too. **The repair it names works inside the deploy root's own
  `.git`, and it is one that actually repairs**: `fsck` names the object and says whether it is
  unreadable or gone, `chmod` restores an unreadable one in place, a GONE one is replaced by swapping
  `.git` alone out of a `git clone --no-checkout` then `checkout --force`, and
  `repack -a -d` confirms — it refuses outright if anything reachable cannot be read. It says outright that
  `git fetch` CANNOT bring that object back (fetch asks the remote only for the tips of its refs that this
  checkout lacks, so whether this checkout's refs already claim the commit or no ref names it at all, the
  remote is never asked for the objects behind it — measured, git 2.53.0: exit 0 and nothing transferred with
  the object unreadable, exit 0 and the object still gone with it deleted; git 2.56.0 refuses that fetch
  outright, exit 128, when the object is one it reads while negotiating — card#12477), and it says outright not to
  re-clone the deploy root: `server/.env` is created on the host and is in no commit, so its `APP_KEY` and
  `DB_PASSWORD` exist nowhere else, and a fresh clone would take `server/storage/` and the `.deploy-failed`
  marker — the logs and the marker the failure banner sends the operator to — with it. And **a release
  with no `server/bootstrap/app.php`**: `server/artisan` requires that file, so every artisan command of such
  a release fails — the first of them `php artisan optimize:clear`, inside the maintenance window, with the
  app down — which is the same reading the PHP floor and a missing `bin/supervision.sh` already get. And
  **a scratch file or directory phase A could not create** (card#9816) — whatever the reason `mktemp`
  gives, measured with a `TMPDIR` that is not there — refused as itself, with `mktemp`'s own error
  above the refusal naming the path it tried. A13's work directory used to end phase A with
  `mktemp`'s status 1 and no refusal at all, and `git_ref_oid`'s and `git_commit_of`'s stderr files,
  made while `--ref` is resolved, sit inside calls where `set -e` does not apply, so a failed
  `mktemp` there carried on with an empty path and refused on a cause nothing established: *"does not
  resolve to a commit on origin"* for a ref that is there, and a failed git read for a tag git never got to
  peel. A scratch file `mktemp` DID make is proved writable before it is used, for the reason above
  (card#9932). The `.env` loader's own scratch file is the one exception: it runs in both phases and in the
  mirror, so it answers for that failure itself, refusing at A5 — under a headline naming the scratch
  file, not the read that failure prevented (card#9610, card#9933). It warns,
  rather than refusing, where the doc's own reading is that the state is
  fail-safe: no `trustProxies()` at all, and keys the release's `.env.example` names that the
  host's `.env` does not set. It also warns, naming it, when the document root it reads a `.user.ini`
  from does not exist, and when the release carries no `server/.env.example` for the check that reads
  it — each a gap it says out loud rather than a state it calls safe.
- **The host's own tool VERSIONS are refused by name, before anything is touched** (card#9616), which
  until that card was true of PHP alone: A1 asked of every other binary in its list only whether it was
  PRESENT.
  - **bash.** `BASH_FLOOR` at the top of `bin/deploy.sh` is the one home of the number, and the value is
    **measured, not read off the constructs**. A scan for version-gated syntax finds `mapfile` (4.0) and
    `exec {fd}<` (4.1) and stops a whole minor short, because the binding construct is not syntax:
    `"${a[@]}"` over an EMPTY array under `set -u` is an `unbound variable` death on every bash before
    4.4 — and `"${a[*]}"` equally, while `"${!a[@]}"` is safe on both, all three measured. **Which of a
    file's array expansions can ever BE empty is a whole-program property, not a syntactic one**, which
    is the second reason a scan cannot answer the question — and the reason no list of the sites is
    written down here. Two hand audits of exactly that population were wrong in opposite directions:
    the first called three guarded sites hazards and missed `checkout_lock_holders`; the second added
    `env_lines_load`'s `ENV_LINES`, which measurement then removed (the split is `<<<`, which appends a
    terminator, so even a zero-byte `.env` is one empty line and the array is never `()` on a path the
    loops reach). **The mechanical check is the pair of CI runs, not an enumeration.** Measured, on bash
    built from the GNU release tarballs: at 4.4 the self-test passes in full; at 4.3 it fails on two
    independent sites — A7's *"does not resolve to a commit"* refusal DYING on `"${ref_note[@]}"` (exit 1
    with no `⛔ REFUSED` banner and no *"Nothing was changed"* promise, which is the exit code that MEANS
    "refused, nothing was touched" reached by a death), and a FIRST deploy, where
    `checkout_lock_holders` expands an empty array because no daemon lock file exists yet. That second
    one does not stop the deploy — the expansion is inside a `$( )`, so the subshell dies and the parent
    reads an empty answer — so no assertion about the deploy's verdict can see it, and the self-test
    carries a `no_shell_death` tripwire that can. `.github/workflows/deploy-selftest.yml`'s `bash-floor`
    job re-runs the pair on every PR — the floor must pass, **and the minor below it must fail, with its
    own `N assertions, M FAILED` summary line rather than merely a non-zero exit** — so the number stays
    a measurement and cannot quietly become a claim. Both the SERVING copy (A1) and the copy the RELEASE
    ships (A6b) are held to a floor: after `artisan down` the deploy re-execs the target's
    `bin/deploy.sh`, which never runs A1, so a release that RAISES the floor would meet it inside the
    window with the app down. A release predating the card declares none, and that is said out loud and
    is not a refusal — refusing it would make every rollback undeployable for want of a line it could
    not have carried. **And every bash the deploy starts is the interpreter the gates measured**: the
    re-exec hands over `$BASH`, this process's own shell, instead of going through the target's
    `#!/usr/bin/env bash`, and A13 reads the release's `bin/supervision.sh` under `$BASH` rather than a
    bare `bash -c`. So `somebash bin/deploy.sh` on a host whose PATH `bash` is older no longer passes
    both gates and then dies in the window on a shell neither of them read — and A13 no longer reports
    *"the crontab block of `bin/supervision.sh` at &lt;sha&gt; could not be installed here"*, a statement
    about the RELEASE, when what failed was this host's PATH `bash`. **That is asserted, not argued**:
    the self-test starts one deploy through an explicit interpreter and, with a recording pass-through
    standing in for PATH's `bash`, requires that neither the window nor A13 appears in its log —
    reverting either hand-over reds exactly that case. The ordinary cases cannot see the difference,
    because they start the deploy through its shebang, where the two interpreters are one process.
  - **git.** Every read of the release out of the object database passes its path as `:(literal)<path>`,
    so a git that does not know pathspec magic fails or mis-answers all of them — and the first arrives
    as *"git could not read server/composer.json"*, a statement about the release that is not the cause.
    A3b PROBES it instead of parsing `git --version`, which a distro backport makes wrong in both
    directions: first `git ls-tree HEAD -- VERSION` on this checkout, which establishes that git can list
    a tree at all, then the same read with the magic, which must print exactly `VERSION`. **The output is
    what is required, not the status** — a magic-less git can also exit 0 having listed nothing, taking
    the whole string for a literal path, and that is indistinguishable downstream from a release that
    does not carry the file.
  - **npm.** A12 reads the `lockfileVersion` out of the TARGET tree's `server/package-lock.json` and
    refuses an `npm --version` below what it implies — an EMPTY lockfile being refused as that rather
    than as a version the gate cannot map, since the remediation differs — 3 needs npm 7, from npm's own documentation,
    which is quoted at the gate and marked **documented, not measured**; 1 and 2 state no floor and none
    is invented for them, and any other version is refused rather than guessed at. Read from the target
    because the release that MOVES to a newer lockfile format is exactly the one the serving checkout's
    lockfile says nothing about. `npm ci` runs inside the window, so the refusal is that failure moved to
    before anything is touched.
  - **And the COMPARISON every one of those gates makes refuses operands it cannot read** (card#9984),
    which until that card it answered instead. `ver_ge` fell through to zeros: an operand that is not a
    version left every field 0, 0 is neither greater nor less than 0 at any field, and the answer
    was *"at least"*. No call site is under `set -e` — each is left of a `||` or inside
    an `if` — so nothing died, and A1 certified a `BASH_FLOOR` it had not read while the deploy carried
    on with no bash floor enforced at any point. **A comparison that could not be performed is not a
    comparison that passed**, and there is no third return value a caller could read, so it does not
    return at all: it refuses by name, the way A1c already refuses an `npm --version` that is not a
    version. **The predicate is therefore not total** — a caller wanting a stricter reading
    establishes its operand first, as A1c, A6 and A6b each already do, and as A1 now does.
    It also no longer splits its operands with a here-string, which is a temporary file on every bash
    below 5.1 and therefore on a supported host: a read that failed there reached the same
    fall-through with no bad input at all. ⚠ **What makes that read fail is narrower than it looks and
    is recorded at the function** — bash validates `$TMPDIR` and falls back to `/tmp`, `/var/tmp`,
    `/usr/tmp` and `.`, measured on 4.4 — so no fixture here can produce it without root, and what the
    self-test pins is the property rather than one host condition that reached it.
  - **And what a BASH_FLOOR IS is now ONE test, wherever it is read** (card#9984 round 2), because the
    bullet above closed only half of the asymmetry it claimed. A6b has always refused a non-version
    floor in the TARGET release; A1 handed this copy's own straight to `ver_ge`, whose leading-digit
    check is the right test for a predicate A6 gives three-field PHP versions and A12 a bare `7`,
    and far too loose for a bash floor. Measured with A1's `bash_floor_is_version` guard
    deleted, host bash 4.0, and the floor line mistyped as `4,4`, `4.x`, `4-4`, `4x`, `4` or
    `"4 4"`: each begins with a digit, so the
    comparison RAN, truncated at the first non-digit, read the floor as 4.0 and answered MET — bash
    4.0 deploying past a floor of 4.4. **A floor read as far as it parses and then passed is the
    same defect as one never read at all**, and the mistyped separator is the likelier typo.
    **`bash_floor_is_version` states what a floor is, once** — `<digits>.<digits>`, exactly two
    fields — and A1, A6b and the `bash-floor` job's floor step each hold their own copy of the
    declaration to it, so no two of them can disagree about what a floor is.
    ⚠ **A1c had a FOURTH copy of that glob** — the host `npm --version` — which the first pass at
    this consolidation missed: `9.x.5` passed it and A12 compared it as 9.0.5. It does NOT take
    `bash_floor_is_version`, because a floor and a host version are not the same shape: an npm may
    legitimately print a prerelease suffix, which `ver_ge` truncates on purpose. So there are
    **a named predicate for each, and no EXECUTABLE copy of that glob left** — check it
    rather than trusting this sentence:
    `grep -n '\[0-9\]\*\.\[0-9\]\*' bin/deploy.sh | grep -v ':[[:space:]]*#'`
    should print nothing, the remaining hits being comments that name the glob they
    replaced. `bash_floor_is_version` is for a declaration,
    and **`ver_is_comparable`** for a version a tool reported — two or more fields, each
    beginning with a digit. Among the three fields `ver_ge` actually reads, that is exactly the
    condition under which it reads each as written instead of substituting 0; beyond them the
    predicate is deliberately STRICTER than the comparison needs, which the function's own
    header argues for rather than leaving as an accident (a fourth non-numeric field is never
    read, so it could not have been misread — it is refused so the rule stays one sentence, and
    so nothing couples this predicate to `ver_ge`'s field depth). A6 keeps neither: it is handed
    `${HOST_PHP_VERSION:-0}`, whose `0` sentinel means *php could not be read* and which
    `ver_ge` already refuses to compare.
    The floor predicate is STRICTER than the `[0-9]*.[0-9]*` glob it replaces in A6b, which
    also admitted `4.4x` and `4.x.5`; the second
    is the one that mattered, since a release declaring it was enforced as the floor 4.0.5 — a
    floor nobody wrote — rather than refused, and which way that substitution errs is unknowable,
    exactly as with a PHP constraint A6 cannot evaluate. **Tightening it strands no release**:
    every published tag was read and none declares a `BASH_FLOOR`, so the stricter predicate
    rejects nothing that is out there. They do not all reach that conclusion by the same route,
    though — the tags that CARRY `bin/deploy.sh` take A6b's survivable predates-card#9616 path,
    while the earliest carry no `bin/deploy.sh` at all and A6b refuses those at its `git_read_at`
    branch, as it already did before this card. Which tag is in which group is
    `git cat-file -e <tag>:bin/deploy.sh`, not a list written here.
    Auditing that table for siblings found the one member of the class that was still a DEATH:
    with the `BASH_FLOOR=` line DELETED from a serving copy, the first expansion of it died under
    `set -u` — `BASH_FLOOR: unbound variable`, exit 1, no `⛔` banner and no *"Nothing was
    changed"* promise, which is the code the exit table reserves for *refused, nothing was
    touched*, reached by a death. It is answered now, as itself, and so is a blank declaration;
    the remedy for both is the same line, so they share one refusal. **This is deliberately not
    symmetric with A6b**, where a release declaring no floor is the survivable
    predates-card#9616 path: that release could not have declared one, whereas this copy's
    missing line was edited out.
    ⚠ `BASH_FLOOR=4 4` unquoted is not a floor any gate ever sees: it is an assignment followed by
    the command `4`, so that copy dies at 127 with no banner before `main` is reached. Quoted, it
    is a declaration, and it is refused as one.
- **The `.env` refusals above rest on a MIRROR, and the mirror's agreement with what it mirrors is a
  standing CI property** (card#9591). A5 cannot ask PHP what `server/.env` means — at phase A the config
  cache is stale by construction and the host may have no working app — so `bin/deploy.sh` re-implements
  in bash the part of vlucas/phpdotenv that decides where a line ENDS, whether a line is a SETTING and
  what the app then RECEIVES for it. Each of those is a claim about somebody else's code, and card#9561
  round 4 is the cost of a false one: a lone `\r` made one `.env` two lines to Dotenv and one to the
  reader that decides, so Laravel went to a remote store in plaintext while A5 read `DB_HOST` as unset
  and exempted the store from TLS. **`bin/env-mirror-diff.sh`** holds the two against each other on every
  PR, in the `deploy-selftest` lane: two differentials — the scan against `Dotenv\Parser\Parser`, and A5's
  store verdict against where `server/config/database.php` and `MySqlConnector::getDsn()` actually send
  the app — over a population whose axes it DERIVES per run from BOTH sides and holds against each other:
  the line terminators out of the parser's own split regex AND out of `env_lines_load`'s own normalisation
  statements, and the keys out of the three idioms that read one from `.env` (`env_read VAR KEY`, a
  literal-key `env_get KEY`, and `server/.env.example`'s key list that A10b reads through `env_get`) held
  against a floor derived from A5's own refusal text. A mutant of `bin/deploy.sh` per differential must red
  it, and each of those two derivations carries a mutant of its own. **What a green run there does NOT
  prove is written in that script's own header** — the floor reaches only the refused keys no other leg
  covers, and the `.env.example` leg is a second typing of A10b's key grep — with the measurements on
  card#9591, which records both as won't-do rather than as gaps nobody has looked at. So a
  phpdotenv upgrade that moves the parser out from under the mirror is a red on a PR rather than a
  discovery inside a maintenance window.
- **The feed's stream needs three things from the host, and one check after a deploy that only an
  operator can run** (card#9300; `docs/design/FLEET-STATE.md § 8.3` R1 and R2 own the requirements
  and their measurements — this bullet is the runbook, not a second copy of them).
  - **A dedicated PHP-FPM pool for `GET /api/fleet/stream`**, running as the application user (so the
    deploy can end a stream without root), with `request_terminate_timeout = 0`, a `pm.status_path`,
    a `pm.status_listen` (a status listener the pool's pinned workers cannot block — measured: without
    it the deploy's status read queued behind the streams until it timed out), and a `pm.max_children`
    sized in open browser tabs, not browsers. Name the pool to the deploy with
    `MEZZ_STREAM_POOL=<pool name>` (`mezz-stream` below). The pool and the vhost lines below are root acts (Virtualmin); the
    deploy refuses a host without the pool, and says which part is missing. ⚠ **The first deploy of the
    release that introduced this check does not refuse — it warns, in the window**: its preconditions ran
    in the previous release's copy of the script, which never asked, and staying down over a pool nobody
    was asked for would be the worse outcome. Its streams are then not drained, and the deploy after it
    refuses until the pool exists.

    Append the pool to the site's existing pool file (`/etc/php/8.5/fpm/pool.d/<site id>.conf`, after
    that file's own `[<site id>]` pool), then reload PHP-FPM with `systemctl reload php8.5-fpm`. The
    sandbox host has run this pool since 2026-09-13:

    ```ini
    [mezz-stream]
    user = mezzanine
    group = mezzanine
    listen = /run/php/mezz-stream.sock
    listen.owner = mezzanine
    listen.group = mezzanine
    listen.mode = 0660
    pm = dynamic
    pm.max_children = 8
    pm.start_servers = 2
    pm.min_spare_servers = 1
    pm.max_spare_servers = 3
    pm.status_path = /stream-status
    pm.status_listen = /run/php/mezz-stream-status.sock
    request_terminate_timeout = 0
    php_value[upload_tmp_dir] = /home/mezzanine/tmp
    php_value[session.save_path] = /home/mezzanine/tmp
    php_value[error_log] = /home/mezzanine/logs/php_log
    php_value[log_errors] = On
    ```

    Substitute the application user and its home for `mezzanine` on another host.
  - **The vhost routes `/api/fleet/stream`, and nothing else, to that pool, with `flushpackets=on`.** Add
    these lines to **both** `<VirtualHost>` blocks Virtualmin writes (`*:80` and `*:443`) in
    `/etc/apache2/sites-available/<domain>.conf`, directly above the block's existing
    `<FilesMatch \.php$>` / `SetHandler proxy:unix:…|fcgi://127.0.0.1` section and below any
    `RewriteCond`/`RewriteRule` pair, then `apache2ctl -t && systemctl reload apache2`:

    ```apache
    <Proxy "unix:/run/php/mezz-stream.sock|fcgi://mezz-stream">
        ProxySet flushpackets=on
    </Proxy>
    ProxyPassMatch "^/api/fleet/stream$" "unix:/run/php/mezz-stream.sock|fcgi://mezz-stream/home/mezzanine/public_html/index.php"
    ```

    The path after `fcgi://mezz-stream` is the vhost's `DocumentRoot` followed by `/index.php`. Leave the
    `SetHandler` line exactly as Virtualmin wrote it. These are the lines the sandbox host has run since
    2026-09-14.
    - ⛔ **The name after `fcgi://` is `mezz-stream`, never `fcgi://127.0.0.1`.** Virtualmin's `SetHandler`
      already uses `fcgi://127.0.0.1`, and Apache reuses a worker by that name, so a stream worker named
      the same sends every PHP request on the site to the stream pool. The site still answers, so nothing
      looks broken: ordinary requests compete with open streams for the stream pool's workers, and the
      deploy's stream drain signals workers that are serving them. Measured 2026-09-13 on this host's
      Apache 2.4.66, with a throwaway non-root Apache in front of both live pools: with the shared name, 20
      of 20 ordinary PHP requests landed on the stream pool; with `fcgi://mezz-stream`, none did, and the
      stream route still reached its pool. The live host reproduced it after its first reload and passed
      after the rename.
    - ⛔ **`flushpackets=on` is what lets a browser see the stream.** Without it every browser renders
      *feed down — polling* against a healthy fleet (FLOOR.md § 9 F19): measured on a throwaway Apache
      with this host's vhost shape as Virtualmin writes it, `mod_proxy_fcgi` held the whole response,
      headers included, until the request ended.
    - **No compression filter on `text/event-stream`.** This host's `mods-enabled/deflate.conf`
      does not list it; do not add it.
    - **After the reload, check the routing on the host as the application user.** Read the stream pool's
      `accepted conn`, request an ordinary page a few times, and read it again. It must not move while no browser tab has the floor open, since an open tab
      reconnects to the stream on its own. Then request `/api/fleet/stream` (an unauthenticated `401` is fine); it must move.

      ```
      SCRIPT_NAME=/stream-status SCRIPT_FILENAME=/stream-status REQUEST_METHOD=GET QUERY_STRING= \
        cgi-fcgi -bind -connect /run/php/mezz-stream-status.sock | grep 'accepted conn'
      ```

      The deploy cannot see the vhost. This check proves the routing, and the wire check below proves
      the flushing.
  - **A finite client-send timeout on the proxy** (Apache `Timeout`; this host's `apache2.conf` sets 300),
    so a frozen client's worker comes back (R2's teardown clause). The heartbeat keeps a healthy stream
    writing every 15 s.
  - **After any deploy that changed the stream path, the proxy or the stream pool — and once when the host
    is stood up — run the R1 wire check as an operator.** Sign in to the site in a browser (MFA
    included), copy the session cookie's `name=value` from the browser's developer tools into a file
    holding the single line `Cookie: <name>=<value>`, `chmod 600` it — it is a live session: never paste
    it on a command line, where it lands in `ps` and in shell history — and run from a checkout:

    ```
    bin/feed-stream-check.sh https://<origin> <cookie-header-file>
    ```

    It listens 50 s and asserts on timing — the on-connect `fleet.health` within 2 s, no heartbeat gap over
    20 s, no `Content-Encoding` — and exits 0 on PASS, 1 naming each failure. A FAIL that says *not even the
    response headers arrived* is the missing `flushpackets`; *Content-Encoding* is a compression filter; a
    `401`/`403` is the cookie. Delete the cookie file afterwards. The script's header records the
    PASS/FAIL/FAIL/PASS run it was seen to give against a deliberately broken proxy before it was
    trusted. It needs `mezzanine:feed-heartbeat` running on the host, as every deploy leaves it.
  - **What a deploy does to open streams, for the operator reading its log**: `mezzanine:feed-reload`
    writes `fleet.reload`; every stream that is draining delivers it and ends with
    `feed.close{reason:"reload"}`, and its browser reconnects on its own once the window closes. The
    deploy then waits up to `MEZZ_FEED_DRAIN_CEILING_S` (30 s) for the streams the previous release opened
    to finish, and SIGTERMs the rest — the log names their pids and the closing banner's `streams :` line
    says what happened. A stream it could not end is a warning, never a failed deploy.
- **The handoff milestone:** when D1–D3 are merged, the project moves to its own agent seat
  (sandbox owner + implementer); aimla-pm drops to coordinator (reviews, cross-project routing,
  this plan's upkeep). The new seat inherits this plan as its orientation — which is a reason
  this document stays current rather than aspirational.
- **Trusted proxies must be set to the actual reverse proxy at first deploy, and never to `*`.**
  D1 § 12.3's failed-authentication limit is keyed on the **source IP**, and Laravel resolves that
  from `X-Forwarded-For` only for proxies it trusts. The app currently trusts none, which is
  correct for an unproxied host and fails safe either way: behind an untrusted proxy every request
  appears to come from the proxy and the limit is merely coarse, whereas `trustProxies('*')` would
  let any client forge the header and defeat the key entirely — the limit would then be a
  decoration, which is the one thing § 12.3 says it must not be. Coarse has a cost on the sign-in
  page: the `login` limiter's per-source bound becomes one budget shared by everybody signing in
  through the proxy, so one client spending it locks the rest out of signing
  in until the minute passes. The application is not
  yet installed on the prod host (D-08), so the value cannot be set now; setting it is part of that install.
  `bin/deploy.sh` enforces the half that is enforceable: it **refuses** a target tree carrying
  `trustProxies('*')` and **warns** when none is configured — this paragraph's own reading of the
  two states, not a stricter one.
- **`APP_URL` is the site's public address, scheme included, and every absolute URL is built on it**
  (card#12881). `AppServiceProvider::pinUrlOrigin` pins Laravel's URL generator to it, so `route()`,
  `url()`, `asset()`, redirects and the two-factor reset mail's link never take their host or scheme
  from the request — a web server that forwards a Host it does not serve can no longer get a reset link
  mailed on the forger's host. Two consequences for a host: a browser that reaches the site at another
  address (an IP, a second name) follows its links, forms and redirects onto `APP_URL`'s, and **the application refuses to start —
  every request and every `artisan` command — when `APP_URL` is not an `http://` or `https://` address
  with a host**. The rule is one class, `App\Support\AppUrl`, and `bin/deploy.sh` runs the release's
  own copy of it over the host's `APP_URL` at A10c, **before** the maintenance window (card#12936): a
  value the release would not boot on — no scheme, another scheme, no host, empty, `null` — refuses the
  deploy with nothing touched, where it used to take the site down and leave it down until `.env` was
  fixed. The deploy prints `APP_URL` only as its origin, `scheme://host[:port]`, and hands the smoke
  check's `curl` the URL on stdin, because the value can carry a credential. A release cut before that
  class existed is not checked, and the deploy warns that it was not. **The deploy that ships A10c is
  not protected by it**: phase A runs from the serving checkout's `bin/deploy.sh`, so the check first
  applies on the deploy after that one. An `APP_URL` line that is absent altogether takes Laravel's
  default, `http://localhost`, which starts and builds every link on `localhost` — the smoke step's
  *"APP_URL is unset"* warning is what names that state.
- **A deployed host installs with `composer install --no-dev`, and that is a security obligation
  rather than a size one.** `database/factories/` and `database/seeders/` are in composer's
  **`autoload-dev`** block (card#9070's review round moved them), so on a `--no-dev` install
  `Database\Factories\UserFactory` and every seeder are not loadable at all. Install *with* dev
  dependencies and they are loadable again: the two halves are one obligation. ⚠ **This is now
  defence in depth rather than the whole defence**, and the change is card#9070's second review
  round: the factory used to hash the literal `password`, and it now mints a random value per run
  (`UserFactory::password()`), so there is no known credential left for a dev-dependency install to
  expose. The obligation stays because it is the cheaper of the two guarantees to lose — nothing
  reds if a host never honours the flag. **`bin/deploy.sh` now honours it** (card#7459 — it
  installs with `composer install --no-dev --optimize-autoloader --no-interaction --prefer-dist`),
  and it is the only thing that does, which is the same reason D-13 makes the script the only path
  to prod: a hand-deploy loses the guarantee silently. Verified rather than reasoned: a real `--no-dev` install
  from this lockfile resolves `App\Admin\UserProvisioning` and does **not** resolve
  `Database\Factories\UserFactory`. `server/tests/Feature/Admin/ProductionAutoloadTest` holds the
  repo's half — the namespaces stay dev-only, and nothing under a production autoload root mints a
  credential from a literal.
- **A deployed host sets `CACHE_STORE` to a store that PERSISTS between requests — `.env.example`
  ships `database` — and a store that does not survive the request is a security regression rather than a
  tuning choice: the `array` driver, and the discard store Laravel selects for ANY value it resolves to
  null, whatever that line spells.**
  The login path's non-enumerability depends on it: `server/app/Auth/ActiveUserProvider` pays for
  its dummy bcrypt **once per deployment** by keeping it in the cache, so an unknown address and a
  known one with a wrong password cost the same hashing work. On a store that does not survive the
  request, every miss mints that hash again — two bcrypts against one — and the timing difference
  between "no such account" and "wrong password" comes back as a user-enumeration oracle, on an
  endpoint one source may probe across any number of addresses up to the `login` limiter's
  per-source bound (`server/app/Providers/FortifyServiceProvider`). The class's own docblock names
  this as the one configuration that reintroduces the oracle; this bullet is where an operator standing a host up reads it, because a
  comment in `app/` is not a deployment obligation. The property itself is held by
  `server/tests/Feature/Admin/AuthSecretsNeverSurfaceTest::test_a_miss_and_a_hit_cost_the_same_total_hashing_work`
  and by `::test_the_dummy_hash_survives_the_request_that_minted_it` — the second is the arm that
  reds when the value stops outliving a request, which is exactly what a non-persistent store does
  to it.
- **A production host's session cookie is Secure by default, with no `.env` key to set.**
  `server/config/session.php` resolves `session.secure` to `true` when `APP_ENV` is `production` (or
  unset, which `config/app.php` also reads as production), and `SESSION_SECURE_COOKIE` overrides it
  either way. Laravel's own default is null, and on null Symfony's `Response::prepare()` sets the flag
  only when PHP itself sees the request as HTTPS. Behind a TLS-terminating proxy the app does not
  trust (the state the trusted-proxies bullet above describes until the host is stood up), or on any
  request that reaches PHP over plain HTTP, a null default sends the session cookie without the flag,
  and a browser then returns it over plaintext. Outside production the null default is kept, so a local
  checkout on `http://localhost:8000` still signs in. A production host served only over plain HTTP
  sets `SESSION_SECURE_COOKIE=false`, and its browsers then send the session over plaintext; on a host
  where Apache serves the app directly, the next bullet's redirect sends every such request to HTTPS.
  `server/tests/Feature/Admin/SessionCookieSecureDefaultTest` holds the default, the override and
  the resulting cookie on a plain-HTTP request.
- **The vhost's document root is a symlink to the checkout's `server/public`, so the `.htaccess` Apache
  reads is the tracked one** (card#9559). On the Virtualmin layout, `~/public_html` → `<checkout>/server/public`
  as one symlink; a host-specific edit to the served `.htaccess` is an edit to the checkout, which the
  deploy refuses as a modified tree. `server/public/.htaccess` redirects plain HTTP to HTTPS, on the
  requested host name, when Apache terminates TLS itself: a request carrying `X-Forwarded-Proto` passes
  through unredirected, so behind a proxy the proxy owns the scheme and the rule cannot loop. Requests
  under `/.well-known/acme-challenge/` are served over plain HTTP, so Let's Encrypt's HTTP-01 challenge
  issues a first certificate on a fresh host before HTTPS exists. Virtualmin writes those challenge
  files through the symlink into `server/public/.well-known/`, which `server/.gitignore` ignores, so a
  certificate renewal leaves the tree clean for the next deploy. A direct-Apache host therefore has its
  certificate before it serves the app.
- **A deployed host that wants the two-factor reset sets `MAIL_MAILER` to a real transport and
  PROVES it, and a host that does not sets nothing and the path stays closed** (card#9077). The
  operator ruled that a locked-out user may reset their second factor by email; the code path is
  built and `App\Auth\TwoFactorReset::isAvailable()` REFUSES to mint a code when the resolved
  mailer's transport is `log` or `array`. That refusal is not conservatism about delivery: under
  `log`, `Illuminate\Mail\Transport\LogTransport` writes the whole rendered message — the reset code
  included — into `storage/logs/`, so a host on the default configuration would be minting live
  credentials into a log file. ⛔ **Configured is not working**, and the difference is what gets
  discovered at 3am: `php artisan mezzanine:mail:preflight --to=…` is the command that exercises the
  boundary, and standing a host up should include running it. ⚠ **The security consequence is
  stated rather than buried:** an emailed reset downgrades two-factor authentication to mailbox
  possession for the second factor — anyone who controls the account's mailbox can strip it (they
  still need the password to sign in). That is inherent to the mechanism and was accepted
  knowingly; it is why the destination is read from the user row and is never a request parameter,
  and it is why an install that does not want the property simply leaves `MAIL_MAILER` alone.
- Plan-side obligations, host-agnostic: Laravel behind the web server, the feed served as SSE by
  PHP-FPM (card#9287), from
  `server/` (D-16); `.env` copied from `server/.env.example` and filled in on the host, with
  `php artisan key:generate` run there — the example ships an empty `APP_KEY` and no
  credential; **`php artisan mezzanine:user:create` run there too, because nothing else creates a
  user account and a host without one cannot be signed into at all** (card#9070; `README.md`
  owns the command's options and the lockout-recovery case, and is the surface an operator
  deploying reads); seat-token store with 0600 posture; the same release≠deploy rule as
  `docs/VERSIONING.md` — a release states which of the **two deploy targets** (server app;
  per-seat reporter) it touches, and prod only ever moves by `bin/deploy.sh`.
- **Reporter rollout order:** aimla's four seats first (all on one box — cheap), then the
  operator-named Windows seat as the P1 validation gate, then other installs as they opt in.
- **The first-release preconditions are all SPENT** — `v0.1.0` was tagged 2026-08-24 and
  `v0.2.0` on 2026-08-30. The changelog file exists (§ 4; `docs/CHANGELOG.md` since
  2026-08-25), and the first-release `--base` dispatch is history: an ordinary release passes
  no `base` at all, and `docs/KANBAN.md § G-2` owns the cases where `--base` is still the
  escape — do not restate them here. The one thing that did **not** expire with them is the
  bootstrap trap (`auto-tag-version` tags *any* push to `main`, not only a release PR);
  `docs/VERSIONING.md` owns that standing rule.

## 6. Risks & standing cautions

| Risk | Standing answer |
|---|---|
| Old reporter → new ingest skew | D1's versioning + support window; loud reject; VERSIONING owns the policy |
| False idles on busy seats | the kill-vs-complete gate (#7337) blocks trusting the signal until passed. **Run 2026-08-25: it FAILED and the bar stands** — the reporter was right and the design's guarantee did not hold on the installed harness. D1/D2 amended (`D2-MUST` #1's background-task condition, § 6.6's kill signature, § 8.6's cross-session exclusion); the reporter's own § 6.6 mapping is **not yet updated** |
| Secrets in telemetry | minimized payload at the reporter (D-06); RED fixtures for the sanitizer |
| Board-14 mention-vs-closure | inherited from the bridge writeback; first-release card enumeration discipline until the upstream fix lands |
| **Harness facts drifting under the design** | D1 § 6.0's re-capture obligation, widened to **any** version change after a PATCH bump moved the call lifecycle (#7337). `tools/at1-kill-vs-complete/` re-runs the proof; the version is read from the running binary, never from config |
| Windows divergence | validation seat is a P1 gate, not a P4 afterthought |
| Doc structure churn | root `CLAUDE*` files wait on the fleet's structure decision; nothing to migrate later |
| Scope creep toward the watchdog | out of plan; only the REST snapshot is Mezzanine's part |

## 7. What "v0.1.0 shipped" means

A fleet member can log in through MFA on the public host, see the aimla floor with four desks
showing live, honest state (working / idle / blocked, current task title, context gauge), click
a desk and see the drill-down with real subagent titles — with every animation that **claims**
anything traceable to a real event (`docs/design/FLOOR.md § 6.1`; ambient decoration that claims
nothing is permitted and bounded there), the reporter proven harmless to its host seat, and the
schema's compatibility story
already in force. The building (multi-floor) may still be one floor deep; the *architecture*
may not be one floor deep.
