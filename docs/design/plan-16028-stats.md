# Plan — the stats system: the store, token usage and the Stats page (card#16028, card#16029, card#16030)

**Status:** designed over four rounds of independent review and the operator's three rulings of
2026-12-29 (§ 16). The reviews and what became of each finding are in the comments of card#16028.
**Built: rows 1, 2, 3, 5 and 6 of § 12** — the store, the collection job, the purge's clamp and the health
fields; the read API of § 9; the Stats page's first slice (§ 10.9); its other charts (§ 10.10); and
its interactions (§ 10.11).
Nothing else here is. Two rows of ratified documents were amended with the first version of this
file, because the request reverses them: `FLEET-STATE.md` § 1.2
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
| A reporter change moves `REPORTER_VERSION` (`0.11.5` today) and the server's `CURRENT_REPORTER_VERSION`, adds a ledger row, and every seat applies it. | `fleet-reporter/UPDATES.md`; `app/Ingest/SchemaVersions.php:63`; `bin/reporter-version-guard.py` |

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
the five-minute rows have a shorter life than the hourly ones (§ 4.6).
*Rejected — five minutes only, everything else computed on read.* It is one table fewer, and it makes
the retention of fine detail and the reach of long charts the same number.
*Rejected — stored day, week and month rows.* A day is a different span for a viewer in another time
zone, and the product stores no zone (§ 4.5). Three more tables would also be three more things to
keep equal to the first.

**4.1.2 One clock and one meaning: the server's, and what the dashboard showed.** A Stats figure
means **what the dashboard showed at that time** (decided by the operator, 2026-12-29; § 16). A
bucket holds what the server *received or observed* in those five minutes: an event is counted at
its `received_at`, a helper is measured from its call's `opened_received_at`, and a state lasts from
one transition's `at` to the next. **Nothing is corrected afterwards, by any rule.** Where the floor
was wrong or blind, the stats are wrong or blind in the same way.
*Why:* the product's standing rule is that a duration is never computed from a seat's own clock
(`FLEET-STATE.md` § 3.3, § 4.7; `FLOOR.md` § 2.4). The projections already carry server times, so
the job pairs nothing and re-implements none of the fold. And a bucket is **final as soon as time has
passed it**: nothing received later changes an earlier bucket. That is what makes the collection
simple and the purge invariant short (§ 5.3), and it is why a scheduled run, a first fill and a
repair of the same stretch give the same rows while the fold keeps up. The counts are read from
`events`, which the ingest writes, so a fold that is behind loses none of them; what it does lose is
stated in § 13.
*What it means in practice, stated:*

