# Plan — the stats system: the store, token usage and the Stats page (card#16028, card#16029, card#16030)

**Status:** a proposal, revised after two rounds of independent design review (§ 18 answers both,
finding by finding). Nothing here is built. Two rows of ratified documents are
amended in the same change as this file, because the request reverses them: `FLEET-STATE.md` § 1.2
(*Historical analytics beyond the retention window*) and `FLOOR.md` § 1.2 (*Historical views,
charts, trends*). Every other amendment is carried by the pull request that builds the thing (§ 14).

**Scope:** three cards. card#16028 is the store, the collection job, the read API and this document.
card#16029 is token usage. card#16030 is the Stats page.

**Mockup:** `docs/design/ux-preview/07-stats.html` — one self-contained page. Every agent and number in
it is invented.

Citations are `path:line` at commit `c07e8252` (`origin/dev` when this was written), with `server/` as
the root for code paths unless the path starts with another top-level folder. A line number is a
pointer: the named function, column or section is the claim.

A fact about Claude Code (the harness) carries one of the three marks `EVENT-SCHEMA.md` § 6.0 defines:
**MEASURED** (a captured payload), **DOCS-CITED** (the vendor's reference, with the date read) or
**UNVERIFIED**. This plan measured nothing on a seat; § 7.2 is the measurement it asks for.

---

## 1. The requirement

The product owner's request of 2026-12-28, which is the requirement:

> create the cards for stats collection and reporting. I want you to design and create an interactive
> graphical dashboard within mezzanine (separate page from the 2D&3D office) that tracks long term use
> of how many agents and subagents are running each hour (or even 5 min increment if possible). I also
> want to see the same for token usage. I want to be able to filter by agent or drill down by clicking
> on the graphs, or sliding left and right to change the times for a given time resolution (like
> interactive stock price graphs). This means data needs to be properly stored in a mysql database.
> Are there any other useful stats to measure beyond agent counts and tokens to see how busy the
> system is, how efficient we are, and how development style is changing over months? Propose the
> system

Two additions the same day, relayed by the dispatching seat:

> mezzanine should do the processing - minimize the impact on the agents reporting as much as
> possible so as not to use their CPU time

and a clarification of it: reporters may do simple calculations when that is more efficient overall
(a cheap sum or counter at the source instead of shipping raw rows for the server to total); the real
constraint is that Mezzanine's reporting never noticeably impacts an agent's real work.

**The principle this plan is written to.** *Reporting never burdens the agent's work. Heavy
aggregation — every bucket, roll-up and derived measure — is computed on the Mezzanine server from
what it already receives. Simple arithmetic on the reporter is allowed only where it is the cheaper
design overall, and every such case states its measured or estimated cost.* Applied:

- Everything in the first build (§ 8's *first build* rows) is derived on the server from events the
  reporter sends today. The reporter is not changed, and no seat is asked to update.
- Token usage (§ 7) ranks its collection routes by what they cost on the agent's machine and prefers
  the one that adds no reporter work. Any route that needs new work there is a product-owner decision
  (§ 16, D3), never an assumption.
- A standing ruling of 2026-12-23 also applies: the reporter is never a compute burden, and every
  reporter change states its measured cost.

---

## 2. The problem, in the product's terms

A person can see what every agent is doing *now*. Nobody can see how last Tuesday compared with
today, whether the fleet is busier than a month ago, or what it spent.

| What a person cannot answer today | Why |
|---|---|
| How many agents and helpers were running at 03:00 last night, or each hour last month | Raw events are deleted 14 days after receipt (`FLEET-STATE.md` § 6.7; `app/Sweep/Purge.php`, `RETENTION_DAYS`), and nothing is summed before they go. § 1.2 of that document ruled history out on purpose until 2026-12-28. |
| How many tokens an agent used | No event carries consumption. `context.sample` carries `used_tokens` and `total_tokens`, which say how full the context window is at that moment (`EVENT-SCHEMA.md` § 6.11; `fleet-reporter/fleet-reporter.js`, `sampleContext()`). |
| Whether agents wait on people more than they used to | Each wait is recorded with its length (`attention_requests.waited_ms`), and purged at 14 days like the rest. |
| Where to look | There is no page. The header's nav is *Lobby*, the floor and *Admin* (`resources/views/layouts/app.blade.php`, the `app-nav` element). |

---

## 3. What exists today that the design stands on

| Fact | Where |
|---|---|
| The server already turns events into interval and transition tables, all stamped on the **server's** clock: `calls` (`opened_received_at`, `closed_received_at`, `is_dispatch`, `subagent_type`, `agent_scope`, `outcome`), `attention_requests` (`opened_received_at`, `waited_ms`), `seat_state_transitions` (`at`, `from_render_state`, `to_render_state`), `sessions`. | `database/migrations/2026_08_26_000000_create_fold_tables.php` |
| A helper is a dispatch call: `is_dispatch` is set from the tool name, and the row stays open until the helper stops or a server-side close ends it. A server-side close writes `closed_received_at` too. | `app/Fold/Projector.php` (`$open['is_dispatch']`, line 651); `app/Fold/ServerClose.php:32` |
| A transition row is written whenever a seat's rendered state changes, stamped `now()` on the server. | `app/Fold/StateRecompute.php:251`; sized at about 1,400 a seat-day in `FLEET-STATE.md` § 6.8 |
| `events` is indexed on `received_at` alone (`ix_purge`) and on `(seat_ref, received_at)`. | `database/migrations/2026_09_14_000100_add_purge_retention_indexes.php`; `…100000_create_fleet_store_tables.php` |
| Retention: `events`, `calls`, `attention_requests`, `seat_state_transitions` are kept 14 days; open rows are never purged. | `FLEET-STATE.md` § 6.7 |
| Scheduled commands run from one `schedule:run` line in the deploy user's crontab, which `bin/supervision.sh` writes. `mezzanine:purge` (hourly) and `mezzanine:board-poll` (every minute) are the two today. No root, no systemd. | `routes/console.php`; `bin/supervision.sh:139` |
| A process's last run is a timestamp in `plane_state`, because "a reader can age a timestamp whose writer has died, and cannot age a number". | `app/Sweep/PlaneClock.php` |
| One time converter: the server stores and emits UTC and converts to no zone; the browser converts through `public/js/wire/clock.js`. | `app/Support/UtcTime.php` (the ruling of 2026-09-14 is in its docblock); `public/js/local-times.js` |
| Browser pages sit behind `['auth', 'mfa']`; the fleet's REST reads also accept a bearer feed token (`fleet.read`); the stream is browser-only (`['web', 'auth', 'mfa']`). | `routes/web.php:56`; `routes/fleet.php:63`, `:126` |
| The one vendored script library is Three.js, 928 KB on disk, loaded only by the 3-D floor, listed in `docs/ATTRIBUTION.md` and pinned by `bin/vendor-pin-check.sh`. `bin/asset-provenance.py` admits three licences: CC0-1.0, ISC, MIT. | `public/js/vendor/three/`; `bin/asset-provenance.py`, `LICENCE_NOTICES` |
| The status line hands the reporter one JSON payload per render; the reporter already parses it and emits at most one `context.sample` a minute per session, plus one per five-point change. | `fleet-reporter/fleet-reporter.js`, `statuslineMain()`, `sampleContext()`; `EVENT-SCHEMA.md` § 6.11 |
| A reporter change moves `REPORTER_VERSION` (`0.11.4` today) and the server's `CURRENT_REPORTER_VERSION`, adds a ledger row, and every seat applies it. | `fleet-reporter/UPDATES.md`; `app/Ingest/SchemaVersions.php:63`; `bin/reporter-version-guard.py` |

**The number of agents** is not written here. It is printed by, from `server/` on the host:
`php artisan tinker --execute 'echo DB::table("seats")->whereNull("retired_at")->count();'`, and it
is `fleet.seats_total` in `GET /api/fleet/snapshot`. This plan did not run it (the live checkout is
not this plan's to touch). § 4.7 sizes per agent and for three fleet sizes.

---

## 4. The store (card#16028)

### 4.1 The chosen shape

Six decisions carry the store.

**4.1.1 Two stored resolutions: five minutes and one hour.** A five-minute table is the base. An
hourly table holds the sum of each hour's twelve rows, written in the same transaction. Day, week
and month are computed when read, from hourly rows.
*Why five minutes:* it is what was asked for "if possible", and it is possible: the rows are small
(§ 4.7). It also matches how the data arrives — a `context.sample` is at most one a minute, a
heartbeat one a minute — so a finer bucket would mostly hold zeros.
*Why a stored hour:* a two-year chart at month step would otherwise read twelve times the rows, and
the five-minute rows may be given a shorter life than the hourly ones (§ 16, D1).
*Rejected — five minutes only, everything else computed on read.* It is one table fewer, and it makes
the retention of fine detail and the reach of long charts the same number.
*Rejected — stored day, week and month rows.* A day is a different span for a viewer in another time
zone, and the product stores no zone (§ 4.5). Three more tables would also be three more things to
keep equal to the first.

**4.1.2 One clock: the server's.** A bucket holds what the server *received or observed* in those
five minutes: an event is counted at its `received_at`, an interval is measured between
`opened_received_at` and `closed_received_at`, and a state lasts from one transition's `at` to the
next.
*Why:* the product's standing rule is that a duration is never computed from a seat's own clock
(`FLEET-STATE.md` § 3.3, § 4.7; `FLOOR.md` § 2.4). The projections already carry server times, so
the job pairs nothing and re-implements none of the fold. And a bucket is **final as soon as time has
passed it**: nothing received later can belong to an earlier bucket. That is what makes the
collection simple and the purge invariant short (§ 5.3). The one exception is named where it arises:
a helper whose real stop arrives after the server had given up on it (§ 5.2, *a late stop*).
*What it costs, stated:* when an agent's reports are delayed (its machine offline, or this server
down), **only the counts survive the delay.** They land in the bucket the reports arrive in, which
carries `late_events` and is marked on the page: *reports arrived late — the counts include earlier
work*. The **time** columns for the delayed stretch are not moved and not reconstructed: the stretch
is recorded as **not known** (§ 4.3) and drawn as a gap. An agent that really worked eight hours
while disconnected shows eight hours not known and one marked bucket of counts. That is the true
record of what this server knew, and it is not the agent's day.
*Rejected — bucket by when the agent says it happened* (`event_time`, corrected by the batch's
measured skew). It places delayed work exactly. It also means any bucket of the last eight days can
change (the spool holds eight days, `EVENT-SCHEMA.md` § 11.3), every start has to be paired with its
end a second time outside the fold, and the stats would disagree with what the floor showed at the
time.

**4.1.3 Every stored column is additive.** Counts, and milliseconds of time. Nothing stored is an
average, a percentage, a maximum or a distinct count, so an hour is the plain sum of its twelve rows,
a day the sum of its hours, a total the sum over agents, and a filter is a `WHERE`. Averages and
shares are divisions done when read (§ 9).

**4.1.4 One row per agent per bucket, and no row when there is nothing to say.** The key is the
bucket's start and the agent. A row is written only when the agent was in contact for part of the
bucket or something was counted. A missing row inside the collected range means *not known,
nothing received*. Whether a bucket was collected at all is a separate, explicit fact (§ 5.4), so a
missing row is never mistaken for a missing collection.

**4.1.5 Breakdowns go in one long table, not in more columns.** Errors by kind, helpers by type,
tools by family and tokens by model are each "a label and a number", so they share one table keyed
by a dimension and a label (§ 4.4). Adding a breakdown later is new rows, not a migration.

**4.1.6 Stats tables are written history, not projections.** `mezzanine:rebuild` re-derives the
projections from the log (`FLEET-STATE.md` § 6.6); it does not touch stats, because most of a stats
table's sources are long purged. § 5.5 is the one way a stretch is recomputed.

### 4.2 What "running" means

The request is "how many agents and subagents are running". Two numbers answer it, both from the
same stored column:

| Shown | Definition | From |
|---|---|---|
| **Agents working** (the headline line) | the **time-weighted average**: milliseconds agents spent in the `working` state in the step, divided by the step's length. Three agents working for the whole hour and one for half of it is 3.5. | `working_ms`, summed |
| **Agents that worked** (the lighter band above it) | how many agents have any `working_ms` in the step | counted when read, over the agents' rows (§ 9.2, `agents_with_working`) |
| **Helpers running** | the time-weighted average: the milliseconds each helper was open inside the step, added up, divided by the step's length | `helper_ms`, summed |
| **Helpers started** | a count | `helpers_started`, summed |

`working` is the server's own rendered state — a turn is open or a call is running, and the agent is
in contact (`FLEET-STATE.md` § 4.3) — so the chart agrees with what the floor showed, for the time
the server knew the agent's state (§ 4.3).

*Rejected — "any activity in the bucket" alone.* It reads 1 for an agent that worked ten seconds and
for one that worked the whole hour, so a day chart would say "6 agents" every day and hide a doubling
of the work.
*Rejected — "a turn was open at the bucket's start"* (a point sample). It is cheap and it misses
every turn shorter than the bucket.
*Not stored — the peak number working at one instant.* It is not additive: it cannot be summed over
agents or over time, and it would need a second, fleet-wide table. The band above gives the upper
figure a person wants; if a true instantaneous peak is asked for later it is a column in a
fleet-level table, not a change to this one.

### 4.3 The five-minute table

`stats_5m`, primary key `(bucket_start, seat_ref)`. `bucket_start` is a UTC `DATETIME` on a
five-minute boundary. Time columns are milliseconds inside the bucket.

| Column | Kind | Meaning | Derived from |
|---|---|---|---|
| `seen_ms` | time | the time the server **knew** the agent's state (the rule below) and rendered it `working`, `idle`, `blocked`, `stalled`, `unknown` or `catching_up` | `seat_state_transitions`, `batches` |
| `working_ms` | time | rendered `working` | same |
| `idle_ms` | time | rendered `idle` (finished, waiting for its next instruction) | same |
| `blocked_ms` | time | rendered `blocked` (waiting on a person) | same |
| `stalled_ms` | time | rendered `stalled` (stuck on an API error) | same |
| `helper_ms` | time, may exceed the bucket | each helper's open time inside the bucket **and inside the agent's known time**, added | `calls` where `is_dispatch` |
| `helpers_started` | count | helpers opened in the bucket | `calls.opened_received_at` |
| `turns` | count | turns started | `events`, kind `turn.start` |
| `turns_errored` | count | turns that ended on an API error | `events`, kind `turn.end`, `end_reason = api_error` |
| `tool_calls` | count | tool calls started, by the agent and its helpers | `events`, kind `tool.start` |
| `tool_calls_failed` | count | tool calls that ended `failed` | `events`, kind `tool.end`, `outcome = failed` |
| `asks` | count | times the agent asked for a person | `events`, kind `attention.request` |
| `asks_answered` | count | asks a person answered in the bucket: `attention.resolved` whose `resolution` is `granted`, `denied` or `human_input`. An ask that ended with its session, or that the server closed itself, is not an answer and is not counted (the server's own resolutions write no event: `app/Fold/Projector.php`, `resolveRequests()`) | `events`, kind `attention.resolved` |
| `ask_wait_ms` | time, may exceed the bucket | the summed `waited_ms` of the asks counted in `asks_answered` | same event's `waited_ms` |
| `compactions` | count | compactions started | `events`, kind `compaction.start` |
| `sessions_started` | count | sessions started | `events`, kind `session.start` |
| `late_events` | count | events whose batch was sent more than five minutes after the event (`batches.sent_at − events.event_time`, two times on one clock) | `events` joined to `batches` |

**Two bands are derived and not stored.** *Unsure* is `seen_ms` less the four named states: the
time the server rendered `unknown` or `catching_up` — for example an agent whose turn ended while a
background build was still running, or after a `/clear` in the middle of a turn. *Not known* is the
bucket's collected length less `seen_ms`.

**Every column is a four-byte unsigned integer.** The store runs in strict mode
(`config/database.php`, `'strict' => true`), where a value over a column's range fails the insert.
A two-byte count holds 65,535, and one arrival bucket after a few days' backlog can pass that, which
would stop the collection on every run.

**Known time — one rule, for state time and helper time alike.** The stats do not reconstruct what
an agent was doing while the server did not know. An instant is *known* for an agent only when both
hold:

1. **Reports were arriving.** A batch from that agent was received in the 300 s before the instant
   (`batches.received_at`; 300 s is `Derivation::STALE_AFTER_S`, the server's own line between
   *reporting* and *gone quiet*). A reporting agent heartbeats every minute. When reports stop — the
   agent's machine is off or disconnected, or this server is down — known time ends five minutes
   after the last batch.
2. **The fold was current for that agent.** § 5.2 says how the job tells.

Everything outside known time is **not known**: no state time and no helper time is counted, and the
page draws a gap (§ 5.4). Three things follow, and are meant:

- An agent whose reporter is switched off (`disabled`) still heartbeats, and the server is told
  nothing of its work. Its time is *not known* — not *out of contact*, which would be false, and
  not a state.
- A fold stall is a gap for the agents it held, however long it lasted. No rule times the rows the
  fold writes when it recovers.
- A machine that is switched off overnight is *not known*, not *zero agents working*. The server
  cannot tell a machine that is off from one that is cut off, and does not guess.

Within known time a state lasts from one transition's `at` to the next; rows with an equal `at` are
taken in `id` order.

`stats_1h` has the same columns and the same key shape, its `bucket_start` on the hour.
`stats_coverage_5m (bucket_start, collected_ms)` holds, for each bucket, how much of it was collected
(§ 5.4); it is one row a bucket for the whole fleet.

**Privacy.** These tables hold counts and durations and nothing else: no title, command, path,
descriptor, prompt length or session id. The agent is its `seat_ref`.

### 4.4 The breakdown table

`stats_dim_5m` and `stats_dim_1h`, primary key `(bucket_start, seat_ref, dim, label)`, with two
additive columns, `n` (a count) and `ms` (a time).

| `dim` | `label` | `n` | `ms` | In the first build |
|---|---|---|---|---|
| `error` | the turn's `api_error_type` (`rate_limit`, `overloaded`, … — the enum of `EVENT-SCHEMA.md` § 6.4) | turns ended on it | — | yes |
| `helper_type` | `subagent_type` from `subagent.spawn` (≤ 32 bytes, `^[A-Za-z0-9_-]+$`) | helpers started | their open time | yes |
| `model` | `model_label` from `context.sample` (≤ 48 bytes, already sanitized at the reporter) | samples | — | yes |
| `tool` | a tool **family** (below) | calls started | the summed `duration_ms` of calls that ended | later (§ 8) |

**A tool's name is not stored as it arrives.** A connected tool's name can name a private server
(`mcp__<server>__<tool>`). The label is the name itself only when it is in a closed list of the
harness's built-in tools kept in the collector; every other name is stored as `connected` (names
beginning `mcp__`) or `other`.

### 4.5 Time zones

Buckets are stored in UTC. The server converts to no zone when it prints (the ruling of 2026-09-14),
and that stands.

Day, week and month steps need a boundary, and a day is a different span for each viewer. So the
**browser names its zone** in the request (`tz=`, an IANA name, from the one converter:
`wire/clock.js` gains an export that returns it beside `zoneLabel()`), and the server groups hourly
rows by that zone's days. This is grouping, not printing: the response carries each bucket's start
as a UTC instant, and the browser prints it through `clock.js` as it prints every other time.

Three consequences, stated:

- A week starts on Monday (ISO 8601). A month is a calendar month in the viewer's zone.
- A zone whose offset is not a whole hour (for example +05:30) has its day boundary rounded to the
  hour, so up to 30 minutes of a neighbouring day fall in each day. The five-minute and hourly steps
  are exact in every zone. Because the rounded boundary is not local midnight (18:00 UTC is 23:30
  the day before in Asia/Kolkata), a day, week or month bucket also carries `label_date`, the local
  date it stands for, and the page prints that and never the boundary instant.
- The boundaries are computed in PHP, from the zone database PHP ships, and passed to the query as
  UTC instants. `CONVERT_TZ` with a zone name is not used: it needs time-zone tables loaded into the
  database server, which this host may not have.
- A day with a clock change is 23 or 25 hours long. Averages divide by the bucket's real length,
  which the response carries.

*Rejected — store a zone on the server or the user.* It reverses a ruling for one page.
*Rejected — UTC days for everyone.* A viewer eight hours from UTC would see each working day split
across two bars.

### 4.6 Retention

Proposed, and the product owner's to set (§ 16, D1): **five-minute rows for 400 days, hourly rows
without limit.** 400 days keeps a year-on-year comparison possible at full detail. The purge gains
one plan row for each five-minute table, on `bucket_start`, on a boundary of its own (as
`feed_outbox` has, `app/Sweep/Purge.php`, `boundaryFor()`), and an `orderColumns()` entry for each,
without which the purge throws on a plan table it has no order for.

Hourly rows are final before their five-minute rows go: an hour is written with its last
five-minute bucket and never again except by § 5.5's repair, which refuses a stretch whose
five-minute rows have been purged.

### 4.7 Sizing

Modelled, not measured: no such table exists yet, and the builder measures the real row cost on a
copy with 200,000 rows, the way § 6.8 of `FLEET-STATE.md` measured its indexes.

- A `stats_5m` row: a 5-byte time, a 4-byte agent, seven 4-byte times and ten 4-byte counts —
  77 bytes of columns, about 20 bytes of InnoDB row header, and page fill. **About 140 bytes** is
  used below. (The first draft used two-byte counts and 110 bytes; § 16 D1's figures were filed at
  that estimate and are about a tenth lower than this table's.)
- A day has 288 five-minute buckets and 24 hours. An agent in contact all day writes every row.

| | Rows per agent-day | Bytes per agent-day | Per agent, kept 400 days | Per agent-year, kept for good |
|---|---|---|---|---|
| `stats_5m` | 288 | ~40 KB | ~16 MB | — |
| `stats_1h` | 24 | ~3.4 KB | — | ~1.2 MB |
| `stats_dim_5m` (an estimate: three labels a bucket at ~70 bytes) | ~860 | ~60 KB | ~24 MB | — |
| `stats_dim_1h` (about six labels an hour) | ~144 | ~10 KB | — | ~3.7 MB |

| Fleet | Five-minute tables, steady state at 400 days | Hourly tables, growth per year |
|---|---|---|
| 4 agents | ~0.16 GB | ~20 MB |
| 12 agents | ~0.48 GB | ~59 MB |
| 50 agents | ~2.0 GB | ~245 MB |

For comparison, the existing store is about 225 MB an agent for its 14 days (`FLEET-STATE.md` § 6.8).
**Storage does not decide the retention**; how far a chart may reach at five-minute step does, and
§ 9.3 limits that per request whatever is kept.

---

## 5. The collection job (card#16028)

### 5.1 The process

`mezzanine:stats`, a scheduled command: one more line in `routes/console.php`, every five minutes,
`withoutOverlapping(10)` (the board poll's pattern, with an expiry so a killed run cannot hold the
lock for a day). The crontab is not changed: the existing `schedule:run` line runs it. It gets a row
in `FLEET-STATE.md` § 2.1.

*Rejected — a supervised daemon like the fold.* Nothing here needs to be faster than five minutes.
*Rejected — doing the sums inside the fold as events pass.* It would put history-keeping in the
transaction that keeps the floor live, a stats bug could stop the fold, and time-in-state cannot be
added event by event anyway (a state lasts across buckets in which no event arrives).

### 5.2 One run

The job keeps one position, `stats_collected_through`, a bucket boundary stored in `plane_state`
beside the sweep's and the purge's timestamps, and stamps `stats_last_run_at` there when a run's
transaction commits (also when the run had nothing to collect). A run:

1. **Takes the stretch** from `stats_collected_through` to `now − 60 s`, rounded down to a
   five-minute boundary, at most 24 buckets (two hours) a run, so a job that was down catches up
   over several runs and no run is long.
   **With no position yet, the stretch starts at the oldest `events.received_at` still held**,
   rounded down to a bucket. So the first fill needs no hand-run step: the scheduled job walks the
   14 days held at 24 hours of history an hour, and is level in about 14 hours of arithmetic; the
   real run time is unmeasured (§ 5.6).
2. **Finds the agents the fold is behind on.** An agent is *behind* by the fold's own test,
   `fold_cursor_event_id < head_event_id`, and its lag is measured as the fold measures it
   (`app/Fold/SeatFacts.php`, `foldLagMs()`; the job calls that code). For an agent more than 60 s
   behind — the line at which `fleet.fold` reads `lagging` — the stretch is **not known from its
   `fold_cursor_received_at` on**. The job also keeps the list of agents it found behind
   (`stats_behind`, one row an agent), and an agent on that list from the previous run is not known
   for the **whole** of this run's stretch, whether or not it has caught up: the fold caught up at
   some moment since the last run, and the rows it wrote while catching up are not timed. The list
   is rewritten in the run's transaction.
   This is all the job does about a fold stall. It does not wait for the fold: one agent's stuck
   fold costs that agent a gap and holds nothing else back.
3. **Reads the stretch's sources** once each:
   - `events` in the range, by `ix_purge`, grouped by agent, bucket and kind, with the few `data`
     members § 4.3 and § 4.4 name read by `JSON_VALUE`. Counts do not depend on the fold;
   - `batches` from 300 s before the range to its end, for `late_events` and known time;
   - `seat_state_transitions` with `at` in the range, in `(at, id)` order, plus for each agent the
     state it was in at the start: the `to_render_state` of the newest transition before the range,
     else the `from_render_state` of the **first transition at or after the range's start, wherever
     it falls**. When that `from` is null (the marker row `mezzanine:rebuild` writes) or the agent
     has no transition held at all, the state is not known until the agent's next transition;
   - `calls` where `is_dispatch` and the call overlaps the range: still open, or closed at or after
     the range's start. The open ones are found by `ix_orphan`, which leads with `closed_at`. The
     closed ones need **one new index, `calls (is_dispatch, closed_received_at)`**, built online like
     `ix_step` (measured at 19 s and ~36 bytes a row on 450,000 rows, `FLEET-STATE.md` § 6.8). Its
     reason: no existing index finds a call by when the server saw it close, and without
     `is_dispatch` leading it the read would walk every ordinary tool call closed since the range's
     start — on a first fill, days of them.
4. **Writes** each bucket's rows, its `stats_coverage_5m` row, and each touched hour's rows, and
   moves `stats_collected_through`, **in one transaction**.

**A bucket's rows are replaced, never added to.** The run deletes the bucket's rows and inserts the
computed ones, so computing a bucket twice gives the same rows. That is what makes a crash between
steps harmless. An hour's rows are recomputed as the sum of its five-minute rows whenever one of
them is written.

**Late and out-of-order events need no special case**, because of § 4.1.2: a report that arrives
late has a late `received_at` and belongs to the bucket it arrived in. The reporter's retries cannot
double-count: a re-sent event is refused by the unique key before it is an `events` row
(`uq_dedup`).

**A helper's time, and a late stop.** The server gives up on a helper 60 minutes after it opened:
`orphan_due_at` is written when the call opens (`Projector.php:657`, `:829`) and nothing renews it —
a helper's activity reports do not — so the sweep closes a still-running helper at 60 minutes
(`Sweep.php`, the orphan closes). When the helper's real stop then arrives, the fold moves the
call's `closed_received_at` to the real time and sets `late_completed` (`Projector.php:780`). By
then the buckets in between are collected, with no helper in them.

The job revisits them. A run that finds a dispatch call with `late_completed` set and
`closed_received_at` inside its stretch **recomputes that agent's buckets from the call's
`opened_received_at` to the position**, with the same code as any run. Replace-not-add makes that
safe, and every source is still held (a helper that outlived the 14 days is not a case). So a
three-hour helper reads as one hour until it stops, and as three hours from then on.
*Rejected — state the 60-minute cap as a known cost.* It is less work and it leaves *Helpers
running* wrong for every long helper, permanently, and *Helper duration* unable to say more than
"about an hour". *Not done here — renew the ceiling in the fold:* that is a change to the fold's own
contract and is not this plan's to make.
*What the revisit does not fix:* the **agent's** state. If its turn had ended, the agent was rendered
*finished* or *unsure* from minute 60 while its helper ran on, and those state rows are not
rewritten. And a helper whose stop never arrives stays at 60 minutes, which is all the server knows.

**After a rebuild.** `mezzanine:rebuild` deletes an agent's `calls`, `sessions` and
`attention_requests` and replays them (`RebuildCommand.php`, `reset()`), and the replay does not
re-create a close the sweeper once wrote: a helper whose stop was lost comes back open and is closed
at rebuild time. So for any run — a first fill included — an agent's time columns are **not known
before its newest `rebuild` transition**. Its counts are unaffected: `events` is not rebuilt.

### 5.3 The purge must not outrun the job

**The invariant:** *no row derived from or replayed with `events` is purged while
`stats_collected_through` is at or before the server time that row was received or closed at.*
Because a bucket is final once collected, that is all the job needs from the purge.

**What enforces it:** `App\Sweep\Purge::boundaryFor()` returns, for **every event-derived plan
table together** — `events`, `intern_species`, `batches`, `sessions`, `calls`,
`attention_requests`, `seat_state_transitions` — the earlier of the retention boundary and
`stats_collected_through`. They move together because `Purge::PLAN`'s own docblock requires it: a
closed fact purged before the log it came from makes `mezzanine:rebuild` give a different answer
from the live fold, and `intern_species` must outlast the events that can replay its call. Clamping
only the tables the job reads would hold `events` back while `sessions` and `attention_requests`
kept purging, and a rebuild in that state would recreate them wrongly. `feed_outbox`,
`coord_deliveries` and `cache` are not event-derived and are untouched.

`calls` gets one more condition, because its retention column is `closed_at`, which is the agent's
clock, and the position is the server's: a `calls` row is deleted only if `closed_received_at` is
also before the position.

While the job is healthy the position is minutes old and the retention boundary, 14 days back,
always wins, so nothing changes. The clamp applies only once the position exists; a host that has
never run the job purges exactly as today.

*The route this guards:* the job fails on every run (a defect shipped in a deploy, say) and nobody
looks for two weeks. Without the clamp the purge deletes the only copy of that history and nothing
can bring it back. With it the store grows instead, and the history is collected when the job is
fixed.

**That growth must be reported.** `purge_backlog_rows` is counted against the same `boundaryFor()`
the delete uses (`Purge::pass()`), so clamping that function would also hide the held rows from the
counter; and the size alarm `FLEET-STATE.md` § 6.7 names, `store_size_alarm`, exists nowhere in the
code. So:

- the backlog is counted against the **unclamped** retention boundary: rows held back by the clamp
  are backlog, and `purge_backlog_rows` rises with them;
- the fleet health object says when the job has stopped (§ 5.4), on the floors and the lobby, where
  people already look.

*Rejected — rely on the 14 days as a margin, as the purge's own failure budget does.* A margin
turns a visible fault into a permanent hole on day 15.

**The way out when the job cannot be fixed in time** (fail-closed needs one):
`mezzanine:stats --skip-to=<time>` moves the position forward and records the skipped stretch in
`stats_gaps (from_at, to_at, reason)`. The time is rounded down to a bucket boundary and refused if
it is past `now − 60 s`. The purge is released, and the stretch reads on the page as *not collected*
(§ 5.4) and never as zero. A later repair of the whole stretch (§ 5.5) deletes the gap row; a repair
of part of it shortens the row.

### 5.4 A dead job is loud, and neither "not collected" nor "not known" is drawn as zero

**How much of each bucket was collected is stored, not inferred.** `stats_coverage_5m` holds
`collected_ms` for each five-minute bucket: its full length once collected, nothing inside a gap or
outside the collected range. Every API response carries, per bucket, `collected_ms` (§ 9.2): the
sum over the five-minute buckets inside it. The page draws:

- **`collected_ms` of zero:** a hatched band labelled *not collected*, with no line and no bar. The
  job did not run for this time.
- **`collected_ms` short of the bucket's length:** the value, divided by the collected time, drawn
  as *partial* (a lighter mark, and *so far* or *part of this period was not collected* in the
  readout). This is the ordinary state of the newest bucket at every step: the current hour, today,
  this month.
- **A collected bucket with no known time for an agent** (no row, or `seen_ms` of zero): a gap for
  that agent, labelled *not known*. On a chart of one agent the line breaks. In *where the time
  went* it is its own hatched band. On the fleet's headline line the agents that are known are
  counted, and where **no** agent is known the line breaks: a server outage and a night with every
  machine off are both a gap, never a zero.
- **A collected bucket with known time and zero `working_ms`:** zero.

**The fleet health object gains two fields** (`FLEET-STATE.md` § 8.2.4, on all three surfaces that
carry the object): `stats` — `ok`, `stalled` when no run has finished for 15 minutes (three
cadences), `not_started` before the first run — and `stats_last_run_at`, as `sweep` has
`sweep_last_run_at`. Added fields move no `feed_version`: the stream is served with its client
(`FLEET-STATE.md` § 8.1; the design review read it and the `activity_state` precedent, this plan did
not re-read them).

Both pages say it, each through the function it already uses:

- **the floors:** `healthLine()` (`public/js/floor/status-strip.js`, called by
  `floor/floor-page.js`) gains one problem row for `stalled`: *Stats collection has stopped (last
  run 14:05). The Stats page's charts end there, and old reports are being kept until it resumes.*
  `not_started` is a notice;
- **the lobby:** its readings are built by `indicators()` (`public/js/lobby/lobby-model.js`), not
  by `healthLine()`. That function gains the same reading and the same sentence. How its rows are
  built was not read for this plan (§ 17); the builder's first step is to cite it.

The Stats page shows its own problem line above the charts when `collected.through` is more than
15 minutes old, and the response says why (`collected.held_by`, § 9.2):

| `held_by` | The line |
|---|---|
| `job` — no run has finished for 15 minutes | *Stats have not been collected since 14:05 (2h 10m ago). The charts stop there.* |
| `catching_up` — runs finish and the position is moving | *Stats are catching up: collected through 14:05.* A notice, not a problem |

`mezzanine:stats --status` prints the same facts for a person at a terminal.

### 5.5 The first fill, and repair

**The first fill is the scheduled job's own first runs** (§ 5.2, step 1). It gives the page up to
14 days of history, and fixes `collected.from`. It is collected by the same rules as any run, so in
it too a stretch with no reports, and an agent's time before a rebuild, are *not known*.
*What it cannot do:* anything before the oldest held event. History starts there. And it cannot
know when the fold was behind in the past: the job tells that only as it runs (§ 5.2, step 2). A
fold stall inside the 14 days before the first deploy is collected as the state rows say. That is
stated in § 13 and not defended.

**Repair.** `mezzanine:stats --from=<time> --to=<time>` recomputes a stretch with the same code as a
scheduled run, a day at a time, each day one transaction. `--to` is capped at `now − 60 s`, so a
bucket still being received is never stored as collected. It refuses a stretch older than the oldest
source row still held, and a stretch any agent's `rebuild` transition is newer than (it would
replace that agent's good rows with *not known*).

What repair is for: a collector defect, once fixed, inside the 14 days; and filling a `--skip-to`
gap. **Repair does not recover a fold stall or an outage.** Those stretches are *not known* and stay
so; a repair over one would lose the job's own record of when the fold was behind and is no better
informed.

### 5.6 Cost per run

Derived, not measured; the builder reports the measured figures in the pull request, on the sandbox,
before the schedule line merges.

- **A scheduled run** reads five minutes of events. At the wire's ceiling of 18,356 events an
  agent-day (`EVENT-SCHEMA.md` § 6.0) that is about 64 rows an agent, about 770 for twelve agents,
  through one index range; plus a few transition and helper rows; and it writes at most one row an
  agent in each of two tables, and their labels. The expectation is tens of milliseconds of database
  time. A PHP process start every five minutes is the larger cost, and it is already paid every
  minute by `schedule:run`.
- **The first fill** reads every held event once, two hours of history a run: at the ceiling about
  21,000 event rows a run for twelve agents. About 14 hours is the arithmetic of 24 buckets a run;
  how long each run really takes on a backlog is unmeasured.
- **None of it runs on an agent's machine.**

---

## 6. Slices of the first build, on the server only

The first build is §§ 4, 5, 9 and 10 with the measures § 8 marks *first build*. All of them come
from events the reporter already sends, so **no seat updates anything** for card#16028 or for the
agent-count half of card#16030.

---

## 7. Token usage (card#16029)

### 7.1 What is known, and how well

| Fact | Mark |
|---|---|
| `context.sample` sends `used_tokens` and `total_tokens`: how full the context is, not what was spent. | In the repository: `EVENT-SCHEMA.md` § 6.11 |
| The status-line payload's `context_window.total_input_tokens` and `total_output_tokens` are "token counts currently in the context window, from the most recent API response" — **not** running totals for the session. `context_window.current_usage` is the last API call's `input_tokens`, `output_tokens`, `cache_creation_input_tokens`, `cache_read_input_tokens`. | **DOCS-CITED**, `https://code.claude.com/docs/en/statusline`, read 2026-12-28. No status-line payload has been captured on a seat (`EVENT-SCHEMA.md` § 6.0: not drivable headlessly). |
| The same payload carries running totals of other things: `cost.total_cost_usd` ("estimated session cost in USD, computed client-side at list price … resets to $0 when `/clear` starts a new session"), `cost.total_api_duration_ms`, `cost.total_lines_added`, `cost.total_lines_removed`, and `prompt_cache.requests` and `prompt_cache.cache_write_tokens` for the main conversation. | **DOCS-CITED**, same page, same date |
| Whether `cost.total_cost_usd` includes helpers' requests. (`prompt_cache` is documented as not counting them.) | **UNVERIFIED** |
| No hook payload captured so far carries a usage or token member: `SubagentStop`'s keys are `agent_id`, `agent_type`, `agent_transcript_path`, `last_assistant_message`, `stop_hook_active`, `background_tasks`, `session_crons` and the common ones. | **MEASURED**, `EVENT-SCHEMA.md` § 6.0 and § 17 (at 2.1.247) |
| On this project's seats every helper is launched in the background, so the dispatch tool's result at its `PostToolUse` is the launch notice (`status: "async_launched"`) and cannot hold the helper's totals. | **MEASURED** by reading tool results in seat transcripts, `EVENT-SCHEMA.md` § 6.0 (card#11799) |
| Whether a foreground dispatch's result carries the helper's token totals. | **UNVERIFIED** |
| The harness can export its own usage metrics over OpenTelemetry with no script involved: a counter `claude_code.token.usage` with `type` (`input`, `output`, `cacheRead`, `cacheCreation`), `model`, `query_source` (`main`, `subagent`, `auxiliary`, `plugin_model_complete`, `plugin_model_classify`) and further attributes (`speed`, `effort`, `agent.name`, `skill.name`, `plugin.name`, `marketplace.name`, `mcp_server.name`, `mcp_tool.name`), and `claude_code.cost.usage`; sent every 60 s by default; `http/json` is one of the protocols; an `Authorization` header can be set; the temporality is `delta` by default and `cumulative` can be chosen; a `/clear` starts a new `session.id`; it is switched on by variables in the user's or the managed settings' `env` block. `user.email` is "always included when available" with no variable to turn it off; the account identifiers can be turned off (`OTEL_METRICS_INCLUDE_ACCOUNT_UUID`); `organization.id` and an anonymous `user.id` are always included. The `OTEL_*` variables in a repository's own settings are ignored. | **DOCS-CITED**, `https://code.claude.com/docs/en/monitoring-usage`, read 2026-12-28 through a summarising fetch of the first half of the page: the builder re-reads the page itself before relying on any name in this row |
| What that export costs the harness process in CPU. | **UNVERIFIED** |

### 7.2 Step one is a measurement, on one real seat

No schema is written before it. It changes no reporter code: each capture uses a setting that already
exists. It is run in an interactive session (a status line does not render under `claude -p`), by a
builder, on a seat the operator agrees to.

| # | What is captured | How | What is recorded |
|---|---|---|---|
| M1 | The status-line payload | Set the seat's existing `wrapped_statusline` to a script that appends its standard input to a private file and prints nothing. Drive: a first prompt; a turn with tools; a turn that dispatches one helper in the background and one in the foreground; `/compact`; `/clear`; a resume. | The full key set at the harness version; whether `total_input_tokens` moves like a context gauge or a running total; whether `cost.total_cost_usd` rises while only a helper is working; what each counter does across `/compact`, `/clear` and a resume. |
| M2 | Hook payloads for a helper's end | The capture method behind `EVENT-SCHEMA.md` § 17, for `SubagentStop`, `Stop`, and the dispatch tool's `PostToolUse` after a **foreground** dispatch. | Whether any carries token or cost members, and their names. |
| M3 | The harness's own metric export | Start one session with telemetry on and the exporter pointed at a listener on the same machine that writes each request body to a file (or the `console` exporter). Same drive as M1. | The body's shape in `http/json`; metric names and attributes; whether helper requests appear with `query_source: subagent`; the temporality of the points; whether the exporter retries a refused or timed-out request, and with what body; the body's size after several `/clear`s; **which identifying attributes arrive** (the list, not the values). |
| M4 | The cost on the agent's machine | (a) CPU seconds of the harness process over one fixed scripted session, three runs with telemetry off and three with it on. (b) Wall time of 200 runs of `fleet-reporter.js statusline` on a fixed payload, before and after § 7.4 route B's fields are added. | Both differences, with their spread. |

Captured payloads are scrubbed and vendored as fixtures the way § 17's are, and § 6.0's table gains a
MEASURED row for each fact. Nothing captured is committed with a real name, path, address or token.

### 7.3 The decision tree

| If the measurement shows | Then |
|---|---|
| M3: token counts arrive split by main and helper, attributable to one seat, and M4(a) finds no difference outside the runs' own spread | **Route A** (§ 7.4). Tokens by agent, by main or helper, by model, and cost. |
| M3 fails or M4(a) shows a real cost, and M1 shows `cost.total_cost_usd` is a running total that includes helpers | **Route B.** The page charts **estimated cost** per agent, and main-conversation tokens as a sampled lower bound, labelled as such. Helpers' tokens are not separable. |
| M1 shows a running token total the reference does not describe | **Route B**, with tokens exact for whatever that total covers. |
| M2 shows a hook payload the reporter already reads carries a helper's totals | Add them to the event that hook already produces (`subagent.stop` or `tool.end`), beside route A or B. |
| None of the above gives helpers' tokens, and they are wanted | **Route C** is the only one left. It is new work on the agent's machine and waits for the product owner (§ 16, D3). |

### 7.4 The routes, ranked by what they cost the agent's machine

| | Route | New work on the agent's machine | What it gives |
|---|---|---|---|
| **A** | **The harness exports its own counters to Mezzanine.** The installer writes the telemetry variables into the seat's user settings once; the harness sends a small request a minute while it runs. | In the reporter: **none** — no hook, no process, no file read, no send. In the harness: its built-in exporter, cost UNVERIFIED until M4(a). One installer step per seat. | Tokens by type, by main or helper, by model; cost. Per request-minute. **On one Mezzanine site only** (§ 7.5): the harness has one export destination, and a seat may report to several sites. |
| **B** | **Pass through numbers the reporter is already handed.** `sampleContext()` already parses the status-line payload; it copies up to eight more numbers from it into the `context.sample` it already emits. | No new process, file read or send. A few property reads per status-line render and about 150 more bytes on an event sent at most once a minute per session. Estimated well under 0.1 ms a render; M4(b) measures it before merge. One reporter update for every seat. | Cost and API time as running totals; the last call's four token counts as a sample. No running token total, per the reference. **On every site the seat reports to**, because it rides the events. |
| **C** | **Read the transcript.** At a helper's stop and at a turn's end, the flusher (never the hook) reads the usage records appended to the transcript since its last read, and sends their sum. | A file read and a parse per turn and per helper stop, in the long-lived flusher: new work, proportional to transcript growth. Not measured. | Exact tokens for the agent and each helper. |
| **D** | **Count on the server from what is already sent.** | None. | Nothing: no event carries consumption (§ 7.1). Listed so the ranking is complete. |

**Recommended: measure, then A if the tree allows it, with B as the fallback.** A is the only route
that adds nothing to the reporter and gives helpers their own numbers. B is the smallest reporter
change that gives anything. C is not built without D3.

The principle's second half applies to B: copying a running total and letting the **server**
subtract is cheaper than the reporter remembering the last value and sending the difference, which
would need a file write per render. So the reporter copies and the server does the arithmetic.

### 7.5 Route A in detail

- **One destination, and a seat may have several sites.** One reporter can report to more than one
  Mezzanine site — a production deployment and the sandbox (`EVENT-SCHEMA.md` § 3.1, *Sites*,
  card#12180) — and the harness's exporter has one endpoint and one header. So under route A **a
  seat's token usage reaches exactly one site.** The installer writes the settings for the site
  named by a flag, and with no flag for the first site in the seat's config. This limit is in § 16,
  D3, where the route is chosen.
- **The seat's side.** The installer's settings step writes, into the same settings file it already
  writes the hooks into: telemetry on, the metrics exporter `otlp`, protocol `http/json`, the
  endpoint, the account-identifier variable off, and an `Authorization` header carrying the seat's
  existing ingest token for that site. Temporality is left at the harness's default, `delta`. No
  log exporter: only metrics.
- **The installer owns the settings it wrote, and only those.** It knows them by their endpoint: an
  exporter endpoint that is one of the seat's own sites' usage routes is Mezzanine's. For those:
  - a **token rotation** (`install.js --token-file`, `rotate()`) rewrites the header with the new
    token in the same run that rewrites the reporter's config, before it tells the operator to
    revoke the old one;
  - **naming another site** rewrites the endpoint and the header;
  - **`remove-site`** of the site they point at, and **uninstall**, remove them.
  An exporter setting whose endpoint is **not** one of the seat's sites is someone else's: the
  installer changes nothing and says so, and that seat reports no usage to Mezzanine under route A.
  The installer's settings guard, which the review reads as allowing only the to-do key to change
  in the settings' `env` block, is extended to these variables; this plan did not read that guard
  (§ 17). This is a `config` touch in `UPDATES.md`'s terms and an installer change;
  `fleet-reporter.js`'s hot paths do not change. The reporter's version moves, as any shipped
  installer change does. *A known cost:* the token is then written in a second file on the seat,
  with the same owner and mode as the first; `docs/CREDENTIAL-ROTATION.md` gains that file.
- **The account's e-mail address is sent, and that cannot be prevented.** The reference lists
  `user.email` as always included when available, with no variable to turn it off (§ 7.1). What
  Mezzanine controls is what it keeps: nothing (next point). D3 puts this to the product owner in
  those words.
- **The server's side.** One new route, `POST /api/ingest/otlp/v1/metrics`, authenticated exactly as
  the batch ingest is (the token names the seat; `EVENT-SCHEMA.md` § 3.3), with its own body cap and
  rate limit. It reads only the two metrics it knows. From each data point it keeps the value, and
  `type`, `model` and a scope mapped from `query_source`: `main` → `main`, `subagent` → `helper`,
  every other value (`auxiliary`, `plugin_model_*`, one it does not know) → `other`. **Nothing else
  is stored or logged**: not an attribute's name or value, and **not the request body**. A body that
  fails to parse is answered `400` and counted; its bytes are written to no log, no exception report
  and no failed-job table, because a malformed body still carries the e-mail address.
- **Each request's values are added to the bucket of its receipt time** (§ 7.7), in one transaction,
  and the seat's `usage_requests` counter moves. With `delta` each data point is the increase since
  the last export, so the server adds and keeps nothing between requests: no last-value table, no
  series key, no reset rule.
- **Why `delta`, and what the first two drafts got wrong.** They chose `cumulative`, so that a lost
  request would be made good by the next. That needed a table of last values, a digest of every
  attribute to tell series apart, and a rule for a total that went down; and it has a failure the
  drafts did not see. Under `cumulative` a process re-sends every series it has ever created, and a
  `/clear` starts a new `session.id`, so a process that runs for days sends a body that only grows,
  until it passes the route's body cap and every later request is refused (the review's reasoning
  from how OpenTelemetry exports; not measured). `delta` has none of that. Its costs are these, and
  none is measured:
  - **a request that is lost loses its increase.** If the server is down or refuses, that minute's
    usage is gone unless the exporter retries;
  - **a request that is retried after the server had already taken it is counted twice.** Nothing
    here de-duplicates. Whether and how the exporter retries is not known; M3 captures it.
  Both are stated in § 13. If M3 shows retries that double-count in ordinary use, that is a reason
  to stop and re-decide the route, not to add a table here.
- **"Usage stopped" is shown apart from zero.** `GET /api/stats/agents` carries, per agent, when its
  last usage request was accepted (the `usage_requests` counter's `updated_at`). The tokens panel
  then reads, for an agent: *token usage is not reported to this site* when none has ever arrived;
  *token usage stopped arriving at 14:05* when the last is more than 15 minutes old and the agent
  has had turns since; and a number otherwise. A stale header after a hand edit, a refused token and
  a seat pointed at another site all read as *stopped* or *not reported*, never as zero tokens.

### 7.6 Route B in detail

- **The wire.** `context.sample` gains optional members, each copied as received and bounded:
  `cost_usd_micros` (from `cost.total_cost_usd`, as an integer), `api_ms`, `last_input_tokens`,
  `last_output_tokens`, `last_cache_read_tokens`, `last_cache_write_tokens`. A member is absent when
  the payload lacks it. This is an added optional field, which needs no version step: an older ingest
  ignores and counts it (`docs/VERSIONING.md`, *Wire compatibility*, rule 3).
- **The emit rule does not change.** A sample is still at most one a minute per session, plus the
  five-point crossings. No new event kind, no new send.
- **The server** differences `cost_usd_micros` and `api_ms` per session, in the stats job, with the
  one small last-value table of its own, `usage_last (seat_ref, session_id, cost_micros, api_ms)`,
  whose rows are dropped 14 days after they were last **seen** in a sample. The increase is counted from zero only for a session whose start
  the server saw; for any other first sample it is taken as the baseline and nothing is counted.
- **What is lost:** whatever a session spends after its last sample (under a minute of activity).

### 7.7 Storage, either route

`stats_usage_5m` and `stats_usage_1h`, primary key `(bucket_start, seat_ref, scope, model)`:
`scope` is `main`, `helper`, `other` (route A's requests that are neither: the harness's own auxiliary and plug-in calls) or `all` (route B cannot split, and writes `all`); `model` is the label,
≤ 48 bytes. Columns, all additive: `input_tokens`, `output_tokens`, `cache_read_tokens`,
`cache_write_tokens`, `cost_micros`, `api_ms`. Route A fills them at receipt; the stats job only
rolls the hour up. Sizing is as `stats_dim_*` in § 4.7: a few rows an agent a bucket.

### 7.8 The reporter's cost budget

For any change this card makes to what runs on an agent's machine:

- no new process, no new file read, no new send from a hook or the status line;
- at most 200 bytes added to an event that is already sent;
- at most 0.1 ms of added CPU per status-line render, measured by M4(b) and written in the pull
  request and the `UPDATES.md` row;
- route A's harness-side cost is measured by M4(a) and written in the same places; if it is outside
  the runs' spread, route A is not shipped on the measurement alone and goes to D3.

---

## 8. Other measures — the answer to "what else is worth measuring"

Ranked within each group by how much a person learns for what it costs to collect. *First build*
means it is in § 4's tables from the first pull requests. Every *first build* row is derived on the
server from events already sent.

### 8.1 How busy the system is

| # | Measure | What it tells a person | From | When |
|---|---|---|---|---|
| 1 | Agents working (average, and how many worked) | the request's headline | `working_ms` | first build |
| 2 | Helpers running (average) and helpers started | how much work is being fanned out | `helper_ms`, `helpers_started` | first build |
| 3 | Turns and tool calls | throughput: instructions taken and actions done | `turns`, `tool_calls` | first build |
| 4 | Time in each state: working, finished, waiting on a person, stuck, unsure — and not known | where the fleet's hours go; the stacked view of one agent's day | the five time columns; *unsure* and *not known* derived (§ 4.3) | first build |
| 5 | Sessions started | restarts and context clears | `sessions_started` | first build |
| 6 | Token usage and estimated cost | the request's second headline | § 7 | after § 7.2 |
| 7 | Reports received, and late reports | whether the picture itself was current | `late_events`; a total event count is not stored (it adds nothing a person reads) | first build (late only) |

### 8.2 How efficient we are

| # | Measure | What it tells a person | From | When |
|---|---|---|---|---|
| 1 | Time waiting on a person: the share of in-contact time, and the average wait per ask | the largest avoidable idle: agents stopped until someone answers | `blocked_ms`, `ask_wait_ms ÷ asks_answered` | first build |
| 2 | Turn errors by kind (rate limit, overloaded, …) and time stuck | capacity trouble, and when it bites | `turns_errored`, `stalled_ms`, `dim = error` | first build |
| 3 | Working share: working time over in-contact time | how much of an attended agent's day is work | `working_ms ÷ seen_ms` | first build |
| 4 | Tool failure rate | friction: failing commands, flaky tools | `tool_calls_failed ÷ tool_calls` | first build |
| 5 | Compactions | how often work is interrupted to make room | `compactions` | first build |
| 6 | Tokens and cost per turn; cache-read share of input | what a unit of work costs, and whether the cache is doing its job | § 7's columns over `turns` | with § 7 |
| 7 | Context fullness at compaction | whether agents run close to the limit | `compaction.start`'s `context_used_pct` — an **average of percentages**, not additive | later: needs a sum-and-count pair in the breakdown table |
| 8 | Helper duration | whether helpers are long or short jobs | `dim = helper_type`, `ms ÷ n`. A helper longer than 60 minutes is counted in full once its stop arrives (§ 5.2, *a late stop*) | first build (it falls out of the table) |
| 9 | Helper idle share | helpers that sit open doing nothing | `subagent.activity` gives the changes; a helper's idle time needs its own interval sum | later |

*Judged and not proposed:* **lines of code changed** (`cost.total_lines_added` is in the status-line
payload, DOCS-CITED). It is cheap under route B and it measures typing, not progress; it is left
out unless asked for.

### 8.3 How development style changes over months

| # | Measure | What it tells a person | From | When |
|---|---|---|---|---|
| 1 | Helpers per turn, and helper time over agent working time | the shift from one agent doing the work to an agent directing helpers | `helpers_started ÷ turns`, `helper_ms ÷ working_ms` | first build |
| 2 | Helper type mix | which roles are used, and how that moves (coder, reviewer, designer, …) | `dim = helper_type` | first build |
| 3 | Model mix | which models the fleet runs on, month by month | `dim = model` — the main conversation's model, from samples; helpers' models only with § 7 route A | first build (main), with § 7 (helpers) |
| 4 | Hours of day worked, and weekends | whether the fleet runs unattended overnight | `working_ms` by hour of day, a view on the page (§ 10.2), no new data | first build |
| 5 | Asks per turn | how much autonomy agents are given | `asks ÷ turns` | first build |
| 6 | Tool mix by family | the balance of reading, editing, running and connected tools | `dim = tool` | later: the closed list of built-in names has to be kept |
| 7 | Session length and turns per session | long-lived sessions against many short ones | `session.end`'s `duration_ms` and `turns` — averages, so a sum-and-count pair | later |
| 8 | Share of time running without a person | how unattended the fleet is | **Not derivable.** No event says whether a person is present. `UserPromptSubmit.source` separates a typed prompt from a scheduled wake-up (DOCS-CITED, `EVENT-SCHEMA.md` § 6.0) and is deliberately not read today. Reading it is a reporter change: one more enum on `turn.start`, no new process or send | later, and only by § 16, D6 |

### 8.4 What each candidate in the card turned out to be

Every candidate the cards named is in a table above. Two did not survive as worded: *time idle* is
split into *finished* (`idle_ms`) and *not known*, because the server can tell them apart and a
person means different things by them; and *share of time running without a person* is not on the
wire (§ 8.3, row 8).

---

## 9. The read API (card#16028)

### 9.1 Endpoints

Both under `['web', 'auth', 'mfa']` — the browser's session, as the stream's route is — and **not**
`fleet.read`: a feed token does not read stats. § 16, D2 decides whether every signed-in account or
only an operator's may.

**`GET /api/stats/series`**

| Parameter | Values | Default |
|---|---|---|
| `step` | `5m`, `1h`, `1d`, `1w`, `1mo` | required |
| `from`, `to` | UTC instants; snapped outward to the step's boundaries in `tz` | required |
| `tz` | an IANA zone name; used only by `1d`, `1w`, `1mo` | `UTC` |
| `agents` | a comma-separated list of `seat_id`s | all |
| `measures` | a comma-separated list from a closed list: § 4.3's columns, and § 7.7's from the pull request that creates those tables (PR 7) | required |
| `by` | `total`, `agent`, or a breakdown: `error`, `helper_type`, `model`; and `scope` from the pull request that creates the usage tables (PR 7) | `total` |

**`GET /api/stats/agents`** — the agents that have any row between `from` and `to`: `seat_id`, the
name the floor shows, whether the agent is retired, and (from PR 7) when its last usage request
was accepted (§ 7.5). It fills the page's filter.

A retired agent's history stays in every total, and the agent stays in the filter, marked *retired*.
(The live surfaces drop a retired seat at `retired_at`, `FLEET-STATE.md` § 4.10; history is the one
place it should remain, or last month's totals would change when an agent is retired.) This makes
the Stats page the one place an observer can read a retired agent's name: the floor no longer shows
it and the admin list is for operators. § 16, D2 asks about it.

### 9.2 The response

```json
{
  "step": "1h", "tz": "Europe/London",
  "from": "2026-12-27T00:00:00.000Z", "to": "2026-12-28T00:00:00.000Z",
  "collected": { "from": "2026-12-14T09:00:00.000Z", "through": "2026-12-28T14:05:00.000Z",
                 "gaps": [], "held_by": null, "as_of": "2026-12-28T14:07:12.000Z" },
  "buckets": [ { "start": "2026-12-27T00:00:00.000Z", "ms": 3600000, "collected_ms": 3600000 } ],
  "series": [ { "key": "total", "values": { "working_ms": [5400000], "helper_ms": [9000000] } } ]
}
```

- The server returns the **stored sums**. The page divides, and **it divides by the time that was
  collected**: `working_ms ÷ collected_ms` is the average number working. `collected_ms` is the sum
  of `stats_coverage_5m` over the bucket (§ 5.4). It is less than `ms` for the newest bucket at every
  step — the current hour, today, this month — and for a bucket that touches a gap. Dividing those
  by the whole `ms` would show the 2nd of a month at a fifteenth of the truth; treating them as not
  collected would leave today always blank. One place does each division, and a filter or a
  different grouping cannot return a wrong average.
- A day, week or month bucket also carries `label_date` (§ 4.5).
- `collected.held_by` is `null`, `job` or `catching_up` (§ 5.4).
- With `by=total` the server adds one derived member, `agents_with_working`: how many agents have a
  `working_ms` sum above zero in the bucket. It is the one figure a total cannot be divided out of,
  so the server counts it, per bucket, over the same rows and the same filter. With `by=agent` there
  is one series per agent and the member is absent.
- `collected_ms: 0` on a bucket means not collected (§ 5.4). The page never draws a value there.
- Times are the wire's `rfc3339_ms`, as on every other surface.

**The drill-down is the same endpoint**: one bucket's `from` and `to`, `by=agent`. A click on the
hour 14:00 asks for that hour by agent; a second click on an agent's row sets the filter to that
agent and the step one finer.

### 9.3 Limits

A request is refused with `422` and a sentence naming the limit when:

| Step | Longest range in one request | Rows read at most, for 50 agents |
|---|---|---|
| `5m` | 7 days (2,016 buckets) | ~100,000 |
| `1h` | 92 days (2,208 buckets) | ~110,000 |
| `1d` | 800 days | ~960,000 hourly rows |
| `1w` | 5 years | ~2.2 million hourly rows |
| `1mo` | 10 years | ~4.4 million hourly rows |

The last two rows are the weak point: a ten-year month chart for a 50-agent fleet reads millions of
rows. It cannot be reached for years, and the fix when it nears is a stored daily table in UTC for
the unfiltered total; it is named here and not built. The builder measures the `1d` row at 800 days
on a generated table before the page ships, and lowers the limit if it is slow on the sandbox.

Also: `throttle` at 240 requests a minute per session. One view is about ten requests (the total,
each breakdown panel, the overview, the agent list) and a pan fetches a screen each side for each,
so a few quick pans pass 60; 240 is four views' worth a minute, and the range limits above, not the
request count, are what bound the work. And a `5m` request for a range whose
five-minute rows have been purged (§ 4.6) is answered `422` with *detail before `<date>` is kept by
the hour*, which the page turns into switching the step.

---

## 10. The Stats page (card#16030)

Mockup: `ux-preview/07-stats.html`.

### 10.1 Where it is

`/stats`, a page of its own in the `['auth', 'mfa']` group, using the site's layout. The header's
nav gains **Stats** between *Lobby* and the floor's item (`layouts/app.blade.php`, `app-nav`), marked
`aria-current="page"` there. The page holds no live stream: it shows no attention count and no
health pill, as the admin pages do not. A header change runs the width sweep
(`tools/design/floor-chrome.browser.mjs`).

The view is in the address: `/stats?step=1h&from=…&to=…&agents=…&view=…`. A reload, the back button
and a shared link all return the same picture.

### 10.2 What is on it

On first load: **the last 24 hours at one-hour step, every agent**, in the viewer's zone.

Top to bottom:

1. **The controls.** Step: *5 min · 1 hour · 1 day · 1 week · 1 month*. Range shortcuts: *24 hours ·
   7 days · 30 days · 12 months*. The agent filter: a disclosure listing every agent with its
   character's face, with *all* and *none*. The range in words: *Sat 27 Dec, 14:00 — Sun 28 Dec,
   14:00 · your local time*.
2. **Four headline tiles** for the range shown: agents working (average), helpers started, time
   waiting on a person, and tokens (or *not measured yet*, until card#16029 ships).
3. **Agents and helpers** — the main chart. The average working as a line, *agents that worked* as a
   light band behind it, helpers running as a second line.
4. **Where the time went** — one stacked bar a bucket: working, finished, waiting on a person,
   stuck, unsure, and — hatched — not known.
5. **Tokens** — stacked by type, with estimated cost on a second scale. Until card#16029 ships this
   panel says so in a sentence and draws nothing.
6. **More** — smaller charts, two across: turns and tool calls; asks and the average wait; errors by
   kind; helpers by type; models; compactions; and *hours of the day* (a 7 × 24 grid of working time,
   read from the hourly series, over the range in view **up to the hourly step's limit of 92 days**;
   on a longer view the panel says *last 92 days of this range*).
7. **The overview strip**, fixed under the controls: the whole collected history, with a window on
   it showing the range in view. It is asked for at the finest of day, week and month step that
   § 9.3 allows for that much history: day step up to 800 days, week step after that.

All time charts share one horizontal axis and move together.

### 10.3 The interactions that were asked for

| Asked for | On the page |
|---|---|
| Choose the time step | the step buttons; changing the step keeps the centre of the view and adjusts the range to what the step allows |
| Slide left and right | drag any chart sideways, or drag the window on the overview strip; the arrow buttons move one screen. New buckets are fetched as they come into view, with one screen kept ready each side |
| Zoom, like a stock chart | the wheel (with the pointer on a chart) or a pinch zooms around the pointer between 24 and 300 buckets across. At either end the next step's button is highlighted with *switch to 1 day?*; the step never changes on its own, because the request is to move through time *for a given resolution* |
| Filter by agent | the filter, or click an agent's row in a drill-down |
| Click to drill down | a click on a point or bar opens a card beside it: that bucket's value for each agent, largest first, each with its face. A click on an agent there filters to it. *Show this hour in 5-minute steps* is the card's other action |

Hovering or focusing a bucket shows its values in a readout above the chart; the readout is the one
place a number is printed, so nothing is given only as a `title`.

### 10.4 Empty and broken states

| State | What the page shows |
|---|---|
| Nothing collected yet | The mascot with a sign: *Nothing counted yet. Counting starts when this server's stats job first runs.* No axes pretending to be zero. |
| The view is before the first collected bucket | the hatched band, *not collected — counting began 14 Dec 09:00*, and a button *go to the start* |
| The job has stopped | § 5.4's problem line, above the charts, in full, at every width |
| A request fails | the charts keep what they last drew, dimmed, with *Could not load 14:00–16:00 — retry*; never a blank that reads as zero |
| A limit is refused | the server's sentence, and the step that would work offered as a button |
| Tokens not measured | the panel's sentence (§ 10.2, 5) |
| An agent not known for the whole view | its row in a drill-down reads *not known*, not 0 |
| No agent known in a bucket (a server outage; every machine off) | the lines break there, with *not known* in the readout |
| (from PR 7) An agent's token usage has stopped arriving, or never arrived | the panel's sentence for that agent (§ 7.5), not a zero |
| JavaScript off | the layout, the heading and a sentence: *the charts need JavaScript*. As the floor today |

### 10.5 Keyboard, screen readers, narrow screens

- Each chart is one tab stop, a `role="group"` with a name (*Agents and helpers, 27 Dec 14:00 to
  28 Dec 14:00, 1 hour steps*). Inside it: ← and → move the focused bucket, Shift with either moves
  a screen, + and − zoom, Home and End go to the ends of what is loaded, Enter opens the drill-down,
  Escape closes it.
- Under each chart is a closed `<details>`, *Show as a table*: the same buckets and values as a real
  table. It is the complete non-visual form, and it is what a screen reader is pointed at.
- The readout is a polite live region; the problem line is the page's one `role="alert"`.
- Colour is never the only carrier: each series has a pattern or a marker shape as well, and the
  stacked bars' order is fixed and listed in the legend. Contrast is checked with the method
  `tools/design/state-chip-colours.py` uses, over the chart's tokens.
- `prefers-reduced-motion`: no glide on pan or zoom, no drawing-in animation.
- Under 700 px: one chart a row, the tiles two across, the filter and the drill-down as bottom
  sheets, the overview strip kept. One finger sideways pans the chart and up or down scrolls the
  page (`touch-action: pan-y`); two fingers zoom. Every press target is at least 44 × 44 px.

### 10.6 Keeping it Mezzanine

The visual direction is cute, whimsical and high-res (ruling of 2026-09-13). The page is the
building's **records room**:

- drawn in the site's own colour tokens, on the lobby's cream plaque for the chart faces;
- bars are rounded stacks, lines are drawn with round joins and a soft under-fill, the *not
  collected* band is a dust sheet;
- every agent appears as its own character's face (the floor's species and palette, through the
  painter's existing pure pose function), in the filter, the legend and the drill-down — the charts
  are about *these* agents, not about series A and B;
- the empty state and the loading state are a character holding a sign or carrying a ledger; one
  small drawing each, no animation loop;
- everything is vector, so it is sharp at any zoom and on any screen.

The whimsy is in the frame. The data marks themselves are plain, so a reading is never ambiguous.

### 10.7 Drawing the charts: a vendored library, or the project's own code

| | uPlot | Chart.js with its zoom plugin | ECharts | The project's own SVG modules |
|---|---|---|---|---|
| Licence | MIT — admitted by `asset-provenance.py` | MIT — admitted | Apache-2.0 — **not in the allowlist**; admitting it is an operator gate | first-party |
| Size (the package on the registry, read 2026-12-28 with `npm view <name> dist.unpackedSize`; the script a page would load is smaller and was not measured) | 0.5 MB | 6.7 MB, plus the plugin and its gesture library | 60 MB | an estimate: 25–35 KB of source over four modules |
| Pan and zoom like a stock chart | zoom by drag-select built in; pan and wheel-zoom are written by the caller | by plugin | built in, the closest to the request | written here (§ 10.8) |
| Click a point to drill down | by hooks | built in | built in | native: each mark is an element |
| The product's look, the characters, the dust-sheet band | a canvas with its own drawing; custom drawing through hooks | a canvas; themable within its marks | themable within its marks | whatever is drawn |
| A table and keyboard for every chart | built by the caller either way | built by the caller either way | partly built in | built by the caller |
| Tests | a browser | a browser | a browser | pure functions under `node`, as every other module here is tested |
| Upkeep | a pin, an attribution row, advisories | the same, three packages | the same, large | ours to maintain |

**Recommended: the project's own SVG modules.** Three reasons. The page needs three kinds of mark
(a line with a band, a stacked bar, a grid), not a charting toolkit. Everything else in the product
is drawn by its own code and tested as pure functions without a browser, and the pan-and-zoom
arithmetic already exists in spirit in `wire/camera.js`. And the parts that make this page worth
having — the faces, the honest *not collected* band, the table, the keyboard — are the caller's work
with any library. The cost is real: the gestures have to be written and felt, and a library's would
be more polished on day one.
*The fallback, named:* if the pan and zoom are not good after the first pull request that ships them
(PR 6, judged by the product owner on the sandbox), vendor **uPlot** for the time charts under
`public/js/vendor/`, with its attribution row and pin, and keep this page's frame, table and
drill-down. The modules below are split so that swap replaces one of them.
*SVG, not canvas:* at most 300 buckets are on screen (§ 10.3), so a chart is a few paths and a few
hundred rounded rectangles. SVG gives each mark a DOM element to click and focus, takes the
stylesheet's tokens, and stays sharp.

### 10.8 Modules

All under `public/js/stats/`, loaded only by `/stats`, versioned by the existing import map.

| Module | Pure? | Job |
|---|---|---|
| `stats-scale.js` | yes | time-to-pixel and value-to-pixel scales, tick choice, the pan and zoom arithmetic and its clamps |
| `stats-model.js` | yes | a response into series ready to draw: the divisions of § 9.2, stacks, the *not collected* spans, the drill-down's rows, the table's rows |
| `stats-view.js` | no | builds and patches the SVG for one chart from a model; the one module a library would replace |
| `stats-page.js` | no | the controls, the address, fetching and the cache of loaded ranges, the gestures and the keyboard, the overview strip |

Page weight: the page loads these, `wire/clock.js`, the character painter's pose function for the
faces, and the site's one stylesheet. No library, no font, nothing from another site.

---

## 11. Tests and proof

Each new check is seen failing once on a planted defect before it is trusted.

| What must hold | The check | The planted defect |
|---|---|---|
| A bucket computed twice is the same rows | run the job over a stretch twice; compare the tables | make the write an `INSERT … ON DUPLICATE KEY UPDATE x = x + ?` |
| Time in state adds up | for every agent and bucket, the five time columns never exceed the bucket, and `working + idle + blocked + stalled ≤ seen` | start each agent's range from *idle* instead of its real state |
| A state that lasts across empty buckets is counted in each | an agent set `working` once, then silent for an hour: twelve buckets of 300,000 ms | read only transitions inside the range |
| A helper open across three buckets is split by overlap | one dispatch call, 12 minutes | count the whole duration in the opening bucket |
| An hour equals its twelve buckets | sum and compare, every additive column | roll up before the last bucket is written |
| The purge waits for the job | set `collected_through` to ten days ago with 20-day-old source rows; a purge pass deletes nothing received after the position | drop the clamp |
| The purge is unchanged while the job is healthy, and on a host that never ran it | the existing `PurgeTest`, plus a case with no position row | apply the clamp when the row is absent |
| *Not collected* is never zero | a response over a gap gives its buckets `collected_ms: 0` and no value | return zeros |
| The newest bucket is partial, not wrong | on the 2nd of a month, the month bucket's `collected_ms` is about two days and the page model's average divides by it | divide by `ms` |
| A fold stall is a gap, not a frozen state | hold one agent's fold three hours **with the sweep running** and a call open, release it: that agent has no `seen_ms` and no `helper_ms` from the stall's start to the end of the first run after release, and every other agent is collected as usual | count the behind agent's time |
| One stuck fold holds nothing else back | the same set-up: `stats_collected_through` keeps moving | wait for the fold |
| A server outage is not recorded as work, by an agent or its helpers | an agent `working` with three helpers open, then no batch for five hours, then the helpers closed: `working_ms`, `seen_ms` and `helper_ms` all stop 300 s after the last batch | apply the rule to states only |
| Time in contact that is no named state is *unsure*, not *not known* | an agent rendered `unknown` for an hour with heartbeats arriving: `seen_ms` is the hour, the four named columns are zero, and the page model's *unsure* band is the hour | leave `unknown` out of `seen_ms` |
| A long helper is counted in full once it stops | a dispatch call closed by the sweep at 60 minutes, its real stop at three hours: after the next run, `helper_ms` over the three hours is three hours | do not revisit |
| An agent's time before a rebuild is not known, in a first fill too | a `rebuild` transition inside the held range, a first fill: no time column for that agent before it | count it |
| An agent quiet at the start of a fill gets its real state | an agent whose first held transition is a day after the stretch: its state is that row's `from_render_state` | fall back to the current state |
| A held-back purge is counted | the position ten days old with 20-day-old rows: `purge_backlog_rows` counts them, and `fleet.stats` is `stalled` | count the backlog against the clamped boundary |
| The event-derived tables purge together | same set-up: no row of `sessions`, `attention_requests` or `intern_species` newer than the position is deleted, and no `calls` row whose `closed_received_at` is after it | clamp only the tables the job reads |
| A count cannot stop the collection | one bucket holding 70,000 late events is written | a two-byte column |
| A repair after a rebuild is refused | a `rebuild` transition newer than the stretch: the command refuses and writes nothing | run it |
| A stopped job is said in words | `collected_through` 20 minutes old: the page model yields the problem line with the time | a threshold of a day |
| A limit bites | a `5m` request for 8 days is `422` naming the limit | no limit |
| Stats are not readable with a feed token, nor before the second factor | the three refusals of `AT-D2-19`'s shape against `/api/stats/series` | put the route in the `fleet.read` group |
| No private text reaches the tables | a fixture with a title, a descriptor, a command and an `mcp__private__tool` call: no stats table holds any of those strings | store the tool's name as it arrives |
| Day buckets follow the viewer's zone | the same hourly rows asked for in `UTC` and in a zone 8 hours away give different day sums and the same total | ignore `tz` |
| Pan and zoom arithmetic | `stats-scale.js` under `node`: a zoom keeps the pointer's instant under the pointer; the clamps hold at 24 and 300 | zoom around the centre |
| Every chart has its table | each chart's model yields table rows equal to its drawn buckets | omit the last bucket |
| (card#16029) Usage is the sum of what arrived | three `delta` requests for one agent, two helper types on one model: the bucket rows hold the sums by scope and model | overwrite instead of add |
| (card#16029) *Stopped* is not zero | an agent with turns and no usage request for 20 minutes: the page model yields the *stopped arriving* sentence | draw zero |
| (card#16029) A rotated token reaches the exporter | run the installer's rotation on a seat with Mezzanine's telemetry settings: the header holds the new token | rewrite the reporter's config only |
| (card#16029) A malformed metrics body leaves no trace of its content | a body that fails to parse and holds an e-mail address: `400`, a counter moves, and the address is in no log file and no table | log the body on a parse error |
| (card#16029) The installer leaves someone else's telemetry setup alone, and removes its own | a settings file whose exporter endpoint is not one of the seat's sites: nothing changes and it says so; one whose endpoint is: uninstall removes it | overwrite the first; leave the second |
| (card#16029) Attributes outside the allowlist are stored nowhere | a metrics body with an e-mail attribute: no table and no log line holds it | store the attribute map |

**Proof per pull request:** the PHP suite; `python3 tools/design/verify-fleet-state.py` for each one
that amends that document; for the page, before-and-after screenshots at 1,400 × 1,000 and
390 × 844 and the width sweep; for the job, its measured run time on the sandbox and the row counts
after the first fill; for any reporter change, `bin/reporter-version-guard.py` and § 7.8's measured
figures.

---

## 12. The build, in small pull requests

Each ships something that is used: none adds code nothing reads.

| # | Pull request | Card | After | May run beside | What it proves |
|---|---|---|---|---|---|
| 1 | The five-minute and hourly tables, the breakdown tables, `stats_coverage_5m`, `stats_gaps`, `stats_behind`, the `calls (is_dispatch, closed_received_at)` index; `mezzanine:stats` with `--from/--to`, `--status` and `--skip-to`; the schedule line, whose first runs are the first fill; the purge's clamp over the event-derived tables, the unclamped backlog count and the two new plan rows; the two `stats` fields of the fleet health object, the floors' health-line row and the lobby's reading. | 16028 | — | 4 | history exists and outlives the purge; a stopped job is said on the lobby and the floors; § 11's collection and purge rows; the job's measured cost |
| 2 | `GET /api/stats/series` and `GET /api/stats/agents`, with the limits and the auth. `measures` admits § 4.3's columns only; § 7.7's are admitted by PR 7, with their tables | 16028 | 1 | 4 | the page's data is correct before any chart exists; a person can read it with a browser |
| 3 | `/stats`: the nav item, the controls, the address, the main chart (agents and helpers) with its table, the empty and broken states, the problem line. Step buttons and range shortcuts move through time; no drag yet. | 16030 | 2 | 4 | the request's first sentence is met end to end |
| 4 | The measurement of § 7.2, written into `EVENT-SCHEMA.md` § 6.0 and § 17 with its fixtures. No product code. | 16029 | — | 1, 2, 3 | which token route is real; D3 can be answered with numbers |
| 5 | The other charts: where the time went, the *More* panels, hours of the day, the headline tiles | 16030 | 3 | 6, 7 | § 8's first-build measures are visible |
| 6 | Drag to pan, wheel and pinch zoom, the overview strip, the keyboard, the drill-down card and click-to-filter | 16030 | 3 | 5, 7 | the stock-chart interactions; the product owner judges the feel (§ 10.7's fallback is decided here) |
| 7 | Token collection by the route D3 chose: the receipt (route A) or the wire members (route B), `stats_usage_*`, the installer or reporter change with its version step and measured cost | 16029 | 1, 4, **and D3's answer** | 5, 6 | token numbers arrive and are correct |
| 8 | The tokens chart and tile, and the per-turn measures | 16030 | 2, 7 | — | the request's second sentence is met |
| 9 | The narrow-screen pass and the width sweep rows for `/stats` | 16030 | 5, 6 | 8 | § 10.5 at 390 × 844 and 844 × 390 |

1 → 2 → 3 is the spine. 4 starts on day one beside it, because its answer gates 7. 5 and 6 touch
different modules (`stats-model.js` and the Blade view against `stats-page.js` and `stats-scale.js`)
and one stylesheet; each adds its rules in a block of its own.

---

## 13. What could falsify this, and what is deliberately not defended

| Hazard | What catches it |
|---|---|
| The job double-counts after a crash | replace-not-add, and § 11's first row |
| A frozen fold is recorded as hours of *working* | the agents the fold is behind on are *not known* for the stall and one run after it (§ 5.2, step 2) |
| A server outage is recorded as hours of work, by agents or helpers | known time needs a batch in the last 300 s (§ 4.3), for state and helper time alike |
| A long helper vanishes from the chart at 60 minutes | the late-stop revisit (§ 5.2) |
| The newest bucket reads low or blank | `collected_ms` (§ 5.4, § 9.2) |
| The purge deletes uncollected history, or a rebuild meets half-purged tables | § 5.3's clamp over every event-derived table, and its checks |
| The held-back store grows unseen | the unclamped backlog count and `fleet.stats` (§ 5.3, § 5.4) |
| A dead job reads as a quiet fleet | § 5.4; § 11's rows on *not collected* |
| A chart request scans years | § 9.3 |
| A private string is stored | the tool-family rule, the attribute allowlist, and § 11's fixture |
| Totals change when an agent is retired | § 9.1 keeps retired agents in history |

**Known costs, stated and not defended.**

- **Only counts survive a delay** (§ 4.1.2). Delayed reports are counted on arrival, marked by
  `late_events`; the stretch itself is *not known*.
- **A machine that is switched off reads *not known*, not zero.** Overnight, with every agent's
  machine off, the headline line has a gap where a person might expect zero. The server cannot tell
  *off* from *cut off*. This is the consequence of recording what the server knew; it is reported to
  the dispatching seat as the one place *not known* may not be what a viewer wants.
- **A fold stall shorter than the job's five minutes can go unseen.** The job tells that the fold is
  behind only when it runs. A stall that begins and ends between two runs is collected as the state
  rows say, mis-timed by up to its own length.
- **The gap after a stall is longer than the stall**, by up to one run's stretch.
- **A fold stall before the first deploy** is in the first fill as the state rows say (§ 5.5).
- **The job and the fold both stopped while reports kept arriving** is two faults at once and is
  not defended: the job was not running to see the fold behind.
- **Known time ends five minutes after the last batch**, where the floor shows the agent until the
  sweep's next pass marks it *gone quiet*. The two agree to within the sweep's cadence.
- **While a helper runs past 60 minutes** it is missing from the chart until its stop arrives, and
  its agent's own state for that time is not corrected (§ 5.2).
- **Under `delta`, a lost usage request is lost and a retried one may count twice** (§ 7.5).
  Neither is measured.
- **The server's own resolutions of an ask** are not events and are in neither `asks_answered` nor
  `ask_wait_ms` (§ 4.3). `blocked_ms` still holds the whole wait.
- **After `mezzanine:rebuild`, the stats already written for earlier time stand and cannot be
  repaired**, and time not yet collected before the rebuild is *not known* (§ 5.2, § 5.5).
- **Under route A a seat's usage is on one site**, and a seat that already exports telemetry
  elsewhere reports none (§ 7.5).
- **A helper whose stop was lost stays open until the server gives up on it**, 60 minutes after it
  opened, so its time is over-counted by up to that. It is what the floor showed too.
- **Day boundaries in half-hour zones** are rounded to the hour (§ 4.5).
- **`model` mix is the main conversation's** until token collection by route A exists.
- **Two servers' clocks.** Everything is on this server's clock; if it is wrong, the buckets are
  wrong with it, as every other time in the product would be.

---

## 14. Amendments to the ratified documents

| Document | Change | Carried by |
|---|---|---|
| `FLEET-STATE.md` § 1.2, *Historical analytics beyond the retention window* | narrowed: reversed as a product non-goal by the ruling of 2026-12-28 | **this change** |
| `FLOOR.md` § 1.2, *Historical views, charts, trends* | narrowed to the floor and the lobby; the Stats page is pointed at | **this change** |
| `FLEET-STATE.md` § 1.2, same row | its sentence "**Nothing of it is built**" becomes false when the store ships, and is rewritten to say what is | PR 1 |
| `FLOOR.md` § 1.2, same row | "which is not built" becomes false when the page ships | PR 3 |
| `FLEET-STATE.md` § 2.1 | a row for `mezzanine:stats` | PR 1 |
| `FLEET-STATE.md` § 8.2.4, `FLOOR.md` § 4.1 and § 5.3 | the health object's two `stats` fields; the lobby's reading and the floors' health-line row for them | PR 1 |
| `FLEET-STATE.md` § 6.4 | the DDL of the new tables and the new `calls` index | PR 1 (PR 7 for `stats_usage_*`) |
| `FLEET-STATE.md` § 6.7 | retention rows for the stats tables; the purge's clamp as a fourth line of the retention chain; the backlog's unclamped count | PR 1 |
| `FLEET-STATE.md` § 6.8, § 12 | the measured row costs; every new number | PR 1 |
| `FLEET-STATE.md` § 9 | the stats routes' gate | PR 2 |
| `FLOOR.md` § 4.2 | the nav's new item | PR 3 |
| `EVENT-SCHEMA.md` § 6.0, § 17 | the MEASURED rows and fixtures | PR 4 |
| `EVENT-SCHEMA.md` § 6.11 or a new receipt section; § 14 | route B's members, or route A's route | PR 7 |
| `fleet-reporter/UPDATES.md`, `INSTALL*.md`, `docs/CREDENTIAL-ROTATION.md` | the version row, the install step, the second place a token is written (route A) | PR 7 |
| `docs/ATTRIBUTION.md` | only if § 10.7's fallback is taken | PR 6 |

**Two statements this change leaves standing and reports.** `FLEET-STATE.md` § 6.7 describes a
table-size alarm, `store_size_alarm`, raised when `events` passes 20 GB. No code raises it
(`grep -rn store_size_alarm server/app server/routes server/tests bin` prints nothing). It is that
document's owner's to build or strike; this plan no longer relies on it. And: `plan-15935-delight.md` (lines 193 and
879 at `c07e8252`) cites the non-goal "no roll-up table and no trend history" as the reason its
24-hour headlines store nothing. Its own claim — that slice stores nothing — is still true. Its
sentence that the non-goal *stands* is no longer so. It is another plan's text and is reported to
the dispatching seat, not edited here.

---

## 15. Conditions that cross a boundary

| Condition | Who declares it | Who checks it | What neither end can verify alone |
|---|---|---|---|
| The harness's status-line and metric payloads have the shape § 7.1 cites | the vendor's reference | § 7.2's measurement, then `bin/harness-fixture-drift.py` over the vendored fixtures | a harness update between measurements; the existing drift guard reds on a changed fixture, not on a changed live payload |
| (route A) A metrics request belongs to the seat its token names | the installer, which writes the header | the receipt, by the token | that the settings file was not copied to another machine: the same limit the batch ingest has |
| (route A) Identifying attributes are not kept | the receipt's allowlist | § 11's fixture | what the harness sends in transit; only the installer's variables reduce that |
| The fold was current for an agent over a stretch | the fold's cursor columns | the job, each run (§ 5.2, step 2) | a stall that begins and ends between two runs |
| (route A) Each usage request is delivered once | the harness's exporter | nobody: the server adds what arrives | a lost request, and a retry of one already taken (§ 7.5) |
| The job has finished a stretch before the purge deletes it | `stats_collected_through` | the purge's clamp | — |
| The browser's zone name is one the server's zone database knows | the browser | the server refuses an unknown name with `422` | a zone the two databases define differently for a past date |

---

## 16. Decisions only the product owner can make

Each has a recommendation, and the plan is written to it. Nothing waits on D1 or D2 to start; PR 7
waits on D3.

**D1 — How long to keep each resolution.**
Storage is small either way (§ 4.7); the choice is how far back full detail reaches.
- *(a) Five-minute detail for 90 days, hourly for good.* Last spring is visible by the hour, not by
  the five minutes. About 0.1 GB steady for 12 agents.
- *(b) Five-minute detail for 400 days, hourly for good.* A day this December can be laid beside the
  same day last December at full detail. About 0.44 GB steady for 12 agents.
- *(c) Everything for good.* Nothing is ever lost; the five-minute tables grow by about 0.4 GB a
  year for 12 agents, without end.
**Recommendation: (b).**

**D2 — Who may open the Stats page.**
Every other browser page is open to any signed-in account that has passed the second factor; the
admin console is for operators only.
- *(a) Every signed-in account.* An observer sees the same charts as an operator.
- *(b) Operators only.* An observer sees no Stats item in the header.
- *(c) Everyone sees activity; only operators see tokens and cost.* The tokens panel and tile are
  absent for an observer.
**Recommendation: (a) now, and (c) when token cost ships** — cost is the one figure on the page that
is about money rather than activity. The plan's routes are written so either is one middleware line.

*Added after the design review — a consequence of (a) and (c), and one more question.* History keeps
retired agents (§ 9.1), so under (a) or (c) an observer can read a retired agent's **name** in the
filter and the drill-down. No other page shows it to them: the floor drops a retired agent, and the
admin list is for operators. Under (b) the question does not arise.
- *(i) Show the name to everyone who may open the page.* Example: the filter lists *Tansy —
  retired*.
- *(ii) Show the name to operators only.* An observer sees *a retired agent* in the filter and the
  drill-down, and the totals still include it.
**Recommendation: (ii).** It keeps the totals whole and gives an observer nothing the rest of the
product withholds.

**D3 — How token usage is collected, and what it may cost on agents' machines.**
This is asked again, with numbers, when § 7.2's measurement is in. The shape of the choice, with the
consequences the design review found stated in each:
- *(A) Turn on the harness's own usage export, pointed at Mezzanine.* Nothing is added to the
  reporter's work. Each seat runs the installer once. Gives tokens for the agent and for its helpers
  separately, by model, and cost. Four consequences:
  - **One site only.** The harness has one export destination. A seat that reports to two Mezzanine
    sites (production and the sandbox) has its token usage on one of them; the other says *token
    usage is not reported to this site*. Example: an agent on both sites shows 1.2 million tokens
    today on production and that sentence on the sandbox.
  - **The account's e-mail address is sent to this server once a minute, and that cannot be turned
    off.** The harness attaches it to every export. Mezzanine keeps none of it — not in a table, not
    in a log, not when a request is malformed — but it does travel, over TLS, to the Mezzanine site.
  - **The figures are what arrived, not a ledger.** Each request carries the usage since the last
    one. A request lost while this server is down is lost; a request the harness sends twice may be
    counted twice. How often either happens is not known until it is measured. When usage stops
    arriving from an agent the page says so, and does not draw zero.
  - **A seat that already exports its telemetry to someone else is left alone** and reports no
    usage here.
- *(B) A reporter update that copies a few more numbers out of the status line it already reads.*
  Every seat updates its reporter. Estimated under 0.1 ms a render and 150 bytes a minute. Gives
  estimated cost; no exact token totals, and helpers are not separate. It reaches **every** site the
  seat reports to, and sends no e-mail address.
- *(C) The reporter reads the transcript at the end of each turn and helper.* Exact for everything,
  on every site. It is new file reading on the agent's machine on every turn.
- *(none) Ship the Stats page without tokens.*
**Recommendation: (A) if the measurement confirms it, within § 7.8's ceiling, and if both the one-site
limit and the e-mail address in transit are acceptable; otherwise (B). Not (C)** unless exact helper
tokens are wanted enough to accept work on every turn. If either of (A)'s first two consequences is
not acceptable, the answer is (B), and that can be said now, before the measurement.

**D4 — Is a fleet-wide seat update acceptable for this, and when.**
(A) needs every seat to run the installer once; (B) needs every seat to update its reporter. Both are
announced the way every reporter update is. The cost ceiling such an update must meet is § 7.8's:
no new process, file read or send; at most 200 bytes on an event already sent; at most 0.1 ms a
status-line render; and for (A), no harness cost outside the measurement's own spread.
Example: a seat on reporter `0.11.4` runs `node install.js` once; under (A) its settings file gains
six variables and its reporter's hooks do exactly what they did, under (B) each status-line render
copies six more numbers.
**Recommendation: yes, once, at that ceiling, bundled with the next reporter update that is going
out anyway,** so seats are asked to update one time and not two.

**D5 — The words.** *Helpers* (not *subagents* or *interns*) on this page, following card#15935's
D4; *waiting on a person*, *stuck*, *finished* for the states, following that plan's wording table.
Two more, changed by the design review:
- ***unsure*** — the agent was reporting and the server could not say which of the other states it
  was in. Example: its turn ended while a background build was still running. It is card#15935's
  word for the same state on the floor.
- ***not known*** — the server had no way to know: no reports were arriving (the machine off or cut
  off, or this server down), the agent's reporter is switched off, or the server was behind on that
  agent's reports. It is drawn as a gap, never as zero. It replaces the first draft's *out of
  contact*, which was untrue for an agent that was in contact.
**Recommendation: accept;** each is a one-line change later.

**D6 — Measures that need new work on the agent's machine.**
Nothing in the first build does. Two later measures would, and neither is assumed:
- *Share of time running without a person* (§ 8.3, row 8): the reporter would read one more member
  of a payload it already parses at each prompt, and send one more enum on `turn.start`. No new
  process, file read or send; the cost is one property read per prompt, unmeasured.
- *Exact helper tokens by transcript* (§ 7.4, route C): a file read and parse per turn and per
  helper stop, unmeasured.
**Recommendation: neither now.** Ask again for the first when the first build has been used for a
month; the second only if D3's answer leaves helpers' tokens unknown and they are wanted.

---

## 17. What was validated, and what was not

**Read at the source for this plan** (at `c07e8252`): the migrations that define `events`, `batches`,
`seat_state`, `sessions`, `calls`, `attention_requests`, `seat_state_transitions` and the purge
indexes; `Purge.php`'s plan and `boundaryFor()`; `PlaneClock.php`; `routes/console.php`,
`routes/web.php`, `routes/fleet.php`; `bin/supervision.sh`'s crontab render; the layout's header;
`UtcTime.php` and `local-times.js`; `asset-provenance.py`'s licence table and asset trees;
`fleet-reporter.js`'s `statuslineMain()` and `sampleContext()`; `UPDATES.md`'s ledger;
`EVENT-SCHEMA.md` § 6.0's fact table and the field tables of §§ 6.1–6.15; `FLEET-STATE.md` §§ 1.2,
2.1, 6.7, 6.8. For the revision: `StateRecompute.php`'s transition insert, `SeatFacts::foldLagMs()`,
`Purge::PLAN` and `pass()`'s backlog count, `Projector::resolveRequests()`,
`RebuildCommand`'s `reset()` and marker row, `Derivation::STALE_AFTER_S`, `config/database.php`'s
strict mode, `EVENT-SCHEMA.md` § 3.1 *Sites*, `docs/VERSIONING.md`'s wire rule 3, and
`FLEET-STATE.md` § 8.2.4. For the second revision: both writers of `orphan_due_at`
(`Projector.php:657`, `:829`), the late-completion update (`:780`), the sweep's orphan close and its
`owesRow`, and the one caller of `healthLine()`. The two vendor pages in § 7.1 were fetched on 2026-12-28.

**Run:** `python3 tools/design/verify-fleet-state.py` and `python3 tools/design/verify-floor.py`,
the two design-doc verifiers that cover the two documents this change amends. Both were seen failing
once on this change (a link to this file before it existed) and pass with it.

**Not verified.**

- **Nothing was measured on a seat.** Every harness fact in § 7.1 is DOCS-CITED or UNVERIFIED as
  marked, and the OpenTelemetry row was read through a summarising fetch of half the page.
- **No query was run and no table was built.** § 4.7's row sizes, § 5.6's run cost and § 9.3's row
  counts are arithmetic. The seat count was not read (§ 3).
- **That added health fields move no `feed_version`** is the design review's reading of
  `FLEET-STATE.md` § 8.1; this plan did not re-read it.
- **How the lobby's `indicators()` builds its rows**, and so how small its change is (§ 5.4).
- **The installer's settings guard** and what it allows in the `env` block (§ 7.5): the review's
  reading.
- **How the harness's exporter behaves under `delta`**: whether it retries, what a retry carries,
  how large a body is (§ 7.5). Nothing about it is measured.
- **That a late stop always sets `late_completed`** was read at `Projector.php:780` only; the
  builder confirms no other path moves a closed dispatch call's `closed_received_at`.
- **How fast a real backlog drains** through the scheduled first fill.
- **That `JSON_VALUE` over `events.data` uses the plans assumed** on MariaDB, where `JSON` is
  `LONGTEXT`.
- **The chart libraries' loaded sizes.** The figures in § 10.7 are the registry's package sizes.
- **The mockup** was written as self-contained, network-free HTML and was not opened in a browser.
- **No PHP suite, browser tool or reporter selftest was run**, by instruction: the host is loaded.
- **The feel of pan and zoom** cannot be designed on paper; PR 6 is where it is judged.

---

## 18. The design review, finding by finding

Two rounds of independent review. Each finding was checked against the source before the plan
changed; none was declined. Round 2 was answered by **removing** mechanism where it could be: the
plan no longer reconstructs what happened while the server did not know.

**Round 2**

| Finding | What was done |
|---|---|
| F1 the helper ceiling is never renewed; a long helper vanishes at 60 minutes | § 5.2, *a late stop*: the truth about `orphan_due_at` is stated, and the job revisits the helper's buckets when its real stop arrives. The 60-minute cap as a bare known cost was rejected there. The index is re-decided on its real reason and becomes `calls (is_dispatch, closed_received_at)` |
| F2 helper time ignored the contact rule | § 4.3: one known-time rule for state time and helper time alike |
| F3 the cause-time rule failed in two ordinary cases | **Removed.** § 4.3's first rule and the join to cause events are gone. A fold stall is *not known* for the agents it held (§ 5.2, step 2). The job no longer waits for the fold at all, so the fold's floor, `held_by: fold` and the promise that a stall "is collected as what the agents were doing" are gone with it |
| F4 no band for `unknown` and `catching_up`; `disabled` read as out of contact | § 4.3: *unsure* is `seen_ms` less the four named states; `disabled` is *not known*; § 16 D5 has both words |
| F5 the installer could not update its own telemetry settings | § 7.5: it owns the settings whose endpoint is one of the seat's sites, and updates or removes them on rotation, site change, `remove-site` and uninstall; *usage stopped* is shown apart from zero |
| F6 `cumulative` grows without bound | § 7.5: `delta`. **Removed:** `usage_series`, the series digest, the start-time key and the reset rule. `delta`'s two costs are stated, unmeasured, in § 7.5, § 13 and D3 |
| 1 the lobby would say nothing | § 5.4: the lobby's `indicators()` gains the reading; named, not read |
| 2 one health field is not enough | § 5.4: `stats_last_run_at` |
| 3 the first fill skipped the rebuild check | § 5.2: one rule for every run — an agent's time before its newest rebuild is *not known* |
| 4 the reset rule | gone with F6 |
| 5 first-fill cost | the transition join is gone with F3; the helper read has its index (§ 5.2); § 5.6 says the run time is unmeasured |
| 6 no tie-break | § 4.3: `(at, id)` |
| 7 hours of the day over 12 months | § 10.2: capped at the hourly step's 92 days, and says so |
| 8 `by=scope` in PR 2 | § 9.1: admitted by PR 7 |

**Round 1**

| Finding | Where it is answered |
|---|---|
| B1 several cumulative series shared one differencing key | superseded in round 2 (F6): `delta` export, so nothing is differenced. The `other` scope stays (§ 7.7) |
| M1 a fold stall was collected as one frozen state, and the repair did nothing | superseded in round 2 (F3): the stall is *not known*; § 5.5 says repair does not recover it |
| M2 a server outage read as work; delayed work's time was lost and the plan said otherwise | § 4.3's known-time rule, extended in round 2 to helper time (F2); § 4.1.2 and § 13 say plainly that only counts survive a delay |
| M3 the clamp hid its own backlog, and the size alarm does not exist | § 5.3 (unclamped backlog); § 5.4 and PR 1 (the `stats` health field); § 14 reports the alarm |
| M4 only four tables were clamped | § 5.3: every event-derived plan table, and `closed_received_at` for `calls` |
| M5 one exporter, several sites; an existing telemetry setup | § 7.4, § 7.5, § 16 D3 |
| M6 partly collected buckets | § 5.4, § 9.2: `collected_ms`, stored in `stats_coverage_5m` |
| 1 the starting state | § 5.2, step 3 |
| 2 no position yet; `--to` past the collectable time | § 5.2, step 1 (the scheduled job is the first fill); § 5.5 |
| 3 repair after a rebuild | § 5.5 refuses it; the late-close half is now the revisit of § 5.2 |
| 4 `--skip-to` | § 5.3 |
| 5 two-byte counts | § 4.3: four-byte everywhere; § 4.7 re-sized |
| 6 asks that were not answered | § 4.3: filtered by resolution; the server's own resolutions are a known cost in § 13 |
| 7 half-hour zones' labels; `CONVERT_TZ` | § 4.5 |
| 8 the overview strip past 800 days | § 10.2 |
| 9 the throttle | § 9.3: raised to 240, the smaller of the two fixes — several `by` values in one request would change the response's shape for every caller |
| 10 retired agents' names | § 9.1; § 16 D2's addition |
| 11 the reason in the problem line | § 5.4, § 9.2: `collected.held_by` (its `fold` value went in round 2) |
| 12 PR 2's `measures` | § 9.1, § 12 |
| 13 sentences that go stale | § 14 |
| 14 the account e-mail | § 7.1, § 7.5, § 11, § 16 D3 |
| Hygiene: the count of counts | § 4.7 |
| The stats tables need a purge order | § 4.6 |