- **A helper that sends nothing for 60 minutes reads as gone from the 60-minute mark of its
  silence**, because the server drops it from the floor then (§ 5.2) — unless its agent is waiting for a
  person and it was launched, or started a command, since that agent's last wait ended
  (`FLEET-STATE.md` § 4.6, card#16149): the floor keeps it, and it counts, through the wait. If its agent's own turn has
  ended, the agent reads *finished* or *unsure* from that mark too. It counts again from its next
  command, which puts it back on the floor (card#16148). Until card#16106 the 60 minutes
  ran from the helper's start, so figures collected before it count a helper for at most its first
  hour; they stay as recorded, and the page says so (§ 10.2).
- **Only the counts survive a delay.** When an agent's reports are delayed (its machine was cut
  off), the counts land in the bucket the reports arrive in, which carries `late_events` and is
  marked on the page: *reports arrived late — the counts include earlier work*. The stretch itself
  reads *away*, as the floor showed it. An agent that really worked eight hours while disconnected
  shows eight hours away and one marked bucket of counts.
- **A stalled fold is recorded as the state it froze**, for as long as the floor showed that state,
  and the changes the fold makes when it recovers are recorded at the time it makes them. A helper
  that starts meanwhile is counted in *helpers started* when its report arrives, and its time is not
  (§ 13).

*Rejected — bucket by when the agent says it happened* (`event_time`, corrected by the batch's
measured skew). It places delayed work exactly. It also means any bucket of the last eight days can
change (the spool holds eight days, `EVENT-SCHEMA.md` § 11.3), every start has to be paired with its
end a second time outside the fold, and the stats would disagree with what the floor showed at the
time.
*Rejected — correct the record afterwards to what the agents were really doing.* The first three
drafts did: they revisited collected buckets when a helper's late stop arrived, kept a list of fold
stalls, and recorded the time in doubt as *not known*. Each correction needs a stored fact about
when the server was wrong, which the server does not have at the time, and three design reviews each
found the corrections false in ordinary cases. The operator ruled the ambition out.

**4.1.3 Every stored column is additive.** Counts, and milliseconds of time. Nothing stored is an
average, a percentage, a maximum or a distinct count, so an hour is the plain sum of its twelve rows,
a day the sum of its hours, a total the sum over agents, and a filter is a `WHERE`. Averages and
shares are divisions done when read (§ 9).

**4.1.4 One row per agent per bucket, and no row when there is nothing to say.** The key is the
bucket's start and the agent. A row is written only when the agent was present for part of the
bucket (§ 4.3) or something was counted. A missing row inside the collected range means the agent
was *away* and nothing was received. Whether a bucket was collected at all is a separate, explicit fact (§ 5.4), so a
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
in contact (`FLEET-STATE.md` § 4.3) — so the chart agrees with what the floor showed.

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
| `seen_ms` | time | the time the agent was **present**: rendered `working`, `idle`, `blocked`, `stalled`, `unknown` or `catching_up`, while its reports were arriving (the rule below) | `seat_state_transitions`, `batches` |
| `working_ms` | time | rendered `working` | same |
| `idle_ms` | time | rendered `idle` (finished, waiting for its next instruction) | same |
| `blocked_ms` | time | rendered `blocked` (waiting on a person) | same |
| `stalled_ms` | time | rendered `stalled` (stuck on an API error) | same |
| `helper_ms` | time, may exceed the bucket | each helper's time on the floor (§ 5.2) inside the bucket **and inside the agent's present time**, added | `calls` where `is_dispatch` |
| `helpers_started` | count | helpers started in the bucket | `events`, kind `subagent.spawn`, which the reporter sends with every dispatch |
| `turns` | count | turns started | `events`, kind `turn.start` |
| `turns_errored` | count | turns that ended on an API error | `events`, kind `turn.end`, `end_reason = api_error` |
| `tool_calls` | count | tool calls started, by the agent and its helpers | `events`, kind `tool.start` |
| `tool_calls_failed` | count | tool calls that ended `failed` | `events`, kind `tool.end`, `outcome = failed` |
| `asks` | count | times the agent asked for a person | `events`, kind `attention.request` |
| `asks_answered` | count | asks a person answered in the bucket: `attention.resolved` whose `resolution` is `granted`, `denied` or `human_input`. An ask that ended with its session, or that the server closed itself, is not an answer and is not counted (the server's own resolutions write no event: `app/Fold/Projector.php`, `resolveRequests()`) | `events`, kind `attention.resolved` |
| `ask_wait_ms` | time, may exceed the bucket | the summed `waited_ms` of the asks counted in `asks_answered`; a value that is not a whole number of at most ten digits (115 days) adds nothing | same event's `waited_ms` |
| `compactions` | count | compactions started | `events`, kind `compaction.start` |
| `sessions_started` | count | sessions started | `events`, kind `session.start` |
| `late_events` | count | events whose batch was sent more than five minutes after the event (`batches.sent_at − events.event_time`, two times on one clock) | `events` joined to `batches` |

**Two bands are derived and not stored.** *Unsure* is `seen_ms` less the four named states: the
time the server rendered `unknown` or `catching_up` — for example an agent whose turn ended while a
background build was still running, or after a `/clear` in the middle of a turn. *Away* is, **for
one agent**, the bucket's collected length less `seen_ms`: the floor showed the agent as gone quiet,
away or reporting off (`stale`, `offline`, `disabled`), or this server was receiving nothing. The
fleet's charts draw the time agents were present and **no fleet-wide *away* band**: sizing one needs
a count of the agents that should have been there at each moment, which the store does not hold.

**No value may overflow its column.** The store runs in strict mode (`config/database.php`,
`'strict' => true`), where a value over a column's range fails the insert, and then every later run
fails on the same stretch. So each column is sized for the most that the holder of one agent's token
can send, and not for what a working agent does. **A time added up over helpers or over asks is an
eight-byte unsigned integer; every other number is a four-byte one, which holds 4,294,967,295.**

The ingest admits 20,000 events an agent in a fixed clock hour (`EVENT-SCHEMA.md` § 12.3). A batch is
stamped a moment after it is counted, so the bounds below allow an hour two windows: 40,000 events.
Each bound is for an hour, and a five-minute bucket holds no more. There is no day table.

| Column | Bytes | The most one agent can put in an hour |
|---|---|---|
| `seen_ms`, `working_ms`, `idle_ms`, `blocked_ms`, `stalled_ms` | 4 | 3,600,000: pieces of the hour that do not overlap |
| `helpers_started`, `turns`, `turns_errored`, `tool_calls`, `tool_calls_failed`, `asks`, `asks_answered`, `compactions`, `sessions_started`, `late_events` | 4 | 40,000: an event adds at most one to each |
| `n` of a breakdown (§ 4.4) | 4 | 40,000: an event adds one, to one label |
| `collected_ms` of `stats_coverage_5m` | 4 | 300,000: the bucket's own length; it has no hourly table |
| `helper_ms`, and `ms` of a breakdown | 8 | about 2.9 × 10¹¹: a helper counted in an hour has a ceiling after that hour's start, so its open or one of its command starts was received in that hour or the hour before; those are at most 80,000 events, and each helper adds at most 3,600,000. Four bytes hold 1,193 helpers for an hour, or 14,316 for a five-minute bucket |
| `ask_wait_ms` | 8 | about 4 × 10¹⁴: 40,000 answers of at most ten digits each. The ingest does not check the agent's figure, and four bytes hold 49 days in all |

**Present time — the transitions, and one condition.** A state lasts from one transition's `at` to
the next; rows with an equal `at` are taken in `id` order. One condition applies on top, to state
time and helper time alike: **reports were arriving** — a batch from that agent was received in the
300 s before the instant (`batches.received_at`; 300 s is `Derivation::STALE_AFTER_S`, the line at
which the floor itself turns an agent to *gone quiet*). A reporting agent heartbeats every minute.

While this server is up the condition changes nothing a person could see: the sweep writes the
*gone quiet* transition within one pass (15 s, `Sweep::CADENCE_S`) of the same line. It is here for
one case: **this server was down.** No sweep ran, so no transition says the agents went quiet, and
the transitions alone would record a five-hour outage as five hours of whatever each agent was last
doing, with its helpers running — which no dashboard showed. With the condition, an outage reads as
every agent *away* from five minutes after its last batch. The stats cannot tell an outage from a
night with every machine off, and do not try (§ 13).

An agent whose reporter is switched off (`disabled`) still heartbeats and is rendered *reporting
off*, which is not a present state: it reads *away*.

`stats_1h` has the same columns and the same key shape, its `bucket_start` on the hour.
`stats_coverage_5m (bucket_start, collected_ms)` holds, for each bucket, how much of it was collected
(§ 5.4); it is one row a bucket for the whole fleet.

A breakdown's label is compared byte for byte (`utf8mb4_bin`). Under the store's own collation two
model labels that differ only in case would be one key, and the second insert would fail.

**Privacy.** These tables hold counts and durations and nothing else: no title, command, path,
descriptor, prompt length or session id. The agent is its `seat_ref`.

### 4.4 The breakdown table

`stats_dim_5m` and `stats_dim_1h`, primary key `(bucket_start, seat_ref, dim, label)`, with two
additive columns, `n` (a count, four bytes) and `ms` (a time, eight bytes; § 4.3 bounds both).

| `dim` | `label` | `n` | `ms` | In the first build |
|---|---|---|---|---|
| `error` | the turn's `api_error_type` (`rate_limit`, `overloaded`, … — the enum of `EVENT-SCHEMA.md` § 6.4) | turns ended on it | — | yes |
| `helper_type` | `subagent_type` (≤ 32 bytes, `^[A-Za-z0-9_-]+$`); one off that format has no label | helpers started, from the `subagent.spawn` event | their time on the floor, from `calls` | yes |
| `model` | `model_label` from `context.sample` (≤ 48 bytes, already sanitized at the reporter) | samples | — | yes |
| `tool` | a tool **family** (below) | calls started | the summed `duration_ms` of calls that ended | later (§ 8) |

**An agent keeps at most 20 `model` labels in a clock hour, and at most 20 `helper_type` labels.** What
comes under any further label is counted under one label, `other`, its count and its time both, so
nothing is lost from the sums. The labels kept are the ones the agent used first, and within one
five-minute bucket the ones with the highest `n`, then by name; the labels already stored in the rest
of that hour count toward the 20, so a scheduled run, a first fill and a repair keep the same ones. A
label that really is `other` is counted there too, and is not one of the 20. The cap is applied after
the helpers' time is added, because a helper that started in an earlier hour brings its label into
this one with time and no start.
*The route this guards:* both labels are whatever the agent's reporter sends. Without the cap the
holder of one agent's token could send a new label with every event, about 20,000 rows an hour in a
table that is kept for good, and a helper left open would repeat its label in every bucket until its
ceiling. An agent at work uses a handful of models a day.
`error` needs no cap: its labels are a closed list.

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

**Five-minute rows are kept 90 days, hourly rows without limit** (decided by the operator,
2026-12-29; § 16, D1). Older than 90 days, a chart reads by the hour. The purge gains
one plan row for each five-minute table, on `bucket_start`, on a boundary of its own (as
`feed_outbox` has, `app/Sweep/Purge.php`, `boundaryFor()`), and an `orderColumns()` entry for each,
without which the purge throws on a plan table it has no order for.

`stats_coverage_5m` (a row a bucket for the whole fleet, ~4 MB a year) and `stats_gaps` are kept for good
with the hourly rows, whose charts divide by what was collected.

Hourly rows are final before their five-minute rows go: an hour is written with its last
five-minute bucket and never again except by § 5.5's repair, which refuses a stretch whose
five-minute rows have been purged.

### 4.7 Sizing

Measured on 2026-12-28 on MariaDB 11.8.6, from `information_schema.TABLES` after the first fill of an
invented fleet: 12 agents reporting without a break for 14 days (§ 5.6 describes it).

- A `stats_5m` row is 120 bytes and a `stats_1h` row 122. A `stats_dim_5m` row is 66 and a
  `stats_dim_1h` row 97, on pages filled less because each run inserts few.
- A day has 288 five-minute buckets and 24 hours. An agent present all day writes every row. The
  fixture has eight labels, seen at about 2.5 a bucket and four an hour.

| | Rows per agent-day | Bytes per agent-day | Per agent, kept 90 days | Per agent-year, kept for good |
|---|---|---|---|---|
| `stats_5m` | 288 | ~35 KB | ~3.1 MB | — |
| `stats_1h` | 24 | ~2.9 KB | — | ~1.1 MB |
| `stats_dim_5m` | ~710 | ~47 KB | ~4.2 MB | — |
| `stats_dim_1h` | ~97 | ~9.4 KB | — | ~3.4 MB |

| Fleet | Five-minute tables, steady state at 90 days | Hourly tables, growth per year |
|---|---|---|
| 4 agents | ~29 MB | ~18 MB |
| 12 agents | ~88 MB | ~54 MB |
| 50 agents | ~0.37 GB | ~0.23 GB |

For comparison, the existing store is about 225 MB an agent for its 14 days (`FLEET-STATE.md` § 6.8).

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
   14 days held at 24 hours of history an hour, and is level in about 14 hours
   (§ 5.6).
2. **Reads the stretch's sources** once each. The job reads what the fold and the sweep have
   written and does not wait for either: a stalled fold is recorded as the floor showed it
   (§ 4.1.2).
   - `events` in the range, by `ix_purge`, grouped by agent, bucket and kind, with the few `data`
     members § 4.3 and § 4.4 name read by `JSON_VALUE`;
   - `batches` from 300 s before the range to its end, for `late_events` and present time;
   - `seat_state_transitions` with `at` in the range, in `(at, id)` order, plus for each agent the
     state it was in at the start: the `to_render_state` of the newest transition before the range,
     else the `from_render_state` of the **first transition at or after the range's start, wherever
     it falls** (no state is counted before a row whose `from` is null, the marker
     `mezzanine:rebuild` writes), else — the agent has **no transition held at all**, because it has
     not changed state in the 14 days — `seat_state.render_state`, which has held throughout;
   - `calls` where `is_dispatch` and the call overlaps the range: still open, or closed after
     the range's start, both found through **one new index, `calls (is_dispatch,
     closed_received_at)`**, built online like `ix_step` (measured at ~26 bytes a row on 504,000 rows,
     `FLEET-STATE.md` § 6.8). Its reason: no existing index finds a call by when the server saw it close, and without
     `is_dispatch` leading it the read would walk every ordinary tool call closed since the range's
     start — on a first fill, days of them;
   - for those helpers, their agents' `offline_quiesce` transitions since the oldest of them opened.
   Every read is a plain `SELECT` before the writing transaction opens. An `INSERT … SELECT` over
   `events` or `calls` would lock rows the ingest and the fold need.
3. **Writes** each bucket's rows, its `stats_coverage_5m` row, and each touched hour's rows, and
   moves `stats_collected_through`, **in one transaction**.

One run works at a time, held by a database lock (`GET_LOCK`, named for the database), so a repair or a
skip typed by a person waits for a scheduled run instead of racing it.

**A bucket's rows are replaced, never added to.** The run deletes the bucket's rows and inserts the
computed ones, so computing a bucket twice gives the same rows. That is what makes a crash between
steps harmless. An hour's rows are recomputed as the sum of its five-minute rows whenever one of
them is written.

**Late and out-of-order events need no special case**, because of § 4.1.2: a report that arrives
late has a late `received_at` and belongs to the bucket it arrived in. The reporter's retries cannot
double-count: a re-sent event is refused by the unique key before it is an `events` row
(`uq_dedup`).

**A helper's time is its time on the floor.** A helper counts from its call's `opened_received_at`
to **the earliest of its `closed_received_at`, its `orphan_due_at`, and its agent's first
`offline_quiesce` transition at or after its last return, or its open when it never left**, less each
absence `helper_returns` holds for it, inside its agent's present time (§ 4.3). An open
call has no close and most calls no such transition; a missing one is left out of the comparison
(in SQL, `LEAST()` with a null argument is null). A call whose open never arrived has no
`opened_received_at` and was never on the floor. `orphan_due_at` is the server's ceiling: 60 minutes after the call opened or
after the last command its helper started (`Projector::toolStart()`, `ORPHAN_DISPATCH_MS`; a helper's
activity reports do not renew it), and the sweep closes a still-open helper at its next pass after it
(`Sweep::orphanCloses()`). While the agent waits for a person the sweep instead moves the ceiling an hour ahead,
for a helper launched, or that started a command, since the agent's last wait ended, and the end of the wait sets
it to an hour after that end (`FLEET-STATE.md` §§ 4.6, 6.5, card#16149); so the ceiling is still when the floor lets the
helper go. A helper the server let go comes back at its next command
(`Projector::helperStartedACommand()`, card#16148), or with its agent when that is back from being out of contact still
waiting for a person (`Projector::putBackTheHelpersOfAWait()`, card#16149): the call is open again with a new ceiling, and the
absence, from when the floor dropped the helper to when the fold put it back, is a `helper_returns` row.
So a helper that works three hours counts for three, and one that falls silent counts for 60
minutes more: the floor dropped it then. When its real stop arrives the fold moves `closed_received_at` to the real
time (the round-3 review traced that path), and the count does not move, because the ceiling bounds
it. The third bound is the server's other early close: when an agent has sent nothing for 15 minutes
the sweep closes its helpers and writes an `offline_quiesce` transition (`Sweep::quiesce()`). A stop
that arrives after the agent returns moves `closed_received_at` past it, and the transition stays
where it was. It is asked for from the last return because an earlier one ended a stretch the absence
already records. The transition that dropped the helper is before the return in every order, a command
that waited for a stalled fold included, because `returned_at` is the fold's own clock. Those bounds and
the absences are why every path agrees:

- a scheduled run, a first fill and a repair read the same hour for a long helper;
- a bucket collected while a helper was away saw a closed call and counted it to the instant that
  `left_at` then records, so a repair after the return, which subtracts the absence, reads the same;
- a helper whose stop was lost counts to its ceiling, which is when the floor dropped it;
- `mezzanine:rebuild` needs no rule of its own. It deletes and replays an agent's `calls`
  (`RebuildCommand.php`, `reset()`), and the replay gives each call its original received time and
  its original ceiling (both come from the events' `received_at`). A helper it leaves open until rebuild time
  still counts only to its ceiling. The transition rows already written are not deleted, the
  `offline_quiesce` ones included, nor are the `helper_returns` rows, which a replay could not write again;
- a helper the server closed early reads the same before and after its real stop arrives.

### 5.3 The purge must not outrun the job

**The invariant:** *no row derived from or replayed with `events` is purged while
`stats_collected_through` is at or before the server time that row was received or closed at.*
Because a bucket is final once collected, all the job needs besides is what a run reads from before
its stretch: the `offline_quiesce` transition that ended a helper still counted in it. That transition follows
15 minutes with no batch from the agent and bounds only a helper that has not come back since, so the helper's ceiling is at
most 45 minutes after the transition, and the transition less than 45 minutes before the stretch. The
60 minutes held is the dispatch ceiling (§ 5.2); a wait for a person writes no ceiling further ahead than that, and moves
none of a helper the server let go. A rebuild of the agent can move the ceiling later; the
transition is then held by the 14-day retention alone, which matters only to a collection stopped for longer.

**What enforces it:** `App\Sweep\Purge::deletable()` takes, for **every event-derived plan
table together** — `events`, `intern_species`, `batches`, `sessions`, `calls`,
`attention_requests`, `seat_state_transitions`, `helper_returns` — the earlier of the retention boundary and
60 minutes before `stats_collected_through`. It is one instant for all of them. They move together
because `Purge::PLAN`'s own docblock requires it: a closed fact purged before the log it came from makes `mezzanine:rebuild` give a different answer
from the live fold, and `intern_species` must outlast the events that can replay its call. Clamping
only the tables the job reads would hold `events` back while `sessions` and `attention_requests`
kept purging, and a rebuild in that state would recreate them wrongly. `feed_outbox`,
`coord_deliveries` and `cache` are not event-derived and are untouched.

`calls` gets one more condition, because its retention column is `closed_at`, which is the agent's
clock, and the position is the server's: a `calls` row is deleted only if `closed_received_at` is
also before that instant.

While the job is healthy the position is minutes old and the retention boundary, 14 days back,
always wins, so nothing changes. The clamp applies only once the position exists; a host that has
never run the job purges exactly as today.

*The route this guards:* the job fails on every run (a defect shipped in a deploy, say) and nobody
looks for two weeks. Without the clamp the purge deletes the only copy of that history and nothing
can bring it back. With it the store grows instead, and the history is collected when the job is
fixed.

**That growth must be reported.** Counting `purge_backlog_rows` over the rows the delete may take
would hide the held ones; and the size alarm `FLEET-STATE.md` § 6.7 names, `store_size_alarm`, exists
nowhere in the code. So:

- the backlog is counted against the **unclamped** retention boundary: rows held back by the clamp
  are backlog, and `purge_backlog_rows` rises with them (during a first fill too, for the hours it
  takes);
- the fleet health object says when the job has stopped (§ 5.4), on the floors and the lobby, where
  people already look.

*Rejected — rely on the 14 days as a margin, as the purge's own failure budget does.* A margin
turns a visible fault into a permanent hole on day 15.

**The way out when the job cannot be fixed in time** (fail-closed needs one):
`mezzanine:stats --skip-to=<time>` moves the position forward and records the skipped stretch in
`stats_gaps (from_at, to_at, reason)`. The time is rounded down to a bucket boundary and refused if
it is past `now − 60 s`. The purge is released, and the stretch reads on the page as *not collected*
(§ 5.4) and never as zero. A later repair of the whole stretch (§ 5.5) deletes the gap row; a repair
of part of it leaves the rest, as one row or, from its middle, two.

### 5.4 A dead job is loud, and "not collected" is never drawn as zero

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
- **A collected bucket in which an agent was away** (no row, or `seen_ms` of zero): zero working,
  with *away* in the readout. An away agent adds nothing to the fleet's sums, so on the fleet's
  headline line it counts as not working, and where no agent was present the line is at zero with
  *no agent was reporting* in the readout. That is what the floor showed: an empty office.

**The fleet health object gains two fields** (`FLEET-STATE.md` § 8.2.4, on all three surfaces that
carry the object): `stats` — `ok`, `stalled` when no run has finished for 15 minutes (three
cadences), `not_started` before the first run — and `stats_last_run_at`, as `sweep` has
`sweep_last_run_at`. Added fields move no `feed_version`: the stream is served with its client
(`FLEET-STATE.md` § 8.1; the design review read it and the `activity_state` precedent, this plan did
not).

Both pages say it, each through the function it already uses:

- **the floors:** `healthLine()` (`public/js/floor/status-strip.js`, called by
  `floor/floor-page.js`) gains one problem row for `stalled`: *Stats collection has stopped (last
  run 14:05:03). No history has been recorded since, and old reports are being kept until it resumes.*
  `not_started` is a notice, *Live · stats collection has not started*. The lobby's health line is the
  same function and says the same;
- **the lobby:** its readings are built by `indicators()` (`public/js/lobby/lobby-model.js`), a
  plain list of `key`, `label`, `member`, `value` and `detail`. It gains one row of the `sweep`
  row's shape: `fleet.stats`, with the last run as its detail.

The Stats page shows its own problem line above the charts when `collected.through` is more than
15 minutes old, and the response says why (`collected.held_by`, § 9.2):

| `held_by` | The line |
|---|---|
| `job` — no run has finished for 15 minutes | *Stats have not been collected since 14:05 (2h 10m ago). The charts stop there.* |
| `catching_up` — runs finish and the position is moving | *Stats are catching up: collected through 14:05.* A notice, not a problem |

`mezzanine:stats --status` prints the same facts for a person at a terminal.

### 5.5 The first fill, and repair

**The first fill is the scheduled job's own first runs** (§ 5.2, step 1). It gives the page up to
14 days of history, and fixes `collected.from`. It is collected by the same rules as any run.
*What it cannot do:* anything before the oldest held event. History starts there.

**Repair.** `mezzanine:stats --from=<time> --to=<time>` recomputes a stretch with the same code as a
scheduled run, a day at a time, each day one transaction. Both ends widen outward to bucket
boundaries, and `--to` is cut at the collected position, which is never later than `now − 60 s`, so a
bucket still being received is never stored as collected. It refuses a stretch that starts before the
oldest source row still held. The purge runs all day, so the bucket that `now − 14 days` falls in may
be part-gone: the earliest repairable bucket is the first one that starts after that instant.

What repair is for: a collector defect, once fixed, inside the 14 days; and filling a `--skip-to`
gap; and the helper time of a stretch in which the fold was behind (next). It reads the same stored rows a scheduled run read,
so it gives the same answer, but for that helper time. It corrects the collector, never the floor.

**After the server has been behind.** The scheduled runs go on while the fold is behind and count helpers from rows the fold
has not finished writing, so the hourly helper time of those hours can be wrong: a helper that had finished is counted until its
stop is read, one put back during the catch-up although it had finished is counted from that false return, and one launched
meanwhile is not counted until its launch is read. Once the server has caught up (no desk is marked *running behind*), compute the stretch again, from
`server/`, with the start of the stall and the end of the catch-up in UTC:

```
php artisan mezzanine:stats --from="2026-01-10 18:45:00" --to="2026-01-11 15:30:00"
```

That takes out the time after each stop the fold has now read, false returns included, adds the helpers launched meanwhile (where the floor
dropped one during the catch-up, to an hour after the last of its commands read before the drop, or after its launch if none was), and sums the hours again. Do it within 14 days, while the reports
are held. Three things stay as they are. A helper that was at work while the floor had let it go counts as away, because the Stats
count what the floor showed. One that is still wrongly shown, its end never reported, is still counted. And the
`helper_returns` rows the catch-up wrote, one for each time a helper was put back, stay until the purge takes them: no figure
counts returns, and the Stats read each row as the end of an absence.
[`plan-16149-keep-showing-wait.md` § 17](plan-16149-keep-showing-wait.md#17-what-the-floor-shows-for-helpers-while-the-server-is-behind-and-after-it-catches-up)
lists what the floor shows in each case.

### 5.6 Cost per run

Measured on 2026-12-28 on MariaDB 11.8.6, on a private database on a busy host (load average about 42 for
the first fill, about 62 for the rest).
The fixture was invented and written by SQL: 12 agents reporting without a break for 14 days,
1,797,120 events (~10,700 an agent-day, against the wire's ceiling of 18,356), 967,680 batches,
504,000 calls of which 10,080 are helpers, and 237,960 transitions.

| | Median | p90 | Longest |
|---|---|---|---|
| A scheduled run, five minutes of history | 32 ms | 36 ms | 48 ms |
| A run of the first fill, two hours of history | 377 ms | 435 ms | 580 ms |

- **A scheduled run** is a PHP process of 0.3–0.4 s in all, about 0.2 s of it processor time. It
  writes at most one row an agent, and that agent's labels.
- **The first fill** took 172 runs and 65 s of work in total, at a peak of 31 MB of memory. At one run
  every five minutes that is about 14 hours on the clock. It wrote 48,396 `stats_5m`, 4,044
  `stats_1h`, 118,650 `stats_dim_5m`, 16,338 `stats_dim_1h` and 4,125 `stats_coverage_5m` rows.
- **A repair of one day** took 5.5 s.
- **The new `calls` index** took 0.64 s to build on the 504,000 rows.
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
| A foreground dispatch's result carries `totalTokens` and `usage`, and both "cover the final request only": they are not the helper's totals. A background dispatch's result carries neither. | **DOCS-CITED**, `https://code.claude.com/docs/en/hooks`, read 2026-12-31. M2 captures one |
| In an interactive session an agent can wait for a helper only with fork mode off (`CLAUDE_CODE_FORK_SUBAGENT=0`); fork mode is on by default. | **DOCS-CITED**, `https://code.claude.com/docs/en/sub-agents`, read 2026-12-31 |
| The harness can export its own usage metrics over OpenTelemetry with no script involved: a counter `claude_code.token.usage` with `type` (`input`, `output`, `cacheRead`, `cacheCreation`), `model`, `query_source` (`main`, `subagent`, `auxiliary`, `plugin_model_complete`, `plugin_model_classify`) and further attributes (`speed`, `effort`, `agent.name`, `skill.name`, `plugin.name`, `marketplace.name`, `mcp_server.name`, `mcp_tool.name`), and `claude_code.cost.usage`; sent every 60 s by default; `http/json` is one of the protocols; an `Authorization` header can be set; the temporality is `delta` by default and `cumulative` can be chosen; a `/clear` starts a new `session.id`; it is switched on by variables in the user's or the managed settings' `env` block. `user.email` is "always included when available" with no variable to turn it off; the account identifiers can be turned off (`OTEL_METRICS_INCLUDE_ACCOUNT_UUID`); `organization.id` and an anonymous `user.id` are always included. The `OTEL_*` variables in a repository's own settings are ignored. | **DOCS-CITED**, `https://code.claude.com/docs/en/monitoring-usage`, read 2026-12-28 through a summarising fetch of the first half of the page: the builder re-reads the page itself before relying on any name in this row. The measurement kit's builder read the page's own text on 2026-12-31 for the two metrics, their attributes, the variables and the headers helper, and every name here stands |
| The harness can take the export's request headers from a script instead of a variable: the settings key `otelHeadersHelper` names an executable or a command line that prints a JSON object of header names and values; it applies to the `http/json` and `http/protobuf` protocols; it "runs at startup and periodically thereafter", every 29 minutes by default (`CLAUDE_CODE_OTEL_HEADERS_HELPER_DEBOUNCE_MS`); if it fails, "your telemetry backend receives nothing from the session until the helper works again". | **DOCS-CITED**, same page, the first 100,000 of its 191,612 characters, read 2026-12-28 |
| What that export costs the harness process in CPU. | **UNVERIFIED** |

### 7.2 Step one is a measurement, on one real seat

No schema is written before it. The scripts and the runbook that carry it out are in
`tools/token-measurement/`; it has not been run. It changes no reporter code: each capture uses a setting that already
exists. It is run in an interactive session (a status line does not render under `claude -p`), by a
builder, on a seat the operator agrees to.

| # | What is captured | How | What is recorded |
|---|---|---|---|
| M1 | The status-line payload | Give the measured session alone, with `--settings`, a status-line command that appends its standard input to a private file and prints nothing (the payload is the one a seat's `wrapped_statusline` is handed), redrawn every few seconds because the harness's own redraws can stop while only a helper works. Drive: a first prompt; a turn with tools; a turn that dispatches one helper in the background and one in the foreground; `/compact`; `/clear`; a resume. | The full key set at the harness version; whether `total_input_tokens` moves like a context gauge or a running total; whether `cost.total_cost_usd` rises while only a helper is working; what each counter does across `/compact`, `/clear` and a resume. |
| M2 | Hook payloads for a helper's end | The capture method behind `EVENT-SCHEMA.md` § 17, for `SubagentStop`, `Stop`, and the dispatch tool's `PostToolUse` after a **foreground** dispatch. | Whether any carries token or cost members, and their names. |
| M3 | The harness's own metric export | Start one session with telemetry on and the exporter pointed at a listener on the same machine that writes each request body to a file (or the `console` exporter). Same drive as M1. | The body's shape in `http/json`; metric names and attributes; whether helper requests appear with `query_source: subagent`; the temporality of the points; the body's size after several `/clear`s; **which identifying attributes arrive** (the list, not the values). **Retries, which a listener that only writes files cannot show:** the listener answers one request with `503`, and accepts one and holds it unanswered until the exporter gives up; recorded is whether each is sent again, and with what body. **The headers helper** (§ 7.5): that the harness calls it for the metrics exporter, and when. The kit sets the refresh to five minutes, so a repeat call falls inside the session: that shows the harness repeats the call, and not that the 29-minute default works. |
| M4 | The cost on the agent's machine | (a) CPU seconds of the harness process over one fixed scripted session, three runs with telemetry off and three with it on. (b) Wall time of 200 runs of `fleet-reporter.js statusline` on a fixed payload, before and after § 7.4 route B's fields are added. (c) Wall and CPU time of 50 runs of a stand-in for route A's headers helper, which is not written yet: a small Node script that reads a token from a file and prints the header. The real one is a subcommand of the much larger `fleet-reporter.js`, so this is a lower-end figure, and the real one is timed when it exists. | The differences and the helper's cost, with their spread. |

Captured payloads are scrubbed and vendored as fixtures the way § 17's are, and § 6.0's table gains a
MEASURED row for each fact. Nothing captured is committed with a real name, path, address or token.

### 7.3 The decision tree

| If the measurement shows | Then |
|---|---|
| M3: token counts arrive split by main and helper, attributable to one seat, and M4(a) finds no difference outside the runs' own spread | **Route A** (§ 7.4). Tokens by agent, by main or helper, by model, and cost. |
| M3 shows the exporter sending again a request the listener had already accepted, or not calling the headers helper | Route A is **not** taken on the measurement alone. It goes back to D3 with what was measured, and route B is the fallback. |
| M3 fails or M4(a) shows a real cost, and M1 shows `cost.total_cost_usd` is a running total that includes helpers | **Route B.** The page charts **estimated cost** per agent, and main-conversation tokens as a sampled lower bound, labelled as such. Helpers' tokens are not separable. |
| M1 shows a running token total the reference does not describe | **Route B**, with tokens exact for whatever that total covers. |
| M2 shows a hook payload the reporter already reads carries a helper's totals | Add them to the event that hook already produces (`subagent.stop` or `tool.end`), beside route A or B. |
| None of the above gives helpers' tokens, and they are wanted | **Route C** is the only one left. It is new work on the agent's machine and waits for the product owner (§ 16, D3). |

### 7.4 The routes, ranked by what they cost the agent's machine

| | Route | New work on the agent's machine | What it gives |
|---|---|---|---|
| **A** | **The harness exports its own counters to Mezzanine.** The installer writes the telemetry variables into the seat's user settings once; the harness sends a small request a minute while it runs. | In the reporter's hooks and status line: **none**. In the harness: its built-in exporter, cost UNVERIFIED until M4(a), and one short helper process at session start and every 29 minutes that prints the request header (§ 7.5), measured by M4(c). One installer step per seat. | Tokens by type, by main or helper, by model; cost. Per request-minute. **On one Mezzanine site only** (§ 7.5): the harness has one export destination, and a seat may report to several sites. |
| **B** | **Pass through numbers the reporter is already handed.** `sampleContext()` already parses the status-line payload; it copies six more numbers from it into the `context.sample` it already emits. | No new process, file read or send. A few property reads per status-line render and about 150 more bytes on an event sent at most once a minute per session. Estimated well under 0.1 ms a render; M4(b) measures it before merge. One reporter update for every seat. | Cost and API time as running totals; the last call's four token counts as a sample. No running token total, per the reference. **On every site the seat reports to**, because it rides the events. |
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
  endpoint, the account-identifier variable off, and `otelHeadersHelper` (§ 7.1). Temporality is
  left at the harness's default, `delta`. No log exporter: only metrics.
- **The ingest token is written to no second file.** The settings file names a helper — the
  reporter's own script with a new subcommand and the site's name — and the harness runs it at
  session start and every 29 minutes. The helper reads the token from the reporter's config, which
  is already written `0600`, and prints the `Authorization` header. This is the security rule of
  this route: **the token exists on a seat only in the `0600` config.** The settings file keeps
  whatever mode it had (`fleet-reporter/install/settings.js`, `writeSettings()`, `keepMode`), which
  on some seats is readable by other local accounts, and the installer copies it into each attempt's
  backup directory with no change of mode (`install.js`, the `backup` step); under this rule neither
  ever holds the token.
  *Rejected — write the header into the settings' `env` block and set that file and its backups to
  `0600`.* No helper process; but a second copy of the token in a file the installer does not own
  alone, a rewrite on every rotation, and a running session left on the old token until it restarts.
  *What the helper costs:* one short process at session start and every 29 minutes, unmeasured until
  M4(c). A helper that fails stops that session's export until it works again (§ 7.1); those buckets
  read *usage not reported* (below).
- **A rotated token reaches a running session within 29 minutes**, because the helper reads the
  config each time it runs; rotation (`install.js --token-file`, `rotate()`) rewrites nothing for
  telemetry. Its message today tells the operator to revoke the old token "now". Under route A it
  says what that costs: usage from sessions still running is refused until their next helper run, at
  most 29 minutes, and what is refused is lost (below). Revoke at once when the token may have
  leaked; otherwise after 30 minutes.
- **The installer owns the settings it wrote, and only those.** It knows them by their endpoint: an
  exporter endpoint that is one of the seat's own sites' usage routes is Mezzanine's. For those,
  **naming another site** rewrites the endpoint and the helper's site name, and **`remove-site`** of
  the site they point at, and **uninstall**, remove them. An exporter setting whose endpoint is
  **not** one of the seat's sites, or a headers helper that is not Mezzanine's, is someone else's:
  the installer changes nothing and says so, and that seat reports no usage to Mezzanine under
  route A. The installer's settings guard (`settings.js`, `checkPreserved()`) refuses a change to
  any top-level key but the ones it names, so it is extended to these variables and the helper key.
  This is a `config` touch in `UPDATES.md`'s terms, an installer change and one new reporter
  subcommand; `fleet-reporter.js`'s hot paths do not change. The reporter's version moves.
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
- **Each request's values are added to the bucket of its receipt time** (§ 7.7), in one transaction.
  With `delta` each data point is the increase since
  the last export, so the server adds and keeps nothing between requests: no last-value table, no
  series key, no reset rule.
- **Why `delta`.** *Rejected — `cumulative`*, under which a lost request is made good by the next.
  It needs a table of last values and a key for every series, and a process that runs for days
  re-sends every series it ever created (a `/clear` starts a new `session.id`), so its body grows
  until the route's cap refuses it (the review's reasoning; not measured). `delta`'s costs, neither
  measured:
  - **a request that is lost loses its increase.** If the server is down or refuses, that minute's
    usage is gone unless the exporter retries;
  - **a request that is retried after the server had already taken it is counted twice.** Nothing
    here de-duplicates. Whether and how the exporter retries is not known; M3 captures it.
  Both are stated in § 13. If M3 shows retries that double-count in ordinary use, that is a reason
  to stop and re-decide the route (§ 7.3), not to add a table here.
- **"Usage not reported" is read from the stored rows, for any period.** A bucket in which an agent
  has turns, with no `stats_usage` row in it or in the bucket after it (an export follows its turn
  by up to a minute, so it can fall across a boundary), is *usage not reported*, and the page says
  so and draws no zero there. Nothing else is kept: no request counter, no last-request time, no rule about how
  recent a request is. So the days before token usage was switched on, a seat pointed at another
  site, a failing helper and a refused token all read *usage not reported* for exactly the buckets
  they cover.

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
`cache_write_tokens`, `cost_micros`, `api_ms`, each an **eight-byte** unsigned integer (an hour of
cache reads for one busy agent can pass the four-byte range). Route A fills them at receipt; the stats job only
rolls the hour up. Sizing is as `stats_dim_*` in § 4.7: a few rows an agent a bucket.

### 7.8 The reporter's cost budget

For any change this card makes to what runs on an agent's machine:

- no new process, no new file read, no new send from a hook or the status line;
- at most 200 bytes added to an event that is already sent;
- at most 0.1 ms of added CPU per status-line render, measured by M4(b) and written in the pull
  request and the `UPDATES.md` row;
- route A's harness-side cost is measured by M4(a) and written in the same places; if it is outside
  the runs' spread, route A is not shipped on the measurement alone and goes to D3;
- route A's headers helper is the one new process: run by the harness, not by a hook, at session
  start and every 29 minutes. M4(c) measures it, and the figure is written in the same places.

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
| 4 | Time in each state: working, finished, waiting on a person, stuck, unsure — and, for one agent, away | where the fleet's hours go; the stacked view of one agent's day | the five time columns; *unsure* and *away* derived (§ 4.3) | first build |
| 5 | Sessions started | restarts and context clears | `sessions_started` | first build |
| 6 | Token usage and estimated cost | the request's second headline | § 7 | after § 7.2 |
| 7 | Reports received, and late reports | whether the picture itself was current | `late_events`; a total event count is not stored (it adds nothing a person reads) | first build (late only) |

### 8.2 How efficient we are

| # | Measure | What it tells a person | From | When |
|---|---|---|---|---|
| 1 | Time waiting on a person: the share of present time, and the average wait per ask | the largest avoidable idle: agents stopped until someone answers | `blocked_ms`, `ask_wait_ms ÷ asks_answered` | first build |
| 2 | Turn errors by kind (rate limit, overloaded, …) and time stuck | capacity trouble, and when it bites | `turns_errored`, `stalled_ms`, `dim = error` | first build |
| 3 | Working share: working time over present time | how much of an attended agent's day is work | `working_ms ÷ seen_ms` | first build |
| 4 | Tool failure rate | friction: failing commands, flaky tools | `tool_calls_failed ÷ tool_calls` | first build |
| 5 | Compactions | how often work is interrupted to make room | `compactions` | first build |
| 6 | Tokens and cost per turn; cache-read share of input | what a unit of work costs, and whether the cache is doing its job | § 7's columns over `turns` | with § 7 |
| 7 | Context fullness at compaction | whether agents run close to the limit | `compaction.start`'s `context_used_pct` — an **average of percentages**, not additive | later: needs a sum-and-count pair in the breakdown table |
| 8 | Helper duration | whether helpers are long or short jobs | `dim = helper_type`, `ms ÷ n` | first build (it falls out of the table) |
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
split into *finished* (`idle_ms`) and *away*, because the server can tell them apart and a
person means different things by them; and *share of time running without a person* is not on the
wire (§ 8.3, row 8).

---

## 9. The read API (card#16028)

### 9.1 Endpoints

Both under `['web', 'auth', 'mfa']` — the browser's session, as the stream's route is — and **not**
`fleet.read`: a feed token does not read stats. **Every signed-in account reads them; the usage
measures of § 7.7 and `by=scope` are admitted for operators only** (decided by the operator,
2026-12-29; § 16, D2). A non-operator's request for one is answered `403`. Until PR 7 creates those
tables, both are names the API does not know, and are refused `422` for everyone. A signed-out
request is answered `401`, and a session without its second factor `403 two_factor_required`.

**`GET /api/stats/series`**

| Parameter | Values | Default |
|---|---|---|
| `step` | `5m`, `1h`, `1d`, `1w`, `1mo` | required |
| `from`, `to` | UTC instants, written as the wire writes them (`2026-12-28T14:00:00.000Z`); snapped outward to the step's boundaries in `tz` | required |
| `tz` | an IANA zone name; used only by `1d`, `1w`, `1mo` | `UTC` |
| `agents` | a comma-separated list of the `key`s `GET /api/stats/agents` answers | all |
| `measures` | a comma-separated list from the closed list its `by` admits, below | required |
| `by` | `total`, `agent`, or a breakdown: `error`, `helper_type`, `model`; and `scope` from the pull request that creates the usage tables (PR 7) | `total` |

A breakdown's table holds a count and a time (§ 4.4), and each `by` gives them the names of what they
are there. Any other combination is refused `422`, naming the measures that `by` admits.

| `by` | Admits | Holds |
|---|---|---|
| `by=total`, `by=agent` | every column of § 4.3's table (and § 7.7's, from PR 7) | that column |
| `by=error` | `turns_errored` | `n` |
| `by=helper_type` | `helpers_started`, `helper_ms` | `n`, `ms` |
| `by=model` | `samples` | `n`: how many times the agent reported which model it was running on |

**`GET /api/stats/agents`** — the agents that have any row between `from` and `to`, to the hour. It
fills the page's filter. Both parameters are required.

```json
{ "agents": [ { "key": "tansy", "seat_id": "tansy", "retired": false, "species": "radish" } ] }
```

`seat_id` is the name the floor shows. `key` is what `agents=` takes and what a `by=agent` series is
keyed by. `species` is the character the floor draws the agent as, so the page can show its face
(§ 10.6) without reading the fleet's snapshot.

A retired agent's history stays in every total. (The live surfaces drop a retired seat at
`retired_at`, `FLEET-STATE.md` § 4.10; history is the one place it should remain, or last month's
totals would change when an agent is retired.) Who it was is for operators, because no other page
tells an observer: the floor no longer shows it and the admin list is for operators. The `seat_id` is
the name, so it is hidden with it:

| | An operator | An observer |
|---|---|---|
| the filter | each retired agent, with `retired: true` | one entry for all of them: `{"key": "_retired", "seat_id": null, "retired": true, "species": null}` |
| a `by=agent` chart | a series for each | one series, `_retired`, that adds them up |
| `agents=` with a retired agent's `seat_id` | that agent | `422`, in the same words as for an agent that never existed |
| totals and breakdowns | include them | include them |

No `seat_id` can be `_retired`, because a `seat_id` has no underscore.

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
  different grouping cannot return a wrong average. An agent that was away adds nothing to the sum,
  so **away time counts as not working**: the average is of what the floor showed (§ 4.1.2).
- **Every sum is a JSON number, whatever its size.** `helper_ms`, `ask_wait_ms` and a breakdown's
  `ms` are eight bytes wide (§ 4.3), and a chart's bucket adds many of them up. A JavaScript reader
  holds a number exactly up to 2^53 − 1 (9,007,199,254,740,991) and rounds a larger one, by about one
  part in 10¹⁶; the server itself answers a sum over 2^63 − 1 rounded in the same way. Only misuse of
  an agent's token reaches either size: `ask_wait_ms` at § 4.3's bound for one agent passes 2^53 in
  23 hours, where a year of 50 agents working without a break is under 2 × 10¹².
- A bucket nothing was collected in has `null` for every measure. A collected bucket in which an
  agent has no row has 0.
- **A breakdown answers its 20 largest labels over the range, and adds up the rest as `other`.** Each
  series is as long as the chart, and one agent's token can put thousands of labels in a range.
- `by=total` always answers its one series. `by=agent` and a breakdown answer a series for each agent
  or label with a row in the range, and none for one without.
- `collected.gaps` lists the gaps that touch the range, each a `from` and a `to`.
- A day, week or month bucket also carries `label_date` (§ 4.5).
- `collected.held_by` is `null`, `job` or `catching_up` (§ 5.4). Before the first run it is `null`, and
  so are `collected.from` and `collected.through`.
- With `by=total` the server adds one derived member, `agents_with_working`: how many agents have a
  `working_ms` sum above zero in the bucket. It is the one figure a total cannot be divided out of,
  so the server counts it, per bucket, over the same rows and the same filter. With `by=agent` there
  is one series per agent and the member is absent.
- `collected_ms: 0` on a bucket means not collected (§ 5.4). The page never draws a value there.
- Times are the wire's `rfc3339_ms`, as on every other surface.

**The drill-down is the same endpoint**: one bucket's `from` and `to`, `by=agent`. A click on the
hour 14:00 asks for that hour by agent; a click on an agent's row there sets the filter to that agent
and keeps the range and the step, and the card's own button shows the hour one step finer (§ 10.3).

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
the unfiltered total; it is named here and not built.

Measured on 2026-12-29 on MariaDB 11.8.6 and a busy host (load average about 35), on generated tables
of 50 invented agents with a row for every hour, reading, adding up and encoding the answer:

| Request | Time | Rows read |
|---|---|---|
| `1d`, 800 days, two measures, `by=total` | 1.8 s | 959,700 |
| `1d`, 800 days, every measure, `by=agent` | 3.5 s | 959,700 |
| `1d`, 800 days, `by=model`, two labels an agent | 4.0 s | 1.9 million |
| `1h`, 92 days, two measures, `by=total` | 0.2 s | 110,400 |
| `1h`, 92 days, every measure, `by=agent` | 1.9 s, 97 MB of memory, 7.9 MB of JSON | 110,400 |
| `5m`, 7 days, every measure, `by=agent` | 1.8 s | 100,800 |
| `1w`, 5 years, two measures, `by=total` | 5.4–8.9 s | ~2.2 million |
| `1mo`, 10 years, two measures, `by=total` | 12 s | ~4.4 million |

The time follows the rows, so a fleet of 12 has about a quarter of it, and the 800-day limit stands.

**`by=agent` is limited by memory, and nothing caps its series.** An answer holds one series for each
agent, and 92 days by the hour with every measure for 50 agents took 97 MB. A request that needs more
than PHP's `memory_limit` fails with a `500`. The limit is the web server's and not the command
line's. This prints every place PHP-FPM's settings, a pool or the application sets it; a later line
overrides an earlier one, except that a pool's `php_admin_value` is final:

```
grep -HnE '^ *(php_(admin_)?value\[)?memory_limit' /etc/php/*/fpm/php.ini /etc/php/*/fpm/conf.d/*.ini /etc/php/*/fpm/pool.d/*.conf server/public/.user.ini 2>/dev/null
```

Under PHP's packaged 128 MB, 50 agents fit and a larger fleet has not been measured. A fleet that does
not fit needs a higher limit, a shorter range, fewer measures or a chosen set of `agents`.

Also: `throttle` at 240 requests a minute per signed-in account, as the read plane's session limit is. One view is about ten requests (the total,
each breakdown panel, the overview, the agent list) and a pan fetches a screen each side for each,
so a few quick pans pass 60; 240 is four views' worth a minute, and the range limits above, not the
request count, are what bound the work. And a `5m` request for a range whose
five-minute rows have been purged (§ 4.6) is answered `422` with *detail before `<date>` is kept by
the hour*, which the page turns into switching the step.

Every `422` body carries two members that say which button of the page would be answered. At most one
is `true`:

- `longer_step` for the two refusals above that are about the step, a range too long for it and
  five-minute detail no longer kept;
- `every_agent` for `agents` naming one the reader may not see or the server does not know, or naming none.

Both are `false` for any other, such as a zone the server does not know, and the page then shows the
sentence with no button (§ 10.4).

---

## 10. The Stats page (card#16030)

Mockup: `ux-preview/07-stats.html`.

### 10.1 Where it is

`/stats`, a page of its own in the `['auth', 'mfa']` group, using the site's layout. The header's
nav gains **Stats** between *Lobby* and the floor's item (`layouts/app.blade.php`, `app-nav`), marked
`aria-current="page"` there. The page holds no live stream: it shows no attention count and no
health pill, as the admin pages do not. A header change runs the width sweep
(`tools/design/floor-chrome.browser.mjs`).

The view is in the address: `/stats?step=1h&from=…&to=…&agents=…`. A reload, the back button
and a shared link all return the same picture. An address that names no whole view opens the last
24 hours.

### 10.2 What is on it

On first load: **the last 24 hours at one-hour step, every agent**, in the viewer's zone.

Top to bottom:

1. **The controls.** Step: *5 min · 1 hour · 1 day · 1 week · 1 month*. Range shortcuts: *24 hours ·
   7 days · 30 days · 12 months*. The agent filter: a disclosure listing every agent with its
   character's face, with *all* and *none*. The range in words: *Sat 27 Dec, 14:00 — Sun 28 Dec,
   14:00 · your local time*.
2. **Four headline tiles** for the range shown: agents working (average), helpers started, time
   waiting on a person, and tokens (or *not measured yet*, until card#16029 ships). When it ships,
   the fourth tile is an operator's only (D2).
3. **Agents and helpers** — the main chart. The average working as a line, *agents that worked* as a
   light band behind it, helpers running as a second line.
4. **Where the time went** — one stacked bar a bucket: working, finished, waiting on a person,
   stuck, unsure. With one agent selected, the rest of each bar is drawn pale and labelled *away*.
5. **Tokens** — stacked by type, with estimated cost on a second scale. Until card#16029 ships this
   panel says so in a sentence and draws nothing. When it ships it is on the page for operators
   only (D2); for anyone else the panel is absent.
6. **More** — smaller charts, two across: turns and tool calls; asks and the average wait; errors by
   kind; helpers by type; models; compactions; and *hours of the day* (a 7 × 24 grid of working time,
   read from the hourly series, over the range in view **up to the hourly step's limit of 92 days**;
   on a longer view the panel says *last 92 days of this range*).
7. **The overview strip**, fixed under the controls: the whole collected history, with a window on
   it showing the range in view. It is asked for at the finest of day, week and month step that
   § 9.3 allows for that much history: day step up to 800 days, week step after that.

All time charts share one horizontal axis and move together. A date label at a chart's edge moves inward, so
that it is read whole.

**The page says what its figures mean**, in one standing line under the controls: *These charts
record what the floor showed at the time. A helper that says nothing for an hour leaves the floor until its
next command. While its agent waits for a person it stays, if it was launched or started a command after that
agent's previous wait ended, or was still running a command it had started during that wait. A helper whose
agent is cut off for 15 minutes leaves until its next command, or until its agent is back and still waiting for a
person. Older figures count a helper for at most its first 60 minutes. An agent that was away counts as not working.* The sentence on older figures is about the rows collected
before card#16106. It carries no date, because nothing on a site records when that site took the change.

### 10.3 The interactions that were asked for

| Asked for | On the page |
|---|---|
| Choose the time step | the step buttons; changing the step keeps the centre of the view and adjusts the range to what the step allows |
| Slide left and right | drag the main chart sideways, or drag the window on the overview strip; the arrow buttons move one screen. New buckets are fetched as they come into view, with one screen kept ready each side |
| Zoom, like a stock chart | the wheel (with the pointer on the main chart) or a pinch on it zooms around the pointer between 24 and 300 buckets across. At either end the next step's button is highlighted with *switch to 1 day?*; the step never changes on its own, because the request is to move through time *for a given resolution* |
| Filter by agent | the filter, or click an agent's row in a drill-down |
| Click to drill down | a click on a point or bar opens a card beside it: that bucket's value for each agent, largest first, each with its face. A click on an agent there filters to it. *Show this hour in 5-minute steps* is the card's other action |

Hovering or focusing a bucket shows its values in a readout above the chart; the readout is the one
place a number is printed, so nothing is given only as a `title`. A tapped bucket stays in the readout
until another is tapped, or until a pen is held over another, and no longer than its chart has it: on the
main chart it goes when the view drawn next does not hold that bucket, and on a smaller chart whenever the
chart is painted again without the keyboard on it (§ 10.13). What a mouse or a pen is only held over goes
from the readout when it leaves the chart.

### 10.4 Empty and broken states

| State | What the page shows |
|---|---|
| Nothing collected yet | The mascot with a sign: *Nothing counted yet. Counting starts when this server's stats job first runs.* No axes pretending to be zero. |
| The view is before the first collected bucket | the hatched band, *not collected — counting began 14 Dec 09:00*, and a button *go to the start* |
| The job has stopped | § 5.4's problem line, above the charts, in full, at every width |
| A request fails | the charts keep what they last drew, dimmed, with *Could not load 14:00–16:00 — retry*; never a blank that reads as zero. A view that what was read ahead has since brought whole is drawn as it is, with no line (§ 10.11). A smaller chart's readout says *not loaded* of a bar its drawing does not have (§ 10.13) |
| A request is refused | the server's sentence, and as a button the press that would work: the longer step where the range is refused for its step (§ 9.3), *show every agent* where the choice of agents is refused, and none for any other refusal |
| Tokens not measured | the panel's sentence (§ 10.2, 5) |
| An agent away for the whole view | its row in a drill-down reads *away* |
| No agent present in a bucket (every machine off; this server down) | the lines are at zero there, with *no agent was reporting* in the readout |
| (from PR 7) A bucket in which an agent took turns and no usage arrived | *usage not reported* for that agent and bucket (§ 7.5), not a zero |
| JavaScript off | the layout, the heading and a sentence: *the charts need JavaScript*. As the floor today |

### 10.5 Keyboard, screen readers, narrow screens

- Each chart is one tab stop, a `role="group"` with a name (*Agents and helpers, 27 Dec 14:00 to
  28 Dec 14:00, 1 hour steps*). Inside it: ← and → move the focused bucket, Shift with either moves
  a screen, + and − zoom, Home and End go to the ends of what is loaded, Enter opens the drill-down,
  Escape closes it.
  Where the bars are days, weeks or months the name gives the first and the last of them in the
  table's own words (*Sun 27 Dec 2026 — Mon 28 Dec 2026*).
- Under each chart is a closed `<details>`, *Show as a table*: the same buckets and values as a real
  table. It is the complete non-visual form, and it is what a screen reader is pointed at.
- One readout is a polite live region at a time: the main chart's, and a smaller chart's in its place
  while that chart has the keyboard (§ 10.13). It is read whole (`aria-atomic`) and begins with the name of its chart,
  which only a screen reader is given: to the eye the name stands over it. The problem line is the page's one `role="alert"`.
- Colour is never the only carrier: each series has a pattern or a marker shape as well, and the
  stacked bars' order is fixed and listed in the legend. Contrast is checked with the method
  `tools/design/state-chip-colours.py` uses, over the chart's tokens.
- `prefers-reduced-motion`: no glide on pan or zoom, no drawing-in animation.
- Under 700 px: one chart a row, the tiles two across, the filter and the drill-down as bottom
  sheets, the overview strip kept. One finger sideways pans the chart and up or down scrolls the
  page (`touch-action: pan-y`); two fingers zoom. Every press target is at least 44 × 44 px, and so in
  a window up to 440 px high, a phone's on its side. § 10.12 says how it was built.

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
| `stats-model.js` | yes | a response into series ready to draw: the divisions of § 9.2, stacks, the *not collected* spans, the table's rows |
| `stats-measures.js` | yes | the other charts' models from the same answer and the three breakdowns: the tiles, *Where the time went*, the panels' lanes, their readouts and tables |
| `stats-hours.js` | yes | *hours of the day*: its grid, its shapes, its readout and its table |
| `stats-view.js` | no | builds and patches the SVG for one chart from a model; the one module a library would replace |
| `stats-canvas.js` | no | one chart's `<svg>`: the drawing in it, the ring, and what stands under a pointer; every chart of the page is on one |
| `stats-panel-view.js` | no | the other charts' shapes, and the card each stands in |
| `stats-panels.js` | no | the other charts' reads, and which of their states shows |
| `stats-page.js` | no | the controls, the address, and which of the page's states shows; it wires the modules below to each other |
| `stats-card.js` | no | the card the main chart stands in: the drawing, its readout and its table, and what stands in their place |
| `stats-held.js` | yes | the cache of loaded ranges: the buckets held for one step and one choice of agents, numbered so that a bucket's number never changes while others join it |
| `stats-timeline.js` | no | the window on those buckets: what a pan and a zoom do to it, when a move has ended, and what is fetched so that a screen is ready each side |
| `stats-moves.js` | no | the gestures, over `wire/camera-gestures.js`, the one the floor and the lobby use, the keyboard of every chart, and what each does to the window, the card and the strip |
| `stats-strip.js` | its shapes are | the overview strip |
| `stats-drill.js` | its rows are | the drill-down card |
| `stats-sheet.js` | no | a small window: the filter as a sheet and its ways out, one sheet at a time, the chart kept in sight over a bar's card, and the card shut when a phone is turned |

Page weight: the page loads these, `wire/clock.js`, the character painter's pose function for the
faces, and the site's one stylesheet. No library, no font, nothing from another site.

### 10.9 The first slice, as built (row 3)

- **What a step button does.** The view keeps its centre and holds between 24 and 300 buckets of the
  new step, never past the present and never longer than § 9.3 answers. The button of the step in use does
  nothing: a shorter range, as 7 days in steps of a day, stays as it is, with no entry in the history and no
  read.
- **What a range shortcut does.** It keeps the step where the range is then 7 to 300 buckets, and
  otherwise takes the shortcut's own: an hour for 24 hours and 7 days, a day for 30 days, a week for
  12 months.
- **earlier and later** are § 10.3's arrow buttons: each moves one screen.
- **What a bucket without figures is called.** *not collected* before the record begins and in a gap;
  *not collected yet* after the last collected instant. With agents chosen in the filter, a bucket in
  which none of them reported reads *away*, since others may have been reporting.
- **An hour or five minutes in which the viewer's clocks change** is written with the offset at each
  end: *Sun 25 Oct, 01:00 GMT+1 – 01:00 UTC*, and so are the page's range and the chart's name where the clocks
  change inside them. Five minutes of the hour that an autumn night has twice carry the offset they are in,
  *Sun 25 Oct, 01:05 – 01:10 GMT+1*, so that no two rows of the table read the same.
- **A bucket only partly collected** says so in the readout and the table, and its stretch of each line is
  thinner with a hollow point.
- **The faces** come from `floor/agent-picture.js` and the character tree, so the page loads those and
  what they import, beside § 10.8's list.
- **Not in it**, beside what rows 5, 6 and 8 name: a refresh by itself. A press on any control but the step in use, or a reload, reads again.

### 10.10 The other charts, as built (row 5)

- **The tiles.** Agents working is the average over the time collected, with the average present beside
  it. Helpers started is their count, with the average running. Waiting on a person is `blocked_ms`
  added up, with its share of the present time and the average wait per ask answered. The fourth says
  *not measured yet*. A range with nothing collected reads *—* and *not collected*.
- ***Where the time went*** draws the average number of agents in each state, so that it shares the
  main chart's scale and its bands across, and its legend gives each state's share of the present time.
  For one agent the bars are percentages of the collected time, *away* among them. An observer's
  *a retired agent* may be several, so it is drawn as a fleet, with no *away*.
- **A panel under *More* is a stack of lanes**: one row of bars for each measure, each with its figure
  for the whole range over it and its tallest bar's. That is what lets two measures of different size
  share a panel, and shows how a breakdown moves over the months (§ 8.3).
- **Two panels hold § 8's first-build measures that § 10.2 lists no chart for.** *Ways of working*: time
  present spent working, helpers started per turn, helper hours per agent hour worked, asks per turn.
  *Compactions, sessions and late reports*: the compactions panel, with sessions started and late
  reports. The tool failure rate is a lane of *Turns and tool calls*, and a helper type's average
  length stands beside its count.
- **A ratio over a range or a bucket is one sum over another**, and with nothing to divide by there is
  no bar and the table says *—*.
- **Breakdowns** are ordered by their total over the range and share one height, so labels can be
  compared. A model is its share of what the agents reported, since a number of samples means nothing to
  a reader.
- **A bucket that took in late reports** says so in the readout and the table of every chart of counts
  (§ 4.1.2).
- ***Hours of the day*** is an average, not a sum: the time agents worked in an hour of the week over the
  time collected in it, so that a range holding some weekdays more often than others does not favour
  them. A square's size and its shade both carry it. In a zone at a half hour, an hour counts where it
  begins.
- **The breakdowns and the hours are asked for once the total has come**, four reads more, so a view
  that is refused or fails is said once, over the main chart. One that fails alone says so on its own
  card, with a retry, over what it last drew, dimmed.
- **Each of them is one tab stop** with § 10.5's keys, by the same code as the main chart's. They move the
  page's one window, so a key that slides or zooms it moves every chart, and these follow when the move has
  come to rest (§ 10.11). Which bar the keyboard is on, and what its readout says of a bar whose figures have
  not followed yet, is § 10.13's.
- **Enter on a smaller chart** opens the card of the bucket its readout tells where the card always stands, beside that bar on the main
  chart, which is scrolled into sight. Escape and the card's *×* lead back to the chart it was opened from, or to the sentence that has taken its place.
- **On *Hours of the day*** the arrows, Home and End walk through the 168 hours of the week, and Shift with an
  arrow, *+* and *−* move the page's range as elsewhere, the zoom about its middle. Enter does nothing there:
  an hour of the week is no bucket, and has no card.
- **A chart that leaves while the keyboard is on it**, as *Errors by kind* does over a range without one, leaves
  the keyboard on the sentence in its place, and takes it back when it is drawn again. Its *Show as a table* and the
  open table's box go with it, and leave the keyboard there too. Where the next read then fails, the keyboard goes
  from the sentence to *retry*, stays there while *retry* fails again, and goes on to the chart once that is drawn, or to the
  sentence where there is still nothing to draw.
- **Where the page has nothing to draw** (§ 10.4), a keyboard on anything that is hidden with the charts, the main one's
  included, goes to what the main card then says: the line over the chart (*No agent is chosen.*), or the keeper's sign. So does
  one on a button there (*retry*, *show every agent*) that goes once pressed. When a view is drawn the main chart takes it, whichever chart
  it was on before. A keyboard that is elsewhere on the page stays there.
- **Where *later* comes to the present** and is disabled with the keyboard on it, the keyboard goes to the button of the
  step in use. That button pressed again, as by a key held down, does nothing (§ 10.9), where *earlier* would lead away
  from the present.
- **Where an agent leaves the filter** with the keyboard on its box, as Back to a range without it does, the keyboard goes to the
  filter's own line, *Agents: all 7*.
- **The outline of the keyboard on a card** is the charts' own colour: the page's yellow is too pale for the cream.
- **A table scrolls in a box that is a tab stop** and a region named after its chart (*Models, as a table*), since not every
  browser lets the keyboard into a box that scrolls.
- **A panel's readout is a live region** only while the panel has the keyboard: a load would else announce
  nine of them. The main chart's is none meanwhile (§ 10.13). A panel's table is its non-visual form.
- **Not in it:** one pointer reading out all of these charts.

### 10.11 The interactions, as built (row 6)

- **Drawn by the project's own modules**, § 10.7's recommended option. Its fallback stands until the
  product owner has judged the feel on the sandbox.
- **A move is drawn at once and written once.** While a drag, a wheel or a key moves the window only
  the main chart, the range in words and the strip follow. When the press ends, or 300 ms after the last
  turn of a wheel or key, the window comes to rest on whole buckets, and the address, the agents'
  list, the table, the tiles and § 10.10's other charts follow then, from the same held buckets. So one
  gesture is one entry in the browser's history, and the back button undoes a whole one. A move that
  comes to rest where it began leaves the page as it was painted. Where another view was on its way as
  such a move began, that view still comes, asked for again, and the history keeps the one entry of the press that
  asked for it. A move that goes somewhere takes its place.
- **Nothing glides**, whatever `prefers-reduced-motion` says: the chart follows the hand, and a key or
  a button moves at once.
- **What is fetched.** At rest a whole screen is kept ready on each side, never past the present, and
  a move fetches more when less than half a screen is left. What a move asked for that comes after it has
  ended is topped up to the whole screen. A stretch that has not come is a bare sheet,
  marked *fetching…* while a read is out for it. Nothing farther than two screens from the window is kept. A move that ends past
  what is held, or where the server refused or failed the read ahead, is read as a view of its own, so
  a refusal shows § 10.4's line and its button. Where that read fails and what was read ahead brings the
  rest of the view, before it or after, the view is drawn. A press on a button that names a view with agents in it always reads again, the
  step in use apart (§ 10.9), and where the view was all there when pressed, the page says so where that fails.
- **A press ends when the pointer moves with no button held**, for the menu a Ctrl+click opens on a Mac can
  keep the event that would have ended it.
- **The wheel** zooms by at most a notch (18 %) an event, and sideways it pans. At either end of the zoom,
  and at the present, it moves nothing and the page scrolls on, as on the floor.
- **The ends of the zoom** are 24 buckets and 300, or as many as § 9.3 answers in one request where that is
  fewer (260 weeks, 119 months). A view a button made with fewer than 24 can be zoomed out and not in.
- **The keyboard's bucket** is the one the readout tells, and the ring marks it where it is the bucket last pointed
  at (§ 10.13). Shift with an arrow keeps its place on the screen, *+* and *−* zoom about it, and Home and
  End go to the first and the last bucket held, fetched ahead or not.
- **The drill-down** gives each agent's working time in the bucket and its helpers on average. An agent
  of the view with nothing there is listed last as *away*. A bucket that was not collected says so
  and has no agents. While the card is open its bar stays the one ringed and read out. The card closes when
  the chart moves, when another answer is drawn, and when the keyboard goes to another bucket, and a
  keyboard that was on it goes back to the chart.
- **The overview strip** stands under the controls and scrolls with the page. It is the working agents
  alone, for the agents chosen in the filter, and is asked for once for each choice. A press outside
  its window brings the window there. A drag on it reads nothing until the hand stops. It is a picture
  with a name and no tab stop: the chart's keys move the same window.

### 10.12 The narrow screens, as built (row 9)

- **Under 700 px the filter and the bar's card are sheets** across the window's foot, at most 60 % of its
  height, and their lists scroll inside them. The filter shuts by its own *×*, by Escape and by a press
  anywhere outside it. Opening either sheet shuts the other, so there is one at a time.
- **The chart stays in sight.** A bar pressed low in the window scrolls the page by as little as puts the
  whole chart over its card. A card is placed for the window it opened in, so turning the phone shuts
  it, as its *×* does.
- **On its side a phone is a wide window that is short** (700 px and up, 440 px high at most): the card
  stands beside its bar as on a desktop, held to the window's height and scrolled wholly into it, and the
  filter opens in the page. Its presses are 44 px there too; the header's are the site's own.
- **The line under the chart** tells a finger what a finger does (slide sideways, pinch, tap a bar), on any
  screen whose main pointer is one (`pointer: coarse`), and elsewhere names the wheel and the keyboard.
- **The chart stands still while a finger moves it.** Under 700 px the range in words and the chart's readout
  keep room for two lines and three, so that the page does not shift as their words change. A busy bar that was collected
  only in part can take a fourth.
- **The chart is pressed, never a shape in it** (`pointer-events`): a redraw replaces every shape, and one that lands
  between a mouse press on a bar and its click (the release itself redraws) would take the press with it, so that the
  browser sends no click and the bar's card does not open. A finger's drag does not rest on this: `wire/camera-gestures.js` ends one only where the chart itself loses the
  pointer, never where a shape hands it over to the chart.
- **The tiles** are two across under 700 px and four from there on.
- **A chart's own bars and squares are as wide as the chart leaves them**, under 44 px: a finger that
  misses one reads its neighbour in the readout and taps again.
- **A lane's name longer than its chart** ends in *…* and keeps its figure; the readout and the table give
  it whole. A day of *Hours of the day* is a row 18 px high at least, so that its name fits.

### 10.13 One bar for the readout and the keys, as built

What goes from the code, and the last column of the tests, are of `2877d4a2`, the commit this was built on.
It covers the smaller charts over time: *Where the time went* and every *More* panel but *Hours of the day*
(`others.timed` in `stats-panels.js`). *Hours of the day* tells an hour of the week from its own grid and is
as § 10.10 has it.

**The rule.** A smaller chart's readout names one bar, and its keys act on that bar and no other. The
readout is the one source: a key reads its bar from what the readout last said and writes the next bar
there, and the key handler keeps none.

**Which bar.** The page's bars are the main chart's: the buckets it is drawn from at that moment, at rest
or part way through a move. A smaller chart tells the page's bar that begins when the bar last pointed at
does, whether a key, a pointer or a tap pointed at it. Where the page has no such bar, or nothing is pointed
at, it tells the newest bar with figures, and where the page has none, no bar. That is the main chart's own
rule (`told()` in `stats-card.js`), asked of the same buckets, so the two kinds of chart cannot differ.

**Being pointed at always reads out again, at the same bar too.** The bar last pointed at is what the chart
was asked for, and the readout is what it answered. The two differ whenever the page did not have the bar
asked for, so a key that asks for that bar again must be answered again: the chart never skips a reading
because the bar asked for is the one asked for before. The chart also asks when it is painted, dimmed, told
that its read failed, zoomed by a key of its own, and when the page comes to rest where it was last painted. It does not ask while the
main chart moves under it: until one of those, its readout and its keys keep the bar last told. A chart that
does not show asks nothing.

The bar last pointed at stays a thing the chart keeps, as the main chart keeps its own. Without it the chart
would forget a bar the page leaves and comes back to, which the main chart does not: after ←, a wheel away
and a wheel back, the main chart is on the bar ← chose, and a smaller chart that kept only its readout would
be on the newest. No key reads it: a key reads the readout's bar alone.

**The states.** `when` is the bar's own words, as the main chart's readout and every table give them.

| | The chart is in it when | The readout says | Ringed |
|---|---|---|---|
| 1 | the bar is in its drawing | the bar's figures, as before: *Tue 25 Aug, 11:00 – 12:00 · turns: 2 · …* | that bar, where it is the bar pointed at. The newest bar, told because nothing is pointed at or because the page lacks the bar that was, has no ring, on the main chart as here. A mouse that leaves the chart points at nothing (§ 10.3), with the keyboard on the chart too: the keys then go on from the newest bar |
| 2 | the bar is not in its drawing, and nothing has failed: a key has gone ahead of the drawing, or the chart's own read for the view is out | *Tue 25 Aug, 11:00 – 12:00 · figures to come* | nothing |
| 3 | as 2, and the read the chart was to be drawn from did not come: its own (*This chart could not be loaded.* and *retry* stand over it), or the view's (the main chart's line says so) | *Tue 25 Aug, 11:00 – 12:00 · not loaded* | nothing |
| 4a | the chart's sentence stands in its place (§ 10.10) | nothing: the keyboard is on the sentence | nothing |
| 4b | the page has no bar to tell: the window has gone wholly past what the page holds | *figures to come*, or *not loaded* once the view's read has failed | nothing |

A bar is in a drawing where one of the drawing's bars begins and ends when it does. The beginning alone
does not tell: a day and that day's first hour begin together, and a drawing that waits for the chart's own
answer may still be of the hours. A dimmed drawing gives its figures for a bar it has, as today.

**The keys**, in states 1 to 3 alike:

| Key | What it does |
|---|---|
| ← → | the bar before or after, and no farther than the first or last bucket the page holds; the window follows as far as it must |
| Shift with ← → | the window moves a screen, and the bar is the one at the same place on the screen |
| Home, End | the first and the last bucket the page holds |
| + − | the window zooms about the bar. The bar stays while the window at rest holds it, unless a bar pointed at earlier comes back into the window; that one is then told, as on the main chart. Whole buckets at rest, or the present, can leave it just outside, and the readout then tells the view's newest bar with figures, as the main chart does |
| Enter | the move under way ends, the window is brought to the bar, and its card opens beside it on the main chart (§ 10.10). The card is of the bar the readout named when Enter was pressed |
| Escape | shuts the card |

**When no key acts.** A key of a chart acts where the page holds buckets, no view of another step or of
other agents is on its way, and the page holds the bar the readout tells (`movable()` in `stats-moves.js`,
and the bar's number). So no key acts:

- in state 4a and 4b, as on the main chart while it says *Fetching the ledgers…*. 4b ends when the view is
  drawn, by its own read or by what was read ahead (§ 10.11). Where its own read fails it stays, saying *not loaded*,
  until what was read ahead brings the view whole, *retry* over the main chart, or another view;
- while a view of another step or of other agents is on its way, until it is drawn or fails, as on the main
  chart today;
- where a wheel on the main chart has carried the window more than two screens off and the page has let go
  of the bar told. The readout keeps naming that bar until the view is drawn, by its own read or by what was read
  ahead, or its read fails, and is put right then: a bar of the view, or 4b.

**What is spoken.** Only the readout of the chart the keyboard is on is a live region, so a key press is
spoken once, by that chart's own readout. While a smaller chart has the keyboard the main chart's readout is
none, and it is one again when the keyboard leaves that chart, and whenever the main chart takes the
keyboard, so that a chart hidden from under the keyboard cannot leave it silent. A key that changes the bar writes the readout once:
the figures in state 1, the words of state 2 or 3 otherwise. A key that leaves the bar where it is (+, −,
an arrow at the last bucket held, Enter) writes nothing, and Enter is spoken by the card. When the figures of
a bar named in state 2 arrive, the readout is written once more. That is one write after the keys have
stopped, and it is not a key press. After 4b there are two: the bar, then its figures.
An answer that arrives for the view the page last rested on, after a key has moved on, changes no word and
writes nothing: the newest bar's figures never pass through the readout.

**Every way the window or the step changes under the keyboard.** The keyboard is on a smaller chart. *From
the total* are the charts drawn from the view's own answer, *with a read of its own* the breakdowns.

| Before | What happens | After |
|---|---|---|
| 1 | ←, →, Home or End to a bar in the drawing | 1, on that bar |
| 1, 2, 3 | ←, →, Home or End to a bar the page holds and the drawing lacks | 2 on that bar (3 where the chart's read has failed), and the window follows. At rest a chart from the total is in 1. One with a read of its own stays in 2 until its answer is drawn (1) or fails (3) |
| 1, 2, 3 | Shift with an arrow, and the page holds the bar at the same place | as the row above |
| 1, 2, 3 | Shift with an arrow, and it does not | the newest bar with figures among those of the window the page holds, in 2; with none, 4b. When the view has been read, the bar that begins at the same place if the view has one, else its newest with figures. That place is reckoned from the step's length, which is exact for five minutes and an hour and can miss a day, a week or a month, whose bars begin where the server says. Where the read fails, 4b with *not loaded* |
| any | + or − | the same bar in the same state, unless a bar pointed at earlier comes back into the window; that one is then told, as on the main chart, and a key that follows at once acts on it. At rest as the second row where the view holds the bar, else the view's newest with figures |
| 1, 2, 3 | Enter | that bar's card. The bar stays told and ringed while its card is open, through the chart's own answer if that is drawn meanwhile, and the keyboard comes back to it |
| 1, 2, 3 | any key while a move is under way, the chart's own or a wheel on the main chart | the rows above, from the bar the readout tells at that moment. A bar the wheel carried out of the window is brought back into it |
| any | a wheel or a pinch on the main chart | nothing while it moves. At rest the same bar where the view holds it, else the view's newest with figures: 1 from the total, 2 then 1 with a read of its own |
| any | a move that ends where the page was last painted (a wheel away and back before it rests) | each smaller chart tells its bar again from the page at rest. An answer drawn while the window was away had told a bar of the window as it passed |
| any | a mouse crosses the chart and leaves it | the bar under it while it is there; then nothing is pointed at: the newest bar with figures, no ring |
| any | Back or Forward to a view of the same step and agents, its answer on its way | nothing. A key acts on the bar told, and its move takes the place of the view on its way, as on the main chart |
| any | Back, Forward, a step or range button, the filter or the card's finer steps, to another step or other agents, the answer on its way | nothing, and no key acts until the answer |
| any | that answer is drawn, in steps of an hour, a day, a week or a month alike | the view's bar that begins when the bar pointed at did, else its newest with figures: 1 from the total, 2 then 1 with a read of its own |
| any | that answer fails | the page keeps the view before and its bars (§ 10.4), and so does the chart; 2 becomes 3, and 4b says *not loaded* |
| 2 | the chart's own answer arrives for the view the page rests on | 1 |
| 2 | it arrives for the view the page last rested on, after a key has moved on | 2, and nothing is written |
| 3, 4b | the chart's own answer arrives for the view the page last drew, after a later view has failed | 1 where its drawing has the bar, else as before, still *not loaded*. It is drawn dimmed, as the rest of the page then is, until a view is drawn |
| 2 | the chart's own read fails | 3, until *retry* brings 1 |
| any | the chart gives way to its sentence, and comes back | 4a, then as for an answer that is drawn: the bar pointed at is kept while the keyboard is on the sentence |
| 4a | the chart's own next read fails | *This chart could not be loaded.* and *retry* stand in the sentence's place, and the chart tells nothing. The keyboard goes to *retry*, and stays there while that fails again. Once it brings an answer the keyboard goes to the chart, as for an answer that is drawn with the bar pointed at kept, or to the sentence, 4a |
| any | the page has nothing to draw (*No agent is chosen.*), and every chart is hidden | nothing is told: the keyboard goes to the line that says so, and to the main chart when a view is drawn |
| any | the keyboard leaves and comes back, by Tab or from the card | the bar told is ringed; from the card it is the card's bar where the page has it |

No row leaves the readout naming one bar and the keys acting on another, and none is open. The two
routes on which a named bar answers no key are given under the keys.

**On the main chart** three things change, each because the rule needs it. Its readout is not a live
region while a smaller chart has the keyboard, and its own focus makes it one. Enter takes its bar before the move ends and ends the move
once, where today it ends it before and after; the main chart's bar is always in its own window, so it is the
same bar. And `told()` becomes `bar(pointed)`, the same rule by another name. Nothing else does: its keys
point first and move second, as today.

**In the code.**

| Module | Goes | Comes |
|---|---|---|
| `stats-moves.js`, `bucketKeys()` | `pointedAt()` whole, with its test against the window and its turn to `on.read()`; `read` in both adapters; the first `time.released()` in `open()` | the bar's number is `time.numberOf(on.told())`, and `movable` needs one. `open()` takes that number before anything moves. `pointAt()` moves the window and then points on a smaller chart (`follows` in its adapter); the main chart keeps its order. A zoom by a key has a smaller chart read out |
| `stats-timeline.js` | `numberAt()` of its returned object, which floors any time to a number | `numberOf(start)`: the number of the bucket held that begins then, or `null` |
| `stats-card.js` | — | `bar(start)`: `told()`'s rule for any start, `undefined` with no chart; `told()` is `bar(pointed)`. `speak(on)` puts `aria-live` on its readout and takes it off, and the chart's own focus puts it on. `opened()`: when the bar its card is open on begins, or `undefined` |
| `stats-page.js`, `settled()` | — | where the move ended as the page was painted, `others.readOut()` beside `card.slide()` |
| `stats-panel-view.js`, `chartPanel()` | the test `name !== pointed` in `point()`; `place()`, `say()`, `told` as `pointed ?? usual`, the `read()` it returns, the kind's `usual`, and `if (place() === -1) say(null)` in `paint()` | the kind's `told(chart, pointed)`, which answers the place, its words and where it is in the drawing. `readOut()` alone decides the place, the ring and the words, and keeps the place; `told()` returns it. `lost` (the read did not come), set by `dim(lost)` and `trouble()` and cleared by `dim()` and by `paint()`, unless a later view has failed since (`paint(next, gone)`); both read out, on every chart, the ones drawn from the total included, with the keyboard or without. `readOut()` is returned too, and does nothing while the chart is hidden. `paint()` keeps the bar pointed at where the keyboard is on the chart, on the sentence that stood in its place or on *retry*, or the bar is the kind's `kept()` |
| `stats-panels.js` | `usual` in both kinds | `OVER_TIME.told` from the main card's `bar()`, `HOURS.told` from its own grid; `otherCharts()` is given the main card; each chart's focus and blur call `speak()`; `dim()` passes `true` for a view that did not come; `OVER_TIME.kept` is the main card's `opened()`; `readOut()` tells each chart over time to read out |
| `stats-measures.js` | `newest()`, and `at ?? newest` in `panelReadout()` | — |

Each new branch has its route. `follows`: an arrow past the drawing's edge, where pointing before the move
would name the newest bar first. `numberOf() === null`: the two routes under the keys. The bar's end in
`OVER_TIME.told`: Back to day steps from the hours of a day while a breakdown's answer is out, where the old
drawing's first hour begins with the day. `lost`: a breakdown's read, or the view's, fails after a key went ahead. `bar()` with no chart:
*none* pressed in the filter empties the main card, and a breakdown's read that was out then fails and reads
out. `kept()`: Enter during a move on a chart with a read of its own, whose answer is drawn while the keyboard
is on the card. `others.readOut()` in `settled()`: the move that ends where it began, above. The reading after a zoom by a
key: − brings a bar pointed at earlier back, and Enter follows before the page rests.

**The tests.** All in `TheStatsPageTest`, through `stats-page-probe.mjs`. The probe gains four things: an
`hourly` answer becomes one for the step the read asks for, so that day, week and month views are
answered; a step can read a readout between two of its acts, which is the bar told at the moment of a key, and
another takes the keyboard from its element without a blur; and a reading lists each write to an element that is a live region, the page's rig handing over which
elements the served page marks so. Each test is seen red on a copy with its defect planted, as § 11 asks.

| Test | Route | Must hold | At `2877d4a2` |
|---|---|---|---|
| `test_a_key_acts_on_the_bar_a_smaller_chart_reads_out_after_the_range_has_gone_elsewhere`, more routes | on the main chart, *Turns and tool calls* and *Helpers by type*: two arrows, Enter, the card's finer steps, →, then Back to the view in day steps; the same in week steps and in month steps; Forward again | Enter's card is of the bar the readout told, and ← lands where the main chart lands from that bar | red on both smaller charts for day, week and month: the week of 17 Aug is read and the week of 3 Aug opens. Forward is green: a guard |
| the same test's last case, widened | in one step, before the page answers: a wheel on the main chart and Enter on *Turns and tool calls*; Shift with ← and Enter on both kinds | the card is of the bar the readout told at that moment | red: *Mon 24 Aug, 12:00* is read and *Wed 26 Aug, 11:00* opens; after Shift with ← the readout still tells the bar before |
| new: a bar whose figures have not come is named, and is the keys' | *Helpers by type*, its answer held back: Shift with ←, then Enter, and ←; then a key and the answer together; and Back to day steps from the hours of a day | *Tue 25 Aug, 11:00 – 12:00 · figures to come*, no ring, that bar's card; ← tells *10:00 – 11:00 · figures to come*; the late answer writes nothing; after Back *Sun 23 Aug 2026 · figures to come* | red: the readout tells *Wed 26 Aug, 11:00* and the card is *Tue 25 Aug, 11:00*; after Back it tells the hour *Sun 23 Aug, 00:00 – 01:00* and opens the day |
| `test_a_smaller_chart_that_does_not_come_says_so_alone_and_is_asked_for_again`, with the keyboard on it | the same with the read failing, then *retry* | *… · not loaded*, that bar's card, ← tells the bar before it *· not loaded*; after *retry* its figures and its ring | red: the readout keeps *Wed 26 Aug, 11:00* with figures, and ← writes nothing |
| `test_only_the_chart_the_keyboard_is_on_is_read_aloud`, more | the keyboard on a smaller chart: ← inside the drawing, ← past it, Shift with ←; then the keyboard on the main chart; and the same with the smaller chart's element losing the keyboard without a blur | each key is one write, by that chart's readout, and one more when its figures follow; none by the main chart's, which is a live region again afterwards | red: Shift with ← writes the main chart's readout too |
| new: with no bar on the page no key acts | on *Turns and tool calls* and on *Helpers by type*: Shift with ← twice in one step, then Enter and ←; then the view arrives; and the same with the view's read failing | *figures to come*, no card, nothing moved; then *Mon 24 Aug, 11:00 – 12:00* with its figures; where it fails *not loaded* and still no card | red: the readout tells *Wed 26 Aug, 11:00* meanwhile |
| new: a smaller chart goes where the main chart goes | the same keys on the main chart, on *Turns and tool calls* and on *Helpers by type*, and the three compared: a wheel on the main chart left to rest, then End and Enter in one step; the same with End and ←; Shift with ←, Back, then Shift with ← and Enter in one step; ←, a wheel away, a wheel back, ←; Shift with ←, ← twenty times, a wheel five hours later, then −, and − and Enter in one step | the readout's bar, its ring, the card and the range are the main chart's on both smaller charts; the newest bar, told for one the window lacks, has no ring | green: a guard against this design built with `point()`'s test kept, which opens *Tue 25 Aug, 11:00* for the main chart's *Wed 26 Aug, 11:00* |
| new: a chart tells its bar again where a move ends as it began | a range pressed with a breakdown's answer held back; the main chart dragged more than a screen away and held, the answer let in, the chart dragged back and let go | *Helpers by type* tells the newest bar with its figures | red: the readout stays on the newest bar of the drawing throughout, so the route is not met. The test first asserts that the answer came while the window was away |
| new: a bar whose card is open stays the chart's | *Helpers by type*, its answer held back: Shift with ← and Enter in one step, the answer let in | the card's bar is told and ringed on the chart while the card is open | red: no ring |
| `test_a_chart_that_goes_from_under_the_keyboard_leaves_it_on_the_sentence_in_its_place`, more | *Helpers by type*: ←, a wheel to a range without helpers, a wheel back | the bar ← chose is told and ringed again | red: the newest bar is told |
| new: an answer for the view before one that failed is drawn as the old view it is | *Helpers by type*, its answer held back: Shift with ←; Shift with ← three times in one step, the view's read failing; the answer let in; *retry* over the main chart | *not loaded* before the answer and after it, the chart dimmed and nothing written; its figures after *retry* | red: undimmed |
| new: Escape from a card whose chart has gone leaves the keyboard on the sentence | *Helpers by type*, its answer held back: Shift with ←, Enter, an answer with no helper let in, Escape | the keyboard is on the sentence | red: on nothing |
| new: a read that fails on a page with no chart leaves it standing | a range pressed with a breakdown's read held back, *none* in the filter, the read let in as a failure | the page stands, *No agent is chosen.* | green: a guard |

The planted defects, one for each: the key handler keeps a bar of its own; `pointAt()` points before the
window moves; a bar is matched by its beginning alone; the main chart's readout stays live; `point()` keeps
its test; `settled()` leaves the smaller charts; `paint()` forgets the bar whose card is open; `trouble()` and
`dim(true)` do not read out (for *not loaded*); `movable` does not ask for the bar's number (for 4b); `bar()` reads its chart without asking whether there is one.
Six more: a view that failed is taken for one on its way once an older answer is drawn; the card gives the
keyboard back to a hidden chart; a zoom by a key leaves the readout behind; the ring stands wherever a bar was
pointed at; the main chart's own focus does not make its readout live; and a chart forgets its bar while its sentence stands.

**Cost.** No request and no drawing is added. A key press on a smaller chart adds one search of the
buckets held for the one that begins at a time (`numberOf()`, where `numberAt()` searched them before), one
search of the main chart's buckets, at most a screen of them and two more (`bar()`), and one write of the
readout's words. Each time the page rests, each chart with a read of its own reads out once more, and where
it rests as it was painted every chart over time does. A pointer's move over a smaller chart reads out at each
move, where it read out once a bar: one search of the same buckets a move, and no write while the words are the
same. Enter ends the move once and no longer twice, which is fewer reads where a move was under way.

**Not decided here.** The words *figures to come* and *not loaded*: one constant each, the product
owner's to change. Whether the main chart should stop writing its own readout twice on some keys (Home from
the newest bar, an arrow past the window's edge), which it does today and this leaves alone. Whether
*retry* should turn *not loaded* back into *figures to come* while it is out: it does not, as the card's own
sentence stands until the answer too. That a readout does not name its chart. Whether a mouse that leaves a
chart the keyboard is on should leave the keyboard's bar where it was: § 10.3 has it go to the newest, on
the main chart too, and this keeps that.

**Three consequences, stated.** A pointer over a bar of a dimmed drawing that the page no longer has reads no
old figures: the readout tells the page's newest bar, *figures to come*. A chart with a read of its own
reads out when it is dimmed, with the keyboard on it or not: while its answer for a new view is out its
readout names that view's newest bar, with the figures its old drawing has for it or *figures to come*, and
*not loaded* once the read has failed (§ 10.4). And a bar is named at once only
where the page holds it: a screen the server has not answered has no words to give, so 4b names none.

**Not verified.** The states, the keys and the rows were driven through the page probe, by the tests above and
by random sequences of keys, wheels and Back in hour, day and week steps, in which both kinds of smaller chart
were compared with the main one. None of it was seen in a browser or under a screen reader. So it is unverified that one write of
a live region is one utterance, that a reader honours `aria-live` put on and taken off at focus (the smaller
charts already rely on it), and that a press on the main chart or the strip takes the keyboard from a smaller
chart, which is why no row has a drag. Two things were reasoned from the code and not driven: the wheel that
carries the window more than two screens off (from `trimmed()`), and that an arrow, Home or End never comes to
rest without its bar (from `rested()`).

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
| The purge waits for the job | set `collected_through` to ten days ago with 20-day-old source rows; a purge pass deletes nothing received after 60 minutes before the position | drop the clamp |
| The purge is unchanged while the job is healthy, and on a host that never ran it | the existing `PurgeTest`, plus a case with no position row | apply the clamp when the row is absent |
| *Not collected* is never zero | a response over a gap gives its buckets `collected_ms: 0` and no value | return zeros |
| The newest bucket is partial, not wrong | on the 2nd of a month, the month bucket's `collected_ms` is about two days and the page model's average divides by it | divide by `ms` |
| A server outage is not recorded as work, by an agent or its helpers | an agent `working` with three helpers open, then no batch and no sweep for five hours, then the helpers closed: `working_ms`, `seen_ms` and `helper_ms` all stop 300 s after the last batch | apply the condition to states only |
| A stuck fold holds the collection back not at all | hold one agent's fold for an hour: `stats_collected_through` keeps moving, and that agent's rows hold the state it froze in | wait for the fold |
| Present time that is no named state is *unsure*, not *away* | an agent rendered `unknown` for an hour with heartbeats arriving: `seen_ms` is the hour, the four named columns are zero, and the page model's *unsure* band is the hour | leave `unknown` out of `seen_ms` |
| A helper counts to its ceiling and no further, by every path | a dispatch call that sends nothing after its open, its stop sent at three hours **by the reporter's own stop event** (not a hand-written `tombstone_ref`): `helper_ms` over the three hours is one hour after the scheduled runs, after a repair of the stretch, and after `mezzanine:rebuild` and a second repair | end the helper at `closed_received_at` alone |
| A working helper counts for as long as it worked, by every path | a helper that starts a command every ten minutes for three hours, then stops: `helper_ms` is three hours on each of the paths above. | leave out the renewal of § 5.2 |
| A helper that left and came back counts for the time the floor had it, by every path | one silent for 61 minutes that then works 170 more; one whose agent went quiet for 16 minutes; one dropped and returned twice; one that came back after its session's `inferred_silence` end; one whose command waited for a stalled fold through a quiescence | read no `helper_returns`; ask for the early close from the open; delete the rows in a rebuild; end the absence at the command's receipt |
| A helper the server closed early counts to that close, by every path | an agent with a helper open goes silent for 15 minutes and the sweep closes the helper; the agent returns and sends the helper's stop: `helper_ms` is the same after the scheduled runs, after a repair, and after `mezzanine:rebuild` and a second repair | leave the `offline_quiesce` bound out |
| A fold that is behind loses no helper from the count | a helper starts and is collected before the fold has read it: `helpers_started` and its `helper_type` count are one, in the bucket its report arrived in | count from `calls` |
| An agent quiet at the start of a fill gets its real state | an agent whose first held transition is a day after the stretch: its state is that row's `from_render_state` | fall back to the current state |
| An agent that has not changed state in 14 days keeps its state | an agent with heartbeats arriving and no transition held: its time is counted in `seat_state.render_state` | count nothing |
| A held-back purge is counted | the position ten days old with 20-day-old rows: `purge_backlog_rows` counts them, and `fleet.stats` is `stalled` | count the backlog against the clamped boundary |
| The event-derived tables purge together | same set-up: no row of `sessions`, `attention_requests` or `intern_species` newer than that instant is deleted, and no `calls` row whose `closed_received_at` is after it | clamp only the tables the job reads |
| A count cannot stop the collection | one bucket holding 70,000 late events is written | a two-byte column |
| A time added up over helpers cannot stop the collection | an hour of 1,200 helpers that never stop, and a five-minute bucket of 15,000, are written | four bytes for `helper_ms` or `ms` in any one of the four tables |
| A stopped job is said in words | the last finished run 20 minutes old: the health line (PR 1) and the page model (PR 3) yield the problem line with the time | a threshold of a day |
| A limit bites | a `5m` request for 8 days is `422` naming the limit | no limit |
| Stats are not readable with a feed token, nor before the second factor | the three refusals of `AT-D2-19`'s shape against `/api/stats/series` | put the route in the `fleet.read` group |
| (card#16029) Tokens and cost are an operator's only | a signed-in non-operator asks for a usage measure: `403`, and the page model gives it no tokens panel or tile | admit the measure for every account |
| A retired agent is named to operators only | two retired agents: an operator reads each, and an observer reads one unnamed entry and one series that adds them up; a retired `seat_id` an observer asks for gets the same body as an unknown one, and neither name is in any answer | build the list for an operator whoever asks |
| A sum past PHP's integers is still a number | a month whose `ask_wait_ms` is twice the column's largest value: `200`, and a number of that size | cast the sum to an integer |
| One token cannot fill the breakdown table with model labels | 26 labels from one agent across an hour: 20 are kept, `other` holds the rest, the next hour has its own 20, and a repair of one bucket or of all leaves the same rows | leave the cap out; leave out the labels already held |
| Nor with helper types, by starting them or by leaving them open | 30 types that stop at once, then 30 left open across the hour: each hour and each of its buckets holds 20 and `other`, with the counts and times of the agent's own row; a gap filled later adds none | leave the cap out; apply it before the helpers' time is added |
| A time or a zone that does not exist is refused | 31 February, a NUL byte in `from`, and `tz=leapseconds` are each `422` | read the time without writing it back; build the zone outside the `try` |
| What the API admits is what this document says | § 9.1's measures by `by`, § 4.3's columns and § 9.3's ranges, compared with the code's lists | rename a measure in one of the two |
| No private text reaches the tables | a fixture with a title, a descriptor, a command and an `mcp__private__tool` call: no stats table holds any of those strings | store the tool's name as it arrives |
| Day buckets follow the viewer's zone | the same hourly rows asked for in `UTC` and in a zone 8 hours away give different day sums and the same total | ignore `tz` |
| Pan and zoom arithmetic | `stats-scale.js` under `node`: a zoom keeps the pointer's instant under the pointer; the clamps hold at 24 and 300 | zoom around the centre |
| One gesture is one entry in the history | the page over a stand-in document: ten moves of a drag write the address once, when it ends | write it at every move |
| The other charts follow a move once, when it ends | the page over a stand-in document: ten moves of a drag leave the tiles and the panels and ask for no breakdown; its end draws them over the new range | draw them at every move; leave them where a move ends |
| A screen is ready each side, and none past the present | the reads the page makes after its start, a short drag and a long one | read on the right too; draw a view that is not held |
| A move that ends where it began leaves the page as it was painted, and one that ends on a view never painted paints it | the page over a stand-in document: a drag there and back at rest, while the next view loads, over a view still loading, and after a failure | count a view as painted when it is asked for; forget that a failure dimmed the page |
| A read ahead that ends after the view it reached has failed is drawn | the page over a stand-in document: a slow read ahead, a slide past it whose own read fails, then the read ahead ending with an answer, without one, and after another view was asked for | leave the chart as it was; draw the older view over the newer |
| So is one whose own read fails after the read ahead, and a view read again that was all there still says that it failed | the page over a stand-in document: the same slide with the read ahead let in first, and a range pressed again | dim the whole view; draw it whether or not it lacked a bucket |
| A button beside a refusal is one that would be answered | the server's refusals, each with what it says would help, and the page's buttons for each | offer every agent for any refusal of a filtered view |
| A pen that only passes over a chart takes its readout with it, and what it tapped stays | the page over a stand-in document: a pen held over a bar and gone, and a tap whose pen rises over the same bar or over another | clear for a mouse alone; clear for every pen |
| A press whose end the browser keeps does not outlast the pointer's next move | the page over a stand-in document: a press with no lift, a move with no button held, and a wheel, on the chart and on the strip | listen for the lift alone |
| No two rows of a table read the same on the night the clocks go back | the page model's five-minute buckets in London and on Lord Howe Island | leave the offset out |
| The card stands only over the chart its bar is on | a bar pressed while the next chart loads: the card is shut by the chart that lands | leave it open |
| A label stays on its bucket while the chart is panned | the same day ticks from two windows a day apart | count the labels from the window's edge |
| § 10.5 holds in a phone's window either way up | `tools/design/floor-chrome.browser.mjs --stats`, by hand: the served page in a browser at 390 × 844 and 844 × 390, moved by a finger, and its width and its drawings' words at each width of the sweep | one for each check, in the tool (`--selftest`) |
| (§ 10.10) What the keyboard is on is never hidden from under it | the page over a stand-in document: a view with no agent chosen, and Back, with the keyboard on the main chart, on a smaller one, on its table and elsewhere; *retry* and *show every agent* pressed; and `--stats` above, with a browser's own Back and Forward | leave the keyboard on what was hidden |
| (§ 10.13) On a smaller chart a key acts on the bar its readout tells, and one readout speaks | the page over a stand-in document, by § 10.13's table of tests: Back to day, week and month steps, a key in the moment of a move, an answer still out, a read that fails, and the writes to each live region | keep a bar of its own in the key handler; point before the window moves; match a bar by its beginning alone; leave the main chart's readout live |
| Every chart has its table | each chart's model yields table rows equal to its drawn buckets | omit the last bucket |
| (card#16029) Usage is the sum of what arrived | three `delta` requests for one agent, two helper types on one model: the bucket rows hold the sums by scope and model | overwrite instead of add |
| (card#16029) *Usage not reported* is not zero, for any period | an agent with turns on three days and usage rows on the third only: the page model marks the first two days *usage not reported*; and a turn at 13:59:50 whose usage lands at 14:00:30 is not marked | draw zero; judge a bucket without the one after it |
| (card#16029) The token is in the `0600` config and nowhere else | install route A on a seat whose settings file is `0644`, with a fixture token: no file under the seat's settings directory or the installer's backups holds it; after a rotation the helper prints the new one | write the header into the settings' `env` block |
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
| 1 | The five-minute and hourly tables, the breakdown tables, `stats_coverage_5m`, `stats_gaps`, the `calls (is_dispatch, closed_received_at)` index; `mezzanine:stats` with `--from/--to`, `--status` and `--skip-to`; the schedule line, whose first runs are the first fill; the purge's clamp over the event-derived tables, the unclamped backlog count and the two new plan rows; the two `stats` fields of the fleet health object, the floors' health-line row and the lobby's reading. | 16028 | — | 4 | history exists and outlives the purge; a stopped job is said on the lobby and the floors; § 11's collection and purge rows; the job's measured cost |
| 2 | `GET /api/stats/series` and `GET /api/stats/agents`, with the limits and the auth. `measures` admits § 4.3's columns only; § 7.7's are admitted by PR 7, with their tables | 16028 | 1 | 4 | the page's data is correct before any chart exists; a person can read it with a browser |
| 3 | `/stats`: the nav item, the controls, the address, the main chart (agents and helpers) with its table, the empty and broken states, the problem line. Step buttons and range shortcuts move through time; no drag yet. | 16030 | 2 | 4 | the request's first sentence is met end to end |
| 4 | The measurement of § 7.2, written into `EVENT-SCHEMA.md` § 6.0 and § 17 with its fixtures. No product code. | 16029 | — | 1, 2, 3 | which token route is real; D3 can be answered with numbers |
| 5 | The other charts: where the time went, the *More* panels, hours of the day, the headline tiles | 16030 | 3 | 6, 7 | § 8's first-build measures are visible |
| 6 | Drag to pan, wheel and pinch zoom, the overview strip, the keyboard, the drill-down card and click-to-filter | 16030 | 3 | 5, 7 | the stock-chart interactions; the product owner judges the feel (§ 10.7's fallback is decided here) |
| 7 | Token collection by the route D3 chose: the receipt (route A) or the wire members (route B), `stats_usage_*`, the installer or reporter change with its version step and measured cost | 16029 | 1, 4, **and D3's answer** | 5, 6 | token numbers arrive and are correct |
| 8 | The tokens chart and tile, for operators only, and the per-turn measures | 16030 | 2, 7 | — | the request's second sentence is met |
| 9 | The narrow-screen pass and the width sweep rows for `/stats` | 16030 | 5, 6 | 8 | § 10.5 at 390 × 844 and 844 × 390 |

1 → 2 → 3 is the spine. 4 starts on day one beside it, because its answer gates 7. 5 and 6 touch
different modules (`stats-model.js` and the Blade view against `stats-page.js` and `stats-scale.js`)
and one stylesheet; each adds its rules in a block of its own.

---

## 13. What could falsify this, and what is deliberately not defended

| Hazard | What catches it |
|---|---|
| The job double-counts after a crash | replace-not-add, and § 11's first row |
| A server outage is recorded as hours of work, by agents or helpers | present time needs a batch in the last 300 s (§ 4.3), for state and helper time alike |
| A scheduled run, a first fill and a repair disagree about a long helper | the ceiling and the early close bound the count on every path (§ 5.2), and § 11's rows on a helper run all three |
| The newest bucket reads low or blank | `collected_ms` (§ 5.4, § 9.2) |
| The purge deletes uncollected history, or a rebuild meets half-purged tables | § 5.3's clamp over every event-derived table, and its checks |
| The held-back store grows unseen | the unclamped backlog count and `fleet.stats` (§ 5.3, § 5.4) |
| A dead job reads as a quiet fleet | § 5.4; § 11's rows on *not collected* |
| A chart request scans years | § 9.3 |
| A private string is stored | the tool-family rule, the attribute allowlist, and § 11's fixture |
| Totals change when an agent is retired | § 9.1 keeps retired agents in history |

**Known costs, stated and not defended.**

- **What *as shown* means**, in § 4.1.2: a helper gone after 60 minutes of silence until its next command, unless its
  agent waits for a person and it was launched, or started a command, since that agent's last wait ended,
  delayed reports counted on arrival while the stretch reads *away*, and a stalled fold recorded
  as the state it froze. A helper whose stop was lost likewise counts to its ceiling.
- **Away time counts as not working** in every average, and an agent whose reporter is switched
  off reads *away*.
- **A server outage reads as every agent away, and draws as zero, not as a gap.** The stats cannot
  tell it from a night with every machine off: in both, no reports arrived. The dashboard showed
  nothing at all during an outage, so zero is not quite what was shown. Telling the two apart needs
  a stored record of when this server was up, which it does not keep, and none is added here.
- **With the sweep stopped and this server up**, no *gone quiet* transition is written, and the
  stats still read a silent agent as away after five minutes. What the floor draws in that fault
  was not read for this plan.
- **A helper that starts while the fold is behind** (a stuck agent, or a long `mezzanine:rebuild`) is
  counted in *helpers started* on time, from its event. Its time is read from `calls`, so a bucket
  collected before the fold wrote the call has none of it, as the floor showed none. A later repair of
  the stretch adds it. In the same way a stop the fold has not read yet leaves the helper counting
  until it does, to its ceiling at most, and that ceiling moves an hour at a time while the agent reads as waiting for a person. A helper put
  back from an old command after it had finished counts from that return until its stop is read. A repair after the
  fold has caught up takes both out (§ 5.5).
- **A helper whose `subagent.spawn` was lost** has its time counted and is not in *helpers started*.
- **A silent agent's helpers stop counting up to 10 minutes before the floor drops them.** Present time
  ends 300 s after the last batch, when the floor turns the agent to *gone quiet*; its calls stay open
  until the sweep closes them at 900 s. If its reports resume between the two, the helper counts again
  from there.
- **Under `delta`, a lost usage request is lost and a retried one may count twice** (§ 7.5).
  Neither is measured.
- **After a token rotation, a running session's usage is refused for up to 29 minutes** if the old
  token is revoked at once (§ 7.5).
- **The server's own resolutions of an ask** are not events and are in neither `asks_answered` nor
  `ask_wait_ms` (§ 4.3). `blocked_ms` still holds the whole wait.
- **Under route A a seat's usage is on one site**, and a seat that already exports telemetry
  elsewhere reports none (§ 7.5).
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
| `FLEET-STATE.md` § 2.1, § 2.2 | a row for `mezzanine:stats`, and one for its failure | PR 1 |
| `FLEET-STATE.md` § 7.2, § 8.2.1, § 8.2.2, § 8.2.4; `FLOOR.md` § 4.1, § 4.2, § 5.3, § 5.5 | the health object's two `stats` fields, the worked snapshot's size with them, and what makes `purge_backlog_rows` rise; the lobby's reading and the floors' health-line row, dot and notice for them | PR 1 |
| `FLEET-STATE.md` § 6.4 | the DDL of the new tables and the new `calls` index | PR 1 (PR 7 for `stats_usage_*`) |
| `FLEET-STATE.md` § 6.7 | retention rows for the stats tables; the purge's clamp as a fourth line of the retention chain; the backlog's unclamped count | PR 1 |
| `FLEET-STATE.md` § 6.8, § 12 | the measured row costs; every new number | PR 1 |
| `FLEET-STATE.md` § 9, § 1.2 | the stats routes' gate, and that the read API is built | PR 2 |
| `FLOOR.md` § 4.2 | the nav's new item | PR 3 |
| `EVENT-SCHEMA.md` § 6.0, § 17 | the MEASURED rows and fixtures | PR 4 |
| `EVENT-SCHEMA.md` § 6.11 or a new receipt section; § 14 | route B's members, or route A's route | PR 7 |
| `fleet-reporter/UPDATES.md`, `INSTALL*.md`, `docs/CREDENTIAL-ROTATION.md` | the version row, the install step, and what a rotation means for sessions still running (route A) | PR 7 |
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
| (route A) The harness asks the headers helper for the token at session start and every 29 minutes | the vendor's reference | M3 | when a running session next asks: up to 29 minutes after a rotation it still sends the old token |
| A helper leaves the floor at its ceiling | the fold and the sweep, which both write `orphan_due_at`, and the sweep, which closes on it | the job reads the column and assumes the sweep honoured it | a sweep that was not running: the helper stayed on the floor past the ceiling, and the stats count it to the ceiling |
| A helper was off the floor between `left_at` and `returned_at` | the fold, which writes `helper_returns` from the call's close and its own clock | the job reads it and assumes the sweep closed the call within a pass of `left_at` | a sweep that was not running |
| (route A) Each usage request is delivered once | the harness's exporter | nobody: the server adds what arrives | a lost request, and a retry of one already taken (§ 7.5) |
| The job has finished a stretch before the purge deletes it | `stats_collected_through` | the purge's clamp | — |
| The browser's zone name is one the server's zone database knows | the browser | the server refuses an unknown name with `422` | a zone the two databases define differently for a past date |

---

## 16. Decisions only the product owner can make

**Decided by the operator on 2026-12-29** (the records are on card#16028 and card#16030):

- **What a figure means: what the dashboard showed at the time**, with no correction afterwards
  (§ 4.1.2).
- **D1 — retention: five-minute detail for 90 days, hourly totals for good** (§ 4.6; about 90 MB
  steady for 12 agents, § 4.7).
- **D2 — access: every signed-in account opens Stats now; the tokens panel and the cost tile are
  for operators only when they ship** (§ 9.1, § 10.2).

**Still open.** Each has a recommendation, and the plan is written to it. PR 7 waits on D3; nothing
else waits.

**D2, one consequence still to settle — a retired agent's name.** Built to the recommendation, (ii),
and to the agent's `seat_id` as well, which is its name (§ 9.1); a different answer changes it.
History keeps retired agents, so an observer could read a retired agent's **name** in the filter and
the drill-down. No other page shows it to them: the floor drops a retired agent, and the admin list is for operators.
- *(i) Show the name to everyone who may open the page.* Example: the filter lists *Tansy —
  retired*.
- *(ii) Show the name to operators only.* An observer sees *a retired agent* in the filter and the
  drill-down, and the totals still include it.
**Recommendation: (ii).** It keeps the totals whole and gives an observer nothing the rest of the
product withholds.

**D3 — How token usage is collected, and what it may cost on agents' machines.**
This is asked again, with numbers, when § 7.2's measurement is in. The shape of the choice:
- *(A) Turn on the harness's own usage export, pointed at Mezzanine.* Nothing is added to the
  reporter's work. Each seat runs the installer once. Gives tokens for the agent and for its helpers
  separately, by model, and cost. Five consequences:
  - **One site only.** The harness has one export destination. A seat that reports to two Mezzanine
    sites (production and the sandbox) has its token usage on one of them; the other says *token
    usage is not reported to this site*. Example: an agent on both sites shows 1.2 million tokens
    today on production and that sentence on the sandbox.
  - **The account's e-mail address is sent to this server once a minute, and that cannot be turned
    off.** The harness attaches it to every export. Mezzanine keeps none of it — not in a table, not
    in a log, not when a request is malformed — but it does travel, over TLS, to the Mezzanine site.
  - **The figures are what arrived, not a ledger.** Each request carries the usage since the last
    one. A request lost while this server is down is lost; a request the harness sends twice may be
    counted twice. How often either happens is not known until it is measured. A period in which an
    agent took turns and no usage arrived reads *usage not reported*, not zero.
  - **One small program runs on the agent's machine at session start and every 29 minutes**, to
    hand the harness the seat's token, so that the token is never copied into the settings file,
    which other accounts on some machines can read. Its cost is measured before this is asked
    again.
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
no new process, file read or send from a hook or the status line; at most 200 bytes on an event
already sent; at most 0.1 ms a status-line render; and for (A), no harness cost outside the
measurement's own spread, and the helper's measured cost.
Example: a seat on reporter `0.11.5` runs `node install.js` once; under (A) its settings file gains
the telemetry variables and the helper's line and its reporter's hooks do exactly what they did,
under (B) each status-line render copies six more numbers.
**Recommendation: yes, once, at that ceiling, bundled with the next reporter update that is going
out anyway,** so seats are asked to update one time and not two.

**D5 — The words.** *Helpers* (not *subagents* or *interns*) on this page, following card#15935's
D4; *waiting on a person*, *stuck*, *finished* for the states, following that plan's wording table.
Two more:
- ***unsure*** — the agent was reporting and the server could not say which of the other states it
  was in. Example: its turn ended while a background build was still running. It is card#15935's
  word for the same state on the floor.
- ***away*** — the agent was not present: the floor showed it as gone quiet, away or reporting off,
  or this server was receiving nothing. It counts as not working. *Away* is card#15935's word for
  the floor's `offline`; here it also covers that plan's *gone quiet* and *reporting off*, which the
  charts do not separate.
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
`FLEET-STATE.md` § 8.2.4. For the later revisions: both writers of `orphan_due_at` as they were before card#16106
(`Projector::toolStart()`, `::subagentSpawn()`) and `ORPHAN_DISPATCH_MS`, the sweep's orphan close, `Sweep::CADENCE_S`,
`Derivation::link()` and `render()`, the rebuild's `reset()` and its event read, the columns of
`calls`, the lobby's `indicators()`, the installer's `writeSettings()`, `checkPreserved()` and
`backup` step, and the one caller of `healthLine()`. The two vendor pages in § 7.1 were fetched on
2026-12-28.

**Run:** `python3 tools/design/verify-fleet-state.py` and `python3 tools/design/verify-floor.py`,
the two design-doc verifiers that cover the two documents this change amends. Both were seen failing
once on this change (a link to this file before it existed) and pass with it.

**Not verified.**

- **Nothing was measured on a seat.** Every harness fact in § 7.1 is DOCS-CITED or UNVERIFIED as
  marked, and the OpenTelemetry row was read through a summarising fetch of half the page.
- **§ 9.3's timings are of generated tables**, on one host, and the seat count was not read (§ 3). § 4.7's and § 5.6's
  figures were measured when the store was built, on an invented fleet and on no real one.
- **That added health fields move no `feed_version`** is the design review's reading of
  `FLEET-STATE.md` § 8.1; this plan did not re-read it.
- **How the harness's exporter behaves under `delta`**: whether it retries, what a retry carries,
  how large a body is (§ 7.5). Nothing about it is measured.
- **That the harness calls the headers helper for the metrics exporter**, and what the helper costs
  (§ 7.5): DOCS-CITED, from the first half of the vendor page. M3 and M4(c) measure both.
- **That the sweep writes the *gone quiet* transition within one pass of 300 s** was read from
  `Derivation::link()` and the sweep's pass, not run.
- **Whether the product has an operator check a route can use** for D2's tokens-and-cost gate; the
  admin console has one, and it was not read.
- **How fast a real backlog drains** through the scheduled first fill: only the invented one of § 5.6
  was.
- **The chart libraries' loaded sizes.** The figures in § 10.7 are the registry's package sizes.
- **The mockup** was written as self-contained, network-free HTML and was not opened in a browser.
- **No PHP suite, browser tool or reporter selftest was run**, by instruction: the host is loaded.
- **The feel of pan and zoom** cannot be designed on paper; PR 6 is where it is judged.
- **§ 10.13 in a browser or under a screen reader.** Its own last paragraph says what was driven through
  the page probe and what was only reasoned.
