# D2 — the fleet-state model and feed contract

**Wire events → durable fleet state → the floor.** What the server keeps, what it derives, and the
contract every consumer reads.

> **Status: Draft — pending design review.** Owner: aimla-pm. Gate:
> [`docs/PLAN.md § 2`](../PLAN.md#2-design-first-gates--the-order-is-the-plan) (P0 design, board 14).
> Written to the **standalone-implementer standard (D-14)**: an agent holding only this file and
> [D1](EVENT-SCHEMA.md) must be able to build the store, the fold and both read surfaces. The build is
> tracked step by step in [Appendix B](#appendix-b--what-an-implementer-builds-from-this), and the
> application lives in `server/`. Every number carries its derivation;
> every failure path names its behaviour and its observable. Decisions a reviewer is most likely to
> contest are collected in [§ 13](#13-decisions-taken-revisable-at-review), and each is **decided**,
> not parked. The obligations [D1](EVENT-SCHEMA.md) places on this document are enumerated in
> [Appendix A](#appendix-a--every-d1-obligation-and-where-it-is-discharged), one row per obligation,
> each pointing at the section that discharges it.

---

## 0. Overview

1. **D1 is upstream and is not restated here.** [D1](EVENT-SCHEMA.md) owns the wire: the 14 event
   kinds, the batch envelope, ingest authentication, validation, error bodies, rate limits and the
   atomic-batch rule. This document owns everything after a batch is durably accepted: the store, the
   derivation, and the two read surfaces. Where a fact belongs to D1 it is **cited by section**, never
   copied.
2. **State is a pure function of stored facts, not a stored state machine.** The fold projects wire
   events into six fact tables (sessions, calls, attention requests, and three counters/registry
   tables); the seat's rendered state is recomputed from those facts by one deterministic function
   ([§ 4.3](#43-the-derivation-function)). Nothing in this design can get stuck in a state, because
   there is no state to get stuck in — and every fact the function reads has a **stated exit**
   ([§ 4.6](#46-every-open-fact-has-a-ceiling)): a clock for every fact but the attention request,
   whose exits are events: its own `attention.resolved`, its session ending, or a session of the seat
   starting (card#9527, card#16008).
3. **Derivation is asynchronous, by D1's own contract.** [D1 § 4.6](EVENT-SCHEMA.md#46-successful-response)
   returns `202` because "the server has durably accepted the batch for processing, and state
   derivation is asynchronous". The ingest writes the durable log; a separate **fold worker** advances a
   per-seat cursor over it ([§ 6.5](#65-the-fold)).
4. **Delivery is never activity.** Every timestamp derived from *receiving* data is named
   `*_received_at` / `last_receipt_at` and may drive only transport states. A claim that a seat was
   *doing* something comes only from that seat's own turn and tool events. [§ 3](#3-delivery-is-not-activity)
   is that rule and its enforcement.
5. **Silence is a rendered state.** A seat that stops reporting becomes `stale` at 300 s and `offline`
   at 900 s, carrying `no_data_since` — never a stale `working` glyph, never a quiet row removal, and
   never `idle` ([D1 § 9.1](EVENT-SCHEMA.md#91-the-cadence-and-the-alarm), `D2-MUST` #2). The same
   property is built one layer out, in the feed itself: a browser can always tell "the fleet is quiet"
   from "the feed died" ([§ 8.3](#83-the-websocket-delta-feed)).
6. **The store is MariaDB, on the application's host or on a host of its own** (operator decision,
   `docs/PLAN.md` D-15 and its 2026-09-09 and 2026-09-14 amendments; production's is local). The design
   is sized for the worse of the two, where every query crosses a network, so it batches writes, reads a
   snapshot in one query, and states a
   fail-posture for the store being unreachable on every path that touches it ([§ 2.2](#22-fail-posture-per-path)).
7. **Two read surfaces with two different compatibility postures.** The REST snapshot has an
   independently-upgraded consumer (the bridge's autonomy watchdog), so it carries a version line and
   the additive-change discipline. The SSE delta feed ships with the browser code in the same
   deploy act, so it does not — and says so, rather than inheriting a rule it does not need
   ([§ 8.1](#81-two-surfaces-two-compatibility-postures)).
8. **Snapshot-then-deltas is a protocol, not a sequence.** The client opens the stream first, buffers, then
   fetches the snapshot, then discards buffered deltas at or below the snapshot's watermark. The
   watermark is a server-minted per-seat `state_version`, **not** D1's `(seq_epoch, seq)` — and
   [§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq) states exactly why both exist and which
   is authoritative for what.
9. **Every server-side predicate reports both branch counts and alarms when one goes constant**, the
   same structural backstop D1 builds for the reporter ([D1 § 9.4](EVENT-SCHEMA.md#94-the-predicate-constant-alarm)),
   applied to this plane's own predicates ([§ 5](#5-server-side-predicates-and-their-controls)). A peer
   install ran 30 days dark on exactly this failure and the incident is cited where the rule is stated.
10. **The store's names are pinned and published before anything is built** — production, sandbox and
    test database names, and the test-suite pins that make a test run incapable of touching the other
    two ([§ 6.2](#62-database-names-pinned-and-published)).

```
   seats (D1)          │  Mezzanine host                                    │  consumers
   ─────────────       │  ────────────────────────────────────────────      │  ─────────
   fleet-reporter ──▶ POST /api/ingest/events        (D1 § 12, card #7338)
                        │        │                                          │
                        │        ▼  one transaction                         │
                        │   ┌──────────────┐    MariaDB, local or own host  │
                        │   │  events      │◀── durable log, 14-day         │
                        │   │  batches     │    retention, dedup key        │
                        │   └──────┬───────┘                                │
                        │          │ per-seat cursor (fold worker)          │
                        │          ▼                                        │
                        │   ┌──────────────────────────────┐                │
                        │   │ sessions · calls · attention │  facts         │
                        │   │ seat_state · transitions     │  + projection  │
                        │   └──────┬───────────────────────┘                │
                        │          │  derive() ─ one function               │
                        │          ├──────────▶ GET /api/fleet/snapshot ────┼─▶ browser (MFA)
                        │          │            GET /api/fleet/seats/…      │   watchdog (mzr_ token)
                        │          └──────────▶ GET /api/fleet/stream  SSE ─┼─▶ browser only
                        │   sweeper (15 s): staleness, orphans, ceilings    │
```

---

## 1. Scope, non-goals, and the D1 boundary

### 1.1 What this document owns

| Owned here | Section |
|---|---|
| The per-seat state model: states, entry and exit edges, ceilings, and what may never mint a state | [§ 4](#4-the-seat-state-model) |
| Server-side predicates and the control that proves each can answer both ways | [§ 5](#5-server-side-predicates-and-their-controls) |
| The store: deployment posture, database names, DDL, the fold, retention, sizing, migrations | [§ 6](#6-the-store) |
| Where D1 § 12.7's server-side counters live and how they are exposed, plus this plane's own counters | [§ 7](#7-counters) |
| The feed: REST snapshot, SSE deltas, snapshot-then-deltas, gaps, reconnect, backpressure | [§ 8](#8-the-feed-contract) |
| The coordination read surface: which of [D1 § 18](EVENT-SCHEMA.md#18-the-coordination-event-producer)'s coordination facts reach a reader, on which message, and what a consumer may conclude from them | [§ 8.3.3](#833-the-coordination-objects) |
| Read-side authentication and rate limits | [§ 9](#9-read-side-authentication) |

### 1.2 Non-goals — stated so an implementer cannot widen scope in good faith

| Not in this contract | Why, and who owns it |
|---|---|
| **The wire schema, ingest auth, validation, error bodies, rate limits, the atomic-batch rule** | [D1](EVENT-SCHEMA.md). This document consumes an accepted batch; it does not re-specify how a batch becomes accepted. Card #7338 builds the ingest from D1; card #7339 builds everything here. |
| **Anything rendered** — desks, floors, sprites, animation, the identity→desk mapping | D3 (`docs/design/FLOOR.md`). This document ends at a JSON object and a state name. Where D1 or this document says "renders", it is naming the **obligation** D3 inherits, not the pixels. |
| **Ingest of kanban board events, and the coordination receipt route itself** | ⚠ **Half of this row went stale when D1 § 18 landed and it is repaired rather than reworded.** The **kanban poller** is designed in [`docs/design/BOARD-TASK.md`](BOARD-TASK.md) (D4) — *outside* this contract, which is where this row has always placed it — and what this document adds is the store column its output lands in ([§ 6.4](#64-ddl)) and the merge that reads it ([§ 4.9](#49-the-task-title-merge-and-what-is-not-specified-here)), never a second derivation of it. The **GitHub coordination receipt is designed** — [D1 § 18](EVENT-SCHEMA.md#18-the-coordination-event-producer) owns its endpoint, authentication, validation order and every derived fact — and what this document adds is the read surface those facts reach a reader on ([§ 8.3.3](#833-the-coordination-objects)), never a second derivation of them. [§ 4.9](#49-the-task-title-merge-and-what-is-not-specified-here) specifies the *merge rule and the columns* — which are state-model questions and therefore D2's — and carries what is still open about the board producer with its cost, rather than inventing it. |
| **The autonomy watchdog** | A separate fleet track. Mezzanine's contribution is the REST snapshot ([`docs/PLAN.md § 3`](../PLAN.md#3-work-breakdown)), and this document specifies it as a first-class consumer. |
| **MFA and the browser session** | Card #7334 (Fortify + a stock TOTP package, D-04). This document states *which* surfaces MFA gates and what a failed gate returns; it does not specify the second factor. |
| **Alerting, paging, e-mail** | There is no notifier here. Every degraded condition surfaces as a counter, a badge and a rendered state. A fleet that wants a pager reads the REST snapshot. |
| **Historical analytics beyond the retention window — in this contract** | ⚠ **Reversed as a product non-goal by an operator ruling of 2026-12-28 (card#16028), and this row is narrowed rather than deleted.** The ruling asks for a long-term record of how many agents and helpers run, and of token usage, stored in the database and charted on a Stats page. Until then this row read: *"There is no warehouse, no roll-up table and no trend history, deliberately: the product answers what is happening now, and a second, slower copy of the data with its own schema is a second thing to keep true."* What stands: retention of everything this document defines is still 14 days ([§ 6.7](#67-retention-and-purge)), and no surface of this contract — the seat-state object, the snapshot, the delta feed — carries history. What changed: summary tables that outlive the 14 days, the scheduled job that fills them and the read API over them are designed in [`plan-16028-stats.md`](plan-16028-stats.md). **The store, the job and the read API are built** — the process in [§ 2.1](#21-processes), the tables in [§ 6.4](#64-ddl), the retention in [§ 6.7](#67-retention-and-purge), who may read them in [§ 9](#9-read-side-authentication). The Stats page draws the record; token usage is not built. The cost this row named — a second copy with its own schema to keep true — is real, and the plan's § 4 is where it is paid for. |
| **Backups of derived state** | Everything except `events` — and, since card#9208's reversal, the **authored building documents** of [§ 6.11](#611-the-authored-building-store--room-maps-the-layout-and-their-revisions), which no replay re-derives — is re-derivable by replay ([§ 6.6](#66-rebuild-from-the-log)). [§ 6.10](#610-durability-posture) states the whole durability position, including what a total loss of the store actually costs. |
| **Any server → seat channel** | D1 § 1 forbids it and nothing here needs it. The read plane is read-only in both directions: it never writes to a seat and never asks one for anything. |

### 1.3 The boundary, stated as a rule

**A fact has one home. If [D1](EVENT-SCHEMA.md) states it, this document cites it by section number and
does not paraphrase it.** Where this document *adds* a rule on top of a D1 fact — a server-side ledger
close D1 does not specify, a clock choice D1 leaves ambiguous — it says so in the sentence that adds it
and files the underlying gap in [§ 14](#14-open-questions-for-the-review-loop) as a D1 amendment need.
This document **never edits D1**: an amendment is a request, not an edit, because a downstream document
silently correcting its upstream is how two documents start disagreeing about which one is the contract.

---

## 2. The two planes, and what each one owes

### 2.1 Processes

**The rows of this table are the processes this design defines** — those that run on their own, and
one an operator invokes — all of which must be individually restartable without losing or
double-applying anything.

**This table is what a host is provisioned from, and it deliberately states no count.** An earlier
revision opened with *"Five processes"*. The feed heartbeat ([§ 8.3](#83-the-websocket-delta-feed))
was then built as a sixth, this table did not gain a row, and the figure went on reading as though
the set were complete — so a host provisioned from it would have supervised everything except the
heartbeat, and any channel quiet for 45 s would have rendered its feed dead against a healthy fleet,
with nothing erroring anywhere (card#9181). A figure beside the set it counts is a second copy of
that set and goes stale the moment a process is added; the set is what an operator actually reads.
**Add a process, add a row** — and there is no number here to update with it.

⭐ **The transport is a row here since card#9287, and the row is a request, not a daemon.** An earlier
revision named Reverb as the feed's transport and said outright that this table did not carry it — *a
gap rather than a decision* — so *provision what § 2.1 lists* stood no socket server up. That gap is
closed by removing the thing it was a gap for: [§ 8.3](#83-the-websocket-delta-feed) now pins the feed
to native Server-Sent Events served by PHP-FPM, and the process that serves it is the **feed stream**
row below — one ordinary HTTP request per open browser, supervised by nothing but the FPM pool that
serves every other request. Its cost is a worker pinned per browser, priced in § 8.3 as a **named,
checked deploy requirement** rather than a sizing note.

| Process | Kind | Cadence | Job | If it dies |
|---|---|---|---|---|
| **ingest** | HTTP request (PHP-FPM) | per batch | validate per [D1 § 12.1](EVENT-SCHEMA.md#121-validation-order), write `events` + `batches`, the seat's **`head_event_id`**, the **received seq mark** (`last_received_seq_epoch`, `last_received_seq`, `last_received_seq_at`) and **`seq_gap`** counted over every `seq` the batch carried, duplicates included ([D1 § 10.2](EVENT-SCHEMA.md#102-ordering-seq-and-gap-detection), card#12210), and — only on a batch that finds the seat caught up, its first-ever batch included — the **seed of `fold_cursor_received_at`** ([§ 2.3](#23-a-frozen-fold-is-the-dangerous-degradation)), all in one transaction **whose first statement locks the seat's `seat_state` row** ([§ 6.5](#65-the-fold)); then, that transaction committed, signal the **fold** (below) and return `202` | the reporter spools and retries ([D1 § 11.5](EVENT-SCHEMA.md#115-retry-and-backoff)); nothing is lost until a seat's 8-day residency cap |
| **fold** | long-lived daemon (`mezzanine:fold`), supervised by the deploy user's crontab (`bin/supervision.sh`) | woken by the ingest after each commit, ≤ 1 s backstop | advance each seat's cursor (`fold_cursor_event_id` **and `fold_cursor_received_at`**) over `events`, project facts, recompute state, emit deltas | states **freeze** while receipts keep arriving — the one degradation that could look healthy, so it is badged and alarmed ([§ 2.3](#23-a-frozen-fold-is-the-dangerous-degradation)) |
| **sweep** | long-lived daemon (`mezzanine:sweep`), supervised by the deploy user's crontab (`bin/supervision.sh`) | every **15 s** | apply the time-derived jobs, and this is their one list: staleness ([§ 4.5](#45-link-states)), orphan-timeout closes ([§ 4.6](#46-every-open-fact-has-a-ceiling)), compaction ceilings ([§ 4.6](#46-every-open-fact-has-a-ceiling)), the leaving-live clears ([§ 4.5](#45-link-states)), offline quiescence ([§ 4.6](#46-every-open-fact-has-a-ceiling)) and the predicate-constant alarms ([§ 5](#5-server-side-predicates-and-their-controls)). An attention request is not among them: since card#9527 it has no time-derived exit ([§ 4.4](#44-activity-states-every-entry-and-exit-edge)), and the job that fired its 60-minute ceiling is retired — `App\Sweep\Sweep` keeps the remaining jobs' numbers, so its JOB 3 is a gap. Each pass also recomputes `link_state` and `render_state` for **every** seat, which is what makes a time-derived transition arrive at all, and a pass that moves a version-bearing field bumps `state_version` and enqueues its delta under [§ 6.5](#65-the-fold)'s per-writer rule like any other writer | time-derived states stop advancing; a dead seat keeps rendering its last activity state. Detected the same way as a frozen fold — `sweep_last_run_at` feeds fleet health |
| **feed heartbeat** | long-lived daemon (`mezzanine:feed-heartbeat`), supervised by the deploy user's crontab (`bin/supervision.sh`) | every **15 s** | write [§ 8.3](#83-the-websocket-delta-feed)'s `feed.heartbeat` to `feed_outbox` — **one row, fleet-wide, unconditionally** — whether or not anything changed and whether or not a client is connected — and, on a tick where `db`, `fold` or `sweep` changed value, [§ 8.3](#83-the-websocket-delta-feed)'s `fleet.health` for that change. A read of the store that fails publishes `db: "down"` rather than exiting — ⛔ **but only where the store is readable-but-degraded, and an earlier revision of this row overstated it.** This daemon's publish target is `feed_outbox`, which is in the SAME store ([§ 6.4](#64-ddl)): in a full outage it can write nothing, so it is not the messenger of that outage and this row no longer claims to be. Who tells whom, exactly: a **connecting** browser is told by the handler's on-connect `fleet.health`, a direct yield needing no outbox row ([§ 2.2](#22-fail-posture-per-path)'s stream-connect row); an **already-connected** browser is told by this daemon where the store still takes writes, and where the store takes none the messenger is the stream's own `feed.close{reason:"unavailable"}` ([§ 8.3](#83-the-websocket-delta-feed)) — not this daemon and not its silence. What the heartbeat's ABSENCE still means, and the whole of what it means, is a stream that ended without saying so — a killed worker, the proxy, the network — which arms the client's 45 s dead-feed timer ([§ 8.3](#83-the-websocket-delta-feed)) and is the reason the heartbeat is unconditional | **a quiet fleet and a dead stream stop being distinguishable — the one thing [§ 8.3](#83-the-websocket-delta-feed) built this message to separate.** The client's 45 s timer is armed by a message of *any* kind, so a stream with `seat.delta` traffic stays up by accident and a **quiet** fleet's stream — precisely the case the heartbeat exists for — renders `feed_down` and reconnect-loops against a perfectly healthy fleet. A `db`/`fold`/`sweep` change is also never announced to a connected client, this daemon being that message's producer. Nothing errors: receipts land, the snapshot serves, the deploy is green |
| **feed stream** | HTTP request (PHP-FPM), **long-lived** — `GET /api/fleet/stream`, one per open browser, and a worker pinned for as long as it is open ([§ 8.3](#83-the-websocket-delta-feed)) | polls `feed_outbox` every **250 ms**; re-checks the session every **15 s** ([§ 9](#9-read-side-authentication)) | yield `fleet.health` first — `db: "down"` if the store is unreadable ([§ 2.2](#22-fail-posture-per-path)) — then deliver every outbox row past its cursor that [§ 9](#9-read-side-authentication)'s filter admits, in `id` order, as [§ 8.3](#83-the-websocket-delta-feed)'s **visible prefix** — every committed row, which the writers' commit-order gate makes safe to read the moment it commits; end the stream on `fleet.reload`, on [§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq)'s stall bound, on **any read of the store that fails** — the connect read, a tick's read, or [§ 9](#9-read-side-authentication)'s session re-check coming back without an answer about the session — or on a re-check that came back **invalid**, saying which with `feed.close` ([§ 8.3](#83-the-websocket-delta-feed)) | that browser's `EventSource` errors and the client re-opens on the cadence [FLOOR.md § 2.2](FLOOR.md#22-connect-snapshot-deltas) owns ([FLOOR.md § 9](FLOOR.md#9-failure-paths-and-their-observables) F1, F3) — every other stream is a separate worker and notices nothing. **What a dead pool looks like is the one failure here that is not the feed's:** with every worker pinned, the snapshot, the health endpoint and the console queue behind the streams, which is § 8.3's requirement R2 and its named observable |
| **feed reload** | deploy command (`mezzanine:feed-reload`), run by `bin/deploy.sh` **immediately before** the deploy's opcache wait — no deploy reloads PHP-FPM, and the deploy user cannot (the pool's master is root's, `docs/PLAN.md § 5`) | per deploy | write one `fleet.reload` row to `feed_outbox` carrying the release's `feed_version`, **then wait tick + margin (1 s)**: every open stream reads a committed row on its next 250 ms tick ([§ 8.3](#83-the-websocket-delta-feed)), so when the command returns every stream that is draining has read it and ended with `feed.close{reason:"reload"}` ([§ 8.3](#83-the-websocket-delta-feed)) — which is what takes it off the previous release's code, since opcache revalidation reaches new requests only and the client's reconnect is a new request. ⭐ **What ends the streams that did NOT read it is DECIDED ([§ 14](#14-open-questions-for-the-review-loop) item 17, closed by measurement on card#9300):** `bin/deploy.sh` then reads the **stream pool's** full status over its `pm.status_listen` ([§ 8.3](#83-the-websocket-delta-feed) R2) and waits, up to a **30 s ceiling** (`MEZZ_FEED_DRAIN_CEILING_S`), for every request that **started before the row was written** to finish; at the ceiling it sends those workers **SIGTERM**, and the pool's master starts fresh ones in their place. ⚠ **The ceiling's default has a consumer at the CLIENT:** [FLOOR.md § 2.2](FLOOR.md#22-connect-snapshot-deltas)'s reload grace — the span in which a browser re-opens silently instead of rendering a failure over a routine deploy — is derived at [FLOOR.md § 12](FLOOR.md#12-every-number-and-where-it-comes-from) from this ceiling among other figures, so a host that raises `MEZZ_FEED_DRAIN_CEILING_S` beyond this default **can** hold the maintenance window past that grace — it does so on a deploy where a stream missed `fleet.reload`, since the drain returns as soon as no previous-release stream remains. No client can read the setting, and those two sections own what its viewer sees then. A stream is picked by **when its request started, never by its URI** — behind the front controller every request in the listing reads `/index.php` (measured) — and that is exact only because the pool is **dedicated** (R2): the only other requests the maintenance window lets into it are `503`s, milliseconds long. The signal needs no root because the pool runs as the deploy user, which the deploy's A14 refuses a host without. A residual the signal does not end, or a status that stops answering, is **logged and does not fail the window** — a deploy must not block, or stay down, on one wedged stream. ⚠ The poll and the signal are `bin/deploy.sh`'s and not this command's, which an earlier revision of this row gave the poll to: they read the host's FPM pool, which the deploy's one FPM reader already resolves (card#9300: never a second reader), and the command then runs the same on a host with no FPM at all | the deploy's window fails on it, like any other step of phase B. Were it skipped, streams would keep serving the previous release's code until each ended on its own clock — for a healthy client, not before its session expires ([§ 9](#9-read-side-authentication)) — and each client would learn of the deploy only when it next reconnected, from the first envelope whose `feed_version` it does not know ([§ 8.1](#81-two-surfaces-two-compatibility-postures)) |
| **purge** | scheduled command (`mezzanine:purge`) | hourly | delete rows past retention in bounded batches | the store grows; alarmed at a stated size, and the dedup guarantee is unaffected for 4 days ([§ 6.7](#67-retention-and-purge)) |
| **board poll** | scheduled command (`mezzanine:board-poll`) | every **1 min** | **first the link pass** (card#12447 — `BOARD-TASK.md § 4.4`): for every unretired seat whose `board_user_source` is neither `operator` nor `refused`, read the board user its last heartbeat declares; a declaration the board confirms — fingerprint equal to this site's `BOARD_API_BASE`, user a member of a configured board and not disabled — is written to `seats.board_user_id` with `board_user_source = declared`, counting `board_link_mapped`; a user another seat holds, or one that two declaring seats contend for in the same pass (then neither is written), is refused counting `board_link_conflict` on each refused seat; a user no configured board lists, or lists disabled, is refused counting `board_link_unknown_user`; no account type is read (seat ruling on card#12447: agent logins measure `human`, and the operator's pin or `--refuse` is the control against a wrong declaration); a fingerprint of another kanban is refused counting `board_link_site_mismatch`; a `declared` mapping whose seat now declares none, or declares a user the pass refused, is cleared in the same transaction counting `board_link_cleared` — the *declares none* leg only for a seat whose last batch's `reporter_version` is at least the build that sends the members; a degraded members read closes the pass for that poll and counts `board_link_failed` on the fleet while the card read below still runs. Every `seats` row the pass writes is locked `FOR UPDATE` first, in `id` order, and a UNIQUE refusal at the write is a conflict counted, never an error raised; then read the configured kanban boards' cards (`BOARD-TASK.md § 6.7`), join `assigned_user_id` to a seat through `seats.board_user_id`, and upsert `seat_board_task` for every mapped, unretired seat in one transaction — the tier-1 INPUT the fold and the sweeper derive `task_*` from ([§ 4.9](#49-the-task-title-merge-and-what-is-not-specified-here), `BOARD-TASK.md`), counting `board_poll_ok`. ⛔ It never writes `seat_state`, and a degraded read writes **nothing at all** — `board_poll_failed` increments and not one row moves | `observed_at` stops moving, every tier-1 title is dropped at its 30-minute bound and `task.degraded` goes true per seat — a degradation that is rendered rather than silent. A poller that NEVER ran is the one case that signal cannot show, and `board_poll_ok` at `0` on `GET /api/fleet/health` is its instrument |
| **stats** | scheduled command (`mezzanine:stats`) | every **5 min** | sum what each agent and its helpers did in each five-minute bucket that has passed, and in each hour, from the rows the ingest, the fold and the sweep wrote, two hours of history a run at most; its first runs on a host collect the history still held ([`plan-16028-stats.md § 5`](plan-16028-stats.md#5-the-collection-job-card16028)) | history stops at the last bucket collected, `fleet.stats` goes `stalled` past **15 min** ([§ 8.2.4](#824-the-fleet-health-object)), and the purge keeps every report not yet collected ([§ 6.7](#67-retention-and-purge)), so nothing is lost and the store grows |
| **seat→board-user** | operator command (`mezzanine:seat-board-user --seat=<seat_id> --board-user=<id> \| --refuse \| --clear`) | on demand | the operator's **pin** on `seats.board_user_id` — since card#12447 one of its TWO writers, the other being the board poll's link pass above: `--board-user` writes the column with `board_user_source = operator`, which the link pass never overrides; `--refuse` writes `NULL` with `board_user_source = refused`, which the pass also never overrides, so a seat whose declaration must not be honoured — a human's account, another install's seat on this site's board — stays unlinked by the operator's word; and `--clear` writes `NULL` to both and so returns the seat to automatic linking at the next poll — and **any** write of that column, by either writer, setting it or clearing it, deletes that seat's `seat_board_task` row in the same transaction, so a re-mapped seat cannot go on answering from the previous user's card for a poll cadence | no seat is a tier-1 candidate, which is the arrival state; the merge falls through to tier 3 with `task.degraded` false |
| **retire** | operator command (`mezzanine:retire --seat=<seat_id> --by= --reason=`; the seat id alone since card#13117), or the admin console's agent module — two entry points, ONE implementation (card#9070; [§ 4.10](#410-retirement-is-a-rendered-state) carries the amendment) | on demand | the **only** writer of retirement, and it does the whole of it in one transaction: set `seats.retired_at` / `retired_by` / `retired_reason`, recompute `render_state` (which [§ 4.2](#42-render-precedence) collapses to `retired`), write the transition row with `cause: operator`, bump `state_version`, publish the `seat.retired` message and the delta, **revoke every active ingest token of the seat** ([§ 4.10](#410-retirement-is-a-rendered-state)), and **clear the seat's board-user mapping** — `board_user_id` back to `NULL` and the seat's `seat_board_task` row deleted ([§ 4.10](#410-retirement-is-a-rendered-state), [§ 6.7](#67-retention-and-purge)) | nothing retires — which is correct, because retirement is an operator act and no timeout may ever stand in for one. Re-running it on an already-retired seat is a no-op |
| **coordination receipt** | HTTP request (PHP-FPM) — `POST /api/ingest/github/{hook}` ([D1 § 18.8](EVENT-SCHEMA.md#188-receipt-the-endpoint-its-authentication-and-its-validation-order)), card#12239 | per delivery | validate in D1 § 18.8's order, derive the `coord.round`(s) per [D1 § 18.7](EVENT-SCHEMA.md#187-coordround), and write the `coord_deliveries` digest row and the `coord.round` outbox rows in **one** transaction ([§ 6.12](#612-the-coordination-store)) — the digest committed with the derivation or not at all — then return `202`. No thread and no post is stored: the floor holds no coordination state (operator, 2026-10-23). No seat lock, no fold, no daemon: a delivery is not a seat event ([D1 § 18.9](EVENT-SCHEMA.md#189-why-this-does-not-ride-the-batch-contract)) and its derivation is one pure function over one JSON object | GitHub **does not retry** and records the failure (DOCS-CITED, `docs/design/COORD-STORE.md § 2.3`); the operator's Redeliver — reaching **3 days** back — is the retry, and it derives only because a failed receipt committed no digest. A lost post is one animation that never fired, and nothing later re-fires it |

**The fold's wake is a hint and its 1 s wait is the guarantee.** After its transaction commits, the ingest
sends one datagram to a local Unix socket, `server/storage/framework/fold-wake.sock`, which the idle fold is
waiting on (`App\Fold\FoldWake`). The datagram says only *look now*; the fold reads what to do from
`events`. The ingest never waits on the send and ignores its failure, so an absent socket, the file a stopped
fold left, or a full queue changes nothing about its answer: the event is folded within one 1 s wait instead,
and a fold that is down is [§ 2.3](#23-a-frozen-fold-is-the-dangerous-degradation)'s to report. A fold that
cannot bind the socket logs it and runs on the wait alone. Any unbounded `mezzanine:fold`
binds; `--once` and `--max-passes` do not, because they run outside the supervised daemon's lock and would take
the socket from it. ⚠ An unbounded fold started by hand without that lock does take it, and the daemon then runs
on the wait alone until it is restarted. ⚠ The FPM workers
and the fold must run as **one account on one host**, as `docs/PLAN.md § 5` lays a host out: split across
accounts or hosts, every signal fails silently and the fold runs a second slower than it should.

**15 s sweep cadence, derived.** The tightest deadline any time-derived transition has is the `stale`
threshold, 300 s ([D1 § 9.1](EVENT-SCHEMA.md#91-the-cadence-and-the-alarm)). A 15 s cadence bounds
lateness at 15 s = **5 %** of that threshold, which keeps the rendered transition inside the human
tolerance a 300 s threshold already implies, at 5,760 passes/day — each pass being two indexed range
scans over rows with a materialized due-time ([§ 6.4](#64-ddl)) plus one scan of `seat_state`, which
carries exactly one row per seat and is what the per-seat recompute above costs. A 60 s cadence would be 20 % late on the
tightest deadline; a 1 s cadence would multiply the query load by 15 to buy lateness nobody can see.

**The feed heartbeat's 15 s is [§ 8.3](#83-the-websocket-delta-feed)'s number, not the sweeper's, and
sharing a process with the sweeper is what it must not do.** The two cadences are the same figure by
coincidence — one is derived above from the 300 s `stale` threshold, the other in
[§ 8.3](#83-the-websocket-delta-feed) from D1's own heartbeat-and-alarm shape scaled to a LAN
channel — and folding the heartbeat into a sweep pass would put the instrument inside the thing it
reports on: [§ 2.2](#22-fail-posture-per-path) makes a dead sweeper a **reportable** condition
(`fleet.sweep` goes `stalled`), and a heartbeat riding that pass would fall silent at exactly the
moment it has news, leaving the client unable to tell a stalled fleet from a dead stream — which is
the one distinction [§ 8.3](#83-the-websocket-delta-feed) exists to draw. It is the argument
[§ 2.3](#23-a-frozen-fold-is-the-dangerous-degradation) makes for `fold_lag_ms`'s basis, one layer
further out.

**1 min board-poll cadence, chosen — and *chosen*, not *derived*, which is the word its own document
uses.** `BOARD-TASK.md § 3.2` owns it, with its measured cost. [§ 4.9](#49-the-task-title-merge-and-what-is-not-specified-here)'s
30-minute bound is a length of board outage in minutes and does not move with it. It is stated by
reference rather than re-argued here. ⛔ It is **not** `Derived` in
[§ 12](#12-every-number-and-where-it-comes-from)'s sense, and the distinction is that section's own:
`Derived` is reserved for a number computed from another number in that table or in D1, and this one
is in neither.

### 2.2 Fail-posture per path

**Every path states its own posture and its own reason. None of them inherits one from a sibling.**
"Fails closed" here means *refuses to answer rather than answering with data it cannot stand behind*;
"fails open" means *keeps accepting or keeps serving, with the degradation labelled on the answer*.

| Path | Store/dependency unavailable | Posture | Why this posture and not the other |
|---|---|---|---|
| **Ingest write** | the store unreachable or the transaction fails | **CLOSED** — `503 server_error`, retryable, nothing acknowledged, in [D1 § 12.2](EVENT-SCHEMA.md#122-error-responses)'s shape with `detail` `store_contended` (a lock wait timed out, a deadlock, a changed row) or `store_failed` (any other store error), and counted as `batches_failed.<detail>` against the token's binding — or under the same key in `global_counters` when the fault comes before step 4 has resolved one — and never as a refusal, because the reporter retries it ([§ 7.1](#71-d1s-server-side-counters--where-they-live)). `App\Ingest\IngestPipeline` answers a failure at any step this way, because a store that is down is first read at step 4; a defect in the server takes the same shape as a `500` with `detail: internal`, and every one of them still reaches exception reporting. A store that cannot take even the counter still gets the answer, and both failures are reported. ⭐ **The transaction is bounded on the ingest's own session** (card#9465), since it holds its seat's `seat_state` lock from its first statement ([§ 6.5](#65-the-fold)): `innodb_lock_wait_timeout` = **11 s** bounds a post's wait for a seat lock, and `idle_transaction_timeout` = **10 s** bounds how long the server keeps a transaction open while the application sends nothing, after which the server ends the connection, rolls back and frees the lock. **Derived from D1's request deadline** ([D1 § 3.5](EVENT-SCHEMA.md#35-transport-is-wan-always)), past which no reporter reads the answer: 15 s less the 2.1 s upload, ~1 s of TLS and the 500 ms processing target leaves 11.4 s, floored to the variables' whole seconds for the wait; the idle bound is one second under it, so a post queued behind a transaction the server ends is granted the lock inside its own wait and answers by 13.6 s. The fold's window, which holds the same lock, stops at `Fold::WINDOW_BUDGET_MS` — this idle bound less the processing target ([§ 6.5](#65-the-fold), [§ 12](#12-every-number-and-where-it-comes-from)) — so the holder's side of that wait is bounded as well. A post that meets either bound answers this row's `503`. Both are set by that request on its own connection and on no other. `idle_write_transaction_timeout` is not the bound: on MariaDB 11.8.6 it does not end a transaction whose only statement so far is a locking read, which is the write's state before its first insert (measured 2026-09-14). ⚠ The server-side bound frees the LOCK; the partitioned application's own request is not bounded by it, and its reporter's 15 s deadline answers for that request, whose retry then finds the lock free | The reporter advances its spool cursor on `202` ([D1 § 4.6](EVENT-SCHEMA.md#46-successful-response)). Acknowledging a batch we did not store destroys the only other copy — the exact defect [D1 § 12.4](EVENT-SCHEMA.md#124-batches-are-atomic) refuses for partial ingest, arriving through the store instead of through validation. The seat spools for days; we lose nothing by refusing, and a retry commits once: a rolled-back write left no row, and a write whose COMMIT landed before the failure is answered from its `batch_id` ([D1 § 10.4](EVENT-SCHEMA.md#104-batch-level-idempotency)). An unbounded transaction instead freezes that seat's fold and ingest for as long as the store keeps it. |
| **REST snapshot read** | the store unreachable | **CLOSED** — `503 fleet_unavailable`, machine-readable, **never `200` with an empty or partial fleet** | An empty fleet is indistinguishable from a calm fleet. This is `docs/KANBAN.md § G-1`'s defect (a 200 with empty data reading as a clean zero) and [`docs/VERSIONING.md § The failure direction`](../VERSIONING.md#the-failure-direction-must-be-safe--reject-loudly-never-drop-quietly)'s rule, on the read side. |
| **REST snapshot read** | the store reachable, **some seats' fold cursors stale** | **OPEN, labelled** — serve the state, with `derivation.fold_lag_ms` per seat and `fleet.fold` ≠ `ok` | Frozen state is still the last true state; refusing the whole fleet because one seat's derivation is behind would turn a partial degradation into a total outage. The label is what stops it being read as current. |
| **Stream connect** | the app up, the store down | **CLOSED** — the request is accepted, the handler's **first message** is `fleet.health` with `db: "down"`, and the stream then **ends** with `feed.close{reason:"unavailable"}` ([§ 8.3](#83-the-websocket-delta-feed)); no snapshot is served | Same argument as the REST read. The connection is accepted only far enough to say *why* there is nothing — under SSE that message is the handler's first yield rather than a hook nobody had ([§ 8.3](#83-the-websocket-delta-feed)) — and then it ends, because every datum it would carry comes out of the store it could not read. |
| **Stream** | the stream unreachable — the pool exhausted, the proxy buffering it, the network — the store up | **OPEN for reading, CLOSED for the live claim** — REST still serves; the client polls at **10 s** and must render a `feed_down` indicator. ⚠ **A stream the deploy's `feed.close{reason:"reload"}` ended ([§ 8.3](#83-the-websocket-delta-feed)) is inside the reload grace [FLOOR.md § 2.2](FLOOR.md#22-connect-snapshot-deltas) owns, and takes that section's clause (2) instead of this row's poll and indicator** — stated in this row because none of these rows inherits a posture from a sibling | A dashboard that silently degrades from live to polled is a dashboard whose age nobody can trust. The poll interval matches D1's flush interval, so the polled floor is no more stale than the live one's own input cadence. |
| **Fold worker** | dead or lagging | **OPEN for ingest, CLOSED for the currency claim** — receipts keep landing, state freezes, seats badge `fold_lag`, `fleet.fold` goes `stalled` | Refusing ingest because *derivation* is broken would discard data we can still store and later derive. Freezing silently is the failure this whole product exists to prevent, so the freeze is announced. See [§ 2.3](#23-a-frozen-fold-is-the-dangerous-degradation). |
| **Fold worker** | a single event raises during projection | **OPEN, counted, quarantined-in-place** — the cursor advances past it, `fold_error` increments, the seat badges `derivation_error`; the event stays in `events` for replay | One malformed event must not wedge a seat's derivation forever — the same judgement [D1 § 11.4](EVENT-SCHEMA.md#114-corruption-the-torn-last-line-and-a-missing-or-unreadable-statejson) makes for a torn spool line. Because the log is retained, the fix plus a rebuild recovers the seat exactly. |
| **Sweep worker** | dead | **OPEN for ingest, CLOSED for the currency claim** — the fleet object's `sweep_last_run_at` keeps its last value and `fleet.sweep` goes `stalled` past **60 s** since it ([§ 8.2.4](#824-the-fleet-health-object)) | Identical reasoning to the fold, and stated separately rather than inherited because the *consequence* differs: a dead fold freezes wire-driven transitions, a dead sweep freezes time-driven ones, and only the second one can leave a dead seat rendering `working`. |
| **Sweep worker** | a single seat's pass meets another writer — the seat's `seat_state` row held, or a concurrency error (`1020`/`1205`/`1213`) on a row one of its jobs writes | **OPEN, transient** — the seat is skipped for this pass, at once when its row is held (`FOR UPDATE SKIP LOCKED`) or after the classified error, having written nothing, and the next pass retries it ([§ 2.1](#21-processes)'s 15 s cadence). `sweep_seat_contended` is incremented for the seat ([§ 7.2](#72-this-planes-own-counters-and-badges)), the yield is logged below ERROR, and the seat is not one of the pass's failed seats: those are the seats whose pass threw anything else, logged at ERROR, and `sweep_seat_error` is incremented for each (card#9466) | Several writers share a seat's rows ([§ 6.5](#65-the-fold)), so contention is ordinary and clears within a pass or two. Counted as a failure, it would mark a pass partial and log at ERROR for a seat that is fine. It is still counted per seat, because the sweep has no badge like `fold_lag` to show a seat skipped pass after pass. |
| **Feed backpressure** | a client cannot drain the stream | **CLOSED for that connection** — a tick the handler cannot complete within [§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq)'s stall bound is detected at the top of the following pass and ends the stream with `feed.close`, and other clients are untouched (that section owns the figure, and its bound is a detector and not a cap on how long the worker is held) | Dropping deltas silently leaves that browser permanently and invisibly wrong. Ending the stream costs one snapshot fetch and is self-healing — and returns the worker, which under SSE is the resource a stalled client actually consumes. |
| **Feed stream, MID-STREAM** | the store becomes unreachable while the stream is open | **CLOSED** — the tick's read of `feed_outbox` fails, or [§ 9](#9-read-side-authentication)'s 15 s session re-check comes back without an answer about the session, and the handler **ends the stream** with `feed.close{reason:"unavailable"}` ([§ 8.3](#83-the-websocket-delta-feed)). No cursor is held across the outage, no delivery is resumed from one, and nothing is frozen | Every datum this stream carries comes out of that store, so a stream that cannot read it has nothing left to deliver and no way to tell whether it still may — and a recovery path back to a place with no value is not a posture, it is a pretence. What the viewer gets instead is the truth by name: [FLOOR.md § 9](FLOOR.md#9-failure-paths-and-their-observables) F5 is the render, and the client retries on the **backed-off** cadence [FLOOR.md § 2.2](FLOOR.md#22-connect-snapshot-deltas) owns. That backoff — not a held-open stream — is the answer to the reconnect stampede F20 prices, and it is cheap and local where holding streams open was neither |
| **Read-token verification** | the token store is unreachable | **CLOSED** — `503`, never a cached or assumed grant | A read token gates the whole fleet's activity picture. There is no posture in which "we could not check, so we allowed it" is correct. |
| **Building surface read** ([§ 8.7](#87-the-building-surface--the-layout-the-room-maps-and-the-message-that-says-one-changed)) | the store unreachable | **CLOSED** — `503 fleet_unavailable`, **never the shipped default served in its place** | A default served on a failed read is a room the operator authored rendering as one they did not, with confidence — the clean-zero shape one surface over from the snapshot's. The client draws the failure by name ([FLOOR.md § 9](FLOOR.md#9-failure-paths-and-their-observables) F16) and keeps every desk's facts |
| **Building surface read** | the store reachable, **no authored map for the room** | **OPEN, labelled** — `200` with the shipped default, `source: "default"`, `map_version: null` | An unauthored room is a state and not a failure: the default is what every room starts from, and the label is what keeps it distinguishable from an authored map on the same shape. This is the row an implementer gets wrong by answering `404`, which would make every new install a broken room |
| **Coordination receipt write** ([§ 6.12](#612-the-coordination-store)) | the store unreachable or the transaction fails | **CLOSED** — a store fault `503 server_error` with `detail` `store_contended` / `store_failed`, any other fault `500 server_error` with `detail` `internal`, in [D1 § 12.2](EVENT-SCHEMA.md#122-error-responses)'s shape and the ingest write's own set, **nothing committed and no digest written**, so GitHub records a failed delivery and an operator Redeliver derives it ([D1 § 18.8](EVENT-SCHEMA.md#188-receipt-the-endpoint-its-authentication-and-its-validation-order) step 9). GitHub's own bound on the answer is **10 s** (DOCS-CITED, `docs/design/COORD-STORE.md § 2.3`): past it the delivery is a failure whatever the status, which is why the write takes no seat lock and is one insert and the outbox rows | A digest committed ahead of a failed derivation would absorb the one retry this route has, and a `202` for a delivery that was not stored is the clean-zero shape at the write side: GitHub would show success and the floor would show nothing. Refusing is the posture that keeps the operator's Redeliver meaningful |
| **Purge job** | dead | **OPEN** — data accumulates; alarm on table size at the stated threshold | Retaining too much costs disk; deleting on a broken assumption costs the dedup guarantee ([§ 6.7](#67-retention-and-purge)). The safe direction is to keep. |
| **Stats job** | dead | **OPEN** — history stops, the live picture is untouched, and the purge keeps what is not collected; `fleet.stats` goes `stalled` ([§ 8.2.4](#824-the-fleet-health-object)) | Deleting what was never summed loses it for good, where keeping it costs disk. The way out when the job cannot be fixed is `mezzanine:stats --skip-to`, which records the stretch as not collected ([§ 6.7](#67-retention-and-purge)). |
| **Clock (NTP) on the Mezzanine host** | skewed | **OPEN, visible** — `received_at` remains the authority ([D1 § 10.1](EVENT-SCHEMA.md#101-two-clocks-and-which-is-authoritative-for-what)) and every seat's `clock_skew_ms` moves together | A fleet-wide skew shows up as *every* seat badging `clock_skew` in the same direction, which is a legible signature. Nothing else can produce it, so no extra instrument is needed — but the reading is stated here so it is not mis-read as a fleet of broken seats. The feed reads no clock: a message is delivered in the order it committed ([§ 8.3](#83-the-websocket-delta-feed)'s commit-order gate), so a skewed or stepped clock holds no stream back. |

### 2.3 A frozen fold is the dangerous degradation

Receipts are written by the **ingest**; derived state is written by the **fold**. If the fold stops
while the ingest keeps working, `last_receipt_at` keeps moving and the desk keeps showing whatever it
was doing when derivation stopped. That is a floor that looks alive and is lying — the precise failure
[§ 3](#3-delivery-is-not-activity) exists to forbid, arriving through the derivation plane instead of
through a timestamp.

So the fold's own lag is a first-class rendered quantity — and it is **computed at read time from a
basis two different processes write**, never stored as a number the fold itself maintains:

| Quantity | Definition | Threshold | Consequence |
|---|---|---|---|
| `fold_lag_ms` | `0` when `fold_cursor_event_id >= head_event_id`; otherwise `server_now − fold_cursor_received_at`. **The second branch is total, and that is bought at the write site rather than patched at the read one** — see the NULL boundary below. All three operands are columns of the seat's own `seat_state` row: the **ingest** writes `head_event_id` and seeds `fold_cursor_received_at` whenever a batch arrives at a caught-up seat, the **fold** advances `fold_cursor_event_id` / `fold_cursor_received_at` | — | rides every seat object |
| `fold_lag` badge | per seat | **> 60 s** | seat badges `fold_lag`, counting `fold_lag_alarm_entered` once per lag episode ([§ 7.2](#72-this-planes-own-counters-and-badges)); D3 must not present the seat's activity state as current |
| `fleet.fold = "lagging"` | fleet-wide, over the population [§ 8.2.4](#824-the-fleet-health-object) names once | **any** seat past **60 s** | the fleet object says derivation is behind; no banner |
| `fleet.fold = "stalled"` | fleet-wide, same population | **any** seat past **300 s** | fleet health is degraded; D3 shows a fleet banner |

**Why the basis and not the lag — and why "the newest unfolded event" is the wrong operand.** A stored
`fold_lag_ms` whose only writer is the fold pass dies with the thing it detects: pause the fold and the
number freezes at whatever the last pass wrote, the badge can never fire, and
[AT-D2-21](#at-d2-21-a-frozen-fold-cannot-look-healthy) can never go green. The operand matters as much
as the storage. The age of the *newest* unfolded event is near zero on any seat that is still receiving,
so a frozen fold on a busy seat would read healthy under that definition however it was stored. The
quantity that actually rises is the age of the **oldest** unfolded event, and
`server_now − fold_cursor_received_at` is that age, or an upper bound on it. A batch that finds the seat
caught up is the oldest unfolded thing there is, and the ingest seeds the cursor clock with that batch's
own `received_at` (below), so from there the lag is exact, however long the seat was quiet before it.
Batches arriving at a seat already behind leave the clock alone. The bound is loose in one case: the fold
has stopped partway through a backlog — at its batch size or its time budget
([§ 6.5](#65-the-fold)) — and the clock is the last applied event's receipt, which precedes the next
event's by one inter-arrival gap until the next pass. The cursor test pins the lag to `0` whenever the
seat is caught up, so a quiet seat never badges.
Both operands sit on the seat's own row, so the computation costs nothing against
[§ 6.1](#61-deployment-posture)'s one-query snapshot budget; that is why it is done at read time and why
no sweeper recomputation is needed. The three sibling liveness instruments of this design
(`sweep_last_run_at`, `purge_last_run_at`, `stats_last_run_at`, `state_computed_at`) are already timestamps for the same
reason: a reader can age a timestamp whose writer has died, and cannot age a number.

**The seed: written when a batch finds the seat caught up.** In the transaction that raises
`head_event_id`, and only where `fold_cursor_event_id >= head_event_id` held before it, the ingest sets
`fold_cursor_received_at` to the `received_at` it stamped on the batch. Both columns are read under the
seat lock the transaction opens with, which every cursor write also holds, so the test cannot race the
fold. Without the seed the clock still reads the receipt of the last event folded, *before* the quiet
spell, and every reader that looks between the arrival and the fold — the sweeper, the snapshot,
[§ 8.2.4](#824-the-fleet-health-object)'s `max_fold_lag_ms` — takes the quiet for lag. A seat already
behind is never re-seeded: that would restart the age of its oldest unfolded event on every batch, and a
stopped fold on a busy seat would never badge.

**The lag the fold itself judges.** The cursor columns are written once, at the end of a window
([§ 6.5](#65-the-fold)), and each event's recompute runs before that. So the recompute of an applied event
judges the lag as of that event: the event's own `id` and `received_at` stand for the cursor pair. The
event that catches the seat up therefore clears the badge itself, and an earlier event of a backlog badges
while it was itself folded more than 60 s after it was received.

**The NULL boundary, closed at the write site and not at the read one.** There is one reachable state
in which a fold-written cursor clock has no value: a seat whose first batch has landed and which the
fold has not yet visited. `head_event_id` is above `0` so the cursor test does not fire;
`fold_cursor_received_at` was never written, so `server_now − NULL` is not a number. It is not a rare
window — it opens on every seat's first event, it lasts until the
fold's next pass ([§ 6.5](#65-the-fold)), and it is **unbounded if the fold is down when that first batch
arrives**, which is precisely the state the instrument exists to make visible. The seed above covers it:
a seat that has received nothing has both ids at `0`, so its first batch finds it caught up. Three
consequences worth stating:

- The seed is not the "newest unfolded event" operand this section rejects. On a never-folded seat the
  cursor is at `0`, so the oldest unfolded event **is** the seat's first event, and the first batch's
  `received_at` is that event's own receipt time — the lag it yields is exact, and
  it rises from the moment the seat's first event lands if the fold is not running.
- `fold_cursor_received_at` is therefore `NULL` only for a seat that has never received an event, and
  such a seat has `head_event_id = 0`, where the cursor test already pins the lag to `0`. The second
  branch is total by construction, which is what lets [§ 8.2.1](#821-the-seat-state-object) declare
  `derivation.fold_lag_ms` non-null, [§ 5](#5-server-side-predicates-and-their-controls)'s
  `fold_current` report both branches on every evaluation, and
  [§ 8.2.4](#824-the-fleet-health-object)'s `max_fold_lag_ms` aggregate a population with no holes in it.
- `mezzanine:rebuild` re-enters the same state deliberately and leaves it the same way: it resets the
  cursor to `0` **and** its clock to the `received_at` of the oldest event it is about to replay
  ([§ 6.6](#66-rebuild-from-the-log)), so the lag is honest for the length of the rebuild rather than
  null through it.

Handling the NULL at read time instead — a `COALESCE` to `0`, or "treat null as caught up" — was
rejected for the reason [§ 6.3](#63-conventions) gives for every other column: a read-time fallback for
missing data is a defect to trace to its write site, and here the fallback would have read *healthy*
on the one state the instrument is for.

**60 s and 300 s, derived.** 60 s is one heartbeat interval ([D1 § 9.1](EVENT-SCHEMA.md#91-the-cadence-and-the-alarm)):
a seat whose derivation is a whole heartbeat behind has certainly missed at least one input, so the
badge cannot fire on a healthy pass. 300 s is the `stale` threshold reused deliberately, so that "the
transport went quiet" and "derivation went quiet" become visible at the same age and an operator
comparing two seats is comparing the same unit. The healthy value is bounded by the fold's own poll
interval plus one pass, ~1 s, so both thresholds sit two to three orders of magnitude above healthy.

---

## 3. Delivery is not activity

### 3.1 The rule

**A timestamp that moves only when a seat posts can confirm the seat was alive at that moment; a
stale or missing one cannot show that the seat is idle.**

The context: the fleet already had a per-seat
context-percentage stamp that refreshed **when the seat posted a coordination comment**. It was
proposed as a liveness signal, and it cannot be one — a seat working silently for an hour carries a
stale stamp and reads as quiet. A fresh stamp proves the pipe worked; a missing stamp proves nothing
about the agent. Mezzanine's entire value proposition is the difference between those two readings, so
the rule is structural here rather than advisory:

1. **Any timestamp derived from receiving data is named for receipt** — `received_at`,
   `last_receipt_at`, `last_heartbeat_received_at`, `*_received_at` on every projection row. No column
   in this design named for activity is ever written from a receipt.
2. **Activity claims come only from the seat's own emitted turn and tool events.** The activity event
   set is closed and stated in [§ 3.2](#32-the-activity-event-set); `reporter.heartbeat` is **not** in
   it, and neither is a batch arrival.
3. **Receipt drives transport states only.** `live`, `catching_up`, `stale`, `offline` and `disabled`
   are computed from receipt and from heartbeat fields. `working`, `idle`, `blocked`, `stalled` and
   `unknown` are computed from activity facts and may not read a receipt timestamp at all — with one
   stated exception, the orphan/ceiling clocks of [§ 4.7](#47-which-clock-each-ceiling-is-measured-from),
   which use receipt because a *timeout* is a statement about how long we have been waiting for
   something, not a claim about what a seat did.
4. **A seat that only heartbeats is quiet, and renders as quiet.** Its receipt age stays near zero and
   its activity age grows without bound. Both are on the wire, separately, so no consumer has to guess
   which one it is holding ([AT-D2-4](#at-d2-4-a-heartbeat-only-seat-never-looks-busy)).

### 3.2 The activity event set

| Kind | Counts as activity? | Note |
|---|---|---|
| `turn.start`, `turn.end` | **yes** | the agent's own turn boundaries |
| `tool.start`, `tool.end` | **yes** | the agent's own tool calls |
| `subagent.spawn`, `subagent.stop` | **yes** | second projections of a dispatch call's own lifecycle |
| `compaction.start`, `compaction.end` | **yes** | the harness acting on the session because the agent filled it |
| `attention.request`, `attention.resolved` | **yes** | a wait on a human is something the seat did, and is the entry edge of `blocked` |
| `session.start`, `session.end` | **yes** | a session boundary is the agent's own lifecycle |
| `context.sample` | **no** | sampled by the statusLine integration on a **render**, not on an agent action ([D1 § 6.11](EVENT-SCHEMA.md#611-contextsample)); it updates the gauge and the sample age, never `last_activity_*` |
| `reporter.heartbeat` | **no** | produced by the flusher on a timer with `session_id: null`. This is the stamp the maxim is about. |
| `subagent.activity` | **no** | its `idle` is produced by the flusher on a timer and its `working` rides beside a `tool.start` that already counts; it moves `subagents[].activity_state` and nothing else (card#12451, [§ 6.5](#65-the-fold)) |
| `todo.progress` (card#12447) | **no** | a second projection of a task-tool call whose own `tool.start`/`tool.end` are already counted ([D1 § 6.16](EVENT-SCHEMA.md#616-todoprogress)); a second stamp for one act would be a stamp corroborating itself, which is `context.sample`'s reasoning one row up |
| *(an unknown kind)* | **no** | stored, counted as `ignored_unknown_kinds` ([D1 § 12.7](EVENT-SCHEMA.md#127-server-side-counters)), and never used to claim activity — a kind we do not understand cannot be evidence of what a seat did |

`context.sample`'s exclusion is the one a reviewer should push on, so the reasoning is on the record: a
status line re-renders on harness-internal triggers, and D1 measured that it is event-driven with a
debounce and no timer ([D1 § 6.0](EVENT-SCHEMA.md#60-conventions-and-how-harness-payloads-are-read),
DOCS-CITED). It correlates with activity and is not produced by it. Treating it as activity would make
the gauge's own refresh look like work — a stamp corroborating itself.

**Why `subagent.activity` is not activity (card#12451).** Its `idle` member is produced by the flusher on a
timer ([D1 § 6.15](EVENT-SCHEMA.md#615-subagentactivity)), which is the shape `reporter.heartbeat`'s row
refuses, and its `working` member rides immediately before a `tool.start` that already counts, so admitting it
would add nothing to `last_activity_*` on one edge and corroborate a timer on the other. It moves one fact and
one fact only — the dispatch call's `activity_state` ([§ 6.5](#65-the-fold)) — and never the seat's own state.
`StateRecompute::ACTIVITY_KINDS` is this table's *yes* rows and does not carry it.

### 3.3 The two ages, and the arithmetic each one is computed by

| Rendered quantity | Computed as | Direction of its error | Bound on the error |
|---|---|---|---|
| **Receipt age** — "no data for N" | `server_now − last_receipt_at` | none — both ends are the server clock | exact |
| **Quiet age** — "last activity N ago" | `server_now − last_activity_received_at` | **understates** the true quiet time by the transit lag of that event | ≤ 70 s on a healthy seat (60 s heartbeat + 10 s flush, [D1 § 9.1](EVENT-SCHEMA.md#91-the-cadence-and-the-alarm)); unbounded on a `catching_up` seat, which is why `catching_up` outranks the activity state in the render precedence ([§ 4.2](#42-render-precedence)) |
| **Narrative timestamps** — "this call started at 14:23:09.882" | `event_time`, the seat's own clock, rendered **as the seat's own claim**, never as an age | seat clock skew, unbounded | `clock_skew_ms` rides the seat object; [D1 § 10.1](EVENT-SCHEMA.md#101-two-clocks-and-which-is-authoritative-for-what) rule 2 forbids rendering it as an absolute clock |

**Why quiet age is computed from `received_at` and not from `event_time`.** `event_time` is the seat's
clock, and a seat resumed from suspend can be minutes out. Deriving an age from it produces "last seen
in 3 hours" ([D1 § 10.1](EVENT-SCHEMA.md#101-two-clocks-and-which-is-authoritative-for-what) rule 2 names
exactly that outcome). The cost of using `received_at` is that the quiet age is short by the transit
lag — the desk looks *more* recently active than it is, by at most ~70 s on a healthy seat. That is the
error direction to state loudly, because it is the one that flatters: it never claims a seat has been
quiet longer than it has. Both timestamps ride the wire, so a consumer that wants the seat's own
narrative has it, labelled.

**The browser's own clock is never used for an age either.** Every feed message and every REST response
carries `server_time`; the client maintains `offset = server_time − browser_now`, refreshed on every
feed heartbeat ([§ 8.3](#83-the-websocket-delta-feed)), and renders ages against the corrected clock. A
browser with a wrong clock is the same defect one layer out, and it is the layer nobody controls.

### 3.4 What this rule forbids, concretely

An implementer reading only this section could still write the defect, so the forbidden forms are
named:

- **Forbidden:** setting `last_activity_received_at` (or any activity column) from a `reporter.heartbeat`,
  a `context.sample`, a batch arrival, or the fold's own pass time.
- **Forbidden:** deriving `idle` from "nothing received for N seconds". *Idle is minted from exactly one
  event* (`D2-MUST` #1) and from nothing else, ever. Silence is `stale`, which is a different state with
  a different glyph.
- **Forbidden:** rendering an activity state without its currency label when the seat is `catching_up`,
  `stale`, `offline` or badged `fold_lag`.
- **Required:** [AT-D2-4](#at-d2-4-a-heartbeat-only-seat-never-looks-busy) is the seen-to-fail test, and
  its RED is precisely the forbidden write — point the activity column at the heartbeat and watch the
  desk stay busy forever on a seat that has done nothing since Tuesday.

---

## 4. The seat state model

### 4.1 Two axes and a badge set

A seat's state is **not** a single scalar, and the reason is `D2-MUST` #2: `stale` may never render as
`idle`. With one scalar, every transport condition would have to be collapsed into the activity
vocabulary at write time, and the collapse would then be the only thing stored — losing, permanently,
the answer to "what was it doing when it went dark".

| Axis | Values | Source |
|---|---|---|
| **`link_state`** | `live` · `catching_up` · `stale` · `offline` · `disabled` | receipt and heartbeat fields ([§ 4.5](#45-link-states)) |
| **`activity_state`** | `working` · `idle` · `blocked` · `stalled` · `unknown` | the fold's facts ([§ 4.3](#43-the-derivation-function)) |
| **`badges[]`** | the reporter's own `degraded` members ([D1 § 9.3](EVENT-SCHEMA.md#93-degradation-counters), 12 members, closed) **plus** the server-derived set ([§ 7.2](#72-this-planes-own-counters-and-badges)) | both |
| **`render_state`** | one value, the precedence collapse of the two axes | derived, [§ 4.2](#42-render-precedence) |

`render_state` is computed **once, on the server**, and shipped alongside its components. D3 renders
`render_state` and may use the components for the drill-down; it never re-derives the collapse. One
fact, one home — a precedence re-implemented in JavaScript is a second copy free to drift, and the
first thing it would drift on is the `stale`-vs-`idle` rule that `D2-MUST` #2 exists to protect.

### 4.2 Render precedence

```
render_state =
    seats.retired_at IS NOT NULL -> "retired"                # an operator act, § 4.10
    link_state != "live"         -> link_state               # disabled | offline | stale | catching_up
    otherwise                    -> activity_state           # working | idle | blocked | stalled | unknown
```

Read top-down; the first match wins. ⚠ **`retired` still sits at the top, and since card#9078 it is
the one member that no *rendered* seat is ever in:** the read surfaces stop selecting a seat at
`retired_at` ([§ 4.10](#410-retirement-is-a-rendered-state)), so the only object that ever carries
`render_state: "retired"` is the announcement's own delta, whose consumer removes the desk
([FLOOR.md § 3.5](FLOOR.md#35-retirement-and-the-only-removal)). The row stays at the top of the
collapse because the stored column must still be right — events the ingest accepted before the retirement
are still folded after it, and storing the seat as `working` would hide the retirement from the ledger and
from an operator query. **There is deliberately no ordering here among the transport values.** `link_state` is a single scalar, so a collapse that ranked `disabled` above `offline` would be
ranking two values one column cannot hold at once; the ordering that decides *which* value the scalar
takes is a real decision and it lives once, in [§ 4.5](#45-link-states)'s cascade, where it is made.
`render_state`'s **ten** members are therefore exactly `retired`, the four non-`live` link values and
the five activity values — a set with no member of its own. Three consequences worth stating because a
reviewer will test them:

- **`stale` and `offline` can never render as `idle`** — they short-circuit above the activity axis
  entirely. That is `D2-MUST` #2 discharged structurally rather than by a rule someone must remember.
- **`catching_up` outranks the activity state** because a draining seat's activity facts are hours old
  ([D1 § 9.1](EVENT-SCHEMA.md#91-the-cadence-and-the-alarm): "`received_at` is fresh while the *content*
  is hours old"). The activity state still rides the object as `activity_state`, with
  `activity.last_event_time` saying how old it is.
- **`disabled` and `offline` are distinct desks, and [§ 4.5](#45-link-states)'s cascade is what keeps
  them apart.** A seat with `enabled: false` keeps heartbeating
  ([D1 § 6.14](EVENT-SCHEMA.md#614-reporterheartbeat)) — it is off, not gone, and D1 states plainly that
  the two must not look alike. A seat that is both disabled *and* has stopped heartbeating takes
  `offline`, because the cascade tests silence **before** it tests the flag and the flag is only known
  from a heartbeat that is no longer arriving; the object's `enabled` field carries the last value seen,
  with `delivery.last_heartbeat_at` saying when.

### 4.3 The derivation function

`activity_state` is a pure function of five facts, evaluated in a fixed precedence. It reads no
timestamp of receipt, **no `link_state`**, holds no memory of the previous state, and is total — every
input combination yields exactly one output.

```
derive_activity(seat) -> (state, unknown_reason)

  facts:
    A = open attention request for this seat            (attention_requests, resolved_at IS NULL)
    S = stalled session for this seat                   (sessions.stalled_since IS NOT NULL, ended_at IS NULL)
    C = count of open calls for this seat               (calls, closed_at IS NULL)
    T = an open turn on the seat's current session      (sessions.turn_open = 1)
    L = the seat's last turn record, SEAT-scoped and outliving its session:
        the row of `sessions` for this seat with the greatest `last_turn_ended_at`,
        read as (last_turn_end_reason, last_turn_aborted_count, stalled_cleared_by,
                 last_turn_background_tasks_open);
        null when the seat has no turn record at all

  1. if A                      -> ("blocked",  null)
  2. if S                      -> ("stalled",  null)
  3. if C > 0 or T             -> ("working",  null)
  4. if L.end_reason == "stop_hook" and L.aborted_count == 0
       and L.background_tasks_open == 0
                               -> ("idle",     null)
  5. if L is null              -> ("unknown",  "no_data_yet")
  6. otherwise                 -> ("unknown",  unknown_reason_for(L))
```

**`L` is seat-scoped and survives its session's end, and that is a decision, not an oversight.** A seat
that finished a turn cleanly and then exited — the ordinary `/exit`, and the flusher's 90-minute
`inferred_silence` close of an already-idle session — stays `idle`. The `idle` was minted by the
`turn.end`, which is `D2-MUST` #1's only permitted minter; the `session.end` changes no fact rule 4
reads, so it cannot un-mint it, and rendering `unknown` there would replace a positive observation ("the
agent said it finished") with an absence of one. What `session.end` **does** clear is `T`, `C` and `S`,
which is why a session ending over a *dirty* or *api_error* turn record still lands in rule 6. The
selection rule matters on a seat running two terminals: `L` is the newest turn record the seat has,
whichever session produced it. [§ 4.8](#48-what-may-never-mint-a-state) row 5 states the same rule from
the other side, and the discriminating fixture is `clean_turn_then_exit`
([§ 11](#11-acceptance-tests)). D1 does not state whether `idle` survives a `session.end`; the reading
above is filed as a D1 amendment need in [§ 14](#14-open-questions-for-the-review-loop), item 10.

> **`L.background_tasks_open` is the one component of `L` a `session.end` DOES clear, and the
> asymmetry is the whole content of the rule (card #7337).** Rule 4 gained that condition because a
> dispatched subagent runs as a **background task** on the installed harness: the parent's turn ends
> *clean* — `end_reason: "stop_hook"`, `aborted_call_ids: []`, `C == 0` — while the subagent is alive
> and before its first call opens, so rules 3 and 4 together rendered a **working seat as `idle`**
> ([D1 § 6.4](EVENT-SCHEMA.md#64-turnend), measured twice). **A seat with a live subagent is
> working**, so the count enters the idle test.
>
> But a background task cannot outlive the session that spawned it. Keeping the count on `L` past
> that session's end would hold a stale `1` against a seat that is genuinely quiet — after a
> `/clear`, exactly the case this card was about — and render `unknown` where *idle* is **true**.
> That would be the opposite defect: **suppressing an honest state to satisfy a test's wording.** So
> the end-reason and aborted-count components survive their session, for the reasons above, and the
> background count does not. Both halves are asserted by
> [AT-D2-2](#at-d2-2-the-clear-trace-mints-no-idle), which is where the difference is checkable
> rather than argued.
>
> **AMENDED (card#11817): a background task CAN outlive its session** — a `/clear` re-homes a running
> subagent to the new session ([D1 § 8.3](EVENT-SCHEMA.md#83-the-reap-rules), MEASURED 2.1.296).
> **The rule stands for a different reason:** a subagent that survives the clear is carried as an
> **open call** and is rule 3's business, so the count's only remaining job — the window before a
> subagent's first call — is one no session boundary can straddle. Clearing it at `session.end` is
> still right: while the carried call is open the seat is `working` by rule 3, and when it closes
> nothing of that session is running.

**Why precedence and not a state machine.** Two of these facts are genuinely simultaneous. A permission
prompt fires while the tool call it is about is already open ([D1 § 6.12](EVENT-SCHEMA.md#612-attentionrequest):
the request carries the `call_id` of the open call), so the seat has an open call **and** an open
attention request at once. [D1 § 8.6](EVENT-SCHEMA.md#86-server-side-interpretation-of-open-call-state)'s
last row says any open call renders `working`; `D2-MUST` #5 says an `attention.request` mints `blocked`.
Both are true, and **D1 states no precedence between them** — so this document states it here, loudly,
because it is the one place two upstream rules are simultaneously satisfiable:

> **`blocked` outranks `working`.** A seat waiting on a human is not working, whatever its call ledger
> says. The alternative — `working` outranks `blocked` — would make *blocked* unreachable on the exact
> path that produces it (a permission prompt is about a call that is already open), rendering
> `D2-MUST` #5 and `docs/PLAN.md § 7`'s *blocked* requirement dead on arrival.

`stalled` above `working` follows the same reasoning one step down: the reap that accompanies a
`turn.end(api_error)` closes that scope's calls ([D1 § 8.3](EVENT-SCHEMA.md#83-the-reap-rules)), so `C`
is normally 0 — but a call opened inside a subagent survives it, and a rate-limited seat with one
orphaned subagent call is stalled, not working.

**Rule 3 is `working`, and `T` alone is enough.** A turn open with no call is the model generating
tokens. Reading that as `idle` would render every thinking seat as a quiet desk, which is the false-idle
class in its most ordinary form.

**Rule 4 is `D2-MUST` #1, transcribed as a predicate and nothing more.** It is the *only* rule in this
document that can produce `idle`. [§ 4.8](#48-what-may-never-mint-a-state) is the list of things that
must never reach it.

`unknown_reason_for(L)`:

| Last turn's `end_reason` | `unknown_reason` |
|---|---|
| `stop_hook` with `aborted_call_ids` non-empty | `turn_aborted_calls` |
| `session_cleared` | `turn_killed_by_clear` |
| `session_ended` | `turn_ended_with_session` |
| `api_error`, with `stalled_cleared_by = "left_live"` ([§ 4.5](#45-link-states)) | `stalled_left_live` |
| `api_error`, with **any other** `stalled_cleared_by` — `session_end`, `turn_start`, or none recorded | `stalled_session_ended` |
| `server_session_close` — the server closed the turn because its session closed ([§ 4.6.1](#461-the-turn-has-no-timer-of-its-own)) or the seat went offline ([§ 4.6](#46-every-open-fact-has-a-ceiling)) | `session_closed_turn_open` |
| *(no turn record at all — rule 5, not this function)* | `no_data_yet` |

Every row is a **function of `L` alone**, and that is load-bearing rather than tidy: the reason column
is `unknown_reason_for(L)`, so a reason that needed a sixth fact would be a member no input can select.

Two members were minted by earlier drafts and are gone for exactly that reason. `derivation_error` was
one: a fold error is not one of the five facts, and overwriting a seat's derived state with `unknown`
because one event failed to project would *destroy* the reading its other facts still support — so the
poison-event path raises the `derivation_error` **badge** ([§ 6.5](#65-the-fold)) and leaves the state
alone, which is the same "label, never collapse" discipline the rest of this document applies. The
other was `session_closed_turn_open` **as a reason with no producer**: rule 5 fires first whenever `L`
is null, so the row can only be reached if the server-side turn close actually *writes* a turn record —
which is why `sessions.last_turn_end_reason` carries the server-side member `server_session_close`
([§ 6.4](#64-ddl)) and [§ 4.6.1](#461-the-turn-has-no-timer-of-its-own) sets it.

**And the converse property is bought explicitly, because it is the one an earlier draft lost.** The
table must be total over `L`'s *declared* domain — the five `last_turn_end_reason` members crossed with
`stalled_cleared_by`'s three members and null — not merely over the combinations today's paths happen to
reach, because an input no row selects is exactly as broken as a row no input reaches and is harder to
see. Three of the five end reasons select a row regardless of `stalled_cleared_by`; `stop_hook` splits
on the aborted count and its clean half never arrives here at all (rule 4 fires first); and
`api_error`'s two rows are written as *`left_live`* and *anything else*, a catch-all rather than an
enumeration, so a fourth `stalled_cleared_by` member added later cannot silently fall through. The
combination that found this — `api_error` with `stalled_cleared_by` null, reached when a session is
closed under a rate-limited turn by something that recorded no clearer — is now covered twice over:
[§ 4.5](#45-link-states)'s leaving-live clear fires at `stale` **or** `offline` and so records
`left_live` on every seat that goes quiet, before [§ 4.6](#46-every-open-fact-has-a-ceiling)'s
quiescence can close the session under it, **and** the catch-all row would have caught the null anyway.
The catch-all is what makes the second cover real rather than a restatement of the first: it is the row
that holds if the ordering argument is ever wrong.

`unknown` is a single state with seven reasons rather than seven states, because the *rendering* is one
glyph ("we do not know what this seat is doing") and the *diagnosis* belongs in the drill-down. Seven
top-level states would put six of them in D3's render switch to no benefit.

### 4.4 Activity states: every entry and exit edge

Because the state is derived, an "edge" is exactly *an event or sweep rule that changes one of the five
facts*. This table is therefore complete by construction: every writer of every fact is listed.

#### `working`

| Direction | Trigger | Fact changed |
|---|---|---|
| **enter** | `tool.start` | opens a call (`C+1`) |
| **enter** | `turn.start` | `T := true`; also clears a `stalled` session ([D1 § 6.4](EVENT-SCHEMA.md#64-turnend)) |
| **enter** | a tool starting or finishing in a session whose turn the **server** closed on silence | `T := true` — the turn carried on ([§ 4.6.1](#461-the-turn-has-no-timer-of-its-own)) |
| **enter** | `subagent.spawn` | none of its own — it shares the dispatch call's `call_id` ([D1 § 6.7](EVENT-SCHEMA.md#67-subagentspawn)); it fills the intern label |
| **exit → `idle`** | `turn.end` with `end_reason == "stop_hook"`, `aborted_call_ids == []` and **`background_tasks_open == 0`**, once `C == 0` | `T := false`, `L := clean` |
| **NOT an exit** | `turn.end` that is clean in every other respect but carries `background_tasks_open > 0` — a dispatched subagent is still running ([§ 4.3](#43-the-derivation-function), card #7337) | `T := false`, `L := clean-but-background`; the seat leaves `working` for `unknown`, and returns to `working` on the subagent's first `tool.start` |
| **exit → `unknown`** | `turn.end` with any other `end_reason` (other than `api_error`) | `T := false`, `L := dirty` |
| **exit → `stalled`** | `turn.end` with `end_reason == "api_error"` | `S := set`, `T := false` |
| **exit → `blocked`** | `attention.request` | `A := set` |
| **exit (fact only)** | `tool.end` (any outcome), server orphan close, session close, offline quiescence | `C−1` |

#### `idle`

| Direction | Trigger |
|---|---|
| **enter** | the only entry is rule 4 of [§ 4.3](#43-the-derivation-function): a `turn.end(stop_hook, [])` with no open calls and no open turn |
| **exit** | `turn.start` (→ `working`), `tool.start` (→ `working`), `attention.request` (→ `blocked`) |
| **exit** | a later turn on any of the seat's sessions ending dirty — `L` is seat-scoped and the newest record wins ([§ 4.3](#43-the-derivation-function)) |
| **not an exit** | `session.end`, including the flusher's 90-minute `inferred_silence` close. It clears `T`, `C`, `S` and **`L.background_tasks_open`** — of `C`, an `inferred_silence` end clears the session's ordinary calls only, so a seat with a helper out reads `working` through it ([§ 4.6.1](#461-the-turn-has-no-timer-of-its-own)); the last because a subagent that survives its session is carried as an open call ([D1 § 8.3](EVENT-SCHEMA.md#83-the-reap-rules), card#11817) — and changes no other fact rule 4 reads, so a cleanly-finished seat stays `idle` ([§ 4.3](#43-the-derivation-function), [§ 4.8](#48-what-may-never-mint-a-state) row 5) |
| **entry** | that same `session.end`, when the seat's last turn was clean apart from an open background task: clearing the count makes rule 4 true, and it **is** true — the session ended, so nothing is running ([§ 4.3](#43-the-derivation-function), card #7337 — this is the transition AT-D2-2 asserts is a PASS rather than a defect) |
| **not an exit** | a `link_state` change out of `live`. The activity state is **masked, not cleared** — [§ 4.2](#42-render-precedence) renders the transport state and `activity_state` still rides the object ([AT-D2-3](#at-d2-3-stale-offline-and-disabled-are-rendered-never-idle)) |

An idle seat that goes quiet **stays `idle` while it keeps heartbeating** and becomes `stale` when the
heartbeat stops. That is the honest reading: idle is a positive observation (the agent said it
finished), and its expiry is a transport fact, not an activity fact. It is also why leaving `live`
masks `idle` rather than clearing it, while it *clears* `stalled` — a claim that the seat is
**currently** refused by its API, which D1 names leaving-live as a clear for
([D1 § 6.4](EVENT-SCHEMA.md#64-turnend)); `idle` is a claim about something that already happened,
which staleness does not falsify. **`blocked` is masked like `idle`, not cleared** (card#9527): a wait
on a human does not lapse while the seat is quiet — a laptop lid closed on a waiting prompt opens on
the same prompt — so the request stays open under the transport state and the seat renders `blocked`
again if it comes back still waiting.

**Every entry into `idle` is dated, and every exit clears the date** — [§ 8.2.1](#821-the-seat-state-object)'s
`idle_since` (card#9418). The date is taken where `activity_state` is written, by comparing the stored
state with the fresh one, so it covers every route rule 4 becomes true by — the rows above, and a
sweeper job that clears the last fact standing in its way, such as [§ 4.6](#46-every-open-fact-has-a-ceiling)'s
orphan close of a call left open under a clean `turn.end` — with no list of triggers to keep in step
with this table. The masking row above is why it is keyed on `activity_state`: a masked `idle` keeps
its date.

#### `blocked` (`D2-MUST` #5)

| Direction | Trigger | Note |
|---|---|---|
| **enter** | `attention.request` | the **only** entry, per `D2-MUST` #5. Never from `notification_kind` inspection — the gate is **upstream**: D1 decides per `notification_type` whether to emit at all, so no member of that three-member field can arrive from a type it suppresses ([D1 § 6.12](EVENT-SCHEMA.md#612-attentionrequest)); there is no `other` member and **D2 builds no branch for one**. That every emitting row of D1's table really is a wait on a human is D1's **judgement**, which no check establishes and which has been wrong once: `idle_prompt` — the harness's ~60-second *finished responding and nobody has typed* timer, a wait on **nothing** — emitted `input_awaited`, so rule 1 here rendered every cleanly-finished seat `blocked` about a minute after it went quiet, ahead of rule 4's `idle`, until D1 moved it to the no-emit row (card#9419). The correction belongs there, not at this edge: a predicate here would make `blocked` depend on two documents agreeing about one fact |
| **exit** | `attention.resolved` joined on `request_id` | the ordinary exit; records `resolution`, `resolution_source`, `waited_ms` |
| **exit** | that session's `session.end`, or any reap of it — **except** `end_reason: inferred_silence`, the flusher's inference that the session went quiet (card#9527: a waiting session is quiet because it waits; a current reporter never emits it for one, an older one does at 90 minutes) | D1 emits `attention.resolved(session_ended)` **after** the boundary event ([D1 § 8.3](EVENT-SCHEMA.md#83-the-reap-rules)); the server also closes the request when the session closes, so a lost resolution cannot strand the state |
| **exit** | **a session of the seat starting, with `source` `startup`, `resume` or `fork`** — the `session.start` of **any** session on the seat, the request's own included, whose `event_time` is later than the request's own (both seat clock). The server resolves every request open on the seat with `resolution: seat_activity` / `resolution_source: server_seat_activity` and `waited_ms` from the two `event_time`s | a harness killed while waiting sends no `SessionEnd`, and these are the three starts that can follow a kill. It is an **inference**, so a reporter's own `attention.resolved` arriving after it **relabels** the row through the ordinary LWW path and never re-opens `blocked`. A second terminal opening on the seat reads the same as a restart, so it ends the first terminal's wait too: a limit the operator accepted (card#16008) |
| **not an exit** | `link_state` reaching **`stale` or `offline`**, and offline quiescence | the request stays open and [§ 4.2](#42-render-precedence) renders the transport state over it; a seat that comes back still waiting renders `blocked` again, and one that comes back with activity keeps its request until the reporter resolves it or a session starts or ends (the rows above). Until card#9527 the leaving-live clear resolved it `seat_left_live`, and a lid closed on a waiting prompt cleared a wait that was still waiting when it opened |
| **not an exit** | the passage of time | there is no ceiling. The 60-minute server ceiling (`server_ceiling`) and the reporter's 60-minute `timeout` were removed by card#9527; a request open for hours renders `blocked` for hours, dated by [§ 8.2.1](#821-the-seat-state-object)'s `blocked_since` |
| **not an exit** | a `turn.start`, a `turn.end` or a `tool.end`, of the request's own session or of any other, whatever its `close_source` | none says **which** agent of the session moved on: the main agent and its helpers share one session, so the command that finished or the turn that ended can belong to another agent than the one waiting, and a `turn.start` can be a prompt the harness submitted itself — a helper reporting back, a webhook event arriving. The reporter knows which agent opened each call, so ending a wait on one of these is its to observe and send as `attention.resolved` ([D1 § 6.13](EVENT-SCHEMA.md#613-attentionresolved)). A `tool.end` with `close_source: reap_reporter_restart` is the clearest case: the flusher closing, at its own start, calls that the machine's restart ended ([D1 § 8.3](EVENT-SCHEMA.md#83-the-reap-rules)), or, on a reporter before `0.11.6`, every call older than that start: a machine or a reporter restarting, and not the agent doing anything (card#16008) |
| **not an exit** | a `session.start` with `source` `compact` or `clear`, or any value D1 does not declare | the harness that sends one is running, so it follows no kill: one terminal compacting or clearing says nothing about a prompt in another. A cleared session's own `session.end` still resolves its own request (card#16008) |
| **not an exit** | a `reporter.heartbeat`, a `context.sample`, a `tool.start`, a `subagent.*` or `compaction.*` event, an `attention.request`, or a `session.end` with `end_reason: inferred_silence` | none says the wait is over: a heartbeat is the **reporter** saying it is alive, which a waiting agent's reporter keeps doing; a `tool.start` may be the very call awaiting permission, whose order against `PermissionRequest` D1 leaves undocumented ([D1 § 6.13](EVENT-SCHEMA.md#613-attentionresolved)); a `subagent.*` event rides a dispatch call's own `tool.*`; a compaction is the harness reclaiming context ([§ 4.8](#48-what-may-never-mint-a-state)); and `inferred_silence` is the flusher's inference that a session went quiet ([D1 § 6.2](EVENT-SCHEMA.md#62-sessionend)) |
| **not an exit** | a second `attention.request` while one is open | at most one is open per session ([D1 § 6.12](EVENT-SCHEMA.md#612-attentionrequest)); a second is stored as a duplicate and counted `attention_request_duplicate_server`, never opening a second *blocked* |

**Why a session starting ends every wait on the seat, and why nothing else is inferred.** Nothing about
one session is inferred from another's hooks ([D1 § 6.2](EVENT-SCHEMA.md#62-sessionend)), and the one
exception is a session **starting**. A harness killed while waiting sends no `SessionEnd`, so its session
never closes on the wire, and the next thing the seat ever says about it is a session starting — which is
when the operator restarted it. Without the exception that wait would have no exit at all, and because
rule 1 of [§ 4.3](#43-the-derivation-function) reads every session of the seat, the restarted agent's desk
would render `blocked` over its new work. So a `session.start` that can follow a kill resolves every
request open on the seat, and it is the only place this document reads one session's event as news about
another's request. **Every other end of a wait is an `attention.resolved`, and a lost one is not replaced
by a later command**: that desk stays `blocked`, dated by `blocked_since`, until its session ends or a
session starts. *(Until card#16008 the waiting session's next `turn.start`, `turn.end` or `tool.end` was
an exit too, and it cleared a prompt still on screen whenever another agent of the session finished
something. A reporter earlier than `0.11.5` still reports some ends of a wait early, and that seat's desk
clears early with it.)*

**While a request is open the sweeper does not close at its ceiling a dispatch call of the seat whose helper was
launched, or started a command, since the seat's last wait ended** (card#16149): the helper stays beside the desk
that waits, and has an hour from the end of the wait. [§ 4.6](#46-every-open-fact-has-a-ceiling) states the rule.

**`attention_long_wait` is the instrument, and it resolves nothing.** A request whose wait reached
**60 minutes** — the ceiling card#9527 removed, so the counter reads as *how often that ceiling would
have cleared a wait that was real* — is counted once, on its first resolution, whichever path writes
it, counting `attention_long_wait` ([§ 7.2](#72-this-planes-own-counters-and-badges)). A request still open is not counted: the desk
already says so, with `blocked_since`.

#### `stalled` (`D2-MUST` #1's carve-out)

| Direction | Trigger |
|---|---|
| **enter** | `turn.end` with `end_reason == "api_error"`; `api_error_type` and the event's time, `stalled_since`, are stored ([§ 6.4](#64-ddl)) and **ride the seat object** ([§ 8.2.1](#821-the-seat-state-object)) |
| **exit** | that session's next `turn.start` — `stalled_cleared_by := turn_start` |
| **exit** | that session's `session.end` — **including** the flusher's 90-minute `inferred_silence` close ([D1 § 6.2](EVENT-SCHEMA.md#62-sessionend)) — `stalled_cleared_by := session_end`, after which the seat is `unknown` (`stalled_session_ended`), **never `idle`** |
| **exit** | `link_state` reaches **`stale` or `offline`** — the sweeper clears `stalled_since` at that boundary, `stalled_cleared_by := left_live`, counting `left_live_cleared_stalls`; the seat is then `unknown` (`stalled_left_live`) ([§ 4.5](#45-link-states)). The two values, not "leaves `live`": a `disabled` seat is still reporting and its rate limit is still real |

**Three exits, and offline quiescence is deliberately not a fourth.** All three are D1's
([D1 § 6.4](EVENT-SCHEMA.md#64-turnend) states them). An earlier draft added a fourth,
`stalled_cleared_by: server_offline`, written by [§ 4.6](#46-every-open-fact-has-a-ceiling)'s offline
quiescence as a backstop under the other three — and it was a member no path could select, because
the third exit fires at **`stale` or `offline`** and so has *by construction* already cleared the flag
before any seat can reach quiescence ([§ 4.6](#46-every-open-fact-has-a-ceiling) states that precedence
where quiescence is defined). A backstop under a rule that cannot be got past is not a backstop; it is
a second write-site for one fact, and two write-sites recording *different* clearers for one physical
event is how a drill-down comes to disagree with itself. `stalled` is per **session**, not per seat: a seat running two
terminals can have one rate-limited session and one healthy one, and the derivation's precedence takes
`stalled` if any session of the seat is stalled — because a rate-limited fleet is a thing an operator
acts on and hiding it behind a second healthy session would be the same collapse D1 refuses when it
declines to fold `api_error` into `unknown`.

#### `unknown`

Entered by rules 5 and 6 of the derivation and left as soon as any fact changes. `unknown` is never
sticky, has no timer of its own, and needs none: it is the *absence* of a positive claim, so it cannot
be a trapdoor.

### 4.5 Link states

`link_state` is an **ordered cascade**, in the shape of [§ 4.3](#43-the-derivation-function)'s
function and for the same reason: the column is `NOT NULL`, so every seat must have exactly one value
on every input, and a table of five predicates that reference each other has no derivable value at all
on the fixture [AT-D2-20](#at-d2-20-catching-up-is-not-current-and-not-stale) builds. Read top-down;
the first match wins; the last rule is unconditional, so the function is total.

```
link_state(seat) ->

  1. if last_receipt_at IS NULL                 -> "offline"      # provisioned, never reported
  2. if server_now − last_receipt_at > 900 s    -> "offline"
  3. if server_now − last_receipt_at > 300 s    -> "stale"
  4. if enabled == false                        -> "disabled"
  5. if oldest_unsent_age_s > 300               -> "catching_up"
  6. otherwise                                  -> "live"
```

| Rule | Threshold and its source |
|---|---|
| 1 | this document's: a seat row exists from token-issue time ([§ 6.4](#64-ddl)), and a provisioned-but-silent seat must render as gone rather than as live-with-no-data |
| 2 | `offline`, 900 s — D1's number, cited not chosen |
| 3 | `stale`, 300 s — D1's number, cited not chosen |
| 4 | `disabled` — [D1 § 6.14](EVENT-SCHEMA.md#614-reporterheartbeat) |
| 5 | `catching_up` — [D1 § 9.1](EVENT-SCHEMA.md#91-the-cadence-and-the-alarm) states this obligation on D2 in terms, with the number |
| 6 | `live` = receipt within 300 s, enabled, and not draining — the old table's `live` predicate, now derived rather than self-referential |

**Two orderings inside the cascade are decisions.** *Silence above the flag* (2 and 3 above 4): the
`enabled` flag is only ever learned from a heartbeat, so a seat that has stopped heartbeating is telling
us nothing current about whether it is off — reporting the last flag we saw as though it were live
information is the stale-stamp defect of [§ 3](#3-delivery-is-not-activity) in another costume. *Off
above draining* (4 above 5): a disabled seat's spool backlog is a fact about a seat that is not working,
and "off" is the more actionable of the two readings.

**Leaving `live` clears the `stalled` flag, and that is a sweeper rule stated once here.** When
a seat's `link_state` first becomes `stale` **or `offline`** — both, not only rule 3, because a seat
silent for more than 900 s between two sweep passes takes `offline` directly and never has a pass in
which rule 3 matched — the sweeper clears `sessions.stalled_since` **for every session of that seat
whose `stalled_since IS NOT NULL` and whose `stalled_cleared_by IS NULL`**, recording
`stalled_cleared_by: left_live` and counting `left_live_cleared_stalls`. **An open attention request
is not cleared** (card#9527): until then this rule also resolved it `seat_left_live` /
`server_left_live`, and the operator's ruling of 2026-09-14 is that a wait does not end
because the seat went quiet ([§ 4.4](#44-activity-states-every-entry-and-exit-edge)).
Those two members stay in [§ 6.4](#64-ddl) as **history only**: rows written before card#9527 carry
them, and no path writes them now.

**The two conditions on that write are not defensive padding; each excludes a real write.** Without the
first, the sweeper would stamp `stalled_cleared_by` onto sessions that were never stalled. Without the
second, it would **overwrite** a value already recorded — a session cleared by `turn_start` or
`session_end` earlier that day — and `stalled_cleared_by` is an input to
[§ 4.3](#43-the-derivation-function)'s reason table, so the overwrite would silently change the reason
a later derivation reports for a turn that ended long before the seat went quiet. A clear is a
one-shot record of *who cleared it*; a rule that can run twice must say which write wins, and here the
first one does. The write records a transition `cause` of `staleness_sweep`, which is the same cause the
`stale` and `offline` renders themselves carry: one rule, one cause value. **And this rule is the only
write-site the flag has on the quiescence edge** — [§ 4.4](#44-activity-states-every-entry-and-exit-edge)'s
exit table names the others, `turn_start` and `session_end`, and both belong to a seat that is still
reporting. What no path reaches is a **second** write on the way out of `live`:
because this rule's trigger is `stale` *or* `offline`, a seat cannot reach
[§ 4.6](#46-every-open-fact-has-a-ceiling)'s offline quiescence without having passed through it first,
so quiescence neither re-clears `stalled_since` nor resolves an attention request
([§ 4.6](#46-every-open-fact-has-a-ceiling) states that precedence and the members it deletes). The
clear is a D1 clause — `D2-MUST` #1's *"or the seat leaving live state"* — and **it is not discharged by
the render precedence alone**: masking would leave the fact standing, and a seat that returns at 400 s
would re-render a rate limit whose evidence is five minutes old. `idle` and `blocked` are deliberately
not in this rule ([§ 4.4](#44-activity-states-every-entry-and-exit-edge)): both are masked, not
cleared — `idle` because staleness does not falsify a finished turn, `blocked` because a wait on a
human does not lapse while the seat is quiet.

`stale` and `offline` both carry **`delivery.no_data_since` = `last_receipt_at`**, so the rendered
string is "no data since 14:18" rather than a glyph that means nothing on its own. A seat is **never
removed** from the fleet because it went quiet: it stays on every read surface, visibly degraded, for
as long as it stays silent — no timeout, no purge and no absence ever removes one. Seats leave the
read surfaces on exactly one thing: an explicit operator retirement ([§ 6.4](#64-ddl),
`seats.retired_at`), an act with an author and a reason, **announced** by `seat.retired` and by the
delta in the same transaction — and since card#9078's operator ruling they leave **at** `retired_at`
rather than at the end of a fourteen-day window. [§ 4.10](#410-retirement-is-a-rendered-state) states
the act, its fields and what happens to the record. ⛔ The rule this sentence used to carry — *a desk
never vanishes between two refreshes* — was a guard against a client INFERRING a removal from missing
data, and it is unchanged in force: what removes a desk is an announcement, which is the opposite of
an absence.

**`last_receipt_at` is the receipt time of the newest event of any kind, heartbeats included** — that is
correct and is the one place a heartbeat is load-bearing, because the heartbeat's entire purpose is to
assert that the pipe is alive when the agent is quiet ([D1 § 2.3](EVENT-SCHEMA.md#23-the-flusher-must-be-alive-whenever-the-seat-is)).
It drives transport states only, per [§ 3](#3-delivery-is-not-activity) rule 3.

### 4.6 Every open fact has a ceiling

The property this table asserts is that **no fact in this model can stay open without an exit**, which
is what makes the derived state incapable of a one-way trapdoor — the defect D1 names for *blocked* and
*stalled* and gives both an acceptance test for. Every row but two has a clock among its exits — card#12447's to-do row below is the second, since its
only exit is the reporter's own `null` and its backstop is a desk that draws nothing while offline. The
seat's `step` has no row: it is derived on every recompute and never open ([§ 4.11](#411-the-step--what-the-main-agents-latest-command-is)). **The
open attention request is that one** (card#9527): its exits are all events from its seat, because the
operator ruled that a wait on a human does not end because time passed. Its exit is still
**reachable** — its reporter's `attention.resolved`, its own session ending, or a session starting on
the seat, a restart included
([§ 4.4](#44-activity-states-every-entry-and-exit-edge)) — and a seat that never says anything again
renders `stale` and then `offline` over it, never `blocked`.

| Open fact | Its own ceiling | Where the ceiling comes from | Backstop |
|---|---|---|---|
| open call, ordinary tool | **15 min** after its `tool.start` receipt | [D1 § 12.5](EVENT-SCHEMA.md#125-late-completions-and-orphan-timeouts) | offline quiescence |
| open call, dispatch (`Agent`/`Task`) | **60 min** after its `tool.start` receipt, or after the receipt of the newest `tool.start` that names it as `parent_call_id`; a call the sweeper closed is reopened by the next one ([§ 6.5](#65-the-fold)). **Not while the seat has an attention request open**, if the helper was launched, or started a command, since the seat's last wait ended (*A waiting seat keeps its helpers*, below); the first resolution of a request sets that helper's ceiling to its receipt plus 60 min | [D1 § 12.5](EVENT-SCHEMA.md#125-late-completions-and-orphan-timeouts) | offline quiescence |
| open turn | closed when its session closes | this document's rule, [§ 4.6.1](#461-the-turn-has-no-timer-of-its-own) | offline quiescence |
| open session | `session.end`, incl. the flusher's 90-minute `inferred_silence` | [D1 § 6.2](EVENT-SCHEMA.md#62-sessionend) | offline quiescence |
| open attention request | **no clock** — its `attention.resolved`, its session closing, or a session of the seat starting with `source` `startup`, `resume` or `fork` ([§ 4.4](#44-activity-states-every-entry-and-exit-edge)) | `D2-MUST` #5; the operator's ruling of 2026-09-14 (card#9527) | **none, deliberately** — neither leaving `live` nor offline quiescence resolves it; a wait on a human is the one fact that outlasts a quiet seat |
| `stalled` flag | next `turn.start` / that session's `session.end` / the seat reaching `stale` (300 s) or `offline` (900 s) | [D1 § 6.4](EVENT-SCHEMA.md#64-turnend); [§ 4.5](#45-link-states) | **none needed** — the leaving-live edge in its own ceiling *is* the backstop, and it fires strictly before quiescence ([§ 4.5](#45-link-states)) |
| open compaction (`sessions.compaction_open_since`) | `compaction.end`, its session closing, or **15 min** after the `compaction.start` receipt — the ordinary orphan ceiling reused, because a compaction is a harness operation of the same order as a tool call and `PostCompact` is one of D1's un-driven hook stubs | this document's rule | offline quiescence |
| the to-do tier's title (`seat_state.todo_title`, card#12447) | **the reporter's own `todo.progress` carrying `title: null`** — which it emits at `SessionEnd`, at a `/clear`, at its own 90-minute `inferred_silence` close, and once when its `descriptors` is narrowed ([D1 § 6.16](EVENT-SCHEMA.md#616-todoprogress)) — or a later title; **no clock and no session rule of this document's**: the reporter is the one writer of the title's life, and it sees every boundary this plane would infer plus the one it cannot (a `resume`) | [D1 § 6.16](EVENT-SCHEMA.md#616-todoprogress) | **none, deliberately** — offline quiescence closes sessions and leaves the slot; an offline desk draws no character and so no bubble (`FLOOR.md § 5.1` rule 3), and the seat's first event back decides the title |
| **everything above** | — | — | **offline quiescence at 900 s** — except the `stalled` flag, whose own ceiling already carries the leaving-live edge that quiescence can never get in front of, and the attention request, which nothing time-derived closes — and, since card#12447, the to-do title, which nothing of this plane's closes at all: quiescence closes its sessions and leaves the slot, and the offline desk draws no bubble |

Each of the call ceilings above is the sweeper's own write at the call's materialized
`orphan_due_at` ([§ 6.4](#64-ddl)), counting `orphan_timeout_closes`
([§ 7.1](#71-d1s-server-side-counters--where-they-live)), which is what makes a fleet losing its `tool.end`s
legible as a rising count rather than as calls that quietly stop being open. A helper's ceiling is renewed by
the fold, at each command the helper starts and at the end of a wait ([§ 6.5](#65-the-fold)). The sweeper's close is
the same for both kinds of call, except that it is withheld from a helper a waiting seat keeps, whose ceiling the sweeper
moves instead.

**A waiting seat keeps its helpers, each for one wait on one sign of life** (card#16149; `App\Fold\SignOfLife`). While a
request of the seat is open, a dispatch call past its ceiling is not closed if its helper has a **sign of life since the
seat's last wait**. The sweeper moves its ceiling to 60 minutes from that pass (`Sweep::keptByAWait()`), and judges it
again when that has passed. A helper has a sign of life if any of three things is true of it:

1. it was launched after that wait ended;
2. it started a command after that wait ended;
3. it had a command at work when that wait ended: one it started after that wait began, which the seat had not closed
   when the wait ended.

A **wait** is the seat's, the stretch in which its pennant is up: it ends at a resolution that leaves no other request of
the seat open, and it began when the request that ended it opened. On a seat with no earlier wait every helper is kept.
Parts 1 and 2 are the operator's decision of 2026-12-30 (`opq-1798612498-3e19`); part 3 was added after review, and
[row 71](#13-decisions-taken-revisable-at-review) says so. All of it is compared on the seat's clock, the one clock a
resolution is stored on. A close the server made of a **command** (`server_orphan`, `server_offline`,
`server_session_close`) is read as no close, because none of them says the command finished; the close's instant is never
compared.

The rule is the seat's and not one helper's because nothing on the wire says which helper asked
([D1 § 6.13](EVENT-SCHEMA.md#613-attentionresolved)). So a helper that died with its stop lost is kept through one wait
and an hour more, or through two when it died in the middle of a command it started during the first, and no later wait
keeps it. What the rule lets go beside a waiting desk is a helper that is alive and has shown none of the three: one
silent across two waits; one whose command started before the last wait began, ran through it and needs a person
afterwards; one whose command started in the earlier part of a wait made of two terminals' overlapping requests; and, on a
seat whose reporter is older than `0.11.15`, one carried across a `/clear` that ended the wait, whose running command the
reporter closed at that instant (from `0.11.15` that command is carried with it, card#16177). Each is back at
its next command. Offline quiescence is not withheld: it closes every open call of a seat that is out of contact, waiting
or not, and the helpers it closes during a wait are back when their seat is (below). A wait has no limit, and so neither has
a kept helper; `plan-16149-keep-showing-wait.md` § 12 lists what is not defended.

**A seat whose reporting is switched off keeps no helper** (`enabled: false` in its last heartbeat,
[§ 4.5](#45-link-states) rule 4). Its hooks send nothing more, so neither the answer nor a helper's stop can arrive, while its
heartbeats go on and quiescence never comes: a hold there would never end. Each of its helpers leaves at its ceiling, as on a
seat that waits for nobody, and is back at its next command once reporting is on again. `App\Fold\SignOfLife` asks this, so
the sweeper's hold, the renewal at a wait's end and the return below have one answer. It reads the stored flag and not
`link_state`: a replay writes the flag from the same heartbeats, and `link_state` depends on the clock.

**Offline quiescence** (transition `cause: offline_quiesce`). When a seat crosses the `offline`
threshold, the sweeper closes its open facts:
every open call becomes `aborted` / `seat_offline` / `close_source: server_offline`, counting
`offline_quiesced_calls`; an open turn is recorded as ended without a `turn.end`
(`turn_close_source: server_offline`, `last_turn_end_reason: server_session_close`,
`last_turn_aborted_count: 0` — the calls were closed by the step before this one and counted there,
so this turn close aborts none of its own — so the derivation
lands on `unknown` / `session_closed_turn_open` rather than on a null `L`); an open compaction is closed
(`compaction_open_since := NULL`, counting `compaction_ceiling_closed`); and every open session is
marked `ended_at` with `closed_by: server_offline`, counting `offline_quiesced_sessions`. Nothing is
synthesized onto the wire
([§ 4.8](#48-what-may-never-mint-a-state)); these are ledger writes only. An offline seat is visited on
every pass, and one with no open call and no session left open is left as it is: this job closes turns and
compactions only on sessions that have not ended, so there is nothing for it to close.

**The turn's `last_turn_ended_at` and the session's `ended_at` are stamped on the SEAT's clock**
(card#11559): one millisecond after the newest `event_time` the fold had applied to any of the seat's
sessions, which is the earliest instant the close can have happened at, because every one of those
events was observed while the turn being closed was still open. Both columns are seat-clock columns —
every wire close writes its event's `event_time` — and two rules order seat events against them: the
fold's per-group guard ([§ 6.5](#65-the-fold)) and [§ 4.3](#43-the-derivation-function)'s `L`, the
session whose `last_turn_ended_at` is greatest. The stamp therefore sorts after everything the seat
said before it went quiet and before anything it says once it is back, so a `turn.end` the reporter
spooled through a network outage, or an event from a seat whose clock runs behind this server's,
overrides the close as the observation it is, and a seat that comes back with nothing new keeps the
closed turn as its `L`. The server's own instant of the close is the transition row this job owes
and the row's `updated_at`; the calls' `closed_at` keeps the server instant
([§ 6.4](#64-ddl) declares that column on either clock), because no rule orders a seat event against
it — a call's guard is its `applied_*` triple, which no server close writes. Until card#11559 both
columns carried the server's `now`, and the seat's earlier-stamped events were refused as older than
a close it never made: a spooled clean `turn.end` rendered `unknown` / `session_closed_turn_open`
instead of `idle`.

**These values outrank [§ 4.6.1](#461-the-turn-has-no-timer-of-its-own)'s session-close rule on this
path, and the order stated above is the reason rather than a preference.** That rule closes whatever
calls a session close finds still open, except those the `session.end` names in `carried_call_ids`
([D1 § 8.3](EVENT-SCHEMA.md#83-the-reap-rules), card#11817) — but quiescence closes the calls *before* it marks the session
ended, in the sequence just given, so here the session close finds none: `last_turn_aborted_count` is
**0**, `session_close_orphans` does not move, and each of those calls is closed once and counted once,
by `offline_quiesced_calls`. The turn is this paragraph's for the same reason —
`turn_close_source: server_offline`, not `session_close`. One physical event, one set of values, one
counter; the alternative is two rules closing one call twice and a drill-down left to guess which of the
two closes was the real one.

**Quiescence never touches the `stalled` flag or an open attention request.** For the request that is
the operator's ruling (card#9527): it stays open under the `offline` render, and a seat that comes back
still waiting renders `blocked` again ([§ 4.4](#44-activity-states-every-entry-and-exit-edge)). For the
flag it is a precedence statement rather than an omission. Reaching `offline` means the seat's
`link_state` has *first become* `stale` **or** `offline`, which is exactly
[§ 4.5](#45-link-states)'s leaving-live trigger — so by the time quiescence can see the seat, the
leaving-live clear has already run and recorded `stalled_cleared_by: left_live`.
On the ordinary path it ran ~40 sweep passes earlier, at 300 s; on the one-pass jump — a seat silent for
more than 900 s between two passes, which takes `offline` directly — it runs in **this** pass, ahead of
quiescence, which is why [§ 2.1](#21-processes)'s job list is an execution order and states the
leaving-live clears before offline quiescence. Either way quiescence finds `stalled_since` null, so a
`server_offline` clearer is a value no path can select, and a `seat_offline` resolution has no writer
because neither sweeper job resolves a request; both were declared once and are deleted rather than
kept as unreachable [§ 6.4](#64-ddl) members. **One quiet seat, one write-site, on the earlier edge** — the wire's own
exits keep theirs ([§ 4.4](#44-activity-states-every-entry-and-exit-edge)); what is refused is a second
*sweeper* write for the one physical event of a seat going quiet, the alternative being two
sweeper jobs racing to record different clearers for it, which
[§ 4.3](#43-the-derivation-function)'s reason table would then read as two different diagnoses.

The clear itself is still load-bearing, and [§ 4.5](#45-link-states) is where it earns its keep: the `S`
fact of [§ 4.3](#43-the-derivation-function) is *(`stalled_since` set **and** `ended_at` null)*, so a
quiescence that merely marked the session ended would make `S` false through its second term while
leaving `stalled_cleared_by` null, and `unknown_reason_for(L)` would read that column and reach rule 6
with an input carrying no record of *who* cleared the stall. The leaving-live clear is what stops that
happening, and [AT-D2-6](#at-d2-6-stalled-is-a-state-with-three-exits)'s second RED is the test that
narrowing it back to the `stale` edge alone re-opens it.

Why quiesce at all, when the render already shows `offline`? Because a seat that comes back must not
inherit an hour-old open call as *current work*, and because the facts feed counters and the drill-down.
When the seat returns, its events re-open exactly what is still real: `tool.end` for a call the server
already closed is a late close and takes D1's override path
([D1 § 12.5](EVENT-SCHEMA.md#125-late-completions-and-orphan-timeouts)), and an event for a session
quiescence closed re-opens it, through the same path that re-opens a session the flusher closed on
`inferred_silence` (card#11547), when it is stamped after the close (card#11561). Both closes are
inferences that the session's next event disproves; a `clear`, a `logout` or any other `end_reason`
the seat sent is its own observation, and no other event of the ended session undoes it. **A `session.start` newer
than the close does**: the harness keeps the `session_id` through a resume
([D1 § 6.0](EVENT-SCHEMA.md#60-conventions-and-how-harness-payloads-are-read)), so that start is the seat's own
observation that the session runs again. Re-opening a session does not by itself re-open the turn closed with it;
what does is [§ 4.6.1](#461-the-turn-has-no-timer-of-its-own)'s. The start re-opens a session however it was closed, and nulls a `stalled_since` whose
clearer is already recorded, because the `ended_at` that kept `S` false is gone. Only the `inferred_silence` reopen counts `session_reopened` and `sessions.reopened`, because that counter's
consequence is to re-derive the 90-minute rule
([D1 § 12.7](EVENT-SCHEMA.md#127-server-side-counters)): an offline reopen follows every seat that goes
offline mid-session and comes back in it, says nothing about that number, and was counted once already,
at the close, by `offline_quiesced_sessions`; a resume after an exit follows no inference.
**A helper's dispatch call re-opens at the helper's next command** (card#16148): a `tool.start` that names it as
`parent_call_id` disproves either close the sweeper makes on a guess, the ceiling's and quiescence's, and puts the
helper back on the floor, if it is folded within 60 minutes of its receipt ([§ 6.5](#65-the-fold)). Its agent's return alone brings no helper back, **unless the agent
is back still waiting for a person** (card#16149): a waiting helper starts no command, so the seat's first heartbeat puts back
each helper quiescence closed during the wait in progress, if it has a sign of life since the seat's last wait (above). A seat that waits
and never lost contact has back, at its next heartbeat, a helper the ceiling closed because the fold was behind (card#16204).
The projections are idempotent upserts precisely so this path is ordinary rather than special.

#### 4.6.1 The turn has no timer of its own

An open turn is bounded by its session, not by a clock this document invents. The reasoning, and the
gap it exposes:

- A turn ends on `Stop`/`StopFailure`, or on a session boundary with a turn open
  ([D1 § 6.4](EVENT-SCHEMA.md#64-turnend)).
- If the harness produces neither, the session goes silent, and the flusher closes it at 90 minutes with
  `session.end(inferred_silence)` — **unless an attention request is open in it**: a session waiting on
  a human is silent because it is waiting, and the flusher leaves it open (card#9527,
  [D1 § 6.2](EVENT-SCHEMA.md#62-sessionend)). Its turn stays open with it, which is true — the agent is
  mid-turn — and [§ 4.3](#43-the-derivation-function)'s rule 1 renders `blocked` over it.
- **But D1's kind table lists `turn.end` as hook-emitted only**, and the flusher's `inferred_silence`
  close is not a hook. So it is not stated whether a `turn.end` accompanies it. This document therefore
  closes the turn **server-side** when its session closes by any means, recording
  `turn_close_source: "session_close"` **and a turn record of
  `last_turn_end_reason: "server_session_close"` with `last_turn_aborted_count` set to the number of
  calls still open at the close** (each of those calls the server closes itself —
  `abort_reason: session_close`, `close_source: server_session_close` — counting
  `session_close_orphans`, [§ 7.2](#72-this-planes-own-counters-and-badges)), **except those the
  `session.end` names in `carried_call_ids`**, which stay open under their original `session_ref`
  and are counted `session_close_carried` ([D1 § 8.3](EVENT-SCHEMA.md#83-the-reap-rules), card#11817) —
  the dispatch calls whose subagents run on, and from reporter `0.11.15` those subagents' own open commands
  (card#16177), each under the orphan timeout its kind has —
  **and except the dispatch calls of a session ended by `inferred_silence`** (card#16148): the reporter reaps none at that
  close and goes on naming them ([D1 § 6.2](EVENT-SCHEMA.md#62-sessionend)), so they stay open under their own ceiling
  (the turn record's count and the counter are of the calls that were closed)
  — without which `L` would
  stay null, rule 5 would fire and `session_closed_turn_open` would be a member no path can
  select. It therefore derives
  `unknown` / `session_closed_turn_open` — never `idle`, because no `turn.end(stop_hook, [])` was ever
  observed. **That record is an inference, and the seat's real `turn.end` for the same turn overrides
  it** even when stamped before the close (card#11561): the flusher emits `session.end(inferred_silence)`
  from its own process, so on a reporter older than card#11563 a `Stop` hook that read the clock first
  can reach the spool after it. In
  order that `turn.end` closes the turn and this rule finds it closed; [§ 6.5](#65-the-fold) states the
  guard. **One means is excepted: offline quiescence**, which closes those calls before it ends the
  session, so this rule finds none open and [§ 4.6](#46-every-open-fact-has-a-ceiling)'s values and
  counter are the ones that apply — stated there, where the ordering that decides it lives.
  Filed as a D1 amendment need in [§ 14](#14-open-questions-for-the-review-loop), item 1.
- **A turn the server closed is re-opened by a tool running in it.** A seat is offline after 900 s with no
  receipts, and a running reporter heartbeats every 60 s whether or not the agent says anything, so an agent
  that is only quiet never gets there. A machine that sleeps, a network drop, or this server being unreachable
  does, and the agent then carries on in the same turn, for which the harness reports no new prompt. So while
  the turn's close is the server's own (`turn_close_source` `server_offline` or `session_close`), a `tool.start`,
  or a `tool.end` whose `outcome` is `completed` or `failed`, that is newer than that close sets `turn_open` and
  clears `turn_close_source`, provided its session is open once the event has re-opened what it may
  ([§ 4.6](#46-every-open-fact-has-a-ceiling)). A tool of any agent in the session counts: the turn was open when
  the silence began, and the seat's `turn.end` would have come first if it had ended since. An `aborted` close
  does not: it is the reporter reaping a call, which it also does when the harness is gone, or a person
  interrupting. Nor does a `session.start`: a resumed session has no turn until its first prompt.
  **What closes the re-opened turn is what closes any open turn**: its `turn.end`, its session's end, the
  reporter's 90-minute silence close, or offline quiescence. A turn that finished during the silence has its
  `turn.end` in the same spool, behind its last tool, so it ends as it is delivered; and a turn the seat's own
  `turn.end` closed is never re-opened by a tool. A rebuild ([§ 6.6](#66-rebuild-from-the-log)) replays no
  quiescence, so there the turn was never closed and is open on the same events.
- A dead flusher emits nothing at all, and that seat is `stale` at 300 s — long before the turn's
  openness could mislead anyone.

### 4.7 Which clock each ceiling is measured from

| Ceiling | Measured from | Why |
|---|---|---|
| orphan close, 15 / 60 min | **`received_at`** of the `tool.start`, and for a dispatch of each of its helper's `tool.start`s and of the event that first resolves a request its helper is kept through; while that request is open, the sweeper's own clock (server clock, all of them) | A timeout is a statement about how long *we* have waited. Measuring it on the seat's clock makes a +10-minute skewed seat's calls expire on arrival and a −10-minute one's expire ten minutes late. [D1 § 8.6](EVENT-SCHEMA.md#86-server-side-interpretation-of-open-call-state) says to record `started_at = event_time` and does not say which clock the timeout runs on; this document uses receipt for the timer and keeps `event_time` for the narrative. Filed as a D1 amendment need, [§ 14](#14-open-questions-for-the-review-loop) item 2. |
| the seat-activity exit of an attention request — not a ceiling, and the one comparison here that is not against a duration | **`event_time`** of the `session.start` against the request's own `event_time` (both seat clock) | One seat, one clock, so no skew enters the question *did this event come after the wait began*. There is no attention ceiling to place in this table: card#9527 removed the 60-minute one, which was measured on this same basis because the reporter owned a competing timer on its own clock ([§ 4.4](#44-activity-states-every-entry-and-exit-edge)). |
| `stale` / `offline` / `catching_up` | **server clock vs `received_at`** | [D1 § 10.1](EVENT-SCHEMA.md#101-two-clocks-and-which-is-authoritative-for-what) rule: `received_at` is authoritative for liveness. |
| offline quiescence, 900 s | server clock vs `received_at` | it *is* the offline threshold |
| durations rendered in the drill-down | the event's own `duration_ms`, else `event_time` arithmetic, with `duration_source` | [D1 § 6.6](EVENT-SCHEMA.md#66-toolend) already ranks these; D2 stores the field and never recomputes it |

**The materialized due-time.** Each call ceiling is written onto the row by the fold, at the open and at each
renewal of a dispatch's, and moved forward by the sweeper for a helper a waiting seat keeps
([§ 4.6](#46-every-open-fact-has-a-ceiling)); it is still never computed at the close (`calls.orphan_due_at`; `attention_requests.ceiling_at` was the other until card#9527 dropped it with
the attention ceiling), so the sweeper is one indexed range scan and
so that **changing a constant later does not retroactively rewrite history** — a call opened under a
15-minute rule keeps its 15-minute deadline even if the constant moves, which is what makes the
`late_completion` counter interpretable across a change.

### 4.8 What may never mint a state

`D2-MUST` #1 exists because a `/clear` SIGKILLs an in-flight subagent tool call (measured upstream,
26/26 — [D1 § 8.1](EVENT-SCHEMA.md#81-the-problem-restated)) and **no signal identifies that kill as a
kill on its own** — the close hook the harness does fire for it reports an ordinary failure
([D1 § 6.6](EVENT-SCHEMA.md#66-toolend)'s kill signature is what recovers the fact). D1 makes it
discriminable on the wire; this section is D2 not throwing it away.

| Pattern | What it must **not** produce | What it produces here |
|---|---|---|
| `turn.end` with `end_reason ∈ {session_cleared, session_ended}` | `idle` | `unknown` (`turn_killed_by_clear` / `turn_ended_with_session`) |
| `turn.end` with `aborted_call_ids` non-empty, whatever the `end_reason` | `idle` | `unknown` (`turn_aborted_calls`) |
| `tool.end` with `outcome: "aborted"` (any `abort_reason`, including `interrupted`) | a completion, or any input to the idle rule | a closed call with `outcome: aborted`; the turn's own `aborted_call_ids` is what the idle rule reads |
| a burst of reap-produced `tool.end`s followed by `turn.end` then `session.end` | an idle transition between them | one derivation pass per applied event; `working → unknown`, with **no intermediate `idle`** — because rule 4 requires the *last turn's* `end_reason` to be `stop_hook` and it never is on this path |
| a **clean** `turn.end` carrying `background_tasks_open > 0` — the parent finished, its dispatched subagent did not | `idle`; the seat is **working** | `unknown` until the subagent's next `tool.start` returns it to `working`. Rule 4 reads the count ([§ 4.3](#43-the-derivation-function), card #7337); `unknown` rather than `working` because the fold states what the events support, and between those two events no open call and no open turn exists to support `working` |
| `session.end` **over a dirty, `api_error` or absent turn record** | `idle`, or a row removal | the session's facts close (`T`, `C`, `S`); the seat derives `unknown` with the reason `L` selects. A `session.end` over a **clean** record is not in this row: it changes no fact rule 4 reads, so the seat stays `idle` ([§ 4.3](#43-the-derivation-function)) |
| a `session.end` with `end_reason: "other"` | a badge, a degradation, or any inference about the seat's health | nothing at all beyond closing the session. `other` is **a common value, not a residue** — a non-interactive `claude -p` session ends this way and it was the majority of D1's capture run ([D1 § 6.2](EVENT-SCHEMA.md#62-sessionend)) — so it is stored in `sessions.end_reason` and read by no rule, no badge and no predicate in this document |
| a `tool.end` whose `match` is `synthesized` — a close with no open ([D1 § 6.6](EVENT-SCHEMA.md#66-toolend)) | a negative open count, or a dropped close | a call row **created already closed** with `synthesized = 1`; the flag is stored and rendered in the drill-down, so the anomaly is a visible flag rather than an absorbed one, and the ledger stays total |
| the **absence** of events | `idle` | `stale` → `offline`, transport states, per [§ 4.5](#45-link-states) |
| a `reporter.heartbeat` | any activity state at all | transport freshness ([§ 3.2](#32-the-activity-event-set)), and on a seat with an attention request open, which is `blocked` before and after, the return of the helpers quiescence closed during that wait ([§ 4.6](#46-every-open-fact-has-a-ceiling)) |
| a `compaction.start` / `compaction.end` | an activity **state** — neither `working` nor a state of its own | `compaction.start` refreshes `last_activity_*` (it **is** activity, [§ 3.2](#32-the-activity-event-set)) and sets `sessions.compaction_open_since`; `compaction.end` clears it. [§ 4.3](#43-the-derivation-function) reads no compaction fact, so a seat compacting between turns derives from `L` — `idle` after a clean turn. **That is the decision, and it is deliberate**: a compaction is the harness reclaiming context, not the agent doing work, and rendering `working` for it would put a busy desk on the floor for a seat whose agent is idle. The fact is still bounded ([§ 4.6](#46-every-open-fact-has-a-ceiling)) and still visible in the drill-down, which is where "why is this seat quiet for 40 s" is answered |
| a server-side orphan close, a ceiling expiry, or offline quiescence | a **wire event** | ledger writes only. [D1 § 8.6](EVENT-SCHEMA.md#86-server-side-interpretation-of-open-call-state): "no wire event is synthesized, because the wire is what a seat said and the server must not put words in a seat's mouth". `events` therefore contains only what seats sent, which is what makes [§ 6.6](#66-rebuild-from-the-log)'s replay meaningful. |
| a `tool.end` whose `match` is `lifo_tool_name` | a different open/closed **count**, while the reporter still holds the call that finished | the mis-match can then swap two concurrent same-tool calls' ids and durations and nothing else ([D1 § 8.2](EVENT-SCHEMA.md#82-the-call-index-an-append-only-journal-and-matching-a-close-to-its-open)). From reporter `0.11.13` a close that names its call is never guessed. A close that carries no reference, or any close from a seat before that version, whose own call is no longer held is guessed onto a call that still runs: the ledger closes that call early, and the desk can read `idle` under it; `match` is stored and rendered in the drill-down so an approximate attribution is legible as one |
| a **coordination fact** — any member of either object [§ 8.3.3](#833-the-coordination-objects) declares | any activity or link state, any badge, any `render_state`, any `task` value | nothing at all on the seat plane. These objects are not seat-scoped, no seat's `state_version` moves for one, and no `seat.delta` is emitted. ⚠ **This row is the one input to this table that is not a reporter-wire pattern**, and it is a rule this document ADDS for the second producer rather than one it reads out of D1: [D1 § 18.1](EVENT-SCHEMA.md#181-two-corrections-this-section-carries-and-the-boundary-it-keeps) states that its section *"adds no column"* to this model, and [D1 § 18.5](EVENT-SCHEMA.md#185-the-three-findings-the-audit-turns-on) finding C gives the reason a coordination post must not raise `blocked` in particular — one rendered fact, one source |
| a `subagent.activity` event (card#12451) | any activity state of the seat, any input to rule 4, any `last_activity_*` move, any badge, any transition row | `calls.activity_state` on the one OPEN DISPATCH call it names, which [§ 8.2.1](#821-the-seat-state-object)'s `subagents[].activity_state` reads and nothing else does; nothing at all for a call that the seat closed, that is ordinary, or that no row holds. A seat whose every intern is `idle` is still `working` while a dispatch call is open — an intern's quiet is the intern's fact, the seat's quiet is `turn.end`'s |
| a `tool.start` carrying `agent_scope` or `parent_call_id` | a scope-dependent state rule | those are **labels** ([D1 § 6.5](EVENT-SCHEMA.md#65-toolstart)); the server ledger is seat-scoped and models no agent scope ([D1 § 8.6](EVENT-SCHEMA.md#86-server-side-interpretation-of-open-call-state)). They are stored for the intern join. Neither closes a call or selects a state. `parent_call_id` does one thing more: it renews the ceiling of the one dispatch it names, or reopens that dispatch if the server closed it on a guess ([§ 4.6](#46-every-open-fact-has-a-ceiling)). |

The golden fixture for this whole section is D1's own worked `/clear` trace, replayed end to end in
[§ 10](#10-worked-example-the-clear-trace-folded-end-to-end) and asserted by
[AT-D2-2](#at-d2-2-the-clear-trace-mints-no-idle).

### 4.9 The task-title merge, and what is not specified here

[`docs/PLAN.md § 2`](../PLAN.md#2-design-first-gates--the-order-is-the-plan) assigns D2 the merge of
three sources: telemetry supplies the live *action*, GitHub and board events supply the human-readable
*task title*, and the proposal contributes a three-tier status fallback.

**What is specified here** — the columns and the precedence, because those are state-model questions:

| Tier | Source | Field | Freshness bound | Precedence |
|---|---|---|---|---|
| 1 | board card assigned to this seat | `task.title`, `task.ref = "card#NNNN"` | re-read at the board poll cadence; stale past **30 min** | highest |
| 4 (card#12447) | the seat's own to-do list — the item it marked `in_progress`, as the newest `todo.progress` of any main-agent session stated it ([D1 § 6.16](EVENT-SCHEMA.md#616-todoprogress)) | `task.title`, `task.ref = null` | live until the reporter's own `todo.progress` carrying `title: null` — at `SessionEnd`, at a `/clear`, at its `inferred_silence` close — or a later title; never a clock or a session rule of this plane ([§ 4.6](#46-every-open-fact-has-a-ceiling)) | between |
| 3 | the seat's own telemetry — the newest open dispatch call's `title`, else the current call's `descriptor` | `task.title`, `task.ref = null` | live | lowest |

⛔ **TIER 2 IS RETIRED, AND ITS NUMBER IS RETIRED WITH IT — operator ruling, 2026-09-10 (`card#9234`).**
Tier 2 was the GitHub-sourced title — *the seat's most recent coordination/PR activity correlated to
it*, at `task.ref = "<repo>#N"` — and it sat between the two rows above. It is **dropped from this
design**, and `coord_thread` is no longer a member of `task.source`. **Why:** the same day's ruling
that a board card's assignee names the agent working on it makes **tier 1** the answer to *what is
this agent working on*, and **tier 3** is always available underneath — so tier 2 was a narrow
fallback wedged between two sources that already work, firing only on a seat holding no assigned
card, and it cost a join (a protocol agent name → `seat_id`) that no document in this repo owned
when the tier was retired (`card#7957`; one exists since `card#9296`, and it is a seat's own
declaration — [§ 8.3.3](#833-the-coordination-objects) — which arrived after this ruling and does not
reverse it: the title it would have joined is gone either way). Nothing was ever built against it: no route, no controller, no test, and no row in any
store has ever carried the value.
⛔ **The rows above are NOT renumbered and the number 2 is not reused.** Tier 3 stays tier 3, so
`StateRecompute::taskTier3()` and every *tier 3* reference in this repository's documents, tests and
comments goes on meaning exactly what it meant before this ruling. Renumbering would buy a contiguous
sequence and falsify every one of them at once; a retired number keeps them all true, which is why it
is retired rather than recycled.
⚠ **The coordination PRODUCER and its objects are NOT dropped, and an edit that removes them is
undoing something else.** [D1 § 18](EVENT-SCHEMA.md#18-the-coordination-event-producer) still designs
the GitHub coordination receipt, and this document still carries `coord.thread` and `coord.round` at
[§ 8.3.3](#833-the-coordination-objects) — the thread line, beads, carriers and broadcast are what
they serve, and [D3 § 5.7](FLOOR.md#57-the-coordination-thread-line) renders them. What this ruling
removed is the **second consumer** of that one producer, not the producer.

- `task.source` is always on the wire (`board_card` · `todo` · `telemetry` · `null`), so a
  consumer never has to guess which tier answered — and a floor showing tier 3 everywhere is visibly a
  floor whose board integration is dark, rather than a floor that looks fine. `todo` is the member
  tier 4 answers with (card#12447); it is **additive** on the REST surface under
  [§ 8.1](#81-two-surfaces-two-compatibility-postures)'s first row — no `api_version` bump, a
  consumer that does not recognise it keeps the title and loses only the tier's name — and the floor
  renders it exactly as it renders `telemetry`, a title with no reference (`FLOOR.md § 5.1` rule 4).
- **Tier 4 sits between 1 and 3 because of what each says.** A board card is what the operator
  assigned; the to-do item is what the agent *told the harness it is doing* at human granularity —
  *Measuring the room* — and tier 3 is the newest **action**, a dispatch title or a `composer test`,
  which the monitor shows anyway. The operator's ruling of 2026-10-26 is the order: the board card,
  else the in-progress to-do, and the monitor keeps the live action (card#12447). A seat on a
  harness that provides no task-tracking tools — a current model with no opt-in, per
  [D1 § 6.0](EVENT-SCHEMA.md#60-conventions-and-how-harness-payloads-are-read)'s fact table —
  never emits tier 4's input and falls through to tier 3 **with `task.degraded` false**: nothing
  was dropped, and *a seat with no list* and *a seat whose list has no in-progress item* are one
  render, which [D1 § 6.16](EVENT-SCHEMA.md#616-todoprogress) names as the state the tier cannot
  distinguish.
- **Tier 4 is ONE slot per seat, and the reporter is the one writer of its life.** The seat's
  `seat_state.todo_title` holds the newest `todo.progress` ([§ 6.4](#64-ddl)'s columns),
  guarded on its `todo_event_time`; **which sessions contribute to the title, when the reporter
  emits a `null` and when it re-emits are [D1 § 6.14](EVENT-SCHEMA.md#614-reporterheartbeat)'s
  `todo.progress` block's to state, and this plane restates none of it** — it adds no session
  rule, no quiescence clear and no clock, and its projection of the kind touches no session row
  ([§ 6.5](#65-the-fold)). The cost, stated once here: a seat that dies without a `SessionEnd`
  keeps its title until the flusher's silence close; an offline seat's slot stands, unseen,
  because an offline desk draws no bubble.

**What is deliberately not specified here, and why.** ⚠ **Tier 1's producer is no longer undesigned,
and this paragraph claimed it was for as long as it had been.**
[`docs/design/BOARD-TASK.md`](BOARD-TASK.md) (**D4**) designs the kanban board poller — its cadence,
the seat→board-user join, its credential posture and every failure path — and it is a document of
its own because [§ 1.2](#12-non-goals--stated-so-an-implementer-cannot-widen-scope-in-good-faith)
places the poller outside this contract by name. ⭐ **What it does NOT do is write these columns.**
The poller writes an input table (`seat_board_task`, [§ 6.4](#64-ddl)) and the fold derives
`task_*` from it on every recompute, exactly as it derives `render_state` from `seats.retired_at` —
so a board-sourced title is reproducible by [§ 6.6](#66-rebuild-from-the-log)'s rebuild with no new
event kind and **no exclusion added to** [AT-D2-10](#at-d2-10-rebuild-equals-fold). And the
proposal's
"three-tier status fallback" is a document this repo does not contain: it is named in
`docs/PLAN.md § 2` and nowhere reproduced. **This document does not invent its tiers.** Specifying a
fallback from the phrase alone would put a guessed rule in a contract, and a guessed rule that reads
plausibly is worse than an absent one. So: the merge above is derived from what this repo states, and
[§ 14](#14-open-questions-for-the-review-loop) item 3 asked review for the proposal's actual tiers,
and the operator closed it on 2026-09-14 without them: the merge above is the definition, tier 1
over tier 4 over tier 3 — tier 1 built (`card#11289`) and dark until `BOARD-TASK.md § 10`'s three
conditions hold, tier 4 built on card#12447.

**Tier 4's producer and its store, stated here because it is this document's own** (card#12447).
Unlike tier 1, tier 4 needs no second document: its input is a wire event
([D1 § 6.16](EVENT-SCHEMA.md#616-todoprogress)), and the fold projects it like any
other kind ([§ 6.5](#65-the-fold)) onto the seat — `seat_state.todo_title`, `todo_as_of` and
`todo_event_time` ([§ 6.4](#64-ddl)'s columns) — which `mezzanine:rebuild`'s `reset()` nulls
and the replay re-derives, so [AT-D2-10](#at-d2-10-rebuild-equals-fold) holds over them with no
exclusion ([AT-D2-33](#at-d2-33-the-to-do-tier-is-set-and-ended-by-its-events-and-rebuilt-equal)).
`StateRecompute::task()` reads them between its tier-1 and tier-3 branches — **only for a seat whose last
reported `reporter_version` satisfies `SchemaVersions::reporterAtLeast('0.5.0')`** (`TODO_AND_BOARD_DECLARATION_FROM`), a read-time gate: a
build below it sends no boundary `null`, so a slot such a seat last filled would stand for good, and the
gate hides it rather than showing it stale (a downgraded seat, D1 § 3.1's sites paragraph) — a non-null `todo_title`
answers with `task_source = 'todo'`, `task_ref = NULL`, `task_as_of = todo_as_of` — the event's
`received_at`, a stored server-clock value and never `now()`, card#9214's rule applied to a third
input. **`task_degraded` is one rule over every tier**: `dropped AND the answering tier's title IS NOT
NULL`, where `dropped` is tier 1 having held a value past its bound — so a dropped board title
answered by a to-do is degraded, a dropped board title answered by nothing at all is not (the whole
`task` object is absent), and a to-do answering with no board title ever held is not.

### 4.10 Retirement is a rendered state

A seat leaves the floor by one act and one act only: an operator runs
**`mezzanine:retire`** ([§ 2.1](#21-processes)), which sets `seats.retired_at`, `retired_by` and
`retired_reason` ([§ 6.4](#64-ddl)). Nothing else — no timeout, no purge, no silence — ever removes
a row from the fleet.

⛔ **REVERSED 2026-09-09 (card#9078) BY OPERATOR RULING — a retired seat's desk goes IMMEDIATELY,
and this section's fourteen-day render window is gone.** Verbatim: *"An absence and removal are very
obviously different because if an agent is not reporting, it is assumed to be an absence. A removal
is a deliberate action by the operator. When an agent is removed, its seat and desk should go away
immediately."* The read filter now stops selecting a seat **at** `retired_at`; the record —
`retired_at`, `retired_by`, `retired_reason` — does not disappear with the desk, it **moves** to the
admin console's agent module (card#9070), which is a better home than a ghost desk: queryable,
bounded by no window, and consuming no slot on a floor whose slot count is finite. ⚠ **The argument
this section used to make for the window is recorded rather than deleted**, because it is the one a
maintainer will re-derive: that a lingering desk kept *"we removed it"* distinguishable from *"it
went quiet"*. It is false on the render table above — a quiet seat is visibly present and degraded
(`stale` at 300 s, `offline` at 900 s), so a removed seat being GONE is maximally different from it.
⛔ **What the reversal did NOT touch, and must never:** removal is driven by the EXPLICIT retirement
and never by an absence — not by a delta, a poll, a scoped read, a timeout or silence. The first
sentence of this section is unchanged, and it is the whole of what
[FLOOR.md § 2.3](FLOOR.md#23-membership-a-seat-or-an-install-the-client-does-not-hold) protects.

⚠ **AMENDED 2026-09-08 (card#9070) — the act now has TWO operator entry points and still exactly ONE
implementation.** The admin console's agent module (`POST /admin/agents/{seat_id}/retire`,
session + MFA) performs the same act, and the transaction described below moved out of the command into
`App\Fleet\SeatRetirement`, which both callers use. **Every sentence in this section stands
unchanged**: retirement is an operator act, no timeout stands in for one, and nothing else writes those
three columns. What the extraction prevents is the thing this section was written against — a second
copy of the act that sets the columns and skips the recompute, the `cause: operator` row and the
publish. The console's agent module creates no seat; a seat is provisioned by issuing its token — on
the console's *Agent tokens* page or by the CLI, one act (card#12331) — and exists on the floor from that
moment, by [FLOOR.md § 3.4](FLOOR.md#34-a-new-seats-first-appearance).

**The command is named because three of the four things retirement is supposed to produce had no
producer.** `render_state` is a stored column with two writers: the fold, which claims only seats with
unfolded events ([§ 6.5](#65-the-fold)) and so never visits a retired seat that has stopped reporting,
and the sweeper, which recomputes every seat every pass ([§ 2.1](#21-processes)) and therefore *would*
reach `retired` — but up to a sweep pass late, and writing a transition row whose `cause` says
`staleness_sweep` for a change an operator made. The `cause: operator` member of that ENUM had no
writer at all, and **nothing in this document emitted `seat.retired`**: [§ 8.3](#83-the-websocket-delta-feed)'s
table said only *when* the message is sent and named no process to send it, which is a wire message a
consumer is told to expect and no path produces.

So `mezzanine:retire` does the whole act in **one transaction** — the three columns, the recomputed
`render_state`, the `cause: operator` transition row, the `state_version` bump, and the publish of both
`seat.retired` and the delta — and it is the only producer of the last three. The sweeper's own
recompute then agrees with it on every later pass rather than racing it, because
[§ 4.2](#42-render-precedence) makes `retired` a function of `retired_at`, which by then is set.

| Question | Answer |
|---|---|
| Does a retired seat appear in the snapshot? | **No** — the read queries stop selecting it **at `retired_at`**, in the same transaction that announces the retirement (card#9078). Every seat-scoped read surface answers together: the snapshot, `GET /api/fleet/seats/{seat_id}`, the timeline, § 8.2.4's population and the console's own agent list all read one predicate, so there is no window in which one has dropped the seat and another still serves it |
| Is it purged? | **No.** `seats` is retained forever ([§ 6.7](#67-retention-and-purge)); the disappearance is a **read filter**, not a deletion, so an operator query can still find the row and its reason — and the admin console renders exactly that query as its **retired seats** list. ⛔ Both halves are asserted by [AT-D2-23](#at-d2-23-a-retired-seats-desk-goes-and-only-an-announcement-removes-it), because a DELETE would satisfy the row above on its own |
| Where does the record live once the desk is gone? | the **admin console** (card#9070's agent module). The retirement record does not disappear; it moves off a floor that cannot hold it — a desk was never a queryable home for *who retired this seat, when and why*, and it cost a slot on a finite floor to be one badly |
| What do connected clients see at the moment of retirement? | the `seat.retired` feed message and the delta carrying `render_state: "retired"`, **both published by the retirement act in the transaction that sets the columns** ([§ 2.1](#21-processes), [§ 8.3](#83-the-websocket-delta-feed)) — so the change is immediate rather than up to one sweep pass late, it carries `cause: operator` rather than `staleness_sweep`, and `seat.retired` reaches the wire at all, which nothing else in this document would have done. ⭐ **Those two messages ARE the removal**: [FLOOR.md § 3.5](FLOOR.md#35-retirement-and-the-only-removal) takes the desk off the floor on them, and a client that missed them learns from the next full snapshot instead. A desk still never disappears because data went missing — only because a retirement was announced |
| Does retirement free the seat's character? | **Yes, by the same read filter and by no write** (card#12443, [§ 6.13](#613-the-character-allocation--one-species-per-seat-allocated-at-creation-and-kept-for-life)): the allocation reads the live population — `retired_at IS NULL`, the one predicate above — so the species a retired seat holds is free for the next seat from `retired_at` on, in the same transaction that announces the retirement. `seats.species` is untouched, so the record keeps the creature the seat wore, and the console's retired list shows it |
| Can its reporter still post? | **No.** The act revokes every active token of the seat, below, so the reporter's next request gets the `401` of any revoked token. What the ingest accepted before the act is still folded |
| Does `link_state` or `activity_state` change? | Retirement itself changes neither — it is an administrative fact, not a transport or activity one. But **the axes keep deriving**: the sweeper recomputes `link_state` for every seat on every pass ([§ 2.1](#21-processes), [§ 4.5](#45-link-states)), so a retired seat still reaches `stale` at 300 s and `offline` at 900 s underneath, and `retired` short-circuits above both in [§ 4.2](#42-render-precedence) so the stored render stays right. **Nothing of it is published**: from the retirement's own delta on, a write to the seat still bumps `state_version` and still writes the ledger's rows, and enqueues no `seat.delta` ([§ 6.5](#65-the-fold)). ⚠ **Since card#9078 nothing RENDERS what that derivation produces** — the seat is off every read surface — so what those columns serve is the ledger and an operator query, not a desk. Whether the sweeper should keep visiting a retired seat at all is [§ 14](#14-open-questions-for-the-review-loop)'s to settle, not this section's: it is a live question the ruling opened rather than a behaviour it decided |

⭐ **RETIREMENT ALSO CLEARS THE SEAT'S BOARD-USER MAPPING, IN THE SAME TRANSACTION (`card#7582`).**
`seats.board_user_id` goes back to `NULL` and the seat's `seat_board_task` row is deleted
([§ 6.4](#64-ddl), [§ 6.7](#67-retention-and-purge)) beside the three columns above — one act, one
transaction, the same rule this section already applies to everything else retirement produces.
**Why it is part of the act and not left to an operator.** `board_user_id` is UNIQUE, so a retired
seat that keeps it holds that board user against the whole fleet: the replacement seat cannot be
mapped to the same person until somebody runs `mezzanine:seat-board-user --clear` on a seat that no
longer appears on any read surface, and the only symptom of not having done so is the mapping
command's bare non-zero exit. ⛔ **It is not a deletion of anything the record needs**: the three
retirement columns, and every row the ledger holds, are untouched — what goes is a JOIN KEY into a
live board, which is exactly the thing a retired seat must stop holding. The board poll
([§ 2.1](#21-processes)) already skips a retired seat, so nothing re-creates the row.

⭐ **RETIREMENT ALSO REVOKES THE SEAT'S INGEST TOKENS, IN THE SAME TRANSACTION, FOR GOOD.** Every active
`ingest_tokens` row of the seat gets `revoked_at`, the retirement's own time, and `revoked_by`, its author:
the two columns the console's and the command's revocation write
([D1 § 3.3](EVENT-SCHEMA.md#33-authentication-and-the-identity-binding-rule)), by the same write in
`App\Fleet\SeatTokens`. A token already revoked keeps its first time and author, another seat's tokens are
untouched, and a retirement that rolls back revokes nothing. No token is issued to a retired seat, so the
seat never posts again: its reporter's next request is refused `401 unauthenticated`, which is its auth stop
([D1 § 11.5](EVENT-SCHEMA.md#115-retry-and-backoff)). A request whose token the ingest had already resolved
when the act committed is still accepted and folded. ⚠ The act covers the tokens of the seat it retires. Re-running
it on a retired seat is a no-op and revokes nothing, so an active token of a seat retired by a build that did not
revoke stays active until it is revoked on the console's *Agent tokens* page, which lists it as *(retired)* and
active.

⭐ **A RETIRED `seat_id` IS NEVER ISSUED AGAIN, ANYWHERE ON THE SITE (card#13117).** A seat is known by its
`seat_id` alone, so *its replacement takes a new seat id* holds across every room: issue refuses an id any
seat has ever carried, live or retired, in whatever room it was (§ 6.4's `uq_live_seat` is the store's
backstop for the live half; the never-reused half is `App\Fleet\SeatTokens::issue()`'s).

**The ROOM MOVE is the second operator act on a seat (card#13117), and like retirement it has one
implementation.** The admin console's Agents page places a live seat in a live room, or in none
(`PATCH /admin/agents/{seat_id}/room`, session + MFA, operator only), through `App\Fleet\SeatMove` — the
only writer of `seats.install_ref` after the seat's creation. One transaction: the destination room's
`installs` row `FOR UPDATE` first (the lock a room's retirement takes, so a seat is never placed in a room in
the act of retiring), then the seat's rows in [§ 6.5](#65-the-fold)'s lock order, then `install_ref`, then the
shared recompute. `install_id` — the room the seat is drawn in — is version-bearing
([§ 6.5](#65-the-fold)), so the recompute bumps `state_version` and publishes ONE `seat.delta` whose
`changed[]` names `install_id` and whose `patch` carries the new room (`unassigned` for none); nothing new
rides the feed, and the delta's own `install_id` — the outbox row's tenancy key ([§ 9](#9-read-side-authentication)) — is the
new room's from that delta on. The act's author is kept where retirement's cause is: a
`seat_state_transitions` row with `cause: operator`, written although the render does not move, whose
`detail` names who moved the seat and from which room to which. A move into the room the seat is already
in changes nothing and publishes nothing; a move into a room that does not exist or is retired, or of a seat
that is not live, is refused and writes nothing. The seat's coordination scope moves with it
([§ 8.3.3](#833-the-coordination-objects) rule 1's room arm reads the room the seat is in NOW), so the console
**warns and does not refuse** on two moves: into a room where another live seat declares the same
`protocol_agent_name`, and out of a room an unrevoked room-scope binding is bound to while the seat declares
a name. A move removes nothing from the floor: the seat's desk leaves one room and is drawn in the other
([FLOOR.md § 3.5](FLOOR.md#35-retirement-and-the-only-removal)).

`retired` sits at the top of [§ 4.2](#42-render-precedence)'s collapse because it is the one state that
is true regardless of what the seat was doing: events accepted before the retirement still fold after it, and
storing the seat as `working` would hide that it is gone.
[AT-D2-23](#at-d2-23-a-retired-seats-desk-goes-and-only-an-announcement-removes-it) is the test, and
its REDs are now the two ways the ruling can be got wrong — **the lingering desk**, and a removal
driven by anything other than the announcement.

### 4.11 The step — what the main agent's latest command is

`step` ([§ 8.2.1](#821-the-seat-state-object)) says what the seat's main agent is doing, in the words it
gave for its own command where it gave any. `action` is the seat's newest **open** call, so it is null in
every gap between two commands and a helper's call replaces it; the step is neither.

**The rule.** The step is the seat's newest `calls` row, by `(opened_at, id)`, that meets all three:

1. it is the main agent's and not a dispatch: `is_dispatch` is 0 and `agent_scope` is not `subagent`. A
   **null** `agent_scope` — a payload the reporter could not read ([D1 § 6.5](EVENT-SCHEMA.md#65-toolstart)) — is
   not a helper's call, so it counts as the main agent's;
2. it began at or after the seat's newest prompt: `opened_at` ≥ the greatest `sessions.turn_started_at`
   over **all** the seat's sessions. A seat with no recorded prompt has no step;
3. its session has neither ended nor been started again since it began. `sessions.ended_at` is null, **or earlier
   than the call's `opened_at`**; and `sessions.started_at` is null or not later than it. A resume clears `ended_at`
   ([§ 4.6](#46-every-open-fact-has-a-ceiling)) and moves `started_at` to the new run, so the second test is what ends
   the steps of the run before it. The second half of the first keeps the step of a session closed offline after its
   command began, and of one whose resume's `session.start` was lost.

Every time compared is the seat's own event time, so no other clock enters the rule.

**It is derived on every recompute and projected by no event.** `StateRecompute` writes the row's id to
`seat_state.step_call_ref` on every pass, beside `current_call_ref`, and `SeatFacts::step()` reads that row,
its **own** session's `turn_open`, and whether an unresolved `attention_requests` row names its `call_id`.
Nothing is written when a prompt arrives or a session ends: the next recompute finds a different answer.
A pointer whose row [the purge](#67-retention-and-purge) has deleted reads as no step, and the next recompute writes `null`.
So the step has no ceiling of its own in [§ 4.6](#46-every-open-fact-has-a-ceiling), and it converges out of
order exactly where `calls` and `sessions` do and no further — a `tool.start` older than a session close is a
case [§ 6.5](#65-the-fold) lists as not converging, and the step inherits it.

| What happened | The step |
|---|---|
| a main-agent command starts | becomes that call |
| the command finishes; the turn ends | unchanged — `step.open` and `step.turn_open` say which it is |
| the seat is prompted, in **any** of its sessions | none, until a command starts. A prompt in one terminal therefore clears the other terminal's step, running or finished |
| the step's session ends: `/clear`, exit, or the reporter's silence close after 90 minutes | none |
| the harness is killed with no `session.end`, and a new one is started and prompted | none. Until that prompt the dead session's step stands, with `turn_open` still true while the reporter's flusher keeps the seat's receipts coming — until its 90-minute silence close — and the seat reads `working` on the same evidence |
| a session is resumed under its old id | none, until it runs a command: then that call, with `turn_open` true once its prompt folds |
| the seat goes offline | kept, with `open` and `turn_open` false: quiescence stamps the session's end one millisecond after the newest event applied to a session, a `tool.start` is not applied to its session, and so a command started after the prompt is newer than that end. A desk that is offline draws no character, so it shows once the seat is live again |
| the seat returns, in the same session | the same step, until its next command, which is the new one. `turn_open` is false until a tool runs or a prompt arrives, whichever is first ([§ 4.6.1](#461-the-turn-has-no-timer-of-its-own)) |

A command that was running when the seat went offline was closed there, so on the seat's return it reads as
finished until the next command starts.

**`step.asked` is not *a person is being asked now*.** It is *the open request names this call*. Approving a
request fires no hook, so the request stays open until one of
[§ 4.4](#44-activity-states-every-entry-and-exit-edge)'s exits, for an approved command usually the
`attention.resolved` its reporter sends when the command has finished and every other agent that could have been
asking has moved on, and `asked` stays true over a command that was approved and is running. The seat reads `blocked` for that whole
time. A request that names no call, or another call, leaves it false.

**The read is bounded by the newest prompt, and only in this form.** The recompute runs on every fold of a seat
and for every seat on every sweeper pass, and a seat's history is the whole retention window. The newest
prompt is read first and **bound as a value**, which makes it the lower bound of an
`ix_step (seat_ref, opened_at)` range that also supplies the order, so the read touches only the calls since
that prompt. With the prompt as a subquery inside the statement, the same index is named and the same order is
read, and every call the seat has is walked whenever none qualifies.

---

## 5. Server-side predicates and their controls

A peer install ran **30 days dark** because a predicate stopped discriminating and nothing noticed:
`CLAUDE_CODE_CHILD_SESSION` began being set on top-level seats, a seat-detection guard pinned to
"always suppress", two consumers went silent, and "wrong" and "working" looked identical from outside
for a month ([D1 § 3.4](EVENT-SCHEMA.md#34-why-identity-never-comes-from-the-environment), which
records it as
*"Measured in this fleet, 2026-08-23"* and is the only in-repo source for it). D1 answers it on the
reporter. This section answers it on the server, because the
same failure is available here: a staleness predicate that can only say `live`, an idle predicate that
can only say `no`.

**Three binding rules for this plane:**

1. **No predicate gates on an undocumented environment marker** — not the harness's, and not the
   server's own. Every input to every predicate in this document is either a stored column or a
   constant declared in [§ 12](#12-every-number-and-where-it-comes-from). A predicate that would need
   `getenv()` is a defect.
2. **Every predicate reports both branch counts** into `seat_predicates` ([§ 6.4](#64-ddl)), on every
   evaluation, and the sweeper alarms when one branch goes constant against its stated criterion.
   A rebuild's replay records again the two the fold evaluates, `turn_clean` and `call_closed_by_wire` ([§ 6.6](#66-rebuild-from-the-log)).
3. **Every predicate names the control that proves it can produce both answers**, and that control is a
   test, not a paragraph ([AT-D2-13](#at-d2-13-every-predicate-can-answer-both-ways)).

| Predicate | Branches | Evaluated | Alarm criterion | The control that proves it discriminates |
|---|---|---|---|---|
| `seat_live` | `now − last_receipt_at ≤ 300 s` / `>` | per sweep pass, per seat — ~5,760/seat/day | **constant-`false` across ≥ 5,760 evaluations in a rolling 7 days**, per seat — a seat that has not been live in a seat-day of passes. Stored and evaluated as a **run** (below). Constant-**`true`** is deliberately **not** a criterion: a fleet in which no seat is ever stale for a week is the good outcome, and an alarm that fires on the healthy case is worse than no alarm, because it is the one that gets trained away. The `true`/`false` discrimination of this predicate is proved by test ([AT-D2-13](#at-d2-13-every-predicate-can-answer-both-ways)), not by production constancy | a fixture seat whose last receipt is back-dated past 300 s must flip the branch in the next pass; a fixture seat receiving normally must not |
| `activity_recent` | `now − last_activity_received_at ≤ 900 s` / `>` | per sweep pass, per seat | **constant across ≥ 5,760 evaluations in a rolling 7 days**, in **either** direction, stored and evaluated as a **run** (below) — and unlike `seat_live` above, both directions are right here. Constant-`true` means a seat has done something in the activity set every 15 minutes for a week without a single quiet quarter-hour, which no real desk does and a receipt-fed activity column does exactly; constant-`false` means a week with no activity at all on a seat that is still reporting. Neither is the healthy case, so neither alarm fires on one | the heartbeat-only fixture of [AT-D2-4](#at-d2-4-a-heartbeat-only-seat-never-looks-busy) drives `false` while `seat_live` stays `true`; a working fixture drives `true`. **If these two predicates ever move together, activity is being written from receipt** — that is the discriminating pair, and it is the mechanised form of [§ 3](#3-delivery-is-not-activity) |
| `turn_clean` | a `turn.end` satisfied [§ 4.3](#43-the-derivation-function) rule 4's turn-side conditions — `end_reason == "stop_hook"`, `aborted_call_ids == []` and `background_tasks_open == 0` / it did not | per `turn.end` — ~200–600/seat/day ([D1 § 6.0](EVENT-SCHEMA.md#60-conventions-and-how-harness-payloads-are-read)) | **0 % or 100 % across ≥ 200 evaluations in a rolling 24 h** — 0 % and 100 % **are** constancy, so this is the same **run** rule as the two rows above at a different `(n, window)` (below). The 100 % end is kept deliberately, against `seat_live`'s rule, and the asymmetry has a reason: 200 consecutive clean turns is a *plausible* healthy day, so this criterion can fire on a good seat — but the thing it would be missing if it did not is the false-idle defect itself, D1's headline failure arriving through a derivation that has stopped seeing aborts. A criterion that can cry wolf on the one defect both documents exist to prevent is the trade this document takes, and it is recorded here rather than left as an inconsistency with the row above | AT-D2-2's `/clear` fixture drives `false`; AT-D2-1's ordinary turn drives `true`. Constant-`true` means the abort path is not reaching the derivation — the false-idle defect returning; constant-`false` means idle has become unreachable, which is what a wrongly-scoped reap looked like in D1's own review |
| `call_closed_by_wire` | a call closed by a `tool.end` / by a server orphan or quiescence | per call close — ~1,000–3,000/seat/day | **≥ 5 % server-closed across ≥ 1,000 in 24 h** is the alarm direction here (not constancy): server closes should be rare. ⚠ **Evaluated over the last COMPLETED 24 h window, not a rolling one** — a *tumbling* window, and the cost of that is stated below rather than absorbed | drive a fixture with the reap disabled → the share jumps; the healthy fixture keeps it near zero. This is the server-side twin of D1's `late_completion` signal |
| `ingest_receiving` | any batch received fleet-wide in the last 300 s / none | per sweep pass, fleet-wide | **constant-`false` for 2 consecutive passes** alarms | stop the ingest → `false` within 300 s; a single live seat → `true`. This is the predicate that separates "every seat died" from "our pipe is broken", and without it a fleet-wide ingest outage renders as 40 independently-stale desks |
| `fold_current` | `fold_lag_ms ≤ 60,000` / `>`, with `fold_lag_ms` **computed** from the cursor and head columns per [§ 2.3](#23-a-frozen-fold-is-the-dangerous-degradation), never read from a stored lag | per sweep pass, per seat | **constant-`false` for 2 consecutive passes** alarms | pause the fold daemon → `false` within one pass; resume → `true`. This control is only reachable because the sweeper and the fold are different processes and the lag's basis is a **timestamp two processes write** ([§ 2.3](#23-a-frozen-fold-is-the-dangerous-degradation): the ingest seeds `fold_cursor_received_at` when a batch finds the seat caught up, the fold advances it), not a number the fold maintains — a stored lag the fold wrote would freeze with it |

**`attention_resolved_by_wire` is retired (card#9527).** Its branches were *resolved by an
`attention.resolved`* / *by the server ceiling*, and the ceiling is gone
([§ 4.4](#44-activity-states-every-entry-and-exit-edge)): with no server resolution left to weigh against
the wire's, the predicate could only answer `true`, which is the decoration rule 3 above forbids. It is
not retargeted at the seat-activity exit, because that exit fires when a session starts on a seat with a
request open — a restart after a kill, or a second terminal — so its false branch would count ordinary
use and say nothing about lost resolutions. A lost resolution shows on the floor itself, as a desk that
stays `blocked` until its session ends or a session starts, dated by `blocked_since`. Its stored rows
are deleted by the migration that retires it, because [§ 8.2.3](#823-the-seat-detail-response)'s drill-down
publishes every `seat_predicates` row and would otherwise publish a check that no longer exists.

**How § 6.4 carries these criteria, and why it had to change (card#7833).** Every criterion above is
stated over a *window*, and until this change [§ 6.4](#64-ddl)'s `seat_predicates` carried only
cumulative branch counts and two last-seen timestamps — from which **no windowed count is derivable**.
The gap is not a preference, and it is provable in one pair of histories: 250 clean turns inside one
day (criterion **met**) and 249 clean turns spread over a month plus one an hour ago (criterion **not
met**) produce a **byte-identical row** — `true_count` 250, `false_count` 0, `last_true_at` an hour ago,
`last_false_at` null. No function of that tuple separates them. An earlier build approximated it and
the approximation **over-fired** three reachable ways, which by this section's own trade *inverts* the
feature rather than degrading it; the interim after that made four of the then-seven answer
`cannot_evaluate`, which was honest and inert. The operator's ruling was to **extend the store, not
restate the criteria** — restating `call_closed_by_wire`'s share as a run would not weaken it, it would
**delete** it, and it is the one criterion here that is a health signal rather than a discrimination
meta-monitor. `seat_predicates` therefore carries two more pieces of evidence, and each criterion above
is read from exactly one of them:

- **A run** — `run_length` and `run_started_at`. *Constant across ≥ N evaluations inside a window W* is
  exactly *an unbroken same-branch run of ≥ N evaluations that began no more than W ago*, so
  `seat_live`, `activity_recent` and `turn_clean` are **one rule** at three settings of
  `(direction, n, window)`, and `ingest_receiving` and `fold_current` are the same rule with **no**
  window — "2 consecutive passes" is a run of 2. The run's **branch** is not stored: it is derived from
  `last_true_at` / `last_false_at`, which already carry it. **The verdict is decided when the
  evaluation is recorded and latched in `alarm_since`**, never recomputed cold: a run that crosses N
  *inside* W and then keeps going outgrows W while still being constant, and a cold recomputation would
  withdraw an alarm whose subject had not changed. Exactly one event withdraws it — the run breaking.
  ⚠ **The residue, in the under-firing direction:** the window is measured from the run's *start*, so a
  run that began before W and only reached N afterwards does not fire. Closing that needs the timestamp
  of the (`run_length` − N + 1)-th evaluation, i.e. a per-evaluation bucket table, which this design
  refuses — it would put a second row-write on the fold's per-event path ([§ 6.5](#65-the-fold): **one
  transaction per pass, per seat**) for a predicate two different processes already write, where the
  columns above add none. It is unreachable at a steady evaluation rate, which is the property the
  paragraph below requires of every threshold anyway.
- **A tumbling window** — `window_start` / `window_true` / `window_false` and the last completed
  window's `prev_start` / `prev_true` / `prev_false`. `call_closed_by_wire` is the only criterion whose
  evidence is a windowed **count** rather than a run, and it is evaluated **exactly** over the last
  completed 24 h window. ⚠ **The accepted cost, recorded because it is a real trade and not an
  implementation detail:** the window is *tumbling*, not rolling, so the alarm can only arrive **at a
  window roll** — worst-case detection of a reap outage stretches by up to one window — and a burst of
  server closes that **straddles** a boundary can leave both halves under the 1,000 floor and alarm on
  neither. Both failures are under-firing, which is the direction this section's own trade prefers.

**On the thresholds.** They are chosen the way D1 chooses its own and carry the same obligation: each
criterion is reachable by its predicate's own evaluation rate — the rule D1 states as "a threshold above
a predicate's own rate is an alarm that can never fire". The per-sweep predicates run 5,760 times a
seat-day, so a 7-day window at 5,760 evaluations is roughly one seat-day of evidence; `turn_clean` runs
200–600 times a day, so its window is 24 h at 200. **All of them are provisional**: the implementer
records per-predicate evaluation counts through the first week of live running and the operator
re-picks every number from that data. What review must not change is that each predicate has a criterion
its own volume can reach, that it fires visibly, and that it has been **seen to fire**.

---

## 6. The store

### 6.1 Deployment posture

**MariaDB, at the version floor the table below pins, on the application's own host or on a host of
its own** (`docs/PLAN.md` D-15 and its 2026-09-09 and 2026-09-14 amendments; the operator's decision,
and the reason [§ 2.2](#22-fail-posture-per-path) has a row for the store being unreachable at all).
The two placements differ in one requirement, the transport's, and the Transport row states both.
Production's store is local: operator ruling, 2026-09-14, *"database is local; there is no SSL support
nor is it needed when mysql is on localhost"*. The version floor is not decorative — the requirements below are load-bearing:

| Requirement | Value | Why it is required, and its state |
|---|---|---|
| Engine / version | **MariaDB ≥ 11.8.6** | `SELECT … FOR UPDATE SKIP LOCKED` for the fold's seat claim ([§ 6.5](#65-the-fold)) — MariaDB 10.6.0; `ALGORITHM=INSTANT` column adds on `events` ([§ 6.9](#69-migrations-on-a-live-events-table)) — MariaDB 10.3.2/10.4 by operation, and with no MySQL-style 64-row-version ceiling before a rebuild; `DATETIME(3)`; and `JSON` **as a type name only** — on MariaDB it is an alias for `LONGTEXT` with an automatic `CHECK (json_valid(…))` and not a binary type, which is sufficient here **only because nothing queries into `data`** (below, and [§ 6.3](#63-conventions)). **DOCS-CITED** (MariaDB Knowledge Base), **verified at provisioning** — the deploy host is not built yet |
| Storage engine | InnoDB, `ROW_FORMAT=DYNAMIC` | transactions; the fold's cursor advance and its projections are one transaction |
| Character set | `utf8mb4` / `utf8mb4_unicode_ci` (the value's one home is `server/config/database.php`); **all identifier columns `ascii_bin`** | descriptors are arbitrary valid UTF-8 ([D1 § 7.3](EVENT-SCHEMA.md#73-redaction-rules-applied-in-this-order) rule 13 guarantees validity); ULIDs, slugs and session ids are ASCII, and an `ascii_bin` key is 1 byte per character and compares exactly. ⭐ **`ascii_bin` is the correctness guard, not the default collation**: `utf8mb4_unicode_ci` is case-INSENSITIVE, and two ULIDs differing only in case must not compare equal in `uq_dedup`. `utf8mb4_0900_ai_ci` — what this row named before the repin — is **not a native MariaDB collation**; it is accepted as an alias onto the UCA-1400 family from 11.4.5, and MariaDB's own ticket cautions the resulting ordering is not guaranteed byte-identical to MySQL's, so the name is not used here at all |
| Session time zone | **`SET time_zone = '+00:00'`** on every connection | every `DATETIME` in this schema is UTC. A `DATETIME` is *not* converted by MariaDB, but a `TIMESTAMP` is — and while every column this plane defines is `DATETIME(3)` ([§ 6.3](#63-conventions)), the auth tables and `failed_jobs` keep `TIMESTAMP` columns (`git grep -nE "timestamp\(|timestamps\(" -- server/database/migrations` lists them), which this setting is what makes read and write UTC whatever the store host's zone. Set by `server/config/database.php`'s `timezone` key, which Laravel's connector issues on every connect. [AT-D2-14](#at-d2-14-the-store-is-pinned-and-the-pin-bites) asserts the connection's resolved time zone |
| Transport | **A store on another host: TLS required**, certificate verified, no fallback to plaintext. **A store on the application's host** — reached over its Unix socket (`DB_SOCKET`, or `localhost`, which pdo_mysql connects to the socket) or over loopback TCP (`127.0.0.1`, `::1`): **TLS not required** | **On another host** the credential and every descriptor cross a network. Loosening verification "because it is our own network" is the constraint-weakening fix D1 refuses for the reporter's TLS, and it ships to production the same way. Fail **closed**: no TLS, no connection, `503`. **On the same host** no network is crossed, which is the whole of what TLS was required against: operator ruling, 2026-09-14, *"database is local; there is no SSL support nor is it needed when mysql is on localhost"* (`docs/PLAN.md` D-15's 2026-09-14 amendment). `bin/deploy.sh` A5 holds the line from `server/.env`: it refuses an unset `MYSQL_ATTR_SSL_CA` unless `DB_SOCKET` names a socket or the connection's effective host — `DB_URL`'s when it names one, else `DB_HOST`, else the config's `127.0.0.1` — is a loopback name. It decides from `server/.env` alone: within that file a `DB_URL` it does not follow counts as another host, and a key written in a form it does not read exactly as Laravel does (an `export` prefix, whitespace around `=`, a `$` outside single quotes, an inline comment, a second definition) is refused by name. It reads the whole file before any key, and refuses one Laravel's own parser does not read as the lines it is written in — a `"` value its line does not close swallows the lines below it, and one line the parser rejects fails the whole file — naming the line's number and never its text. Its verdicts are on the value the app RECEIVES: a `MYSQL_ATTR_SSL_CA` Laravel resolves to a value PHP treats as false counts as unset, because `server/config/database.php` wraps the option in `array_filter`, which drops it, and that line is a connection with no CA (`bin/deploy.sh`'s `env_app_falsy` states which values those are). A variable set in the process environment, such as a PHP-FPM pool's `env[DB_HOST]`, takes precedence in Laravel and is outside what A5 reads. A CA set for a same-host store is not refused, and A5 warns about it: pdo_mysql then requires TLS over the socket as well, so a store that offers none refuses every connection — measured 2026-09-14 with PHP 8.5.4's pdo_mysql against the sandbox host's MariaDB and a non-existent account: over the socket, and with `host=localhost` (which connected to the socket), the connection reached authentication without a CA and failed with `[2002] Cannot connect to MySQL using SSL` with one set. Loopback TCP with a CA set was not exercised |
| Connections | request path: one per request (PHP-FPM), no persistent connections; daemons: one long-lived connection each, with reconnect-on-`gone away` and capped backoff | a persistent pool under FPM keeps `wait_timeout` sessions alive across unrelated requests and makes the time-zone and session-variable posture per-worker rather than per-request |
| Query budget | the fleet snapshot is **one query**; the fold's per-batch work is **one transaction** | sized for a store on another host, where every round trip crosses the network; on the application's host the same budget holds with room to spare. An N+1 over 50 seats is 50 round trips on the dashboard's critical path |
| Application clock | **one clock across every app host that writes or purges `feed_outbox`** — one host, or hosts synchronized to well inside [§ 6.7](#67-retention-and-purge)'s 60 s outbox retention | [§ 6.7](#67-retention-and-purge)'s purge compares a writer's `created_at` with the purging process's `now()`, so a writer whose clock runs behind by the retention or more has its rows purged before an open stream reads them. **Delivery itself does not depend on a clock**: [§ 8.3](#83-the-websocket-delta-feed)'s reads go by `id`, and the order of ids is a row lock's. **NOT VERIFIED, and not establishable from this repository**: nothing here pins an app-host count or a clock-synchronization discipline, and nothing counts the loss when it is false |

**The repin, and what was checked before it was made.** Operator ruling, 2026-09-09 (card#7523,
`docs/PLAN.md` D-15's amendment): the engine moves from **MySQL ≥ 8.0.12** to **MariaDB**, at
the floor the table's engine row above pins. Every requirement in that table was re-argued
against MariaDB rather than carried across, and the known divergences between the two engines
were each checked against **this** repo:

- **`JSON` is an alias for `LONGTEXT` plus an automatic `CHECK (json_valid(…))`, not a binary type**,
  and the `->` / `->>` arrow operators do not exist before MariaDB 13.1. This schema uses **no
  SQL-side JSON at all** — every JSON column is written whole, read whole and decoded in PHP
  ([§ 6.3](#63-conventions)) — so neither the representation nor the missing operators is reachable
  from any query this design specifies. ⚠ **What is NOT established is performance.** Quantified
  whole-column JSON read/write against a `LONGTEXT`-backed `JSON` versus MySQL's binary `JSON` is
  **UNSOURCED**: neither vendor isolates that access pattern and no benchmark has been run here, so
  this document claims **no parity in either direction**. It needs a measurement, not a citation, and
  the closure is the same act as every other row's — measured at provisioning against the real store.
  The same caveat applies to the `data` bytes in [§ 6.8](#68-sizing)'s row-cost model, which was
  built on a binary-`JSON` assumption and is re-measured there anyway.
- **Laravel's `mariadb` driver emits a native `uuid` column where `mysql` emits `char(36)`.** This
  repo declares no `uuid` and no `ulid` column in any migration — its ULIDs are `CHAR(26) ascii_bin`
  ([§ 6.3](#63-conventions)) — so that divergence has nothing in this schema to act on. Stated
  narrowly on purpose: what was checked is the absence of those columns, not a general claim
  that the two drivers emit identical DDL.
- **MariaDB has no functional / expression indexes.** This schema declares none, and
  [§ 13](#13-decisions-taken-revisable-at-review) row 13 had already rejected indexing into `data` on
  grounds that do not depend on the feature existing.
- **`utf8mb4_0900_*` is not native to MariaDB** — see the character-set row above. The pinned
  floor accepts the name as an alias, but the name is not used, and the property this schema
  depends on is `ascii_bin`.

**Unchanged by the repin**, stated so a reader does not re-check them: `ON DUPLICATE KEY UPDATE`,
single-table `DELETE … ORDER BY … LIMIT`, native `ENUM`, `ROW_FORMAT=DYNAMIC`, `DATETIME(3)` with
`+00:00` session semantics, and InnoDB deadlock detection with the same error 1213 and the same
victim heuristic.

### 6.2 Database names, pinned and published

**The origin.** In 2026-08 three tenants' test suites collided on one shared host — one seat's
suite was reading and writing a Redis database another seat's suite calls `FLUSHDB` on before every
test. The findings this section acts on, each measured by the fleet seats that hit the collision:

1. An unforced `<env>` pin in `phpunit.xml` **does** beat `.env` (Laravel's Dotenv repository is
   immutable and PHPUnit writes first). What defeats it is a variable already **exported** into the
   environment.
2. **`force="true"` alone is not enough**: PHPUnit's `force` writes `putenv()` and `$_ENV` and never
   `$_SERVER`, and Laravel's `env()` reads `$_SERVER` first. Measured with a control:
   `force="true"` under an exported `REDIS_DB=9` left `config()` resolving `9`. **The fix is the pair —
   `<env name=… force="true">` *and* a matching `<server name=…>`.**
3. `DB_URL` / `REDIS_URL` go through `ConfigurationUrlParser` and the URL's path **replaces** the pinned
   database, so a correctly pinned `DB_DATABASE` can still be ignored. Both must be pinned to the empty
   string.
4. **Do not force a variable a CI matrix exports to select a backend** — a bridge repo's MariaDB matrix
   would have silently re-run both legs on SQLite: green, testing nothing. *(This repo no longer
   selects a backend at all: MariaDB is the only engine and SQLite is not a supported configuration —
   `docs/PLAN.md` D-15's 2026-09-13 amendment, card#9328. The finding still decides how
   `DB_CONNECTION` is declared; see the guard bullets below.)*
5. The guard must assert the **resolved** value (`config()`), not the declared one, because all three
   mechanisms above leave the declaration looking correct. ⚠ **For mechanism 3, `config()` is not the
   whole resolved value** — measured here on card#9328; the guard below also reads the connection.

**Mezzanine's values, claimed and published here.** Mezzanine's production store is local to the production
host (D-15's 2026-09-14 amendment), but its **sandbox** instance (D-13) runs wherever its agent runs, and that
may be a shared box — so the pinning is adopted from birth, before it costs anything.

| Environment | Database | Redis `REDIS_DB` / `REDIS_CACHE_DB` | Set by |
|---|---|---|---|
| **production** | **`mezzanine`** | **11 / 10** | `.env` on the prod host, never in the repo |
| **sandbox** | **`mezzanine_sandbox`** | **11 / 10** (distinct host) | `.env` on the sandbox host |
| **test** | **`mezzanine_test`** | **11 / 10** | `phpunit.xml`, pinned, paired, forced |

Redis 11 and 10 are chosen against the values other fleet seats have claimed — 14/15 and 13/12
(kanban-solo), 15/14 and 2/3 (sola) — and against the defaults every unpinned seat gets (`0` and `1`).
**11, 10 and the three database names above are hereby claimed for Mezzanine**; a future seat reading
this document has them.

The `phpunit.xml` shape this obliges, stated exactly because "pin your test database" is what everyone
believed they had already done:

```xml
<!-- every isolation-critical pin is TWO entries, adjacent, and they must agree -->
<env    name="DB_DATABASE"    value="mezzanine_test" force="true"/>
<server name="DB_DATABASE"    value="mezzanine_test"/>
<env    name="DB_URL"         value="" force="true"/>
<server name="DB_URL"         value=""/>
<env    name="REDIS_DB"       value="11" force="true"/>
<server name="REDIS_DB"       value="11"/>
<env    name="REDIS_CACHE_DB" value="10" force="true"/>
<server name="REDIS_CACHE_DB" value="10"/>
<env    name="REDIS_URL"      value="" force="true"/>
<server name="REDIS_URL"      value=""/>
```

⛔ **Editing the block above edits the pins.** `Tests\Feature\DatabasePinTest` reads it and compares it
to `server/phpunit.xml`, key by key and value by value; the guard bullet below that opens *"And THIS
SECTION'S OWN BLOCK is checked against the file it owns"* says how, and what each key's other cover is.

**And the pin is guarded, not trusted** ([AT-D2-14](#at-d2-14-the-store-is-pinned-and-the-pin-bites)):

- A test-suite bootstrap guard (`Tests\TestCase::createApplication()`) **aborts the run** before the
  first migration unless the resolved store is the pinned one. Aborting, not skipping: a suite that
  cannot prove its isolation must not run at all. It resolves the store by **two reads, and neither is
  redundant**:
  - **`config()` for each pinned key** — `database.default` must be `mysql`,
    `database.connections.mysql.database` must be `mezzanine_test`, and the two Redis databases must be
    11 and 10. This read catches findings 1 and 2 (an export beating an unforced `<env>`, a `force`
    that never reaches `$_SERVER`) and an exported `DB_CONNECTION` naming any other connection.
    `database.default` is pinned because the suite writes through it: every migration and query goes
    through the DEFAULT connection, so the database pin alone proves only that the `mysql` connection
    points at `mezzanine_test`, not that the suite uses that connection.
  - **The database name the default connection itself resolves**, `DB::connection()->getDatabaseName()`
    — this catches finding 3, which the `config()` read cannot. Laravel applies a `DB_URL`'s path only
    when it BUILDS the connection, so `config('database.connections.mysql.database')` keeps reporting
    `mezzanine_test` while the connection points elsewhere. Measured on card#9328: with the `DB_URL`
    pin removed from `phpunit.xml` and a `DB_URL` exported, the `config()` read passed. The connection's
    PDO is lazy, so this read opens no connection.
    ⚠ **It compares the database NAME, and no other component of the URL** — stated because the
    bullet above reads as total. `ConfigurationUrlParser::getPrimaryOptions()` also replaces the
    driver, host, port, username and password. Measured on card#9803 with a `DB_URL` of
    `mysql://127.0.0.1:3399/mezzanine_test` pinned in `phpunit.xml`: every `config()` pin passed,
    this read passed, and the run went on to open a connection to that host and port — the suite
    would have rebuilt a `mezzanine_test` on a server nobody chose had one been listening. What
    closes that for the DECLARED value is the doc↔file bullet below; the resolved case is open and
    belongs with the Redis form of the connection read.
  - ⚠ **`REDIS_URL` has no connection-level read.** Laravel's `RedisManager` also applies the URL only
    when it resolves a connection, so a `REDIS_URL` path is invisible to the `config()` read, just as
    `DB_URL`'s was. Nothing refuses it, and today nothing reaches it: the suite runs cache, session and
    queue on `array` / `array` / `sync` (`server/phpunit.xml`), and no test uses Redis. The first test
    that opens a Redis connection owes the Redis form of the connection read.
- A second test asserts the `phpunit.xml` file itself: every pinned key has both an `<env force="true">`
  and a `<server>`, and the two agree. That catches the silent-divergence mode where one line of the
  pair is edited.
- **That test's own population is asserted too, and is not a hand-written list it is trusted to keep
  current** (card#9742, taking the shape kanban-solo offered after hitting it in their copy of the same
  guard). It iterates a constant, so without this leg it reported on whatever subset that
  constant happened to name: a pin added to `phpunit.xml` and not to the constant was never
  visited, and the suite stayed green while the NEWEST pin — the one most likely to be wrong — was the
  one it could silently omit. The key set read from the file must therefore equal the guarded set
  **exactly, in both directions**: a key the file pins and the test does not name reds as `UNGUARDED`,
  and a key the test names and the file no longer pins reds as `GUARDED BUT ABSENT`. A key claimed by
  EITHER half — a forced `<env>` or a `<server>` — is in the file's set, because a half-written pin is
  the divergence the pairing test above exists to catch and must be judged rather than fall out of the
  set. The unforced `<env>` entries (`DB_CONNECTION` and the defaults above it) claim nothing and are
  not pins.
- **And THIS SECTION'S OWN BLOCK is checked against the file it owns** (card#9803). The block above is
  a verbatim copy of `phpunit.xml`'s pins, this section declares itself their owner, and until
  card#9803 nothing compared the two — so the owning copy could drift from the implementing one in
  either direction, silently. The block STAYS rather than being replaced by a pointer at the file:
  this document is published to the fleet and most of its readers have no `server/phpunit.xml` to
  follow a pointer into, which is the case where a restatement is guarded instead of deleted. The
  harm is the CORRECTION rather than the disagreement: a seat that
  finds the file disagreeing with the section that owns the values edits the FILE, which is an edit
  to the pins deciding which database `RefreshDatabase` rebuilds destructively and which Redis index
  a flush reaches. `DatabasePinTest` now reads the block above through the same reader it reads
  `phpunit.xml` with — one implementation of *what a pin is*, because a second one in a check about
  two copies disagreeing is the same defect a layer further out — and reds naming the key and
  printing what each copy declares.
  **The population is the pin set itself, not a list anyone maintains:** the key sets are read from
  the two files and compared, and then, over `phpunit.xml`'s own set read at run time, each pin's
  `<env>` value, its `force` and its `<server>` value are compared — so a pin added to the file is
  compared on the run that adds it, with no second decision to remember. `force` is in there
  because finding 1 above makes it as load-bearing as the value: a block whose `force="true"` has
  been dropped isolates nothing once copied into the file. Naming a subset here instead would be an
  unguarded restatement of a list, which is the defect this bullet is about.
  ⚠ **What the check is WORTH differs by key, and card#9803 established it key by key.** For
  `REDIS_URL` it is the only thing there is: the value is asserted nowhere else, for the reason the
  bullet above gives. For `DB_URL` it is the only thing behind every component but the database
  name, which is all the connection read compares. For `DB_DATABASE`, `REDIS_DB` and
  `REDIS_CACHE_DB` it is not the only guard, and which red you get depends on which copy moved: a
  drift in THIS DOCUMENT reaches this check and nothing else, one step before a seat copies it into
  the file, while a drift in the FILE moves a resolved value and so aborts the run at the bootstrap
  guard before this check runs at all. The check is the better report of the two — it prints what
  each copy declares and leaves which one drifted to the reader — where the abort blames an
  exported variable that in this sequence is not the cause, which is why that refusal now names
  this one beside it.
- `DB_CONNECTION` is declared **`mysql`** and is **not** forced, deliberately, and `phpunit.xml`
  comments the omission as load-bearing. **There is one engine.** SQLite is not a supported
  configuration anywhere this application runs, so nothing selects a backend any more
  (`docs/PLAN.md` D-15's 2026-09-13 amendment, card#9328; it retired the SQLite suite and CI lane this
  bullet used to describe). The omission survives for finding 4's reason, pointed the other way:
  forcing `mysql` would silently turn an exported `DB_CONNECTION=<anything else>` into a green run on
  `mysql`, a run that reports something other than what its caller asked for. Unforced, the export
  wins and the guard's `database.default` read aborts the run by name. `DatabasePinTest` also asserts
  the **declared** value is `mysql` and unforced, because an environment that exports
  `DB_CONNECTION=mysql` beats the declaration, so a flip of the declaration would be invisible to the
  resolved guard there. Every other pin in the table above is forced + paired and therefore
  **defeats** an export: an environment may name the connection, the guard refuses any but `mysql`,
  and nothing exported gets to choose the isolation.
- The proof is **deleting one half of a pair**, not a hostile export and not a clean run (corrected
  2026-08-25, card#7334 — this bullet said the opposite). Under an intact pin
  `REDIS_DB=9 DB_DATABASE=mezzanine php artisan test` **passes, and must**: the `<server>` twin beats
  the export, so the resolved value never moves and the guard has nothing to refuse. To watch the guard
  refuse, delete the `<server>` half of one pin under an export of that key — that is the only lever
  that moves the resolved value. For the `DB_URL` pin, the connection read refuses that lever, and the
  `config()` read does not. A guard watched failing under a lever that cannot move it is not
  watched failing at all. See [AT-D2-14](#at-d2-14-the-store-is-pinned-and-the-pin-bites).

**Production migrations** additionally require `--force` (Laravel's own production confirmation) and
`APP_ENV=production` — and `migrate:fresh`, `db:wipe` and `migrate:refresh` are **removed from the
production console kernel entirely**, not merely gated. A command that can destroy the store and is
guarded by a flag is one typo from being run; a command that does not exist there cannot be.

### 6.3 Conventions

| Convention | Value | Reason |
|---|---|---|
| Surrogate keys | `installs.id SMALLINT UNSIGNED`, `seats.id INT UNSIGNED`; every hot table carries `seat_ref` | a natural key on `events` would be `install_id` (≤ 32 B) + `seat_id` (≤ 48 B) on every row and in every index — ~76 B against 4 |
| ULIDs | `CHAR(26) CHARACTER SET ascii COLLATE ascii_bin` | 26 bytes, exact comparison, legible in a query, and lexicographically ordered by mint time. `BINARY(16)` would save 10 B/row and make every diagnostic query require a conversion function; at 18,356 events/seat/day that saving is ~0.2 MB/seat/day against permanent illegibility |
| Timestamps | `DATETIME(3)`, UTC, never `TIMESTAMP`, for every column this plane defines | millisecond precision matches `rfc3339_ms` on the wire; `TIMESTAMP` converts by session time zone. The auth tables and `failed_jobs` keep their `TIMESTAMP` columns, and [§ 6.1](#61-deployment-posture)'s session time zone is what makes those UTC |
| Enums | MariaDB `ENUM` where the column's **writer can only produce members the schema declares** — a D1 value set coerced at the ingest, or a closed set this plane mints and its own fold, sweeper or console writes (`unknown_reason`, `seat_state_transitions.cause`, `feed_tokens.scope`, `authored_revisions.kind` …); `VARCHAR` + application validation where an unknown member is **data to record** rather than a bug to reject — the open sets D1 rule 7 says must be coerced-and-counted. ⚠ Until card#9208's reversal this row said *closed sets D1 owns* and its Reason cell closed with *which is every enum this schema stores* — false of the schema it sat beside: re-derived by `tools/design/verify-fleet-state.py`'s G1, which prints how many ENUM members this document mints on every run, roughly a quarter of them are D2's own and always were. The criterion is restated rather than the list of exceptions, because the list would be most of the schema | an `ENUM` rejects an unknown member at the storage layer, which is wrong for a value D1's rule 7 says must be coerced-and-counted, and right for a value only this plane's own code can write — an unknown member there is a bug, and a migration per member is the price of the storage layer refusing it. G1 holds the second half honest: every member this document mints must be produced by a rule it states |
| `data` | `JSON NOT NULL`, opaque | the fold projects every field the state model reads into a typed column. Nothing queries into `data` on **any** path — not just not on a hot one — and after the MariaDB repin that is load-bearing rather than incidental: MariaDB's `JSON` is an alias for `LONGTEXT` + `CHECK (json_valid(…))` and has no arrow operators before 13.1 ([§ 6.1](#61-deployment-posture)). Every JSON column is written whole, read whole and decoded in PHP; the column is kept for the drill-down, for replay and for forensics |
| String lengths | `VARCHAR(n)` where `n` is D1's **byte** bound | MariaDB counts `VARCHAR` in *characters*, so a `VARCHAR(200)` `utf8mb4` column holds any 200-**byte** descriptor with room to spare. The column is deliberately never the binding constraint — D1's cap is |
| Nullability | a column is `NULL` only where D1's field table says the wire value is nullable, or where the fact genuinely does not exist yet | a nullable column that "means zero" is a read-time fallback, which is a defect to trace to its write site |
| Wire integers | every integer column the fold writes is `UNSIGNED`, and the fold reads a wire integer through **one** range rule applied after the encoding is resolved: a JSON number and its string spelling are the same value, and a value outside `0 … PHP_INT_MAX` is `NULL` and never a raise | [D1 § 12.1](EVENT-SCHEMA.md#121-validation-order) step 10 does not type-check per-kind `data` fields, so the fold is the first plane that reads them and a reporter bug can put any scalar on any of them. Two encoding-specific tests are two rules free to disagree — and the disagreement is invisible, because it takes a reporter that writes the field the other way. `NULL` and not a raise because every one of these columns is nullable and [§ 6.5](#65-the-fold)'s poison-event rule would otherwise quarantine a whole event over one out-of-range field |

### 6.4 DDL

Sketches, not migrations: they state every column, its type, its nullability and its indexes, which is
what an implementer needs. Names are final; a builder may reorder columns and add nothing.

```sql
CREATE TABLE installs (                     -- the ROOM (card#9267; created in the console since card#13117)
  id            SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  install_id    VARCHAR(32)  CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  display_name  VARCHAR(64)  NULL,
  created_at    DATETIME(3)  NOT NULL,
  retired_at    DATETIME(3)  NULL,
  UNIQUE KEY uq_install (install_id)
) ENGINE=InnoDB;

CREATE TABLE seats (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  install_ref   SMALLINT UNSIGNED NULL,     -- the seat's ROOM; NULL = in no room (card#13117): a seat
                                            -- is issued in none and the console places it
  seat_id       VARCHAR(48)  CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  live_seat_id  VARCHAR(48)  CHARACTER SET ascii COLLATE ascii_bin
                AS (IF(retired_at IS NULL, seat_id, NULL)) STORED,
                                            -- card#13117: the key's spelling of "a live seat's id";
                                            -- a retired row carries NULL, which a unique key admits
                                            -- any number of. STORED, as `coord_hooks.active_key`:
                                            -- a VIRTUAL column makes MariaDB refuse every later
                                            -- `ADD COLUMN … ALGORITHM=INSTANT` on the table
  species       VARCHAR(16)  CHARACTER SET ascii COLLATE ascii_bin NOT NULL,  -- the CHARACTER (§ 6.13)
  species_drawn_at DATETIME(3) NULL,        -- set by the card#12443 migration only (§ 6.13)
  board_user_id INT UNSIGNED NULL,          -- § 4.9 tier 1's join. Two writers since card#12447:
                                            -- § 2.1's seat→board-user command (a PIN) and the board
                                            -- poll's link pass (a declaration the board confirmed);
                                            -- never inferred from a name. NULL = not a tier-1
                                            -- candidate, and retirement puts it back there (§ 4.10)
  board_user_source ENUM('operator','declared','refused') NULL,
                                            -- card#12447: WHO wrote board_user_id; NULL exactly when
                                            -- board_user_id is NULL and no refusal stands (below)
  created_at    DATETIME(3)  NOT NULL,
  retired_at    DATETIME(3)  NULL,          -- operator act only; never set by a timeout. Its
                                            -- one writer is named in § 2.1 / § 4.10
  retired_by    VARCHAR(64)  NULL,
  retired_reason VARCHAR(255) NULL,
  UNIQUE KEY uq_live_seat (live_seat_id),  -- card#13117: at most one LIVE seat per seat_id, site-wide
  UNIQUE KEY uq_seat_board_user (board_user_id),
  KEY ix_seat_install (install_ref),
  CONSTRAINT fk_seat_install FOREIGN KEY (install_ref) REFERENCES installs (id)
) ENGINE=InnoDB;
-- ⭐ A SEAT IS KNOWN BY ITS `seat_id` ALONE (card#13117). `uq_seat (install_ref, seat_id)` — uniqueness
-- per install — is gone, replaced by the LIVE-only `uq_live_seat`: a `UNIQUE (seat_id)` over every row
-- is false of a store that held one id retired under two installs, which the per-install namespace let
-- through, and renaming those rows would back-edit a retirement record. That a retired id is never
-- issued again is `SeatTokens::issue()`'s rule, under the species mutex
-- (`plan-13117-seat-identity.md § 3.1`). Every read of a seat's room goes through one primitive,
-- `App\Read\SeatIdentity`, which LEFT-joins `installs` and names a seat in no room `unassigned`.
-- A seat row is created at seat-token issue time (CLI or console; D1 § 3.3), in no room, which is why the row can exist
-- before any event arrives: a provisioned-but-silent seat renders `offline`/`no_data_yet`
-- rather than being invisible. The token rows themselves live in the ingest's own table
-- (card #7338, D1 § 3.3) and are never read by anything in this document.
-- `species` (card#12443) is the seat's CHARACTER, which creature it is: allocated ONCE, in the
-- transaction that creates the seat, by § 6.13's rules, backfilled for every row that predates it,
-- and kept for life. A key of the generator's species list, never an ENUM (the list grows by
-- appending, FLOOR.md § 10.4, and a stored key outlives a DDL); 16 is the parser's bound as much as
-- the column's (§ 6.13). Freed by `retired_at` through the read filter: nothing writes it at
-- retirement (§ 4.10).
-- `species_drawn_at` is set, to the migration's own instant, on exactly the rows the migration wrote
-- TODAY'S DRAW for (rows already retired when it ran), which the console labels so (§ 6.13's
-- migration paragraph); NULL on every row the rules allocated, at creation or by the migration's two
-- passes. Written with `species`, by the migration alone, never after.

CREATE TABLE intern_species (                 -- card#13258 (built, S1): the intern's CHARACTER (§ 6.13's card#13258 paragraph)
  seat_ref      INT UNSIGNED NOT NULL,
  call_id       CHAR(26) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,   -- the dispatch call
  species       VARCHAR(16)  CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  allocated_at  DATETIME(3) NOT NULL,         -- server clock, the fold transaction that allocated
  PRIMARY KEY (seat_ref, call_id),
  KEY ix_allocated (allocated_at)             -- the purge's range scan (§ 6.7)
) ENGINE=InnoDB;
-- A DURABLE INPUT, not a projection (§ 6.6): `mezzanine:rebuild`'s `reset()` deletes the seat's `calls` and
-- does NOT touch this table, so a replay finds the species the live fold allocated and the intern's body does
-- not move at a rebuild — which is why the species is NOT a column on `calls`. Written ONCE per dispatch call,
-- by the fold's find-or-allocate at the moment the call becomes an OPEN DISPATCH; never rewritten; read by
-- `SeatFacts::openSubagents()` through a LEFT JOIN on the primary key. The invariant `an open dispatch row has an
-- intern_species row` is held by the three fold sites and by `InternSpecies::seed()`, which the fold worker runs
-- once at its startup, not by a constraint; a miss is `null` on the wire and FLOOR.md § 9 F14 on the floor. The
-- insert is `ON DUPLICATE KEY UPDATE call_id = call_id` — never `INSERT IGNORE`, which downgrades strict-mode errors;
-- under `innodb_snapshot_isolation` a writer meeting a row committed after its snapshot gets `1020` whatever the
-- insert's shape, and the one pair that can meet (that seed and a rebuild) is § 6.13's card#13258 paragraph.
-- Freed for re-allocation by the call's `closed_at` through the read filter (nothing is written here then); purged
-- on `allocated_at` against the event retention boundary (§ 6.7), an ordinary `Purge::PLAN` row declared in
-- `orderColumns()` too (§ 6.7's row bounds how closely that tracks the events that can replay its call). The
-- migration backfills a row for EVERY dispatch call then in `calls` — a closed one its key's first species that is
-- not its seat's, since a rebuild, or the helper's next command, that reopens a sweeper-closed call draws it — so a replay finds and does not
-- allocate.

CREATE TABLE species_allocation_lock (
  id            TINYINT UNSIGNED NOT NULL PRIMARY KEY
) ENGINE=InnoDB;
-- The allocation MUTEX (§ 6.13, card#12443): one row, `id = 1`, seeded by the migration that adds
-- `seats.species`, locked FOR UPDATE as the first statement of every allocation that runs in a transaction of
-- its own — `issue()`, that migration's backfill, and `InternSpecies::seed()` (card#13258: the `intern_species`
-- migration's backfill and the fold worker's startup) are its only lockers. The fold's own intern allocation takes
-- it NOT (§ 6.13's card#13258 paragraph says why).

CREATE TABLE seat_board_task (
  seat_ref        INT UNSIGNED NOT NULL PRIMARY KEY,
  card_id         INT UNSIGNED NULL,        -- NULL means the board ANSWERED and this seat has no
                                            -- assigned card -- a positive fact, not an absence
  board_id        SMALLINT UNSIGNED NULL,   -- which configured board answered; NULL exactly when
                                            -- card_id is
  title           VARCHAR(120) NULL,        -- the card name, truncated at the POLLER to 120 BYTES
                                            -- by D1 § 7.4's procedure -- the same procedure and the
                                            -- same bound seat_state.task_title's own value is held
                                            -- to, so the two cannot disagree. § 8.2.1 states that
                                            -- bound in BYTES; VARCHAR(120) counts CHARACTERS in
                                            -- MariaDB, and a 120-byte UTF-8 string is at most 120
                                            -- of them, so this column can never be the thing that
                                            -- truncates -- which is the point: a silent truncation
                                            -- at the store would put a different title in the
                                            -- input than the one the merge renders. NULL with
                                            -- card_id
  card_updated_at DATETIME(3) NULL,         -- the board row's own updated_at: the tie-break key,
                                            -- stored so the choice is auditable. NEVER the
                                            -- freshness basis
  observed_at     DATETIME(3) NOT NULL,     -- server clock at the START of the poll that wrote
                                            -- this row. § 4.9's 30-minute bound is measured from
                                            -- it, and it becomes task.as_of
  CONSTRAINT fk_sbt_seat FOREIGN KEY (seat_ref) REFERENCES seats (id)
) ENGINE=InnoDB;
-- An INPUT, not a projection: its writer is § 2.1's board poll and § 6.6's rebuild does NOT reset
-- it, for the same reason it does not reset `seats.retired_at`. § 6.6 states that reason as the
-- rule the fold is held to and names this table in it, so the comparison is a citation rather than
-- an analogy. That is what makes a board-sourced task title reproducible by a replay with no new
-- event kind and no AT-D2-10 exclusion; the argument is `BOARD-TASK.md § 2`.
-- Two acts delete a row, both of them operator acts and both in their own transaction: any write of
-- `seats.board_user_id` (§ 2.1's seat→board-user command, setting or clearing), and the seat's
-- retirement (§ 4.10). Nothing else, and no purge (§ 6.7).

CREATE TABLE batches (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  seat_ref      INT UNSIGNED NOT NULL,
  batch_id      CHAR(26) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  seq_epoch     CHAR(26) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  sent_at       DATETIME(3) NOT NULL,          -- seat clock
  received_at   DATETIME(3) NOT NULL,          -- server clock
  clock_skew_ms BIGINT       NOT NULL,         -- request arrival - sent_at (D1 § 10.1); received_at
                                               -- is stamped later, under the seat lock (§ 6.5)
  event_count   SMALLINT UNSIGNED NOT NULL,
  accepted      SMALLINT UNSIGNED NOT NULL,
  duplicates    SMALLINT UNSIGNED NOT NULL,
  ignored_unknown_kinds SMALLINT UNSIGNED NOT NULL,
  coerced_enum_values   SMALLINT UNSIGNED NOT NULL,
  response_status SMALLINT UNSIGNED NOT NULL,
  reporter_version  VARCHAR(24) CHARACTER SET ascii NULL,  -- NULL only where the value sent was
                                               -- off this ASCII column's format: stored NULL and
                                               -- counted `format_refused.<field>`, the batch accepted
                                               -- (D18 at the envelope, card#11572)
  reporter_platform ENUM('linux','win32','darwin','other') NOT NULL,
  runtime_version   VARCHAR(24) CHARACTER SET ascii NULL,  -- as reporter_version
  KEY ix_batch_id (seat_ref, batch_id, received_at),   -- NOT unique: see below
  KEY ix_batch_recv (seat_ref, received_at),
  KEY ix_purge      (received_at)                       -- the purge's range scan (§ 6.7)
) ENGINE=InnoDB;
-- D1 § 10.4's 24 h batch-id memory is enforced by COMPARING received_at, never by deleting the
-- row: a policy expressed as a deletion is indistinguishable from data loss. Rows are retained
-- for the same 14 days as events so that a repeat batch_id outside the window is still
-- diagnosable, and answered as a fresh batch (per-event dedup is the correctness mechanism).
-- ix_batch_id is deliberately NOT UNIQUE, and that is the whole point of the two sentences
-- above: a unique key on (seat_ref, batch_id) would reject the second row for the full 14 days
-- of retention, so "answered as a fresh batch" would raise instead of answering. Uniqueness was
-- never the mechanism -- D1 § 10.4 calls the batch-id memory "an optimisation, not the
-- correctness mechanism", and events.uq_dedup is what actually makes a replay free. The lookup
-- is "the newest row for this (seat_ref, batch_id) whose received_at is within 24 h", which the
-- index above serves directly.

CREATE TABLE events (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,  -- assignment order; see § 6.5
  seat_ref      INT UNSIGNED NOT NULL,
  event_id      CHAR(26) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  batch_ref     BIGINT UNSIGNED NOT NULL,
  schema_version SMALLINT UNSIGNED NOT NULL,  -- stored exactly as received; the server never
                                              -- writes or rewrites it (D1 decision 19)
  kind          VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  event_time    DATETIME(3) NOT NULL,        -- seat clock, stored verbatim, never rewritten
  received_at   DATETIME(3) NOT NULL,        -- server clock
  seq_epoch     CHAR(26) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  seq           BIGINT UNSIGNED NOT NULL,
  session_id    VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL,  -- null on heartbeats
  oversize      TINYINT(1) NOT NULL DEFAULT 0,
  data          JSON NOT NULL,               -- the producer's own document, object/array spelling
                                             -- included: `{}` is stored as `{}` and never as `[]`
                                             -- (card#9295). The ingest decodes the body with PHP's
                                             -- associative mode OFF for exactly this reason — with
                                             -- it on, `{}` and `[]` are one value, which both
                                             -- refused a `data` D1 § 6.0 permits and would have
                                             -- rewritten the survivors' spelling on the way in.
  UNIQUE KEY uq_dedup (seat_ref, event_id),                 -- D2-MUST #3
  KEY ix_seat_seq  (seat_ref, seq_epoch, seq),              -- ordering, replay, collision detection
  KEY ix_seat_recv (seat_ref, received_at),                 -- timeline, staleness
  KEY ix_fold      (seat_ref, id),                          -- the fold's cursor scan
  KEY ix_purge     (received_at)                            -- the purge's range scan (§ 6.7): it has no seat_ref
) ENGINE=InnoDB;
-- NOT PARTITIONED, deliberately: MariaDB requires every unique key to contain every partitioning
-- column (DOCS-CITED, MariaDB Knowledge Base on partitioning limitations;
-- verified at provisioning with the version floor of § 6.1), so a RANGE partition on received_at would force uq_dedup to become
-- (seat_ref, event_id, received_at) -- under which the same event re-sent on a later day no
-- longer conflicts, and D2-MUST #3's dedup silently stops working. Cheap partition drops are
-- not worth buying with the guarantee they would break; purge runs as bounded DELETEs instead
-- (§ 6.7).

CREATE TABLE sessions (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  seat_ref      INT UNSIGNED NOT NULL,
  session_id    VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  started_at    DATETIME(3) NULL,            -- event_time of the NEWEST session.start, `compact` excepted (§ 6.5);
                                             -- null if none was seen
  started_received_at DATETIME(3) NULL,
  start_source  ENUM('startup','resume','clear','compact','fork','unknown') NULL,
  project_label VARCHAR(48)  NULL,
  harness_label VARCHAR(32) CHARACTER SET ascii NULL,
  previous_session_id VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ended_at      DATETIME(3) NULL,
  end_reason    ENUM('clear','resume','logout','prompt_input_exit','other','inferred_silence') NULL,
  closed_by     ENUM('wire','server_offline') NULL,
  reopened      INT UNSIGNED NOT NULL DEFAULT 0,       -- D1 § 12.7 session_reopened
  turn_open     TINYINT(1) NOT NULL DEFAULT 0,
  turn_started_at DATETIME(3) NULL,
  turn_prompt_chars INT UNSIGNED NULL,
  console_url   VARCHAR(95) CHARACTER SET ascii COLLATE ascii_bin NULL,
                                    -- card#9416, an amendment to this sketch: D1 § 6.3's link to the
                                    -- session's console on claude.ai, as of the session's NEWEST
                                    -- turn.start (an older one delivered late never replaces it;
                                    -- a newer one carrying null clears it). The fold stores only a
                                    -- value matching D1 § 6.3's pattern; any other value is
                                    -- stored NULL and counts `format_refused.console_url` (§ 7.2). ⛔ Published to an OPERATOR
                                    -- only, on § 8.2.3's `detail` — never on the seat object, so
                                    -- never on the snapshot or a delta
  turn_close_source ENUM('wire','session_close','server_offline') NULL,
  last_turn_end_reason ENUM('stop_hook','api_error','session_cleared','session_ended',
                            'server_session_close') NULL,   -- the last is SERVER-side (§ 4.6.1)
  last_turn_ended_at   DATETIME(3) NULL,
  last_turn_aborted_count SMALLINT UNSIGNED NULL,
  last_turn_tool_calls    SMALLINT UNSIGNED NULL,
  last_turn_failed_calls  SMALLINT UNSIGNED NULL,
  last_turn_background_tasks_open SMALLINT UNSIGNED NULL,
                                    -- The FOURTH component of § 4.3's `L`, and the one card #7337
                                    -- added to the derivation without adding here (card #7339).
                                    -- Rule 4 -- the only rule in this document that can produce
                                    -- `idle` -- tests it, and a `session.end` CLEARS it while the
                                    -- end reason and aborted count survive their session (§ 4.4).
                                    -- That asymmetry is why it has to be a projected column: an
                                    -- immutable `events` row cannot be cleared, and § 6.3 forbids
                                    -- reading a state-model field out of `data` on a hot path.
  stalled_since DATETIME(3) NULL,
  stalled_cleared_by ENUM('turn_start','session_end','left_live') NULL,
                                    -- one member per exit of § 4.4's `stalled` block, which has
                                    -- THREE.  A fourth, 'server_offline', was declared for § 4.6's
                                    -- offline quiescence and deleted: the third exit fires at
                                    -- `stale` OR `offline`, so quiescence can never be the clearer.
  api_error_type ENUM('rate_limit','overloaded','server_error','authentication_failed',
                      'billing_error','invalid_request','model_not_found','max_output_tokens',
                      'oauth_org_not_allowed','account_on_hold','unknown','unrecognised') NULL,
  compaction_open_since DATETIME(3) NULL,
  applied_event_time DATETIME(3) NOT NULL,   -- the LWW comparator, § 6.5
  applied_seq_epoch  CHAR(26) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  applied_seq        BIGINT UNSIGNED NOT NULL,
  updated_at    DATETIME(3) NOT NULL,
  UNIQUE KEY uq_session (seat_ref, session_id),
  KEY ix_session_open (seat_ref, ended_at),
  KEY ix_purge (ended_at)                               -- the purge's range scan (§ 6.7)
) ENGINE=InnoDB;

CREATE TABLE calls (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  seat_ref      INT UNSIGNED NOT NULL,
  session_ref   BIGINT UNSIGNED NULL,
  call_id       CHAR(26) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  tool_name     VARCHAR(64) CHARACTER SET ascii NOT NULL,
  descriptor    VARCHAR(200) NULL,           -- sanitized at the reporter (D1 § 7); never re-sanitized here
  descriptor_truncated TINYINT(1) NOT NULL DEFAULT 0,
  purpose       VARCHAR(120) NULL,           -- D1 § 6.5: what the command is for; sanitized at the reporter
  agent_scope   ENUM('main','subagent') NULL,          -- label only, never gated on
  parent_call_id CHAR(26) CHARACTER SET ascii COLLATE ascii_bin NULL,
  is_dispatch   TINYINT(1) NOT NULL DEFAULT 0,
  title         VARCHAR(120) NULL,           -- from subagent.spawn, joined on call_id
  subagent_type VARCHAR(32) CHARACTER SET ascii NULL,
  activity_state ENUM('working','idle') NOT NULL DEFAULT 'working', -- card#12451: the intern's own, from subagent.activity
  activity_event_time DATETIME(3) NULL,      -- ┐ activity_state's OWN last-writer-wins triple (§ 6.5); null = no
  activity_seq_epoch CHAR(26) CHARACTER SET ascii COLLATE ascii_bin NULL, -- │ activity event yet
  activity_seq  BIGINT UNSIGNED NULL,         -- ┘
  harness_call_ref VARCHAR(64) CHARACTER SET ascii NULL,
  synthesized   TINYINT(1) NOT NULL DEFAULT 0,          -- D1 § 6.6
  opened_at     DATETIME(3) NULL,            -- event_time
  opened_received_at DATETIME(3) NULL,       -- server clock; the orphan timer's basis
  orphan_due_at DATETIME(3) NULL,            -- materialized by the fold: +15 min, or +60 min if is_dispatch,
                                             -- renewed by its helper's tool.starts (§ 6.5); moved forward by the
                                             -- sweeper while the seat waits for a person, and set again when a
                                             -- request is first resolved, for a helper § 4.6 keeps
  closed_at     DATETIME(3) NULL,            -- event_time of the close, or the server's close time
  closed_received_at DATETIME(3) NULL,
  outcome       ENUM('completed','failed','aborted') NULL,
  abort_reason  ENUM('session_cleared','session_ended','turn_boundary','api_error','interrupted',
                     'reporter_restart','orphan_timeout','seat_offline','session_close') NULL,
  close_source  ENUM('post_tool_use','post_tool_use_failure','reap_session_boundary',
                     'reap_turn_boundary','reap_reporter_restart','subagent_stop_hook',
                     'server_orphan','server_offline','server_session_close') NOT NULL DEFAULT 'post_tool_use',
  match_kind    ENUM('harness_ref','sole_open','lifo_tool_name','agent_id','tombstone_ref',
                     'synthesized','reap') NULL,
  duration_ms   BIGINT UNSIGNED NULL,
  duration_source ENUM('harness','index','none') NULL,
  late_completed TINYINT(1) NOT NULL DEFAULT 0,         -- D1 § 12.5 override applied
  applied_event_time DATETIME(3) NOT NULL,
  applied_seq_epoch  CHAR(26) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  applied_seq        BIGINT UNSIGNED NOT NULL,
  UNIQUE KEY uq_call (seat_ref, call_id),
  KEY ix_open   (seat_ref, closed_at),                  -- "WHERE seat_ref=? AND closed_at IS NULL"
  KEY ix_orphan (closed_at, orphan_due_at),             -- the sweeper's range scan
  KEY ix_recent (seat_ref, opened_received_at),         -- drill-down timeline
  KEY ix_step   (seat_ref, opened_at),                  -- § 4.11: the calls since the newest prompt, newest first
  KEY ix_dispatch_closed (is_dispatch, closed_received_at)  -- the stats job: helpers still open, or closed since
) ENGINE=InnoDB;
-- SIX members of these two columns are SERVER-side vocabulary and never appear on the wire, and
-- they are enumerated rather than described because this comment is the only statement in this
-- document of which members may cross the wire, and an implementer validating D1's closed enums
-- at the ingest needs a list rather than a pattern:
--   abort_reason  adds  orphan_timeout, seat_offline, session_close   (D1's set: session_cleared,
--                       session_ended, turn_boundary, api_error, interrupted, reporter_restart)
--   close_source  adds  server_orphan, server_offline, server_session_close  (D1's set ends at
--                       subagent_stop_hook)
-- Three of the six begin with `server_`; three do not, which is why the count is stated and the
-- members are named. They are in the same columns as D1's wire values deliberately: one column
-- answers "how did this call end" for every call, and close_source says whether a seat said so or
-- the server inferred it. D1's enums are unchanged and unextended -- nothing here is ever emitted.

CREATE TABLE attention_requests (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  seat_ref      INT UNSIGNED NOT NULL,
  session_ref   BIGINT UNSIGNED NULL,
  request_id    CHAR(26) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  source        ENUM('permission_request_hook','notification_hook') NOT NULL,
  notification_kind ENUM('permission_required','input_awaited','elicitation') NOT NULL,
  call_id       CHAR(26) CHARACTER SET ascii COLLATE ascii_bin NULL,
  opened_at     DATETIME(3) NOT NULL,        -- event_time
  opened_received_at DATETIME(3) NOT NULL,
  resolved_at   DATETIME(3) NULL,
  resolution    ENUM('granted','denied','human_input','session_ended','timeout',
                     'server_ceiling','seat_left_live','seat_activity') NULL,
  resolution_source ENUM('permission_denied_hook','call_close','user_prompt_submit','session_end',
                         'timeout','server_ceiling','server_left_live',
                         'server_seat_activity') NULL,
  waited_ms     BIGINT UNSIGNED NULL,
  applied_event_time DATETIME(3) NOT NULL,
  applied_seq_epoch  CHAR(26) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  applied_seq        BIGINT UNSIGNED NOT NULL,
  UNIQUE KEY uq_request (seat_ref, request_id),
  KEY ix_open    (seat_ref, resolved_at),
  KEY ix_purge   (resolved_at)                  -- the purge's range scan (§ 6.7)
) ENGINE=InnoDB;
-- notification_kind has THREE members and no `other`. D1 § 6.12 deletes the fourth as
-- structurally unreachable; a render branch for it would be a branch nobody can ever reach.
-- THREE members of resolution and THREE of resolution_source are SERVER-side vocabulary and never
-- appear on the wire, enumerated for the same reason the calls block enumerates its six:
--   resolution        adds  server_ceiling, seat_left_live, seat_activity
--   resolution_source adds  server_ceiling, server_left_live, server_seat_activity
-- Only the third pair has a writer: § 4.4's seat-activity exit. The first two are HISTORY
-- (card#9527): § 4.4's 60-minute server ceiling and § 4.5's leaving-live resolution wrote them until
-- the operator's ruling of 2026-09-14 removed both, and they stay declared because rows written
-- before then carry them until § 6.7's purge takes those rows -- narrowing an ENUM under such a row
-- is MariaDB's silent '' coercion. There is no ceiling_at and no ix_ceiling for the same reason
-- there is no ceiling: card#9527's migration dropped both, and ix_purge is the purge's index now.
-- 'seat_offline' / 'server_offline' were a fourth pair, written by § 4.6's offline quiescence, and
-- are deleted: no path ever reached them, and since card#9527 neither sweeper job resolves a request.
-- ('server_offline' survives on calls.close_source and sessions.closed_by, which quiescence DOES
--  write -- a 60-min dispatch call is still open at 900 s.)
-- D1's sets (§ 6.13) are granted | denied | human_input | session_ended | timeout, and
-- permission_denied_hook | call_close | user_prompt_submit | session_end | timeout.

CREATE TABLE seat_state (
  seat_ref      INT UNSIGNED NOT NULL PRIMARY KEY,
  state_version BIGINT UNSIGNED NOT NULL DEFAULT 0,   -- feed ordering key; +1 per change to a
                                                      -- VERSION-BEARING field of the § 8.2.1 wire
                                                      -- object -- that object less the ten
                                                      -- delivery/derivation bookkeeping members
                                                      -- § 6.5 names, without which a heartbeat and
                                                      -- every fold pass would mint a delta
  render_state  ENUM('working','idle','blocked','stalled','unknown',
                     'catching_up','stale','offline','disabled','retired') NOT NULL,
  link_state    ENUM('live','catching_up','stale','offline','disabled') NOT NULL,
  activity_state ENUM('working','idle','blocked','stalled','unknown') NOT NULL,
  unknown_reason ENUM('no_data_yet','turn_aborted_calls','turn_killed_by_clear',
                      'turn_ended_with_session','stalled_session_ended','stalled_left_live',
                      'session_closed_turn_open') NULL,
  current_session_ref BIGINT UNSIGNED NULL,
  current_call_ref    BIGINT UNSIGNED NULL,           -- newest open call = the rendered action
  longest_call_ref    BIGINT UNSIGNED NULL,           -- OLDEST open call = § 8.2.1's
                                                      -- `longest_open_call` (card#12113); a
                                                      -- second ordering of the same open rows,
                                                      -- recomputed where current_call_ref is
  step_call_ref       BIGINT UNSIGNED NULL,           -- § 4.11's step, open or closed; recomputed there too
  open_calls    SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  open_turn     TINYINT(1) NOT NULL DEFAULT 0,
  open_attention_ref BIGINT UNSIGNED NULL,
  idle_since    DATETIME(3) NULL,                     -- § 8.2.1: SERVER clock; the instant the
                                                      -- seat entered `idle` -- the minting event's
                                                      -- received_at, or the sweep pass's instant.
                                                      -- Written on the edge by the recompute that
                                                      -- writes activity_state; NULL on every other
                                                      -- state, so each entry mints a fresh value
  -- ACTIVITY (written only from the § 3.2 activity set)
  last_activity_event_time  DATETIME(3) NULL,
  last_activity_received_at DATETIME(3) NULL,
  last_activity_kind        VARCHAR(32) CHARACTER SET ascii NULL,
  -- DELIVERY (never written into an activity column)
  last_receipt_at           DATETIME(3) NULL,
  last_heartbeat_received_at DATETIME(3) NULL,
  last_event_seq_epoch      CHAR(26) CHARACTER SET ascii COLLATE ascii_bin NULL,
  last_event_seq            BIGINT UNSIGNED NULL,
  last_received_seq_epoch   CHAR(26) CHARACTER SET ascii COLLATE ascii_bin NULL,
                                         -- written by the INGEST (card#12210): the received seq mark
                                         -- D1 § 10.2's gap rule counts `seq_gap` against
  last_received_seq         BIGINT UNSIGNED NULL,  -- the highest seq an accepted batch carried under it
  last_received_seq_at      DATETIME(3) NULL,      -- the receipt that last maintained the mark; the rule
                                         -- trusts the mark only while this equals last_receipt_at
  clock_skew_ms             BIGINT NULL,
  spool_lag_events          INT UNSIGNED NULL,
  oldest_unsent_age_s       INT UNSIGNED NULL,
  enabled                   TINYINT(1) NULL,
  roundtable_agent_name     VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NULL,
                                         -- D1 § 3.1's DECLARED roundtable name (card#12239): the
                                         -- identity this seat posts under on the fleet's cross-install
                                         -- repository, last heartbeat's value, verbatim. NULL on the
                                         -- same three conditions as `protocol_agent_name` below, and
                                         -- on a reporter that predates the field. A REPORTED label,
                                         -- never an identity, exactly as its sibling
  roundtable_agent_name_check ENUM('checked','unchecked','disagreed','undeclared') NULL,
                                         -- D1 § 3.1's four states, verbatim, produced by the same
                                         -- table applied to `cross_project.identity`; this plane adds
                                         -- none. ⛔ Only `checked` resolves a FLEET-scope name to
                                         -- this desk (§ 8.3.3 rule 1's fleet arm, r4 MINOR-6)
  protocol_agent_name       VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NULL,
                                         -- D1 § 3.1's DECLARED protocol agent name, last
                                         -- heartbeat's value, verbatim. NULL = no heartbeat yet; a
                                         -- last heartbeat that carried neither member (e.g. from a
                                         -- reporter that predates D1 § 6.14's fields); or the seat
                                         -- declares none (only that one has a non-NULL check, and
                                         -- last_heartbeat_received_at tells no heartbeat from a
                                         -- heartbeat without the pair).
                                         -- ⛔ It is a REPORTED label, never an identity: the seat
                                         -- row this one hangs off is keyed by (install_ref,
                                         -- seat_id) and nothing here is ever read to find a seat.
                                         -- ascii_bin, like seat_id, so a case difference is a
                                         -- different name rather than a silent match
  protocol_agent_name_check ENUM('checked','unchecked','disagreed','undeclared') NULL,
                                         -- D1 § 3.1's four states, verbatim; this plane adds none
                                         -- and re-derives none. NULL before the first heartbeat,
                                         -- exactly as `enabled` above, AND after a heartbeat that
                                         -- carried neither member (e.g. from a reporter that
                                         -- predates D1 § 6.14's fields). ⛔ Only `checked` and
                                         -- `unchecked` resolve a name to this desk (§ 8.3.3)
  protocol_agent_role       VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NULL,
                                         -- D1 § 3.1's RELAYED ROLE: the coordination roster
                                         -- entry's `role` the declared name selects, last
                                         -- heartbeat's value, verbatim (card#11144). NULL before
                                         -- the first heartbeat, after a heartbeat that omitted it
                                         -- (a reporter that predates it), and whenever the
                                         -- reporter relays none — a check other than `checked`,
                                         -- an entry with no slug-shaped role, or a name matching
                                         -- more than one entry. A label read from another
                                         -- product's file: this plane interprets no role
  board_user_declared       INT UNSIGNED NULL,   -- card#12447: D1 § 3.1's DECLARED board user, last
                                         -- heartbeat's value; a REPORTED claim the link pass checks
  board_fingerprint_declared CHAR(16) CHARACTER SET ascii COLLATE ascii_bin NULL,
                                         -- the heartbeat's board_fingerprint; NULL exactly when the
                                         -- column above is
  reporter_version          VARCHAR(24) CHARACTER SET ascii NULL,
  reporter_platform         ENUM('linux','win32','darwin','other') NULL,
  reporter_uptime_s         BIGINT UNSIGNED NULL,
  harness_label             VARCHAR(32) CHARACTER SET ascii NULL,
  heartbeat_counters        JSON NULL,       -- last heartbeat's counters object, verbatim
  heartbeat_predicates      JSON NULL,       -- last heartbeat's predicates object, verbatim
  selftest_failed           JSON NULL,       -- names whose value was "fail"
  reporter_degraded         JSON NULL,       -- D1's 12-member array, verbatim
  server_badges             JSON NULL,       -- § 7.2
  badge_first_seen          JSON NULL,       -- {badge: rfc3339_ms} for every badge CURRENTLY
                                             -- present; a badge that clears is dropped from the
                                             -- map, so `badges_since` = min(values) and there is
                                             -- one timestamp per badge rather than one for D1's
                                             -- whole 12-member array (§ 8.2.1)
  -- CONTEXT
  context_used_pct   DECIMAL(4,1) NULL,
  context_used_tokens INT UNSIGNED NULL,
  context_total_tokens INT UNSIGNED NULL,
  context_source     ENUM('harness','computed') NULL,
  context_sampled_at DATETIME(3) NULL,
  context_sampled_received_at DATETIME(3) NULL,
  model_label        VARCHAR(48) NULL,
  -- TASK (§ 4.9)
  task_title  VARCHAR(120) NULL,
  task_source ENUM('board_card','todo','telemetry') NULL,   -- tier 2's 'coord_thread' RETIRED; 'todo'
                                                          -- is tier 4 (§ 4.9, card#12447)
  task_ref    VARCHAR(64) NULL,
  task_as_of  DATETIME(3) NULL,
  task_degraded TINYINT(1) NOT NULL DEFAULT 0,   -- a higher tier was dropped past its bound (§ 4.9)
  todo_title      VARCHAR(120) NULL,   -- card#12447: tier 4's ONE slot per seat — the newest
  todo_as_of      DATETIME(3) NULL,    -- todo.progress's title, its received_at, and its
  todo_event_time DATETIME(3) NULL,    -- event_time, which the group's guard compares (§ 6.5)
  -- DERIVATION.  fold_lag_ms is NOT a column: it is computed from the three below (§ 2.3),
  -- because a stored lag has only one writer -- the fold -- and therefore freezes at the last
  -- value the fold wrote when the fold is the thing that died.
  head_event_id          BIGINT UNSIGNED NOT NULL DEFAULT 0,  -- written by the INGEST
  fold_cursor_event_id   BIGINT UNSIGNED NOT NULL DEFAULT 0,  -- written by the FOLD
  fold_cursor_received_at DATETIME(3) NULL,                   -- SEEDED by the ingest from a batch
                                             -- that finds the seat caught up, its first
                                             -- included, and advanced by the FOLD.  Two
                                             -- writers is the point: it is NULL only for
                                             -- a seat that has never received anything, and such a
                                             -- seat has head_event_id = 0, where § 2.3's cursor test
                                             -- already pins the lag to 0.  So `server_now - NULL`
                                             -- is unreachable and fold_lag_ms is total (§ 2.3).
  fold_errors   INT UNSIGNED NOT NULL DEFAULT 0,
  state_computed_at DATETIME(3) NOT NULL,
  updated_at    DATETIME(3) NOT NULL,
  KEY ix_render (render_state),
  KEY ix_cursor (fold_cursor_event_id),
  KEY ix_behind (fold_cursor_received_at)        -- the fold's claim order (§ 6.5)
) ENGINE=InnoDB;

CREATE TABLE seat_state_transitions (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  seat_ref      INT UNSIGNED NOT NULL,
  state_version BIGINT UNSIGNED NOT NULL,
  at            DATETIME(3) NOT NULL,        -- server clock
  from_render_state VARCHAR(16) CHARACTER SET ascii NULL,
  to_render_state   VARCHAR(16) CHARACTER SET ascii NOT NULL,
  cause         ENUM('wire_event','orphan_timeout','staleness_sweep','attention_ceiling',
                     'offline_quiesce','fold_error','rebuild','operator') NOT NULL,
                                             -- attention_ceiling is HISTORY: the retired 60-minute
                                             -- server ceiling's cause (§ 4.4, card#9527), kept for
                                             -- the rows that carry it until § 6.7 purges them
  cause_event_ref BIGINT UNSIGNED NULL,      -- events.id, when cause = wire_event
  detail        JSON NULL,                   -- the facts that changed, for the drill-down
  KEY ix_seat_at (seat_ref, at),
  KEY ix_version (seat_ref, state_version),
  KEY ix_purge   (at)                           -- the purge's range scan (§ 6.7)
) ENGINE=InnoDB;
-- Not a duplicate of `events`: it records WHICH RULE FIRED and what the state became, which the
-- event log does not contain. It is what makes "why did this desk go idle at 14:23" answerable
-- without re-running the fold, and it is what the acceptance tests assert against.

CREATE TABLE helper_returns (                -- card#16148: each time a helper the server let go came back
  seat_ref     INT UNSIGNED NOT NULL,
  call_id      CHAR(26) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,   -- the dispatch call
  left_at      DATETIME(3) NOT NULL,         -- server clock: when the floor dropped the helper
  returned_at  DATETIME(3) NOT NULL,         -- server clock: when the fold put it back
  PRIMARY KEY (seat_ref, call_id, returned_at),
  KEY ix_returned (returned_at)              -- the purge's range scan (§ 6.7)
) ENGINE=InnoDB;
-- A RECORD of what the floor showed, not a projection: written by the fold when it reopens a call (§ 6.5) and
-- read by the stats job alone (`plan-16028-stats.md` § 5.2). The reopened `calls` row no longer says the helper
-- was ever away. `mezzanine:rebuild` keeps it, as it keeps `seat_state_transitions` (§ 6.6), and it is keyed by
-- the wire's `call_id` because a rebuild gives every call a new `id`.

CREATE TABLE seat_counters (
  seat_ref  INT UNSIGNED NOT NULL,
  name      VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  value     BIGINT UNSIGNED NOT NULL DEFAULT 0,
  updated_at DATETIME(3) NOT NULL,
  -- § 7.2's badge window (card#9491): when the counter last rose, on the server clock, and never
  -- moved backwards. For a counter a badge is windowed on it is the RECEIPT of the evidence: the
  -- ingest's write time for the ingest's counters, the event's `received_at` for the fold's. A
  -- rebuild's replay writes neither column (§ 6.6, card#11549). NULL only on a row an older build
  -- inserted after a rollback (§ 6.9 rule 3), which the window reads as no recent rise.
  last_increased_at DATETIME(3) NULL,
  PRIMARY KEY (seat_ref, name)
) ENGINE=InnoDB;

CREATE TABLE global_counters (
  name      VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  value     BIGINT UNSIGNED NOT NULL DEFAULT 0,
  updated_at DATETIME(3) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE seat_predicates (
  seat_ref   INT UNSIGNED NOT NULL,          -- 0 = fleet-wide predicate
  name       VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  true_count  BIGINT UNSIGNED NOT NULL DEFAULT 0,
  false_count BIGINT UNSIGNED NOT NULL DEFAULT 0,
  last_true_at  DATETIME(3) NULL,
  last_false_at DATETIME(3) NULL,
  alarm_since   DATETIME(3) NULL,
  -- § 5's CONSTANCY evidence (card#7833). The run's BRANCH is deliberately absent: it is derived
  -- from the two last_*_at columns above, and a stored copy would be free to disagree with them.
  run_length     BIGINT UNSIGNED NOT NULL DEFAULT 0,
  run_started_at DATETIME(3) NULL,
  -- § 5's SHARE evidence: a TUMBLING window and the last COMPLETED one. Written for
  -- `call_closed_by_wire` alone — the only criterion whose evidence is a windowed COUNT.
  window_start  DATETIME(3) NULL,
  window_true   BIGINT UNSIGNED NOT NULL DEFAULT 0,
  window_false  BIGINT UNSIGNED NOT NULL DEFAULT 0,
  prev_start    DATETIME(3) NULL,
  prev_true     BIGINT UNSIGNED NOT NULL DEFAULT 0,
  prev_false    BIGINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (seat_ref, name)
) ENGINE=InnoDB;
-- seat_ref 0 is a reserved sentinel for the fleet-wide row, NOT a real row in `seats`, and there
-- is deliberately no FK on this table, because the population is "predicates", not "seats".
-- A fleet-wide predicate has no seat and inventing a fake seat row for it would put a
-- non-existent desk on the floor.
-- The eight columns after `alarm_since` are card#7833's, and § 5 states in full what each one
-- carries and why a bucket table was refused. They add NO statement to the write path: the
-- predicate writer already read this row and already rewrote it whole.

CREATE TABLE feed_tokens (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(64) NOT NULL,          -- "bridge autonomy watchdog"
  token_hash  BINARY(32) NOT NULL,           -- SHA-256; the plaintext is never stored (D1 § 3.3)
  prefix      CHAR(12) CHARACTER SET ascii NOT NULL,  -- "mzr_" + first 8 chars, for identification
  scope       ENUM('fleet_read') NOT NULL,
  created_at  DATETIME(3) NOT NULL,
  created_by  VARCHAR(64) NOT NULL,
  expires_at  DATETIME(3) NOT NULL,
  revoked_at  DATETIME(3) NULL,
  last_used_at DATETIME(3) NULL,
  last_used_ip VARBINARY(16) NULL,
  UNIQUE KEY uq_hash (token_hash),
  KEY ix_prefix (prefix)
) ENGINE=InnoDB;

-- ── THE FEED OUTBOX (§ 8.3, card#9287). The one queue between every writer of a feed message and
-- every open stream, and the table § 6.5's per-writer rule enqueues to. TRANSIENT: a row is delivered
-- by every stream that is open when it commits and by nothing else — no stream ever resumes from it
-- (§ 8.5 refuses a replay buffer, and this is not one) — so a row nobody was connected to read is
-- purged unread at § 6.7's retention, and the state it announced reaches that reader at its next
-- snapshot instead. Written as the LAST statement before the writer's COMMIT, and only once the writer
-- holds the COMMIT-ORDER GATE (§ 8.3): the row `feed_outbox_gate` of `plane_state`, the table that also
-- holds § 8.2.4's `sweep_last_run_at` and `stats_last_run_at`, § 6.7's `purge_last_run_at` and
-- `stats_collected_through` (`name` its primary key, `at` its stamp,
-- which nothing reads on the gate's row). A migration inserts the row once and nothing updates it.

CREATE TABLE feed_outbox (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  created_at  DATETIME(3) NOT NULL,             -- stamped by the WRITER at its INSERT, from the application
                                                -- clock § 6.7's purge is computed on — never a
                                                -- store-clock DEFAULT (card#9300): the store is on its
                                                -- own host (§ 6.1). No read of § 8.3's consults it
  t           ENUM('seat.delta','feed.heartbeat','seat.retired','fleet.reload','fleet.health',
                   'coord.thread','coord.round','room.map','building.layout') NOT NULL,
                                                -- § 8.3's message type, outside the body so no filter
                                                -- parses JSON; an ENUM by § 6.3's criterion — only this
                                                -- plane's own code writes it, so a new type is a migration.
                                                -- ⛔ `feed.close` is NOT a member and must not become one:
                                                -- it is minted by ONE handler about ITS OWN stream (§ 8.3),
                                                -- and a row carrying it would be fanned out to every open
                                                -- stream — the loop has no `return` on it — telling every
                                                -- client the server ended a stream that is still running
  install_id  VARCHAR(32) NULL,                 -- the message's ROOM where it has one (seat.*, coord.*,
                                                -- room.map) — `unassigned` for a seat in no room since
                                                -- card#13117; NULL on a fleet-wide message. § 9's filter key
  message     JSON NOT NULL CHECK (LENGTH(message) <= 8192),   -- the § 8.3 envelope, serialized ONCE by
                                                -- the writer; § 8.3's 8 KiB bound, enforced at the write
  KEY ix_created (created_at)                   -- the purge's range scan (§ 6.7); the handler's rows are a PK
                                                -- range
) ENGINE=InnoDB;

-- The long-term record `mezzanine:stats` keeps (§ 2.1). Every column is a sum, so an hour is its twelve
-- buckets added up; a missing row inside the collected range is an agent that was away. What each column
-- counts, and the bound that sizes it, is `plan-16028-stats.md § 4.3`'s.
CREATE TABLE stats_5m (
  bucket_start       DATETIME     NOT NULL,              -- UTC, on a five-minute boundary
  seat_ref           INT UNSIGNED NOT NULL,
  seen_ms            INT UNSIGNED NOT NULL DEFAULT 0,    -- present: any state but stale, offline, disabled, retired
  working_ms         INT UNSIGNED NOT NULL DEFAULT 0,
  idle_ms            INT UNSIGNED NOT NULL DEFAULT 0,
  blocked_ms         INT UNSIGNED NOT NULL DEFAULT 0,
  stalled_ms         INT UNSIGNED NOT NULL DEFAULT 0,
  helper_ms          BIGINT UNSIGNED NOT NULL DEFAULT 0, -- each helper's time, added up
  helpers_started    INT UNSIGNED NOT NULL DEFAULT 0,
  turns              INT UNSIGNED NOT NULL DEFAULT 0,
  turns_errored      INT UNSIGNED NOT NULL DEFAULT 0,
  tool_calls         INT UNSIGNED NOT NULL DEFAULT 0,
  tool_calls_failed  INT UNSIGNED NOT NULL DEFAULT 0,
  asks               INT UNSIGNED NOT NULL DEFAULT 0,
  asks_answered      INT UNSIGNED NOT NULL DEFAULT 0,
  compactions        INT UNSIGNED NOT NULL DEFAULT 0,
  sessions_started   INT UNSIGNED NOT NULL DEFAULT 0,
  late_events        INT UNSIGNED NOT NULL DEFAULT 0,
  ask_wait_ms        BIGINT UNSIGNED NOT NULL DEFAULT 0, -- the agent's own figures, added up
  PRIMARY KEY (bucket_start, seat_ref)                   -- also the purge's range scan (§ 6.7)
) ENGINE=InnoDB;

CREATE TABLE stats_1h LIKE stats_5m;                     -- `bucket_start` on the hour

CREATE TABLE stats_dim_5m (
  bucket_start  DATETIME     NOT NULL,
  seat_ref      INT UNSIGNED NOT NULL,
  dim           VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,   -- error, helper_type, model
  label         VARCHAR(48) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,   -- at most 20 of `model` and 20 of `helper_type` an agent-hour, then `other`
  n             INT UNSIGNED NOT NULL DEFAULT 0,
  ms            BIGINT UNSIGNED NOT NULL DEFAULT 0,      -- helpers' time, added up
  PRIMARY KEY (bucket_start, seat_ref, dim, label)
) ENGINE=InnoDB;

CREATE TABLE stats_dim_1h LIKE stats_dim_5m;

CREATE TABLE stats_coverage_5m (
  bucket_start  DATETIME     NOT NULL PRIMARY KEY,       -- one row a bucket for the fleet; no row = not collected
  collected_ms  INT UNSIGNED NOT NULL
) ENGINE=InnoDB;

CREATE TABLE stats_gaps (                                -- what `mezzanine:stats --skip-to` gave up on
  from_at  DATETIME    NOT NULL PRIMARY KEY,
  to_at    DATETIME    NOT NULL,
  reason   VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL
) ENGINE=InnoDB;

-- ── THE COORDINATION STORE (§ 6.12, card#12239). Written by ONE process — the coordination receipt
-- request (§ 2.1) — and read by the purge (§ 6.7). The fold never reads it and a rebuild never touches
-- it: a delivery is not a seat event (D1 § 18.9), so no row here carries a `seat_ref`; D1 § 18.8's raw
-- body is stored NOWHERE (D1 § 18.10); and since the operator's 2026-10-23 ruling that the floor holds
-- no coordination state, no thread, post or membership is stored either — the digest is the only
-- trace a delivery leaves (§ 6.12).

CREATE TABLE coord_hooks (
  id            SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  hook_id       CHAR(26)     CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
                                            -- `mzh_` + 22 base64url chars: the PUBLIC selector in the
                                            -- route's path (D1 § 18.8). Never a secret, never evidence
  scope         ENUM('room','fleet') NOT NULL,
                                            -- set by the operator at issue (COORD-STORE.md § 3.1):
                                            -- `room` names one room below (`install` until card#13117,
                                            -- migrated in place); `fleet` names none —
                                            -- the cross-install repository whose threads span rooms.
                                            -- An ENUM by § 6.3: the issue command is the only writer
                                            -- and produces exactly these two
  install_ref   SMALLINT UNSIGNED NULL,     -- NULL iff `scope` = 'fleet'; the objects then carry
                                            -- `install_id: null` (D1 § 18.6)
  active_key    TINYINT UNSIGNED AS (IF(revoked_at IS NULL, 1, NULL)) STORED,
                                            -- the key's spelling of "unrevoked": a revoked binding keeps
                                            -- its row for the digests that reference it and must not
                                            -- block re-issuing the same repository (r3 MINOR-4) — a
                                            -- unique index admits any number of NULLs, so revoked rows
                                            -- never collide. ⚠ Built as this, not the design's first
                                            -- `IF(…, 0, id)`: MariaDB refuses a generated column that
                                            -- reads an AUTO_INCREMENT column (ERROR 1901, card#12239)
  repository    VARCHAR(140) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
                                            -- `<owner>/<repo>`, the binding D1 § 18.8 step 6 holds the
                                            -- payload's claim against
  shared_identity BOOLEAN    NOT NULL,      -- D1 § 18.3.1's install-facts input — its one PROVISIONED
                                            -- member since card#12239 r5: the roster is specified and
                                            -- not provisioned, because the `all` expansion it served is
                                            -- not derived (D1 § 18.7)
  created_at    DATETIME(3)  NOT NULL,
  created_by    VARCHAR(64)  NOT NULL,
  revoked_at    DATETIME(3)  NULL,          -- a revoked binding has no secret: D1 § 18.8 step 3 refuses.
                                            -- No last_delivery_at: nothing reads one, and it would be a
                                            -- per-binding activity record of another fleet (r2 MAJOR-4)
  UNIQUE KEY uq_hook (hook_id),
  UNIQUE KEY uq_binding (repository, active_key),  -- ONE unrevoked binding per repository, whatever its
                                                   -- scope (r4 MINOR-2): two scopes on one repository
                                                   -- would be two messages on the server and one bird
                                                   -- on the client, decided by arrival order
  CONSTRAINT fk_hook_install FOREIGN KEY (install_ref) REFERENCES installs (id)
) ENGINE=InnoDB;

CREATE TABLE coord_hook_secrets (
  id            SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  hook_ref      SMALLINT UNSIGNED NOT NULL,
  secret_ciphertext VARBINARY(512) NOT NULL,
                                            -- the HMAC key, encrypted under the application key: a key
                                            -- that must be RECOVERED to verify a signature cannot be
                                            -- hashed like `ingest_tokens.token_hash` (COORD-STORE.md
                                            -- § 10 Q4 is the operator's say on this choice)
  prefix        CHAR(8)      CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
                                            -- the operator's handle for `coord-hook:revoke --secret=`
  created_at    DATETIME(3)  NOT NULL,
  revoked_at    DATETIME(3)  NULL,          -- rotation: issue the new, re-key the hook on GitHub's
                                            -- side, revoke the old — D1 § 3.3's order, with overlap;
                                            -- verification tries every unrevoked secret of the binding
  KEY ix_hook (hook_ref, revoked_at),
  CONSTRAINT fk_secret_hook FOREIGN KEY (hook_ref) REFERENCES coord_hooks (id)
) ENGINE=InnoDB;

CREATE TABLE coord_deliveries (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  hook_ref      SMALLINT UNSIGNED NOT NULL,
  digest        CHAR(64)     CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
                                            -- SHA-256 of the SIGNED body: D1 § 18.8 step 7's
                                            -- idempotency key. Committed only WITH a derivation
                                            -- (steps 7 and 9 together); an ignored delivery leaves no
                                            -- row (step 8); a failed one leaves none (§ 2.2)
  received_at   DATETIME(3)  NOT NULL,      -- the receipt clock; the retention column (§ 6.7). The
                                            -- ONLY other column: no event, no action, no delivery
                                            -- GUID (r2 MAJOR-4) — a row says "this signed body was
                                            -- derived at this time" and nothing about what it was
  UNIQUE KEY uq_digest (hook_ref, digest),      -- per BINDING, not global: one body delivered to two
                                                -- bindings of one repository (an install's and the
                                                -- fleet's) is two deliveries (r3 MINOR-4)
  KEY ix_received (received_at),
  CONSTRAINT fk_delivery_hook FOREIGN KEY (hook_ref) REFERENCES coord_hooks (id)
) ENGINE=InnoDB;

-- ── THE AUTHORED BUILDING STORE (§ 6.11) — card#9208's reversal, 2026-09-12. Three tables the fold
-- never reads and a rebuild never touches: an operator writes them in the admin console, § 8.7
-- serves them. `floors` shipped with card#9085 and is sketched here because it gained a reader;
-- `map_version` is the one column this amendment adds to it.

CREATE TABLE floors (
  id            SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  install_id    VARCHAR(32)  CHARACTER SET ascii COLLATE ascii_bin NOT NULL,  -- the ROOM (card#9267).
                                            -- Deliberately no FK to `installs`: a room may be
                                            -- authored before its first seat ever reports
  map           MEDIUMTEXT   NOT NULL,      -- the Tiled JSON document, byte for byte as authored
  map_version   INT UNSIGNED NOT NULL,      -- = authored_revisions.revision of the row this IS.
                                            -- The migration adding it seeds revision 1 per
                                            -- existing row from that row's own map/updated_by/
                                            -- updated_at, so no row exists without a revision
  updated_by    VARCHAR(255) NOT NULL,      -- users.email of the last author
  created_at    DATETIME(3)  NOT NULL,      -- when this room was FIRST authored
  updated_at    DATETIME(3)  NOT NULL,
  UNIQUE KEY uq_floor (install_id)
) ENGINE=InnoDB;

CREATE TABLE building_layout (
  id             TINYINT UNSIGNED NOT NULL PRIMARY KEY,  -- always 1: the building has one layout
  document       MEDIUMTEXT   NOT NULL,     -- FLOOR.md § 4.6's document as JSON text, validated
                                            -- at the write by App\Building\BuildingLayout;
                                            -- the same column type as the revision that is it
  layout_version INT UNSIGNED NOT NULL,     -- = authored_revisions.revision of the row this IS
  updated_by     VARCHAR(255) NOT NULL,
  updated_at     DATETIME(3)  NOT NULL,
  CONSTRAINT ck_one_layout CHECK (id = 1)
) ENGINE=InnoDB;

CREATE TABLE authored_revisions (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  kind           ENUM('room_map', 'building_layout') NOT NULL,
                                            -- ENUM by § 6.3: the console is the only writer and
                                            -- it enumerates the set, so an unknown kind is a bug
                                            -- to reject, not a value to record
  subject        VARCHAR(32)  CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
                                            -- the room's install_id for a room_map; '' for the
                                            -- building_layout. Never a collision: D1 § 3.1's slug
                                            -- is at least two characters long
  revision       INT UNSIGNED NOT NULL,     -- 1, 2, 3 … per (kind, subject); never reused
  document       MEDIUMTEXT   NULL,         -- NULL = a REMOVAL: the subject went back to its default
  restored_from  INT UNSIGNED NULL,         -- the revision this one copies, when it is a restore
  authored_by    VARCHAR(255) NOT NULL,
  authored_at    DATETIME(3)  NOT NULL,
  furniture_box  VARCHAR(16)  CHARACTER SET ascii COLLATE ascii_bin NULL,
                                            -- a room_map's: App\Floor\FurnitureBox::signature()
                                            -- ("<w>x<h>") of the box its document was validated
                                            -- against at this write (FLOOR.md § 14 item 28(1)).
                                            -- NULL on a layout, on a removal, and on every revision
                                            -- written before the column: validated against no
                                            -- recorded box, so re-validated, never assumed passing
  UNIQUE KEY uq_revision (kind, subject, revision)
) ENGINE=InnoDB;
```

**Row counts and index choices are sized in [§ 6.8](#68-sizing).**

**`calls.activity_state` and its own triple (card#12451, migration
`2026_10_28_000000_add_activity_state_to_calls.php`).** `working` from the open, written by
`subagent.activity` alone, read on `is_dispatch` rows only: a row with `is_dispatch = 0` holds the default and
is read by nothing, and the fold writes it on no such row (round 1, m5). It has **its own LWW triple**
(round 1, M6) because the row's `applied_*` triple moves on every open, close and title join: an activity event
compared against it would be refused by a later spawn, or would overwrite a later activity with an earlier one
whenever the close moved the triple between them; a fact with its own writers gets its own comparator, as
`sessions` keeps one per group ([§ 6.5](#65-the-fold)). The four land by one `ALGORITHM=INSTANT` migration with
no backfill — the default is the value every existing row is owed, since every dispatch opened under a reporter
that could not say otherwise is `working` by [§ 8.2.1](#821-the-seat-state-object)'s rule, and a null triple is
*no activity event yet* — and the `ENUM`'s two members are D1's two, by reference to
[D1 § 6.15](EVENT-SCHEMA.md#615-subagentactivity) and never restated with a third.
**The columns card#12447 added (built 2026-10-28, migration
`2026_10_28_000100_add_the_board_link_and_the_todo_tier.php`) — one migration, with the one backfill it owes:**

- on `seats`, after `board_user_id`: `board_user_source ENUM('operator','declared','refused') NULL`,
  with the comment *WHO wrote `board_user_id`; `NULL` exactly when `board_user_id` is `NULL` and no
  refusal stands*. `operator` is the seat→board-user command's PIN ([§ 2.1](#21-processes)), which the
  board poll's link pass never overrides; `declared` is the link pass's own write from a confirmed seat
  declaration, which the pass also clears when the seat declares none or declares a user the pass
  refused; `refused` is the command's `--refuse`, under which `board_user_id` is `NULL` and the pass
  writes nothing for the seat — the operator's word that this seat's declaration is not to be honoured.
  A durable input like the column it qualifies: `reset()` never touches it, and retirement clears it
  with the mapping ([§ 4.10](#410-retirement-is-a-rendered-state)). **The backfill:** every row whose
  `board_user_id IS NOT NULL` at migration time was written by the command — the only writer that
  existed — so the migration sets `board_user_source = 'operator'` on exactly those rows, and
  `BOARD-TASK.md § 11`'s AT-D4-13 holds it: a mapping an operator made by hand is a pin, never a
  declaration the pass may later clear.
- on `seat_state`, after `protocol_agent_role`: `board_user_declared INT UNSIGNED NULL` — D1 § 3.1's
  DECLARED board user (`board_user_id` on the heartbeat), last heartbeat's value verbatim, `NULL`
  before the first heartbeat, after one that omitted the member (a reporter that predates it), and when
  the seat declares none; and `board_fingerprint_declared CHAR(16) CHARACTER SET ascii COLLATE ascii_bin
  NULL` — the heartbeat's `board_fingerprint`, same rules, `NULL` exactly when the column above is. Both
  are REPORTED claims the link pass CHECKS before `seats` is written; nothing reads them to find a seat,
  and neither is a member of [§ 8.2.1](#821-the-seat-state-object)'s object.
- on `seat_state`, after `task_degraded`: `todo_title VARCHAR(120) NULL` — the newest `todo.progress`
  title, already cut to 120 BYTES at the reporter so the column never truncates (the same argument
  `seat_board_task.title` carries), `NULL` before the seat's first `todo.progress` and after one
  carrying `title: null`; `todo_as_of DATETIME(3) NULL` — that event's `received_at`, `task.as_of` on
  tier 4; and `todo_event_time DATETIME(3) NULL` — that event's `event_time`, the column the `todo`
  field group's LWW guard compares ([§ 6.5](#65-the-fold)), kept apart from `todo_as_of` because a guard
  on the server clock refuses a skewed seat's newer titles. All three are projection: `reset()` nulls
  them and the replay re-derives them, so [AT-D2-10](#at-d2-10-rebuild-equals-fold) holds with no
  exclusion. One slot per seat, by the ruling of review round 3: no row of `sessions` carries a title.
- on `seat_state.task_source`: the member `'todo'` between `'board_card'` and `'telemetry'`, by a
  migration that restates the whole member list — tier 4's answer ([§ 4.9](#49-the-task-title-merge-and-what-is-not-specified-here)).

### 6.5 The fold

**One transaction per pass, per seat.**

```
loop:
  claim = SELECT seat_ref, fold_cursor_event_id
            FROM seat_state
           WHERE fold_cursor_event_id < head_event_id
           ORDER BY fold_cursor_received_at ASC   -- furthest behind first; there is no stored
                                                 -- lag, and this column is never NULL for a
                                                 -- seat this WHERE clause can select (§ 2.3)
           LIMIT 8
          FOR UPDATE SKIP LOCKED            -- MariaDB 10.6.0+; another worker's seats are skipped
  for each seat in claim:
     BEGIN
       SELECT seat_ref FROM seat_state              -- the seat lock, FIRST: before any read (below)
        WHERE seat_ref = ?
          FOR UPDATE SKIP LOCKED
       if it returned no row: COMMIT, next seat     -- another transaction holds it: yield this pass,
                                                    -- having written nothing
       rows = SELECT * FROM events
               WHERE seat_ref = ? AND id > cursor   -- by id alone, no age term (card#9398)
               ORDER BY id                  -- assignment order; see "what the cursor needs"
               LIMIT 500
       for each event: project(event)       -- idempotent upserts, LWW-guarded (below)
                       stop after it once Fold::WINDOW_BUDGET_MS has passed since the lock was
                       granted -- checked after each applied event, never before the first (below)
       recompute derive_activity() + link_state + render_state
                                            -- per event; its `fold_lag` is judged with that event as
                                            -- the cursor, which is not written until below (§ 2.3)
       if any VERSION-BEARING field changed (the set is named below): state_version += 1
       if render_state changed:                    INSERT seat_state_transitions
                        -- BOTH CONDITIONS COME OFF ONE PAIR OF SNAPSHOTS, and a row is never
                        -- written at a version that was not bumped for it: render_state IS a
                        -- member of the version-bearing set below, so the second condition is a
                        -- SUBSET of the first, and a writer that owes a row for a cause other than
                        -- a render change (the poison-event rule below) bumps for that row too.
                        -- Otherwise the row sits at a version the client already holds and § 8.5's
                        -- `delta.state_version == local + 1` rule can never deliver it: the
                        -- drill-down would have the row and the feed would have nothing.
       if rows is non-empty:
         UPDATE seat_state SET fold_cursor_event_id    = last APPLIED row's id,
                               fold_cursor_received_at = last APPLIED row's received_at, ...
       else:
         H, window_empty = SELECT head_event_id,                  -- ONE statement, so the bound H
                                  NOT EXISTS (SELECT 1 FROM events   -- and the emptiness proof come
                                               WHERE seat_ref = ? AND id > cursor)  -- from ONE snapshot
                             FROM seat_state WHERE seat_ref = ?
         if window_empty:
           -- the unfolded window was PURGED out from under the cursor (§ 6.7).  Advance, or this
           -- seat re-claims every pass forever and never folds again; see below.  Advance to H --
           -- the head the proof covers -- and NEVER to `head_event_id` re-read at UPDATE time: that
           -- column is the INGEST's (§ 2.1, written in the same transaction as its events), so a
           -- commit landing between the proof and the write would put the cursor on the id of an
           -- event this pass never folded and never will, stranding it and every lower id of its
           -- batch while `fold_lag_ms` reads 0 because the cursor is at the head.  The guard below
           -- is what makes that interleaving harmless, rather than a lock held across the loop's
           -- per-seat COMMITs: head still H => no ingest committed since the proof => (cursor, H]
           -- is still empty; head moved => zero rows match, nothing advances, and the next pass
           -- folds the new rows through the branch above.  Same class of race the ingest's seat
           -- lock closes for the reading advance, closed here at the write site instead -- and
           -- not left to an implementer.
           fold_window_purged += 1              -- § 7.2, and counted on the PROOF, never on the
                                                -- write below: window_empty IS the purge, and a
                                                -- lost race does not un-purge it.  Counted on the
                                                -- write instead, the lost race admits nothing --
                                                -- and the next pass jumps that same interval
                                                -- through the ordinary branch above, which is the
                                                -- SILENT skip this counter exists to prevent.  One
                                                -- worker cannot count the episode twice: once the
                                                -- interleaved batch is committed the window is no
                                                -- longer empty, so this branch is not reached for
                                                -- it again.
           UPDATE seat_state SET fold_cursor_event_id    = H,
                                 fold_cursor_received_at = server_now, ...
            WHERE seat_ref = ? AND head_event_id = H   -- the guard is about the CURSOR alone
         -- else: rows committed after `rows` was read (READ COMMITTED only; below).  Do NOT advance; wait.
     COMMIT
     if state_version changed: enqueue a delta (§ 8.3)
```

**The window takes its seat's lock first, and stops at a budget (card#9464).** Its first statement is
the seat's `seat_state` row lock, before `rows` is read and before any version-bearing fingerprint is
sampled — the lock the ingest also takes as its transaction's first statement. `START TRANSACTION`
reads nothing and a locking read is not a consistent read, so the snapshot the window's plain reads
share is fixed after the grant: a same-seat write committed before the grant is in every fingerprint,
and a writer that takes the lock cannot commit until the window ends, under either setting of
`innodb_snapshot_isolation` and under REPEATABLE READ or READ COMMITTED. `SKIP LOCKED` makes a
contended seat yield the pass at once, having written nothing — the same outcome as a lost claim — and
a seat that keeps yielding shows as `fold_lag` ([§ 2.3](#23-a-frozen-fold-is-the-dangerous-degradation)).
The poison-event rule's one-event attempts and its quarantine (below) take the same lock the same way.
The window stops at the batch size or at `Fold::WINDOW_BUDGET_MS` = **9,500 ms**
([§ 12](#12-every-number-and-where-it-comes-from) derives it), whichever it reaches first, and
advances the cursor to the last row it **applied**, never the last row it read: no later window
re-reads an id at or below the cursor, so an unapplied tail behind it would be stranded.

**The empty read is a purged window, and that is why the branch is in the loop above rather than left
to an implementer.** The claim's predicate is `fold_cursor_event_id < head_event_id` and the read under
it is `id > cursor`, so a seat satisfies the claim and reads **zero rows** when *everything above the
cursor has been purged* — the fold was down longer than [§ 6.7](#67-retention-and-purge)'s 14-day retention, or a
`mezzanine:rebuild --since` left the cursor below a window that has since aged out — and here doing
nothing is the defect: the claim still matches, the read still returns nothing, and the seat is
re-claimed on **every** pass forever, never advancing, permanently frozen while `fold_lag_ms` grows
without bound. That is [§ 2.3](#23-a-frozen-fold-is-the-dangerous-degradation)'s frozen fold arriving
one seat at a time, and it would badge and alarm correctly while being unfixable by waiting. The
`NOT EXISTS` above asks the read's own predicate again, from the same transaction's read view: under
REPEATABLE READ — the server default, which nothing in this tree pins — it cannot disagree with the empty
read, and under READ COMMITTED a commit landing between the two statements can, which is the `else`
branch's case and one where waiting for the next pass is right. The window's seat lock keeps the ingest
— `events`' one inserter — from committing between them at all; the branch stays so the loop's
correctness does not rest on that. And counting `fold_window_purged`
([§ 7.2](#72-this-planes-own-counters-and-badges)) is what makes the skip visible rather than silent:
the events those passes would have folded are **gone**, so the seat's state is honest but shorter, the
same admission `rebuild_truncated` makes.

**`state_version` and the delta are a per-writer rule, not a property of this loop.** The pseudocode
above is the fold's execution of it, but the rule is: *any* process that changes a version-bearing
field bumps `state_version` and enqueues a delta in the same transaction. This document's such
writers are the fold above; the **sweeper**, whose every pass recomputes `link_state` and `render_state`
for every seat ([§ 2.1](#21-processes), [§ 4.5](#45-link-states)); and the two operator acts on a seat,
**the retirement act** and, since card#13117, **the room move**
([§ 4.10](#410-retirement-is-a-rendered-state)), each of which states its own bump and publish — all of
them through the one shared recompute (`App\Fold\StateRecompute`). **The one exception is a seat that was
already retired when the write began:** its version still advances and no delta is enqueued, because every
read surface stopped selecting it at `retired_at` ([§ 4.10](#410-retirement-is-a-rendered-state)) — no
client holds a desk to apply the delta to, and the seat fetch it would start answers `404`. The retirement
act's own delta is not one of these: the seat was live when that write began. Retirement has no reverse act,
so there is no return to announce. The sweeper is
named explicitly because its `live → stale` transition is the **only** delta a permanently quiet desk
will ever get, and leaving that one to be inferred from a rule written inside the fold's loop would
leave exactly the seat this document exists to make legible depending on an implementer's reading.

**The version-bearing field set, stated as a subtraction rather than left as "any field".** An earlier
draft's rule was *any field of the [§ 8.2.1](#821-the-seat-state-object) object*, and that rule is
incompatible with [decision 23](#13-decisions-taken-revisable-at-review) and with
[§ 8.3](#83-the-websocket-delta-feed)'s *"an ordinary `reporter.heartbeat` … emits no delta"*: a heartbeat moves
`delivery.last_receipt_at` and `delivery.last_heartbeat_at`, which **are** fields of that object, so the
literal rule mints 1,440 deltas/seat/day that the volume figures explicitly exclude. Worse, every fold
pass moves `derivation.computed_at` and `derivation.cursor_event_id`, and `derivation.fold_lag_ms` is
computed at read time and so changes continuously — under the literal rule the "state-changing events"
filter does not exist at all and every applied event mints a delta. So the set is named here, where the
rule lives, and it is the [§ 8.2.1](#821-the-seat-state-object) object **less these ten bookkeeping
members**:

| Not version-bearing | Why it moves without anything being rendered differently |
|---|---|
| `delivery.last_receipt_at` · `delivery.last_heartbeat_at` · `delivery.last_seq` · `delivery.clock_skew_ms` · `delivery.spool_lag_events` · `delivery.oldest_unsent_age_s` | all move on **any** receipt, heartbeats included, which is the whole of `reporter.heartbeat`'s effect on this object |
| `reporter.uptime_s` | moves on every heartbeat by construction; it is the flusher-restart discriminator, read server-side from `events` ([§ 7.3](#73-how-the-reporters-own-counters-are-handled)), not from a client's copy |
| `derivation.computed_at` · `derivation.cursor_event_id` | move on every fold pass that applies anything, including passes that change no fact |
| `derivation.fold_lag_ms` | is **computed at read time** ([§ 2.3](#23-a-frozen-fold-is-the-dangerous-degradation)) and therefore changes between any two reads; a version keyed on it would advance with the clock |

**The subtraction is the whole of it, and `activity.*` is on the version-bearing side.** The list above
is closed: every other member of the [§ 8.2.1](#821-the-seat-state-object) object is version-bearing
— save the one member that is install CONFIGURATION rather than seat state, `idle_nudge_after_s`,
named in the paragraph after this one — and the three activity members are named here because they are the ones a reader is most tempted to
file as bookkeeping. Any event of [§ 3.2](#32-the-activity-event-set)'s activity set moves
`activity.last_event_time`, `activity.last_received_at` and `activity.last_kind`, so **every activity
event emits a delta, whether or not it changes the rendered state** — including the ones whose whole
effect is a drill-down detail, such as the `subagent.stop` at [§ 10](#10-worked-example-the-clear-trace-folded-end-to-end)'s
E6. That is not a concession: it is what [§ 8.3](#83-the-websocket-delta-feed)'s **13,916**/seat-day
already counts (all 120 subagent events among them), and the alternative — excluding `activity.*` —
would freeze the quiet age on every connected client between deltas, which is the false-idle class this
document exists to prevent.

**`install_id` — the room the seat is drawn in — is version-bearing by the subtraction (card#13117).** It is
a member of the [§ 8.2.1](#821-the-seat-state-object) object and not one of the ten, and until card#13117 it
needed no statement because nothing moved it: a seat's install was fixed at its token's issue. Since the
console places a seat in a room, one writer moves it — the room move ([§ 4.10](#410-retirement-is-a-rendered-state))
— and a desk drawn in another room is a different rendering, so the move is a delta like any other state
change, `changed: ["install_id"]` with the new room in `patch`. Its fingerprint value is read through the
one seat-identity read (`App\Read\SeatIdentity`), so a seat in no room fingerprints as `unassigned`, as its
object serializes.

**`task.as_of` under a board card is compared as absent.** `task` is version-bearing, but while
`task.source` is `board_card` its `as_of` is the time of the poll that last read the card, which moves on
every poll of an unchanged card. The fingerprint leaves it out for that source alone, so such a poll emits
no delta; a delta that carries `task` for another reason carries the current stamp. One surface renders it, the
drill-down ([FLOOR.md § 4.3](FLOOR.md#43-the-desk-drill-down-panel)), from the last response that delivered it.

**`idle_nudge_after_s` is outside both sides of the split, because it is not state (card#9418).** It is
the install's configured idle horizon, published on every seat object for a consumer that polls the
snapshot ([§ 8.2.1](#821-the-seat-state-object)). None of the three writers above moves it — a process
reads it once, and changing it is a redeploy — so a fingerprint carrying it could never see it move. And
it is ABSENT from the object when the install declares no horizon, which [§ 8.3.1](#831-worked-delta)'s
shallow merge cannot express: a patch can set a member and cannot remove one. So no delta carries it,
it mints none, and it rides the snapshot and the detail response, where a consumer reads it. The ten
above are a different exclusion — state that moves without anything rendered moving — and stay ten.

**Which makes "a heartbeat emits no delta" a statement about the ordinary heartbeat, and the exceptions
are named here rather than left to collide with the closed list above.** Every heartbeat moves seven
members of the object **unconditionally** — the six `delivery` bookkeeping members and
`reporter.uptime_s` — and all seven are inside the ten, so the heartbeat that carries no news moves
nothing version-bearing and emits no delta, which is the whole of
[decision 23](#13-decisions-taken-revisable-at-review) and of the 1,440/seat/day
[§ 8.3](#83-the-websocket-delta-feed) excludes. What a heartbeat moves **conditionally** is a short list
of facts outside the ten, and the closed list means each of them is version-bearing:

| Moved by a heartbeat, outside the ten | Why a heartbeat is what moves it |
|---|---|
| `enabled` | the flag is *only ever* learned from a heartbeat ([§ 4.5](#45-link-states) rule 4), so no other event can move it |
| `badges` · `badges_since` | D1's twelve `degraded` members ride the heartbeat ([§ 7.3](#73-how-the-reporters-own-counters-are-handled)); a badge onset or clear is a rendered change |
| `reporter.selftest_failed` | the `selftest` object is a member of the heartbeat's own `data` ([D1 § 6.14](EVENT-SCHEMA.md#614-reporterheartbeat)) and of no other event's; a failing self-test is exactly what a consumer must be told |
| `protocol_agent_name` · `protocol_agent_name_check` · `protocol_agent_role` · `roundtable_agent_name` · `roundtable_agent_name_check` | all five are config-derived and ride the heartbeat alone ([D1 § 6.14](EVENT-SCHEMA.md#614-reporterheartbeat)), so no other event can move them. The edge is a seat editing its declaration, a roster appearing or vanishing under it, or the roster entry's `role` being edited — single digits per seat-*lifetime*, not per day — and it changes which desk a thread line reaches and which desk a role reservation seats, which is as rendered as a change gets |
| `subagents` · `subagents_open` · `open_calls`, and the members that name an open call | the first heartbeat of a seat that is back still waiting for a person puts its helpers back ([§ 4.6](#46-every-open-fact-has-a-ceiling)); a waiting helper sends nothing that could |
| `delivery.seq_epoch` | changes on an epoch reset ([D1 § 10.2](EVENT-SCHEMA.md#102-ordering-seq-and-gap-detection)), which a heartbeat can be the first event to carry |
| `link_state` · `render_state` · `delivery.no_data_since` | derived, not carried: a receipt is what ends `stale`/`offline` and clears `no_data_since`, and `oldest_unsent_age_s` past 300 s is what enters and leaves `catching_up` ([§ 4.5](#45-link-states), [AT-D2-20](#at-d2-20-catching-up-is-not-current-and-not-stale)) — the excluded members are the *inputs*, and a derived value computed from an excluded input is not itself excluded |

Every row of that table is **edge-triggered**: it emits on the heartbeat that *changes* the fact and on
no other, so the population is transitions per seat-day — single digits — and not the 1,440. That is why
the rule is stated as *the heartbeat that moves nothing but bookkeeping emits no delta* rather than as
*heartbeats emit no delta*, and why [§ 8.3](#83-the-websocket-delta-feed)'s 13,916 is unchanged by it:
that figure counts state-changing **events**, and these edges belong to the same handful-per-day
population as the sweeper's own `stale` transition, which the figure has never counted either. The
alternative — suppressing them because their carrier is a heartbeat — is a seat whose `enabled` flip or
`lossy` badge reaches a connected client only on its next unrelated delta, which on a quiet desk is the
false-idle class again in another costume.

**Two projections card#12447 added, and where each sits in the split above.**
`todo.progress` ([D1 § 6.16](EVENT-SCHEMA.md#616-todoprogress)) writes `seat_state.todo_title`,
`seat_state.todo_as_of` and `seat_state.todo_event_time` ([§ 6.4](#64-ddl)'s columns) — one
slot per seat — as one field group guarded **on `todo_event_time`**, the event's own `event_time`, the
seat-clock column every other group is guarded on, and never on `todo_as_of`, which is `received_at`
and would let a seat whose clock runs behind the server's refuse each newer title it sends (design
review r2, MAJOR-2); the recompute that follows re-derives `task_*` ([§ 4.9](#49-the-task-title-merge-and-what-is-not-specified-here)).
`task` is version-bearing, so the event emits a delta exactly when the rendered title moves; when the
reporter emits the kind — on a changed answer, at most once per flusher section, and once unconditionally
after a start — is [D1 § 6.14](EVENT-SCHEMA.md#614-reporterheartbeat)'s block's to state, so a delta
follows every event but a re-sync that moves nothing. **No
session rule of this plane touches the slot, and the projection resolves NO session row**: the kind
carries the triggering record's `session_id` — for a boundary emit, the session the reporter just
closed — and is projected as a **seat-slot write on `contextSample()`'s model**, reading and writing
`seat_state` alone; a projection that resolved the session row the way a session-scoped kind does
would reopen a session the flusher closed on `inferred_silence` with that very event, a phantom open
session with `session_reopened` counted on every silence close (design review r5). A `session.end`,
offline quiescence and a reopen leave `todo_*` as they are, because the reporter emits the `null` at
every boundary it sees — which sessions contribute and when it re-emits are
[D1 § 6.14](EVENT-SCHEMA.md#614-reporterheartbeat)'s block's rules, not restated here — and this plane
would otherwise be a second writer of one fact (design review r3). The heartbeat's `board_user_id` and
`board_fingerprint` write `board_user_declared` and `board_fingerprint_declared` by the rules the five
declaration columns above follow — last heartbeat's value, an omitted key writes `null` — each through
its own arm: `board_user_id` through an **integer** arm, stored only when the wire value is an integer
in `1…4,294,967,295` and `NULL` otherwise, counting `format_refused.board_user_id`, and
`board_fingerprint` through `conforming()` against `^[0-9a-f]{16}$`, `NULL` and
`format_refused.board_fingerprint` on a miss, the rest of the heartbeat landing either way (design
review r2 minor 5, r3 m1) — but **neither is a member of the [§ 8.2.1](#821-the-seat-state-object)
object**, so a heartbeat that moves them moves nothing version-bearing and emits no delta; what the
floor sees of a declaration is its consequence, a `task.source` of `board_card` once the link pass and
the next poll have run, and its failure modes are per-seat counters on the detail response
([§ 7.2](#72-this-planes-own-counters-and-badges)), not seat-object members. That is a choice and its
cost is named: a reader of the floor cannot see *why* a declaring seat is unlinked without opening the
drill-down's detail; what it buys is no new member on every snapshot and delta for a fact that changes
single digits of times per seat-lifetime.

**`reporter.version` and `reporter.platform` are deliberately absent from that table, because no event
carries them.** Both are **batch-envelope** fields — [D1 § 4.2](EVENT-SCHEMA.md#42-batch-envelope-fields)
declares `reporter_version` and `reporter_platform` non-null on **every** batch of every kind — and
neither appears in any event's `data`, the heartbeat's
([D1 § 6.14](EVENT-SCHEMA.md#614-reporterheartbeat)) included. That is why [§ 6.4](#64-ddl) stores them
on `batches` while `events` carries only a `batch_ref`, and the fold reads them exactly as
[§ 7.2](#72-this-planes-own-counters-and-badges) already reads the `clock_skew_ms` gauge: the `batches`
column of the batch the event it is applying arrived in, latest into `seat_state`. The **fold** is the
writer and not the ingest, because both members sit outside the ten and are therefore version-bearing,
and a version-bearing field is written by one of the three writers named above. The edge is real and does
emit a delta — but it rides **the first event of any kind whose batch carries the new value**, which on a
busy seat is an ordinary hook event and only on a quiet one a heartbeat. An implementer who went looking
for a `version` member on `reporter.heartbeat`'s `data` to compare would find none, and would write a
rule that can never fire.

**Where their bytes are counted, which moving them out of the exception table left unstated.** Neither
member adds a **message** to [§ 8.3](#83-the-websocket-delta-feed)'s 13,916: that figure counts
state-changing *events*, and a version or platform edge carries no event of its own — it rides the
first event of any kind whose batch carries the new value, which is an event that sum has already
counted. What the two add is **bytes to a delta that was going to be sent anyway**, and those bytes
are already measured rather than unaccounted: both sit inside the `reporter` object of
[§ 8.3.2](#832-worked-worst-case-delta)'s worked block, so they are inside the worst-case delta
[§ 12](#12-every-number-and-where-it-comes-from) traces to that block and inside the typical delta
whenever an edge moves them. Nothing in the accounting has to change for them, which is the answer —
not that they are free, but that they were never outside the figures.

**Why excluding them costs a consumer nothing, which is the load-bearing half.** Every quantity this
document says is *rendered* from one of the ten is rendered from a value that cannot be moving at the
moment it is read. "No data for N" is rendered only on a `stale` or `offline` seat
([§ 4.5](#45-link-states)) — a seat that by definition is receiving nothing, so its `last_receipt_at`
is frozen — and the *transition* into `stale` moves `render_state` and `delivery.no_data_since`, both
version-bearing, so the client is told. The quiet age is computed from `activity.last_received_at`,
which is version-bearing. `catching_up` is the rendered consequence of `oldest_unsent_age_s`, and it is
a `link_state`. `clock_skew` past ±120 s is a **badge**, and `badges` is version-bearing. What is left
— the raw skew, the spool depth, the cursor, the fold lag — is drill-down and fleet-health material,
served fresh by [§ 8.2.3](#823-the-seat-detail-response), the snapshot and
[§ 8.2.4](#824-the-fleet-health-object) rather than held by a client between deltas.

Two consequences of the split, stated because an implementer has to choose: the ten **ride the object**
on every snapshot and every detail response and are simply never a *reason* to emit; and when a delta
is emitted for something else, its `patch` carries the changed members of the version-bearing set —
except that [§ 8.3.1](#831-worked-delta)'s shallow merge replaces a nested object whole, so a patch that
touches `delivery.no_data_since` necessarily re-sends the rest of `delivery` with it, which refreshes
the bookkeeping members for free and is why no separate refresh rule is needed.

**`state_version` counts rendered changes; a transition row records only a `render_state` change.**
The two are deliberately different populations: the feed must carry a new action or a moved context
gauge, none of which changes the seat's state name, so a version keyed on `render_state` alone would
leave a client's action field permanently stale ([§ 10](#10-worked-example-the-clear-trace-folded-end-to-end)
has five such changes inside one `working` state). A transition row, conversely, exists to answer *why
did this desk change state*, and one row per tool call would bury that in noise.

**Different populations, but NESTED ones: every transition row is written at a version bumped for it.**
`render_state` is on the version-bearing side of the subtraction, so a render change is a version
change by construction and the row lands at the new value — and the one writer that owes a row
without a render change, the poison-event rule below, bumps for its row as well. The nesting is the
property, not the two conditions: a row at a version the client already holds is unreachable through
[§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq)'s `delta.state_version == local + 1`
rule, so the desk's drill-down would record a change the feed could never deliver. An implementer
computing the two conditions from two separate reads has no way to see that they have diverged.

**The projection of `subagent.activity` (card#12451, built 2026-10-28 — `Projector::subagentActivity()`).** `project()` sets
`calls.activity_state` to the event's member on the **open dispatch** row whose `call_id` it names,
LWW-guarded on the row's **own `activity_*` triple** ([§ 6.4](#64-ddl)'s columns) and never on
its `applied_*` triple, which the open, the close and the title join move — and it moves no `applied_*` either, so
neither comparator can refuse the other's fact — so a `working` and an `idle`
arriving out of order converge on the later one, and a close that arrives after an activity event neither
refuses it nor is refused by it. A `tool.start` that opens a dispatch call writes `working`, which is the
column's default (the open writes no value of its own: the `DEFAULT` is the one home of it) and the one fact
an older reporter's dispatch ever carries; a row with `is_dispatch = 0`
is never written (round 1, m5). An event naming a `call_id` that is closed, that is not a dispatch, or that
no row holds, projects **nothing** — it is stored in `events` (the drill-down's timeline lists [§ 3.2](#32-the-activity-event-set)'s
activity kinds, which this is not, so it is not on the timeline), and the lost
`tool.start` it would imply is already `seq_gap`'s or `lossy`'s business; no counter is minted for it,
because a counter without a consequence is decoration and the consequence here is already badged.
`subagents` is version-bearing, so a changed element bumps `state_version` and the delta re-sends the array
([§ 8.3.1](#831-worked-delta)'s shallow merge: a top-level member is replaced whole) with `subagents` in
`changed[]`; the cost is at most one delta per flip, bounded by D1's rate for the kind, and a flip changes
no transition row because `render_state` does not move. **Versioning is per event — the shipped rule, which round 1 mis-stated as once per window and round 2
withdraws (the seat's ruling B):** the build's `StateRecompute` runs after every projected event — its
docblock's own case against the pseudocode above — and [§ 10](#10-worked-example-the-clear-trace-folded-end-to-end)
reads *ten events, ten deltas*. So an `idle` and a `working` folded in one pass yield **two** deltas in
order — and what the floor draws depends on how many renders they reach: across two, the laptop's fade
reverses mid-way (`FLOOR.md`'s `flip` run); in one — the pass's rows commit together in `Outbox`'s one
`INSERT`, the stream yields them in one tick, and the page coalesces the tick into one render — nothing
fades, the element's net state is drawn (`FLOOR.md` § 6.2's *Interns ride the elevator too*, item 19); and a
dispatch whose `tool.start` and close are both projected in one pass yields two versions — one in which
`subagents[]` carries it, one in which it does not — so the intern walks in and, its loss landing a
moment behind, turns round at the elevator (`FLOOR.md` § 6.2's *Interns ride the elevator too*, item 16), or, when the
two reach the page in one render, is seen in the cab as the doors open and close (item 19): the
operator's item 5 served for the shortest subagent, and no subagent unseen. 

**The projection of `tool.start` renews a helper's ceiling (card#16106 — `Projector::toolStart()`).** A `tool.start` whose
`parent_call_id` conforms sets `orphan_due_at` of the call it names, on the same seat, to its own `received_at` plus
60 minutes, if that call is **open**, whether or not its ceiling has passed: until a sweep closes the call the floor
still has the helper. A `parent_call_id` that names no call changes nothing and is not counted. It is not the only
renewal: the sweeper's hold and the end of a wait move the ceiling too (below). No renewal moves a
version-bearing member, so none sends a delta. An `activity` report renews nothing: it is sent only when a helper changes
between working and idle, so a helper that works without a pause sends none.

**It reopens a call the server closed on a guess (card#16148 — `ServerClose::reopen()`).** Two closes are guesses, made
with nothing from the seat behind them: `server_orphan`, at the ceiling, and `server_offline`, at quiescence
(`ServerClose::GUESSES`). A `tool.start` that names such a call sets back every column the close wrote, gives the call
the ceiling a renewal would, and writes one `helper_returns` row ([§ 6.4](#64-ddl)). `left_at` is when the floor dropped
the helper: the ceiling for the first close, the close's own instant for the second, whose ceiling is still to come.
`returned_at` is the fold's clock, not the event's `received_at`: a command that waited for a stalled fold puts the helper
back when it is folded. **One that waited past its own ceiling puts nobody back** (card#16204): the ceiling it would give has passed, so
the sweep would close the call again at its next pass, and a fold working through hours of backlog would repeat that at
each command. The closed call keeps its ceiling, no row is written, and the helper is back at its first command folded
within 60 minutes of its receipt. One folded at 59 minutes gives the helper a minute, so a helper can be away more than once
before the fold has caught up. The rule is `Projector::putHelperBack()`'s, so it binds the heartbeat's return (below) too. The row is the same row, so the helper keeps its `call_id`, its `opened_*`, its title and its
species. The reopen moves `subagents`, so it does send a delta. **A call the seat closed is never reopened**: its stop, its
reap, and a session end the seat reported leave a helper no later command should bring back, and a command folded after
the stop is ordinary, two hooks writing at once. That is why `server_session_close` is not a guess here. The one session
end that is one, `inferred_silence`, closes no dispatch call in the first place ([§ 4.6.1](#461-the-turn-has-no-timer-of-its-own)).
**Two things reopen one**: the start of a command, and the heartbeat of a seat that is back still waiting for a person (below).
The projection of `subagent.activity` opens nothing, but it does write the
activity of a call closed on a guess, because the reporter sends `working` just before the command that brings the helper
back and does not repeat it.

**The projections of `attention.resolved`, `session.end` and `session.start` renew the helpers of a wait they end (card#16149 —
`Projector::renewHelpersAfterAWait()`).** Each of the three can be a request's **first** resolution: the reporter's own, its
session ending, or a session of the seat starting ([§ 4.4](#44-activity-states-every-entry-and-exit-edge)). The event that is
sets `orphan_due_at` of the seat's dispatch calls to its own `received_at` plus 60 minutes, for each call that meets all of:

- its helper has a sign of life since the seat's last wait ([§ 4.6](#46-every-open-fact-has-a-ceiling)), which is read
  **before** the resolution is written, so that it is the wait before this one;
- its ceiling is at or after the request's `opened_received_at`: a helper whose hour was up before the wait began was not on
  the floor during it, though a replay, which runs no sweep, finds its call open;
- it is open, or the **seat** closed it at or after the request's `opened_at`. The sweeper had moved a kept helper's ceiling
  past such a close and a replay had not, and the stats count a helper to the earlier of the two. A call closed on a guess
  (`ServerClose::GUESSES`) keeps its ceiling, which the purge's hold needs within an hour of that close
  ([§ 6.7](#67-retention-and-purge)).

A later relabel of the same request renews nothing. The write sends no delta.

**The projection of `reporter.heartbeat` puts back the helpers of a wait (card#16149 —
`Projector::putBackTheHelpersOfAWait()`).** On a seat with a request open it reopens, by the same write as a helper's command,
each dispatch call that meets all of:

- its `close_source` is a guess. After `server_offline`, the heartbeat is folded ahead of what the seat spooled while it was out of contact
  ([D1 § 10.2](EVENT-SCHEMA.md#102-ordering-seq-and-gap-detection)), so a helper that stopped meanwhile is put back and then closed by its own stop, and
  no later heartbeat undoes that close;
- it was on the floor when the wait began, at the oldest open request's `opened_received_at`; a helper lost before then stays
  away. One closed `server_offline` was closed at or after that instant. One closed `server_orphan` has its ceiling at or after it, or
  a command received in the 60 minutes before it. The commands are asked for because a fold that is behind had not read
  them, nor the request that would have held the helper, when the sweep closed the call (card#16204);
- its helper has a sign of life since the seat's last wait ([§ 4.6](#46-every-open-fact-has-a-ceiling)).

The ceiling is that heartbeat's `received_at` plus 60 minutes, and a heartbeat for which that has passed puts nobody back. The absence is a `helper_returns` row to the fold's clock, and a
delta is sent. A request answered while the seat was out of contact, in a batch the reporter had built with no heartbeat due, is
resolved before the heartbeat arrives, and that helper is back at its next command. So is one whose request was answered before the
first heartbeat the fold reads within 60 minutes of its receipt, and one that first worked again, after an hour of silence, during
a wait of another helper's that began while the fold was stopped. A seat that has gone out of contact while the fold is
between 15 and 60 minutes behind still has its helper put back by each heartbeat of the backlog and dropped at the next sweep pass.

**Arrival order for visiting, `(event_time, seq_epoch, seq)` for applying.** The fold *reads* in
`events.id` order because `seq` cannot carry a cursor at all: it can have permanent holes
([D1 § 10.2](EVENT-SCHEMA.md#102-ordering-seq-and-gap-detection)), so a cursor over `seq` could wait
forever for an event that will never arrive. But **it applies with last-write-wins guarded by the
ordering key**, which is `D2-MUST` #4: every projection row carries `applied_event_time`,
`applied_seq_epoch`, `applied_seq`, and a field group is overwritten only when the incoming triple is
greater. Arrival order therefore decides *when* work happens and never *which value wins*.

**Each group is guarded on its own time, and a close the server inferred is not an observation**
(card#11561). One seat's events DO reach the ingest out of `event_time` order: the reporter delivers
its spool in append order (a retried batch is re-sent before anything after it), and a reporter older
than card#11563 read `event_time` when a hook started and appended the line when it finished, so two
writers that overlapped could land newer-first. The flusher's `session.end(inferred_silence)` racing a
`Stop` hook of the same session is the measured case. From card#11563 every writer stamps under the
seat write lock ([D1 § 11.2](EVENT-SCHEMA.md#112-spool-line-format)), so such a reporter delivers in
`event_time` order apart from a clock step or a writer that went ahead without the lock, which the
reporter counts ([D1 § 9.3](EVENT-SCHEMA.md#93-degradation-counters)). Older reporters stay in the
fleet, so the guards stay. These guards follow from that:

- **The turn narrative** (`turn_started_at`, `turn_prompt_chars`, `console_url`) is guarded on
  `turn_started_at`, so an older `turn.start` arriving late leaves the newer turn's narrative alone.
  The open flag stays guarded on the turn record, as before.
- **A `turn.end` against a server-inferred turn close** (`turn_close_source` `session_close` or
  `server_offline`) is ordered against the start of the turn the server closed, not against the
  inference's own stamp. A `turn.end` newer than that start ended this turn and supersedes the
  inference, as in-order delivery decides. One older than that start ended an earlier turn and is
  refused.
- **The re-opening of a server-closed turn by a tool** ([§ 4.6.1](#461-the-turn-has-no-timer-of-its-own)) is
  guarded on the close's `last_turn_ended_at`: a tool event stamped before the close is history from the
  live turn.
- **The reopen of a helper's call** asks for no newer event. The sweeper stamps a call's close on the server's clock, so
  there is no agent's stamp to compare with; and the command an older stamp would refuse is one the reporter held while
  its agent was out of contact, which is a helper to bring back.
- **A `turn.end` older than the session's wire close** takes the close's effects on the turn
  record ([§ 4.6.1](#461-the-turn-has-no-timer-of-its-own)): `last_turn_background_tasks_open` is 0,
  and an `api_error` stall it opens records `stalled_cleared_by: session_end`.
- **The reopen of a close** ([§ 4.6](#46-every-open-fact-has-a-ceiling)) — an inferred one by any event of the
  session, the seat's own by a `session.start` — happens only for an
  event newer than the close. An event stamped before it is history from the live session.
- **The session start** (`started_at`, `start_source` and the labels) is guarded on `started_at` and holds the
  session's newest run. A `session.start` with `source: compact` is the harness restarting its context inside a
  running session, not a run, so it is written only where no start is recorded.
- **A `session.end` older than `started_at`, on a session whose `start_source` is `resume`**, ended the run before the
  resume, so it leaves the session open and acts only on what was there when it happened: a call, a turn, a stall, a
  compaction or an attention request that began after it is left alone. On any other session it is that session's own
  end, stamped early by a seat clock that stepped back, and it closes the session and everything open in it.
  ⚠ The two cannot be told apart once a session has been resumed: an exit stamped before the resume it follows, by a
  clock that stepped back, leaves the session open until its next end stamped after the resume, or until offline
  quiescence. The reporter's silence close does not reach it: the reporter dropped the session at its exit.

⚠ **The guards cover pairs; they do not make every composition converge.** A per-group guard
compares an event with what its own group holds. It cannot apply the effects a NEWER event of another
kind would have had on it in order. Known compositions that still diverge from in-order delivery: a
`session.end` older than activity already applied to a session that was not resumed (its orphan-call and turn
closes act on calls and turns opened after it); a `session.end` older than both a resume and a `turn.start` after
it, where the exited run's turn was still open (that turn leaves no record of its close); a `turn.end` older than both an exit and the resume after it (the exit's effects on the
turn record are gone with `ended_at`); a `turn.start` or `tool.start` older than a session close, arriving after it
(the turn or call opens in an ended session — or, where a resume has re-opened it, in the resumed run, so a late
`turn.start` from the exited run shows the seat `working` until the next turn end or exit); a `turn.end` older than the open turn's start (it closes
the newer turn); `compaction.start` / `compaction.end`, neither guarded (the group keeps no close
time); and an `attention.request` older than activity already applied (it stays open). Card#11561 names
them and the upstream fix they share: re-folding a session in key order when an event lands behind its
`applied_*` high-water mark.

> **The comparator includes `seq_epoch`, and that is a refinement of `D2-MUST` #4 rather than a
> deviation from it.** `seq` restarts at a new epoch ([D1 § 10.2](EVENT-SCHEMA.md#102-ordering-seq-and-gap-detection)),
> so `(event_time, seq)` alone is not a total order across an epoch change: two events one millisecond
> apart in different epochs could compare backwards. `seq_epoch` is a ULID and therefore sorts by mint
> time, so `(event_time, seq_epoch, seq)` is total, and reduces to `D2-MUST` #4's key exactly whenever
> the epoch is constant — which is every comparison except across a reset. Noted for D1 in
> [§ 14](#14-open-questions-for-the-review-loop) item 4.

**`tool.start` writes `calls.purpose` beside `calls.descriptor`, and no event projects the step.** `purpose` is
stored as it arrived, `null` when the key is absent. The step is a read over `calls` and `sessions`
([§ 4.11](#411-the-step--what-the-main-agents-latest-command-is)), so it diverges from in-order delivery
where those projections do — a `tool.start` older than a session close, above — and nowhere else.

**What the cursor actually needs — which is not gaplessness, and is not what AUTO_INCREMENT
gives.** An earlier draft justified the cursor by calling `events.id` "gapless", and that is both false
and the wrong property. It is false because InnoDB burns an AUTO_INCREMENT value on a rolled-back
transaction and interleaves values across concurrent statements under
`innodb_autoinc_lock_mode`, whose value decides how far. ⚠ **MariaDB's default for that variable is
UNVERIFIED here** — the MySQL 8.0 default of `2` was the earlier citation and it does not survive the
repin ([§ 6.1](#61-deployment-posture)) — and it deliberately stays unresolved, because the paragraph
below needs only that the ids are *not* gapless, which the rolled-back transaction already
settles. It is **verified at provisioning** with every other engine fact of
[§ 6.1](#61-deployment-posture). And it is the wrong property because a cursor does not care about holes: it needs **no row with `id ≤ cursor` to
become visible after the cursor has passed it**. AUTO_INCREMENT does not give that either — ids are
assigned at `INSERT` and rows become visible at `COMMIT`, so two overlapping ingest transactions for
one seat (an anticipated state: D1 § 10.3's ambiguous-timeout retry) can commit out of id order, and a
fold pass landing between the two commits would advance past the lower id and leave those events
**permanently unfolded** until a manual rebuild.

So **the ingest makes id-assignment order and commit order the same order for one seat, and the fold
reads by id alone** (card#9398). The property, exactly: *for one seat, no row with an id at or below one
the cursor has advanced past becomes visible after the cursor has passed it.* Its conditions:

1. **Every transaction that inserts into `events` for a seat holds that seat's `seat_state` row lock,
   unbroken, from its first statement to its commit or rollback.** The ingest
   ([§ 2.1](#21-processes)) is the only such inserter —
   `server/tests/Unit/Ingest/EventsHaveOneWriterTest.php` fails on any other write to `events` — and
   it takes the lock `FOR UPDATE` as its transaction's first statement, before it stamps
   `received_at` or inserts anything. A second same-seat write therefore cannot insert, and
   cannot be assigned an id, until the first has committed or rolled back.
2. **An allocated `AUTO_INCREMENT` value is never issued again** — a rolled-back transaction burns its
   values and concurrent statements interleave allocations, but none is repeated or rewound. Like
   `innodb_autoinc_lock_mode` above, this is an engine fact **verified at provisioning**
   ([§ 6.1](#61-deployment-posture)); nothing in this tree checks it.

Given both, every uncommitted id for a seat is above every committed one, so any read view — locked or
not — sees a prefix of that seat's ids, and `id > cursor ORDER BY id` can never meet a row below one it
already read past. **No clock enters the argument**: nothing compares a stamp with `server_now`, with
another row's stamp or with a lag, so neither skew between hosts nor a clock stepping backwards changes
it. It replaced a 2 s visibility lag on `received_at`, which was a bound and not a proof, and which the
ingest defeated by stamping `received_at` at the request's arrival — before validation and before any
lock — so two overlapping posts for one seat could reverse stamp order against id order and strand the
lower id. The lock covers the advance that *reads* rows; the purged-window branch above advances without
reading any, so it buys the same property the other way — a cursor write guarded on the head its
emptiness proof covered, which an interleaved commit turns into a no-op instead of a skip.
[AT-D2-22](#at-d2-22-concurrent-ingest-cannot-strand-an-event-behind-the-cursor) drives both.

**What the lock costs, and the errors it makes transient.** A post for a seat whose row another
transaction holds — this fold's window, an overlapping post for the same seat, or any other writer of
that row — **waits**, bounded by the ingest session's `innodb_lock_wait_timeout`, which the ingest pins and
[§ 2.2](#22-fail-posture-per-path) derives; a post that times out answers `503 server_error` and is retried. The fold's window holds
that row from its first statement for at most `Fold::WINDOW_BUDGET_MS`, the event in flight and its
commit — a budget derived from the ingest's idle-transaction bound
([§ 12](#12-every-number-and-where-it-comes-from)), so a post queued at the window's lock grant is granted
the lock inside its own wait as long as that event and commit fit the ingest's processing target. The
fold's own transactions can still find a row another writer changed since their snapshot (`1020`, with
snapshot isolation on), time out on a lock (`1205`), or deadlock (`1213`), on a row the seat lock does
not cover (below). **Those errors are transient and never poison:** the pass yields that seat, writes nothing, and
the next pass folds the window whole. The poison-event rule below is for every other error.

**The rebuild, retirement and the sweep take the same lock first** (card#9466). Each takes the seat's
`seat_state` row lock as its transaction's first statement. `mezzanine:rebuild`
([§ 6.6](#66-rebuild-from-the-log)) takes it before `reset()` deletes anything and holds it for the
whole replay. It waits at the server's default `innodb_lock_wait_timeout`, because it is a console
command with no request deadline, and on a concurrency error it runs the replay again from a clean
rollback, up to `RebuildCommand::REPLAY_LOCK_ATTEMPTS` attempts in all. Retirement
([§ 4.10](#410-retirement-is-a-rendered-state)) takes it before it samples `$before`. An operator is
waiting on that answer, so the act pins its own session's wait to `SeatRetirement::LOCK_WAIT_TIMEOUT_S`,
restores the session's previous wait on every exit, and makes up to `SeatRetirement::LOCK_ATTEMPTS`
attempts. A seat still busy when they are spent is refused, from the console and from the shell,
as busy with nothing changed. Both bounds are per blocked statement, not per attempt: once the act
holds the seat lock, only a writer that did not take it first can still hold a row the act touches.
The sweep takes the lock `FOR UPDATE SKIP LOCKED`, so a seat another writer holds is skipped at once
and retried on the next pass ([§ 2.2](#22-fail-posture-per-path)).

**Every transaction that samples a seat's version-bearing fingerprint takes the seat lock as its first
statement.** `git grep -n "versionBearing(" -- server/app` lists every sample: the fold's window,
one-event retry and quarantine, the rebuild's replay, retirement, and the sweep's per-seat pass, each
inside a transaction that opens with the seat's `seat_state` row lock, as the ingest's does. Two of them
on one seat therefore meet at that lock, where the later one waits or skips, and none of them holds a
row of the seat's while it is still to take `seat_state`. The seat lock does not cover a statement that
runs outside those transactions, and seat rows are written there too.
`git grep -nE -e '->(insert|insertOrIgnore|insertGetId|update|upsert|delete)\(|Counters::(seat|seatMany|batchRefused|batchFailed)\(|Predicates::(record|alarm)\(' -- server/app`
lists every write statement; no command tells a write inside the lock from one outside it, so which
transaction a write runs in is read from its caller. The seat's creation (`App\Fleet\SeatTokens::issue()`)
samples no fingerprint and takes no `seat_state` lock: it inserts the new seat's `seat_state` row, so there
is no row for it to hold against a fold — and since card#12443 its first statement locks the
one-row `species_allocation_lock`, which no other writer takes, so the allocation serialises with
nothing but another allocation ([§ 6.13](#613-the-character-allocation--one-species-per-seat-allocated-at-creation-and-kept-for-life)).
A **re-issue** for an existing seat does take the seat lock, after the mutex: a transaction that locks or
writes both a seat's `seat_state` row and its `seats` row takes them through `App\Fleet\SeatLock`, which
locks `seat_state` first and `seats` second — this section's lock-first order, extended to the pair
(card#12461). The re-issue, retirement and the room move are its callers; before it, the re-issue took `seats` first and
deadlocked against a retirement of the same seat.
**The seat's `ingest_tokens` rows come after both.** The re-issue inserts one and retirement revokes the active
ones, each under the pair, so a token is either written before the retirement revokes the seat's tokens, and
revoked with them, or refused. A revocation by prefix locks the seat's `seats` row first, although it does not
write it: `revoked_at` is in the index that serves `fk_token_seat`, so the write makes the engine lock the token's
`seats` row, and a revocation that held only the token would wait for a seat a retirement holds while the
retirement waits for the token. It does not lock `seat_state` and never needs it, so it closes no cycle with a
transaction that takes the pair, and a token can be revoked while a fold window, an ingest write or a rebuild holds
the seat. The `last_used_at` stamp the ingest writes before its batch transaction takes no seat lock:
it is one autocommitted statement on columns in no index, so it holds the token's row and waits on nothing else.
A stamp that commits between the first read and the write of a retirement or a revocation is a `1020`, which
both retry.
Read that way, the seat rows written outside the lock are:

- **`Predicates::alarm()`'s updates of `seat_predicates.alarm_since`**, run by the sweep after its per-seat
  loop. The fold's window upserts those same rows under the lock (`Projector` → `Predicates::record()`),
  so this is a same-row writer: the window can wait on a row `alarm()` holds, or find it changed (`1020`).
- **`Purge`'s deletes** of the expired rows of the seat tables `Purge::PLAN` names. A rebuild's reset deletes
  the same seat's `sessions`, `calls` and `attention_requests` rows under the lock, so this is a same-row
  writer as well.
- **The sweep's `sweep_seat_error` and `sweep_seat_contended` counters**, written to `seat_counters` after
  the seat's transaction has rolled back or yielded.
- **The ingest's refusal and failure counters** (`Counters::batchRefused()`, `Counters::batchFailed()`),
  written to `seat_counters` before the batch transaction or after its rollback.

The two counter writers touch rows no lock-first transaction writes: `seat_counters` is keyed
`(seat_ref, name)`, and only these writers use those names. A lock-first transaction that writes a row
another writer holds can still wait on it or find it changed. That is why rebuild and retirement retry, and
why the fold and the sweep treat a concurrency error on a row their lock does not cover as contention rather
than failure, yielding the seat through their `contended()`.

**Idempotency has two independent mechanisms, and both are load-bearing:**

1. The cursor advance is in the same transaction as the projections, so a crash mid-pass rolls back
   both — an event is applied exactly once.
2. Every projection is an **upsert keyed on a natural key** (`(seat_ref, call_id)`,
   `(seat_ref, session_id)`, `(seat_ref, request_id)`) guarded by the LWW comparator, so applying the
   same event twice is a no-op regardless. This is what makes [§ 6.6](#66-rebuild-from-the-log)'s replay
   safe to run against live tables, and it is why mechanism 1 alone is not enough.

**Per-seat cursors, not one global cursor.** A single global cursor makes one unprojectable event freeze
the entire fleet's derivation — the "one bad batch wedges the stream" shape D1 refuses in the spool. Per
seat, a poison event costs one desk, and that desk says so (`derivation_error`).

**The poison-event rule.** If `project()` raises — anything but the concurrency errors above — the
transaction is rolled back, the event is retried alone once, and on a second raise the cursor advances
past it, `fold_error` increments,
`seat_state.fold_errors` increments, the seat badges `derivation_error` and a transition row records the
cause — **at a bumped `state_version`, like every other transition row**. A repeat error on a seat
already badged `derivation_error` moves nothing version-bearing, so without that bump its row would be
written at the version the last one already announced and no client would ever be told the event was
skipped. The event stays in `events`: the fix plus `mezzanine:rebuild --seat` recovers the seat exactly,
which is only true because the log is the source of truth and the projections are derived.
**The cause goes to the server log, once per quarantined event**: the seat (`seat_ref`), the event
(`events.id`, its `event_id` and `kind`) and the exception's class, code and place in the application's
code. The exception's message is left out, because a store error's message carries the statement's bound
values — the event's own text — and the connection's details.

**The quarantine never depends on the step that failed (card#11573).** It writes nothing projected from
the skipped event — no activity column, no `seq` high-water mark, no batch reporter field — and runs the
seat-scoped recompute the sweeper and the retirement act use, which writes the badge and the transition
row. That recompute runs in a savepoint: if it raises too (a seat whose derived columns cannot be computed
at all), it rolls back alone, `fold_quarantine_recompute_error` increments
([§ 7.2](#72-this-planes-own-counters-and-badges)), and the quarantine still commits `fold_error`,
`seat_state.fold_errors` and the cursor advance. Such a quarantine has no transition row; the badge
follows from `fold_errors` at the seat's next recompute that succeeds. So a poison event is always either
applied or quarantined, and the cursor always moves past it — a raise inside the quarantine used to leave
`pass()`, and the seat, still the furthest behind, failed the same way on every pass. The rule covers
reading the stored row as well as projecting it: a row whose `data` is not a JSON object, which the ingest
never writes, raises when the fold reads it and is quarantined like any other. A rebuild has no quarantine:
it stops at such a row with the error, and its transaction leaves the seat as it was.

**A `data` string off its published format costs that field, never the event (card#9346).** The ingest
refuses a field over its byte bound and checks no pattern ([D1 § 12.1](EVENT-SCHEMA.md#121-validation-order)
step 10), so a value off its pattern reaches `project()`. Every `data` string this fold writes into an
ASCII column of [§ 6.4](#64-ddl) is first held to the format D1 publishes for it, and a value that fails
it is stored `NULL` and counted `format_refused.<field>` ([§ 7.2](#72-this-planes-own-counters-and-badges)),
once per event and field, while the rest of the event lands. Without the check a non-ASCII value fails
the write under the store's strict SQL mode and takes the whole event through the rule above: on a
heartbeat that rolls back `last_heartbeat_received_at`, and a healthy seat drifts to `stale` with a
`derivation_error` badge for a label (the operator's ruling on card#9346, D18, option (a); refusing the
batch at the ingest instead was declined). `calls.tool_name` is `NOT NULL`, so a name off its pattern
is stored as the stand-in D1 § 6.5 publishes for exactly that case, `INVALID_TOOL_NAME`; a missing name
stays a raise. A refused `call_id` or `request_id` is the event's key, so that event, like one missing
it, lands nothing beyond the count. The checked population and each field's format are
`App\Fold\FoldEvent::conforming()`'s callers, with the pattern bodies in `App\Ingest\Wire` and
`App\Support\Slug`; `git grep -n "conforming(" -- server/app` re-prints it.

**The batch envelope takes the same rule one plane up, at the ingest (card#11572).** `reporter_version`
and `runtime_version` are the envelope's two free strings, and both land in ASCII columns of `batches`.
A value inside D1 § 4.2's 24-byte bound that is not ASCII used to fail the `batches` INSERT, answer
`503 store_failed` and be re-sent unchanged by a reporter whose every batch carries it, so the seat went
dark. Step 8 (`App\Ingest\BatchValidator`) now stores `NULL` for it and counts `format_refused.<field>`
inside the write's transaction, and the batch and its events are accepted. The fold copies the `NULL`
onto `seat_state.reporter_version`, which reads as a seat with no reported build: `update_required` is
not raised for it and `SchemaVersions::reporterAtLeast()` answers false. The check is the column's
ASCII, never semver: an ASCII `reporter_version` off semver is stored as sent, because it is the value
`update_required` badges. A value over the byte bound, empty or not a string is still `422 invalid_batch`.
The envelope's other columns are a ULID refused at step 8 (`batch_id`, `seq_epoch`), the coerced
`reporter_platform`, the parsed `sent_at` with the `clock_skew_ms` derived from it, or the server's own;
`BatchValidator`'s step-8 note names the population. ⚠ `sent_at` is outside this rule: a value the
tolerant parse accepts can fall outside `DATETIME(3)`'s range and still fail the write.

**Batch size 500 and claim size 8, derived.** 500 events is ~2.5 batches at D1's 200-event cap, so a
pass consumes a real seat's arrivals in one transaction, whose hold on the seat's lock
`Fold::WINDOW_BUDGET_MS` bounds as well — a window stops at whichever it reaches first; 8 seats per claim keeps one worker's transaction footprint small enough that a second
worker can be added for a larger fleet without changing anything (⭐ built, card#13258: **one thing** — the
intern allocation in [§ 6.13](#613-the-character-allocation--one-species-per-seat-allocated-at-creation-and-kept-for-life)'s
card#13258 paragraph reads its population under the fold window's own snapshot with no mutex, which is correct
only while one worker folds; a second worker re-opens that decision (R3 of `plan-13258-intern-species.md`) before
it is started, and `Fold::claim()`'s docblock carries the same sentence where card#7523 will read it) (the claim is `SKIP LOCKED`, so
workers partition themselves). At the ceiling volume a seat produces 18,356 events/day ≈ 0.21/s, so a
500-row pass is ~39 minutes of one seat's traffic: the batch size, like the budget, binds only during a
drain.

### 6.6 Rebuild from the log

`php artisan mezzanine:rebuild --seat=<seat_id> [--since=<datetime>]` truncates that seat's
projections, resets its cursor — `fold_cursor_event_id` to `0` and `fold_cursor_received_at` to the
`received_at` of the oldest event it is about to replay, never to `NULL`, so
[§ 2.3](#23-a-frozen-fold-is-the-dangerous-degradation)'s lag stays computable and honest for the
length of the run — and replays `events` in `id` order through the identical `project()`
path used by the live fold, counting `state_rebuilds`. **The command shares the fold's code, not a copy
of it** — a rebuild that runs different code is a rebuild that proves nothing. **The replay adds
nothing to `seat_counters`** (card#11549): every `seat_counters` write the fold makes for the seat being replayed is
dropped for the length of the replay (`Counters::replaying()`), so each counter keeps the `value` and
`last_increased_at` the live pipeline gave it. The fold's counters record what the live fold observed,
and a replay re-applies events they already counted; [§ 7.2](#72-this-planes-own-counters-and-badges)
never resets them, because a row counts events the retention window has since purged, which no replay
can count back. `state_rebuilds` and `rebuild_truncated` are the command's own, counted after the
replay. **The replay does record the predicates again** ([§ 5](#5-server-side-predicates-and-their-controls)):
`turn_clean` and `call_closed_by_wire` count once more for every replayed event that evaluates them, so their
absolute counts rise with each rebuild. A call the sweeper had closed is reopened by the replay and closed
again at a later sweep, which records its `false` again too, so after a full rebuild
`call_closed_by_wire` has counted both its branches a second time and its share stays roughly what it was. The replay's transaction
takes the seat's `seat_state` row lock as its first statement, before anything is deleted, and is run
again from a clean rollback on a concurrency error ([§ 6.5](#65-the-fold), card#9466).

This exists for three reasons, in order of weight: it is the recovery path after a `derivation_error`;
it is the migration path when a projection gains a column; and it is the **strongest available test of
the derived-not-stored property** — [AT-D2-10](#at-d2-10-rebuild-equals-fold) asserts that a rebuilt
seat's state equals the incrementally folded one field for field. If it ever does not, some fold rule is
reading state a replay cannot re-read, and that rule is a defect by construction. ⭐ **The rule, stated
in full because the narrower form of it was read as the definition for as long as it stood alone
(`card#7582`): the fold reads only `events` and the durable inputs a rebuild does not destroy
(`seats`, `seat_board_task`).** Those two are inputs with their own writers — an operator act and
[§ 2.1](#21-processes)'s board poll — that `reset()` does not touch and a rebuild therefore re-reads
unchanged, which is why reading them is reproducible and reading a projection's own prior value is
not. `seats.species` (card#12443, [§ 6.13](#613-the-character-allocation--one-species-per-seat-allocated-at-creation-and-kept-for-life))
is such an input: written once by the seat's creation, never by the fold, never reset. ⭐ **Built,
card#13258: `intern_species` ([§ 6.4](#64-ddl)) is the same kind of input and the reason the intern's species is
not a `calls` column** — the fold writes it once, as find-or-allocate, and `reset()` does not delete it, so a
replay re-reads the species the live fold allocated and [AT-D2-10](#at-d2-10-rebuild-equals-fold)'s equality holds
for `subagents[].species`; an allocation that read the open `calls` of other seats and re-ran at replay would read
state a replay cannot re-read — this sentence's defect by construction — which is what the lookup-first write
avoids. **A helper that came back is reproduced** (card#16148): live, its call was closed by the sweeper, reopened by the
next command and renewed by the ones after; replayed, it is never closed and is renewed by each, so both reach the same
row and the same ceiling. The exception is a helper the sweeper let go whose later commands were folded over an hour after their
receipt ([§ 6.5](#65-the-fold)): until it comes back, and for good if it stopped or fell silent first, its live call keeps the ceiling the floor let
it go at, and the replay gives the call its last command's, or the one the end of a wait sets.
**`helper_returns` is a kept record, like `seat_state_transitions`**: a replay runs no sweep, so it
meets neither close a helper comes back from and could not write the absences again, and `reset()` leaves both alone. Two replay behaviours stated: a
call the SWEEPER closed (the orphan close or `quiesce()`, each an UPDATE
that writes no event) whose helper has started no command since is reopened by the replay with its species — the row is found — and, where the log holds no
close of it, closed again at the next sweep if its re-materialised `orphan_due_at` has passed or the seat is `offline`, so a closed
call's row IS drawn until then (one the sweep closed at its ceiling has that ceiling again; one `quiesce()` closed is drawn
for what is left of its 60 minutes); and the replay allocates afresh only for a call with no row — which, the migration having
backfilled every dispatch call then in `calls`, is the one gap [§ 6.7](#67-retention-and-purge)'s row bounds (a
spawn-first call whose `tool.start` was received late). `mezzanine:rebuild` runs no seed of its own. **What a wait did to a
helper's ceiling is reproduced** (card#16149), as the paragraph after the next states. *Read only `events`* would forbid [§ 4.2](#42-render-precedence)'s `render_state`, which has
been derived from `seats.retired_at` since this document was written; it is the narrower sentence
that was wrong, not the practice.

**After a wait has ended, the live row and the rebuilt row of every helper that was open at any moment of it hold the same
`orphan_due_at` and the same close**, but for the cases listed below. Live, the sweeper moved a kept helper's ceiling an hour at a
time and the fold then set it from the resolution's receipt; replayed, no sweep ran, and the same event sets the same value.
Which helpers it picks rests on what a replay writes as the live fold did — the requests' `opened_at` and `resolved_at`, the
launch, the commands' `opened_at` and `parent_call_id` — and on whether a command had been closed when the last wait ended, where
the two paths can hold different rows. Every close a command can be given, and how the rule reads it:

| The close | On a replay | Read as | The same on both paths |
|---|---|---|---|
| `server_orphan`, `server_offline` — the sweeper's | never written: the row is open, or takes a close below | no close, as an open row | yes |
| `server_session_close` — the fold's, at a `session.end` | written at the same event, also on a row the sweeper had closed live by then | no close | yes, and only because the rule's list holds it: `App\Fold\SignOfLife` has a list of its own, and `ServerClose::GUESSES` does not hold it |
| a `tool.end`, or a `subagent.stop` for a helper's own dispatch | written at its `event_time`, over an open row and over a close of the server's alike | the seat's close, compared with the wait's end | yes, but for the last case below |

Where a replay does not reproduce the live row, none of it defended: **while a wait is still open**, a kept helper has the ceiling
of its last command until the next sweep pass holds it again, and a stats run in those seconds counts it short; **a helper the
sweeper let go during the wait** is open after a replay until the next pass, and if its session then ended and the reporter's own
close of it was lost, its closed row has a later ceiling than the live one; **a request folded after the sweep closed a helper, and
received before that helper's ceiling**, renews it at its end on a replay only, unless a heartbeat had put the helper back by then; **a helper whose ceiling had passed and which no sweep had
closed when the request was folded** is held live and not renewed on a replay; **a helper let go because its seat's reporting was off** ([§ 4.6](#46-every-open-fact-has-a-ceiling)), when reporting is on again before
the wait ends, is open after a replay, where the end of the wait gives it 60 minutes from its receipt: the live row keeps its ceiling, and a repair
of the stats after such a rebuild counts the helper to the later one;
**a relabel that moves an earlier wait's end**, when it
arrives during a later wait, and **a command's close that arrives after a hold counted the command as unfinished**, stamped at or
before the last wait's end, are both read from the start on a replay.

Bounded honestly: a rebuild can only reconstruct what the retention window still holds. A seat rebuilt
after 14 days starts from the oldest retained event, so calls opened before the window are absent and
the seat derives from what it has — with `rebuild_truncated` counted and a transition row recording it,
rather than a silently shortened history.

**A `--since` the command cannot use is refused before anything is written.** It takes a UTC day, a time to
the minute, second or millisecond, or RFC 3339 ending in `Z`, and refuses every other value: MariaDB compares
a string it cannot read as a date as the earliest time there is, so a typing error would replay the whole
history under the name of a part of it. A valid `--since` later than the seat's newest event is refused too,
with that event's receipt in the message. It asks for a shorter window, and an empty one is not a window: the
cursor's clock is defined above by the oldest event about to be replayed, and with none the cursor would stay
at `0`, from which the live fold applies the whole retained history as new, counted and published.

### 6.7 Retention and purge

| Data | Retention | Derivation |
|---|---|---|
| `events` | **14 days** after `received_at` | the floor is the **10-day dedup window** (`D2-MUST` #3), because the dedup guarantee *is* the unique key on this table: an event purged early can be re-inserted by a re-send and would double-count. 14 = the floor + 4 days, and the margin is the purge job's own failure budget — the hourly job can be dead for four days before the guarantee is at risk, and a four-day outage of an hourly job is visible in `purge_last_run_at` ~96 times over |
| `batches` | **14 days** | aligned with `events` so a forensic question about an event can always reach its batch. D1 § 10.4's 24 h idempotency memory is a timestamp comparison, not a deletion ([§ 6.4](#64-ddl)) |
| `sessions`, `calls`, `attention_requests` | **14 days** after the row closed; open rows are never purged | a closed fact older than the log it was derived from cannot be re-derived, so purging it early would make a rebuild produce a *different* answer than the live fold — breaking [AT-D2-10](#at-d2-10-rebuild-equals-fold)'s equality for a reason that is not a defect |
| `intern_species` (⭐ built, card#13258) | **14 days** after `allocated_at` — an ordinary `Purge::PLAN` row placed after `events` (`WHERE allocated_at < boundary`, drained in `orderColumns()`'s declared order `allocated_at, seat_ref, call_id` over `ix_allocated`), on the event retention like every table but `feed_outbox` | the row is a durable input a rebuild re-reads ([§ 6.6](#66-rebuild-from-the-log)), so it should outlive the EVENTS that can replay its call: `allocated_at` is the server's instant in the transaction that wrote the row, at or after the `received_at` of the event that made the call an open dispatch and of every event of the call received before it. **The bound is not the `tool.start`'s:** at the spawn-first site the `subagent.spawn` made it, and the call's `tool.start` can be received later — up to the reporter's spool residency (D1 § 11.3) in the worst case — so a full rebuild inside that gap replays the `tool.start` with no row and allocates once afresh, a body drawn only while the replay leaves the call open (the plan's § 3.5 weighs it and declines a margin). An open intern loses its row only when it has been at work for 14 days: a helper that keeps starting commands has no age limit ([§ 4.6](#46-every-open-fact-has-a-ceiling)), and the longest measured ran 871 minutes. Past 14 days its species row is purged while it is drawn, and a rebuild then makes no row for it at all, its `tool.start` having been purged with that day's events. Not defended. A purge keyed on *the `calls` row is gone* was the first draft and is wrong: a `--since` rebuild drops the call while its events remain, the anti-join then drops the row, and a later full rebuild allocates the call afresh — and it fits neither `PLAN`'s one shape nor `purge_backlog_rows` |
| `seat_state_transitions` | **14 days** | the drill-down's history horizon; same number, one home |
| `helper_returns` | **14 days** after `returned_at` — a `Purge::PLAN` row after `seat_state_transitions`, drained in the order `returned_at, seat_ref, call_id` over `ix_returned` | a repair of the stats reads it with the `calls` row it belongs to, over the same history. Twenty rows in 14.1 days on the sample it was designed on (`plan-16148-helper-comes-back.md` § 2), so it is sized nowhere |
| `feed_outbox` | **60 s** after `created_at` | **the only transient table this document defines, and the only one whose retention is measured in seconds.** It is [§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq)'s stall bound plus one [§ 8.3](#83-the-websocket-delta-feed) heartbeat interval, each figure stated at its own section: a stream that resumes at the edge of its bound finds every row it may still deliver, and a stream past it has already been ended and never reads again — which is a property of WHERE the bound is checked, not only of its value: [§ 8.3](#83-the-websocket-delta-feed)'s handler tests it **before** its read, so a stream that was blocked longer than this retention ends instead of advancing its cursor over a row the purge took. Were the test after the read, this row's number would have to bound something no clock in the handler measures. It is **not** a replay buffer — no stream starts below the head it connected at ([§ 8.3](#83-the-websocket-delta-feed)) — so no reader ever needs a row older than the longest a reader may lag, and 60 s is that figure with the margin stated. **A row nobody consumed is the ordinary case** — no browser open, and the writers write regardless, as the heartbeat daemon always did — **and it is purged unread**: the fact it announced lives in `seat_state` and the projections and reaches a later reader at its snapshot. The one message class no store holds, the coordination objects, is lost to an absent reader exactly as § 8.5 already says it is lost to a dropped one. ⚠ **The predicate is the row's age and nothing else — never whether a stream read it** (card#9467). A row is readable the moment it commits ([§ 8.3](#83-the-websocket-delta-feed)), so a stream inside its stall bound has read it long before this |
| `coord_deliveries` | **14 days** after `received_at` | the digest store ([§ 6.12](#612-the-coordination-store)). The floor is GitHub's documented redelivery reach — **3 days** (DOCS-CITED 2026-10-23, `docs/design/COORD-STORE.md § 2.3`) — because D1 § 18.8 step 7's absorption *is* the unique key on this table: a digest purged earlier than GitHub can redeliver re-derives one real post as two. 14 = the same figure as `events`, chosen so the purge pass has one retention and the margin over the floor is 11 days of a dead purge job before the guarantee is at risk. This closes [D1 § 18.13](EVENT-SCHEMA.md#1813-what-this-section-does-not-establish) row 9. ⚠ It is the ONLY coordination table with history: a delivery's derived message rides `feed_outbox` for its 60 s and is held nowhere after ([§ 6.12](#612-the-coordination-store)) |
| `stats_5m`, `stats_dim_5m` | **90 days** after `bucket_start` | the operator's ruling of 2026-12-29 (card#16028): five-minute detail for 90 days. Each hour is written with its last bucket, so the detail goes after its hour is kept. `--retention-days` does not reach them |
| `stats_1h`, `stats_dim_1h`, `stats_coverage_5m`, `stats_gaps` | **never** | the same ruling: hourly totals for good, with how much of each hour was collected ([§ 6.8](#68-sizing) sizes them) |
| `cache`, while the application's cache is the framework's `database` store | **its own `expiration`**, a Unix second on the row | not history: a rate limit's key carries its window ([§ 9](#9-read-side-authentication), [D1 § 12.3](EVENT-SCHEMA.md#123-rate-limits)), so a finished window's key is never read again, and that store drops an expired row only when its own key is read. The store has no prune of its own, so the pass deletes the rows whose `expiration` is at or before now — the store's own test for an expired row. Every live entry stays, a limit still running included. It is not a `Purge::PLAN` row, `--retention-days` does not reach it, and with any other cache store the step does nothing |
| `seat_state`, `seat_counters`, `global_counters`, `seat_predicates`, `installs`, `seats`, `feed_tokens`, `coord_hooks`, `coord_hook_secrets` | **never** | current state and monotonic counters. A seat row outlives its events deliberately: a provisioned seat that has never reported must render, not vanish. A **retired** seat is likewise never purged; it drops out of the read surfaces **at** `retired_at` by a query filter (card#9078), not by a deletion ([§ 4.10](#410-retirement-is-a-rendered-state)), so an operator question about why it went can still be answered |
| `seat_board_task` | **never**, like `seats` | **Not traffic-bounded**: one row per mapped, unretired seat, so the population is the fleet and not its traffic. Purged by nothing; a row leaves in exactly two ways, both of them operator acts with a writer named — any write of `seats.board_user_id` by the seat→board-user command, `--clear` or `--board-user`, and the seat's **retirement**, which deletes it in the transaction that sets `retired_at` ([§ 2.1](#21-processes), [§ 4.10](#410-retirement-is-a-rendered-state)) |
| `floors`, `building_layout`, `authored_revisions` | **never** | **Not traffic-bounded**: a row is written by an operator's save in the admin console and by nothing else, so the population is the number of times a person pressed *save* — [§ 6.11](#611-the-authored-building-store--room-maps-the-layout-and-their-revisions) sizes it — and a revision purged is exactly the prior layout the recovery rule there exists to keep retrievable. Purged by nothing; a room's map is **removed** by a revision that records the removal, never by deleting its history |

**The retention chain, stated as one inequality because all three numbers move together:**

```
spool residency  8 days   (D1 § 11.3, the oldest event a seat can still deliver)
      <  dedup window  10 days   (D2-MUST #3)
      <  event retention 14 days  (this document)
```

If any of the three moves, all three are re-checked in the same change. A retention below the dedup
window silently re-ingests re-sent events as new ones — the single most confusing possible corruption of
a timeline, and the reason D1 states the first half of this chain at all.

**The coordination digest's chain is the same shape with the vendor at the far end** (card#12239):

```
GitHub redelivery reach  3 days   (DOCS-CITED — the oldest delivery an operator can still redeliver)
      <  digest retention   14 days  (this document, `coord_deliveries`)
```

The first figure is GitHub's and nothing here can move it; if the vendor lengthens it past the second,
the digest retention moves with it in the same change, and `App\Sweep\Purge`'s guard is extended to
refuse a pass whose digest retention is below the reach it is pinned to.

**The stats job's position is a fourth line, and it holds the purge rather than being held by it**
(card#16028). No row derived from `events`, or replayed with them, is deleted while the stats job may
still read it:

```
deleted up to   min( now − retention ,  stats_collected_through − 60 min )
```

`events`, `intern_species`, `batches`, `sessions`, `calls`, `attention_requests`,
`seat_state_transitions` and `helper_returns` are held at that one instant together, because a closed fact purged before its
log makes a rebuild answer differently from the live fold. A `calls` row also waits for its
`closed_received_at`, since its retention column is the agent's clock. The 60 minutes is how far back a
run reads: the `offline_quiesce` transition that ended a helper whose ceiling is still to come when the stretch
starts. That transition follows 15 minutes without a batch, and it bounds only a helper that has not come back since, so it
is less than 45 minutes older than the stretch. A wait for a person keeps that true: the sweeper's hold writes a ceiling at
most an hour ahead ([§ 4.6](#46-every-open-fact-has-a-ceiling)), and the end of a wait leaves a call closed on a guess alone
([§ 6.5](#65-the-fold)). A rebuild of that agent can move the ceiling later
([§ 6.6](#66-rebuild-from-the-log)); the transition is then held by the retention alone. While the job runs, the
retention always wins. When it has stopped, the store grows and says so twice: `fleet.stats` is
`stalled` ([§ 8.2.4](#824-the-fleet-health-object)), and `purge_backlog_rows` counts the held rows,
because the backlog is counted against the retention alone. The same counter rises during the first
fill of a host with 14 days of history, for the hours the fill takes. A host that has never collected
has no position and purges on retention alone.

**Purge mechanics.** `DELETE FROM events WHERE received_at < ? ORDER BY received_at, id LIMIT 5000`, looped until it
deletes fewer than the limit or a **60-second wall-clock budget** expires, then the next table. Bounded
batches keep the transaction and the binlog small and keep the store responsive during the pass; the
budget means a purge that cannot keep up **falls behind visibly** (`purge_backlog_rows` is counted)
rather than holding a long transaction. `cache` follows the plan's tables on a range over `expiration`,
within the same budget and counted in the same backlog. `feed_outbox` is in the pass on the same `created_at` range
scan; against the hourly cadence its rows linger up to an hour past their 60 s, which at the 50-seat
ceiling is 13,916 × 50 ÷ 24 = 28,992 rows (~11.6 MB at ~400 B a row — both figures in
[§ 12](#12-every-number-and-where-it-comes-from)) and is never read
by anything: the handler's poll is one statement whose plan is a covering `ix_created` range over the rows
still inside the lag (their `MIN(id)`, materialized), an `eq_ref` on the primary key back to that holding row, a
primary-key range from its cursor, and an in-memory temporary table sorted over the returned rows only — so it is
unmoved by the rows behind it (EXPLAIN on MariaDB 11.8.6 over 20,000 rows: 0.40 ms, card#9467 review round 2). Table-size alarm: `events` past **20 GB** raises
`store_size_alarm` — that is ~2.9× the 50-seat 14-day figure of [§ 6.8](#68-sizing), so it can only
fire on a fleet much larger than planned or a purge that has been dead for a long time, either of which
is worth a human.

**Each table is deleted in the order of its retention index's own key** (card#9466): the columns of the
index that leads with the retention column, then `id` — `received_at, id` above, and on `calls` the
whole `ix_orphan` key, `closed_at, orphan_due_at, id`. `App\Sweep\Purge` declares the order per table,
and its test derives each key from `information_schema.STATISTICS` and reds when a declaration stops
matching it. The order does two jobs. It deletes the oldest rows first, so a pass the budget interrupts
has deleted a prefix of the expired rows and every row it kept is at or above every row it deleted.
And it keeps a backlog's batches cheap: the `WHERE` is a range on that index, and an `ORDER BY` on the
same key lets the engine read 5,000 rows off it in order and stop, where `ORDER BY id` over that range,
at the sizes measured here, made it read and sort the whole expired range for every batch. Measured on MariaDB 11.8.6 against each
plan table at 200,000 rows with half of them expired (card#9466 review round 1, 2026-09-14): with
`ORDER BY id`, `EXPLAIN` showed the retention index as a range over the whole expired range plus
`Using filesort`, and a table's first batch took 532–1,140 ms; ordered by the key, it showed the same
range estimated at 5,000 rows with no filesort, and the first batch took 96–247 ms. The plans held at
1,000,000 rows with half expired, measured on `events` and `calls` only: 2,406 and 3,738 ms by `id`
against 190 and 560 ms by the key. With 5 % expired the plans split the same way, but the timings did
not separate consistently table by table (107–467 ms against 90–332 ms). Below those sizes the plan
`ORDER BY id` gets depends on the rows present: with half expired it walked `PRIMARY` instead on
`calls` at 2,000 rows and on `events` at 20,000.

### 6.8 Sizing

All of it derives from D1's own volume estimate, which is itself an estimate: **18,356 events/seat/day
at the ceiling** ([D1 § 6.0](EVENT-SCHEMA.md#60-conventions-and-how-harness-payloads-are-read)). No seat
has been instrumented yet, so every figure below inherits that uncertainty and is re-derived from the
first week of live data.

| Quantity | Value | Derivation |
|---|---|---|
| `events` row cost | **~756 B** | clustered row 479 B (columns 449 B + ~30 B InnoDB header) × 1.05 fill, plus the secondary index entries of `uq_dedup`, `ix_seat_seq`, `ix_seat_recv` and `ix_fold` totalling 153 B × 1.5 for B-tree fill and per-entry overhead (below), plus ~24 B **measured** for `ix_purge` (below) |
| `events` per seat-day | **13.9 MB** | 18,356 × 756 B |
| projections per seat-day | **~2.2 MB** | calls ~3,000 × 300 B, transitions ~1,400 × 160 B, sessions/attention/heartbeat-derived ~1,740 × 200 B, each × 1.4 for indexes; plus `ix_purge` measured on transitions, 1,400 × 24 B, and on sessions at most 1,740 × 29 B — a bound, because the 1,740 blends three row populations this section does not split; plus `ix_step` measured on calls, 3,000 × 36 B. 2.20–2.25 MB |
| **total per seat-day** | **~16.1 MB** | the two above |
| **per seat, 14 days** | **~225 MB** | × 14 |
| aimla today (4 seats) | **~0.90 GB** | × 4 |
| a plausible fleet (12 seats) | **~2.7 GB** | × 12 |
| a large fleet (50 seats) | **~11.3 GB** | × 50 |
| `feed_outbox`, lingering between purges | **~11.6 MB** | ≤ 1 h of ceiling traffic between hourly purges ([§ 6.7](#67-retention-and-purge)): 13,916 × 50 ÷ 24 = 28,992 rows × ~400 B, both in [§ 12](#12-every-number-and-where-it-comes-from). Transient, and outside every per-seat-day figure above |

**Transitions are sized from the render-change rate, not from the delta rate**, and the two are
different populations by construction ([§ 6.5](#65-the-fold)): a transition row is written when
`render_state` changes — plus the rows a rule writes for its own cause with no render change, which
are rare enough (a fold error, an operator retire) to leave the sizing below unmoved — while a delta
is emitted whenever a **version-bearing** field of the
[§ 8.2.1](#821-the-seat-state-object) object moves ([§ 6.5](#65-the-fold) names the set). At D1's ceiling a seat's render changes are
~1,200/day of turn boundaries (each `turn.start` enters `working`, each `turn.end` leaves it) plus
~200/day of attention edges plus a handful of staleness and ceiling transitions — **~1,400/seat/day**,
against 13,916 deltas. An earlier draft sized this table at the delta rate; the error was conservative
(it over-sized the store by 1.7 MB/seat-day) but it made two rows of
[§ 12](#12-every-number-and-where-it-comes-from) claim a derivation they did not have.

**`ix_purge`'s cost is measured, not modelled** (card#9466). The purge's retention index on `events`,
`batches`, `sessions` and `seat_state_transitions` ([§ 6.4](#64-ddl), [§ 6.7](#67-retention-and-purge)) was
added to a copy of each table holding 200,000 rows on MariaDB 11.8.6, by the migration's own
`ALTER … ADD INDEX …, ALGORITHM=INPLACE, LOCK=NONE`, and `information_schema.TABLES.INDEX_LENGTH`
was read after `ANALYZE TABLE` before and after (2026-09-14). The growth was ~24 B per row on `events`,
`batches` and `seat_state_transitions`, whose retention column rises with insert order, and ~29 B per
row on `sessions`. That figure already includes the B-tree's fill, so no × 1.4 or × 1.5 is applied to
it; `batches` is costed nowhere in this section and moves no figure. `sessions.ended_at` is written when a session closes
rather than at insert, so its index is maintained out of order in service, and its live figure may sit
above the one built here.

**`ix_step`'s cost is measured the same way** (2026-12-23, MariaDB 11.8.6, a table shaped as `calls` holding
450,000 rows across 14 seats): the migration's `ALTER … ALGORITHM=INPLACE, LOCK=NONE` took 19 s on a loaded host
and added ~36 B per row, and a second connection inserting into the table throughout wrote 3,440 rows while the
index was being built, its longest wait 0.23 s.

**The 153 B index-entry figure is taken to cover `uq_dedup`, `ix_seat_seq`, `ix_seat_recv` and `ix_fold`** — every
secondary index `events` carried before `ix_purge`, all of them in [§ 6.4](#64-ddl)'s DDL since this
section was first written. Until card#9466's review round 1 this section counted them as three. Like
the 449 B column sum, the figure has no written per-index derivation, so which indexes it covers is
inferred from a measurement, not recovered: a copy of `events` holding 200,000 rows on
MariaDB 11.8.6, spread across 50 seats with a pseudo-random 26-character `event_id`, read those indexes
at ~216 B per row from `mysql.innodb_index_stats` page counts after `ANALYZE TABLE` (2026-09-14),
against the model's 153 B × 1.5 ≈ 230 B, and the same indexes without `ix_fold` at ~187 B. No figure
moves. The same read put `ix_purge` at ~24 B per row, as above.

⚠ **The `data` bytes in the row cost above were modelled on a BINARY `JSON` column, and MariaDB's
`JSON` is an alias for `LONGTEXT` ([§ 6.1](#61-deployment-posture)).** How the two compare, in
stored bytes and in read/write cost, is **UNSOURCED** — neither vendor isolates the whole-column
access pattern this schema uses, and no benchmark has been run. That is a measurement this
document does not have rather than a parity it is claiming, and it closes the same way every
other figure here does: re-measured against the real table at provisioning.

Read the shape rather than the digits: at the fleet sizes this product is for, the entire store fits in
a few gigabytes, so **no design decision here is made for storage reasons** — not the retention window,
not the JSON column, not the transitions table. The one number that would change that is the seat count,
and it scales linearly with a re-derivation that is one multiplication.

**The stats tables are a separate, small store, measured** (2026-12-28, MariaDB 11.8.6, the first fill
of 12 invented agents reporting without a break for 14 days, `information_schema.TABLES` after
`ANALYZE TABLE`): `stats_5m` 120 B a row, `stats_1h` 122 B, `stats_dim_5m` 66 B, `stats_dim_1h` 97 B,
`stats_coverage_5m` 36 B. At 288 buckets an agent-day and the fixture's 2.5 labels a bucket, 12 agents
hold ~90 MB of five-minute rows at 90 days and add ~54 MB of hourly rows and ~4 MB of coverage a year;
an agent that is away for part of the day holds less. `ix_dispatch_closed` measured ~26 B a `calls`
row on 504,000 rows and took 0.6 s to build on that unused table.

**`seat_board_task` moves no figure in this section.** It carries at most one row per seat — a
population bounded by the fleet, not by traffic — so at the 50-seat scale sized above it is under a
single page. It is stated rather than omitted, because a table absent from a sizing section reads
as a table nobody costed.

**The authored building store moves no figure here either, and [§ 6.11](#611-the-authored-building-store--room-maps-the-layout-and-their-revisions) costs it
where it is defined:** its rows are operator saves, bounded by a person's patience and not by the
fleet's traffic, and each is at most the console's 512 KiB write bound.

**Tool-checked vs hand-verified.** The per-seat-day and per-seat figures are **hand-verified** from the
row-cost model above, and they are the largest block of hand-verified arithmetic left in this document.
`tools/design/verify-fleet-state.py` checks that each of them appears at the
[§ 12](#12-every-number-and-where-it-comes-from) row that cites this section — it does **not** re-derive
the row-cost model itself, because the 449 B column sum and the 153 B index-entry figure are properties
of a MariaDB host that does not exist yet ([§ 6.1](#61-deployment-posture)). Both are re-measured at
provisioning against the real table, which is when they stop being estimates; the closure act is stated
here rather than left implicit. `ix_purge`'s per-row cost is the one term that is measured rather than
modelled, on copies of the tables and not on a live one, so it is re-measured at provisioning with them.

### 6.9 Migrations on a live `events` table

`events` is the largest table and the ingest writes it on the request path, so a blocking `ALTER` is an
ingest outage. Three rules, and the first one is the one that gets skipped:

1. **Every migration on `events` states its algorithm in a comment and the deploy checks it** —
   `ALGORITHM=INSTANT` for an added nullable column at the end (MariaDB 10.3.2/10.4 by
   operation, well under
   [§ 6.1](#61-deployment-posture)'s floor, and with no MySQL-style 64-row-version ceiling forcing a
   later rebuild), `INPLACE` for a
   secondary index. Anything that would be `COPY` does not ship as a migration; it ships as a documented
   maintenance-window operation or not at all.
2. **A projection change needs no `ALTER` on `events` at all** — add the column to the projection, then
   `mezzanine:rebuild`. That is the payoff for keeping `data` opaque and the projections derived.
   ⚠ **A column the recompute writes on every pass needs no rebuild to be filled, and `longest_call_ref`
   (card#12113) is one:** its migration adds the column and backfills nothing, because `StateRecompute`
   writes it on every pass that writes `current_call_ref` and the sweeper recomputes every seat once per
   `Sweep::CADENCE_S` ([§ 2.1](#21-processes)) — so the first sweep pass after the migration fills
   every seat it does not find held (one it finds held is filled by the next
   pass, or by its own next folded event), and the fingerprint change delivers `longest_open_call` on a
   delta. Until then a seat with an open call publishes `longest_open_call: null` beside a non-zero
   `open_calls` — the one window in which [§ 8.2.1](#821-the-seat-state-object)'s "`null` exactly when
   `open_calls` is 0" does not hold. A backfill in the migration would be a second copy of
   `StateRecompute`'s ordering, free to disagree with it; `mezzanine:rebuild` re-derives the column from
   the log as it does `current_call_ref`. `step_call_ref` ([§ 4.11](#411-the-step--what-the-main-agents-latest-command-is))
   is a second one: null until the first pass, and filled by it with no new event.
3. **New columns are nullable and additive.** Backfills run in the same bounded-batch shape as the
   purge, never as one statement.

### 6.10 Durability posture

**Two populations in this store are irreplaceable, and they differ in how long their value lasts:
`events`, whose value expires in 14 days, and — since card#9208's reversal of 2026-09-12 — the
authored building documents of [§ 6.11](#611-the-authored-building-store--room-maps-the-layout-and-their-revisions), whose value does not expire at all.**
Everything else is derived and rebuildable ([§ 6.6](#66-rebuild-from-the-log)). So the honest position,
stated rather than assumed:

- **Total loss of the store** costs the retained history and nothing structural. Seats keep reporting;
  the fleet re-derives from the events that arrive after the loss, and seats that still hold spool
  (≤ 8 days, [D1 § 11.3](EVENT-SCHEMA.md#113-rotation-and-the-overflow-policy)) re-deliver what they had
  not yet sent. Within minutes the floor is correct again and within a day the drill-downs are useful
  again.
- **Total loss of the store also loses every authored floor, and nothing re-derives one** — no seat
  reports a wall. What stands between an operator and redrawing the building is
  [§ 6.11](#611-the-authored-building-store--room-maps-the-layout-and-their-revisions)'s export (a `.tmj` in the operator's own hands, and the repository's
  shipped default where a room was re-vendored from one) and the backup decision below.
- **Backups are therefore an operational choice for the fleet's derived state, and the difference
  between an incident and a loss for the authored documents.** This document still does not specify
  one. What it does specify is that the *decision* is recorded at provisioning
  ([§ 14](#14-open-questions-for-the-review-loop) item 6) rather than discovered during an incident —
  and that item now says what the decision covers.
- **What is not survivable is a silent partial loss** — a store that returns some seats and not others.
  That is why the snapshot read fails closed ([§ 2.2](#22-fail-posture-per-path)) rather than serving
  what it can reach.

### 6.11 The authored building store — room maps, the layout, and their revisions

⭐ **Operator ruling, card#9208 (2026-09-12)**, reversing the same card's ruling of 2026-09-09 —
[§ 13](#13-decisions-taken-revisable-at-review) row 38 carries the reversal, its alternatives and its
cost; this section is the **store** half of it and [§ 8.7](#87-the-building-surface--the-layout-the-room-maps-and-the-message-that-says-one-changed) is the **read** half. What
an operator authors in the admin console — one Tiled document per **room** (an `installs` row, card#9267;
⭐ created, named and retired in the console's Rooms module since card#13117, `App\Building\Rooms`) and
one **building layout** (which rooms share a floor, each room's form, a floor's name — the slug of which is
its web address since card#13117 — and its former addresses, and, since
card#9292, the floor **plan**: each room's position and a floor's hallway —
[FLOOR.md § 4.6](FLOOR.md#46-the-building-layout)'s document) — is served to the floor at runtime,
and the console is the source of truth for both. The DDL is in [§ 6.4](#64-ddl)'s block, under its
own heading, so that the one gate that reads that block reads these tables too.

**These rows are the second irreplaceable population in this store, and the fold never reads them.**
[§ 6.6](#66-rebuild-from-the-log)'s rule is untouched: the fold reads `events` and the durable inputs
a rebuild does not destroy, and none of these three tables is among them — a wall is not a fact any
seat reported, and `render_state` does not depend on where a desk is drawn. What changes is
[§ 6.10](#610-durability-posture): a total loss of the store now loses every authored floor, and no
replay brings one back.

**Every save is a revision, and a prior layout IS retrievable after a bad save — designed, because the
ruling owes it and *the database is the record* is not an answer.** The reversed build-artifact shape
had four things for free — a diff, a review, a revert and a blame — and this store gives back three of
them and says which one it does not:

| Lost with version control | What stands in its place | Recovered? |
|---|---|---|
| **revert** | `authored_revisions` is append-only: a save inserts revision N+1 for its `(kind, subject)` and points `floors.map_version` — or `building_layout.layout_version` — at it in one transaction. A **restore** is a new revision whose `document` copies revision K's, with `restored_from = K`; history is never rewritten, and *undo the restore* is itself a restore. A **removal** is a revision with `document NULL`, so a removed map is as retrievable as an edited one, and the room renders the shipped default until it is authored again | **yes**, to any prior revision |
| **blame** | `authored_by` and `authored_at` on every revision — the console session's user, the same value `floors.updated_by` already records | **yes** |
| **diff** | the console shows two revisions side by side and names what moved: the tile layers whose data differ, the desk count `S` before and after, and a line diff of the two documents pretty-printed. A CSV-encoded map is reviewable in a diff — [FLOOR.md § 10.1](FLOOR.md#101-the-manifest-and-the-two-gates) clause 3 chose CSV partly for that — and the store keeps the document byte for byte, so the diff is of what was authored | **yes**, read in the console rather than in a pull request |
| **review** | **not recovered, and stated.** There is no approval step: every account that can reach the console is an operator (the console's own rule, card#9070; card#9415 keeps observers out of it), so no second person stands between a save and the floor. What stands in its place is weaker and is named exactly — the console **previews** a document with the floor's own renderer before it is saved ([FLOOR.md § 10.3](FLOOR.md#103-the-floor-map)) — ⚠ a stand-in not yet built: the renderer exists ([FLOOR.md Appendix B](FLOOR.md#appendix-b--what-an-implementer-builds-from-this) rows 7 and 14) and the console does not yet preview with it, so until it does the revert below is the only thing between a bad save and every viewer, and that is said rather than implied — and the revert makes a wrong save cost one restore rather than a redeploy | **no** |

**The write path, stated once.** The admin console is the only writer of all three tables — its
**floors** module (card#9085) writes a room's map, and the layout is written by its **building layout**
module (card#9208's build slice 1) and, since card#13117, by its **Rooms** module (a room placed at its
creation, a room taken off its floor at its retirement); all of them go through the one serialised path
below — and one save is one transaction.

⭐ **Two writes of the layout, and each decides against the document it replaces (card#13117).** A console
ACTION — a room's placement, a retirement's removal, and the Floors module's acts (a floor's creation, rename,
theme, forgotten alias and placed room, `plan-13117-seat-identity.md § 5.5`) — goes through **`Layouts::amend()`**,
the one writer for them: inside the lock below it reads the CURRENT document — refusing by name, with the store
unchanged, a stored document the reader refuses, which the textarea or a restore repairs — hands it to the
action's edit, validates the result exactly as a
save is validated, refuses a no-op, and writes one revision, so a decision about the document is never taken
against the one a form was rendered from. The **textarea** replaces the whole document, so it is held to the
same rule by a **compare-and-swap**: its form carries the `layout_version` it was opened at, and a save whose
base is not the current version is refused by name — *the layout changed since you opened it (revision N is
current; you edited from M): reload and re-apply* — with the store unchanged. An action and a textarea save
can race in either order, and the loser is told. Both writes, and a **restore**, also refuse a layout that
places a room the store holds as **retired**: a room's retirement takes it off its floor in the same
transaction, so no stored layout places one, and the refusal is a rule of the WRITE only — no load can meet
one.

One save is one transaction: validate the document — a room map by
`App\Floor\FloorMap`, whose refusals [FLOOR.md § 10.3](FLOOR.md#103-the-floor-map) states, and, at
its save and its restore, by `App\Floor\DeskSlots`: two `desks` objects whose half-open rects
intersect, or one smaller than the furniture box, refused naming them
([FLOOR.md § 14](FLOOR.md#14-open-questions-for-the-review-loop) item 28(1), since Appendix B row 14's
slice C), the revision then recording the box it passed in `furniture_box`. That one is a rule of the
WRITE and never of the reader: a stored map a later box fails — or one stored before the column, whose
`furniture_box` is NULL, validated against no recorded box — stays current and on the floor and is
listed on the console's room index until its author saves one that passes; the layout
by `App\Building\BuildingLayout`, whose refusals [FLOOR.md § 4.6](FLOOR.md#46-the-building-layout)
states — since card#9292 the floor plan's among them: a placed room's `origin`; a planned floor's
`hallway`, held to `App\Floor\FloorMap`'s rules with its `desks` layer refused rather than required;
and **two rooms on one floor whose footprints would intersect** — share a pixel; a shared edge is
not an intersection, [FLOOR.md § 4.6](FLOOR.md#46-the-building-layout) — computed from each room's
current extent: the grid of its authored map, else of the default this store's read half answers for
it. A layout **restore** is checked exactly as a save is, against today's room maps and not the ones
revision K was checked against, so *undo* cannot re-create an overlap a later map made. ⚠ **That last
refusal has a SECOND write site**: a room map's save, restore or removal changes the room's extent, so
on a planned floor it is checked against the current layout in the same transaction and refused by
name, naming both rooms, before any revision is written. **Both paths take the `building_layout`
current row `FOR UPDATE` first**, so a layout write and a room-map write serialise and neither can pass
its check against a state the other is replacing — the coupling
[FLOOR.md § 13](FLOOR.md#13-decisions-taken-revisable-at-review) row 32 prices — insert the `room_map` or `building_layout` revision, write the current row, commit, and **on
commit** publish [§ 8.3](#83-the-websocket-delta-feed)'s `room.map` or `building.layout`. A save that
fails validation writes nothing and publishes nothing. A save whose document is byte-identical to the
current revision is refused as a no-op rather than minting an empty revision, so a revision always
records a change. A **removal** deletes the room's `floors` row and inserts its `document NULL`
revision in the same transaction — `floors` holds only rooms with an authored map current, and the
revision log is the history — so [§ 6.7](#67-retention-and-purge)'s *purged by nothing* is a claim
about the log, and the current table is a projection of it. **Existing rows are not orphaned by the
amendment:** the migration that adds `map_version` seeds one `room_map` revision 1 per `floors` row
from the row's own `map`, `updated_by` and `updated_at`, so the invariant *no current row without a
revision behind it* holds from the first migration onward. A `room_map` revision's `subject` is the room's `install_id`; a `building_layout`
revision's is the empty string, and the DDL says why that can never name a room.

**Export, and the way back into version control.** The console serves any revision as a `.tmj`
download. That is the operator's own copy against a lost store, and it is how an authored room becomes
the repository's **shipped default** ([§ 8.7](#87-the-building-surface--the-layout-the-room-maps-and-the-message-that-says-one-changed), [FLOOR.md § 10.3](FLOOR.md#103-the-floor-map))
— vendored under `resources/floor/` with its `docs/ATTRIBUTION.md` row, where it regains the diff, the
review and the blame the store cannot give. The two homes are not two truths: the store is what a floor
renders, and the repository is what a room starts from.

**Retention and size.** All three tables are retained forever ([§ 6.7](#67-retention-and-purge)). The
population is not traffic-bounded — a row is an operator pressing *save* — and a document is at most
**512 KiB**, the console's write bound ([§ 12](#12-every-number-and-where-it-comes-from)) — the layout
document included, its hallways and all (card#9292): at the ~25 KB a CSV-encoded map realistically
costs, that is on the order of twenty planned floors' hallways before a layout save is refused by the
bound, and the refusal names it. A thousand
saves across a building would be under half a gigabyte at the bound and, at a realistic ~25 KB per
CSV-encoded map, about 25 MB; [§ 6.8](#68-sizing)'s figures do not move.

### 6.12 The coordination store

**This is the slice [D1 § 18.13](EVENT-SCHEMA.md#1813-what-this-section-does-not-establish) rows 8–9
and [§ 14](#14-open-questions-for-the-review-loop) item 14 handed to *"the slice that designs the
coordination store"* — card#12239's design, 2026-10-23, revised at its design review r1 and re-scoped
the same day by the operator's ruling that the floor shows message animations and NO held coordination
state.** The problem, the fleet-specific findings, the failure modes, the plan and the operator
questions are `docs/design/COORD-STORE.md`'s; this section owns the store's rules, because this document
owns the store ([§ 1.1](#11-what-this-document-owns)). The tables are [§ 6.4](#64-ddl)'s three; their
retention is [§ 6.7](#67-retention-and-purge)'s; the receipt is [§ 2.1](#21-processes)'s process row and
[§ 2.2](#22-fail-posture-per-path)'s posture.

**What the store holds, and what it deliberately does not.** It holds the **bindings** (`coord_hooks`),
their **secrets** (`coord_hook_secrets`) and the **digests** of the deliveries it derived from
(`coord_deliveries`) — and no thread, no post and no membership. ⭐ **Operator ruling, 2026-10-23
(card#12239 r2)**: *"I do not want to show the open connection because there are too many open
connections. I only want to show the message animations."* Every render the floor makes of a coordination
fact is an **edge** fired by one `coord.round` as it arrives ([FLOOR.md § 5.7](FLOOR.md#57-the-coordination-thread-line)),
so nothing on this plane is read after the message is delivered: a just-loaded page has nothing to be
told (a snapshot never animates, [FLOOR.md § 6.5](FLOOR.md#65-a-snapshot-never-animates)), and a
long-lived page holds nothing but the identities it has already drawn. An earlier draft of this
section designed a thread store, a lifecycle rule and a backfill endpoint for the thread line that
ruling retired; they are recorded at [§ 13](#13-decisions-taken-revisable-at-review) rows 52–58 as
withdrawn, and nothing of them is built.

**One writer, one transaction, the request's — and the primitive that makes two concurrent writers
safe is named, because a check-then-insert is not one (r1 F3).** After
[D1 § 18.8](EVENT-SCHEMA.md#188-receipt-the-endpoint-its-authentication-and-its-validation-order)
steps 1–8 have admitted a delivery:

1. `SELECT 1 FROM coord_deliveries WHERE hook_ref = ? AND digest = ?` — present ⇒ `202` with `status: "duplicate"`,
   `coord_delivery_duplicate`, nothing else happens. A cheap read for the common retry case; it decides
   nothing on its own, because step 2 re-asks under the key.
2. `App\Feed\Outbox::transaction($work, attempts: 3)` — the primitive every other writer of this plane
   already uses ([§ 8.3](#83-the-websocket-delta-feed)), with its own retry from a clean rollback on a
   concurrency error (`1020` / `1205` / `1213`; card#9466), three attempts in all. Inside it:
   **`INSERT … ON DUPLICATE KEY UPDATE id = id` the `coord_deliveries` row under its `(hook_ref,
   digest)` key and read the affected row count** — `0` means a byte-identical twin for this binding
   committed first, and this request answers `202`
   `status: "duplicate"` and enqueues nothing (⛔ never `503`: a lost race is not a fault, and GitHub
   would not retry it); derive the `coord.round`(s) per [D1 § 18.7](EVENT-SCHEMA.md#187-coordround)
   with the binding's `scope` and install (or none) copied onto each — a fleet-scope binding's outbox
   rows carry `install_id NULL` and `FeedMessage::installId()` answers `null` for them; enqueue them;
   commit — the outbox rows last, by the primitive. Two **distinct** deliveries share no row, so the only
   contention between them is InnoDB's own — a gap lock on an adjacent unique-index entry under
   concurrent inserts — which is a `1213` the three attempts absorb; *never contend* would overclaim
   (r2 residual).
3. Any throw ⇒ rollback and **no digest**, which is what makes GitHub's Redeliver a real second chance
   (D1 § 18.8 step 9): a store fault answers `503 server_error` with `detail` `store_contended` or
   `store_failed`, and any other fault `500 server_error` with `detail` `internal` —
   [§ 2.2](#22-fail-posture-per-path)'s ingest-write shapes, reused. ⛔ **No path logs the statement's
   bindings.** A `QueryException` carries its bindings into `storage/logs`, and the **outbox insert's**
   bindings are the serialized `coord.round` — body-derived names D1 § 18.10 says no diagnostic path may
   print (the digest insert's bindings are the digest alone); the receipt catches every `QueryException`
   and rethrows `App\Coord\StoreFault` carrying the SQLSTATE, the driver code and the delivery
   **digest** and nothing else — **and no `previous`**, since a chained exception reports its bindings
   through the chain — which is `App\Ingest\ServerFault`'s discipline one route over.

**The message object is the whole of what crosses to a reader.** `coord.round` carries the post's
identity, its scope and install, its origin, its address and its `targets` — `null` on a broadcast
([§ 8.3.3](#833-the-coordination-objects)); the floor resolves origin and `targets` to desks through the
declaration the scope selects and fires its edges. ⭐ **`coord.thread` is derived from nothing and
published to nobody since the ruling** ([§ 8.3](#83-the-websocket-delta-feed)'s row says so): every
fact on it — lifecycle, membership, subject — is a held fact, and the floor holds none. Its D1 § 18.6
derivation and its [§ 8.3.3](#833-the-coordination-objects) table stand as the specification a future
consumer would read, and `feed_outbox.t` keeps the member so that no migration is needed to publish
it again.

**What this store deliberately is not.** It is not rebuilt by `mezzanine:rebuild` and it keeps no log
to rebuild from: D1 § 18.10 forbids storing the raw delivery, the digest is the only trace a delivery
leaves, and GitHub's 3-day Redeliver is the only replay. It mints no seat state, moves no
`state_version` and is read by nothing in [§ 4](#4-the-seat-state-model) ([§ 4.8](#48-what-may-never-mint-a-state)'s
row). It holds no GitHub credential: the binding is written by an operator command and the hook is
registered on GitHub's side by the operator or with the operator's go (`docs/design/COORD-STORE.md § 3.2`,
§ 10 NQ1), which is D-10 kept. A binding holds at most **two** unrevoked secrets, and
`coord-hook:issue --hook` **refuses** a third until one is revoked (r1 F16) — the overlap is a rotation,
not a ring. A **revoked** binding keeps its row (its digests reference it) and does not block issuing
the same repository again — [§ 6.4](#64-ddl)'s `active_key` (r3 MINOR-4). And it holds **no text, no membership, no event name, no action and no delivery identifier of any
fleet's threads**. For the fleet binding, the whole of what Mezzanine retains of a shared private
repository is — column by column, so the sentence is exactly as true as [§ 6.4](#64-ddl)'s DDL
(r3 MINOR-3): in `coord_deliveries`, **one row per derived delivery with four columns** — a row id, the
binding's id, a 64-byte SHA-256 of the signed body, and the time it was received — for 14 days; in
`coord_hooks`, the binding row with the repository's name, its scope and its `shared_identity` flag —
and **no roster**: the `all` expansion a copied identity set would serve is specified and not derived
(card#12239 r5), so no list of any fleet's agent identities is stored; in `coord_hook_secrets`, the hook's secret, encrypted; and on the feed, transiently,
each post's addressing — delivered to open streams within seconds and resident in `feed_outbox` until
the **hourly** purge removes rows older than 60 s, so for up to about an hour ([§ 6.7](#67-retention-and-purge)).
That list is what [§ 10](COORD-STORE.md#10-operator-questions)'s NQ1 asks the fleet to agree to.

---

### 6.13 The character allocation — one species per seat, allocated at creation and kept for life

⭐ **Built for card#12443 (designed 2026-10-26, revised through six design reviews, ruled by the operator
on 2026-10-27 — [§ 14](#14-open-questions-for-the-review-loop) item 18 — and built the same day). The
operator's ask, verbatim but for the floor's name, withheld here:** *"on the [one] floor, two characters have the same image.
I thought there isn't supposed to be any repetition? the system should try to allocate a unique
character for each new agent. If all characters are used up, then the next rule is not to have a
duplicate character within the floor"*.
[FLOOR.md § 10.4](FLOOR.md#104-the-art-direction-as-a-specification) owns what a character looks like and
how every other field of it is drawn from the key; this section owns the one appearance field that is
now **stored** — which species a seat is — because *unique among the seats that exist* is a property of
the population, and no pure function of one key can hold it ([§ 13](#13-decisions-taken-revisable-at-review)
row 61). [§ 6.4](#64-ddl)'s `seats` fence, [§ 8.2.1](#821-the-seat-state-object)'s table and
[§ 4.10](#410-retirement-is-a-rendered-state)'s table carry it, each marked with this card.

⭐ **Built amendment — card#13258 (designed 2026-11-14, `docs/design/plan-13258-intern-species.md`,
slice S1, this server half, built 2026-11-14; slice S2, the floor's half, built 2026-11-15; the operator ruled the plan's Q1 (a) and Q2 (a) that day; the
operator's words of 2026-11-14: *"I want subagents unique too (repeat is Ok once all species have been used
up)"*): THIS SECTION'S RULES NOW RUN OVER EVERY CHARACTER IN THE BUILDING — live seats AND open interns — and
an intern's species is allocated and stored as a seat's is.** It reverses [§ 14](#14-open-questions-for-the-review-loop)
item 18's 2026-10-27 ruling that interns are not agents for the rule, on the operator's own later words, and it
replaces FLOOR.md § 10.4's *"the body is NOT distinct among siblings, and is not meant to be"* with a stored
allocation. What changes, section by section, so that a reader of the seats' text below can read it for interns:

- **The population** rule 1 reads is the union of the live seats (`seats.retired_at IS NULL`, as below) and the
  **open dispatch calls** — `calls` with `closed_at IS NULL AND is_dispatch = 1`, the predicate
  [§ 8.2.1](#821-the-seat-state-object)'s `subagents[]` is selected on, **joined to `intern_species` on
  `(seat_ref, call_id)`** and read through `RetirementFilter::renderable()` as `livePopulation()` is, so a retired
  seat's open interns hold nothing — each member `(install_id, species)`, an intern's install being its seat's
  room. One read, `CharacterAllocation::characters()`, both writers hand to `choose()`. **A new seat therefore avoids an open intern's species as it avoids a live seat's**
  (the plan's Q1, ruled (a) by the operator: one pool). No cool-down: a closed intern's species is free at once
  (Q2, ruled (a)).
- **Rule 0, for an intern only:** its own seat's stored species is removed from the candidate list before rule 1
  — the one claim FLOOR.md decision 54 held by construction, kept as a filter; with the list's length (`node` over
  `SPECIES_KEYS.length`, 48 on the design's tree) the candidates are never empty. Rules 1–3 then read unchanged
  with *character* for *seat*; rule 2's floor is the intern's seat's floor through the same `floorOf()` thunk
  **for a seat that has a room**, and an **empty floor** — rule 2 skipped, as for a new seat (card#13117, Q6 (a))
  — for a room-less seat, whose room key is `SeatIdentity::UNASSIGNED`; `floorOf('unassigned')` is never asked,
  because it would answer the install alone and so pool every room-less seat as one floor. An intern of a placed
  seat has a floor where a new seat has none, and that is the one difference between the two populations, carried
  by the caller and not by the rules; rule 4 is written into `intern_species` once, in the fold transaction that
  makes the row an open dispatch ([§ 6.4](#64-ddl)'s fence), and no runtime writer moves it; rule 5 is the close —
  whoever writes `closed_at`, the reporter or the sweeper (its orphan close, or `quiesce()` when the seat goes
  offline) — through the read filter, with nothing written.
- **The preference order** for an intern starts at the draw of its key `seat_id~call_id` under `SPECIES_FIELD` —
  the first value the browser's `internSpeciesOf()` took before this card — so an intern whose own draw is free
  wears the body the floor would have drawn it with.
- **Where it runs — the fold, at three sites and ONE helper** (`App\Fleet\InternSpecies::ensure()`, a
  FIND-OR-ALLOCATE that returns nothing — nothing reads the species back but the wire, from the table: a plain read
  of the `intern_species` row for `(seat_ref, call_id)`; if none, an allocation and an `INSERT … ON DUPLICATE KEY
  UPDATE call_id = call_id`): the `tool.start`
  insert of a dispatch tool, the `subagent.spawn` that arrives first and inserts, and the `subagent.spawn` whose
  update flips an open non-dispatch row to a dispatch — the row's first moment as an open dispatch, in each case.
  Nothing else allocates: a `subagent.stop` arriving first inserts a closed row; a late `tool.start` never reopens a
  closed row, and a helper's next command that does finds the species its call already has; a duplicate `tool.start` on an open row only counts `duplicate_open`; a spawn for a row that is already
  an open dispatch updates its title and type. The property is *every open dispatch row has an `intern_species`
  row, allocated once, in the transaction that made it one*, held by the writer and not by a constraint. **The
  lookup is what makes a rebuild honest** ([§ 6.6](#66-rebuild-from-the-log)): the table is a durable input
  `reset()` does not delete, so the replay re-reads the live allocation instead of allocating again against a
  population that has moved. **The deploy window** (`bin/deploy.sh`: `php artisan migrate --force` runs before
  `restart_daemons`) is the one route to an open dispatch row with no species — the OLD fold, still running between
  the migration's backfill and its restart, inserts dispatch rows under the old code — and it is closed by **one
  writer**: `InternSpecies::seed()` — the migration's own backfill, idempotent, over every dispatch row with no
  species row — run by the fold worker **once at its startup, before its first `claim()`** (the old worker is dead
  by then, its `flock` released at the restart, and the new one has written nothing). ⛔ **Not from `deploy.sh`,
  and not by `mezzanine:rebuild`**: a seed outside the worker is a second writer against the worker's own
  allocations, and one that lost its race inside the deploy's ERR trap would leave the app down; a rebuild replays a
  deploy-window call's `tool.start` through its site, which allocates it. ⛔ **The worker's seed never stops the
  fold**: a throw is logged at ERROR, `intern_species_seed_failed` is counted
  ([§ 7.2](#72-this-planes-own-counters-and-badges)), and the worker folds on; the open interns it did not reach are `null` on the wire for their life.
- ⚠ **The fold takes NO mutex, and reads the population under its own window's snapshot.** The mutex's guarantee
  below needs the population read to be the transaction's **first** plain read; a fold window's first statement is
  the seat's `seat_state` lock and its snapshot is fixed by earlier events in the window, so a mid-window mutex
  would serialise the write and leave the read stale — the defect this section names — and would **deadlock** with
  `issue()`'s re-issue path, which takes the mutex and then `SeatLock` on `seat_state`. A locking read would make the
  read current at the price of a deadlock class on the ingest's hot path, the shape refused below for seats.
  **What that leaves reachable, with one fold worker** — `bin/supervision.sh` starts each daemon under
  `flock -n`, one `mezzanine:fold` per checkout, and `Fold::pass()` commits each `foldSeat()` before the next, so
  two fold windows never overlap and intern-vs-intern allocations are always serial and always see each other:
  **(a)** `SeatTokens::issue()` racing a dispatch open, in both directions — `issue()` holds the mutex and reads
  fresh, but the fold's snapshot may predate `issue()`'s commit, and `issue()`'s read may predate the fold's — one
  seat creation against one dispatch open in the same instant, a repeat rules 2–3 already admit past exhaustion
  and never a moved body (rule 4 outranks a repair); **(b)** the deploy window, closed by the worker's startup
  seed above; **(c)** a `mezzanine:rebuild` running beside the worker — a second process folding, and a second
  allocator wherever its replay ALLOCATES rather than finds. It finds for every call it can see **because the
  migration backfilled every dispatch call then in `calls`, closed ones included** (below); had it covered the open
  ones alone, every closed historical dispatch would have been allocated afresh at a rebuild for the 14 days after
  the deploy — under the seat lock, against a frozen snapshot. A later call has its row from its open, but for the
  spawn-first gap [§ 6.7](#67-retention-and-purge)'s row bounds. A rebuild and the live fold never meet on a key:
  the key carries `seat_ref`, and both take that seat's `seat_state` lock first. The rebuild's one possible partner
  is the worker's startup seed, which takes no seat lock; measured on MariaDB 11.8.6 with
  `innodb_snapshot_isolation = ON`, ANY insert of a key another transaction committed after this one's snapshot —
  `ON DUPLICATE KEY`, plain or `INSERT IGNORE` — raises `1020`, so the meeting is a `1020` the rebuild retries
  (card#9466's attempts) and the seed's caller logs and counts; where that setting is off, the `ON DUPLICATE KEY`
  form keeps the row already there. **The decision is re-opened
  when a second fold worker is introduced** (card#7523) — declared at [§ 6.5](#65-the-fold)'s second-worker
  sentence and in `Fold::claim()`'s docblock, where that card will read it — not by a sandbox measurement. The
  plan's § 3.4 carries the query that prints a repeat beside the free count, the observable of (a).
- **The wire:** `subagents[].species`, a string, **nullable** ([§ 8.2.1](#821-the-seat-state-object)) — `null`
  exactly when the LEFT JOIN misses, which is the invariant above broken, and the floor draws it as FLOOR.md § 9
  F14 (never `""`, never a fallback body) — on the snapshot and the delta that announces the intern (the
  fingerprint already carries the whole `subagents` set);
  `feed_version` is 4, moved from 3 by the painter's half (S2) and shipped in one release with this one, by the ⭐
  paragraph below, which reads for this member exactly as it did for `character.species`.
- **The migration** creates `intern_species` ([§ 6.4](#64-ddl)) and backfills **every `is_dispatch = 1` row then
  in `calls`**, in `calls.id` order, under the mutex as its first statement — `InternSpecies::seed()`, the one body
  the worker's startup runs too: an **open** call by the rules, a **closed** call the first species of its key's
  preference order that is not its seat's (rule 0 over an empty population) — so a replay inside the retention
  window finds every call it can see, (c) above, and a sweeper-closed call that a rebuild, or the helper's next command, reopens is drawn in a body that
  obeys rule 0. The species list is read through `SpeciesList::current()` once per worker process and kept: a
  deploy's `restart_daemons` stops every daemon of the checkout and refuses the deploy unless each relaunched
  holder started after the restart (`bin/deploy.sh:4087–4140`), so no worker outlives the list it read. One pass
  and not two: the two-pass rule protects a body a seat keeps for
  life, and an open intern changes body at most once, at the reload the bump forces. `calls` itself is not altered.
- **Growth and removal** read for `intern_species` as for `seats`: an appended species moves no open intern, and a
  removal's migration re-allocates every `intern_species` row of an open dispatch call (`calls JOIN
  intern_species` on the open predicate) holding the species before asserting none remains.

**The evidence.** Until this card a seat's species was `speciesOf(seatKey)` in
`resources/characters/creatures.js`: one hash draw under the salt `species:s3` over the species list,
salted once so the roster committed at card#12212 came out distinct per room, and unconstrained for
every seat minted since. Read from the sandbox store on 2026-10-26 — the `seats` rows `retired_at IS
NULL` selects, joined to `installs`, each key's species by the generator's own `speciesOf` at `dev`
`80064720` — the live population repeats a body wherever two of those rows draw one species, and it held
three such repeated pairs that day, one of them the pair the operator saw. The derivation is `node` over
the generator with that seat list, and the migration below re-prints it as its own report rather than
this paragraph being trusted. This document is public, so it names no real install or seat: the seats
and species of that day's repeats are recorded on card#12443.

**The rules, in the order the allocation tries them — the operator's two, and the three that make them
total:**

1. **A new seat is allocated a species no live seat holds.** *Live* is
   [§ 4.10](#410-retirement-is-a-rendered-state)'s population — `seats.retired_at IS NULL`,
   `App\Read\RetirementFilter::live()`, the one predicate every read surface uses — so a retired seat's
   species is free from `retired_at` on, and **nothing is written to free it**: rule 5 is this read
   filter, not a writer. While this rule answers, **the layout is not read at all** (rule 2).
2. **Else, a species no live seat on its FLOOR holds — the seat's floor, or nothing while it has none.**
   ⭐ **Since card#13117 a new seat is created in no room, so at issue it is on no floor and this rule is
   skipped** — rule 3 then ranks by the fleet alone (operator ruling 2026-11-10, Q6 (a); a body that
   repeats a floor-mate's after the console places the seat is accepted, and reachable only past rule 1).
   What follows is the rule over a seat that has a floor, which the migration below still reads for the
   rows it backfills. A seat's floor is
   [FLOOR.md § 3.1](FLOOR.md#31-the-keys-and-why-they-are-the-only-ones)'s: the floor the current
   building layout places its `install_id` on — `BuildingLayout::floorOf($installId)` over
   `App\Building\Layouts::read()` ([§ 6.11](#611-the-authored-building-store--room-maps-the-layout-and-their-revisions)),
   which answers `null` for an install the layout does not place — and **the install alone when the
   layout does not place it**. ⚠ **The layout is read only once rule 1 has no answer, inside the
   allocating transaction, and a stored layout the reader refuses does not stop the allocation.**
   `Layouts::read()` throws `InvalidBuildingLayout` on a stored document the parser now rejects — a rule
   tightened after the row was written is re-asked per read, by design — and an allocation that read it
   first would turn a bad layout row into a refusal of every token issue and of the migration. So the
   read is lazy, and when it throws the allocation treats **every install as its own floor** for that
   one choice, `character_floor_unread` increments ([§ 7.2](#72-this-planes-own-counters-and-badges))
   and one log line names the refusal, and the choice proceeds; the console's building page is where
   the bad row is already reported and repaired. **A layout composed later re-allocates nobody** — rule 4
   outranks rule 2 — and that is the ordinary order of onboarding, not an edge: an install exists from
   its first seat's token issue ([§ 6.4](#64-ddl)) and is placed on a floor afterwards, so for every new
   install this rule reads *the install alone*, and the floor it joins later can already hold the
   species it drew. Reachable only once rule 1 has no answer (more live seats than `SPECIES_KEYS.length`),
   visible on the floor the moment it happens, and named rather than defended against
   ([§ 14](#14-open-questions-for-the-review-loop) item 18).
3. **Else, the least-used species** — the one the fewest live seats **on the seat's floor** hold; among
   those, the one the fewest live seats hold **fleet-wide**; among those, the first in the preference
   order below. Every rule above this one is a filter on the list; this one is total, so the allocation
   always answers.
4. **A seat keeps its species for life.** It is written once, in the transaction that creates the seat,
   into `seats.species` ([§ 6.4](#64-ddl)'s fence), and no runtime writer moves it: not a token
   re-issue (the seat exists, so the insert branch does not run), not a layout change, not a species list
   that grows. It is stable across reloads, browsers and devices by the mechanism `seat_id` is — it is a
   column, not a draw. **A re-homed seat is a new seat.** D1 § 3.1 makes `(install_id, seat_id)` the
   identity and an edit of either a deliberate re-identification, so a seat whose config now names a
   different pair is a new `seats` row that is allocated like any other, while the old row stays live,
   holding its species, until an operator retires it ([§ 4.10](#410-retirement-is-a-rendered-state));
   a moved agent does not carry its character with it — the operator's ruling on
   [§ 14](#14-open-questions-for-the-review-loop) item 18(4).
5. **Retirement frees it.** Rule 1's population excludes the seat from `retired_at` on, in the same
   transaction that announces the retirement ([§ 4.10](#410-retirement-is-a-rendered-state)), and the
   record keeps the species it wore.

**Which free species — the hash is now a PREFERENCE, and the population is the guarantee.** Among the
candidates a rule admits, the allocation takes the first in the seat's **preference order**: the species
list rotated to start at the key's own draw — `draw(seatKey, SPECIES_FIELD) % SPECIES_KEYS.length`,
the exact index `speciesOf` drew before this card — and walked cyclically. A new seat whose own draw is
free therefore gets its own draw, which keeps new seats' bodies spread over the list rather than filling
it from its first entry upward. ⭐ **The key is the seat's `seat_id` alone since card#13117** — the string
the browser's generator seeds the character from (`seed.js`'s `seatKey()`, [FLOOR.md § 10.2](FLOOR.md#102-characters-original-creatures-drawn-by-code)),
so the first preference IS the body the browser would draw; it was `install_id/seat_id` before, and a seat's room
is now a console fact that moves. `Tests\Feature\Fleet\ASeatsCharacterIsAllocatedOnceTest` holds an uncontended
allocation equal to `node`'s draw for the seat id. Stored species did not move with the key (rule 4); the old
migration's backfill keeps the pair key it ran under; what the migration keeps is stated with the migration, below, because
one pass in creation order is not the same rule. The salt (`SPECIES_FIELD`) stays what it is and is
**never searched again**: a repeat is prevented by the population read under the lock, not by a constant
fitted to a roster ([FLOOR.md § 10.4](FLOOR.md#104-the-art-direction-as-a-specification)'s salt bullet,
superseded for the body by this card).

**Where it runs, and the one writer.** `App\Fleet\SeatTokens::issue()` is the only application path
that inserts a `seats` row — the console's seat-tokens page and `mezzanine:ingest-token:issue` both call
it, and the console's agents page creates no seat (`SeatController`'s docblock) — so the allocation runs
on that method's insert branch, inside its transaction, before the `seats` insert, as a pure function
`App\Fleet\CharacterAllocation::choose(string $key, iterable $live, callable $floorInstalls, SpeciesList $list): string`
over values the transaction read — `$list` is `App\Characters\SpeciesList`, the list and its draw field below,
and `$floorInstalls` is a **thunk** the function calls only when rule 1 has
no answer, which is how a function returning one string says *rule 1 was empty, now read the layout*
without the caller reading it first — testable with no store (a thunk that throws if called is the
rule-1 leg's spy).
A retired seat is refused before it, as today. The suite's own seat rows are the other writer: the tests
that insert `seats` directly rather than through `issue()` — `git grep -ln "table('seats')->insert" --
server/tests` lists the ones that still do; they were `FloorConsoleTest`, `TheConsoleHoldsDeskSlotsToTheFurnitureBoxTest`
and `TheConsoleListsMapsNamingRetiredArtTest` on the day of this design — gain the column through one
shared fixture helper, `Tests\Support\SeatRows::insert()`, which writes the key's own draw (Appendix B row 15).

**Concurrency — two seats created at once, on this store's one login: a one-row MUTEX, because seat
creation is a rare operator act** (`SELECT DATE(created_at), COUNT(*) FROM seats GROUP BY 1` re-prints
its rate — a handful of creation days in a store's life, in bursts of an operator's session)**.** The migration seeds a one-row table, `species_allocation_lock`
([§ 6.4](#64-ddl)'s fence), and every allocation — `issue()`'s insert path and the migration's own
backfill — takes `SELECT id FROM species_allocation_lock WHERE id = 1 FOR UPDATE` as **the transaction's
FIRST statement, on every path**, before the `uq_seat` lookup `issue()` already makes. The live population
is then a **plain read** under that lock (`seats` with `retired_at IS NULL`, joined to `installs` for the
names). Two creations therefore serialise at one row that nothing else locks but the intern seed (card#13258,
below): the second waits at its
first statement holding nothing, and when it proceeds its plain read sees the first's committed row and
allocates around it. ⚠ **FIRST is literal, and the reason is an engine fact:** under this store's
REPEATABLE READ a transaction's read view — the snapshot every plain read answers from — is opened by
its **first plain (consistent) read**, not by a locking read, and is not refreshed afterwards. A plain
read that ran before the mutex would therefore fix a snapshot from before the lock was granted, and the
population read under the lock would still answer from it — a committed creation invisible to the
allocator, and a silent duplicate species. [AT-D2-31](#at-d2-31-a-seats-character-is-allocated-once-unique-while-it-can-be-and-freed-by-retirement)'s
outcome leg is the check that sees that defect, and its presence leg alone would not. **Retirement does not take the mutex**, and need not: it frees a species through
the read filter alone ([§ 4.10](#410-retirement-is-a-rendered-state)), so a retirement that commits
after an allocation's plain read makes the retired species look taken for **one allocation longer**,
which costs that one allocation a species it could have had and nothing else — harmless, and stated.
`issue()` keeps its **single attempt**: **the allocation's own locks** — the mutex row, which nothing
else locks but `InternSpecies::seed()` (card#13258), whose transaction waits on no lock a creation holds, and the
inserts of the new seat's rows — have no deadlock partner, so there is no named
trigger for a retry on this path, and a borrowed `LOCK_ATTEMPTS` loop would defend a path that does
not exist. The **re-issue path** for an existing seat locks the seat's `seat_state` row and then its
`seats` row through `App\Fleet\SeatLock` — the order retirement takes the same pair in
([§ 6.5](#65-the-fold)) — so a re-issue racing a retirement waits for it instead of deadlocking, and the
single attempt holds there too (card#12461; until then the re-issue took `seats` first, and the two
deadlocked). ⚠ **The alternatives
refused:** a `GET_LOCK` named lock — a second serialisation primitive beside the row locks every other
writer here uses, and one `App\Building\Layouts::serialise()` already shows the row-lock form of
(`building_layout`'s current row `FOR UPDATE`, [§ 6.11](#611-the-authored-building-store--room-maps-the-layout-and-their-revisions)),
which this mutex is the same shape as; a **full-scan locking read** over `seats` as the serialiser — this
design's first three drafts, replaced here because its correctness rested on next-key semantics and lock
order against `issue()`'s own `uq_seat` lookup and on a harness that could neither make nor see the
deadlock it guarded against ([§ 13](#13-decisions-taken-revisable-at-review) row 61 records the three
rounds); and a `UNIQUE` index on `(species, live)`, which is **wrong, not merely refused**: rules 2 and 3
admit a repeat once the list is exhausted, so uniqueness is a preference the store must not enforce.

**The species list and the draw have ONE source, and it is the generator.** `SPECIES_KEYS` and
`SPECIES_FIELD` are declared in `resources/characters/creatures.js`; `App\Characters\SpeciesList` reads
**that file**, the way `App\Floor\FurnitureBox` reads `furniture-box.js` — one source, two parsers, a
strict parse that throws on any other shape, and a test (`TheSpeciesListHasOneSourceTest`) holding the
PHP reading equal to what `node` imports from the same bytes (`server/tests/Feature/Fleet/`) — so there is no PHP copy of the list to
drift. The parse admits one literal line (`export const SPECIES_KEYS = Object.freeze([ … ]);`) of
ASCII keys and **refuses a key longer than 16 bytes**, the column's width, so a species that would not
fit the column cannot be allocated and is named at the parse rather than truncated at the store; the
generator's own selftest holds the list equal, in order, to the keys of the species it draws. The draw —
`fnv1a32`, `mix32`, `seatKey + '#' + field` — is ported once to `App\Characters\Draw`, and the same test
holds the port equal to `node`'s values over the committed roster and to the four `h` values
[FLOOR.md § 3.2](FLOOR.md#32-the-desk-slot-function) publishes, which is how the Python copy in
`tools/design/verify-floor.py` is already bound.

**What the wire carries, the version it moves, and the hop.** The seat object gains `character.species`
([§ 8.2.1](#821-the-seat-state-object)'s two rows), never null, on the snapshot, the detail and — being
version-bearing by [§ 6.5](#65-the-fold)'s subtraction (`SeatFacts::versionBearing()` fingerprints
`species`; `SeatDelta::WIRE_MEMBER` maps it to `character`) — the delta, which no runtime writer ever
exercises for it. ⭐ **The release that ships the member bumps `feed_version`** — the one trait constant
`FeedEnvelope::FEED_VERSION`, which every envelope and `FleetReload` read ([§ 8.3](#83-the-websocket-delta-feed))
— **and it is ONE release for all of it**: the server member and its migration (Appendix B row 15),
the painter's forced-species path and the client's `wire/fleet-client.js` `FEED_VERSION` (row 26), and
the bump itself. ⛔ Neither row ships alone: a release carrying row 15's bump without row 26's painter
would reload every page into JavaScript that still draws the key's bodies, and the operator's pair would
stay on a floor whose store had moved on; a release carrying row 26 without row 15 has no member to
draw. The two rows are one build, merged into one release, and the migration is held with them. The
reason the bump is needed at all is a page from before the
deploy: card#12434 keeps a connected floor signed in, a deploy writes `fleet.reload`, and on a
`feed_version` the page knows it re-opens the stream silently and re-snapshots
([FLOOR.md § 2.5](FLOOR.md#25-what-re-renders-and-when)) — with its old JavaScript, which draws the key's
bodies and ignores the member, so the operator's duplicate stays on that page while the store has moved
on. On a version it does not know the page shows the reload banner and stops applying deltas
([§ 8.1](#81-two-surfaces-two-compatibility-postures)), which is the honest render; the bump is what
reaches it. **DECLARE:** this plane allocates the species and publishes it. **CHECK:**
[AT-D2-31](#at-d2-31-a-seats-character-is-allocated-once-unique-while-it-can-be-and-freed-by-retirement)
holds the rules over this plane's own code. **What the consumer does with it:** D3 draws exactly the
delivered species for the seat's body through the generator's forced-species path, never the key's own
draw, and an intern of the seat never draws it ([FLOOR.md § 10.4](FLOOR.md#104-the-art-direction-as-a-specification)).
**What neither end can verify locally, named:** that the list this plane allocated from is the list the
browser's generator holds. Both read the same bytes of the same deploy
([§ 8.1](#81-two-surfaces-two-compatibility-postures)'s second row), the guard test above is the check
that the server's reading of those bytes is the generator's, and a species the floor's generator does
not have — a rollback of the tree under a store that allocated from the longer list — is
[FLOOR.md § 9](FLOOR.md#9-failure-paths-and-their-observables) F14's throw for that seat, drawn as a
failed asset and never as a fallback body.

**When the list grows, and why it never shrinks under a seat.** Growth by appending
([FLOOR.md § 10.4](FLOOR.md#104-the-art-direction-as-a-specification)'s growth bullet) now moves **no
seat**: every stored species stays, new seats may draw the added ones, and the salt needs no re-pick.
A species is **never removed** from the list while a seat holds it. That is a **process rule, held at
the removal and not by the suite** — a suite test cannot see the live store: removing a species is a
card whose migration first re-allocates every row holding it (these rules over the remaining list, in
creation order) and then **asserts, in the same migration, that no `seats` row holds the removed key**,
refusing to complete otherwise; the generator drops the species in that same release. A generator that
dropped a species first would make the floor draw every seat holding it as F14, which is the failure the
rule exists to make unreachable.

**The migration — two passes, and who changes on the live sandbox.** One migration: add `species`
nullable; backfill; then `NOT NULL`. The backfill is **two passes over the live rows in `id` order**
(creation order — `created_at` is not unique at the millisecond and `id` is), because one pass that
re-allocated each colliding seat as it was met could **cascade**: the moved seat's new species may be
the unique draw of a seat created later, which that pass would then move too, against the operator's
rule that only the later member of a collision moves. So: **pass 1 reserves**, for every live seat whose
own draw no earlier live seat holds, exactly that draw; **pass 2 re-allocates the displaced seats** — the
later members of each collision — in `id` order by rules 1–3 and the preference order, against the
reserved set and the pass-2 allocations before them. A seat with a unique draw therefore keeps it
whatever its position, and a displaced seat can take only a species no live seat's draw claims. A seat
already retired is written **the species the generator draws for its key today** — it is what a floor
showed it as only while the salt has not moved since, and the salt moved at card#12212 — and never counts
in either pass. **How the console knows which rows those are:** the migration also adds
`seats.species_drawn_at` ([§ 6.4](#64-ddl)'s fence), a nullable marker set to the migration's own
instant on exactly those rows and `NULL` on every row the rules allocated, and the console labels a
species whose marker is set *today's draw*; nothing infers the label from `retired_at` against a cutoff
nobody recorded. (A three-valued `species_source` — allocated, migrated, drawn — was the first draft and
is declined in one line: the allocated/migrated distinction decides nothing anywhere, and a column
carrying a fact nothing reads is the restatement [§ 1.2](#12-non-goals--stated-so-an-implementer-cannot-widen-scope-in-good-faith)
refuses.) The population
is fleet-sized, so this is one statement per seat inside the migration and not
[§ 6.9](#69-migrations-on-a-live-events-table) rule 3's batched backfill, which is `events`'s; the
`NOT NULL` strands nothing because the backfill precedes it and the only application inserter of `seats`
rows allocates. Run over the sandbox population read above, the two passes keep every live seat's draw
except the later-created member of each colliding pair — three seats, each re-printed with its old and
new species by the migration's table, and recorded on card#12443 — the same set one pass gave on that
population, because none of the moved-to species was a later seat's draw, which is the case the second
pass exists for and the fixture [AT-D2-31](#at-d2-31-a-seats-character-is-allocated-once-unique-while-it-can-be-and-freed-by-retirement)
plants. The migration prints that table when it runs (and logs it), and the operator accepted this change
set before the build ([§ 14](#14-open-questions-for-the-review-loop) item 18(1)).

**Where the species is read.** `App\Read\Snapshot`'s seat select gains the column; `SeatObject::build()`
publishes it; the console's agents page lists it beside each seat, live and retired (with the label above
for a seat retired before the migration), so an operator can read the allocation without a floor open.
A rebuild ([§ 6.6](#66-rebuild-from-the-log)) never resets it: it is an input on `seats`, like
`retired_at`.

## 7. Counters

### 7.1 D1's server-side counters — where they live

[D1 § 12.7](EVENT-SCHEMA.md#127-server-side-counters) defines **twenty-six** counters the ingest and the
derivation keep — plus one gauge, `clock_skew_ms`, which the table below also has to place — each with
the condition that increments it and the consequence it carries. **Those definitions are not restated
here.** This section says only where each one is stored, which surface exposes it, and which badge it
raises — the questions D1 leaves to the store.

**The count is of names, not rows.** An earlier revision stated sixteen in two places: D1 § 12.7's
first row carries **two** counter names (`accepted` / `duplicates`), so subtracting the one gauge from
the row count lands one short — a count of rows is not a count of names. The set
equality was always tool-checked and was always right; only the prose count was wrong, in this
sentence and at [Appendix A](#appendix-a--every-d1-obligation-and-where-it-is-discharged) S16, and it
is now re-derived from D1 on every run in both places.

| D1 § 12.7 counter | Stored | Exposed | Badge raised |
|---|---|---|---|
| `accepted` / `duplicates` | `batches` columns (per batch), summed into `seat_counters` | seat detail | — |
| `ignored_unknown_kinds` | `batches` column + `seat_counters` | seat detail | `reporter_ahead` |
| `ignored_unknown_fields` | `seat_counters` | seat detail | `reporter_ahead` |
| `coerced_enum_values` | `batches` column + `seat_counters` | seat detail | `reporter_ahead` |
| `duplicate_open` | `seat_counters` | seat detail | — |
| `late_open` | `seat_counters` | seat detail | — |
| `late_completion` | `seat_counters`; the call also carries `late_completed` | seat detail | — (a **design signal**, read as a rate, not a badge) |
| `late_close_cross_session` | `seat_counters` | seat detail | — **never a badge, and never folded into `late_completion`**: a seat before reporter `0.11.15` sends one for nearly every helper's command that runs on past a `/clear` ([D1 § 12.5](EVENT-SCHEMA.md#125-late-completions-and-orphan-timeouts), card#16177), so there it tracks `/clear` volume; a later seat sends one only for a call the `/clear` did not carry, or for one it carried that its helper's stop or its session's end then closed. Folding the two would peg the eagerness signal above it at one-per-clear forever |
| `orphan_timeout_closes` | `seat_counters`; the call carries `abort_reason: orphan_timeout` | seat detail | — |
| `session_reopened` | `seat_counters`; `sessions.reopened` | seat detail | — |
| `seq_gap` | `seat_counters`, counted by the **ingest** once per accepted batch over every `seq` it carried, duplicates and ignored kinds included ([D1 § 10.2](EVENT-SCHEMA.md#102-ordering-seq-and-gap-detection), card#12210) | snapshot (badge) + seat detail | **`seq_gap`** — this plane's own badge ([§ 7.2](#72-this-planes-own-counters-and-badges)), **never** D1's `lossy`; see the note below |
| `seq_collision` | `seat_counters` | snapshot (badge) + seat detail | **`seq_collision`** — this plane's own badge |
| `seq_epoch_change` | `seat_counters` | snapshot (badge) + seat detail | **`epoch_reset`** |
| `batches_refused.<error>` | `seat_counters`, one row per error code | seat detail | **none** — the reporter observes the same refusal from the other side and D1 § 9.3's `batches_rejected` member is raised by its own counter. A second badge for one condition would be a second home for one fact, and the two counts disagreeing is itself the signal |
| `batches_failed.<detail>` | `seat_counters`, one row per `detail`; `global_counters` under the same key for a fault before [D1 § 12.1](EVENT-SCHEMA.md#121-validation-order) step 4 has resolved a binding | seat detail; the global rows, fleet health | **none** — the fault is transient: the reporter retries every `5xx` and its own side of it is `batches_retried`, not D1 § 9.3's `batches_rejected`, and a retry commits once ([§ 2.2](#22-fail-posture-per-path)). A badge would mark a desk for a batch the store then took |
| `unattributed_refusals` | `global_counters` **only** | fleet health | **none — no seat is degraded by it**, because no seat is known ([D1 § 12.1](EVENT-SCHEMA.md#121-validation-order)) |
| `auth_failed_by_ip` | `global_counters`, plus a per-IP window in the cache | fleet health | none — a token that resolves to nothing names no seat |
| `revoked_token_presented` | `global_counters` | fleet health, **operator alert** | none — same reason |
| `clock_skew_ms` *(gauge)* | `batches` column, latest into `seat_state` | snapshot | **`clock_skew`** past ±120 s |
| `coord_delivery_received` | `global_counters`, one row per **binding**: `coord_delivery_received.<hook>`, keyed by the binding's public `{hook}` id — a delivery names a binding, never a seat, and two bindings may share an install (r1 F13) ([§ 6.12](#612-the-coordination-store)) | fleet health | — ; the **alarmed, unenforced** rate control D1 § 18.8 keeps in place of a limit |
| `coord_signature_invalid` | `global_counters`, plus the per-`(route, source IP)` window in the cache that D1 § 12.3's failed-auth limit keys on | fleet health | — |
| `coord_delivery_duplicate` | `global_counters` | fleet health | — |
| `coord_delivery_ignored.<event_type>` | `global_counters`, one row per subscribed event type (`issues`, `issue_comment`, and `ping`) | fleet health | — |
| `coord_attribution_unresolved` | `global_counters` | fleet health | — |
| `coord_name_malformed` | `global_counters` | fleet health | — |
| `coord_to_from_labels` | `global_counters` | fleet health | — |

Two properties of this mapping are load-bearing and easy to get wrong:

- **Attribution follows the token, never the body** ([D1 § 12.1](EVENT-SCHEMA.md#121-validation-order)).
  The three global-only counters exist because their refusals happen before any identity is
  established, and writing them against the seat the *body* claimed would let any token-holder degrade
  a colleague's desk. `seat_counters` is only ever written under a `seat_ref` resolved from the token
  binding.
- **A server counter never raises a member of D1's `degraded` array, and D1 says two different
  things about that.** [D1 § 9.3](EVENT-SCHEMA.md#93-degradation-counters) declares the array's twelve
  members and states plainly that `reporter_ahead`, `clock_skew` and **`seq_gap`** "appear in § 12.7 as
  badges the **server** derives; they are not members here, because this array is what the *reporter*
  knows about itself and a reporter cannot observe its own skew or its own gaps." But
  [D1 § 12.7](EVENT-SCHEMA.md#127-server-side-counters)'s `seq_gap` row says "seat badge `lossy`", and
  D1 § 10.2 says "the server counts `seq_gap` and renders the seat `lossy`" — `lossy` being a member of
  the twelve. **This document takes § 9.3's reading**, because it is the one with a mechanism behind it:
  `lossy` means *the reporter discarded events and counted them*, and a server-side gap means *we did
  not receive what the reporter says it sent*. Those are different failures with different fixes, and
  writing both onto one member makes them indistinguishable on the wire — destroying the "the number is
  rendered" semantics § 9.3 attaches to `lossy`. So `seq_gap` raises this plane's own `seq_gap` badge;
  D1's array is stored verbatim and is never written by this server. The contradiction is filed as a D1
  amendment need, [§ 14](#14-open-questions-for-the-review-loop) item 12.
- **A counter with no badge is not a lesser counter.** D1's rule is that a badge for every counter is a
  floor of permanently-yellow desks; the drill-down reads the rest. The mapping above is therefore
  deliberately sparse, and the sparseness is the design.

### 7.2 This plane's own counters and badges

New here — full definitions, because these are D2's. The three columns
[§ 7.1](#71-d1s-server-side-counters--where-they-live) answers for D1's counters are answered here too,
for the same reason: a counter with no stated home is a counter two implementers will put in two places.

| Counter | Stored | Exposed | Incremented when | Consequence |
|---|---|---|---|---|
| `fold_error` | `seat_counters`; `seat_state.fold_errors` | seat detail | a wire event raised twice in `project()` and its cursor was advanced past it | seat badges `derivation_error`; the event is replayable, and the server log names what raised ([§ 6.5](#65-the-fold)) |
| `fold_quarantine_recompute_error` | `seat_counters` | seat detail | the recompute inside a `fold_error` quarantine raised as well, so that quarantine committed its `fold_error`, `fold_errors` and cursor advance without its transition row ([§ 6.5](#65-the-fold), card#11573) | the seat's derived columns could not be computed at that moment; `derivation_error` appears at its next recompute that succeeds, and the server log names the exception's class, code and place |
| `fold_lag_alarm_entered` | `seat_counters` | seat detail | a seat's `fold_lag_ms` first crossed 60 s in a lag episode. An event folded promptly after a quiet spell is not one ([§ 2.3](#23-a-frozen-fold-is-the-dangerous-degradation)) | seat badges `fold_lag`; `fleet.fold` degrades past 300 s |
| `attention_long_wait` | `seat_counters` | seat detail | an attention request was resolved — for the first time, by any path — after a wait of **60 minutes or more** ([§ 4.4](#44-activity-states-every-entry-and-exit-edge)) | visibility only, and it resolves nothing: how often a seat waited on a human for longer than the ceiling card#9527 removed would have let it render. A request still open is not counted; its desk says so with `blocked_since` |
| `attention_request_duplicate_server` | `seat_counters` | seat detail | a second `attention.request` arrived while one was open for that session | D1 counts the reporter-side case; this is the server's independent observation of the same thing, and the two disagreeing means one of them is wrong |
| `offline_quiesced_calls` / `offline_quiesced_sessions` | `seat_counters` | seat detail | facts closed by offline quiescence ([§ 4.6](#46-every-open-fact-has-a-ceiling)). There is no `offline_quiesced_attention` twin: an open attention request is closed by neither quiescence nor the leaving-live clear, and waits for one of its own exits ([§ 4.4](#44-activity-states-every-entry-and-exit-edge)) | a spike means a seat left abruptly with work open |
| `left_live_cleared_stalls` | `seat_counters` | seat detail | the sweeper cleared a `stalled` flag at the seat's leaving-live boundary — `stale` at 300 s, or `offline` at 900 s on the one-pass jump ([§ 4.5](#45-link-states)) | rising ⇒ seats are going quiet while rate-limited, which is a different story from the stall ending properly |
| `compaction_ceiling_closed` | `seat_counters` | seat detail | the sweeper closed a `compaction_open_since` at its 15-minute ceiling ([§ 4.6](#46-every-open-fact-has-a-ceiling)) | rising ⇒ `compaction.end` is not arriving; `PostCompact` is one of D1's un-driven hook stubs, so this is the instrument that says so |
| `session_close_orphans` | `seat_counters` | seat detail | a `session.end` arrived with calls still open server-side and the server closed them (`abort_reason: session_close`, `close_source: server_session_close`); an `inferred_silence` end closes no dispatch call | rising ⇒ reap `tool.end`s are being lost in transit, since D1's reaps should have closed them on the wire first |
| `session_close_carried` | `seat_counters` | seat detail | a `session.end` named open calls in `carried_call_ids` and the server left them open (card#11817); counted seat-wide over the named ids still open, not by `session_ref` — after a second `/clear` a carried row's `session_ref` still names the session it was opened in | informational; read beside `orphan_timeout_closes` on `is_dispatch` rows — carried calls that end at the 60-minute ceiling instead of at a `SubagentStop` are carries the harness did not honour. The count includes the commands of a carried helper from reporter `0.11.15` (card#16177) |
| `format_refused.<field>` | `seat_counters`, one row per wire field | seat detail | the fold met a `data` string, destined for an ASCII column of [§ 6.4](#64-ddl), that fails the format D1 publishes for it — a `turn.start`'s `console_url` off [D1 § 6.3](EVENT-SCHEMA.md#63-turnstart)'s pattern, a heartbeat's `protocol_agent_name` that is not a slug, and every other member [§ 6.5](#65-the-fold) names — and stored `NULL` in its place (`INVALID_TOOL_NAME` for `tool_name`, whose column is `NOT NULL`). Once per event and field (card#9346; until then `console_url` alone was checked, as `console_url_refused`). The ingest counts the same family for the batch envelope's `reporter_version` and `runtime_version`: a value inside D1 § 4.2's byte bound and outside its `batches` column's ASCII is stored `NULL`, once per accepted batch and field, and the batch is accepted (card#11572; until then the write failed and the batch took `503 store_failed` on every retry) | none rendered; the field is simply absent and the rest of the event, or of the batch, lands. A conforming reporter never sends such a value, so a count here is a reporter that does not check the format it owes, or a value that did not come from a reporter — a reason to look at the seat's token |
| `fold_window_purged` | `seat_counters` | seat detail | the fold's emptiness proof found its unfolded window gone to [§ 6.7](#67-retention-and-purge)'s purge, so the cursor advances to the head that proof covered rather than the seat re-claiming forever ([§ 6.5](#65-the-fold)). Counted on the **proof**, not on the guarded cursor write: a pass that loses the race to an ingest advances nothing and still admits the purge, because the same window is jumped by the ordinary branch on a later pass and that jump must not be silent | non-zero ⇒ that seat's state is honest but shorter, and the fold was down longer than retention; the same admission `rebuild_truncated` makes |
| `state_rebuilds` / `rebuild_truncated` | `seat_counters` | seat detail | a `mezzanine:rebuild` ran / ran against a window shorter than the seat's history | operator-visible; a truncated rebuild's state is honest but shorter |
| `sweep_seat_error` | `seat_counters` | seat detail | a sweep pass's work on that seat threw anything but a concurrency error, and the pass skipped the seat and went on ([§ 2.1](#21-processes)) | that seat's time-derived transitions did not advance that pass; the pass counts it among its failed seats and `mezzanine:sweep` prints the count |
| `sweep_seat_contended` | `seat_counters` | seat detail | a sweep pass yielded that seat to another writer: its `seat_state` row was held and `FOR UPDATE SKIP LOCKED` skipped it, or a job's write met a concurrency error (`1020`/`1205`/`1213`) on a row that lock does not cover ([§ 6.5](#65-the-fold)) | none for one pass, which the next retries. Rising pass after pass on one seat ⇒ that seat's time-derived transitions are not advancing, and nothing else says so: the sweep has no badge like `fold_lag` ([§ 2.2](#22-fail-posture-per-path)) |
| `feed_resync_required` | `global_counters` | fleet health | the handler ended a stream on [§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq)'s **stall bound** — that branch and no other, which is what [§ 8.3](#83-the-websocket-delta-feed)'s loop writes; never on a client that simply went away, and never on the other server-chosen ends. ⚠ **This cell read *or a version mismatch* until the card#9287 maintainer round**, naming a close reason [§ 8.3](#83-the-websocket-delta-feed)'s set did not carry and the loop never counted. ⛔ **A `feed.close{reason:"reload"}` in particular does NOT count it**: a deploy ends every open stream at once, so counting it would move this counter by the number of open browsers on every release and destroy the one reading it exists to support | rising ⇒ clients or the network cannot keep up |
| `feed_gap_detected` | `global_counters` | fleet health | a client reported a `state_version` gap on resync, via `?resync_from=` ([§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq)) | rising ⇒ deltas are being lost between the server and the browser |
| `snapshot_served` / `snapshot_denied` | `global_counters` | fleet health | a REST snapshot was served / refused (`503`, `401`) | fleet health |
| `token_wrong_surface` | `global_counters` | fleet health | an `mzn_` ingest token was presented to a read endpoint, or an `mzr_` read token to the ingest | **operator alert** — it is either a misconfiguration that will otherwise present as a mysterious dark seat, or a probe |
| `purge_backlog_rows` | `global_counters` | fleet health | a purge pass ended with rows still past retention: it hit its 60 s budget, or the stats job has not collected them ([§ 6.7](#67-retention-and-purge)) | rising with `fleet.stats` `ok` and the first fill done ⇒ the purge cannot keep up; the retention chain's margin is being consumed. Rising with `fleet.stats` `stalled` ⇒ history is being held for a job that has stopped |
| `board_poll_ok` | `global_counters` | fleet health | a board poll completed and wrote its transaction ([§ 2.1](#21-processes)) | **Stuck at `0` is the only signal that the board integration NEVER worked** — a poller that stopped after working is visible per seat as `task.degraded` |
| `board_poll_failed` | `global_counters` | fleet health | a board poll was degraded — credential, transport, status, shape, pagination or the store — and therefore wrote nothing (`BOARD-TASK.md § 9`) | none on its own: the per-seat consequence arrives at [§ 4.9](#49-the-task-title-merge-and-what-is-not-specified-here)'s bound as `task.degraded`, and this counter is what says the cause was the poll rather than the board |
| `board_link_failed` (card#12447) | `global_counters` | fleet health | the link pass's members read was degraded — status, shape, or a pager appearing where none was measured (`BOARD-TASK.md § 6.6`) — so the pass checked nothing that poll; the card read still ran | every pending declaration waits one cadence; rising with `board_poll_ok` still climbing says the members endpoint, not the board, is the trouble |
| `board_link_mapped` (card#12447) | `seat_counters` | seat detail | the board poll's link pass wrote `seats.board_user_id` for this seat from its confirmed declaration (`BOARD-TASK.md § 4.4`) | informational: the seat is a tier-1 candidate from the next poll; `task.source: board_card` is the rendered consequence |
| `board_link_cleared` (card#12447) | `seat_counters` | seat detail | the link pass cleared a `declared` mapping — because the seat's last heartbeat declares none and its last batch's `reporter_version` is at least the build that sends the members, or because it now declares a user the pass refused this poll (counted beside that refusal) | the seat falls through to tier 4 or 3 with `task.degraded` false; a seat that stopped declaring on purpose reads as intended, and one whose config lost its keys by accident is found here |
| `board_link_conflict` (card#12447) | `seat_counters` | seat detail | the seat's declared board user is held by **another** unretired seat — pinned or declared — or is declared by another unmapped seat in the same pass, in which case **neither** is written and both are counted | the operator's instrument for the one state no seat can detect (`BOARD-TASK.md § 4.4`): a copied config, or a replacement seat whose predecessor was never retired; counted on the **refused** seat, once per poll while it persists, and the holder is unaffected |
| `board_link_unknown_user` (card#12447) | `seat_counters` | seat detail | the declared user is not a member of any configured board, or is a `disabled` member | nothing mapped; a card can never be assigned to that user on these boards, so a mapping would be a join to nothing. Counted once per poll while it persists |
| `board_link_site_mismatch` (card#12447) | `seat_counters` | seat detail | the declared `board_fingerprint` differs from this site's own `BOARD_API_BASE` under [D1 § 6.14](EVENT-SCHEMA.md#614-reporterheartbeat)'s `board_fingerprint` normalization | nothing mapped: the seat works a different kanban, and a user id that coincides on it is the join-by-coincidence `BOARD-TASK.md § 4.1` refuses. Counted once per poll while it persists |
| `idle_horizon_malformed` | `global_counters` | fleet health | a snapshot or seat response was served while `MEZZANINE_IDLE_NUDGE_AFTER_S` is set to something other than a whole number from 1 to 86,400, so it withheld `idle_nudge_after_s` as undeclared ([§ 8.2.1](#821-the-seat-state-object), card#9418). Counted **once per such response**, with one log line naming the key and never its value | non-zero and rising ⇒ the install's idle horizon is malformed and every consumer reads it as undeclared; fix the value and refresh the config |
| `character_floor_unread` | `global_counters` | fleet health | card#12443: a seat's character allocation needed rule 2's floor and the stored building layout was one the reader refuses (`Layouts::read()` threw `InvalidBuildingLayout`), so the allocation treated every install as its own floor for that one choice ([§ 6.13](#613-the-character-allocation--one-species-per-seat-allocated-at-creation-and-kept-for-life)). Counted **once per such allocation**, with one log line naming the refusal | none on the allocation, which still answers; a non-zero value says the console's building page holds a layout row to repair, and that an on-floor repeat may have been allocated meanwhile |
| `intern_species_seed_failed` | `global_counters` | fleet health | card#13258: `mezzanine:fold`'s startup run of `InternSpecies::seed()` ([§ 6.13](#613-the-character-allocation--one-species-per-seat-allocated-at-creation-and-kept-for-life)'s card#13258 paragraph) threw. Counted **once per failed start**, with one ERROR log line naming the exception's class, code and place; the worker folds on | none on the fold, which proceeds; a non-zero value says an open intern opened in a deploy window may have no species — `null` on `subagents[].species`, FLOOR.md § 9 F14 on the floor — for the rest of its life |

**Which table, and why the split is not arbitrary.** A counter goes in `seat_counters` when a seat can
be named for it and the answer is about that seat; in `global_counters` when it cannot, or when the
subject is the plane rather than a desk. The read-plane counters and the purge's are fleet facts —
no seat caused them and degrading a desk for them would be the attribution error
[§ 7.1](#71-d1s-server-side-counters--where-they-live) refuses for D1's own global-only three.
`seat_counters`' `PRIMARY KEY (seat_ref, name)` therefore needs no sentinel convention: nothing
fleet-wide is ever written to it.

**Reset and overflow, for both tables.** Neither is ever reset — not on a rebuild, not on a deploy, not
on a flusher restart — and a rebuild adds nothing to either: its replay writes no counter, so a fold
counter is not counted a second time for events the live fold already counted
([§ 6.6](#66-rebuild-from-the-log), card#11549) (the *reporter's* counters, [§ 7.3](#73-how-the-reporters-own-counters-are-handled),
are a different population) — and [§ 6.7](#67-retention-and-purge) retains both forever, because
a monotonic counter whose baseline moves is a counter no rate can be computed from. Neither can
overflow in practice: `BIGINT UNSIGNED` tops out at 1.8 × 10¹⁹, and the fastest-moving counter here is
bounded by D1's whole-event ceiling of 18,356/seat/day, which needs ~2.7 × 10¹² years to reach it. That
is stated rather than assumed because "we never thought about wrap" is how a counter comes back as a
negative rate.

**The server-derived badge set** (`seat_state.server_badges`) — the reporter cannot observe any of these
about itself, which is why they are separate from D1's twelve-member `degraded` array and never merged
into it:

`seq_gap` · `seq_collision` · `clock_skew` · `epoch_reset` · `reporter_ahead` · `fold_lag` ·
`derivation_error` · `update_required` — **eight declared, seven of them new**, because `epoch_reset` is shared with D1's set.
Every badge [§ 7.1](#71-d1s-server-side-counters--where-they-live)'s "Badge raised" column names is a
member of this list; that is what makes [§ 8.2.1](#821-the-seat-state-object)'s `badges` bound a bound
over the right population rather than over a list plus some prose — the bound is the size of the union
that section states, and `tools/design/verify-fleet-state.py` G4 re-derives it from this list and D1 § 9.3's table.

**A counter-derived badge is windowed at 24 h** (operator ruling 2026-09-14, card#9491). `seq_gap`,
`seq_collision`, `epoch_reset` and `reporter_ahead` are raised while a counter that raises them
([§ 7.1](#71-d1s-server-side-counters--where-they-live)'s "Badge raised" column) **rose within the last
24 h**, judged on `seat_counters.last_increased_at` ([§ 6.4](#64-ddl)), and each clears on its own one
window after the last rise. The counters are never reset, so a badge read off "non-zero" was all-time:
one reinstall badged a seat `epoch_reset` for the rest of its life, and the floor could no longer tell a
seat degraded now from one that had a one-time event weeks ago. The count stays in `seat_counters` and
on the seat detail, so a cleared badge still reads back to what raised it. The sweeper recomputes every
seat every pass ([§ 2.1](#21-processes)), so a badge clears within one sweep cadence of its window's
end, on a seat that sends nothing as well. A rise is dated at the receipt of its evidence, never at the
fold's own clock, so a fold catching up after an outage dates an old `seq_collision` or `seq_epoch_change`
when its event arrived rather than when the fold reached it; `seq_gap`, counted by the ingest, is dated at
the receipt of the batch that reveals it. [§ 6.6](#66-rebuild-from-the-log)'s rebuild writes no counter, so it leaves every
`last_increased_at` where the live pipeline left it and moves no badge (AT-D2-10). The other four are not counter-derived and are not windowed:
`clock_skew` and `fold_lag` are current gauges, `derivation_error` reads `seat_state.fold_errors`,
which states that the derived state is missing an event until a rebuild clears it, a condition that
holds until then rather than an event that happened once, and `update_required` is a comparison of the
seat's last reported build against the server's (below) that holds until the seat reports a build that
is not behind. The operator's ruling of 2026-09-14 windows badges raised by a counter, so that one bad
minute does not mark a seat for life; a comparison has no rise to date and nothing to let lapse — a
seat still running the old build at hour 25 is exactly as behind as it was at hour 1. [D1 § 9.3](EVENT-SCHEMA.md#93-degradation-counters)
windows the reporter's own members at the same 24 h.

`catching_up` is deliberately **not** a badge: it is a `link_state`
([§ 4.5](#45-link-states)), and a fact with two homes is a fact free to disagree with itself.

`epoch_reset` appears in both sets, and deliberately: D1's reporter raises it from its own `state_reset` counter, and the server raises it independently from `seq_epoch_change`. The two are independent observers of different causes (D1 § 10.2), so which side raised the badge names the cause. The reporter counts only a `state.json` that exists and cannot be used; the server counts any new epoch on a seat that has already sent under one. So the server's badge alone means state lost with the file after the seat reported, the reporter's alone means an unusable `state.json` on a seat that had not yet reported, and both together mean an unusable `state.json` on a seat that had. A first start raises neither. ⚠ A seat installed from a reporter build before card#9374 raised the reporter's badge at its first start, because that build counted a missing `state.json` as a reset, and that count persists across flusher restarts. From a reporter build that includes card#9491 the reporter's badge clears one window after the count last rose.

**`update_required` — the seat's last reported reporter build is behind the one this server was built
with** (card#11818 part 2; the operator's rule that every seat applies every reporter update,
`fleet-reporter/README.md § Updating a seat`). **Where the current version lives:** the server carries it
as `App\Ingest\SchemaVersions::CURRENT_REPORTER_VERSION`, beside `ACCEPTED` and `MIN_REPORTER_VERSION` —
the one machine-readable place `docs/VERSIONING.md § Wire compatibility` rule 2 already names, not a
sibling of it — and it is held equal to `fleet-reporter/fleet-reporter.js`'s `REPORTER_VERSION` in the
same tree by a unit test (`Tests\Unit\Ingest\CurrentReporterVersionIsPinnedToTheArtifactTest`, which
reads the artifact's one `const REPORTER_VERSION = '…';` line with the guard's own pattern) and by
`bin/reporter-version-guard.py` on every PR (the `reporter-version` check, required on `dev`), which
reds when the two differ at the head whether or not the PR touches the reporter. It is also published as
`current_reporter_version` on `GET /api/ingest/health` beside `min_reporter_version`
([D1 § 4.1](EVENT-SCHEMA.md#41-endpoints)), so a seat's operator can read it from the seat with the token
the seat already holds. **How the badge is judged:** `Badges::serverFor()` compares
`seat_state.reporter_version` — the last batch envelope's `reporter_version`, which the fold writes from
the `batches` row ([§ 6.5](#65-the-fold)) — against that constant through one predicate,
`SchemaVersions::reporterIsOutdated(?string)`, whose four answers are the whole rule: **null ⇒ not
raised** — the seat's `reporter_version` is null, and there is no reported build to be behind. The badge
follows null by each of its routes: the seat has sent no batch ([§ 4.5](#45-link-states) rule 1
already renders it `offline` with *no data yet*); its last batch's `reporter_version` was not ASCII, so
the ingest stored it null and counted `format_refused.reporter_version` ([§ 6.5](#65-the-fold),
card#11572); or [§ 6.6](#66-rebuild-from-the-log)'s rebuild reset
the column and refilled it only from `batches` rows that [§ 6.7](#67-retention-and-purge)'s purge had not
yet deleted (`batches` is purged on `received_at` beside `events`), so a seat dark for longer than that
retention comes back from a rebuild with null and its badge cleared until it next reports; **a value the version grammar does not
accept ⇒ raised** — the grammar is `bin/reporter-version-guard.py`'s `parse_version`, three
non-negative integers with no leading zero, and a build this version line cannot name is not a released
build of it, so reading it as current would hide exactly the seat the rule exists for; **a lower
`x.y.z` ⇒ raised**, by numeric precedence per component, never by string order; **equal or greater ⇒
not raised** — a seat ahead of the server is the server lagging its own deploy, which is not the seat's
omission and is not this badge (`reporter_ahead` is a different fact, values this server does not know,
and the two are never merged). **When it moves:** it CLEARS on the first event of any kind whose batch
carries a version that is not behind — `StateRecompute::after()` writes `reporter_version` and recomputes
the badge set in the same pass, so the clear needs no sweep — and it is RE-JUDGED for every seat on every
sweep pass ([§ 2.1](#21-processes)), so a deploy that raises the constant badges every seat behind it
within one sweep cadence with no batch from the seat, a silent seat included. It is version-bearing like
every badge, so both edges emit a delta whose `changed[]` names `badges`. **The seats it cannot appear
on**: a seat whose `reporter.version` is null (the two routes above) and a retired seat, which has
no desk ([§ 4.10](#410-retirement-is-a-rendered-state)). **What it deliberately does not do:** it refuses
nothing. `ACCEPTED` alone refuses and `MIN_REPORTER_VERSION` keeps its informational meaning, so an older
reporter's batches land exactly as before — a refusal would blank the stale seat's floor presence within
900 s, the opposite of making it visible, and under D1 § 11.5's poison-pill rule it would be permanent
for the batch ([§ 13](#13-decisions-taken-revisable-at-review) row 59). What it costs the stale seat is one
badge on its desk, with the build it runs readable beside it in the drill-down's reporter block.

### 7.3 How the reporter's own counters are handled

`reporter.heartbeat.counters` and `.predicates` are **stored verbatim as a snapshot**
(`seat_state.heartbeat_counters` / `heartbeat_predicates`), never summed and never merged into
`seat_counters`. They are cumulative totals that persist across flusher restarts
([D1 § 9.3](EVENT-SCHEMA.md#93-degradation-counters)), so last-write-wins is the only correct handling —
adding two heartbeats' values would double-count, and a value that decreases means the seat lost its
`state.json` and began a new `seq_epoch` rather than that a counter went backwards.

Two consequences a consumer must be told about, because both are surprising:

0. **`badges_since` is per badge, and it is a server-side observation.** The server keeps
   `seat_state.badge_first_seen`, a map of every currently-present badge to the time this server first
   saw it present ([§ 6.4](#64-ddl)); a badge that clears is dropped from the map, so
   `badges_since` = the minimum of the values, and it is `null` when `badges` is empty. That is a
   different statement from the window rule below and the two must not be conflated: for a D1
   `degraded` member the *first-seen* is when this server first saw the member present in its current
   run of heartbeats, while the *counter beside it* is the seat's cumulative total. One timestamp for
   D1's whole twelve-member array — which is what an earlier draft's single
   `reporter_degraded_since` column was — cannot answer "when did **this** badge appear", which is the
   only question `badges_since` is asked.
1. **The reporter's `degraded` array is windowed at 24 h.** A member is present while a counter that
   raises it rose within the last 24 h ([D1 § 9.3](EVENT-SCHEMA.md#93-degradation-counters)), so a
   single dropped event at 09:00 badges `lossy` until 09:00 the next day and then clears, while
   `spool_dropped_events` keeps its total on every heartbeat. A member is therefore a recent condition,
   rendered with the counter's value beside it, which is the seat's total and not the size of the
   recent rise.
2. **A flusher restart does not reset the counters.** They persist in the reporter's `state.json`; only
   a lost `state.json` starts them again, and it starts a new `seq_epoch` with them
   ([D1 § 11.4](EVENT-SCHEMA.md#114-corruption-the-torn-last-line-and-a-missing-or-unreadable-statejson)).
   `reporter_uptime_s` decreasing is the restart discriminator, and a restart alone moves no total.

**The predicate-constant alarm over reporter predicates needs no new table.** D1's heartbeat carries
cumulative branch counts; the rolling-window delta is computed from the **retained heartbeat events**
themselves — the newest heartbeat's counts minus those of the newest heartbeat at or before
`now − W`. Both are rows in `events`, which retains 14 days, comfortably more than the longest window
(7 days). The branch counts persist across a flusher restart like the counters, so a restart between
the two samples needs no special case. If a count decreased between them, the seat lost its
`state.json` and began a new `seq_epoch` in between, and the window is truncated there, with the
current values used as the window's totals. That is one query and
no second copy of a number the wire already carries.

---

## 8. The feed contract

### 8.1 Two surfaces, two compatibility postures

| Surface | Consumers | Upgrades | Compatibility posture |
|---|---|---|---|
| **REST** `GET /api/fleet/*` | the browser **and** machine consumers — the bridge's autonomy watchdog ([`docs/PLAN.md § 1`](../PLAN.md#1-the-aggregation-ruling-d-10--standalone-and-why): "One producer, clean boundary, either side deployable alone") | **independently** — the watchdog is another team's deploy | carries `api_version`; additive changes are free and a consumer must ignore unknown fields; a removal, a rename or a **meaning change** is a version bump with a stated window — the same rules as [`docs/VERSIONING.md § Wire compatibility`](../VERSIONING.md#the-rules) 1, 3, 4 and 7, for the same reason: two parties that upgrade separately |
| **SSE** `GET /api/fleet/stream` ([§ 8.3](#83-the-websocket-delta-feed)) | the browser only | **together** — the client JavaScript is served by the same deploy that serves the feed | carries `feed_version` for detection, but **no support window and no N/N-1 obligation**: there is never a client in the wild older than the server. A client that sees an unknown `feed_version` stops applying deltas and tells the user to reload — it does not attempt a compatibility dance it cannot win |
| **REST** `GET /api/building/*` ([§ 8.7](#87-the-building-surface--the-layout-the-room-maps-and-the-message-that-says-one-changed)) | the browser only | **together** — the same deploy serves the client that fetches it | carries `api_version` for detection and takes **the stream row's posture, not the fleet REST row's**: no support window and no N/N-1 obligation, because its one consumer ships with the server. It is a REST surface because a map is fetched once and cached by version rather than streamed; it is outside `/api/fleet/*` because an authored document is not a fleet fact ([FLOOR.md § 4.6](FLOOR.md#46-the-building-layout)). The property that would move it to the first row is checkable: a machine consumer of its own that upgrades on its own schedule |

**Stating the second row is the point.** Inheriting D1's wire-compatibility discipline for a channel
whose two ends ship in one act would cost a support window, a version negotiation and a set of rules
nobody can ever exercise — and an obligation nobody can exercise is one nobody maintains. The asymmetry
is deliberate and rests on a property that is checkable: if the delta feed ever gains a consumer that
upgrades on its own schedule, this row is wrong and the row above it applies.

**The fleet REST surface's `api_version`, by value.** `App\Read\Snapshot::API_VERSION` is the one
place the code declares the version it serves, and every fleet REST body carries it. The server
serves one version at a time; the window a meaning change owes is held by the consumer, which reads
both versions across the change.

| `api_version` | What a consumer reads at this version |
|---|---|
| 1 | `installs[].install_id` is the install the seat's token was issued under, and a seat is addressed `/api/fleet/seats/{install_id}/{seat_id}`. card#13117's first slices changed this surface under version 1 additively — the seat-id routes beside the two-segment ones, the `unassigned` group — and declared version 2's meaning drift to the bridge's owner ([`plan-13117-seat-identity.md § 7`](plan-13117-seat-identity.md)'s second row) |
| 2 | card#13117: `installs[].install_id` is the **room** the admin console placed the seat in — a key that never changes, on a room that can be retired, holding seats that can be moved; a group `unassigned` holds every live seat in no room; `seat_id` is unique across the whole site, so a consumer selects a seat by `seat_id` alone. A seat and its timeline are addressed `/api/fleet/seats/{seat_id}` and `…/{seat_id}/timeline`, and the two-segment routes answer `404`. The body's shape is version 1's |

**Why the move to 2 waited on a gate, not a clock** (D1 § 3.3's overlap rule). The surface's machine
consumer this repository can read, the bridge's idle nudge (`agent-webhook-bridge`'s `FleetSnapshotReader`), refused every body
whose `api_version` it did not read, so a bump ahead of its reader would have turned every nudge
*unmeasured* from the deploy on. The bump landed once the bridge's owner confirmed that its reader
accepts versions 1 and 2, which it does from `agent-webhook-bridge` v0.113.0. A bridge older than that
reads every idle nudge as *unmeasured* against a server at version 2.

**One member left under version 2 without a bump.** `detail.open_calls[].orphan_due_at` is no longer
in the seat answer (card#15924), and `api_version` stayed at 2. The removal rule above protects a
consumer that upgrades separately; the one this repository can read, the bridge's
`FleetSnapshotReader`, fetches `/api/fleet/snapshot` only and never read the member, and it refuses
every version but 1 and 2, so a move to 3 would have turned every idle nudge *unmeasured* to protect
a reader nobody has. A removal of a member that a machine consumer reads still owes the bump and the
window.

### 8.2 REST

Every fleet endpoint requires authentication ([§ 9](#9-read-side-authentication)). All responses
are `application/json; charset=utf-8` and carry `server_time`.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/fleet/snapshot` | session+MFA **or** `mzr_` token | the whole fleet: every room, every seat, current state — grouped under `installs[]` by the seat's room, a seat in no room under the group `unassigned` (card#13117). The snapshot half of snapshot-then-deltas, and the watchdog's entire interface |
| `GET` | `/api/fleet/seats/{seat_id}?resync_from=<state_version>` | session+MFA **or** `mzr_` token | one seat: its state object plus the drill-down extras (counters, predicates, open calls, session). `resync_from` is **optional** and is the client's last applied `state_version`: when it is present and the seat's current version exceeds it by more than 1, the server increments `feed_gap_detected` ([§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq)). It changes nothing about the response |
| `GET` | `/api/fleet/seats/{seat_id}/timeline?limit=&before=` | session+MFA only ([§ 9](#9-read-side-authentication)) | the recent-activity window for D3's drill-down: the seat's renderable events, newest first, `limit` ≤ 200, default 50 |
| `GET` | `/api/fleet/health` | session+MFA **or** `mzr_` token | fleet-level health only, no seat data: store, fold, sweep, ingest recency, counts — **plus the fleet-scoped counters**, which this endpoint alone carries ([§ 8.2.4](#824-the-fleet-health-object)) |
| `GET` | `/api/fleet/headlines` | session+MFA only ([§ 9](#9-read-side-authentication)) | what the building did over the trailing 24 hours, in aggregate, for the lobby's notice board ([§ 8.2.5](#825-the-headlines)) |

**There is no other FLEET endpoint, and the fleet plane serves no floor map — but a map IS
served, on a surface of its own, and the sentence that stood here until 2026-09-12 is REVERSED.**
⚠ card#12239's first draft added `GET /api/fleet/coord`, a backfill of held coordination
threads; the operator's ruling of 2026-10-23 that the floor holds no coordination state retired it
before it was built ([§ 13](#13-decisions-taken-revisable-at-review) row 53), and row 40's refusal
stands on a new reason: there is nothing held to serve.
⭐ **Operator ruling, card#9208 (2026-09-12)** ([§ 13](#13-decisions-taken-revisable-at-review) row 38),
reversing the same card's ruling of 2026-09-09: the authored floor map is **served at runtime from the
admin console's store**, and each floor is separately configurable, room design included. The read
surface is [§ 8.7](#87-the-building-surface--the-layout-the-room-maps-and-the-message-that-says-one-changed)'s — `GET /api/building` and
`GET /api/building/rooms/{install_id}/map`, under [§ 9](#9-read-side-authentication)'s browser-only
row — and what this table's endpoints publish for a floor is still the seat→desk binding of
[§ 8.2.1](#821-the-seat-state-object) and nothing else: no snapshot member carries a map, a slot or a
version of either, which is [§ 13](#13-decisions-taken-revisable-at-review) row 41's decision. **It is
still written here as a declaration rather than left as an omission**, for the reason the reversed
sentence gave and which the reversal does not touch: an absent read surface and an undesigned one are
indistinguishable from D3, and the last time that ambiguity stood a renderer invented the member it
needed (card#8075). A reader who arrives at this table looking for the map is sent to § 8.7 by name,
rather than left to infer that the rows above are the whole of what a floor can fetch.

Every snapshot this plane answers counts `snapshot_served`
([§ 7.2](#72-this-planes-own-counters-and-badges)); the refusal path is
[§ 9](#9-read-side-authentication)'s and the rule its `snapshot_denied` twin obeys — zero seat data in
the body, the row left untouched, one shape for all three refusal causes — is written out at
[§ 8.6](#86-a-deliberately-invalid-exchange). The pair read together is what tells a fleet-health
reader that a read plane refusing everything is refusing rather than idle.

`/api/fleet/health` is a **different endpoint from D1's `/api/ingest/health`** and the two are never
merged: one answers "which schema versions does the ingest accept" to a seat holding an ingest token,
the other answers "is the aggregation plane telling the truth right now" to a reader. Merging them would
put the read plane's authorization on the ingest surface.

**The timeline is a query, not a table.** D3's recent-activity window is a bounded read over `events`
filtered to the renderable kinds, ordered by `(seat_ref, received_at)` on an index that exists for the
purge anyway. A materialized activity table was considered and rejected: it would be a second copy of
rows we already keep for 14 days, with its own retention, its own backfill and its own opportunity to
disagree with the log.

#### 8.2.1 The seat-state object

Every field, its type, whether it can be null, its bound and a realistic value. This is the object the
snapshot repeats per seat and the delta patches.

| Field | Type | Null? | Bounds | Example |
|---|---|---|---|---|
| `install_id` | slug | no | ≤ 32 B | `"aimla"` |
| `seat_id` | slug | no | ≤ 48 B | `"aimla-pm"` |
| `character` | object | no | allocated in the transaction that creates the seat and backfilled for every seat that predates it ([§ 6.13](#613-the-character-allocation--one-species-per-seat-allocated-at-creation-and-kept-for-life), card#12443); an object so that a second server-allocated appearance fact is a member and not a rename | `{"species": "snail"}` |
| `character.species` | string | no | ≤ 16 B; a key of the generator's species list (`SPECIES_KEYS` in `resources/characters/creatures.js`) — the species this seat was allocated and keeps for life. Version-bearing by [§ 6.5](#65-the-fold)'s subtraction, and no runtime writer moves it | `"snail"` |
| `state_version` | int | no | ≥ 0, monotonic per seat | `48219` |
| `render_state` | enum | no | the 10 members of [§ 4.2](#42-render-precedence) | `"working"` |
| `link_state` | enum | no | `live`·`catching_up`·`stale`·`offline`·`disabled` | `"live"` |
| `activity_state` | enum | no | `working`·`idle`·`blocked`·`stalled`·`unknown` | `"working"` |
| `unknown_reason` | enum | **yes** | the 7 members of [§ 4.3](#43-the-derivation-function); non-null only when `activity_state == "unknown"` | `null` |
| `api_error_type` | enum | **yes** | D1 § 6.4's 12 members, stored in `sessions.api_error_type` ([§ 6.4](#64-ddl)); non-null **only** when `activity_state == "stalled"`. `D2-MUST` #1 requires it on the object: *"`stalled` carries `api_error_type` so the drill-down can say which error"* | `null` |
| `stalled_since` | rfc3339_ms | **yes** | seat clock — the `event_time` of the `turn.end` that stalled the session, stored in `sessions.stalled_since` ([§ 6.4](#64-ddl)) and read from the same row as `api_error_type`; non-null **exactly** when `activity_state == "stalled"`. It stands for the length of one stall, whatever else the seat does in it, and the next `turn.end` with `api_error` gives another ([§ 4.4](#44-activity-states-every-entry-and-exit-edge)). A **narrative timestamp, never an age**, like `blocked_since` | `null` |
| `blocked_since` | rfc3339_ms | **yes** | seat clock — the `event_time` of the seat's **open** `attention.request`, stored as `attention_requests.opened_at` ([§ 6.4](#64-ddl)) and reached through `seat_state.open_attention_ref`; non-null **only** when `activity_state == "blocked"`, which [§ 4.4](#44-activity-states-every-entry-and-exit-edge) makes exactly the condition *a request is open*. A **narrative timestamp, never an age**, on the same basis [§ 4.7](#47-which-clock-each-ceiling-is-measured-from) measures the attention ceiling from | `null` |
| `idle_since` | rfc3339_ms | **yes** | **server clock** — the instant the seat ENTERED `idle`: the `received_at` of the event whose fold made [§ 4.3](#43-the-derivation-function)'s rule 4 true, or the sweep pass's own instant when the sweeper's write did ([§ 4.4](#44-activity-states-every-entry-and-exit-edge)); non-null **only** when `activity_state == "idle"`, minted fresh on every entry and nulled on every exit, never carried over. **Not the clock `blocked_since` is on** — that one is the seat's; this one is this server's, so an age `server_time − idle_since` is exact ([§ 3.3](#33-the-two-ages-and-the-arithmetic-each-one-is-computed-by)'s receipt-age row) | `null` |
| `idle_nudge_after_s` | int | no | ⛔ **ABSENT when the install declares no horizon**, or declares one that is not a whole number from 1 to 86,400 (counted as `idle_horizon_malformed`) — the key is omitted, never `null` and never a default: a consumer tells a declared horizon from an undeclared one by the key's presence. Present, 1…86,400 seconds: the idle horizon this seat resolves to, which is the install's `MEZZANINE_IDLE_NUDGE_AFTER_S` (no per-seat override exists). This plane acts on it nowhere | `600` |
| `action` | object | **yes** | the newest open call; `null` when none is open | see below |
| `action.call_id` | ULID | no | 26 chars | `"01K3TA4E5F6G7H8J9K0M1N2P3Q"` |
| `action.tool_name` | string | no | ≤ 64 B | `"Bash"` |
| `action.descriptor` | string | **yes** | ≤ 200 B, sanitized at the reporter — and **enforced at the ingest** since card#9283, so this bound holds for a consumer sizing to it rather than being a producer-side promise ([D1 § 12.1](EVENT-SCHEMA.md#121-validation-order) step 10) | `"Bash: composer test"` |
| `action.started_at` | rfc3339_ms | no | seat clock — a narrative timestamp, never an age | `"2026-08-23T14:23:09.882Z"` |
| `action.started_received_at` | rfc3339_ms | no | server clock — what an age is computed from | `"2026-08-23T14:23:14.201Z"` |
| `action.agent_scope` | enum | **yes** | `main`·`subagent`; a label, never gated on | `"main"` |
| `action.parent_call_id` | ULID | **yes** | the intern join key | `null` |
| `longest_open_call` | object | **yes** | the **oldest** open call — the open call with the earliest `opened_received_at` among the rows `action` is the newest of ([§ 6.4](#64-ddl)'s `calls`, `closed_at IS NULL`); `null` when none is open, and **equal to `action`'s call when exactly one is** (card#12113, the prose below). A dispatch call (`Agent`/`Task`) stays this member for as long as it is open, whatever its interns open and close under it — which is the case `action` cannot show, since an intern's call replaces it ([§ 10](#10-worked-example-the-clear-trace-folded-end-to-end) E3) | see below |
| `longest_open_call.call_id` | ULID | no | 26 chars; joins the timeline as `action.call_id` does | `"01K3TA4E5F6G7H8J9K0M1N2P3Q"` |
| `longest_open_call.tool_name` | string | no | ≤ 64 B, the same bound and the same ingest enforcement as `action.tool_name` | `"Bash"` |
| `longest_open_call.started_received_at` | rfc3339_ms | no | server clock — the call's `opened_received_at`, what an age is computed from, as `action.started_received_at` is | `"2026-08-23T14:23:14.201Z"` |
| `step` | object | **yes** | the main agent's latest command since the seat's newest prompt, open **or finished** ([§ 4.11](#411-the-step--what-the-main-agents-latest-command-is) owns the rule); `null` when there is none | see below |
| `step.tool_name` | string | no | ≤ 64 B, as `action.tool_name` | `"Bash"` |
| `step.purpose` | string | **yes** | ≤ 120 B, sanitized at the reporter and enforced at the ingest: what the command is for, in the agent's words ([D1 § 6.5](EVENT-SCHEMA.md#65-toolstart)). `null` for a tool that has none and for every reporter that does not send it; it may hold a redaction mark | `"Run the export tests"` |
| `step.file` | string | **yes** | ≤ 64 B; for `Read`, `Write` and `Edit`, the last path segment of the call's descriptor. `null` for every other tool, and when the descriptor holds no whole name: none was sent, it was cut at its byte cap, or the name is redacted or longer than the bound | `null` |
| `step.open` | bool | no | the step's call is still open | `true` |
| `step.turn_open` | bool | no | the turn of the step's **own** session is open. Not `open_turn`, which is any unended session of the seat | `true` |
| `step.asked` | bool | no | an unresolved attention request names the step's call. It stays true over an approved command until the request resolves ([§ 4.11](#411-the-step--what-the-main-agents-latest-command-is)) | `false` |
| `open_calls` | int | no | ≥ 0. **Not** bounded by D1's 64: that is the *reporter's* index cap, which evicts ([D1 § 8.2](EVENT-SCHEMA.md#82-the-call-index-an-append-only-journal-and-matching-a-close-to-its-open)), while the server ledger holds an evicted call open until its orphan ceiling — 15 minutes, or for a dispatch 60 minutes of silence ([§ 4.6](#46-every-open-fact-has-a-ceiling)) — and so can exceed it. For ordinary calls the ceiling is the bound: at D1's ~3,000 opens/seat/day a 15-minute window admits ~31 concurrently-open ordinary calls, and the column is `SMALLINT UNSIGNED`, so the bound this field takes in a worst case is **65,535** and not the JS-safe ceiling — its bound is closed, which is the condition rule 4 of the worst-case construction turns on | `1` |
| `open_turn` | bool | no | — | `true` |
| `subagents` | array | no | **0…8 elements**, newest first; `subagents_open` carries the true count | see below |
| `subagents[].call_id` | ULID | no | 26 chars, joins `action`/timeline | `"01K3TA6G7H8J9K0M1N2P3Q4R5T"` |
| `subagents[].title` | string | **yes** | ≤ 120 B; `null` when the `subagent.spawn` was lost — an honest orphan, **never invented**. A later `subagent.spawn` for the same `call_id` does fill it ([§ 10](#10-worked-example-the-clear-trace-folded-end-to-end) E2 is that path); what is forbidden is deriving a title from anything but that event | `"draft the D1 event schema"` |
| `subagents[].subagent_type` | string | **yes** | ≤ 32 B | `"coder"` |
| `subagents[].activity_state` | enum | no | `working`·`idle` — the intern's own state, from `calls.activity_state` ([§ 6.5](#65-the-fold)), minted by D1's [`subagent.activity`](EVENT-SCHEMA.md#615-subagentactivity); `working` at the call's open, so a reporter that never sends the kind yields `working` for the life of the dispatch (card#12451) | `"working"` |
| `subagents[].started_at` | rfc3339_ms | no | seat clock | `"2026-08-23T14:23:01.004Z"` |
| `subagents[].species` | string | **yes** | ⭐ **built, card#13258** (the server half S1, the floor's S2) — the intern's CHARACTER, allocated once in the fold transaction that made its call an open dispatch and kept for the call's life ([§ 6.13](#613-the-character-allocation--one-species-per-seat-allocated-at-creation-and-kept-for-life)'s card#13258 paragraph); a key of the generator's species list, read by a LEFT JOIN on `intern_species`. **`null` exactly when that join misses** — an open dispatch row with no row there, a server defect of that section's invariant — and the floor draws `null` as FLOOR.md § 9 F14 for that intern, never as a fallback body; never `""`. Ships under `feed_version` 4 | `"snail"` |
| `subagents_open` | int | no | ≥ 0, not bounded by D1's 64, as `open_calls` above is not. A helper leaves after 60 minutes of silence, unless its seat waits for a person and it has a sign of life since the seat's last wait ([§ 4.6](#46-every-open-fact-has-a-ceiling) says what counts); that bounds no count by a window; the closed bound of **65,535** is the `SMALLINT UNSIGNED` column's | `1` |
| `task` | object | **yes** | [§ 4.9](#49-the-task-title-merge-and-what-is-not-specified-here) | see below |
| `task.title` | string | no | ≤ 120 B | `"ingest endpoint"` |
| `task.source` | enum | no | `board_card`·`todo`·`telemetry` — tier 2's `coord_thread` is retired, and `todo` is tier 4, added on card#12447 as an additive member under [§ 8.1](#81-two-surfaces-two-compatibility-postures)'s REST row ([§ 4.9](#49-the-task-title-merge-and-what-is-not-specified-here)) | `"board_card"` |
| `task.ref` | string | **yes** | ≤ 64 B; non-null on tier 1 only — `null` on `todo` and `telemetry` alike | `"card#7338"` |
| `task.as_of` | rfc3339_ms | no | server clock | `"2026-08-23T14:05:00.000Z"` |
| `task.degraded` | bool | no | `true` when a higher tier's value was **dropped past its freshness bound** and the merge fell through ([§ 4.9](#49-the-task-title-merge-and-what-is-not-specified-here)). `task.source` says which tier answered; this says whether a better one was discarded, which is a different question | `false` |
| `context` | object | **yes** | `null` until the first `context.sample` | see below |
| `context.used_pct` | float | no | 0.0…100.0, one decimal | `73.2` |
| `context.used_tokens` | int | **yes** | 0…10,000,000 | `146401` |
| `context.total_tokens` | int | **yes** | 1…10,000,000 | `200000` |
| `context.source` | enum | no | `harness`·`computed` — never averaged across the two ([D1 § 6.11](EVENT-SCHEMA.md#611-contextsample)) | `"harness"` |
| `context.sampled_at` | rfc3339_ms | no | seat clock | `"2026-08-23T14:41:00.310Z"` |
| `context.sampled_received_at` | rfc3339_ms | no | server clock | `"2026-08-23T14:41:04.880Z"` |
| `model_label` | string | **yes** | ≤ 48 B | `"claude-opus-5"` |
| `session` | object | **yes** | `null` when no session is open | see below |
| `session.session_id` | string | no | ≤ 128 B, opaque | `"a7f2c918-…"` |
| `session.started_at` | rfc3339_ms | **yes** | seat clock; the session's newest run, so a resume moves it ([§ 6.5](#65-the-fold)) | `"2026-08-23T14:22:40.201Z"` |
| `session.source` | enum | **yes** | D1's 6 members | `"clear"` |
| `session.project_label` | string | **yes** | ≤ 48 B | `"mezzanine"` |
| `session.harness_label` | string | **yes** | ≤ 32 B | `"claude-code/2.1.240"` |
| `activity` | object | no | **never null** — always emitted, with nullable members. Declared because [§ 8.3.1](#831-worked-delta)'s patch is a shallow merge that replaces a nested object whole, so an implementer must know whether an unpopulated `activity` is `null` or an object of nulls; it is the second | see below |
| `activity.last_event_time` | rfc3339_ms | **yes** | seat clock; from the [§ 3.2](#32-the-activity-event-set) set only | `"2026-08-23T14:23:09.882Z"` |
| `activity.last_received_at` | rfc3339_ms | **yes** | server clock; **the basis of the quiet age** | `"2026-08-23T14:23:14.201Z"` |
| `activity.last_kind` | string | **yes** | ≤ 32 B | `"tool.start"` |
| `delivery` | object | no | **never null**, as `activity` above | see below |
| `delivery.last_receipt_at` | rfc3339_ms | **yes** | server clock, any kind incl. heartbeats | `"2026-08-23T14:23:14.201Z"` |
| `delivery.last_heartbeat_at` | rfc3339_ms | **yes** | server clock | `"2026-08-23T14:23:00.412Z"` |
| `delivery.no_data_since` | rfc3339_ms | **yes** | non-null **only** when `link_state ∈ {stale, offline}`; equals `last_receipt_at` | `null` |
| `delivery.clock_skew_ms` | int | **yes** | signed | `412` |
| `delivery.spool_lag_events` | int | **yes** | ≥ 0 | `0` |
| `delivery.oldest_unsent_age_s` | int | **yes** | ≥ 0; **> 300 ⇒ `catching_up`** | `null` |
| `delivery.seq_epoch` | ULID | **yes** | 26 chars | `"01K3T0000A5N7M2X9V4B6D0FGH"` |
| `delivery.last_seq` | int | **yes** | ≥ 1 | `48211` |
| `badges` | array\<string\> | no | **0…19** — the union of D1's 12 `degraded` members and [§ 7.2](#72-this-planes-own-counters-and-badges)'s 8, of which `epoch_reset` is in both. The bound is that union's size and moves only when one of the two tables moves; no duplicates; D1's members first, in D1 § 9.3's order, then this document's, in § 7.2's | `["lossy"]` |
| `badges_since` | rfc3339_ms | **yes** | when the oldest currently-present badge first appeared | `"2026-08-23T09:14:02.118Z"` |
| `enabled` | bool | **yes** | last heartbeat's value; `null` before the first heartbeat | `true` |
| `roundtable_agent_name` | slug | **yes** | ≤ 48 B — the protocol agent name's bound, which D1 § 6.14 gives this member too. The seat's own DECLARATION of the identity it posts under on the fleet's cross-install repository ([D1 § 3.1](EVENT-SCHEMA.md#31-the-seat-config-file)'s *`roundtable_agent_name`*, card#12239), last heartbeat's value; `null` before the first heartbeat, after a heartbeat that carried neither of its two members (a reporter that predates them), and when the seat declares none. **A protocol-level label, never an identity**: the join [§ 8.3.3](#833-the-coordination-objects) rule 1's fleet arm makes through it resolves a **fleet-scope** object's name and nothing else | `"pm-solo"` |
| `roundtable_agent_name_check` | enum | **yes** | `checked`·`unchecked`·`disagreed`·`undeclared` — D1's four members, published unchanged and re-derived nowhere on this plane; `null` on the same conditions as the member above | `"checked"` |
| `protocol_agent_name` | slug | **yes** | ≤ 48 B — D1's bound for a protocol agent name, carried beside the field it bounds and held to it, with § 6.4's column, by `tools/design/verify-event-schema.py`. The seat's own DECLARATION ([D1 § 3.1](EVENT-SCHEMA.md#31-the-seat-config-file)), last heartbeat's value; `null` before the first heartbeat, after a heartbeat that carried neither declaration member (for example from a reporter that predates [D1 § 6.14](EVENT-SCHEMA.md#614-reporterheartbeat)'s fields), **and** on a seat that declares none — `protocol_agent_name_check` is `undeclared` only on the seat that declares none, and `delivery.last_heartbeat_at` is null only before the first heartbeat | `"pm"` |
| `protocol_agent_name_check` | enum | **yes** | `checked`·`unchecked`·`disagreed`·`undeclared` — D1's four members, published unchanged and re-derived nowhere on this plane; `null` before the first heartbeat, exactly as `enabled`, **and** after a heartbeat that carried neither declaration member (for example from a reporter that predates [D1 § 6.14](EVENT-SCHEMA.md#614-reporterheartbeat)'s fields) — `delivery.last_heartbeat_at` is null only before the first heartbeat | `"checked"` |
| `protocol_agent_role` | slug | **yes** | ≤ 48 B — the protocol agent name's bound, which D1 § 6.14 gives this member too, held equal to it, with § 6.4's column, by `tools/design/verify-event-schema.py`. The coordination roster entry's `role` the seat's declared name selects, RELAYED by the reporter ([D1 § 3.1](EVENT-SCHEMA.md#31-the-seat-config-file)) and carried verbatim — this plane interprets no role. Last heartbeat's value; `null` before the first heartbeat, after a heartbeat that omitted it (for example from a reporter that predates it), **and** whenever the reporter relays none: `protocol_agent_name_check` is not `checked`, the entry carries no slug-shaped `role`, or the declared name matches more than one roster entry — `protocol_agent_name_check` tells the first of those apart, and the seat's `selftest` detail names the other two | `"pm"` |
| `reporter` | object | no | **never null**, as `activity` above; `uptime_s` and `selftest_failed` are null before the first heartbeat, `version` and `platform` before the seat's first **batch** — they ride the batch envelope, not any event ([§ 6.5](#65-the-fold)) | see below |
| `reporter.version` | semver | **yes** | ≤ 24 B | `"0.1.0"` |
| `reporter.platform` | enum | **yes** | D1's 4 members | `"linux"` |
| `reporter.uptime_s` | int | **yes** | ≥ 0 — the flusher-restart discriminator | `401150` |
| `reporter.selftest_failed` | array\<string\> | no | **0…9**, the failing check names — bounded by [D1 § 6.14](EVENT-SCHEMA.md#614-reporterheartbeat)'s arithmetic and **not** by its member table: D1 declares that key set **open at the ingest**, so a conforming reporter may ship a check the table does not yet name and take no `422`, and a consumer validating against the table's current membership would reject valid data. 9 is D1's derived ceiling, not a count of its table (card#12239's `rt_name_ok` is the ninth, and D1 § 6.14 states no tenth fits). The names total ≤ 165 B across 9, which is what D1's 256 B serialized cap on `selftest` leaves — and nine names that long serialize shorter than the eight 175 B names the worst-case block below already prices, so the bound below stands as the byte worst case | `[]` |
| `retired` | object | **yes** | `null` unless `seats.retired_at` is set — which, since card#9078, no seat the read surfaces select ever is: the only object carrying a non-null `retired` is the announcement's own delta ([§ 4.10](#410-retirement-is-a-rendered-state)), which is what tells a client what left and why | `null` |
| `retired.at` | rfc3339_ms | no | server clock | `"2026-08-20T09:11:04.000Z"` |
| `retired.by` | string | no | ≤ 64 B, the operator | `"aimla-pm"` |
| `retired.reason` | string | no | ≤ 255 B | `"host decommissioned"` |
| `derivation` | object | no | **never null**, as `activity` above | see below |
| `derivation.computed_at` | rfc3339_ms | no | server clock | `"2026-08-23T14:23:14.318Z"` |
| `derivation.fold_lag_ms` | int | no | ≥ 0; **computed, not stored** ([§ 2.3](#23-a-frozen-fold-is-the-dangerous-degradation)) | `117` |
| `derivation.cursor_event_id` | int | no | ≥ 0 | `9912837` |

**`character` is the one appearance fact this plane stores, and it is allocated, not drawn (card#12443).**
`character.species` is the body [§ 6.13](#613-the-character-allocation--one-species-per-seat-allocated-at-creation-and-kept-for-life) allocated the seat at its creation — unique among live
seats while the list allows, then on its floor, then least-used — and no runtime writer moves it: a
deploy's migration is the one thing that can, and that deploy bumps `feed_version` so every page re-loads
([§ 6.13](#613-the-character-allocation--one-species-per-seat-allocated-at-creation-and-kept-for-life)'s wire paragraph). D3 draws **this** body for the seat, through the generator's
forced-species path, never the key's own draw, and an intern of the seat never draws it
([FLOOR.md § 10.4](FLOOR.md#104-the-art-direction-as-a-specification)). Every other appearance field is
still the generator's pure draw from the key.

**`install_id` and `seat_id` are the seat→desk binding, and they are the whole of it.**
⭐ **Declared here by operator ruling, card#9208 (2026-09-09)** ([§ 13](#13-decisions-taken-revisable-at-review) row 38),
because a floor's whole layout rests on this pair and nothing in this document said so — **and it
SURVIVED that card's reversal of 2026-09-12 unchanged**: serving the map ([§ 8.7](#87-the-building-surface--the-layout-the-room-maps-and-the-message-that-says-one-changed))
moved where a room's map comes from and nothing about what a seat carries. The two members
above ride **every** seat object and **every** seat-scoped feed message — `seat.delta` and
`seat.retired` both carry them ([§ 8.3](#83-the-websocket-delta-feed)) — and D1's identity rule makes
them config-file resident and stable across session restarts, `/clear`, reboots, host renames and
harness upgrades ([D1 § 3.1](EVENT-SCHEMA.md#31-the-seat-config-file)). Three consequences, stated so
that neither end has to guess:

- **No third member is published for the binding, and none is coming** — no slot index, no desk id, no
  map reference. The desk a seat sits at is a pure function of this pair computed in the client
  ([FLOOR.md § 3.2](FLOOR.md#32-the-desk-slot-function)); the *mapping* is D3's by
  [§ 1.2](#12-non-goals--stated-so-an-implementer-cannot-widen-scope-in-good-faith), and what this plane
  owes is the **key it is computed from**. That is why declaring the binding costs this contract no wire
  member: the members already exist, and what was missing was the statement that they are load-bearing
  for something other than naming a seat.
- ⭐ **Since card#13117 the identity is `seat_id` alone, and `install_id` is the ROOM the seat is drawn
  in** — a console fact, `unassigned` for a seat the console has placed in no room, and no longer
  anything in the seat's config ([D1 § 3.3](EVENT-SCHEMA.md#33-authentication-and-the-identity-binding-rule),
  [`plan-13117-seat-identity.md § 3.3`](plan-13117-seat-identity.md)). The wire is unchanged: both
  members still ride every seat object and message, and `install_id` keeps its name. Until the slice
  that re-keys the client (plan § 3.4, S2) the browser's desk key and slot hash still read the pair;
  no act can change a seat's room before the console's move (plan § 4.2, S3), which lands after it.
- **Changing `seat_id` re-identifies the desk; it is not a rename** — a seat that reports under another
  id arrives as a new seat at a new desk and the old seat is one that stopped reporting. That is D1's
  rule and D1's cost, cited rather than re-decided here.
- **Uniqueness is site-wide among LIVE seats** — `UNIQUE KEY uq_live_seat (live_seat_id)`
  ([§ 6.4](#64-ddl)), card#13117; until that card it was per install, `uq_seat (install_ref, seat_id)`.
  A consumer may select a seat by `seat_id` alone. A retired id is never issued again, but two retired
  rows of one id can exist on a store that predates the card, and no read surface resolves a retired
  seat by id alone.

**`protocol_agent_name` is the seat→agent DECLARATION, and publishing it here is the whole of what
this plane does with it.** ⭐ **`card#7957`'s ruling *(d)*, built on the server's side on `card#9296`,
and on the reporter's on `card#9375`.** The seat declares its own protocol agent name in its own
config, and a seat running a build that includes `card#9375` emits it on every heartbeat
([D1 § 3.1](EVENT-SCHEMA.md#31-the-seat-config-file), [D1 § 6.14](EVENT-SCHEMA.md#614-reporterheartbeat));
the fold stores it against `(install_id, seat_id)` like every other heartbeat-carried fact and this
object carries it. Four consequences, stated so neither end has to infer them:

- **It is a label, not a member of the binding — and it carries a uniqueness INVARIANT no schema
  enforces.** [§ 8.2.1](#821-the-seat-state-object)'s *"`install_id` and `seat_id` are the seat→desk
  binding, and they are the whole of it"* is unchanged: nothing resolves a seat by this member.
  ⭐ **But a protocol agent name is UNIQUE among the seats of one
  `install_id`** — operator ruling, `card#9296`
  ([§ 13](#13-decisions-taken-revisable-at-review) row 50). Two seats of one install declaring the
  same name — whatever either one's check state; [§ 8.3.3](#833-the-coordination-objects) rule 1 is
  the one statement of which seats count — is an **install misconfiguration**, not one agent at two
  desks: they remain two desks
  with two distinct bindings, and what has failed is the **name**, which has stopped identifying
  either of them. ⛔ **No `UNIQUE KEY` enforces it, deliberately**: the store would have to refuse the
  second seat's heartbeat or fail its fold — a typed label taking down the liveness backstop of a seat
  that is otherwise healthy — and whichever seat heartbeated first would keep the name, which is a
  pick by arrival order. ⛔ **No seat can detect it either, which is why the invariant is stated
  here and enforced at the consumer.** A seat's own check asks *is my declared name in the roster*
  ([D1 § 3.1](EVENT-SCHEMA.md#31-the-seat-config-file)), so two seats declaring `"pm"` both find
  `"pm"` there and **both** emit `checked`; only a party holding the whole install sees both seats.
  [§ 8.3.3](#833-the-coordination-objects) rule 1 states what that party does with it, and this
  plane still mints no state from the violation. Changing the name re-identifies no desk and moves no
  character, which is D1's rule and D1's cost, cited rather than re-decided here.
- **This plane performs no check of its own and mints no state from it.** The check ran on the
  declaring box, where the roster was; `protocol_agent_name_check` is its outcome carried verbatim. A
  server-side re-check would be a second identity surface with no better information, which is the
  shape `card#7957` rejected in option (b).
- ⛔ **A `disagreed` or `undeclared` name resolves to nothing, and neither does a name equal to some
  `seat_id`.** Only a declaration joins ([§ 8.3.3](#833-the-coordination-objects)).
- **Both members are version-bearing** by [§ 6.5](#65-the-fold)'s subtraction — neither is one of the
  ten — so a seat that edits its declaration emits one delta on the heartbeat that carries the
  change, and none on the 1,439 that do not. They cost the store two nullable columns at the end of
  an existing projection, which is [§ 6.9](#69-migrations-on-a-live-events-table) rule 2's path and
  needs no `ALTER` on `events` at all.

**`protocol_agent_role` is the roster's ROLE for that declaration, relayed — a label, never a slot,
and never interpreted here.** ⭐ **Operator ruling 2026-10-03 on `card#11144` (Q5 A):** on the roster
read its name check already makes, the reporter relays `roster[].role` of the entry the declared name
selects ([D1 § 3.1](EVENT-SCHEMA.md#31-the-seat-config-file)); the fold stores it against
`(install_id, seat_id)` beside the name pair and this object carries it. It inherits the name's
posture point for point: it is not a member of the binding, nothing resolves a seat by it, this plane
performs no check of its own on it, and it is version-bearing by the same subtraction — a roster edit
under an unchanged name is one delta on the heartbeat that first relays it. It costs the store one
more nullable column at the end of the same projection. ⚠ **`null` is the answer for more than one
reason, and the wire keeps them legible:** `protocol_agent_name_check` says whether the name was
`checked` at all, and under `checked` a `null` role is an entry with no slug-shaped `role` or a name
two roster entries share — the seat's `selftest` detail names which. A seat on a reporter that predates
the member relays nothing, so its role is `null` too.

**`blocked_since` is a PROMOTION out of [§ 8.2.3](#823-the-seat-detail-response), not a new fact to
source.** The value has always existed server-side: `detail` carries *"the open attention request if
any"*, and that request's `opened_at` is a stored column ([§ 6.4](#64-ddl)) the seat row already points
at through `open_attention_ref`. What changes is the **surface** — one nullable timestamp onto the
snapshot — and no column, no event, no derivation rule and no ceiling moves with it. § 8.2.3's reason
for keeping `detail` off the snapshot is priced on *"~1.5 KiB of counters on every seat"*, which is an
argument about a drill-down payload and not about a member that is `null` on every seat that is not
blocked; the size table below carries what it actually costs, measured rather than argued. It is
version-bearing by [§ 6.5](#65-the-fold)'s subtraction — it is not one of the ten — so entering and
leaving `blocked` is delivered on the edge that already emits a delta for `activity_state`, and
[§ 8.3](#83-the-websocket-delta-feed)'s volume is unchanged: an attention edge emitted one delta before
and emits one now, carrying one more member in its patch. **Why it is published rather than left to a
consumer to reconstruct: nothing else on this object dates the wait.** `activity.last_event_time`
([§ 3.2](#32-the-activity-event-set) admits `attention.request` to the activity set) equals the
request's `event_time` at the instant the hand goes up and then **moves with the next activity event of
any kind**, so a consumer reading it as *since when* would silently re-date a forty-minute wait to the
last thing that happened near it. A blocked seat is a request for a human, the only ordering such a
request has is how long it has been open, and this is the one member that carries it.

**`stalled_since` gives a stall its identity, as `blocked_since` gives a wait its own.** `render_state` says that a
seat is stuck and not which stall it is in, so a client that was cut off while a seat recovered and stalled again
reads *stalled* before and after, with nothing between. The person alert
([D3 § 5.8](FLOOR.md#58-the-person-alert)) tells the two apart by this member. `activity.last_received_at` cannot
stand in: a subagent's stop or another session's turn moves it within one stall. The column is the one
[§ 4.3](#43-the-derivation-function)'s `S` reads, so publishing it adds no column, no event and no rule, and it is
version-bearing on the edge that already moves `activity_state`. It has one writer, the `turn.end` of
[§ 4.4](#44-activity-states-every-entry-and-exit-edge)'s *enter* row; every exit clears it from the object. ⚠ **Two
sessions of one seat stalled at once** publish the newest stall, the one `api_error_type` names; when that one
clears first, the member goes back to the older stall's time. The member is null while the seat is `blocked`, which
outranks `stalled` ([§ 4.3](#43-the-derivation-function)), so a stall that outlasts another terminal's question is
published again, and announced again by the person alert, when the seat returns to `stalled`.

**`longest_open_call` is a second ordering of rows the fold already holds, not a new fact to source
(card#12113).** `action` is the **newest** open call, and [§ 10](#10-worked-example-the-clear-trace-folded-end-to-end)'s
trace shows what that costs a consumer asking *how long has this seat's longest call been running*: at E3
an intern's `Bash` replaces the dispatch `A` as `action` while `A` stays open, so a reader of `action`
sees a call a few seconds old over a dispatch that may have run for an hour. The rows that answer the
question are already in `calls` — the seat's open set, `closed_at IS NULL`, which `ix_open (seat_ref,
closed_at)` selects ([§ 6.4](#64-ddl)), each row carrying its `opened_received_at` — and the fold already
reads that set once a pass: `StateRecompute` picks the newest open call, ordered by `opened_at` and then
`id` descending, into `current_call_ref`, and `SeatFacts::action()` then reads that one row by its ref.
This member is the **same set ordered the other way**, picked beside it in `StateRecompute` into
`longest_call_ref` and read by `SeatFacts` by that ref: **ordered by `opened_received_at` ascending, then
`id` ascending** — one key and one tie-break, so two calls received in the same millisecond still have one
answer. ⚠ **The key differs from the newest pick's on purpose.** `action` orders on the seat's narrative
`opened_at`, because it answers *what did the agent most recently start* — the seat's own claim, which the
drill-down shows as one. This member exists to be subtracted from the server clock
([§ 3.3](#33-the-two-ages-and-the-arithmetic-each-one-is-computed-by)): it orders on the basis the age is
computed from, so the call it names is the one whose `started_received_at` yields the largest age, and
under host skew the two orderings may disagree about which of two close calls is first — each is right
for its own question, and each member says which clock it is on. **Three
members and no more**: the `call_id` (so the drill-down's timeline can find it, as it finds `action`),
the `tool_name` (so a consumer can say *a dispatch* or *Bash*) and the server-clock `started_received_at`
(so the age is [§ 3.3](#33-the-two-ages-and-the-arithmetic-each-one-is-computed-by)'s exact one). The
descriptor, the scope and the parent are deliberately **not** carried: the consumer this serves —
[D3 § 4.1](FLOOR.md#41-the-lobby--the-building-summary)'s directory plaque — names the seat and the tool,
and the drill-down reads the full open-call list from [§ 8.2.3](#823-the-seat-detail-response) as it
always did. It is version-bearing by [§ 6.5](#65-the-fold)'s subtraction — not one of the ten — and
**it moves only on an edge that already emits a delta**: a call opening or closing moves `open_calls`
(and usually `action`), so the volume of [§ 8.3](#83-the-websocket-delta-feed) is unchanged, and a
heartbeat moves it not at all. `null` exactly when `open_calls` is 0, by construction, once the
recompute has written its column — [§ 6.9](#69-migrations-on-a-live-events-table) rule 2 states the one
window before that; when `open_calls` is 1 it names the same call `action` names. It costs the store
one nullable reference column on `seat_state`, placed after `current_call_ref` as [§ 6.4](#64-ddl)'s
DDL lists it ([§ 6.9](#69-migrations-on-a-live-events-table) rule 2's path, which also states what a
seat publishes until the column is first written), and the worst-case object the bytes the size table
below measures. **A delta's `changed[]` is not computed by comparing seat
objects**: `SeatDelta::between()` walks a hand-kept map, `SeatDelta::WIRE_MEMBER`, from the keys of
`SeatFacts::versionBearing()`'s fingerprint to the wire members, so the member is added to both the
fingerprint and the map — the guard test that reds a fingerprint key with no map entry is what catches a
build that adds one and not the other. A rebuild ([§ 6.6](#66-rebuild-from-the-log))
re-derives it exactly, as it does `current_call_ref`.

**`idle_since` and `idle_nudge_after_s` are the idle horizon a machine consumer keys on, and both are
published, not acted on (card#9418).** ⭐ **The contract was agreed with that consumer — the bridge's idle
watchdog, a `fleet_read` reader of the snapshot ([§ 9](#9-read-side-authentication)) — in fleet
coordination.** It nudges a seat that has sat `idle` past a horizon with work pending; the
pending-work signal and the nudge are the bridge's, and this plane mints nothing from either member — the
non-goal of [§ 1.2](#12-non-goals--stated-so-an-implementer-cannot-widen-scope-in-good-faith) holds. Four
properties, each one the consumer depends on:

- **`idle_since` is on THIS SERVER's clock, which is not the clock `blocked_since` is on.** The two
  `_since` members are siblings and are not one basis: `blocked_since` is the seat's narrative
  timestamp, while `idle_since` is the `received_at` of the event whose fold made rule 4 of
  [§ 4.3](#43-the-derivation-function) true — or the sweep pass's own instant when the sweeper's write
  did, with no event behind it. So `server_time − idle_since` is
  [§ 3.3](#33-the-two-ages-and-the-arithmetic-each-one-is-computed-by)'s receipt-age arithmetic, exact,
  and host skew never enters it; the seat clock would give a resumed seat a three-hour idle, which is
  the outcome § 3.3 exists to forbid.
- **Minted fresh on every entry, never carried over.** The recompute that writes `activity_state`
  compares it with the stored value: entering `idle` stamps the instant, staying `idle` keeps it (a
  heartbeat, a `session.end` or a context sample re-dates nothing), and every other state nulls it.
  The consumer's re-arm key is `(seat, idle_since)`, so an idle → working → idle blip it polled past is
  witnessed by the changed value. It keys on `activity_state` and never on `render_state`:
  [§ 4.2](#42-render-precedence) masks `idle` behind a non-live link rather than clearing it, so a seat
  that goes `stale` and returns is one idle period. It is version-bearing by
  [§ 6.5](#65-the-fold)'s subtraction, and it moves only on the `activity_state` edge that already
  emits a delta, so [§ 8.3](#83-the-websocket-delta-feed)'s volume is unchanged. A seat already `idle`
  when the column was added was given its `activity.last_received_at`, which is the edge's own value
  when the event that minted it is still the seat's newest activity event and an approximation
  otherwise; a rebuild
  ([§ 6.6](#66-rebuild-from-the-log)) re-derives the fold-minted value exactly.
- **`idle_nudge_after_s` is ABSENT, not null, when nothing is declared.** It is the horizon this seat
  resolves to; on this plane that is the install's configured value, with no per-seat override. The
  consumer tells *idle past its declared horizon* from *no horizon declared* by the key's presence, so
  a default emitted on the wire would erase the one distinction it reads. ⛔ **A malformed configured
  value — anything but a whole number from 1 to 86,400 — is UNDECLARED too, never a refusal**: the key
  is absent, which fails safe for the consumer (it nudges nobody), and every process keeps running. It
  is made loud instead: each snapshot or seat response that withheld it counts
  `idle_horizon_malformed` on fleet health ([§ 7.2](#72-this-planes-own-counters-and-badges)) and writes
  one log line naming `MEZZANINE_IDLE_NUDGE_AFTER_S`, never its value. A refusal at configuration load
  was the first design, and it took down every process running on uncached config (card#9418 review).
- **The horizon is configuration, so it rides no delta.** None of § 6.5's three writers moves it — a
  process reads it once, and changing it is a redeploy — and a delta's shallow merge could not carry its
  absence; [§ 6.5](#65-the-fold) names it outside the version-bearing set for those two reasons. It
  reaches a consumer on the snapshot and the detail response, which is what the consumer polls.

> **`subagents[].activity_state` (card#12451).** A member of each element of `subagents`, so it is on the
> delta's `patch` whenever the array is, and on the seat-detail response's open-call list
> ([§ 8.2.3](#823-the-seat-detail-response)) on every dispatch call, uncapped — `null` there on an ordinary call,
> whose column holds the default and is read by nothing. It rides REST under
> [§ 8.1](#81-two-surfaces-two-compatibility-postures)'s additive rule — no `api_version` move, a consumer ignores
> what it does not know — and the stream is served with its client, so no `feed_version` move either. **Why not
> nullable:** a null here would be *this reporter has not said*, and the floor's one honest render of that is the
> same as `idle`'s — no laptop — which `FLOOR.md` § 5.6 forbids; the fold's `working` at open is a fact every
> reporter already asserts of an open call (D1 § 8.6). Its cost is in the size table above, which the tool
> re-prints from the worked blocks below, every element of which carries the member.
>
**`subagents` is capped at 8 with the true count beside it, and that is a stated reduction rule, not a
silent truncation.** D1's index cap admits up to 64 open calls; a side table rendering 64 interns is a
list, not a desk. The 8 kept are the most recently started, `subagents_open` always carries the true
number, and the per-seat detail endpoint returns all of them. The cap is what keeps the worst-case seat
object inside the message bound below.

**Sizes — MEASURED, by serializing an artefact published in this document** (`json.dumps`, no
insignificant whitespace). Every row below names the block it is measured from, and
`tools/design/verify-fleet-state.py` re-derives all seven on every run:

| Object | Bytes | How |
|---|---|---|
| seat state, typical | **2,381 B** | the seat object of the [§ 8.2.2](#822-worked-snapshot) snapshot, serialized |
| seat state, worst case | **6,996 B** | the `patch` of the [§ 8.3.2](#832-worked-worst-case-delta) block, serialized |
| snapshot envelope | **362 B** | the [§ 8.2.2](#822-worked-snapshot) snapshot **less** its one seat object: fleet health + one install wrapper |
| snapshot, 4 seats | **~9.9 KB** typical, **~28 KB** worst | 362 + n × the above |
| snapshot, 50 seats | **~119 KB** typical, **~350 KB** worst | — |
| delta, typical | **323 B** | the [§ 8.3.1](#831-worked-delta) example, serialized |
| delta, worst case | **7,789 B** | the [§ 8.3.2](#832-worked-worst-case-delta) block itself, serialized |

**The worst case is published as an object rather than described as a construction, and that is the
whole point.** An earlier draft labelled these figures *Measured* while the worst case existed only as a
sentence naming six of roughly twenty bounded fields — which is not reproducible, and a figure nobody
can reproduce is not a measurement whatever it is labelled. The block in
[§ 8.3.2](#832-worked-worst-case-delta) is built by four rules, so a reviewer can check the *object* as
well as the byte count:

1. **Every nullable field is populated**, including the ones no real seat carries together — a retired
   seat with an open call is not a reachable state, and this is a size bound rather than a scenario.
2. **Every bounded string is at its bound** — and for the WIRE-SOURCED ones (`tool_name`,
   `descriptor`, the subagent titles and types, `model_label`, `project_label`, `harness_label`)
   that bound is, since card#9283, **enforced at the ingest**: an event carrying one of those
   fields over its published bound is refused outright ([D1 § 12.1](EVENT-SCHEMA.md#121-validation-order)
   step 10), so this rule rests on a checked contract rather than on producer-side discipline, and
   no larger value can reach this object. The server-minted strings below (`retired.by`,
   `retired.reason`, `task.ref`, `task.title`) are bounded at their own write sites instead. The
   list: 32 B `install_id`, 48 B `seat_id`, 16 B `character.species`, 64 B `tool_name`, 200 B
   `descriptor`, 120 B `step.purpose`, 64 B `step.file`, 8 subagents at 120 B titles and 32 B types, 120 B `task.title`, 64 B `task.ref`, 48 B
   `model_label`, 128 B `session_id`, 48 B `project_label`, 32 B `harness_label`, 32 B
   `activity.last_kind`, 24 B `reporter.version`, 64 B `retired.by`, 255 B `retired.reason`, and 175 B
   of `selftest_failed` names (D1's 256 B cap on `selftest`, eight keys).
3. **Every enum is at its longest member**, which is why the object reads `catching_up`,
   `session_closed_turn_open`, `authentication_failed` and `board_card`. ⚠ `task.source` reads
   `board_card` and **not** `coord_thread`, which is not a style change: `coord_thread` was the
   longest member until [§ 4.9](#49-the-task-title-merge-and-what-is-not-specified-here) retired it
   with tier 2, so the longest member became `board_card` and every figure below moved 2 B with it.
4. **Every integer takes its own declared bound, and the JS-safe integer ceiling where it has none** —
   2⁵³−1 (16 digits, 17 with a sign), the same ceiling D1 § 6.0 admits and D1's own verifier uses for
   its worst-case arithmetic. Both halves are load-bearing and an earlier revision stated only the
   second: `context.used_tokens` correctly reads 10,000,000, its declared bound, while `open_calls`
   and `subagents_open` carried the ceiling despite
   [§ 8.2.1](#821-the-seat-state-object) giving them a closed one with a mechanism behind it (a
   `SMALLINT UNSIGNED` column) — so they now read **65,535**. The
   error was in the safe direction, over-sizing the object by 22 B, which is exactly why it survived:
   these four rules are what this document offers a reviewer *in place of* a reachable scenario, so a
   block that does not follow them is not checkable and the byte figure is back to being asserted.
   Where a bound genuinely is open — `state_version`, `reporter.uptime_s`, `cursor_event_id` — the
   ceiling is deliberately pessimistic, so the bound cannot be falsified by a fleet that runs longer
   than anyone planned.

The worst-case delta at 7,789 B sits inside the **8 KiB per-message bound** this design holds itself to
([§ 8.3](#83-the-websocket-delta-feed)) at **1.05×**, with **403 B** spare. `step` is 347 B of it: the member with its strings at their bounds and its
`"step",` entry in `changed[]`. Its two free-text strings double when every character is one JSON escapes, and
the feed's own serializer (`App\Feed\Outbox`) then writes 7,971 B for this block, 221 B inside the bound
(card#15488). (⭐ Built, card#13258: `subagents[].species` at its 16-B bound on each of the cap's eight elements cost 232 B.) card#12443's `character`
cost it 55 B: the member at its 16-B bound and its `"character",` entry in `changed[]`.

**No pagination, and the threshold at which that stops being true.** A 50-seat snapshot is ~119 KB, which
is one response. Past **200 seats** (~477 KB typical) the snapshot should page by install — stated now
as the trigger, and deliberately not built, because building pagination for a four-seat fleet is
mechanism for a case that does not exist and the trigger is one number away from being noticed.

#### 8.2.2 Worked snapshot

```json
{
  "api_version": 2,
  "server_time": "2026-08-23T14:23:14.400Z",
  "fleet": {
    "db": "ok",
    "fold": "ok",
    "sweep": "ok",
    "sweep_last_run_at": "2026-08-23T14:23:08.002Z",
    "stats": "ok",
    "stats_last_run_at": "2026-08-23T14:20:04.311Z",
    "ingest_last_receipt_at": "2026-08-23T14:23:14.201Z",
    "max_fold_lag_ms": 117,
    "seats_total": 4,
    "seats_live": 4
  },
  "installs": [
    {
      "install_id": "aimla",
      "seats": [
        {
          "install_id": "aimla", "seat_id": "aimla-pm", "character": { "species": "snail" },
          "state_version": 48219,
          "render_state": "working", "link_state": "live", "activity_state": "working",
          "unknown_reason": null, "api_error_type": null, "stalled_since": null, "blocked_since": null,
          "idle_since": null, "idle_nudge_after_s": 600,
          "action": {
            "call_id": "01K3TA4E5F6G7H8J9K0M1N2P3Q", "tool_name": "Bash",
            "descriptor": "Bash: composer test",
            "started_at": "2026-08-23T14:23:09.882Z",
            "started_received_at": "2026-08-23T14:23:14.201Z",
            "agent_scope": "main", "parent_call_id": null
          },
          "longest_open_call": {
            "call_id": "01K3TA6G7H8J9K0M1N2P3Q4R5T", "tool_name": "Agent",
            "started_received_at": "2026-08-23T14:23:05.420Z"
          },
          "step": {
            "tool_name": "Bash", "purpose": "Run the export tests", "file": null,
            "open": true, "turn_open": true, "asked": false
          },
          "open_calls": 2, "open_turn": true,
          "subagents": [
            { "call_id": "01K3TA6G7H8J9K0M1N2P3Q4R5T", "title": "draft the D1 event schema",
              "subagent_type": "coder", "activity_state": "working", "started_at": "2026-08-23T14:23:01.004Z",
              "species": "snail" }
          ],
          "subagents_open": 1,
          "task": { "title": "ingest endpoint", "source": "board_card",
                    "ref": "card#7338", "as_of": "2026-08-23T14:05:00.000Z",
                    "degraded": false },
          "context": { "used_pct": 73.2, "used_tokens": 146401, "total_tokens": 200000,
                       "source": "harness", "sampled_at": "2026-08-23T14:41:00.310Z",
                       "sampled_received_at": "2026-08-23T14:41:04.880Z" },
          "model_label": "claude-opus-5",
          "session": { "session_id": "a7f2c918-4d0b-4e11-9a3c-7b5e2f81d604",
                       "started_at": "2026-08-23T14:22:40.201Z", "source": "clear",
                       "project_label": "mezzanine", "harness_label": "claude-code/2.1.240" },
          "activity": { "last_event_time": "2026-08-23T14:23:09.882Z",
                        "last_received_at": "2026-08-23T14:23:14.201Z",
                        "last_kind": "tool.start" },
          "delivery": { "last_receipt_at": "2026-08-23T14:23:14.201Z",
                        "last_heartbeat_at": "2026-08-23T14:23:00.412Z",
                        "no_data_since": null, "clock_skew_ms": 412,
                        "spool_lag_events": 0, "oldest_unsent_age_s": null,
                        "seq_epoch": "01K3T0000A5N7M2X9V4B6D0FGH", "last_seq": 48211 },
          "badges": ["lossy"], "badges_since": "2026-08-23T09:14:02.118Z", "enabled": true,
          "protocol_agent_name": "pm", "protocol_agent_name_check": "checked",
          "protocol_agent_role": "pm",
          "roundtable_agent_name": "pm-solo", "roundtable_agent_name_check": "checked",
          "reporter": { "version": "0.1.0", "platform": "linux", "uptime_s": 401150,
                        "selftest_failed": [] },
          "retired": null,
          "derivation": { "computed_at": "2026-08-23T14:23:14.318Z", "fold_lag_ms": 117,
                          "cursor_event_id": 9912837 }
        }
      ]
    }
  ]
}
```

Read the object against [§ 3](#3-delivery-is-not-activity): `activity.last_received_at` and
`delivery.last_receipt_at` are equal here because the newest event *is* an activity event. On a quiet
seat they diverge, and the divergence is the whole point — `delivery` keeps moving with the heartbeat,
`activity` does not. And read its two calls against [§ 8.2.1](#821-the-seat-state-object)'s two members
(card#12113): two calls are open — the `Agent` dispatch, opened first, and the main agent's `Bash`, opened
eight seconds later — so `action` is the `Bash` (the newest) and `longest_open_call` is the `Agent` (the
oldest, received at 14:23:05.420), which is what lets a consumer see the dispatch's age while the seat's
newest call is a short one; the `subagents` entry is that same dispatch, by `call_id`. The `step` is the `Bash`
as well: the newest call that is the main agent's and not a dispatch.

#### 8.2.3 The seat detail response

`GET /api/fleet/seats/aimla-pm` returns `aimla-pm`'s object above inside the REST envelope — `api_version`
and `server_time` first, as the snapshot carries them, then the object's own members, then a `detail`
member. `detail` carries the full
`heartbeat_counters` and `heartbeat_predicates` snapshots, this plane's `seat_counters` rows, the open
call list in full (not capped at 8, each dispatch call with its `activity_state`), the open attention request if any, and the current session's turn
statistics — and, **for an operator only**, `console_url` (card#9416). It is the drill-down's source and is deliberately **not** in the fleet snapshot: putting
~1.5 KiB of counters on every seat of every snapshot would multiply the fleet payload by ~2 to serve a
panel that is open for one seat at a time.

**One value has been promoted out of `detail` onto the seat object, and the boundary is stated so the
next one is argued rather than assumed.** [§ 8.2.1](#821-the-seat-state-object)'s `blocked_since` is the
open attention request's `opened_at` — see that section for why. What stays here is everything whose
cost is the ~1.5 KiB above: the counter snapshots, the uncapped call list, the turn statistics and the
**rest** of the open attention request — its `request_id`, `source`, `notification_kind` and
`call_id`, none of which any desk renders. The rule the promotion is admitted under is that a
member belongs on the snapshot when **every** desk needs it to render honestly and it is bounded by a
scalar; a member belongs here when one open panel needs it.

**`detail.console_url` is the one member whose presence depends on WHO reads, and it lives here for
that reason** (card#9416). It is the current session's [§ 6.4](#64-ddl) `sessions.console_url` — the
address of that session's console on claude.ai ([D1 § 6.3](EVENT-SCHEMA.md#63-turnstart)) — and it is
present only when the request's signed-in account passes the `operate` gate (card#9415): **absent**,
not `null`, for an observer and for every `mzr_` machine token, which carries no account, so a reader
who may not follow the link cannot tell whether one exists. For an operator it is `null` when the
seat has no current session or the session reported none. ⛔ It is on no seat object, so the snapshot
and every `seat.delta` — which every signed-in observer receives — cannot carry it; the drill-down
fetches it from this response when it opens. Adding it to [§ 8.2.1](#821-the-seat-state-object)
would publish a live console's address to every reader of the floor.

#### 8.2.4 The fleet health object

Carried by three surfaces — `GET /api/fleet/health`, the `fleet` member of every snapshot, and the
`fleet` member of every `feed.heartbeat` and `fleet.health` message — and therefore stated once here,
with its value vocabularies enumerated. **The health fields are the same on all three, byte for
byte**; `GET /api/fleet/health` carries **one further member, `counters`, and the snapshot and the feed
never do.** That asymmetry is stated as part of the contract rather than left to be discovered, because
a consumer that assumed the three were identical would read a missing `counters` as a zeroed one.

| Field | Type | Null? | Bounds | Example |
|---|---|---|---|---|
| `db` | enum | no | `ok` · `down` — `down` is the [§ 2.2](#22-fail-posture-per-path) fail-closed posture, and it is the only value that can accompany a response with no seat data | `"ok"` |
| `fold` | enum | no | `ok` · `lagging` (any seat's `fold_lag_ms` > 60,000) · `stalled` (any seat > 300,000), per [§ 2.3](#23-a-frozen-fold-is-the-dangerous-degradation) | `"ok"` |
| `sweep` | enum | no | `ok` · `stalled` — `stalled` past **60 s** since `sweep_last_run_at`, which is [§ 2.2](#22-fail-posture-per-path)'s dead-sweep rule; the field exists because that rule had a threshold and no field to put it on | `"ok"` |
| `sweep_last_run_at` | rfc3339_ms | **yes** | server clock; `null` before the sweeper's first pass | `"2026-08-23T14:23:08.002Z"` |
| `stats` | enum | no | `ok` · `stalled` · `not_started` — `stalled` past **15 min** since `stats_last_run_at`, three of the stats job's cadences ([§ 2.1](#21-processes)); `not_started` before its first run. It moves no `fleet.health` message of its own: the next `feed.heartbeat` carries it | `"ok"` |
| `stats_last_run_at` | rfc3339_ms | **yes** | server clock, the end of the stats job's last finished run, one with nothing to collect included; `null` before the first | `"2026-08-23T14:20:04.311Z"` |
| `ingest_last_receipt_at` | rfc3339_ms | **yes** | server clock, newest receipt of any seat; the `ingest_receiving` predicate's input ([§ 5](#5-server-side-predicates-and-their-controls)) | `"2026-08-23T14:23:14.201Z"` |
| `max_fold_lag_ms` | int | no | ≥ 0, the maximum over **the same population `seats_total` counts** — every seat no operator has retired, not only the live ones. One population, named once, because `fleet.fold`'s thresholds ([§ 2.3](#23-a-frozen-fold-is-the-dangerous-degradation)) are stated over *any* seat and two fields of one object reading two populations can disagree: a `stale` seat 117 s behind would set `fleet.fold` to `lagging` while `max_fold_lag_ms` read `0`. A silent seat contributes `0` on its own once its cursor catches up, so widening the population costs nothing and closes that gap | `117` |
| `seats_total` | int | no | ≥ 0, excluding retired seats — which leave this count at `retired_at`, in the same transaction that takes their desk off the floor ([§ 4.10](#410-retirement-is-a-rendered-state)) | `4` |
| `seats_live` | int | no | ≥ 0, `link_state == "live"` | `4` |
| `counters` | object | **yes** | **`GET /api/fleet/health` only.** Every fleet-scoped counter whose `Exposed` cell names this surface — `batches_failed.<detail>`'s global rows (one member per [D1 § 12.2](EVENT-SCHEMA.md#122-error-responses) `server_error` `detail`), `unattributed_refusals`, `auth_failed_by_ip`, `revoked_token_presented` ([§ 7.1](#71-d1s-server-side-counters--where-they-live)) and `feed_resync_required`, `feed_gap_detected`, `snapshot_served`, `snapshot_denied`, `token_wrong_surface`, `purge_backlog_rows`, `board_poll_ok`, `board_poll_failed`, `board_link_failed` (card#12447), `idle_horizon_malformed`, `character_floor_unread` (card#12443, [§ 7.2](#72-this-planes-own-counters-and-badges)), `intern_species_seed_failed` (card#13258, [§ 7.2](#72-this-planes-own-counters-and-badges)), and the coordination route's derived counters ([§ 7.1](#71-d1s-server-side-counters--where-they-live), card#12239 — every D1 § 18.8.1 row not marked *specified, not derived*): `coord_delivery_received` (one member per binding, as `coord_delivery_received.<hook>`, the member set being the bindings `coord_hooks` holds), `coord_signature_invalid`, `coord_delivery_duplicate`, `coord_delivery_ignored.<event_type>` (one member per subscribed event type), `coord_attribution_unresolved`, `coord_name_malformed`, `coord_to_from_labels` — one `BIGINT UNSIGNED` member each, read from `global_counters`, monotonic and never reset. Whenever the object is present **every one of them is**, each at `0` before its first increment: a per-member omission is forbidden, because an omitted counter and a zero counter are the same wire shape to a consumer and only one of them is true. It is `null` — and **only** — when `db` is `down`, because they live in the store and a response that could not reach it cannot report them; reporting `0` there would be `docs/KANBAN.md § G-1`'s clean zero on the very surface [§ 2.2](#22-fail-posture-per-path) built its read posture to keep honest. `null` says *we could not read these*; `0` would say *nothing has happened* | `{"purge_backlog_rows": 0, "token_wrong_surface": 0, …}` |

**Why `counters` is on the endpoint and not on the object.** [§ 7.1](#71-d1s-server-side-counters--where-they-live)
declares that its tables answer *where each counter is stored, which surface exposes it, and which badge
it raises* — and for the nine counters this member was minted for, the answer to the second was a surface that
carried no field for them. `purge_backlog_rows` is the instrument [§ 6.7](#67-retention-and-purge) relies on to make a
falling-behind purge *"fall behind visibly"*, and `token_wrong_surface` is marked **operator alert**;
both were readable on no surface this document defined, which is a counter that reads zero forever by
another route. They belong on `GET /api/fleet/health` rather than on the shared object because that
endpoint's stated purpose is *"is the aggregation plane telling the truth right now"*
([§ 8.2](#82-rest)) and it is polled by an operator, while the shared object rides **every** snapshot
and a `feed.heartbeat` every 15 s — those monotonic integers on that path would be permanent bytes
carrying, almost always, no news. `tools/design/verify-fleet-state.py` now reds when a counter's
`Exposed` cell names fleet health and this member does not list it, so the two tables cannot drift
apart again.

**No aggregate rolls three health facts into one.** A single `fleet.status: "degraded"` would make "the
store is down" and "one seat's derivation is 70 s behind" the same value, and the whole argument of
[§ 2.2](#22-fail-posture-per-path) is that those two have different postures. D3 may compose a banner
from these; the wire keeps them apart.

#### 8.2.5 The headlines

`GET /api/fleet/headlines` answers what the building did over the trailing 24 hours (card#15935). A window and not *today*,
so no time zone enters it; the window's end is the `server_time` the answer carries.

```json
{ "api_version": 2, "server_time": "2026-08-23T14:45:00.000Z",
  "window_hours": 24,
  "turns_finished": { "total": 212, "most": { "seat_id": "pebble", "turns": 41 } },
  "requests_answered": { "total": 4, "longest_open_ms": 1080000 } }
```

| Member | Type | Nullable | Meaning |
|---|---|---|---|
| `window_hours` | integer | no | the length of the window the counts are over |
| `turns_finished.total` | integer | no | the moves of a seat from `working` to `idle` in `seat_state_transitions`, each event behind one counted once, dated by that event's `received_at`. **About** the turns that finished: a turn whose last open call the sweeper closed is counted when the sweeper reached it, under `cause: orphan_timeout`, one that ended on an API error or was interrupted leaves another state and is not counted, and most of those that ended during an outage of more than about five minutes are not counted either (below) |
| `turns_finished.most` | object | yes | the seat with the most of them, as `seat_id` and `turns`; the lower `seat_id` of two alike; `null` when `total` is 0 |
| `requests_answered.total` | integer | no | `attention_requests` rows resolved in the window whose `resolution` is `granted`, `denied` or `human_input`. Every other member of the column is a request that ended without a person's answer |
| `requests_answered.longest_open_ms` | integer | yes | the greatest `waited_ms` of those rows: how long the request **stayed open**, which includes an approved command's own run time; `null` when `total` is 0 |

- **It names a seat and nothing else.** No title, no descriptor, no tool and no room is in it. It is an aggregate of what the
  same signed-in reader can already read seat by seat on the timeline.
- **A retired seat's rows are left out**, by the one read filter ([§ 4.10](#410-retirement-is-a-rendered-state)).
- **It stores nothing**: a query over two tables the fold keeps for 14 days ([§ 6.7](#67-retention-and-purge)), each ranged on
  its own `ix_purge`. `resolved_at` is the seat's clock, as the reporter sent it, so a seat whose clock is wrong puts its
  answers in the wrong hours.
- **A turn is dated by when this server received its end**, not by the row's `at`. The table records what the fold did: a
  rebuild ([§ 6.6](#66-rebuild-from-the-log)) keeps the rows already there and adds one, at the instant it runs, for each turn
  it replays, so a count by `at` would repeat them all as today's. A row with no event, one the sweeper wrote, is dated by its
  `at`.
- **Turns received while the fold was stopped count from their receipt, not from when it caught up, if their seat is still
  reporting when it does.** The turns of a seat that has by then been silent for more than 300 s are left out, because the
  fold finds it `stale` or `offline`. A rebuild run while the seat is reporting again adds them. A turn cut by a
  silence of more than 900 s is the exception two bullets down.
- **Most turns that ended during an outage of more than about five minutes are not counted.** A turn is counted only where
  the fold moves its seat from `working` to `idle`, and a seat renders those two only while its link is `live`
  ([§ 4.2](#42-render-precedence)). A reporter that reaches this server again puts a heartbeat ahead of the events it
  saved, and where the oldest of them is more than 300 s old that heartbeat makes the seat `catching_up`
  ([§ 4.5](#45-link-states)) until a later one reports a younger backlog or none. The turns folded in between write no such
  row. A request the reporter had already built when the outage began is resent first, as it was built, so the few turns in
  it can still count. A backlog whose oldest event is 300 s old or less leaves the seat `live`, and its turns count from
  their receipt, with the exception the next bullet states.
- **A turn that was open when its seat fell silent for more than 900 s is not counted, whether the fold was running or
  stopped when its end was received**, if the fold had applied its start by the time the seat reported again. The
  sweeper closed that turn while the seat was `offline`, and a `turn.end` does not open it again
  ([§ 4.6.1](#461-the-turn-has-no-timer-of-its-own)), so nothing moves from `working`. This holds where the fold applied no
  tool start or finish of that turn after the sweeper closed it: one applied later opens the turn again, unless it is an
  `aborted` finish, and even if it was received before the close; the turn is then counted as any other is. A rebuild that
  replays the turn's start, run while the seat is reporting, adds the turn if its end was folded while the seat was `live`.
  An end folded while the seat was `catching_up` stays left out, because the replay applies the same heartbeat before it.
- **A helper that comes back adds a turn to the count.** Where the server closed a helper's call on a guess and the turn
  had already ended, that close moves the seat from `working` to `idle` and is counted. The helper's next command opens
  the call again ([§ 6.5](#65-the-fold)), and its real stop is a second such move: two turns counted for the one that
  ended.
- **A rebuild can add turns to the count.** The replay reopens a call the sweeper had closed. Where the call's real end was
  received later, the replay can turn that end into a move from `working` to `idle` of its own, dated by its receipt, and the
  sweeper's row stays beside it: up to one turn more for each such call, and none more for it at a second rebuild. Where no
  end was ever received, the call stays open until a sweep closes it again ([§ 6.6](#66-rebuild-from-the-log)), which can
  add one such row, and with it one turn, at each rebuild. The live fold reopens such a call too, at its helper's next
  command ([§ 6.5](#65-the-fold)), so the two differ only for a call whose helper started nothing after the close.
- **`mezzanine:rebuild --since=<time>` can lower `requests_answered`.** It deletes all of the seat's `attention_requests`
  rows and replays only the events received at or after that time, so a request asked before it is no longer counted, even
  one answered after it. `total` stays lower, and `longest_open_ms` can be, until those answers would have left the window
  or a rebuild without `--since` replays them. `turns_finished` loses nothing: the transition rows are kept.
- **Measured on a live store of 16 seats** (2026-12-29, MariaDB 11.8): the transitions range read 3,987 of 47,831 rows and
  answered in 8.6 ms, the median of 21 runs on a loaded host (44.7 ms the slowest); the requests range answered in under 1 ms.
  Each turn in the range costs one read of its event by primary key, so the time grows with the rows a rebuild adds: over all
  14 days of every seat, which is what the range holds for a day after every seat is rebuilt, it answered in 1.5 s (1.6 s the
  slowest).
- A store that cannot be read is `503 fleet_unavailable`, as every read here is ([§ 2.2](#22-fail-posture-per-path)), and never
  a day with nothing in it.

### 8.3 The WebSocket delta feed

⭐ **Transport: native Server-Sent Events — `GET /api/fleet/stream`, `text/event-stream`, served by
PHP-FPM through `Illuminate\Routing\ResponseFactory::eventStream()` (verified in this tree:
`Illuminate\Routing\ResponseFactory::eventStream()`, laravel/framework 13.26.1 — cited by symbol
rather than by vendor line, which a `composer update` moves). No daemon, no broadcasting package, no protocol library, no websocket-capable proxy module.**
Ruled on card#9287 (2026-09-12), reversing the earlier pin to Laravel Reverb, on one load-bearing fact:
**this feed is one-way.** Every row of the table below reads `server → client` in its Direction
column and none reads the reverse — re-derive it by reading the column, not this sentence;
[§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq) states there is no client→server channel
on this surface and refuses to add one; [§ 9](#9-read-side-authentication) refuses the live feed to
machine consumers. A bidirectional Pusher-protocol daemon was more machinery than this design uses, and
Reverb's `guzzlehttp/psr7 ^2.6` pin against this tree's 3.1.0 — three HTTP-stack downgrades to install
it — was the price of that surplus. [§ 13](#13-decisions-taken-revisable-at-review) row 46 carries the
alternatives and the reversal cost.

**One stream, fleet-wide — no per-install channel.** Every message carries its `install_id` where it
has one ([§ 8.3.1](#831-worked-delta)); a client holds one stream and reads every install off it, and
the handler filters per subscriber under [§ 9](#9-read-side-authentication) — today that filter admits
everything, and it is where a per-install ACL would attach: [§ 14](#14-open-questions-for-the-review-loop)
item 7 records the operator's ruling that fleet-read is all-or-nothing, for now, and it reopens before
a second organisation's install reports in. The earlier revision's `private-fleet.{install_id}` channel is retired with the
protocol that needed it, and two costs go with it: the browser's **six-connections-per-origin** limit
on HTTP/1.1, which one `EventSource` per install would have exhausted at the second tab of a
three-install fleet; and [FLOOR.md § 14](FLOOR.md#14-open-questions-for-the-review-loop) item 14's
cold-start window, which existed only because a client had to know an install to subscribe to it.
Both close by construction rather than by rule. (The connection limit is DOCS-CITED — the HTTP/1.1
specification's own guidance and every mainstream browser's implementation of it put the per-origin
ceiling at six; it is **UNVERIFIED** for this deployment's actual browsers and protocol version, and
over HTTP/2 it does not bind at all. The closure act is cheap and is not required by anything here:
one stream is at the limit under no version of the claim.)

**Authentication is the route's ordinary middleware.** `EventSource` sends the session cookie on a
same-origin request (DOCS-CITED, WHATWG HTML § *Server-sent events*: the fetch is made with the
request's credentials mode set to `same-origin` unless `withCredentials` is set), so the stream is
gated by the same session + MFA stack as the page
([§ 9](#9-read-side-authentication)); there is no `/broadcasting/auth` and no channel authorization
callback. **Framing:** each message is one SSE event and `data:` carries the whole envelope, `t`
included — ⛔ **`t` is the SOLE discriminator a client may dispatch on, and an
earlier revision of this section said a client "may dispatch on either", which is false against the
primitive this design pins.** `ResponseFactory::eventStream()` writes an `event:` line for **every**
message unconditionally, defaulting to the literal `update` when the yielded value is not a
`StreamedEvent`. Per WHATWG HTML, a non-empty `event:` field sets the dispatched event's type, and the
`message` type — the one `EventSource.onmessage` listens for — is used **only** when that field is
absent or empty. So under this primitive `onmessage` can **never** fire, whatever is yielded: a builder
who writes `es.onmessage` receives **zero** messages on a stream that opened perfectly, which renders as
F19 and sends an operator after the proxy for a client-side bug. ⭐ **Therefore `event:` carries the
fixed literal `mezzanine` on every message of this feed**, the client registers exactly one
`addEventListener("mezzanine", …)` ([FLOOR.md § 2.2](FLOOR.md#22-connect-snapshot-deltas)), and `t` inside the
envelope is what it switches on. One listener rather than one per type is the deliberate choice: with
per-type listeners a message type added in a later release is **silently dropped** by an older bundle,
whereas a single listener carries an unknown `t` to a default branch that can ignore-and-count it
**and the branch is fixed here, because no other section owns it: an unknown `t` is IGNORED and
counted, never a trigger for resync.** [§ 8.1](#81-two-surfaces-two-compatibility-postures)'s
ship-together row is why that branch is narrow rather than why it is safe — it is reachable only across
a deploy window, where a reloaded server is writing types an already-open bundle does not know, which is
precisely the window `fleet.reload` exists to close. The envelope is still one
value written twice by one writer. ⛔ **No `id:` field is ever written and `Last-Event-ID` is ignored
on the request**: SSE's built-in resume is exactly the replay buffer
[§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq) refuses, and the primitive as shipped
writes none — a builder who adds one has re-opened that decision. No `retry:` is written either; the
reconnect cadence is the client's ([FLOOR.md § 2.2](FLOOR.md#22-connect-snapshot-deltas)).

| Message `t` | Direction | When | Payload |
|---|---|---|---|
| `seat.delta` | server → client | a seat's `state_version` advanced, except on a seat already retired ([§ 6.5](#65-the-fold)) — ⭐ a room move among them (card#13117, [§ 4.10](#410-retirement-is-a-rendered-state)): `changed[]` names `install_id`, `patch` carries the new room, and the message's own `install_id` is that room. A move is not a removal: the consumer keeps the seat under its `seat_id` and draws it in the new room ([FLOOR.md § 3.5](FLOOR.md#35-retirement-and-the-only-removal)) | `install_id`, `seat_id`, `state_version`, `at`, `changed[]`, `patch{}` |
| `feed.heartbeat` | server → client | every **15 s**, one row fleet-wide, unconditionally | `server_time`, `fleet{}` (the same health object the snapshot carries) |
| `seat.retired` | server → client | the retirement act ran, from either of its operator entry points ([§ 2.1](#21-processes), [§ 4.10](#410-retirement-is-a-rendered-state)) — one implementation, so one producer. ⭐ **This message is a REMOVAL instruction**: the consumer drops the seat ([FLOOR.md § 3.5](FLOOR.md#35-retirement-and-the-only-removal)), and it is the only message on this feed that does | `install_id`, `seat_id`, `reason`, `at` |
| `fleet.reload` | server → client | a deploy — written by `mezzanine:feed-reload` ([§ 2.1](#21-processes)) before the deploy's opcache wait — no deploy reloads PHP-FPM, and the deploy user cannot — carrying the release's `feed_version` whether or not it changed, because the deploy is the one act that knows the code moved. ⛔ **Terminal**: the handler ends the stream after delivering it — **and writes `feed.close{reason:"reload"}` first**, so the end is a stated server decision rather than the unexplained silence [FLOOR.md § 9](FLOOR.md#9-failure-paths-and-their-observables) F3 routes to the dead-feed render (the `feed.close` row below owns that member) — which is what takes an open stream off the previous release's code, since opcache revalidation reaches new requests only. ⚠ **The message is written on every deploy; the client's RELOAD BANNER is not raised by every one** — it is raised on a `feed_version` the client does not know ([§ 8.1](#81-two-surfaces-two-compatibility-postures), [FLOOR.md § 9](FLOOR.md#9-failure-paths-and-their-observables) F8), which is unchanged by this row. An unchanged `feed_version` after a deploy means **the wire did not move**, and a client whose bundle is one release old is by that definition still correct on it — so it reconnects, keeps rendering, and is asked to reload only when the wire actually changes. Reading the terminal end as a reload prompt would put a banner in front of every viewer on every deploy | `feed_version`, `reason` |
| `fleet.health` | server → client | **on connect** — the handler's first yield, read from the store once the stream's cursor has been, `db: "down"` when that read fails — and whenever `db`, `fold` or `sweep` changes value ([§ 2.1](#21-processes)'s heartbeat daemon writes the change) | `fleet{}` ([§ 8.2.4](#824-the-fleet-health-object)) |
| `coord.thread` | server → client | ⛔ **NOT PUBLISHED — operator ruling 2026-10-23 (card#12239 r2): the floor shows message animations and no held coordination state, and every fact on this object is held.** Specified at [D1 § 18.6](EVENT-SCHEMA.md#186-coordthread) and [§ 8.3.3](#833-the-coordination-objects) for a consumer that wants it; derived from nothing today, and D1 § 18.8 step 8 receives and ignores the `issues` actions that would mint it. The `feed_outbox.t` member stays so that publishing it again is a code change and not a migration; the client's branch for it is ignore-and-count | `coord_thread{}` ([§ 8.3.3](#833-the-coordination-objects)) |
| `coord.round` | server → client | a post is made on a coordination thread of a repository bound to this install or to the fleet — the opening post (an `issues.opened`) and every comment ([D1 § 18.7](EVENT-SCHEMA.md#187-coordround)); **the one coordination message the floor renders**, as an edge, on arrival ([FLOOR.md § 5.7](FLOOR.md#57-the-coordination-thread-line)) | `coord_round{}` ([§ 8.3.3](#833-the-coordination-objects)) |
| `room.map` | server → client | a room's map was **saved, restored or removed** in the admin console ([§ 8.7](#87-the-building-surface--the-layout-the-room-maps-and-the-message-that-says-one-changed)) — one implementation, written on commit of the revision it announces, carrying the room's `install_id`, and delivered on the one stream — a client's rendered set is the snapshot's installs and never the layout's ([FLOOR.md § 4.6](FLOOR.md#46-the-building-layout)), and an authored room need not be among them, which under the retired per-install channels was why this row had to fan out to every channel; the stream has nothing to fan out to | `install_id`, `map_version` (`null` after a removal: the room is back on the shipped default), `at` |
| `building.layout` | server → client | the building layout — the floor plan included, card#9292 — was saved or restored in the admin console ([§ 8.7](#87-the-building-surface--the-layout-the-room-maps-and-the-message-that-says-one-changed)), one row on the stream, as `feed.heartbeat` is — a layout change concerns every floor | `layout_version`, `at` |
| `feed.close` | server → client | the handler is ending this stream **on its own decision**, and says why, and the set is **exactly four**: `stalled` — a tick did not complete within [§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq)'s stall bound; `session` — [§ 9](#9-read-side-authentication)'s 15 s re-check **reached the store, and the store said the session or its MFA is gone**; `unavailable` — **a read of the store did not answer**, which is one condition reached three ways: the **connect** read of `feed_outbox` failed, so this stream never had a cursor to start from; a **tick**'s read failed, so it has nothing left to deliver; or [§ 9](#9-read-side-authentication)'s session re-check came back without an answer about the session. The three carry one reason because the viewer's situation is one situation — the store cannot be read — and [FLOOR.md § 9](FLOOR.md#9-failure-paths-and-their-observables) F5 renders it once. On `unavailable` the client retries on the **backed-off** cadence [FLOOR.md § 2.2](FLOOR.md#22-connect-snapshot-deltas) owns, which is not the flat one an ordinary drop takes; `reload` — **the deploy's terminal `fleet.reload` has been delivered and the handler is ending the stream because of it** (the `fleet.reload` row above, written by [§ 2.1](#21-processes)'s `mezzanine:feed-reload`). ⭐ **This member exists because the alternative is an ending the client cannot tell from a killed worker.** The handler already returned on that row and wrote nothing, so every routine deploy ended a stream with no `feed.close` at all — and [FLOOR.md § 9](FLOOR.md#9-failure-paths-and-their-observables) F3 rules that such a stream *"ended for a reason the server did not choose, and is F1's silence arriving early"*, which puts **feed down — polling** in front of every viewer on every deploy against a perfectly healthy fleet. Here the store is readable, nothing was lost, and the server chose: the reason says all three. ⭐ **What the CLIENT does with it is RULED — operator ruling A4, 2026-09-13 ([FLOOR.md § 14](FLOOR.md#14-open-questions-for-the-review-loop) item 20): on a deploy that does not change `feed_version` the viewer sees NOTHING** — the client reconnects silently, and the reload banner is raised only on a `feed_version` it does not know ([§ 8.1](#81-two-surfaces-two-compatibility-postures)). This member is what makes that silent reconnect possible, and the ONLY thing that does: `reason:"reload"` is how a client tells a deploy's end from a failure, because a stream that delivered `fleet.reload` and then died unexplained is, at the client, the same wire as one killed a moment after it. ⚠ **Two ends of a deploy carry no `reload`, and each is correct for the stream it ends:** a stream that missed the message and was ended by the deploy's backstop ([§ 2.1](#21-processes)'s feed-reload row) ends with no `feed.close` at all — its consumer had stopped taking messages, and the unexplained-end path below is its truth; and a reconnect attempted inside the deploy's maintenance window is refused `503` (`php artisan down` holds until the opcache wait is over), which the client's silent reconnect must ride out rather than render — a behaviour this row declares and [FLOOR.md § 2.2](FLOOR.md#22-connect-snapshot-deltas) owns. A stream that ends with no `feed.close` ended for a reason the server did not choose (a worker killed, the proxy, the network), and the client treats the two alike except that `session` sends it to sign in rather than to reconnect ([FLOOR.md § 9](FLOOR.md#9-failure-paths-and-their-observables) F3, F7) | `reason`, `at` |

**`fleet.health` is on this table because [§ 2.2](#22-fail-posture-per-path) and
[AT-D2-12](#at-d2-12-the-store-failing-is-never-a-quiet-zero) both require it**: with the store down the
connection is accepted and immediately sent `fleet.health` with `db: "down"`, which is the whole reason
the connection is accepted at all in that posture: it is opened to say why, and ends with
`feed.close{reason:"unavailable"}` in the same breath ([§ 2.2](#22-fail-posture-per-path)). It is a separate message type from `feed.heartbeat` even though
both carry the same object, because the heartbeat is unconditional and periodic — a client that inferred
health only from heartbeats would learn about a store outage up to 15 s late, on the one path where the
client is waiting to be told why there is nothing.

**Envelope** — every message: `{"feed_version":4,"t":…,"server_time":"…", …}`.

**`feed.heartbeat` is the property that makes the whole surface honest.** Without it, a stream that has
silently died is indistinguishable from a fleet where nothing is happening — which is exactly the
failure this product exists to remove, one layer further out than D1 solved it. So: the server sends a
heartbeat every 15 s whether or not anything changed, and **a client that has seen no message of any
kind for 45 s (3 intervals) treats the feed as dead**, renders a feed-down indicator, and reconnects
— ⚠ **except inside the reload grace [FLOOR.md § 2.2](FLOOR.md#22-connect-snapshot-deltas) owns**,
where a stream this section's own `feed.close{reason:"reload"}` ended is re-opened silently and that
section's clause (2) says what the strip reads instead.
15 s and 3× are the same shape as D1's own 60 s/300 s heartbeat-and-alarm pair, scaled to a channel
where the round trip is milliseconds instead of a WAN flush.

**The tick: 250 ms, and it delivers rather than merges.** The handler reads `feed_outbox` every
250 ms and writes every admitted row past its cursor, in `id` order, as one flush. 250 ms is chosen
because it is below the ~300 ms at which a human notices a change in latency (the same threshold D1
derives its hook budget against, and — separately — the same order as the ~300 ms status-line
debounce D1 records for the harness itself,
[D1 § 6.0](EVENT-SCHEMA.md#60-conventions-and-how-harness-payloads-are-read), DOCS-CITED), so a
stream delivers at most **4 batches/s** and the floor cannot be made to flicker faster than a person
can see. ⚠ **An earlier revision called this coalescing — *a seat's changes inside a tick are merged
into one message* — and it is withdrawn here (card#9287), because it was never legal:**
[§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq)'s rule applies a delta iff its
`state_version` is the client's plus one, so a message carrying the *last* of two versions minted in
one tick is a gap to every client, not a merge. The per-seat message rate is therefore the writers'
property and not the transport's: [§ 6.5](#65-the-fold)'s rule enqueues one row per transaction that
bumps `state_version`, and the fold bumps once per projected event whose version-bearing fields moved
(`StateRecompute` runs after every event — an earlier revision of this sentence said *once per pass over
a seat's unfolded window*, which the build never did; corrected on card#12451's design round 3, where
the per-event rule is load-bearing) — so what this tick bounds is delivery granularity per stream, and the *4 msg/s per seat regardless of what the seat
does* that the earlier revision promised is not a property anything here provides.

⭐ **This withdrawal reconciles the document to code that already shipped, rather than asking for a
change to it.** `server/app/Feed/SeatDelta.php` (card#7827, ratified on its PR) emits **one delta per
`state_version` increment** and says why in its own docblock — *"a coalesced message and a lost message
are the same wire shape to a consumer"*, so every merged burst would cost the client a full seat
resync and the optimisation would **add** traffic. That build filed the contradiction back at this
document as card#7838's first item, which asked D2 either to drop coalescing or to give a merged
message an explicit spanned-versions field. This section takes the first, which is what the running
code already does — so the doc-vs-code divergence that item exists to close is closed by deletion, and
no builder has to reconcile anything.

**Volume, derived from D1's kind-table ceiling.** State-changing events per seat-day at the ceiling:
6,000 tool events + 1,200 turn events + 1,440 context samples + 120 subagent + 80 session + 100
attention + 40 compaction + 4,936 subagent activity = **13,916**, i.e. **0.161 msg/s/seat** before coalescing.
The population is every kind in [D1 § 6.0](EVENT-SCHEMA.md#60-conventions-and-how-harness-payloads-are-read)'s
kind table except `reporter.heartbeat`, which is the cross-check that it is complete: D1's own ceiling sum is
18,356/seat-day, and 18,356 − 1,440 heartbeats − 3,000 = 13,916, the 3,000 being the part of
`subagent.activity`'s row ([D1 § 6.15](EVENT-SCHEMA.md#615-subagentactivity)) that is duplicate `working`s — each
carries the value the server already holds, moves no version-bearing member and emits no delta (card#12451).
For a 50-seat fleet that is **8.1 msg/s** and, at the measured 323 B typical delta,
**~2.5 KiB/s** per connected client (8.05 × 323 B = 2,600 B/s). Heartbeats are **not** in that number and must not
be: an **ordinary** `reporter.heartbeat` — one that moves nothing but the six `delivery` bookkeeping
members and `reporter.uptime_s` — moves no version-bearing member ([§ 6.5](#65-the-fold)), so it emits no
delta, and the client's ages come from
`server_time` plus each seat's stored timestamps ([§ 3.3](#33-the-two-ages-and-the-arithmetic-each-one-is-computed-by)).
Emitting a delta per heartbeat would add 1,440/seat/day of pure noise, a 10 % increase in feed traffic
carrying no information. The heartbeat that carries *news* is a different case and does emit — that
exception set is [§ 6.5](#65-the-fold)'s, named there **once**, closed against the version-bearing one,
and deliberately not enumerated again here, where a second copy could drift from it.
Its members are **edge-triggered**, single digits per seat-day, and no more belong in this figure than
the sweeper's own `stale` transition does: 13,916 counts state-changing **events**, and both classes sit
outside it, which is why it stands unchanged.

**What the outbox adds to that, on the write side.** Every message above is one `feed_outbox` row
written in its producer's transaction — so every figure in this paragraph is also a row count: at the
ceiling, 13,916 rows/seat/day of deltas plus one fleet-wide heartbeat row per 15 s (86,400 ÷ 15 a day,
not one per install), each carrying its envelope serialized once, whether or not a browser is open to
read it. That is the cost of a queue with no memory of its own: ~400 B per delta row against the
~756 B [§ 6.8](#68-sizing) already spends on the event that caused it, retained a minute rather than
fourteen days. And on the read side, each open stream is **four reads per second**
of a table that is almost always empty past the cursor — at ten browsers, forty reads a second, each the
one statement whose plan [§ 6.7](#67-retention-and-purge) states, over a table whose rows past the cursor are, at the 50-seat ceiling, 8.05 ÷ 4 ≈ **2.0 rows**
on the average tick and none at all on a quiet fleet — which is the design's own 250 ms rather than a
number this amendment mints.

**Message bound: 8 KiB.** The worst-case delta is 7,789 B, measured by serializing
[§ 8.3.2](#832-worked-worst-case-delta), so the bound cannot bind on a conforming message; it exists so that a future field addition that would
breach it fails a test rather than a client. SSE imposes no per-message maximum of its own — a `data:`
line is unbounded by the protocol (DOCS-CITED, WHATWG HTML § *Parsing an event stream*, which states
no length limit on a field value) — and what sits between the handler and the browser buffers by chunk,
never by message, so there is no second limit for this one to interact with (the earlier revision's
*read the deployed `config/reverb.php`* closure act is retired with the daemon). The
`feed_outbox.message` column carries the same 8 KiB as a `CHECK` ([§ 6.4](#64-ddl)), so a breach fails
at the write rather than at a client.

**The handler, stated as the loop it is.** One FPM worker, one browser, one generator handed to
`eventStream()`; nothing below is a daemon and nothing survives the request.
⛔ **Every store read in it is inside a `try`, and an earlier revision of this pseudocode had no error
path at all** — which mattered more than a missing branch usually does, because the primitive wraps the
whole generator in `try { … } catch (Throwable $e) { report($e); }`: an uncaught `PDOException` ends the
response **silently**, with no `feed.close`, after whatever had already flushed — and a silent end is
the one ending this design refuses, because the client cannot tell it from a killed worker and takes
the flat reconnect cadence instead of the backed-off one F20's stampede is priced against
([FLOOR.md § 2.2](FLOOR.md#22-connect-snapshot-deltas)). **Both reads fail the same way and carry the
same reason**: the store cannot be read, so the stream has nothing left to deliver and ends with
`feed.close{reason:"unavailable"}` ([§ 2.2](#22-fail-posture-per-path)). ⛔ An earlier revision held the
stream open on a tick failure, froze its cursor and made the stream the messenger of the outage; that
posture is **withdrawn** (operator ruling, 2026-09-12, card#9287) and nothing below restates it:

```
GET /api/fleet/stream                       -- session + MFA middleware (§ 9); text/event-stream
  set_time_limit(0)
  -- EVERY yield below is `new StreamedEvent('mezzanine', $json)` and never a bare value.
  -- The message names are shorthand for that object; see the note under this block.
  cursor    = SELECT COALESCE(MAX(id), 0) FROM feed_outbox   -- BEFORE ANYTHING IS YIELDED: the first
                                            -- frame tells the client to read the snapshot (§ 8.4)
                                            -- THE HIGHEST COMMITTED ID, below which no id is still
                                            -- to commit (the writers' gate, below).  no history,
                                            -- ever (§ 8.5)
  yield fleet.health(read the store now)    -- the FIRST frame, whatever the cursor read answered;
                                            -- db:"down" if its own read fails (§ 2.2's
                                            -- stream-connect row)
  if the cursor read failed:                -- cursor = 0 is REFUSED (it would replay the whole
     yield feed.close{reason:"unavailable"} -- retention window); the browser retries on FLOOR § 2.2's
     return                                 -- backed-off cadence
  tick_started = now;  auth_done = now
  loop:
     sleep until 250 ms after tick_started
     if now - tick_started > 45 s:          -- the PREVIOUS tick's writes blocked that long.  checked
                                            -- HERE -- before the read -- so a stream that was blocked
         yield feed.close{reason:"stalled"} -- past § 6.7's retention ENDS rather than reading past a
         count feed_resync_required; return -- purged row.  see the three notes below
     tick_started = now                     -- stamped BEFORE the writes it is there to measure
     rows = SELECT id, t, install_id, message FROM feed_outbox   -- ON FAILURE: yield
             WHERE id > cursor                                    -- feed.close
             ORDER BY id                                  -- {reason:"unavailable"} and RETURN.  no
                                            -- cursor is held, nothing is frozen, and there is no
                                            -- resume: the client re-opens and re-snapshots (§ 2.2)
     for row in rows:
         if visible_to(reader, row): yield row.message     -- § 9's per-subscriber filter
         cursor = row.id
         if row.t == "fleet.reload":                        -- terminal (§ 2.1's feed reload)
             yield feed.close{reason:"reload"}              -- the server CHOSE this end, so it SAYS so.
             return                                         -- a bare return here ends the stream with
                                                            -- no feed.close at all, which FLOOR § 9 F3
                                                            -- reads as "a reason the server did not
                                                            -- choose" -- F1's 45 s silence path, and
                                                            -- `feed down -- polling` on every routine
                                                            -- deploy against a healthy fleet
     if now - auth_done >= 15 s:
         switch session_and_mfa_recheck(reader):            -- re-READ from the store (§ 9).  ONE
             case valid:        auth_done = now             -- outcome continues the stream; every
                                                            -- other one ENDS it
             case invalid:      yield feed.close{reason:"session"}   -- the store ANSWERED: gone
                                return
             default:           yield feed.close{reason:"unavailable"}  -- the read did not answer
                                return                      -- ABOUT THE SESSION -- an error, a lock,
                                            -- a permission refusal, a lost connection.  `default`
                                            -- and not a named third case, so no exception escapes
                                            -- the switch into the primitive's catch(Throwable) and
                                            -- ends the response with no feed.close at all (§ 9)
```

⛔ **Every `yield` above is `new StreamedEvent('mezzanine', $json)` — a bare value is a DIFFERENT
wire.** The pseudocode names the message; it does not name the object that carries it, and the
difference is the whole of the rule the framing paragraph above states. `eventStream()` sets
`$event = 'update'` and reads an event name off the yielded value **only** when that value is
`instanceof \Illuminate\Http\StreamedEvent`, whose constructor is `(string $event, mixed $data)`
(`Illuminate\Routing\ResponseFactory::eventStream()` and `Illuminate\Http\StreamedEvent`,
laravel/framework v13.26.1, read at source; unchanged through v13.34.0). So a builder who follows this block
literally and yields the bare envelope ships `event: update` on **every** message, the client's one
`addEventListener("mezzanine", …)` ([FLOOR.md § 2.2](FLOOR.md#22-connect-snapshot-deltas)) never
fires, and the floor renders F19 against a stream that opened perfectly — the same failure the
framing rule exists to prevent, reached by the one route that rule does not close. ⚠ **`$data` is the
already-encoded JSON STRING**, not an array or an object: the primitive re-encodes only a value that
is neither string nor numeric, so passing the string is what puts the bytes
[§ 8.3.1](#831-worked-delta) shows on the wire rather than a re-encoding of them.

⛔ **`eventStream()`'s third argument is passed `null`.** Its default is the string `'</stream>'`, and
on the generator's return the primitive writes one more frame — `event: update`, `data: </stream>`
(`Illuminate\Routing\ResponseFactory::eventStream()`, the `filled($endStreamWith)` branch). That frame
carries an `event:` in no row of the table above, a `data:` that is not JSON, and it would arrive
**after** every `feed.close` — which is exactly what
[FLOOR.md § 2.2](FLOOR.md#22-connect-snapshot-deltas) reads to decide whether the server chose to end
the stream. A builder who omits the argument ships a wire the client cannot dispatch and a close
reason it cannot see.

Three things in it are load-bearing and each is argued elsewhere, so they are named here once. **The
first yield is `fleet.health`**, and the cursor is read before it, which is [§ 2.2](#22-fail-posture-per-path)'s
stream-connect posture and the half of [AT-D2-12](#at-d2-12-the-store-failing-is-never-a-quiet-zero)
the previous transport could not build — *on connect* was a socket-server event with no server
installed, and here it is the handler's first frame. The cursor comes first because that frame is what tells the
client to read the snapshot: every change is then above the cursor or in that snapshot
([§ 8.4](#84-snapshot-then-deltas)). **The read is a visible
prefix, because the writers commit in id order**: `feed_outbox.id` is auto-incremented and assigned
inside the writer's transaction, so left alone a row's id can be below the cursor while its transaction
is still open, and a reader that advanced past it would never deliver it. ⛔ **THE COMMIT-ORDER GATE.**
Every writer locks one row — `SELECT name FROM plane_state WHERE name = 'feed_outbox_gate' FOR UPDATE` —
immediately before its one `INSERT`, and its `COMMIT` or `ROLLBACK` releases it. **The property:** a
writer is assigned its ids only after it holds the gate, and the previous holder released it by ending
its transaction, so every id below a committed id is itself committed, or was rolled back or purged and
will never appear. A read of `id > cursor ORDER BY id`, in any snapshot, therefore sees a prefix; the
cursor cannot pass an id that is still to become visible, and a row is readable the moment it commits.
**No clock enters the argument** — it is [§ 6.5](#65-the-fold)'s for `events` under the seat lock, on one
row for the whole table, and it rests on the same auto-increment fact stated there.
**It holds for the writers that take the gate**: `App\Feed\Outbox::transaction()` is this repository's
only insert into the table, which `EveryOutboxWriterTakesTheGateTest` scans for; a program outside this
repository that writes the table is checked by nothing. **It does not deadlock**: the gate is the last
lock a writer takes, and its holder needs only an append and a commit. **What it costs a writer:** one
primary-key read per transaction that publishes, and writers that publish at the same instant wait for
each other's insert and commit — never for each other's work, because the gate is taken after it. **A
missing gate row throws** and rolls the transaction back: a locking read of an absent row makes no
writer wait, so a store restored without the row would otherwise lose messages with nothing showing it.
Until the row is back the fold stops on that error and its supervisor restarts it, `events` keeps what it
has not folded, and no message is lost; the migration that added the row does not run twice, so an
operator puts it back with
`INSERT IGNORE INTO plane_state (name, at) VALUES ('feed_outbox_gate', UTC_TIMESTAMP(3));`.
⚠ **A writer frozen between its `INSERT` and its `COMMIT` stalls every other publisher** until its
connection ends, and nothing in this tree bounds that; each waiter fails at the store's lock-wait timeout,
which the fold and the sweeper count as contention and retry. **A waiting fold or sweeper still holds its
seat's `seat_state` lock**, so ingest for that seat waits too, and answers `503` with `detail`
`store_contended` once its own 11 s lock wait runs out ([§ 2.2](#22-fail-posture-per-path)); the reporter
keeps the batch and retries. That is a stall that shows in
`fold_lag_ms`, where the row it holds back would otherwise be a message lost. **The cursor starts at the
highest committed id** and is set by nothing the client sends, which is what makes the outbox
transient — below. A row committed after that read is delivered, and may already be in the snapshot the
client then fetches: harmless, because [§ 8.4](#84-snapshot-then-deltas)'s per-seat watermark is what
discards those, and the classes with no watermark ([§ 8.3.3](#833-the-coordination-objects)) had nothing
before connect to duplicate. ⚠ **The fleet-wide classes are the exception that enumeration missed, and they are not covered by a watermark.** A `feed.heartbeat` carries a whole `fleet{}` ([§ 8.2.4](#824-the-fleet-health-object)) — including `seats_total`/`seats_live`, which move without a `fleet.health` change-row behind them — read before its row was inserted. One read before this stream's connect-time `fleet.health` and committed after its connect read is delivered AFTER that frame. So a client's fleet counts can be REGRESSED to a slightly older value until the next heartbeat, and [FLOOR.md § 2.3](FLOOR.md#23-membership-a-seat-or-an-install-the-client-does-not-hold)'s lobby discrepancy check runs off exactly those counts, spending one spurious snapshot fetch. **D3 therefore ignores a `fleet{}` whose `server_time` is not newer than the one it holds** — a monotonicity rule that costs one comparison, owed because the symptom is a periodic unexplained fetch rather than a visible error. ⛔ **The wire fact is this document's and the filter is the render layer's, and saying it only here is what card#9287's maintainer round found**: the rule existed at exactly one site in the repository, in the document a client builder does not build from, while [FLOOR.md § 2.1](FLOOR.md#21-the-seven-values-the-client-computes-about-a-seat-or-about-itself-closed) — the **closed** statement of what that client does for itself — never carried it, so a builder working from D3 neither had the rule nor was permitted to invent it. It is now carried there and tracked as an obligation in [FLOOR.md Appendix A](FLOOR.md#appendix-a--every-obligation-addressed-to-this-document), which is the mechanism this repository has for a rule that crosses the boundary; this paragraph states the condition and cites the discharge rather than being the only home of both.
[AT-D2-25](#at-d2-25-a-concurrent-writer-cannot-strand-a-message-behind-a-streams-cursor) tests both
reads, because a test of the tick alone passes over a defect in the connect.

**The stall check is at the top of the loop, before the read, and measures from the previous tick's
START.** Both halves are load-bearing and an earlier revision of this pseudocode had neither, which
made the bound unfireable: it stamped the clock *after* the flush, so the difference it computed was
the sleep and never the blocked write. Measured from the tick's start, the difference spans the writes;
checked before the read, a stream whose write blocked longer than
[§ 6.7](#67-retention-and-purge)'s 60 s **ends instead of reading**, so it can never advance its cursor
across a row the purge removed while it was blocked — the silent loss a skipped `coord.round` would be
([§ 8.3.3](#833-the-coordination-objects)). ⚠ **What this check cannot do is fire while a write is
blocked**, because a blocked `yield` runs no further line of the handler: `eventStream()` does the
`echo`/`ob_flush()`/`flush()` itself on the generator's behalf, and a client that stops reading
altogether suspends the handler inside it. So the bound ends a **slow** consumer on its own clock, and
a **frozen** one at the moment its write returns — which is the host's to bring about, and is stated as
R2's teardown clause below rather than promised here.
[§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq) prices both.

**`feed_outbox` is a transient queue and not the replay buffer [§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq)
refuses — stated as a rule, with the two mechanisms that keep it one.** It is the queue
[§ 6.5](#65-the-fold)'s per-writer rule enqueues to, and under this transport that sentence is literally
true for the first time: the row is inserted in the transaction that bumps `state_version`, so a delta
and the state it announces commit together or not at all — a property the broadcast-after-commit shape
of the previous transport could not offer. A stream's cursor starts at the outbox head *at connect* and
only ever moves forward; no request parameter, header (`Last-Event-ID` included) or message can set it
lower. So a row is delivered to the streams that were open when it committed and to nothing else: a
client that reconnects gets a snapshot, exactly as § 8.5 says, and never *the messages it missed*.
That is what makes the table's retention a property of **reader lag** and not of **reader absence**:
[§ 6.7](#67-retention-and-purge) keeps a row 60 s — the stall bound plus one heartbeat — because no
stream past the stall bound is still reading, and a row nobody was connected to read is purged unread.
**What happens to that row is nothing**, and that is the point: the fact it announced lives in
`seat_state`, `seat_state_transitions` and the rest of the store, and reaches every later reader at
its next snapshot; the outbox never held anything the store did not. The one message class that is
*not* in any store — the coordination objects, [§ 8.3.3](#833-the-coordination-objects) — is lost to
an absent reader exactly as it was lost under the previous transport, which § 8.5 already names and
[§ 14](#14-open-questions-for-the-review-loop) item 14 already owns.

⛔ **Two conditions this transport depends on cannot be established from this repository, and they
are written here as named, checked deploy requirements — never as assumptions.** When a condition is
not establishable locally, the check's correct output is to say so, by name, on a surface the far end
reads. This section is that surface. ⭐ **Who runs them is SPLIT, because one of the two cannot be
automated and an earlier revision of this section assigned both to `bin/deploy.sh` anyway.** R2's
configuration half, and R1's ini half, read the host's own FPM configuration, need no credential, and
belong in `bin/deploy.sh` as a gate that refuses on a red — ⭐ **and since card#9300 they are one**, in
`fpm_code_reload_ready`, the deploy's one reader of the FPM SAPI's own phpinfo (`php-fpm -i`), the pools
running as the deploy user with their `php_value` / `php_admin_value` / `php_flag` overrides, and the
`.user.ini` files over the app's scripts — widened to R1's and R2's values rather than duplicated, and
judged on the pool `MEZZ_STREAM_POOL` names. Every refusal in it was written only after the value it
refuses had been measured on a host where it could be (R1's results below; R2's `pm.status_listen`), and
`output_buffering`, which measured harmless, is reported and never refused. R1's **wire** half needs a stream opened
with a signed-in MFA session — [§ 9](#9-read-side-authentication) refuses machine consumers on
this route deliberately, so there is no credential a deploy script can present — and could not run
during a deploy in any case, because `bin/deploy.sh` holds the application in maintenance mode across
the window a 125-second stream check would need. It is therefore an **operator runbook step**, run
against the deployed origin after any deploy that changed the stream path, the proxy, or the pool.
Assigning it to the deploy script would have shipped a check that is skipped on every run, which is
worse than one nobody claimed to have run.

**R1 — nothing between PHP-FPM and the browser may buffer or compress the stream.** *Declared:* the
handler sends `X-Accel-Buffering: no` and `Cache-Control: no-cache` on every stream response (the
primitive sets both, with `Content-Type: text/event-stream`, in
`Illuminate\Routing\ResponseFactory::eventStream()`'s header array) and flushes after every message.
*What this repository cannot see:* whether the reverse proxy honours that header for a FastCGI
upstream; whether a compression or output filter sits in the path — **in the proxy or in PHP itself**,
since `zlib.output_compression` and a non-zero `output_buffering` are ini settings the handler does not
control; and what the proxy's read timeout is — the heartbeat's 15 s is what keeps a 60 s default alive, and a timeout below it would end
every stream on a schedule. ⛔ **A THIRD ini directive belongs in this set, and it is the one this design leans on hardest while
never naming it** (card#9287, maintainer round). ⚠ **It is not a buffering hazard, and it is read here
anyway**: R1 is where this document reads ini directives off the SAPI that serves the route, and the
instrument, the baseline-then-pool-override rule and the *measure the reading before it gates a deploy*
posture — which card#9300 met — are all R1's. A third top-level condition would put one kind of fact in two homes and
give the same discipline two owners; a directive in R1's set that governs something other than
buffering costs one sentence, which is this one. `ignore_user_abort` governs whether a
PHP script keeps running once the client has gone away, and **the frozen-consumer story at
[§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq) and at R2's teardown clause rests on it
being OFF** — those sections say *the primitive `break`s out of its loop and `break` abandons a
suspended generator, so no line after the pending `yield` ever runs*, and that reasoning does not hold
on its own. `eventStream()` tests `connection_aborted()` at the **TOP of its loop body**, so a `break`
there is reached only after `foreach` has already resumed the generator past its pending `yield` — the
lines after the `yield` DO run, on that reading (`Illuminate\Routing\ResponseFactory::eventStream()`,
laravel/framework v13.26.1, the `composer.lock` pin at the time, read at source in the card#9287 maintainer round and unchanged through v13.34.0;
this repository carries no `vendor/` tree, so the read is cited rather than repeated here). What
actually keeps them from running is that with `ignore_user_abort` off PHP **terminates the script** at
the aborted write, and the generator is destroyed rather than resumed. ⛔ **So the conclusion is right
and its stated mechanism is not, and the difference is a host setting the document never named.**
*The condition:* `ignore_user_abort` is **off** on the SAPI that serves the stream. *What this
repository cannot see:* its effective value there. *Measured on the box this design was written on,
and it is closer to false than it reads:* no ini file under `/etc/php/8.5/` sets the directive in any
SAPI — all three carry it **commented**, and what the distribution's commented line suggests is
`ignore_user_abort = On`, one character from true. Both SAPIs therefore take PHP's built-in default,
which the CLI reports as `0`; the value on the FPM SAPI is read the way R1 reads the other two, from
`php-fpm -i` and then the serving pool's override — ⭐ **and card#9300 read it and measured it**:
`php-fpm8.5 -i` prints `ignore_user_abort => Off => Off`, and no pool on that host overrides it. Under a
throwaway FPM master, a client that left 3 s into a stream stopped its worker at the next write (4.0 s)
with the directive off, and with a pool override turning it on the generator was resumed past that
write and ran to the one after (6.0 s) — the mechanism this paragraph states, seen both ways. The deploy
refuses a stream pool where it is on. *The observable
when it is false:* the handler resumes past its pending `yield` on a frozen client, so a `feed.close`
is written into a dead socket and `feed_resync_required` is counted on the one path
[§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq) says it is not —
[AT-D2-15](#at-d2-15-feed-backpressure-closes-one-connection-and-no-others)'s GREEN (b) reds against a
correct handler, for a host reason no document named.

⛔ **The other two ini settings are NOT one hazard, and an earlier revision of this section put them in one
sentence and got one of them wrong.** `zlib.output_compression` compresses the body and is genuinely
not defeated by the handler's flush; it must be `Off` on the SAPI that serves the stream. `output_buffering`
is a different matter: the primitive calls `ob_flush()` whenever `ob_get_level() > 0`, which is exactly
the branch a non-zero `output_buffering` opens, so the handler may well defeat it. ⭐ **MEASURED on
card#9300 (2026-09-13), on the box this design was written on, whose FPM ini carries `output_buffering =
4096`: the flush DEFEATS it.** Served by a throwaway non-root `php-fpm8.5` master reading that ini, the
framework's own `eventStream()` delivered three messages a second apart at +0.4 s, +1.4 s and +2.4 s; the
same frames written with `flush()` and no `ob_flush()` — the control that proves the instrument can see
buffering — arrived together at +3.0 s, when the request ended; the primitive again, +0.4/+1.4/+2.4 s.
The real route behind a proxy repeated it: first frame at +0.06 s, a heartbeat every 15 s. So
`output_buffering` is not an R1 hazard on the FPM SAPI and the deploy does not refuse it. Measured the
same way, `zlib.output_compression = on` held all three messages to the end (one gzip record at +3.0 s)
and is refused, and so is any `output_handler`: `ob_gzhandler` sent a gzip record per flush — compression,
which R1 forbids, and what a browser's `EventSource` makes of it was not measured.

⛔ **The exact commands are deliberately NOT written here, and that is a REVERSAL of an earlier
revision of this section.** That revision shipped three copy-paste commands with asserted outputs.
All three were wrong, and wrong the same way — **written from reading the primitive rather than from
running anything against a stream:**

  - `php -i` reads the **CLI** SAPI, which force-overrides `output_buffering` to `0` whatever the ini
    says, and reads the CLI's ini file. It could not fail for the setting it named, and it reports a
    pass for an FPM pool carrying the hazard. Measured, not recalled: on this box `php -i` prints
    `output_buffering => 0` while `/etc/php/8.5/cli/php.ini` *sets* `4096`.
  - `grep -c feed.heartbeat` counts **lines**, and the figure it would be asserted against is not a
    constant. Under this section's framing rule `t` is written **once** per message, inside the
    `data:` envelope — `event:` carries the fixed literal `mezzanine` — so the line count IS the
    message count; what defeats the leg is that the message count is **phase-dependent**: 125 s ÷
    15 s = 8.33, so a correct 125-second window holds **8 or 9** heartbeats depending on the
    daemon's phase, and an equality against a constant is not satisfiable. ⚠ An earlier revision of
    this bullet deleted the leg for a DOUBLED count instead, reading a framing rule that put `t` on
    the `event:` line as well; that rule is retired above and the arithmetic is the whole reason.
  - `head -c 400` is exhausted by the response headers before any body byte — the `web` group alone
    sets two encrypted `Set-Cookie`s — so the leg's stated pass criterion was unobservable.

**A check that cannot fail is a decoration; a check that cannot pass gets weakened until it does** —
and both failures were shipped under a decision row that calls R1 *checked*. So R1 is stated here as a
**condition, an instrument and an observable**, and card#9300 owns writing the commands **on a host
where they can be run, and seen to fail once against a deliberately broken proxy, before they are
trusted**. ⭐ **Written and run: `bin/feed-stream-check.sh`** (`docs/PLAN.md § 5`'s runbook), against a
throwaway non-root Apache 2.4 with this host's Virtualmin vhost shape (`SetHandler
proxy:unix:<pool socket>|fcgi://…`) in front of a throwaway FPM serving this route — PASS with `ProxySet
flushpackets=on` on that socket's `<Proxy>`; **FAIL with the vhost shape exactly as Virtualmin writes it**,
where `mod_proxy_fcgi` held the whole response, headers included, until the request ended; FAIL with
`AddOutputFilterByType DEFLATE text/event-stream`; PASS again with `flushpackets=on`. ⛔ **So a host set up
the way this one is, is R1-FALSE until its operator adds `flushpackets=on` for the stream pool's socket** —
a root act in the vhost, and exactly the F19 this section exists to name before a viewer meets it. *The instruments:* the ini values are read from **the SAPI that serves the route**, never the CLI's
`php -i` — the baseline is **`php-fpm -i`**, the FPM binary's own phpinfo, which resolves the
directives as that SAPI resolves them and names the file it read (run on the box this design was
written on: `output_buffering => 4096 => 4096`, `Loaded Configuration File =>
/etc/php/8.5/fpm/php.ini` — which is where the value is set, since no file under
`/etc/php/8.5/fpm/pool.d/` sets it at all). A `php_admin_value` or `php_value` for the directive in
the SERVING POOL's file overrides that baseline, so the effective value is **the baseline, then the
pool's override**, and the gate reads both rather than either. ⛔ **Not `php-fpm -tt`, which an
earlier revision of this sentence named**: it dumps FPM's own configuration — pools, listeners,
process management — rather than ini directives, and it opens the error log before it prints
anything, so on that same box `php-fpm8.5 -tt` exits `ERROR: failed to open error_log … Permission
denied` under a user without the privilege. An instrument the deploy user cannot run, printing a
surface the setting does not live on, is not a check of this condition. ⚠ **That is the SECOND
instrument this section has named from reading rather than from running** — the `php -i` bullet
above is the first — which is why card#9300's commands are owed on a host where they can be run
before the gate is trusted ([canon #9](../../CLAUDE.md)); the wire is read from a stream opened with a **signed-in MFA
session**, asserting on the **arrival timing** of the on-connect `fleet.health` and on the **inter-arrival
gap** of successive heartbeats — never on a count over a fixed window. ⚠ Whatever client is used must
send `Accept-Encoding` **explicitly**: `curl` sends none by default, so a proxy that gzips `text/*`
stays dormant for a bare `curl` and engages for every real browser — the check would pass and every
viewer would see F19. ⛔ And the session cookie is read from a mode-600 jar, **never passed on the
command line**: a cookie in `argv` is readable in `ps` and lands in the transcript. *The observable when
it is false:* every browser renders **feed down — polling** 45 s after connecting, forever, against a
fleet whose `GET /api/fleet/health` is green and whose outbox is advancing — and the strip adds *the
stream opened and never spoke*, because the on-connect message is the first byte and its absence is
this failure's signature ([FLOOR.md § 9](FLOOR.md#9-failure-paths-and-their-observables) F19). REST is
untouched, which is what distinguishes it from R2.

**R2 — a DEDICATED PHP-FPM pool serves `/api/fleet/stream`, sized in concurrently open STREAMS, and
the host must take a dead one back.** *Declared:* a stream is a request that does not end —
the handler calls `set_time_limit(0)` and returns only on `fleet.reload`, on the stall bound, on a
session re-check that came back **invalid** ([§ 9](#9-read-side-authentication)), or when a write fails because the client is gone. *What this repository
cannot see:* the pool's `pm.max_children` and `request_terminate_timeout`.
*The requirement, in those terms:* the stream route has **its own pool**, and that pool's
`pm.max_children` ≥ the number of **concurrently open streams** — which is one per browser **tab**, not
one per browser: a lobby and a floor open side by side are two, the same arithmetic that retires the
per-install channel three paragraphs above, and a reload or a closed tab leaves its predecessor pinned
until a write fails, so the live count exceeds the open-tab count during churn. On that pool
`request_terminate_timeout` is **0** (any other value ends every healthy stream on that period, which
renders as every browser reconnecting in lockstep). ⚠ An earlier revision also required
`process_control_timeout` **non-zero**, so that a graceful FPM reload could finish over a half-open
stream whose client vanished without a `FIN`. That reload was its only purpose, and no deploy reloads
FPM any more — the deploy user cannot ([§ 2.1](#21-processes)'s feed-reload row) — so the requirement
is gone rather than relaxed. ⛔ **And the stream pool
sets `pm.status_path` AND `pm.status_listen`** — a requirement, not a convenience of the check below:
`bin/deploy.sh` reads that pool's full status to find the streams that missed `fleet.reload` and end them
([§ 2.1](#21-processes)'s feed-reload row, [§ 14](#14-open-questions-for-the-review-loop) item 17), and
refuses a host where it cannot. ⭐ **`pm.status_listen` is the half no earlier revision named, and it was
MEASURED into this sentence (card#9300):** with every worker of a pool pinned by a stream, a status request
on the pool's own socket queued behind them until a 5 s timeout, and the same request on `pm.status_listen`
— a listener FPM serves apart from the pool's workers — answered in 0.17 s. A pool pinned by streams is
exactly the pool the deploy has to read. ⚠ An earlier revision required a status path on BOTH pools; nothing
the deploy runs reads the other pool's, which is the operator check's below.
⭐ **The dedicated pool is a REQUIREMENT and not a recommendation, and the reason is the line above
it**: `request_terminate_timeout: 0` is the runaway-request kill, and switching it off for the *shared*
pool switches it off for every request the application serves — a price this design is not willing to
pay to avoid one pool definition and one location rule. Separated, `0` costs only the streams, which
are supposed to run forever, and a stream can never starve a snapshot: F20 becomes structurally
impossible rather than merely sized against.

⛔ **The host must end a connection whose client has stopped reading, and this is the clause that
returns the one worker the handler cannot.** [§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq)'s
stall bound ends a slow consumer on the handler's own clock, but a client that stops reading altogether
suspends the handler **inside** the write, where no line of it runs; what ends that is the proxy giving
up on the client and tearing down the upstream, which makes the blocked write fail. ⛔ **What does NOT
then happen is the handler's own exit path**, and an earlier revision of this section claimed it did:
no line after the pending `yield` ever runs, so there is no `feed.close`, no `feed_resync_required`,
and no cursor left to inspect. ⚠ **Why** is the abort, not the `break` — the primitive's
`connection_aborted()` test sits at the top of its loop body, so the `break` follows a resumption of
the generator rather than preventing one, and it is PHP's own termination of the script at the aborted
write that stops the later lines. That holds while `ignore_user_abort` is **off** on the serving SAPI,
which R1 names as a third ini condition — read on card#9300 (off) and refused by the deploy when on. The worker comes back because the request was
torn down, not because the handler noticed. *The requirement:* the proxy's
client-send timeout is **finite** (nginx `send_timeout`, Apache `Timeout`) and its upstream teardown
follows it. *What this repository cannot see:* both values. *The observable when THIS clause is false:* a worker
pinned per frozen client for the kernel's retransmission budget — minutes — and, at enough of them, F20
arriving from clients rather than from load. *The check:* read the serving pool's own configuration file for every value the requirement above
states and confirm the stream route resolves to that pool; then open N streams with the R1 command in N shells and, with all
N open, `GET /api/fleet/health` — which is served by **the other** pool, and that is the point of the
check — must answer at its ordinary latency, while the **stream pool's** `pm.status_path` shows
`listen queue` at 0 and `max children reached` unmoved. ⛔ **NOT `php-fpm -tt`, which an earlier
revision of this sentence named — and naming it here was the SECOND time this section reached for an
instrument R1 had already disqualified eight paragraphs above**, by name and for this exact reason: it
opens the error log before it prints anything, so under a user without that privilege it exits
`ERROR: failed to open error_log … Permission denied` (measured, card#9287 maintainer round) — an
instrument the deploy user cannot run, prescribed as a **deploy gate** at
[Appendix B](#appendix-b--what-an-implementer-builds-from-this) step 9. ⚠ **Whether any instrument
dumps the EFFECTIVE merged pool configuration under the deploy user is UNMEASURED, and this document
does not assert one**: reading the pool file is what a deploy user can do wherever the file is readable
to it — where it is not (a `pool.d` file at 640 root:root), the gate refuses `cannot read <file>` rather
than judge without it (card#9815) — and it sees the file rather than the resolution. Card#9300's gate reads the pool FILE — `request_terminate_timeout`,
`pm.status_path`, `pm.status_listen` and the R1 overrides — and then asks the running pool for its status,
which proves the pool is up, named as the file says, and reachable by the deploy user; the merged
configuration itself stays unread, and `pm.max_children`, the proxy's send timeout and the vhost's routing
of `/api/fleet/stream` to this pool stay the runbook's. *The observable
when it is false:* **the console, not the feed, goes dark** — the snapshot, the health endpoint and every
admin page queue behind the pinned workers and time out or `504`, against a healthy fleet, while FPM
logs `server reached pm.max_children setting` and its status counter `max children reached` climbs
([FLOOR.md § 9](FLOOR.md#9-failure-paths-and-their-observables) F20). That the whole application fails
rather than one feature is why this is a requirement with a check and not a note.

**What this transport costs, each stated.** (1) One FPM worker per open browser for the length of a
session — R2, and a real number on a host sized for request-response traffic. (2) A write per message —
the outbox rows priced under *Volume*, retained a minute. (3) One outbox read per open stream per
tick — one primary-key range. (4) Delivery latency of **at most one 250 ms tick after the message's transaction commits**. (5) A deploy must
publish `fleet.reload` before the deploy's opcache wait ([§ 2.1](#21-processes)) — no deploy reloads FPM,
and the deploy user cannot — and a stream that misses it is ended by the deploy's backstop at a 30 s
ceiling ([§ 2.1](#21-processes)'s feed-reload row; [§ 14](#14-open-questions-for-the-review-loop) item 17, decided).
(6) The count-and-bytes backpressure bound of the earlier revision has no referent here and is replaced
by a time bound — [§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq) says how, and what is
not provided. What it buys is stated once, in [§ 13](#13-decisions-taken-revisable-at-review) row 46,
so this paragraph cannot be read as the whole ledger.

#### 8.3.1 Worked delta

```json
{
  "feed_version": 4,
  "t": "seat.delta",
  "server_time": "2026-08-23T14:23:11.229Z",
  "install_id": "aimla",
  "seat_id": "aimla-pm",
  "state_version": 48220,
  "at": "2026-08-23T14:23:11.229Z",
  "changed": ["render_state", "activity_state", "action", "open_calls"],
  "patch": { "render_state": "idle", "activity_state": "idle", "action": null, "open_calls": 0 }
}
```

`changed` is redundant with `patch`'s keys **on purpose**: a client applies `patch` and uses `changed`
to decide what to animate, and a delta that patches a field to the value it already held (possible after
a resync) is distinguishable from one that did not touch it. `patch` is a shallow merge at the top
level: a nested object is replaced whole, never deep-merged, because a deep merge makes "this field
became null" and "this field was not mentioned" the same wire shape.

#### 8.3.2 Worked worst-case delta

This block exists so the two worst-case figures of [§ 8.2.1](#821-the-seat-state-object) are
**measurable rather than asserted**: the delta's own size is this block serialized, and the worst-case
seat object's size is its `patch` serialized. It is built by the four rules stated at
[§ 8.2.1](#821-the-seat-state-object), and the filler strings are decimal rulers so a reader can count a
bound rather than trust it. **It is not a reachable seat state** — a retired seat with an open call and
every badge at once is a size bound, not a scenario — and that is stated rather than left to be noticed.
**It carries no `idle_nudge_after_s`, because no delta does** ([§ 6.5](#65-the-fold)). A snapshot's seat
object can, so the worst-case seat object a SNAPSHOT serves is this `patch` plus that member at its
bound, `"idle_nudge_after_s":86400` — 27 B more — and the worst-case snapshot rows of
[§ 8.2.1](#821-the-seat-state-object)'s size table, computed from the `patch`, are low by 27 B a seat.

```json
{
  "feed_version": 4,
  "t": "seat.delta",
  "server_time": "2026-08-23T14:23:09.882Z",
  "install_id": "01234567890123456789012345678901",
  "seat_id": "012345678901234567890123456789012345678901234567",
  "state_version": 9007199254740991,
  "at": "2026-08-23T14:23:09.882Z",
  "changed": ["action", "activity", "activity_state", "api_error_type", "badges", "badges_since", "blocked_since", "character", "context", "delivery", "derivation", "enabled", "idle_since", "install_id", "link_state", "longest_open_call", "model_label", "open_calls", "open_turn", "protocol_agent_name", "protocol_agent_name_check", "protocol_agent_role", "roundtable_agent_name", "roundtable_agent_name_check", "render_state", "reporter", "retired", "seat_id", "session", "stalled_since", "state_version", "step", "subagents", "subagents_open", "task", "unknown_reason"],
  "patch": {
    "install_id": "01234567890123456789012345678901",
    "seat_id": "012345678901234567890123456789012345678901234567",
    "character": {"species": "0123456789012345"},
    "state_version": 9007199254740991,
    "render_state": "catching_up",
    "link_state": "catching_up",
    "activity_state": "working",
    "unknown_reason": "session_closed_turn_open",
    "api_error_type": "authentication_failed",
    "stalled_since": "2026-08-23T14:23:09.882Z",
    "blocked_since": "2026-08-23T14:23:09.882Z",
    "idle_since": "2026-08-23T14:23:09.882Z",
    "action": {"call_id": "01K3TA4E5F6G7H8J9K0M1N2P3Q", "tool_name": "0123456789012345678901234567890123456789012345678901234567890123", "descriptor": "01234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789", "started_at": "2026-08-23T14:23:09.882Z", "started_received_at": "2026-08-23T14:23:09.882Z", "agent_scope": "subagent", "parent_call_id": "01K3TA4E5F6G7H8J9K0M1N2P3Q"},
    "longest_open_call": {"call_id": "01K3TA4E5F6G7H8J9K0M1N2P3Q", "tool_name": "0123456789012345678901234567890123456789012345678901234567890123", "started_received_at": "2026-08-23T14:23:09.882Z"},
    "step": {"tool_name": "0123456789012345678901234567890123456789012345678901234567890123", "purpose": "012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789", "file": "0123456789012345678901234567890123456789012345678901234567890123", "open": false, "turn_open": false, "asked": false},
    "open_calls": 65535,
    "open_turn": true,
    "subagents": [
      {"call_id": "01K3TA4E5F6G7H8J9K0M1N2P3Q", "title": "012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789", "subagent_type": "01234567890123456789012345678901", "activity_state": "working", "species": "0123456789012345", "started_at": "2026-08-23T14:23:09.882Z"},
      {"call_id": "01K3TA4E5F6G7H8J9K0M1N2P3Q", "title": "012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789", "subagent_type": "01234567890123456789012345678901", "activity_state": "working", "species": "0123456789012345", "started_at": "2026-08-23T14:23:09.882Z"},
      {"call_id": "01K3TA4E5F6G7H8J9K0M1N2P3Q", "title": "012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789", "subagent_type": "01234567890123456789012345678901", "activity_state": "working", "species": "0123456789012345", "started_at": "2026-08-23T14:23:09.882Z"},
      {"call_id": "01K3TA4E5F6G7H8J9K0M1N2P3Q", "title": "012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789", "subagent_type": "01234567890123456789012345678901", "activity_state": "working", "species": "0123456789012345", "started_at": "2026-08-23T14:23:09.882Z"},
      {"call_id": "01K3TA4E5F6G7H8J9K0M1N2P3Q", "title": "012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789", "subagent_type": "01234567890123456789012345678901", "activity_state": "working", "species": "0123456789012345", "started_at": "2026-08-23T14:23:09.882Z"},
      {"call_id": "01K3TA4E5F6G7H8J9K0M1N2P3Q", "title": "012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789", "subagent_type": "01234567890123456789012345678901", "activity_state": "working", "species": "0123456789012345", "started_at": "2026-08-23T14:23:09.882Z"},
      {"call_id": "01K3TA4E5F6G7H8J9K0M1N2P3Q", "title": "012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789", "subagent_type": "01234567890123456789012345678901", "activity_state": "working", "species": "0123456789012345", "started_at": "2026-08-23T14:23:09.882Z"},
      {"call_id": "01K3TA4E5F6G7H8J9K0M1N2P3Q", "title": "012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789", "subagent_type": "01234567890123456789012345678901", "activity_state": "working", "species": "0123456789012345", "started_at": "2026-08-23T14:23:09.882Z"}
    ],
    "subagents_open": 65535,
    "task": {"title": "012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789", "source": "board_card", "ref": "0123456789012345678901234567890123456789012345678901234567890123", "as_of": "2026-08-23T14:23:09.882Z", "degraded": true},
    "context": {"used_pct": 100.0, "used_tokens": 10000000, "total_tokens": 10000000, "source": "computed", "sampled_at": "2026-08-23T14:23:09.882Z", "sampled_received_at": "2026-08-23T14:23:09.882Z"},
    "model_label": "012345678901234567890123456789012345678901234567",
    "session": {"session_id": "01234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567", "started_at": "2026-08-23T14:23:09.882Z", "source": "startup", "project_label": "012345678901234567890123456789012345678901234567", "harness_label": "01234567890123456789012345678901"},
    "activity": {"last_event_time": "2026-08-23T14:23:09.882Z", "last_received_at": "2026-08-23T14:23:09.882Z", "last_kind": "01234567890123456789012345678901"},
    "delivery": {"last_receipt_at": "2026-08-23T14:23:09.882Z", "last_heartbeat_at": "2026-08-23T14:23:09.882Z", "no_data_since": "2026-08-23T14:23:09.882Z", "clock_skew_ms": -9007199254740991, "spool_lag_events": 9007199254740991, "oldest_unsent_age_s": 9007199254740991, "seq_epoch": "01K3TA4E5F6G7H8J9K0M1N2P3Q", "last_seq": 9007199254740991},
    "badges": ["lossy", "batches_rejected", "harness_contract_moved", "reporter_behind", "value_clamped", "counters_omitted", "index_overflow", "invalid_tool_name", "bad_session_id", "config_invalid", "statusline_degraded", "epoch_reset", "seq_gap", "seq_collision", "clock_skew", "reporter_ahead", "fold_lag", "derivation_error", "update_required"],
    "badges_since": "2026-08-23T14:23:09.882Z",
    "enabled": true,
    "protocol_agent_name": "012345678901234567890123456789012345678901234567",
    "protocol_agent_name_check": "undeclared",
    "protocol_agent_role": "012345678901234567890123456789012345678901234567",
    "roundtable_agent_name": "012345678901234567890123456789012345678901234567",
    "roundtable_agent_name_check": "undeclared",
    "reporter": {
      "version": "012345678901234567890123",
      "platform": "darwin",
      "uptime_s": 9007199254740991,
      "selftest_failed": ["0123456789012345678901", "0123456789012345678901", "0123456789012345678901", "0123456789012345678901", "0123456789012345678901", "0123456789012345678901", "0123456789012345678901", "012345678901234567890"]
    },
    "retired": {"at": "2026-08-23T14:23:09.882Z", "by": "0123456789012345678901234567890123456789012345678901234567890123", "reason": "012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234"},
    "derivation": {"computed_at": "2026-08-23T14:23:09.882Z", "fold_lag_ms": 9007199254740991, "cursor_event_id": 9007199254740991}
  }
}
```

`changed` lists every key of `patch`, which is what makes this the worst case rather than a large one: a
delta that patches fewer fields is strictly smaller, and no delta can patch more than all of them.

Since card#12451 every element of this block's `subagents` carries `"activity_state": "working"` — the longer
member, rule 3 — and the [§ 8.2.2](#822-worked-snapshot) elements the same; the size table of
[§ 8.2.1](#821-the-seat-state-object) is re-printed from them by the tool.

#### 8.3.3 The coordination objects

⭐ **Ruled — card#7897's part-2 ruling (2026-08-27): one feed, one store, one ordering domain.** The
coordination family joins the seat and fleet message types above on **this** feed rather than getting one of its
own, in the ruling's own terms: *"`coord.*` joins them on the same WebSocket, the same store, the same
ordering domain. A second feed is refused"* — because a client reads feed silence as *the fleet is not
talking to me* ([§ 8.3](#83-the-websocket-delta-feed)'s heartbeat rule), and two feeds would give one
page two liveness verdicts with no honest way to render their disagreement.

**The two objects are [D1 § 18.6](EVENT-SCHEMA.md#186-coordthread)'s and
[D1 § 18.7](EVENT-SCHEMA.md#187-coordround)'s, and this section does not re-derive them**
([§ 1.3](#13-the-boundary-stated-as-a-rule)). What is this document's is the **read surface**: which of
those fields reach a reader, under which message, and what a consumer may and may not
conclude from them. It publishes no field D1 does not send
([§ 13](#13-decisions-taken-revisable-at-review) row 29) and it mints **no number** — every bound below
is D1's, carried beside the field it bounds.

⛔ **The producer is Mezzanine's own GitHub webhook receipt route
([D1 § 18.8](EVENT-SCHEMA.md#188-receipt-the-endpoint-its-authentication-and-its-validation-order)),
not the webhook bridge.** The ruling above named the bridge, and
[D1 § 18.1](EVENT-SCHEMA.md#181-two-corrections-this-section-carries-and-the-boundary-it-keeps)
corrected it at source — on `docs/PLAN.md` D-10 (*"Mezzanine is an observer and stands alone"*) and on
a read of the bridge that found no surface emitting to an arbitrary HTTP consumer. The correction is
restated here, once, because a reader who reaches the ruling and not D1 § 18 is otherwise sent to a
producer that design forbids.

**`coord.thread` — the thread as a lifecycle object — ⛔ SPECIFIED AND NOT PUBLISHED** (operator
ruling 2026-10-23, card#12239 r2; [§ 8.3](#83-the-websocket-delta-feed)'s row). One per `issues`
delivery whose action is `opened`, `closed` or `reopened`, were it derived; the floor holds no
coordination state, so nothing derives it and nothing reads it. The table stands as the contract a
future consumer would be served, and [FLOOR.md § 5.7](FLOOR.md#57-the-coordination-thread-line)
renders none of its members.

| Field | Type | Null? | Bounds | Example |
|---|---|---|---|---|
| `coord_thread.thread_ref` | string | no | ≤ 256 B, `<owner>/<repo>#<n>` — the thread's identity, and the key every round carries back to it | `"synthetic-org/coordination-fixture#900742"` |
| `coord_thread.scope` | slug | no | ≤ 16 B — `room` (`install` until card#13117) or `fleet`, the binding's scope ([D1 § 18.6](EVENT-SCHEMA.md#186-coordthread), card#12239). It selects which declaration a consumer joins the object's names through (rule 1 below) and whether the object has a room at all | `"room"` |
| `coord_thread.install_id` | slug | **yes** | ≤ 32 B, from the **hook binding** and never from the payload's own repository claim ([D1 § 18.8](EVENT-SCHEMA.md#188-receipt-the-endpoint-its-authentication-and-its-validation-order)); it is the outbox row's filter key ([§ 8.3](#83-the-websocket-delta-feed)). `null` **iff** `scope` is `fleet` — the object belongs to no room, and the outbox row carries the `NULL` [§ 6.4](#64-ddl) reserves for a fleet-wide message | `"aimla"` |
| `coord_thread.lifecycle` | slug | no | ≤ 32 B — `opened` · `closed` · `reopened`, the three actions D1 § 18.8 step 8 admits, verbatim. A closed thread can reopen, so a consumer must not treat `closed` as terminal | `"closed"` |
| `coord_thread.carrier` | slug | **yes** | ≤ 16 B — the title's leading bracketed token, lowercased and slug-validated with **no set consulted** ([D1 § 18.3.1](EVENT-SCHEMA.md#1831-the-install-facts-input-declared-once)); `null` when the title leads with none, or when the token fails validation | `"announce"` |
| `coord_thread.subject` | string | **yes** | ≤ 200 B — the issue title less its addressing preamble, sanitized at the receiver ([D1 § 18.10](EVENT-SCHEMA.md#1810-sanitization-at-the-coordination-producer)). **The only free-text field either object carries**; no body text transits at any length | `"the coordination-event producer"` |
| `coord_thread.subject_truncated` | bool | no | — a silently clipped string is read as the whole string, which is why the flag rides beside it | `false` |
| `coord_thread.opened_by` | slug | **yes** | ≤ 48 B — a **protocol agent name**, never a `seat_id` (below); `null` whenever `attribution` is not `resolved` | `null` |
| `coord_thread.attribution` | slug | no | ≤ 16 B — `resolved` · `unresolved` · `unattributable`, the three states D1 keeps apart. A consumer reading `opened_by` without reading this renders *nobody* where the honest render is *not recoverable* | `"unattributable"` |
| `coord_thread.participants` | array\<slug\> | no | 0…32 members, each ≤ 48 B — **protocol agent names**, the union of the delivery's body `FROM:`/`TO:` lines and its own `to:`/`from:` labels, deduplicated and sorted. `all` is a literal member and is **never** expanded here ([D1 § 18.6](EVENT-SCHEMA.md#186-coordthread)) | `["pm","all"]` |
| `coord_thread.posted_at` | rfc3339_ms | **yes** | GitHub's clock — a **third** clock, reconciled with neither of [§ 3.3](#33-the-two-ages-and-the-arithmetic-each-one-is-computed-by)'s two ([D1 § 18.9](EVENT-SCHEMA.md#189-why-this-does-not-ride-the-batch-contract)). `null` at `closed` and `reopened`, where no payload key establishes it ([D1 § 18.13](EVENT-SCHEMA.md#1813-what-this-section-does-not-establish) row 2) | `null` |
| `coord_thread.received_at` | rfc3339_ms | no | the receipt clock — **the only clock on this object an age may be computed from**, which is [§ 3.3](#33-the-two-ages-and-the-arithmetic-each-one-is-computed-by)'s rule applied to a producer whose other clock is a third party's | `"2026-08-27T16:02:11.775Z"` |

**`coord.round` — the post.** One per `issue_comment.created`, and one for the `issues.opened`
delivery that also produces a thread: the opening post **is** a post, and modelling it as only a
lifecycle edge would lose the thread's first round.

| Field | Type | Null? | Bounds | Example |
|---|---|---|---|---|
| `coord_round.post_ref` | string | no | ≤ 256 B — `<thread_ref>` for the opening post, `<thread_ref>-c<comment id>` for a comment. **The post's identity, and the key a consumer counts beads by** | `"synthetic-org/coordination-fixture#900742"` |
| `coord_round.thread_ref` | string | no | ≤ 256 B — the thread this post is on; the join back to `coord_thread` | `"synthetic-org/coordination-fixture#900742"` |
| `coord_round.scope` | slug | no | ≤ 16 B — the thread's scope, repeated so a post is legible alone | `"install"` |
| `coord_round.install_id` | slug | **yes** | ≤ 32 B, from the hook binding, as above; `null` iff `scope` is `fleet` | `"aimla"` |
| `coord_round.from` | slug | **yes** | ≤ 48 B — the **protocol agent name** this post evidences; `null` when it evidences none | `"pm"` |
| `coord_round.attribution` | slug | no | ≤ 16 B — the same three states, for the same reason | `"resolved"` |
| `coord_round.to` | array\<slug\> | no | 0…32 members, each ≤ 48 B — the address **as written**: the body `TO:` line, else the union of the thread's `from:` and `to:` labels less the author ([D1 § 18.7](EVENT-SCHEMA.md#187-coordround), card#12239 r3). `all` appears here verbatim, which is what makes a broadcast legible without a boolean | `["all"]` |
| `coord_round.targets` | array\<slug\> | **yes** | 0…32 members, each ≤ 48 B — the **resolved** fan-out, derived exactly as [D1 § 18.7](EVENT-SCHEMA.md#187-coordround) states it and deliberately not re-derived here — which since card#12239 r5 is `to` less the author on a named post and **`null` on every post whose `to` carries `all`**: the `all` expansion is specified and not derived, because the floor renders a broadcast as one ring and enumerates no destination. ⛔ **`null` and `[]` are different answers**: `[]` says *this post reached nobody*, `null` says *the fan-out is not resolved here* — on a broadcast, by design | `["magento","platform","moodle"]` |
| `coord_round.carrier` | slug | **yes** | ≤ 16 B — the thread's leading bracketed token, repeated so a post is legible alone | `"announce"` |
| `coord_round.declares_close` | bool | no | — this post carries the protocol's `[CLOSE]` token, anchored past the addressing preamble. ⛔ **Not a convergence** ([D1 § 18.5](EVENT-SCHEMA.md#185-the-three-findings-the-audit-turns-on)), and the not-published table below says what that costs a renderer | `false` |
| `coord_round.posted_at` | rfc3339_ms | **yes** | the comment's own timestamp, GitHub's clock; `null` when the payload carries none | `"2026-08-27T09:14:02.000Z"` |
| `coord_round.received_at` | rfc3339_ms | no | the receipt clock, as above — the one an age may be computed from | `"2026-08-27T09:14:03.418Z"` |

**They are not seat objects, they do not ride one, and nothing here moves a seat.** A thread spans
desks and its participants may include names no desk holds, so a copy on each participant's seat object
would be one fact with N homes, free to disagree with itself and free to make a seat object's size a
function of another plane's traffic. ⛔ **No coordination fact mints, clears or masks a seat state, and
none is read by [§ 4](#4-the-seat-state-model)'s derivation** — that rule is written where the rules of
its kind live, as a row of [§ 4.8](#48-what-may-never-mint-a-state)'s table, and is pointed at rather
than restated here. Neither object carries `state_version`, and neither emits a `seat.delta`.

**Names on these objects are PROTOCOL AGENT NAMES, and the mapping from one to a desk now EXISTS —
on the SEAT object, as a DECLARATION, and nowhere else.** ⭐ **`card#7957`'s ruling *(d)*, built on
the server's side on `card#9296`, and on the reporter's on `card#9375`.** The seat declares its own
protocol agent name in its own config, and a seat running a build that includes `card#9375` emits it
on every heartbeat ([D1 § 3.1](EVENT-SCHEMA.md#31-the-seat-config-file),
[D1 § 6.14](EVENT-SCHEMA.md#614-reporterheartbeat)); this plane stores it against
`(install_id, seat_id)` and publishes it, with its check state beside it, on
[§ 8.2.1](#821-the-seat-state-object)'s object — the surface a consumer already reads to learn a desk
exists. **It is DECLARED, never inferred**: one party knows both facts, and it is the one that says
so.

⛔ **The coordination objects themselves gain NO desk reference, and that refusal is what makes the
join safe to land.** Both objects still carry agent names and no `seat_id`, no seat reference and no
desk of any kind — [§ 13](#13-decisions-taken-revisable-at-review) row 39's *"a thread spans desks"*
argument is untouched by a join existing. A consumer resolves against the seat population it already
holds; this plane asserts no endpoint for it. Three rules, and the third is the one an implementer
gets wrong:

1. **The join has two arms, and the object's `scope` selects one.** For a **`room`-scope** object
   (`install` until card#13117) it is `(room, protocol_agent_name)` → the ONE live seat **currently in
   that room** declaring that name, and it resolves to 0 or 1 desks — never to a set. Scoped to the room
   because such an object carries the room key (`install_id`) of its hook binding and *"a broadcast's
   reach equals the install's"*; a name declared in another room is another room's fact. ⭐ **The room
   is a console placement since card#13117**, so which seat a team repository's post resolves to is a
   function of where the operator placed the seats, and a seat moved between rooms moves its scope with
   it ([`plan-13117-seat-identity.md § 4.3`](plan-13117-seat-identity.md)). For a **`fleet`-scope** object (card#12239, operator
   2026-10-23) it is `roundtable_agent_name` over **every seat of every install the client holds** → the
   ONE seat declaring that roundtable name, 0 or 1 desks, never a set: a roundtable identity is unique
   across the fleet by that repository's own construction, so the duplicate arm below spans installs for
   this arm exactly as it spans one install for the other. ⛔ **On the fleet arm only a `checked`
   declaration resolves** (card#12239 r4 MINOR-6): an `unchecked` roundtable name is a string any seat
   of any install could type with no roster on its box to refuse it, so it would let one install claim
   another install's identity; it still **counts** for the duplicate arm, and resolves nothing — so an
   `unchecked` declaration can still **blank** a name by duplicating it, and that is accepted: a blank
   is a bird not drawn, a claim is a bird at the wrong desk. **The trust this rests on, stated:** `checked`
   is the reporter's own attestation that its config's `cross_project.identity` equals the name, carried
   on a heartbeat bound to that seat's token — the server verifies the seat, not the claim, and a seat
   that lies in its own config is trusted exactly as it is for `protocol_agent_name`. The install arm keeps rule 2 as written, because an `unchecked` protocol agent name
   can only ever claim a desk inside its own install. ⛔ **The arms never cross**: a fleet-scope
   name is never looked up among `protocol_agent_name`s, however alike the strings, and a seat whose
   `roundtable_agent_name` is null is in no fleet-scope join — which is every seat today, and renders
   as the empty arm below.
   ⭐ **A protocol agent name is unique per install** — operator ruling, `card#9296`
   ([§ 8.2.1](#821-the-seat-state-object), [§ 13](#13-decisions-taken-revisable-at-review) row 50).
   So the rule has **two** unresolved arms and not one, and ⛔ **they are decided in this order —
   the one statement of which seats count; every other surface points here.** **First the
   duplicate arm, over every seat of this install that DECLARES the name**: a seat counts whatever
   its `protocol_agent_name_check` — `checked`, `unchecked` or `disagreed` — and only an
   `undeclared` seat, which declares nothing, does not. **Only then** does rule 2 decide whether the
   one declaring seat left may resolve.
   - ⛔ **More than one seat declared it** — two or more seats of this install carry the name, in any
     of the three declaring states. The invariant is **violated**, and the name resolves to
     **NOTHING**. The consumer does **not** pick. Every candidate claims the name, so any pick is
     the guessed desk [FLOOR.md § 5.7](FLOOR.md#57-the-coordination-thread-line) clause 1 forbids,
     and building a `name → seat_id` map by assignment over an unordered seat population is
     last-writer-wins — a pick wearing a map's clothes, whose answer changes with the order the
     seats happened to arrive in. ⭐ **A `checked` seat and a `disagreed` seat declaring one name ARE
     this arm** — operator ruling, `card#9296` round 3, reading the uniqueness ruling literally. The
     disagreeing seat still sends that name, so resolving to the other would be choosing between two
     seats that both claim it, however much likelier the checked one looks. A consumer that applies
     rule 2's filter **before** counting sees one resolving seat and draws to it — the pick arriving
     through the order of two correct rules — and the order above is what forbids it.
   - **No seat may resolve it** — no seat of this install carries the name with a check state that
     rule 2 lets resolve: none declares it, or the one seat that does is `disagreed` — which DOES
     declare it, so the arm is named for its outcome rather than for a declaration. That is the
     empty case, it is `card#7957` ruling *(2)*'s permanent first-class render, and it is what a
     fleet whose seats declare nothing produces everywhere.

   ⛔ **The violation is REPORTED, not silently folded into the empty case.** A duplicated name that
   rendered as an ordinary unresolved name would be invisible — an install misconfiguration
   presenting as *no seat may resolve it*, which is the opposite diagnosis. The two arms therefore carry
   **distinguishable reasons**, named here so every consumer uses the same two:
   `no_declaring_seat` (the *no seat may resolve it* arm, a lone `disagreed` declarer included — the
   token keeps its name) and `duplicate_declaration`. That is a **consumer-side** observable, in the
   same spirit as D1's `protocol_agent_name_unchecked` / `_disagreed` counters and on the only
   surface that can see it; this plane mints no counter and no state for it, which
   [§ 8.2.1](#821-the-seat-state-object)'s *"this plane performs no check of its own"* is unchanged
   by. [FLOOR.md § 5.7](FLOOR.md#57-the-coordination-thread-line) clause 1 owns the render.
2. **Only `checked` and `unchecked` resolve — on the install arm; on the fleet arm, `checked` alone
   (rule 1).** `disagreed` is a seat whose own check failed against the roster on its box; `undeclared`
   is a seat that said nothing. Neither is a declaration anything
   may rest on, and the check state travels with the name so a consumer can always say which of the
   two a resolved endpoint rests on.
3. ⛔ **This plane still mints NO fallback join.** Equality between an agent name and a `seat_id`
   remains **a coincidence this plane cannot check** and is not a join: on an undeclared seat a
   byte-identical `seat_id` resolves exactly as an unrelated name does
   ([AT-D2-24](#at-d2-24-a-coordination-object-names-an-agent-and-never-a-desk)'s discriminating
   control, unchanged). No prefix match, no install match, no *the only seat in the room*. A
   participant that does not resolve **draws no line, is reported as unresolved, and does not
   suppress the rest of the object** — `card#7957` ruling *(2)*, which is the permanent answer for a
   seat that declares nothing and not a degraded mode awaiting a fix.

**What the declaration does not establish is named where it is owned rather than re-argued here:**
[D1 § 18.13](EVENT-SCHEMA.md#1813-what-this-section-does-not-establish) row 6 carries the list and is
its one home. ⚠ **A copy of it stood here and is deleted rather than extended** — it had already
gone stale by one member when D1 added the roster-path residual, which is what a second copy of a
list costs. This plane publishes the check state that says which of them a given seat's name rests
on, and adds nothing to them.

**Ordering, duplication, and what a consumer may count.** These objects carry neither `state_version`
nor D1's `(seq_epoch, seq)`, so [§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq)'s gap rule
does not reach them and **a lost coordination message is not detectable** — named here rather than left
to be discovered, because the honest answer to a condition this end cannot establish is to say so. What
a consumer has instead is **identity**: `post_ref` is unique per post and `thread_ref` per thread, so a
bead count is a count of distinct `post_ref` and a repeat draws nothing new. Duplicate suppression
happens at receipt on the delivery digest (D1 § 18.8 step 7); the one path that reaches this feed twice
for one real post is an operator Redeliver older than the digest store's retention
([D1 § 18.13](EVENT-SCHEMA.md#1813-what-this-section-does-not-establish), last row) — which since
card#12239 is **14 days** against GitHub's documented **3-day** reach ([§ 6.7](#67-retention-and-purge)),
so that path needs a payload held outside GitHub — and it arrives carrying the same `post_ref`.

**What is deliberately NOT published, each with the finding that killed it** — stated as a table so a
consumer meeting the ruling's element list can see which of them has no field rather than inferring it
from an absence:

| Fact a consumer might expect | Why it is absent |
|---|---|
| the delivery digest | receipt-internal. It is D1 § 18.8 step 7's idempotency key — a store fact with no render — and `post_ref` / `thread_ref` are the identities a reader needs. Publishing it would hand a client two keys for one post |
| a `needs_human` escalation flare | [D1 § 18.5](EVENT-SCHEMA.md#185-the-three-findings-the-audit-turns-on) finding C, a won't-do on the record: the banner is chat-output only and reaches no thread, so there is no field to read and a permanently-false one reads as *no seat is ever waiting on a human*. The rendered fact already has exactly one source on this plane — `activity_state: "blocked"`, minted by `attention.request` alone ([§ 4.4](#44-activity-states-every-entry-and-exit-edge)) — and a second source for one rendered state is the defect this document refuses everywhere |
| a `converged` flag | [D1 § 18.5](EVENT-SCHEMA.md#185-the-three-findings-the-audit-turns-on) finding B: convergence is a **quorum** over required participants, and neither object carries an observer-CC marker, a required-participant set or a per-participant ledger. The two weaker facts that *are* true ride instead — `lifecycle: "closed"` (the thread ended) and `declares_close` (somebody performed the close act, and here is who) |
| a round **number** | [D1 § 18.4](EVENT-SCHEMA.md#184-the-observable-audit) row 2: the number lives in a prose heading, is per-author, and identifies no comment on a multi-party thread. A bead per post is true at the granularity the wire has |
| an `is_broadcast` boolean | [D1 § 18.6](EVENT-SCHEMA.md#186-coordthread): `to` carries `all` verbatim and `targets` is `null` on exactly that post (card#12239 r5), so a boolean would be a third representation of one fact |

⇒ **Consequence for the render layer, stated here so it is met at design time rather than at build
time**, because a renderer reads this document and not that audit. The **escalation flare** has no field
on this surface at all — a won't-do on the record with its closure act named. The **convergence spark**
has one, and it means something narrower than the element it was specified as: a floor may render that a
thread **ended** (`lifecycle`) and that a post **declared the close** (`declares_close`), and may render
neither as convergence. Every other element of the ruling's table has a field above, or — the
PM-to-intern folder — is already on the reporter wire as a seat's `subagents`, which is where it stays.

**Volume, the tick, and the message bound.** [§ 8.3](#83-the-websocket-delta-feed)'s 250 ms tick
delivers and merges nothing — for seat patches because § 8.5's plus-one rule forbids it, and for these
objects because they are posts, and merging two posts loses one. **They are therefore never
coalesced** — which is also
how the ruling's anti-requirement (*no silent cap*) becomes a property of the data rather than a promise
by the renderer: a broadcast is **one** `coord.round` whose `targets` is `null` — one ring and no
enumerated fan-out (card#12239 r5) — so there is no set of N messages for anything to cap. They are outside § 8.3's per-seat-day delta figure, which
counts the state-changing events of D1's kind table and is unmoved by this section. Both objects sit
inside the **8 KiB** message bound and not near it: the largest term in either is a 32 × 48 B array of
names — a round carries **two**, `to` and `targets` — beside two references bounded at 256 B.

**Compatibility: this surface has no version-skew axis, and the act that would create one is named.**
[D1 § 18.7](EVENT-SCHEMA.md#187-coordround) declines to type `lifecycle` or `attribution` as enums
because those objects *"are minted and consumed inside one deployment, so there is nothing for that
machinery to route"* — and [§ 8.1](#81-two-surfaces-two-compatibility-postures)'s second row says the
same of this feed: the client is served by the deploy that serves it, so there is never a client in the
wild older than the server. The declination therefore transposes and these tables type both fields
`slug`. ⛔ **D1's trigger is a publication, not a review round**: if these objects are ever served over
[§ 8.2](#82-rest)'s REST surface, whose consumers upgrade on their own schedule, the enum-classification
obligation attaches at that change.

**No snapshot member, no fifth endpoint — and since the operator's ruling of 2026-10-23 that is
derived from the render, not from a missing store.** Every render of a coordination fact is an edge
fired by one `coord.round` on arrival ([FLOOR.md § 5.7](FLOOR.md#57-the-coordination-thread-line));
a snapshot never animates ([FLOOR.md § 6.5](FLOOR.md#65-a-snapshot-never-animates)), so a just-connected
client has nothing to be told and a backfill would carry facts nobody draws. card#12239's first draft
designed one (`GET /api/fleet/coord`) for the thread line the ruling retired;
[§ 13](#13-decisions-taken-revisable-at-review) rows 40 and 53 carry that history. The one cost that
stood here before — *a client that has just connected draws no thread line until the next post* — is no
cost under a design that draws no line.

**Authentication and scope are unchanged and are not restated:** these ride the one stream like every
other message on this feed, each row carrying the `install_id` of its hook binding, under
[§ 9](#9-read-side-authentication)'s read-side rules. Because `install_id` comes from the hook binding
rather than from the payload, the operator's floor-scoping ruling is a property of the data and not of
the picture — a broadcast's reach equals the install's, and a renderer that draws wider is drawing past
its event.

**The published contract, for a producer or a consumer that cannot read this repository's code.**
[D1 § 18](EVENT-SCHEMA.md#18-the-coordination-event-producer) owns the receipt, the derivation and each
fact's basis; this section owns what crosses to a reader. Together they are implementable without a
source read: every field above has a type, a bound, a nullability and a named derivation, and the
conditions neither end can establish locally are named **by name** at
[D1 § 18.13](EVENT-SCHEMA.md#1813-what-this-section-does-not-establish). ⚠ **Under D1 § 18.1's
correction this wire crosses no repository boundary at all** — producer, store and reader are one
deployment — so the cross-boundary seam the ruling's three obligations were written for has one end
rather than two. The one input that *is* copied across a boundary is D1 § 18.3.1's `shared_identity` flag,
which is declared there (its roster member is specified and not provisioned since card#12239 r5).

**Worked examples**, transcribed from D1 § 18.6's and § 18.7's own worked objects less the
receipt-internal digest, in this feed's envelope ([§ 8.3](#83-the-websocket-delta-feed)):

```json
{
  "feed_version": 4,
  "t": "coord.round",
  "server_time": "2026-08-27T09:14:03.501Z",
  "coord_round": {
    "post_ref": "synthetic-org/coordination-fixture#900742",
    "thread_ref": "synthetic-org/coordination-fixture#900742",
    "scope": "room",
    "install_id": "aimla",
    "from": "pm",
    "attribution": "resolved",
    "to": ["all"],
    "targets": null,
    "carrier": "announce",
    "declares_close": false,
    "posted_at": "2026-08-27T09:14:02.000Z",
    "received_at": "2026-08-27T09:14:03.418Z"
  }
}
```

The close of that same thread, which names nobody — `opened_by` is `null` and `attribution` says why,
`participants` carries `all` **unexpanded**, and `posted_at` is `null` because no payload key on a
`closed` delivery establishes it:

```json
{
  "feed_version": 4,
  "t": "coord.thread",
  "server_time": "2026-08-27T16:02:11.802Z",
  "coord_thread": {
    "thread_ref": "synthetic-org/coordination-fixture#900742",
    "scope": "room",
    "install_id": "aimla",
    "lifecycle": "closed",
    "carrier": "announce",
    "subject": "the coordination-event producer",
    "subject_truncated": false,
    "opened_by": null,
    "attribution": "unattributable",
    "participants": ["pm", "all"],
    "posted_at": null,
    "received_at": "2026-08-27T16:02:11.775Z"
  }
}
```

### 8.4 Snapshot-then-deltas

The hazard is ordinary and the protocol is the ordinary answer, stated exactly because getting it
subtly wrong produces a client that is permanently and invisibly wrong about one desk:

```
1. client opens GET /api/fleet/stream   -> ONE stream, every install (§ 8.3)
2. client BUFFERS every seat.delta it receives from this moment
3. client GETs /api/fleet/snapshot            -> each seat carries its own state_version
4. client applies the snapshot
5. client drains the buffer, DISCARDING any delta whose state_version <= that seat's
   snapshot version, and applying the rest in order
6. steady state: apply deltas as they arrive
7. on the stream's FIRST message: GET /api/fleet/snapshot again, a new request, applied by 4 and 5
```

**Step 7 is what closes the window, and opening first is not enough.** Steps 1 and 3 are two requests on
two workers, so the server may answer the snapshot before the stream has read its cursor. A change
committed between the two is in neither, and the desk that changed stays wrong until something else
changes it — which on a quiet desk is never. The handler reads its cursor before it yields anything
([§ 8.3](#83-the-websocket-delta-feed)), so a snapshot asked for after the first message holds every
change at or below the cursor, and the stream carries every change above it. The snapshot's per-seat
`state_version` is the watermark that says which of the two a delta already belongs to. The read at step
3 is what the page paints from, so the paint waits for no message.

**The watermark is per seat, not per fleet**, because `state_version` is per seat. That is what makes
step 5 exact rather than approximate, and it is why the snapshot must carry the version on every seat
rather than one snapshot-wide sequence number.

**The coordination messages have no snapshot half, and need none.** Steps 2–5 are about seat state
and its per-seat watermark. [§ 8.3.3](#833-the-coordination-objects)'s `coord.round` carries no
`state_version` and is not in `GET /api/fleet/snapshot`, so this protocol neither buffers nor discards
it: a client fires its edge as it arrives from the moment it connects, and keeps nothing but the
`post_ref`s it has drawn, for dedupe ([FLOOR.md § 5.7](FLOOR.md#57-the-coordination-thread-line)). A
message that arrived before the client connected is an animation that already happened, and a
snapshot never animates ([FLOOR.md § 6.5](FLOOR.md#65-a-snapshot-never-animates)) — the operator's
ruling of 2026-10-23 (card#12239 r2) makes that the whole of the coordination surface's state.

### 8.5 Gaps, reconnect, and why `state_version` is not `seq`

**Rule:** a client applies a delta iff `delta.state_version == local.state_version + 1`. If it is
greater, deltas were lost: the client **re-syncs that one seat** via
`GET /api/fleet/seats/{seat_id}?resync_from=<its last applied version>`. If it is less than or
equal, the delta is a duplicate or a straggler and is discarded.

**`feed_gap_detected` is counted by the server, from that parameter, and the parameter exists because
nothing else can carry the report.** The read plane is `GET`s and a server→client feed; there is
no client→server channel on this surface and this document does not add one, because a report endpoint
would be a write surface with its own authorization, rate limit and abuse story for one integer — and
since card#9287 the transport itself is one-way by construction, an `EventSource` having no send, so
this is a property of the wire and not only a refusal. A resync `GET` is otherwise byte-identical to an ordinary drill-down fetch, so without the parameter the
server cannot tell a gap from a panel being opened — and a counter nothing can increment is a counter
that reads zero forever, which is the false-clean this document refuses everywhere else. The server
also validates it: `resync_from` greater than the seat's current version is ignored and counted
nowhere, because a client cannot be ahead of the server.

**Why not D1's `(seq_epoch, seq)`.** They are the ordering key for the **event log** and `D2-MUST` #4
makes them load-bearing there — the fold's comparator is built on them
([§ 6.5](#65-the-fold)) and gap detection over them is what raises the `seq_gap` badge. But a *state*
transition can be minted by a rule that has no wire event behind it at all: an orphan-timeout close, a
staleness sweep, offline quiescence (and, until card#9527, an attention ceiling). Those transitions carry no `seq`, and there
is no honest value to invent for them. A feed ordered by `seq` would therefore be unable to sequence
precisely the transitions that fire when a seat has gone quiet — the ones that matter most.

So the two keys coexist, with a stated division:

| Key | Orders | Authoritative for | Where it appears |
|---|---|---|---|
| `(event_time, seq_epoch, seq)` | the event log, per seat | which of two conflicting **wire facts** wins (`D2-MUST` #4); gap and collision detection | `events`, the projections' `applied_*` columns, `delivery.seq_epoch` / `last_seq` in the snapshot as provenance |
| `state_version` | derived **state**, per seat | which of two **state observations** a client should hold; the snapshot watermark | `seat_state`, every delta, every transition row |

A consumer that wants to correlate a rendered state with the wire has both: the seat object carries the
newest `(seq_epoch, seq)` the fold has applied.

**Reconnect.** On reconnect the client re-runs [§ 8.4](#84-snapshot-then-deltas) from step 1. A full
re-snapshot is ~119 KB for a 50-seat fleet, so there is no per-seat delta-replay buffer on the server
and deliberately so: a replay buffer is a second, stateful copy of recent history whose correctness
would have to be maintained against the store, to save a request that costs less than the buffer's own
memory. ⛔ **`feed_outbox` is not that buffer, and [§ 8.3](#83-the-websocket-delta-feed) states the two
mechanisms that keep it from becoming one**: a stream's cursor starts at the head it connected at, and
`Last-Event-ID` is never written and never read. A reconnecting client gets the snapshot, not the rows
it missed.

**Backpressure — a stall bound per stream, and why it is a time and not a count.** The
earlier revision bounded each connection's outbound queue at *256 messages or 512 KiB* and closed it
with `resync_required`. Under this transport that bound has no referent: there is no per-connection
queue in the server's memory to count, because the queue is `feed_outbox`, shared and on disk, and each
stream is its own FPM worker that either writes everything past its cursor at each tick — a draining
client — or blocks in the write — a client that is not draining. A draining client is never *behind*;
a non-draining one blocks the handler, which can measure nothing until the write returns. So the bound
is on **the tick**: at the top of each pass, **before it reads**, the handler compares the clock to the
moment its previous tick **started**, and a gap over **45 s** ends the stream with
`feed.close{reason:"stalled"}` — after which `feed_resync_required` is counted and the worker is
returned. ⭐ **That figure is the stall bound's one statement (card#9326)**: every other site points
here and carries no figure, and that is what keeps copies from existing — no tool searches the
documents for them. The two copies that cannot point, [§ 8.3](#83-the-websocket-delta-feed)'s handler
fence and [§ 12](#12-every-number-and-where-it-comes-from)'s `Stream stall bound` row, are each held
equal to it by `verify-fleet-state.py`'s G3, which reds when either cannot be read. Both placements
are the bound rather than details of it, and
[§ 8.3](#83-the-websocket-delta-feed) says why: measured from the tick's *completion* the difference is
the sleep and never the blocked write, so the bound would never fire; checked *after* the read, a
stream blocked past [§ 6.7](#67-retention-and-purge)'s retention would advance its cursor across rows
the purge took while it was blocked, which is the silent loss the last paragraph here refuses. The bound's figure is the client's own dead-feed
figure ([§ 8.3](#83-the-websocket-delta-feed)) applied in the other direction — the server gives up on
a silent client on the same clock the client gives up on a silent server — and it is what
[§ 6.7](#67-retention-and-purge) adds one heartbeat to, so a stream that resumes inside the bound finds
every row it may still deliver. **What is not provided, stated so nothing reads as more than it is:**
no message-count bound, no byte bound, and no `resync_required` close frame — SSE has no close frame
at all (DOCS-CITED, WHATWG HTML § *Server-sent events*, whose only framing is `event:`/`data:`/`id:`/`retry:` fields),
and the reason travels as the stream's last message instead. **What is still true:** the server's
memory does not grow with a stalled client's backlog, because the backlog is in the outbox and the
kernel's socket buffer, both bounded by something other than the client; and other streams are
untouched, because each is its own worker. What a stalled client *does* consume is that worker — which
is R2's arithmetic ([§ 8.3](#83-the-websocket-delta-feed)). ⛔ **For how long is NOT this bound:**
it is a DETECTOR, compared at the top of the FOLLOWING pass, so a write that blocks for longer than
it does not end at it ([§ 9](#9-read-side-authentication) case (b)). What caps the occupancy R2 sizes
against is R2's own teardown clause — the proxy's finite client-send timeout — and a pool sized as if
the bound capped it is sized short.
⛔ **And the bound ends a SLOW consumer, not a FROZEN one — stated plainly, because the difference is
the whole of what this mechanism does not do.** A client that drains slowly returns each write late,
the handler's next pass sees the gap, and the stream ends on the server's own clock. A client that
stops reading altogether suspends the handler **inside** `eventStream()`'s write, where no line of the
loop above runs at all — so nothing fires, and what ends it is the host: the proxy's finite
client-send timeout tears down the upstream and the blocked write fails. **The handler does not then
get a final pass** — the primitive breaks out of its loop on the aborted connection and no line after
the pending `yield` runs: no `feed.close`, and `feed_resync_required` is **not** counted on this path.
⚠ **The mechanism is the ABORT and not the `break`**, corrected in the card#9287 maintainer round:
`eventStream()` tests `connection_aborted()` at the top of its loop body, so the `break` is reached
only after `foreach` has resumed the generator past its `yield`. What keeps the later lines from
running is that PHP terminates the script at the aborted write — which is true only while
`ignore_user_abort` is **off** on the serving SAPI, a host condition R1 names — read off, and its
difference measured, on card#9300. The conclusion stands; the reason it stands is a setting, not the framework. The stall bound is the SLOW consumer's exit
and only that; the frozen consumer's exit is the host's alone. That is a **requirement on
the deployment, not a property of this design**, and it is R2's teardown clause
([§ 8.3](#83-the-websocket-delta-feed)) with its own observable. The design's honest claim is
therefore: no row is ever skipped for any client, the server's memory never grows with one, and the
*worker* comes back on the handler's clock for a slow consumer and on the host's for a frozen one. Dropping rows instead of ending the stream is refused for the same reason as
before, and for one more: a skipped `seat.delta` is caught by the plus-one rule at the seat's next
delta, but a skipped coordination message is caught by nothing
([§ 8.3.3](#833-the-coordination-objects)), and a transport that loses posts silently is the failure
this section refuses everywhere else. ⚠ The one worker neither clock returns promptly is a client that
vanished mid-write without closing and whose proxy has no send timeout either: the write then blocks
until the kernel gives up on the connection, which is R2's teardown clause, named there rather than
here.

**The gap rule covers seat deltas and nothing else.** [§ 8.3.3](#833-the-coordination-objects)'s coordination
messages carry neither `state_version` nor `(seq_epoch, seq)` — [D1 § 18.7](EVENT-SCHEMA.md#187-coordround)
drops `seq` because no delivery carries one and a server-minted one would be an ordering that producer invented
— so **a lost coordination message is detectable by neither key**, there is nothing for a client to re-sync
against, and no resync parameter exists for it. That is named rather than papered over. ⛔ **And nothing
recovers it, which is stated rather than softened with the recovery that exists for a different loss.**
GitHub's Redeliver
([D1 § 18.8](EVENT-SCHEMA.md#188-receipt-the-endpoint-its-authentication-and-its-validation-order) steps 7
and 9) recovers a delivery lost **at receipt**; a message lost between this server and a client was already
derived, so its digest is committed and a redelivery of it is absorbed as a duplicate. What bounds the *cost*
is that a client's next read of that thread is its next post — these objects are self-identifying, so a later
post carries the `thread_ref` a consumer needs and a redelivered one carries the `post_ref` it always had.
The closure act is [§ 14](#14-open-questions-for-the-review-loop) item 14's, not a key added here: a
coordination snapshot is what makes a missed message survivable, and it needs the store.

### 8.6 A deliberately-invalid exchange

A machine consumer presents a revoked read token:

```http
GET /api/fleet/snapshot HTTP/1.1
Host: mezzanine.example.org
Authorization: Bearer mzr_<43 chars>
Accept: application/json
```

**Required response — exactly this shape:**

```http
HTTP/1.1 401 Unauthorized
Content-Type: application/json
```
```json
{
  "error": "token_revoked",
  "message": "this read token was revoked on 2026-08-20T09:11:04.000Z",
  "revoked_at": "2026-08-20T09:11:04.000Z",
  "server_time": "2026-08-23T14:23:14.400Z"
}
```

And, as **required behaviour rather than a status code**: zero seat data appears in the body — not a
count, not an install list, not a seat name; `snapshot_denied` increments; `feed_tokens.last_used_at`
and `last_used_ip` are **not** updated (a revoked token's use is recorded in `global_counters` and the
log, not on the row, so a revoked row cannot be made to look live); and the response is identical in
shape and timing whether the token is revoked, expired or has never existed **except for the `error`
code**, which names which — because the caller is a fleet-internal consumer that needs to know why, and
this endpoint is behind an unguessable 256-bit credential rather than exposed to enumeration.

The one outcome forbidden everywhere on this surface: **a `200` with an empty fleet.** That is the
`docs/KANBAN.md § G-1` shape — a clean zero that means "we could not answer" — and on a dashboard it
renders as an empty office, which is indistinguishable from a fleet that has gone home.

### 8.7 The building surface — the layout, the room maps, and the message that says one changed

⭐ **Operator ruling, card#9208 (2026-09-12)** — [§ 13](#13-decisions-taken-revisable-at-review) row 38
carries the reversal; [§ 6.11](#611-the-authored-building-store--room-maps-the-layout-and-their-revisions) is the store this reads. Two endpoints and two feed
messages, and the rule that binds all four: **an authored document is served whole and by version —
never inlined into fleet state, and never carried on a message.**

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/building` | session+MFA | the **layout** — [FLOOR.md § 4.6](FLOOR.md#46-the-building-layout)'s floors, already keyed, named and sorted — since card#13117 each carries its `name` and its `aliases`, and its `floor` key is the slug of the name; since card#15142 `name` is the name the floor is shown by, which for a one-room floor whose stored name is its room's key is that room's name ([FLOOR.md § 4.6](FLOOR.md#46-the-building-layout)'s `name` row) — and, for every room that has an authored map, its **`map_version`**. It is what a client fetches beside the snapshot on connect, and again on every `building.layout` |
| `GET` | `/api/building/rooms/{install_id}/map` | session+MFA | one room's **map**: the Tiled document the floor draws that room from, with the version it is. Answered from the room's authored document where one is current and from the **shipped default** where none is — the same shape either way, with `source` saying which |

Both require authentication under [§ 9](#9-read-side-authentication)'s browser-only row; both are
`application/json; charset=utf-8` and carry `api_version` and `server_time`; both fail **closed**
exactly as the snapshot does ([§ 2.2](#22-fail-posture-per-path)) — a store that cannot be read is
`503 fleet_unavailable`, never a default served as though it were the answer, because a client that
could not tell *the operator authored nothing* from *the store is down* would draw the wrong building
with confidence. Both postures — the failure, and the *unauthored room* that is not one — are rows of
[§ 2.2](#22-fail-posture-per-path)'s register, stated there in their own words rather than inherited
from the snapshot's row.

**`GET /api/building`, worked:**

```json
{
  "api_version": 1,
  "server_time": "2026-09-12T09:14:02.118Z",
  "layout": {
    "layout_version": 3,
    "floors": [
      { "floor": "aimla", "name": "aimla", "aliases": [],
        "rooms": [ { "install": "aimla", "form": "open" } ] },
      { "floor": "the-solos", "name": "The Solos", "aliases": [ "sola" ],
        "rooms": [ { "install": "sola", "form": "office", "origin": { "x": 0,   "y": 160 } },
                   { "install": "zeta", "form": "office", "origin": { "x": 480, "y": 160 } } ],
        "hallway": { "type": "map", "orientation": "orthogonal", "width": 50, "height": 5,
                     "tilewidth": 32, "tileheight": 32,
                     "tilesets": [ { "firstgid": 1, "source": "tiles/floor-plane.tsx" } ],
                     "layers": [ { "type": "tilelayer", "name": "corridor", "data": [ 4, 4, 4 ] } ] } }
    ]
  },
  "rooms": [
    { "install_id": "aimla", "map_version": 7, "updated_at": "2026-09-12T09:13:58.402Z" },
    { "install_id": "sola",  "map_version": 2, "updated_at": "2026-09-12T08:41:10.007Z" },
    { "install_id": "zeta",  "map_version": 1, "updated_at": "2026-09-12T08:39:52.615Z" }
  ]
}
```

- `layout.floors` is the **placed** floors only — [FLOOR.md § 4.6](FLOOR.md#46-the-building-layout)'s
  one client-side rule (a room the layout does not place, that the snapshot carries or that `rooms[]`
  names, is drawn on the Unassigned floor, `open` — ⭐ card#13117; it was a floor of its own until then) is
  applied by the client against the snapshot's installs and `rooms[]`; this surface does not carry
  `reported`, because whether a room's seats are on the wire is the snapshot's fact and not the
  layout's. `layout_version` is `0` with an empty `floors` when no layout was ever saved: every room on
  the Unassigned floor.
- ⭐ Each floor's **`floor`** is the slug of its **`name`** (card#13117, [FLOOR.md § 4.6](FLOOR.md#46-the-building-layout)),
  and **`aliases`** — always present, `[]` for none — are the keys it answered to before a rename, which the
  floor route redirects from; the worked floor `The Solos` was renamed from `sola`. The member `label` is
  gone, and a stored document carrying it is refused by the reader, naming `name`.
- A floor the operator **planned** ([FLOOR.md § 4.6](FLOOR.md#46-the-building-layout), card#9292)
  carries `origin` on every room and, where one was authored, its `hallway` — the Tiled document as
  authored, whole, because it is part of the layout document and not a room's; a floor with neither
  is laid out by that section's default rule in the client. `origin` is a position and never a size: a
  room's extent is the grid of the map this surface answers for it below, which is why no member
  here says how big a room is — the worked floor's `sola` and `zeta` are authored, 448 px wide (one desk
  at [FLOOR.md § 12](FLOOR.md#12-every-number-and-where-it-comes-from)'s furniture box, the least a room
  map may hold since FLOOR.md § 14 item 28(1)), which is why they may sit 480 px apart; two unauthored rooms would take the shipped default's grid and the
  save would be checked against that. **The response grows by every hallway on every connect**, bounded by
  the layout's own write bound ([§ 6.11](#611-the-authored-building-store--room-maps-the-layout-and-their-revisions))
  and by nothing this surface adds; the hallway endpoint of its own that was declined is
  [§ 13](#13-decisions-taken-revisable-at-review) row 45's.
- `rooms[]` lists the **live** rooms with an **authored** map and nothing else. It is not a population
  statement — a room absent here renders the shipped default, and a room named here whose install the
  snapshot does not list is still a room whose seats have not reported, which
  [FLOOR.md § 4.6](FLOOR.md#46-the-building-layout) draws and labels rather than omits. ⭐ **A retired
  room's map is left out** (card#13117): retiring a room keeps its current map as a record, and since the
  composers draw every authored room no floor places on the Unassigned floor, a retired room listed here
  would be drawn there.

**`GET /api/building/rooms/aimla/map`, worked** — the envelope; `map` is the Tiled document as
authored, and what the floor reads of it is [FLOOR.md § 10.3](FLOOR.md#103-the-floor-map)'s table:

```json
{
  "api_version": 1,
  "server_time": "2026-09-12T09:14:02.118Z",
  "install_id": "aimla",
  "source": "authored",
  "map_version": 7,
  "updated_at": "2026-09-12T09:13:58.402Z",
  "map": { "type": "map", "orientation": "orthogonal", "width": 40, "height": 25,
           "tilewidth": 32, "tileheight": 32,
           "tilesets": [ { "firstgid": 1, "source": "tiles/floor-plane.tsx" } ],
           "layers": [ { "type": "tilelayer", "name": "floor", "data": [ 4, 4, 4 ] },
                       { "type": "objectgroup", "name": "desks",
                         "objects": [ { "id": 1, "x": 64, "y": 96, "width": 440, "height": 276 } ] } ] }
}
```

| Member | Values | Rule |
|---|---|---|
| `source` | `authored` · `default` | which document this is. `default` is the repository's one shipped map, `resources/floor/default.tmj` ([FLOOR.md § 10.3](FLOOR.md#103-the-floor-map)), served for every room with no authored revision current — including a room that had one and was **removed** back to it, and a room whose install has never reported. The surface answers for any `install_id` that matches [D1 § 3.1](EVENT-SCHEMA.md#31-the-seat-config-file)'s slug; one that does not is `404` |
| `map_version` | ≥ 1, or `null` | the `authored_revisions.revision` that is current ([§ 6.11](#611-the-authored-building-store--room-maps-the-layout-and-their-revisions)); `null` iff `source` is `default`. A client caches a room's map by this value and re-fetches on a `room.map` whose `map_version` differs from the one it holds |
| `updated_at` | rfc3339_ms, or `null` | the current revision's `authored_at`; `null` iff `source` is `default` |
| `map` | the Tiled document | byte for byte what was authored, re-serialised through this envelope. At most **512 KiB** at the write ([§ 12](#12-every-number-and-where-it-comes-from)), so the response is bounded by the console's bound and not by this surface |

**Versioning, and how a client learns a map changed — it is told, then it fetches.**
[§ 8.3](#83-the-websocket-delta-feed) carries two messages: `room.map` when a room's map is saved,
restored or removed, carrying its `install_id` and the new `map_version` (`null` after a removal); and
`building.layout` when the layout is saved or restored, carrying `layout_version`. **Both ride the one
fleet-wide stream** ([§ 8.3](#83-the-websocket-delta-feed)), as `feed.heartbeat` does, and for
`room.map` that is a correctness condition rather than a convenience: a client's rendered set is the
**snapshot's** installs and never the layout's ([FLOOR.md § 4.6](FLOOR.md#46-the-building-layout)),
and a room an operator has just drawn is exactly the room that may have no seat reporting yet — so a
`room.map` delivered only to clients holding that room's install would reach nobody, and the operator
watching for their save would see nothing. (Under the retired per-install channels that was why both
had to fan out to every channel; card#9287's one stream has nothing to fan out to.) A client applies a
`room.map` only for a room it renders and ignores the rest; it fetches `GET /api/building` again on a
`building.layout` whose `layout_version` differs from the one it holds, and receives each message
once. Neither carries the document, and the reason is
arithmetic rather than taste: a map is bounded at 512 KiB and a feed message at 8 KiB
([§ 8.3](#83-the-websocket-delta-feed)),
so the document cannot ride the message, and a truncated one would be worse than none. The messages
are notifications and the endpoints are the state — the same split as `fleet.health` beside
`GET /api/fleet/health`. Three shapes were declined, in [§ 13](#13-decisions-taken-revisable-at-review)
row 42: polling `/api/building` on a cadence (a version a client asks for every N seconds is N seconds
of a wrong building on every save, and a request every N seconds from every client for a document that
changes on a designer's schedule); a `fleet.reload` on every save (it ends every open stream — a
deploy's act, for furniture); and carrying the document on the message (above). A client in
[FLOOR.md § 9](FLOOR.md#9-failure-paths-and-their-observables) F1's polling mode holds no stream
and sees neither message — it fetches `/api/building` again when it reconnects, which is the one
staleness this shape accepts, and it is stated there rather than met on a floor.

⚠ **What `room.map` spends, named rather than
discovered:** it is the one message on this feed that carries **another install's `install_id`** to
every subscriber, and `feed_outbox.install_id` is what the handler's per-subscriber filter
([§ 9](#9-read-side-authentication)) would key on were fleet-read ever per-install. Under the
all-or-nothing read the operator ruled for now ([§ 14](#14-open-questions-for-the-review-loop) item 7)
that costs nothing — every subscriber may see every room — and a client-side *ignore the rest* is a
rendering rule, not an authorization boundary. If item 7 reopens, `room.map` must be filtered per
subscriber **before** that ACL is real, which item 7 prices in its first edit, and
[§ 13](#13-decisions-taken-revisable-at-review) row 42 carries the alternatives this section declined.
**And it is not the only thing that ACL would have to rule on, which is why item 7 prices it as a
design question and not a filter:** `feed.heartbeat` and `fleet.health` carry the fleet-wide `fleet{}`
— `seats_total`, `seats_live`, `max_fold_lag_ms`, aggregates over every seat — to every subscriber
already, so what a per-install viewer may see of the fleet's health is a product answer nobody has
given; it is item 7's second edit.

**What this surface never carries, so that the boundary card#9071 ruled on is a property of the wire
and not of the console's forms.** No seat, no `seat_id`, no slot index, no desk-to-seat pair: the seat
object ([§ 8.2.1](#821-the-seat-state-object)) carries no slot and no map reference, the map carries no
seat, and the two meet only in the client's own slot function
([FLOOR.md § 3.2](FLOOR.md#32-the-desk-slot-function)), which reads the seat key off the wire and `S`
off the map. ⛔ **The console may NOT pin a seat to a desk — operator ruling, card#9071
(2026-09-12)** — and what that ruling protects, and what it cannot, are stated apart rather than run
together. **Protected, at the write:** the document carries no identity — [FLOOR.md § 10.3](FLOOR.md#103-the-floor-map)
refuses a desk object carrying any property but `reserved_for`, so a map cannot name a seat and the
wire never carries a stored position. `reserved_for` (card#11144) reserves one desk for a ROLE — a
roster name, never a seat — so the map may say which desk a role sits at and still names no seat; two
browsers, two reloads and two restarts still agree from the seat key, the seat's relayed
`protocol_agent_role` and `S` alone, all of them on the wire or the map and none stored, which is the
property the ruling was reasoned on. **Not prevented, and not preventable by any
check on the document:** an author chooses `S` and where each slot index is drawn, `h(seat)` is fixed
and published, so an author who wants a known seat at a known desk can choose `S` and the geometry
so that it lands there — trivially with one desk in a one-seat room. That is arithmetic on a pure
function, not a pin feature: nothing is stored, nothing is served, and the next seat to arrive can
displace it. It is written here because *the ruling is enforced at the write* would otherwise be
read as *an operator cannot arrange it*, and the second is false. What an author does to a desk in
the ordinary case, stated so it is not discovered: a save that changes `S` re-slots **every** desk
in that room, because the slot function is `h mod S` — the console shows `S` before and after a save
for exactly that reason — and a save that keeps `S` moves no desk at all.

**What D3 owes this surface, named here so the obligation has a row:** fetch a room's map by
`map_version` and re-render that room on a `room.map`, **without animation** — a map is a layout act
and not a fleet event; fetch the layout again on a `building.layout`; and on a map or layout request that fails,
draw the failure by name rather than the shipped default — or the empty layout's building — in its
place, because a default drawn silently is a room the operator authored rendering as one they did
not, and a building composed from a failed fetch is the same defect one level up.

**Counters: none, and why.** `snapshot_served` / `snapshot_denied` exist so that a read plane refusing
everything reads as refusing rather than idle ([§ 8.2](#82-rest)), and that pair counts the snapshot
route alone — it does **not** observe this surface. What makes a second pair unnecessary is that the
*conditions* are shared, not the instrument: a store that refuses this surface refuses the snapshot
the same client always fetches first, and a map refused is drawn on the floor by name
([FLOOR.md § 9](FLOOR.md#9-failure-paths-and-their-observables) F16) rather than as a silent default.
A `map_served` pair would count a condition the snapshot pair already makes visible.

---

## 9. Read-side authentication

**D1 owns ingest authentication and none of it is restated here** ([D1 § 3.3](EVENT-SCHEMA.md#33-authentication-and-the-identity-binding-rule)).
This section is the read side, which shares D1's *credential discipline* — 256 bits of entropy from a
CSPRNG, SHA-256 at rest, a greppable prefix — and cites it rather than re-deriving it.

| Surface | Credential | Notes |
|---|---|---|
| the floor, the drill-down, the stream, and REST from a browser | **Laravel session + MFA** (Fortify + TOTP, D-04; card #7334) | `docs/PLAN.md § 3`: MFA gates the page, the feed **and** the REST snapshot — and on the stream the gate is re-applied every **15 s** for as long as it is open, below |
| REST from a machine consumer | **`Authorization: Bearer mzr_<43 base64url chars>`** | scope `fleet_read`, read-only. **Never valid on the ingest**, and an `mzn_` ingest token is never valid here: distinct prefixes, distinct tables, and a token presented on the wrong surface is `401`, counting `token_wrong_surface`, and an operator alert |
| the stream, from a machine consumer | **not supported** | refused by operator ruling, 2026-09-13 ([§ 14](#14-open-questions-for-the-review-loop) item 15); the reason it was first refused is gone — see below |
| the seat timeline — **every route that serves one**: `GET /api/fleet/seats/{seat_id}/timeline` ([§ 8.2](#82-rest)) | **Laravel session + MFA only** | an `mzr_` token presented to it is refused `401`. ⚠ The rule is enforced **by route name** (`App\Http\Middleware\FleetReadGate::SESSION_ONLY_ROUTES`), so a timeline route under a new name is open to a machine token until it is listed, and `TheSeatRoutesAddressASeatByItsIdTest` presents a token to every route whose action is the timeline, selected from the route table rather than by name. Closing routes by default — an attribute the gate reads instead of a list — is a hardening named here and not built |
| the headlines — `GET /api/fleet/headlines` ([§ 8.2.5](#825-the-headlines)) | **Laravel session + MFA only** | refused to an `mzr_` token exactly as the timeline is, by the same list: the lobby is its one reader |
| the building surface — `GET /api/building` and `GET /api/building/rooms/{install_id}/map` ([§ 8.7](#87-the-building-surface--the-layout-the-room-maps-and-the-message-that-says-one-changed)) | **Laravel session + MFA only** | browser-only, like the timeline: an `mzr_` token presented to it is refused `401` exactly as the timeline refuses one, and it is **not** `token_wrong_surface` — the token is on the read side, on a route the read side reserves for a session. The map is furniture and would be harmless in a machine's hands; what refusing buys is one fewer surface with a compatibility window, which is [§ 8.1](#81-two-surfaces-two-compatibility-postures)'s reason for its posture |
| the long-term stats — `GET /api/stats/series` and `GET /api/stats/agents` ([`plan-16028-stats.md § 9`](plan-16028-stats.md#9-the-read-api-card16028)) | **Laravel session + MFA only** | the stream's stack, so a token of either kind is refused `401` and is not read as a credential. Every signed-in account reads them, at 240 requests a minute; who a retired agent was is an operator's only |

**The stream re-checks its own authorization every 15 s, so revocation on an open connection is a
property this feed has — for the browser.** A long-lived connection authenticated once needs a
revocation story *on an already-open connection* — a session that expires at 09:00, or a token revoked
then, must not keep streaming until the client disconnects. Under the previous transport that story did
not exist: the handshake was authorized once at `/broadcasting/auth` and nothing on the daemon could
re-ask, which is why machine consumers were refused the socket and why
[FLOOR.md § 9](FLOOR.md#9-failure-paths-and-their-observables) F7 carried the browser's expiry as a
residual. An SSE handler is PHP with the store in reach, so **every 15 s it re-runs the check the route's
middleware ran at connect — the session is live and its MFA enrolment holds — and a check that comes
back **invalid** ends the stream with `feed.close{reason:"session"}`**. ⛔ **It re-READS both from the store**, the session
record by its id and the user's MFA enrolment, and never re-inspects the copy the request loaded at
connect: a re-check of an in-memory session is a check that cannot fail, which is the decoration
[AT-D2-19](#at-d2-19-read-side-auth-refuses-correctly) exists to forbid, re-minted inside the fix for
it
([§ 8.3](#83-the-websocket-delta-feed)). The lag between an expiry and its enforcement is therefore **the auth
interval plus one loop pass**, and the pass is what makes that larger than it reads: it CONTAINS the
write loop, so a consumer that drains slowly holds the handler inside it. **Two cases, and the second
is the one no revision of this section has stated.**

- **(a) Every pass inside [§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq)'s stall
  bound.** The re-check fires within the auth interval plus that bound, so the enforcement lag is
  **under 60 s** — and on a client that drains promptly it is **15 s + one 250 ms tick**, which is the
  figure a test on a healthy consumer asserts. ⭐ **These two figures are the enforcement bound's one
  statement (card#9326)**: every other site points here and carries no figure, and that is what keeps
  copies from existing — no tool searches the documents for them. `verify-fleet-state.py`'s G14
  re-derives both — the auth interval and the tick from [§ 8.3](#83-the-websocket-delta-feed)'s
  handler, the stall bound from [§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq) — and
  reds when either figure here disagrees with that derivation.
- **(b) A pass that OVERRUNS the stall bound.** ⛔ **That bound is a DETECTOR, not a cap**: it is
  compared at the top of the FOLLOWING pass, so a write that blocks for longer than the bound does not
  end when the bound is reached — it simply makes that pass the last one, and the stream then ends on `stalled` rather than
  on `session`. Every row written during the overrun went to a session that was already revoked, and
  **nothing in this handler caps how long that is.** What caps it is R2's teardown clause
  ([§ 8.3](#83-the-websocket-delta-feed)) — the proxy's finite client-send timeout — which is a
  requirement on the deployment and not a property of this design.

⛔ **The guarantee this section offers is (a), and (b) is named rather than rounded away**: a
revocation story whose worst case belongs to the host is not one that may quote a number without
saying so.
⚠ **An earlier revision of this sentence stated the 250 ms figure as THE bound**, reasoning only from
the re-check's position at the bottom of the loop body. It was short by ~4×, and what the difference
buys a revoked session that drains slowly is up to a stall bound's worth of fleet data it is no longer entitled to — which
is a security figure, so it is corrected here rather than softened (card#9287 maintainer round).
⛔ **Hoisting the re-check ABOVE the write loop does not make 250 ms true, and is refused here rather
than left as an open option.** The exposure is created by the write loop itself: for as long as it
blocks it is delivering rows to that session, so moving the check to the top of the pass decides only
whether the close is taken at the end of pass N or the start of pass N+1 — the same rows have already
gone in both orderings. And at the top the **stall** check reaches the blocked pass first, so the one
thing the hoist reliably changes is the reason the viewer is given: `stalled` where `session` is true.
Closing the window rather than restating it means a check the blocked write cannot outrun — a
per-message check, which the sentence below prices and refuses — and that is a different decision from
where this check sits. ⚠ And the hoist does not close case (b) either: a pass that begins just inside
the auth interval and then blocks is a pass whose re-check was not yet due, wherever in the body it
sits.

⚠ **"Tick" carries two
values in this document**: the stream's loop tick is 250 ms ([§ 8.3](#83-the-websocket-delta-feed)) and
the heartbeat's is 15 s, so *the auth interval* is this section's name for the 15 s one and a bare
"one tick" is never the bound — nor, on a stream whose consumer is slow, is one 250 ms one. A test
asserting the flat auth interval reds intermittently, one loop tick past it, against a correct
implementation on a draining client, and a test asserting case (a)'s draining figure reds outright
against a correct one whose consumer is slow. During that window the stream delivers messages the session was entitled to when the
tick before ran; that window is accepted on the record rather than closed with a per-message check,
because a per-message check is a session read per delta at 8.05 msg/s for a property that changes far
more rarely than that. The same clock answers
[FLOOR.md § 14](FLOOR.md#14-open-questions-for-the-review-loop) item 5.

⛔ **The re-check CONTINUES the stream on exactly one outcome and ENDS it on every other.**

- **valid** — the store answered, the session is live and its MFA enrolment holds: the stream continues.
- **the store answered, and what it said is that the session or its MFA is gone**: the stream ends with
  `feed.close{reason:"session"}` ([§ 8.3](#83-the-websocket-delta-feed)), and
  [FLOOR.md § 9](FLOOR.md#9-failure-paths-and-their-observables) F6's sign-in is the render. That is the
  revocation-on-an-already-open-connection case this re-check was written for, and its meaning is
  exactly this one.
- **anything else** — a lost connection, a timeout, a lock, a corrupt page, a per-table permission
  refusal: the read did not come back with **an answer about the session**, so the stream ends with
  `feed.close{reason:"unavailable"}` ([§ 8.3](#83-the-websocket-delta-feed)) and
  [FLOOR.md § 9](FLOOR.md#9-failure-paths-and-their-observables) F5 is the render — that row owns the words and this one does not restate them.

⛔ **The predicate on that last branch is *the read returned an answer about the session*, and never
*the store was reachable*.** A per-table permission refusal and a corrupt page both REACH the store and
both answer, with an error. An implementation that tested reachability would leave those two matching
no branch at all, and an exception matching no branch is swallowed by the primitive's
`catch (Throwable)` ([§ 8.3](#83-the-websocket-delta-feed)): the response then ends **silently, with no
`feed.close`**, which is the ending this design refuses everywhere else. [§ 8.3](#83-the-websocket-delta-feed)'s
loop writes it as a `default` case for that reason, not as a third named outcome.

**Which of the two reasons is sent is a RENDER decision, and it is taken here rather than left to an
implementer.** `session` sends the viewer to a sign-in, and a sign-in cannot be completed while the
store is unreadable, because authenticating reads the same tables the check just failed on. It would
also render *your session is gone* when what is true is *the store is down* — an absence of evidence
read as evidence of absence, on the surface a viewer's authentication is decided from. So a read that
did not answer sends `unavailable`: the same member a failed **tick** read sends, because it is the
same condition. ⛔ **This outcome mints NO new member of [§ 8.3](#83-the-websocket-delta-feed)'s closed set** — it
sends `unavailable`, which that set already carries. The set's members and its size are declared on
that row and guarded there; this section does not restate either.

**This is [§ 2.2](#22-fail-posture-per-path)'s *read-token verification* posture — *"there is no
posture in which 'we could not check, so we allowed it' is correct"* — applied to revoking rather than
to granting, with no carve-out from it.** A stream whose session cannot be verified stops; what the
viewer is told is the truth about the store, rather than a verdict about a session nobody reached.
Nothing is held open, so nothing has to be said about what an open stream may deliver while the check
is unanswered, and no timer, heuristic or client-side guess is specified for the case where an outage
outlasts `SESSION_LIFETIME`: there is no open stream for it to outlast.

⚠ **One case is labelled loosely, and it is stated rather than hidden: a session read that fails while
reads of `feed_outbox` keep succeeding.** They are two tables in one store — a lock or a per-table
grant can take one and not the other — so the floor takes F5's render over a store whose
fleet data was, in fact, readable. The mislabel is in the safe direction, the alternative is the one
this design refuses (the whole fleet's activity picture delivered to a session nobody could verify),
and the client's own next act settles it: a reconnect re-runs the route's middleware against the same
unreadable table and is refused there.

⭐ **A connected page keeps its session alive, and the stream itself does not.** The operator ruled on
2026-10-26 (card#12434, [§ 14](#14-open-questions-for-the-review-loop) item 16): *"As long as the browser
is connected, the login should not time out."* The stream cannot do it alone. The framework writes the
session record once per request, when the response is returned; for a stream, that is at connect, before
the body has streamed a single byte. The session **cookie** is also re-issued only on a response, with
`Expires` one lifetime later, because `expire_on_close` is false. So the client keeps the session alive
with a request of its own. While its stream is connected, it asks for `GET /api/session/keepalive` once
every quarter of `SESSION_LIFETIME`. That route sits in the browser pages' `auth` + `mfa` group, outside
the read plane, and answers `204`. The session middleware every response passes through then saves the
row's `last_activity` and re-issues the cookie. The page carries the lifetime
(`layouts/app.blade.php`), because it is this install's configuration and not a constant; the interval
and its derivation are `KEEPALIVE_SHARE` in `server/public/js/wire/fleet-client.js`. A `401` on the
keepalive is [FLOOR.md § 9](FLOOR.md#9-failure-paths-and-their-observables) F6, by F6's own trigger, and a
signed-out client sends nothing more.

**What still expires.** A closed tab sends nothing, so its session expires `SESSION_LIFETIME` after its
last request, as before: **120 minutes** on this application's configuration
(`server/config/session.php`, `database` driver). A page whose stream is down sends no keepalive. Its
recovery's own polls and re-opens are requests, and they refresh the session while they are answered;
a browser that cannot reach the server refreshes nothing. Logout, a password reset and a retired account
still end an open stream within this section's 15 s re-check, which is unchanged.

⛔ **The tick still does not touch `last_activity`.** It could not fix the cookie, which only a
response re-issues. And it would write the session copy the stream loaded at connect, which still
carries the login, from the one request a logout does not end, racing that logout's destroy of the row.
The keepalive is an ordinary short request, so it meets a logout the way every other request does: the
`database` driver updates a row it read by id, and an update to a row the logout has since destroyed
changes nothing.

⚠ **The live feed stays browser-only, and the reason has changed, which is stated so nobody reads the
old reason as still standing.** The refusal rested on *no revocation story on an open connection*; that
story now exists, and a machine consumer's `mzr_` token could be re-checked on the same tick against
`feed_tokens.revoked_at` with no new mechanism. **Whether machines may hold the stream is an
authorization ruling, and the operator ruled it no, for now, on 2026-09-13**
([§ 14](#14-open-questions-for-the-review-loop) item 15). A yes has costs of its own: a worker pinned
per machine consumer under R2's arithmetic, a token's 120 req/min limit that means nothing on a stream,
and the all-or-nothing read of the paragraph below granted to a credential rather than a person. The
known machine consumer is the bridge's autonomy watchdog, whose decision cadence is minutes
([`docs/PLAN.md § 1`](../PLAN.md#1-the-aggregation-ruling-d-10--standalone-and-why)), so REST polling
serves it exactly, as before. The cost, stated: a future machine consumer that genuinely needs
sub-second fleet state gets polling latency, and that need is what reopens item 15.

| Property | Value | Derivation |
|---|---|---|
| Token entropy and storage | 32 CSPRNG bytes → 43 base64url chars; SHA-256 stored, plaintext never | [D1 § 3.3](EVENT-SCHEMA.md#33-authentication-and-the-identity-binding-rule), cited |
| Prefix | `mzr_` | greppable and distinct from the ingest's `mzn_`; the distinction is what makes `token_wrong_surface` detectable rather than a mystery `401`. This document mints a credential prefix D1's sanitizer did not know, which [§ 14](#14-open-questions-for-the-review-loop) item 11 filed and D1 has since closed: [D1 § 7.3](EVENT-SCHEMA.md#73-redaction-rules-applied-in-this-order) rule 3's known-prefix regex now enumerates `mzr_` beside `mzn_`, so a read token pasted into a descriptor is redacted by that rule. Reachability was low either way — D1 § 7.1's descriptor allowlist runs first, and a read token has no reason to be near a seat — but [§ 1.3](#13-the-boundary-stated-as-a-rule) obliges the sentence that adds a rule on top of a D1 fact to file the gap rather than work around it, and filing it is what got it fixed |
| Expiry | **90 days** | long enough that rotation is quarterly rather than constant, short enough that a forgotten token dies. Multiple tokens may be active, so rotation is issue-then-revoke with no overlap window to specify |
| Revocation | checked **per request**, never cached — and on the stream, **per 15 s tick** for the session that opened it | a revoked credential that keeps working for a cache TTL is a revocation that did not happen. One indexed lookup per request, at a consumer rate of ≤ 1/min; one session read per open stream per tick |
| Rate limit, token | **120 req/min** | the same ceiling D1 sets for a seat's ingest requests, reused so the fleet has one request-rate number; the watchdog's real cadence is ~1/min, so this is ~120× headroom and can only be reached by a loop |
| Rate limit, session | **600 req/min** | a browser opening drill-downs bursts; 600 is ~10 req/s sustained, far above any human interaction and far below anything that threatens the store |
| Over limit | `429` with `retry_after_s` | — |
| CORS | **none**; no `Access-Control-Allow-*` headers | the browser client is same-origin. A cross-origin read surface for fleet activity is a decision nobody has made |
| Cookies on the machine path | **never sent, never accepted** | the token path is stateless; a cookie there would make CSRF a question this surface does not otherwise have |
| What the read surfaces never contain | ingest tokens, read tokens, token hashes, `.env` values, prompt text, file contents, absolute paths beyond D1's sanitizer output | D1 minimizes at the reporter ([D1 § 1](EVENT-SCHEMA.md#1-non-goals)); **D2 adds no field that D1 did not send**, so the read surface cannot leak what the wire never carried. `config_fingerprint` is safe by D1's construction (it excludes the token) and is exposed in the seat detail only |

**Authorization within the fleet is currently all-or-nothing**: any MFA-authenticated user sees every
install, and any `fleet_read` token does too. That is stated rather than assumed, because the moment a
second organisation's install reports into one Mezzanine it is wrong. Every outbox row carries its
`install_id` and the stream handler filters per subscriber ([§ 8.3](#83-the-websocket-delta-feed)), and
the endpoint shapes are per-install, so a future ACL has somewhere to attach. ⭐ **Since card#13117 that
attachment point is the ROOM**: a seat-scoped row's `install_id` is the room the seat is in at the write,
`unassigned` for a seat in no room, and `NULL` on a fleet-wide row as before — so a seat the console moves
carries its new room's tenancy from the delta that announces the move. Nothing is built: the filter stays
all-or-nothing under the ruling below. Whether one is needed was
an operator question, not a design one, and the operator ruled on 2026-09-13 that none is, for now:
[§ 14](#14-open-questions-for-the-review-loop) item 7 records the ruling, and it reopens before a second
organisation's install reports in.

**On the fleet's live surfaces, one member is decided by the reader's ROLE, and it narrows nothing above** (card#9416). § 8.2.3's
`detail.console_url` reaches a signed-in account that passes the `operate` gate (card#9415) and no other
reader: not an observer and not a `fleet_read` token. It changes what a reader may follow — a link into a
live session's console — and not which installs it sees, so the all-or-nothing read above still holds
for every fleet fact.

---

## 10. Worked example: the `/clear` trace, folded end to end

This is [D1 § 8.7](EVENT-SCHEMA.md#87-worked-flow--a-clear-during-a-subagents-bash-call)'s trace — a
`/clear` landing while a dispatched subagent runs `Bash: sleep 120` — applied event by event through
this document's fold. It is the golden fixture of [AT-D2-2](#at-d2-2-the-clear-trace-mints-no-idle), and
it is the whole of `D2-MUST` #1 made concrete.

> **This fixture is a test of the FOLD, not a claim about what the harness emits, and D1 § 8.7 no
> longer reproduces on the installed build (card #7337).** The fold's obligation is to derive
> correctly from whatever stream it is given, so a stream the harness has stopped producing is still
> a valid input and this example still says exactly what the fold does with it. The stream the
> harness *does* produce now — the parent's turn ending clean while its subagent runs on as a
> background task — is [AT-D2-2](#at-d2-2-the-clear-trace-mints-no-idle)'s Case β, and it exercises a
> different rule-4 condition. Both are required; neither replaces the other.

`E0` is a `turn.start` immediately preceding D1's trace, so the seat begins in a state rather than in
mid-air. **The seat's state before E0 is stated rather than left open**, because the trace's transition
count depends on it: this is a **fresh seat with no prior events**, so its `activity_state` is
`unknown` / `no_data_yet` (rule 5 of [§ 4.3](#43-the-derivation-function): `L` is null) and its
`link_state` is `offline` (rule 1 of [§ 4.5](#45-link-states): `last_receipt_at IS NULL`). The
**rendered** value is therefore `offline`, not `unknown`, because [§ 4.2](#42-render-precedence)'s
collapse takes `link_state` whenever it is not `live` — the same reading
[§ 6.4](#64-ddl)'s `seats` comment states in words, *"a provisioned-but-silent seat renders
`offline`/`no_data_yet` rather than being invisible"*. `state_version` is `0`. E0 therefore mints a
transition of its own, and the versions below run 1…10 rather than from an arbitrary base.

| # | Wire event | Facts after applying | `activity_state` | `link_state` | `render_state` | `state_version` | Delta? |
|---|---|---|---|---|---|---|---|
| — | *(pre-E0: no events at all)* | none | `unknown` (`no_data_yet`) | `offline` | **`offline`** | 0 | — |
| E0 | `turn.start` | `T := true` | `working` | `live` | **`working`** | 1 | yes — **transition row 1 of 2**, `offline → working` |
| E1 | `tool.start` `A` (`Agent`) | call `A` open, `is_dispatch`, `orphan_due_at = +60 min` | `working` | `live` | `working` | 2 | yes — `action` becomes `A`, and so does `longest_open_call` (card#12113: one call open, the two name it alike); `subagents` gains a title-less entry |
| E2 | `subagent.spawn` `A` | call `A` gains `title`, `subagent_type` | `working` | `live` | `working` | 3 | yes — the intern's label appears |
| E3 | `tool.start` `B` (`Bash`, `agent_scope: subagent`, `parent_call_id: A`) | call `B` open, `orphan_due_at = +15 min`; `open_calls = 2`; `A`'s `orphan_due_at` moves to +60 min from this event's receipt | `working` | `live` | `working` | 4 | yes — `action` becomes `B`; `longest_open_call` stays `A`, the older of the two open calls — the case the member exists for |
| — | *(the operator types `/clear`; the harness SIGKILLs `B`; **no `PostToolUse` and no `PostToolUseFailure` ever fire**)* | — | — | — | — | — | — |
| E4 | `tool.end` `B` — `aborted` / `session_cleared` / `reap_session_boundary` / `match: reap` | call `B` closed `aborted`; `open_calls = 1` | `working` | `live` | `working` | 5 | yes — `action` reverts to `A` |
| E5 | `tool.end` `A` — `aborted` / `session_cleared` | call `A` closed `aborted`; `open_calls = 0`; `subagents` empties; **`T` still true** | `working` | `live` | `working` | 6 | yes — `action` becomes `null`, and so does `longest_open_call` (nothing open) |
| E6 | `subagent.stop` `A` — `aborted` / `session_cleared` | the dispatch projection records the stop's outcome | `working` | `live` | `working` | 7 | yes — `subagent.stop` is in [§ 3.2](#32-the-activity-event-set)'s activity set, so `activity.last_kind` moves from `"tool.end"` to `"subagent.stop"` and both activity timestamps advance; none of the three is among [§ 6.5](#65-the-fold)'s ten excluded members, so this is a version-bearing change like any other. The rendered state does not move — a delta is not a transition — and the stop's own detail lands in the drill-down |
| E7 | `turn.end` — `session_cleared`, `open_calls_at_end: 2`, `aborted_call_ids: [B, A]` | `T := false`; `L := {end_reason: session_cleared, aborted_count: 2}` | **`unknown`** (`turn_killed_by_clear`) | `live` | **`unknown`** | 8 | yes — **transition row 2 of 2**, `working → unknown` |
| E8 | `session.end` — `clear`, `aborted_calls: 2` | session closed, `closed_by: wire`; no open session | `unknown` (`turn_killed_by_clear`) | `live` | `unknown` | 9 | yes — `session` becomes `null` |
| E9 | `session.start` — `clear`, new `session_id`, `previous_session_id` = the old one | new session open, no turn, no calls | `unknown` (`L` is still E7's record — `L` is seat-scoped, [§ 4.3](#43-the-derivation-function)) | `live` | `unknown` | 10 | yes — `session` becomes the new one |

**The same `/clear` from a reporter at `0.11.15` or later** (card#16177, [D1 § 8.3](EVENT-SCHEMA.md#83-the-reap-rules)): it carries `A`
and `B` into the new session, so the rows from E4 on are these. The table above stands as the wire of a reporter
before card#11817, which reaps both.

| # | Wire event | Facts after applying | `activity_state` |
|---|---|---|---|
| E4′ | `turn.end` — `session_cleared`, `open_calls_at_end: 0`, `aborted_call_ids: []` | `T := false`; `A` and `B` stay open | `working` (rule 3: a call is open) |
| E5′ | `session.end` — `clear`, `aborted_calls: 0`, `carried_call_ids: [A, B]` | session closed, both calls left open, `session_close_carried` +2 | `working`; `action` stays `B` |
| E6′ | `session.start` — `clear`, new `session_id` | new session open | `working` |
| E7′ | `tool.end` `B` — `completed`, `match: harness_ref`, under the new session | `B` closed `completed`, `late_completed` false | `working`; `action` reverts to `A` |
| E8′ | `tool.end` `A` — `completed` / `subagent_stop_hook`, and its `subagent.stop` | no call open | `unknown` (`turn_killed_by_clear`): the parent's turn is what the `/clear` ended |

**What the derivation never does in the first trace, and why each is structurally impossible rather than merely
avoided:**

- **No `idle` at any point.** Rule 4 of [§ 4.3](#43-the-derivation-function) requires the last turn's
  `end_reason` to be `stop_hook` **and** its aborted count to be zero. E7 supplies `session_cleared` and
  `2`. There is no other rule that produces `idle`.
- **No `idle` in the gap between E5 and E7.** After E5 the seat has zero open calls — which is exactly
  the shape a naive "no open calls ⇒ finished" rule would read as idle. It stays `working` because the
  **turn is still open** (`T`), and `T` is only cleared by a `turn.end`. Precedence rule 3 covers both
  facts with one condition for this reason.
- **No completion is inferred from an absence.** `B` was killed and its close came from the reporter's
  reap, carrying `outcome: aborted` — the ledger discipline D1 built. The server closed nothing here;
  `close_source` for both calls says `reap_session_boundary`, so the drill-down can say *the clear
  killed these*, not *these ended*.
- **`aborted_call_ids` is read from the event, not reconstructed from the ledger.** The idle decision
  therefore does not depend on E4–E6 having been folded before E7. If the batch containing them arrives
  *after* the batch containing E7 — which D1 says is possible
  ([D1 § 10.2](EVENT-SCHEMA.md#102-ordering-seq-and-gap-detection)) — E7's own fields still forbid idle,
  and the LWW comparator keeps the later turn record. That is `D2-MUST` #1 and `D2-MUST` #4 holding
  together rather than one depending on the other.

**The alternate hook order is the same state.** D1 states that `SessionStart(clear)` may arrive before
`SessionEnd(clear)` and that both reap idempotently. In that ordering the reap events arrive under the
`SessionStart` invocation instead; the wire is the same sequence of kinds, so the fold's inputs are the
same and the state path is identical. AT-D2-2 runs both orders.

**Ten events, ten deltas, two transition rows.** All three counts are re-derived from the table above by
`tools/design/verify-fleet-state.py` rather than restated by hand. A client watching this desk sees it
work, sees the action change four times, and sees it fall to `unknown` — and never sees it go idle. The floor shows no
idle animation, which is the entire requirement, made checkable at the state layer exactly as D1 made it
checkable at the wire.

---

## 11. Acceptance tests

Each test names **what to build, what to break to make it RED, and what GREEN asserts.** A test never
seen to fail is not evidence; it is a decoration that reports the harness ran. So its builder shows it
failing once, by hand, on the break its RED names; the suite need not keep that break. Every test here runs
against the pinned test database ([§ 6.2](#62-database-names-pinned-and-published)) — which is itself
[AT-D2-14](#at-d2-14-the-store-is-pinned-and-the-pin-bites)'s subject, and that is why AT-D2-14 is the
one that must pass first.

**Fixtures.** Every test below drives the fold with **event fixtures** — arrays of wire events in D1's
exact shape, replayed through the real ingest path into the real store. Six named fixtures are shared:

| Fixture | Contents |
|---|---|
| `clean_turn` | `turn.start`, `tool.start`/`tool.end(completed)`, `turn.end(stop_hook, [])` |
| `clean_turn_then_exit` | `clean_turn`, then `session.end(prompt_input_exit)` — the discriminating fixture for [§ 4.3](#43-the-derivation-function)'s seat-scoped `L`: the seat must stay `idle` |
| `clear_kill` | [§ 10](#10-worked-example-the-clear-trace-folded-end-to-end)'s **ten** events (E0…E9, including the `turn.start` that opens the trace), in both hook orders. Ten, not nine: replaying E1–E9 alone leaves `T` false through the E5–E7 window, which is precisely the window [AT-D2-2](#at-d2-2-the-clear-trace-mints-no-idle)'s first RED probes, so a nine-event fixture would exercise a different rule than the one under test |
| `failed_call` | `turn.start`, `tool.start`, `tool.end(failed, post_tool_use_failure)`, `turn.end(stop_hook, [], failed_calls: 1)` |
| `heartbeat_only` | 60 `reporter.heartbeat` events, one per minute, no activity event of any kind |
| `blocked_pair` | `attention.request(permission_request_hook)` … `attention.resolved(granted, call_close)` |

### AT-D2-1 idle is minted by exactly one rule

- **Build:** replay `clean_turn`; read `seat_state` and `seat_state_transitions`.
- **GREEN:** `activity_state == "idle"`, `render_state == "idle"`, one transition row with
  `cause: wire_event` pointing at the `turn.end`'s `events.id`. Replay `failed_call`: **also `idle`** —
  a failed call is a closed call and does not block idle ([D1 § 6.4](EVENT-SCHEMA.md#64-turnend)), with
  `last_turn_failed_calls == 1`.
- **RED:** weaken rule 4 of [§ 4.3](#43-the-derivation-function) to "any `turn.end` ⇒ idle" and replay
  `clear_kill` → the seat mints `idle`, and AT-D2-2 goes red at the same time. Both halves — the wire's
  discrimination and this rule — must be individually necessary, which is what running both fixtures
  against both rule versions proves.
- **GREEN — idle survives its session:** replay `clean_turn_then_exit` → the seat is **still `idle`**
  after the `session.end`, `L` is unchanged, and no transition row is written. This is
  [§ 4.3](#43-the-derivation-function)'s seat-scoped `L` and [§ 4.8](#48-what-may-never-mint-a-state)
  row 5 asserted together; without it the two sections can disagree and nothing notices.
- **GREEN — `other` is not a degradation:** replay `clean_turn_then_exit` with the `session.end`'s
  `end_reason` set to `other` → identical result, `badges` unchanged and empty, no counter moved. D1
  § 6.2 calls `other` *"a common value, not a residue"* — the majority of its own capture run — and
  forbids reading it as a degradation signal.
- **Discriminating control:** replay `clean_turn` with the `turn.end`'s `end_reason` changed to
  `session_ended` → `unknown`, not `idle`. The test measures the predicate, not the presence of a
  `turn.end`.

### AT-D2-2 the `/clear` trace mints no idle

*This is the D2 half of D1's headline test ([D1 AT-1](EVENT-SCHEMA.md#at-1-kill-vs-complete-the-headline-test)),
and the gate on trusting the derived signal at all.*

- **Build:** replay `clear_kill`, both hook orders, and assert the full state path of
  [§ 10](#10-worked-example-the-clear-trace-folded-end-to-end) from `seat_state_transitions`.
- **GREEN:** the transition sequence is exactly `offline → working` then `working → unknown` — **two**
  rows, because the fixture starts on a fresh seat ([§ 10](#10-worked-example-the-clear-trace-folded-end-to-end)) —
  with **no `idle` row at any version** and no `idle` in any row's `from_render_state`;
  `unknown_reason == "turn_killed_by_clear"`; both calls closed `aborted`/`session_cleared` with
  `close_source: reap_session_boundary`; `open_calls == 0`; no `close_source` beginning `server_`
  anywhere (the server inferred nothing — the reporter said it all).
- **RED — the E5/E7 window:** apply the derivation with rule 3 reduced to `C > 0` (dropping the open-turn
  term) → between E5 and E7 the seat has no open calls and no rule holding it, and it renders `idle` for
  the duration of one fold pass. That flicker is the false idle, arriving through a condition rather
  than through a rule.
- **Second RED — out of order:** deliver E7's batch **before** E4–E6's → GREEN must be unchanged, because
  the idle decision reads `aborted_call_ids` off the event. If it changes, the derivation is
  reconstructing from the ledger and `D2-MUST` #4 is not being honoured.
- **Discriminating control:** the same fixture with the reap events' `outcome` changed to `completed`
  and `aborted_call_ids` emptied → the seat **does** mint idle, proving the test measures the abort
  discrimination and not the shape of the trace.
- **Case β — the background-task lifecycle, and the assertion that is NOT "no idle anywhere"**
  (card #7337). Replay a stream in which the parent's turn ends **clean** — `stop_hook`,
  `aborted_call_ids: []`, `C == 0` — while carrying `background_tasks_open: 1`, its dispatched
  subagent then opens a call, and a `/clear` reaps that call and ends the session. This is what a
  seat before reporter `0.11.15` emits ([D1 § 6.4](EVENT-SCHEMA.md#64-turnend)); a later one carries the call
  (case δ). It puts the two halves of
  rule 4 on opposite sides of one trace:
  - **GREEN, first half:** **no `idle` row while the subagent is alive** — not on the parent's clean
    `turn.end`, and not in the window between it and the subagent's first `tool.start`. The seat
    goes `working → unknown → working`.
  - **GREEN, second half:** an `idle` row **after** the `session.end` is a **PASS**. Nothing is
    running by then, the session that owned the background task has ended, and *idle* is true.
    ⛔ **Do not assert its absence** — an acceptance test that demands `unknown` there is demanding
    a state the seat is not in, and satisfying it would mean suppressing an honest reading.
  - **RED:** drop `background_tasks_open == 0` from rule 4 → the first half fails and the idle
    appears on the parent's clean `turn.end`. **Second RED:** keep the condition but let
    `session.end` preserve `L.background_tasks_open` → the second half fails and the seat renders
    `unknown` on a genuinely quiet desk. Both REDs are necessary: they fail in opposite directions,
    which is what shows the rule is a discrimination rather than a bias toward one answer.
- **Case γ — a `/clear` while a background subagent runs (card#11817).** Replay a stream in which the
  parent dispatches `A` and ends its turn clean with `background_tasks_open: 1`, then
  `session.end(clear, aborted_calls: 0, carried_call_ids: [A])` and `session.start(clear)` under a new
  `session_id`, then the subagent's next call and `A`'s own `tool.end`
  `completed`/`subagent_stop_hook` under the new session. **GREEN:** after the `session.end`, `A` is
  open, the seat's open dispatch count is 1, `session_close_orphans` is unchanged,
  `session_close_carried` is 1 and the seat is `working` (rule 3); after `A`'s close, no open dispatch
  remains, `A`'s `close_source` is `subagent_stop_hook`, no call carries a `server_`-prefixed close,
  and `late_close_cross_session` is unchanged. **Controls:** `carried_call_ids: []` (an older
  reporter) → `A` closed `server_session_close` and `session_close_orphans` +1; a non-array value →
  nothing reads as carried and `A` closes the same way; a member off the ULID format → ignored, `A`
  spared; a second clear naming `A` again while its `session_ref` is still the first session →
  `session_close_carried` +1 again (the count is seat-wide). **The turn-open variant (card#12013):**
  the same stream with the parent's `turn.end` lost, so the `session.end` finds the turn open and
  the server closes the turn → `A` is still open, `session_close_carried` is 1 and
  `session_close_orphans` is unchanged. One query closes the session's open calls whether or not a
  turn was open; this variant is the case γ stream that reaches it with a turn open and a call
  carried. **RED:** the server ignoring `carried_call_ids` → the GREEN's first half fails, `A`
  closed `server_session_close` at the `session.end`, and the turn-open variant fails the same way.
- **Case δ — the `/clear` carries the subagent's command too (card#16177, reporter `0.11.15`).** The rows E4′ to E8′ of
  [§ 10](#10-worked-example-the-clear-trace-folded-end-to-end), in
  `Tests\Feature\Fold\ACommandCarriedAcrossAClearStaysOpenTest`. **GREEN:** `B` is open after the `session.end` and is still the
  seat's `action`; its close under the new session closes it `completed`, or `aborted` / `interrupted` for a kill's report;
  `late_completion` and `late_close_cross_session` do not move. **Control:** the wire of a seat before `0.11.15` → `B` stays
  `aborted` / `session_cleared` and `late_close_cross_session` is 1. **RED:** the server sparing only dispatch calls of
  `carried_call_ids` → `B` closed `server_session_close` at the `session.end`.

### AT-D2-3 stale, offline and disabled are rendered, never idle

- **Build:** a folded seat in `idle`; stop delivering events; run the sweeper across the thresholds.
- **GREEN:** **past** 300 s `render_state == "stale"` with `delivery.no_data_since` equal to the last
  receipt, and **past** 900 s `"offline"` — the direction matters and is [§ 4.5](#45-link-states)'s
  cascade, rules 2 and 3: a seat is stale when it has been silent for *more* than 300 s, and asserting
  the ceiling instead would pass on a seat that never went stale at all; `activity_state` is preserved as `idle` underneath and is **never**
  what `render_state` returns; the row is still present in the snapshot at every point. A heartbeat
  carrying `enabled: false` on a live seat renders `disabled`, not `offline`.
- **RED:** derive staleness from `activity.last_received_at` instead of `delivery.last_receipt_at` →
  `heartbeat_only` goes stale in 300 s while the reporter is demonstrably alive and heartbeating, and
  the operator is sent to look at a healthy seat. **Second RED:** derive it from `event_time` → replay
  the same fixture with the seat clock set +10 min and the seat never goes stale at all.
- **Discriminating control:** a seat receiving normally must not enter `stale` in the same run, or the
  sweep is simply marking everything.

### AT-D2-4 a heartbeat-only seat never looks busy

*The mechanised form of [§ 3](#3-delivery-is-not-activity), and the maxim's test.*

- **Build:** replay `clean_turn`, then `heartbeat_only` for an hour of simulated time.
- **GREEN:** `render_state` stays `idle` (the seat is live and its last turn was clean);
  `delivery.last_receipt_at` advances every minute; **`activity.last_received_at` does not move at all**;
  the quiet age grows to 60 minutes while the receipt age stays under 60 s; the `activity_recent`
  predicate flips to `false` while `seat_live` stays `true`.
- **RED:** write `last_activity_received_at` from the heartbeat → the two ages become identical, the
  desk reports "active seconds ago" forever, and `activity_recent` can never flip. **That single line is
  the whole defect**, and this is the test that makes writing it impossible to ship.
- **Discriminating control:** an interleaved fixture (heartbeats **plus** one `tool.start` at minute 30)
  → the activity age resets exactly once, at minute 30. Without this control the RED could be passed by
  a column that never updates at all.

### AT-D2-5 blocked has an exit, including when the exit event is lost

*Every exit below is an event and none is a clock (card#9527), and the server infers one only from a
session of the seat ending or starting (card#16008).*

- **Build:** replay `blocked_pair`; then further seats with only the `attention.request` half.
- **GREEN — ordinary:** `blocked` on the request, cleared on the `attention.resolved` joined by
  `request_id`, with `resolution: granted`, `resolution_source: call_close` and a plausible `waited_ms`.
  **`blocked` outranks the open call** ([§ 4.3](#43-the-derivation-function)): assert the seat renders
  `blocked` while its `call_id` is still open, or the state D1 requires is unreachable on the path that
  produces it.
- **GREEN — no clock:** the second seat, heartbeating, still renders `blocked` four hours on, with
  `blocked_since` the request's `event_time` — four hours before the seat clock's now.
- **GREEN — a session starting:** with no `attention.resolved` on the wire, a `session.start` of another
  session of the seat with `source` `startup`, `resume` or `fork` resolves the request `seat_activity` /
  `server_seat_activity`, `waited_ms` from the two `event_time`s, and leaves the old session open — the
  restart after a harness was killed while waiting. The same session resumed does so too.
- **GREEN — the reporter's word:** `attention.resolved` with `human_input` and `call_close` clears
  `blocked` as any other resolution does.
- **GREEN — the late override:** deliver the real `attention.resolved` *after* the seat-activity exit
  fired → the resolution is relabelled to the reporter's and the seat **does not re-enter `blocked`**.
  An observation overrides an inference and never reopens a state.
- **GREEN — session end:** a third seat whose session ends while blocked clears via `session_ended`.
- **GREEN — leaving live and coming back:** a fourth seat that stops reporting while blocked renders
  `stale`, then `offline` — quiescence runs — with the request still open, and renders `blocked` again
  when its heartbeat returns with nothing from the agent. `D2-MUST` #5 no longer names leaving live as a
  clear ([§ 4.5](#45-link-states)).
- **Controls:** the waiting session's own next `tool.end`, `turn.end` and `turn.start`, each on a seat of
  its own; a `session.start` with `source` `compact` or `clear` from another session, and a `compact` of
  the waiting session; a heartbeat, another call's `tool.start`, an `inferred_silence` close, another
  session's `tool.end` and `turn.end`, and a `startup` stamped before the request each leave
  the seat `blocked`; and `attention_long_wait`
  counts a 60-minute wait once, through the relabel, and a 59-minute one not at all.
- **RED:** restore the 60-minute ceiling or the leaving-live resolution → the second or the fourth seat
  stops rendering `blocked` while its agent still waits on a human, which is the ruling's defect.
  Remove the session-start exit → a request whose harness was killed while waiting renders `blocked` for
  ever over every later turn of the restarted agent. (A lost resolution does leave its desk `blocked` over
  later turns, until a session starts or ends.) A state with an entry edge and no exit edge is the defect.
  Make any of `tool.end`, `turn.end` and `turn.start` an exit → its control clears a wait that may still be
  on screen.
- **Discriminating control:** a seat that is never blocked emits neither kind and never renders
  `blocked` — reachable only because D1 gates the `Notification` hook
  ([D1 § 6.12](EVENT-SCHEMA.md#612-attentionrequest)); if it fails, the gate has been lost upstream and
  every seat is about to render `blocked` on `auth_success` — or, far more often, about a minute
  after each turn it finishes, on the `idle_prompt` timer D1 suppresses for exactly that reason
  (card#9419).

### AT-D2-6 stalled is a state with three exits

- **Build:** a fixture whose `turn.end` carries `end_reason: api_error`, `api_error_type: rate_limit`.
- **GREEN:** `activity_state == "stalled"`, and the seat object's **`api_error_type` field**
  ([§ 8.2.1](#821-the-seat-state-object)) reads `"rate_limit"` — assert the wire field, not the
  `sessions` column, because `D2-MUST` #1 requires the type to reach the consumer and a column the
  snapshot does not serialize discharges nothing. Then, on three separate seats: (i) the session's next
  `turn.start` clears it → `working`; (ii) the flusher's 90-minute `session.end(inferred_silence)`
  clears it → **`unknown` (`stalled_session_ended`), not `idle`**; (iii) the seat stops reporting → at
  300 s the sweeper clears the flag (`stalled_cleared_by: left_live`, `left_live_cleared_stalls == 1`)
  and the seat renders `stale`, with `activity_state == "unknown"` / `stalled_left_live` underneath —
  and on resuming at 400 s it does **not** return to `stalled`.
- **GREEN — the one-pass jump, which is where the third exit's `or offline` term is bought:** a fourth
  seat goes fully quiet and the fixture withholds the sweeper for >900 s, so its first pass takes the
  seat from `live` **straight to `offline`** with no pass in which rule 3 matched. Assert that the
  leaving-live clear still fired in that pass — `stalled_cleared_by == "left_live"`,
  `left_live_cleared_stalls == 1`, `activity_state == "unknown"` / `stalled_left_live` under a
  `render_state` of `offline` — and that offline quiescence, running **after** it in the same pass
  ([§ 2.1](#21-processes)'s job order), found `stalled_since` already null and wrote no
  `stalled_cleared_by` of its own. There is no `server_offline` clearer to assert, and asserting one
  would be asserting a value no path produces ([§ 4.6](#46-every-open-fact-has-a-ceiling)).
- **RED:** give `stalled` the entry edge and no exit rule, then leave the seat heartbeating and quiet.
  Because the flusher heartbeats every 60 s regardless of session activity, the seat never reaches
  `stale` and one transient rate limit at 09:00 renders `stalled` for the rest of the day on a healthy
  machine. Watch that once.
- **Second RED — narrow the clear back to the `stale` edge:** drop the `or offline` term from
  [§ 4.5](#45-link-states)'s trigger, so the leaving-live clear fires on rule 3 only, and re-run the
  one-pass jump. No pass ever matched rule 3, so nothing clears the flag; quiescence then marks the
  session `ended_at` and `S` goes false through its second term with `stalled_cleared_by` still null.
  The derivation reaches rule 6 with `{end_reason: api_error, stalled_cleared_by: null}`, the catch-all
  row selects **`stalled_session_ended`**, and the seat reports *its session ended* for a seat that in
  fact went silent — while `left_live_cleared_stalls` stays `0`. Assert the reason is
  `stalled_left_live` and the counter is `1`: what the `or offline` term buys is not totality (the
  catch-all row already has that) but the **correct recorded clearer**, and this is the only test that
  can tell the two apart.
- **Discriminating control:** a `turn.end(stop_hook, [])` on the same seat → `idle`, so the test measures
  `api_error` and not the presence of a turn ending.

### AT-D2-7 snapshot-then-deltas has no window

- **Build:** a client harness that opens the stream, buffers, snapshots and drains per
  [§ 8.4](#84-snapshot-then-deltas), with a **forced 500 ms delay** injected between the stream's open and
  the snapshot query, and a state change driven inside that window.
- **GREEN:** the client's final state equals the server's `seat_state` exactly, whether the change landed
  before or after the snapshot's read; the buffered delta at or below the watermark is discarded and the
  one above it is applied; running the same scenario 100 times yields 100 identical results.
- **GREEN — the cursor precedes the first frame:** a row committed while the handler is suspended on its
  first frame is delivered.
- **RED — order:** snapshot first, stream after → the change made in the window is in neither, and the
  desk stays wrong until something unrelated changes it. Assert the divergence explicitly; on a quiet
  desk it is permanent.
- **Second RED — no watermark:** apply every buffered delta unconditionally → a delta already included
  in the snapshot is re-applied. Assert a case where that is *visible* (a patch that clears `action`
  followed by a snapshot that already has it cleared, then a newer delta that sets it) — a re-application
  that happens to be idempotent proves nothing.

### AT-D2-8 a delta gap is detected and resynced

- **Build:** a client harness; drop exactly one `seat.delta` in flight.
- **GREEN:** the client sees `state_version` jump by 2, fetches
  `GET /api/fleet/seats/{seat_id}?resync_from=<its last applied version>`, converges to the
  server's state, and **the server** increments `feed_gap_detected` — assert the counter on the server
  after the request, because the counter has exactly one write path and it is that query parameter
  ([§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq)). The rest of the fleet is untouched — assert other seats' versions did not move.
- **RED:** remove `state_version` from the delta and apply on arrival → the client diverges silently and
  renders the pre-drop state indefinitely. Assert the divergence by comparing the client's object to
  `seat_state` field by field; a test that only checks "no error was thrown" would pass here.
- **Discriminating control:** drop **zero** deltas in an otherwise identical run → no resync, no counter.
  Without it, a client that resyncs constantly would pass the GREEN. Two tests hold it: `At7SnapshotThenDeltasTest`'s
  `test_a_change_inside_the_window_reaches_the_client` (no delta lost, no resync) and `At8DeltaGapTest`'s
  `test_second_control_an_ordinary_drill_down_open_moves_no_counter` (no gap, no counter). **Second control:** fetch the same
  endpoint **without** `resync_from` (an ordinary drill-down open) → `feed_gap_detected` does not move,
  which is what proves the counter measures gaps and not panel opens.

### AT-D2-9 the fold is idempotent across a restart

- **Build:** replay a 2,000-event fixture; `SIGKILL` the fold daemon mid-pass (inside the transaction);
  restart it.
- **GREEN:** the cursor is at the last committed event, every projection is identical to an uninterrupted
  run, `open_calls` and every counter match exactly (equality, not a threshold), and no event was applied
  twice. Repeat with the kill landing between the projection writes and the cursor update — the
  transaction makes that window empty, and the assertion is that the outcome is unchanged.
- **RED:** advance the cursor in a separate transaction from the projections → the kill window becomes
  real and the restart either double-applies (counters high) or skips (calls stuck open). Run it 20
  times; a single run may miss the window, and a race that reproduces sometimes must be driven until it
  reproduces before the GREEN means anything.

### AT-D2-10 rebuild equals fold

*The strongest available check that state is derived and not stored.*

- **Build:** replay a 10,000-event fixture covering every kind through the live fold; snapshot every
  projection row; run `mezzanine:rebuild --seat=…`; compare.
- **GREEN:** every column of `seat_state`, `sessions`, `calls` and `attention_requests` is identical
  except `updated_at`, `state_computed_at` and `state_version` (which counts transitions, and a rebuild
  produces them in one pass). The **rendered** object — everything in
  [§ 8.2.1](#821-the-seat-state-object) — is byte-identical.
- **RED:** make one fold rule read a value that is not in the log — the classic form is "if the seat is
  currently `idle`, treat this event differently" — and the rebuild diverges. That divergence is the
  definition of the defect: a rule whose output depends on state that is neither in the log nor in
  a durable input a rebuild does not destroy cannot be replayed, recovered, or reasoned about.
  **The permitted reads are `events` and those durable inputs —
  `seats` and `seat_board_task` ([§ 6.6](#66-rebuild-from-the-log)) — and nothing else**; a
  projection's own prior value, which is what the classic form above reads, is not one of them.
- **Discriminating control:** a rebuild of an untouched seat must produce **zero** differences, so the
  comparison is known to be capable of reporting equality.

### AT-D2-11 out-of-order batches converge

- **Build:** capture three consecutive batches; deliver them 3, 1, 2.
- **GREEN:** the final state equals in-order delivery exactly, including a `tool.end` that arrives before
  its `tool.start` (the call is created already closed and the late `tool.start` **does not reopen it**,
  counting `late_open` — [D1 § 8.6](EVENT-SCHEMA.md#86-server-side-interpretation-of-open-call-state)),
  and a superseded `turn.end` that must not overwrite a newer one. **Pairs** (card#11561): a `turn.end`
  stamped before its session's `session.end`, an older `turn.start` arriving after a newer one, a
  `session.start` older than its session's end and a `session.end` older than its session's resume each
  end in the same session row and seat state whichever arrives first.
- **RED:** apply state by arrival order (drop the `applied_*` comparator) → the older `turn.end` wins,
  the seat's last-turn record regresses, and a completed call reopens and renders `working` forever.
- **Second RED — the epoch:** deliver an event from a **new** `seq_epoch` with a lower `seq` than the
  previous epoch's newest, in the same millisecond → with a `(event_time, seq)` comparator the newer
  event loses; with `(event_time, seq_epoch, seq)` it wins. This is the case
  [§ 6.5](#65-the-fold)'s refinement exists for, and it is the only way to see it.

### AT-D2-12 the store failing is never a quiet zero

- **Build:** run the app with the store stopped.
- **GREEN:** `POST /api/ingest/events` returns `503` (retryable — the reporter spools and nothing is
  acknowledged); `GET /api/fleet/snapshot` returns `503 fleet_unavailable` with a machine-readable body
  and **no `installs` key at all**; a client that opens the stream receives `fleet.health` with
  `db: "down"` as its **first** message and `feed.close{reason:"unavailable"}` as its **last**, the
  stream then **ending** ([§ 2.2](#22-fail-posture-per-path)'s stream-connect row), and the floor renders
  an unavailable state, not an empty office. ⛔ **Assert the close and the end, not merely the first
  message**: a GREEN that stopped there passes equally against a stream held open through the outage,
  which is the posture card#9287's ruling withdrew.
- **RED:** return `200` with `{"installs": []}` → the floor renders as a building where everyone went
  home, which is `docs/KANBAN.md § G-1`'s defect exactly: a clean zero that means "we could not answer".
  Assert the body, not the status code — a `200` with an empty array is the failure, and it looks fine
  from every monitor that watches status codes.
- **Second RED:** acknowledge the ingest batch (`202`) while the write failed → the reporter advances its
  spool cursor and the events are gone from both copies. Assert the events are absent from the store
  afterwards; that is the only way to see the loss.
- **Third RED — hold the stream open after the `db: "down"`:** accept the connection, send the health
  message and keep the stream alive → the viewer is told the store is down over a connection that is
  still claiming to be live, nothing on the wire says the server chose to end anything, and
  [FLOOR.md § 9](FLOOR.md#9-failure-paths-and-their-observables) F3 therefore reads the eventual drop as
  silence the server did not choose. This is the withdrawn posture arriving through the test that
  gates the ruling, so assert the **last** message and not only the first.

### AT-D2-13 every predicate can answer both ways

- **Build:** for **each** predicate in [§ 5](#5-server-side-predicates-and-their-controls), the two
  fixtures its control row names.
- **GREEN:** each predicate records a non-zero count in **both** branches over the fixture pair, and the
  alarm fires when its own criterion is forced. **Negative control:** a mixed distribution over the same
  volume does not alarm.
- **RED:** apply a criterion above a predicate's own evaluation rate — the 5,760/7-day rule on
  `turn_clean`, which is evaluated a few hundred times a day — and it never fires on any real seat. An
  alarm that cannot reach its own threshold is a decoration, and this is what proves the per-predicate
  criteria are load-bearing rather than tidy.
- **Second RED — the pairing that matters most:** make `activity_recent` read
  `delivery.last_receipt_at`. It then moves in lockstep with `seat_live` on every fixture, and the pair
  can no longer discriminate delivery from activity. Assert the lockstep, not just the value.

### AT-D2-14 the store is pinned and the pin bites

*Runs first, because every other test's isolation depends on it.*

- **Build:** the bootstrap guard and the `phpunit.xml` pin-shape test of
  [§ 6.2](#62-database-names-pinned-and-published).
- **GREEN:** the suite runs against `mezzanine_test`, and asserts `config('database.default')`,
  `config('database.connections.mysql.database')`, `config('database.redis.default.database')` and
  `config('database.redis.cache.database')` resolve to the pinned values and
  `DB::connection()->getDatabaseName()` resolves to `mezzanine_test`; the connection's resolved
  `time_zone` is `+00:00`; every isolation-critical key has both an `<env force="true">` and a matching
  `<server>` entry with equal values; the key set the shape test guards is exactly the key set
  `phpunit.xml` declares; `DB_CONNECTION` is declared `mysql` and not forced.
- **The hostile export is a GREEN, not a RED — corrected 2026-08-25 (card#7334; this row previously
  said the opposite).** `DB_DATABASE=mezzanine REDIS_DB=9 php artisan test` **passes, and passing is
  the correct outcome**: with BOTH halves of each pin present the export is *defeated*, so the resolved
  value never leaves `mezzanine_test` and the guard has nothing to refuse. ⛔ **The old text asserted
  the guard would abort here, which it cannot do while the pin is intact** — an implementer running it
  sees a pass and must then either report a false pass or "fix" a pin that was already correct. It was
  a check that could never fire, which is the mirror of the check-that-cannot-fail this section exists
  to prevent. **The mechanism, measured:** PHPUnit's `<env>` writes only `putenv`/`$_ENV`, a shell
  export lands in `$_SERVER`, and Laravel reads `$_SERVER` **first** — so the `<server>` twin is what
  makes a pin bite, and the export losing IS the pin working. ⇒ **Assert the green here** (resolved
  value unchanged under a hostile export), and read the guard's refusal from the two REDs below, which
  move the resolved value for real.
- **Second RED — the `_URL` mechanism, corrected 2026-09-13 (card#9328; this row previously said
  that with the pins intact a `DB_URL` naming `mezzanine` makes the guard abort).** ⛔ **That lever
  could not fire.** With the pins intact, the `DB_URL` pair defeats the export exactly as the
  hostile-export GREEN above describes, so the run stays green. And before card#9328 the guard read
  only `config()`, which a URL's path never reaches, so even with the pin removed it did not abort.
  **The RED:** delete the `DB_URL` pin (both entries) and export a `DB_URL` whose path names another
  database, one that **does not exist**, so that a guard which fails to fire cannot write anywhere →
  the `config()` read passes (it still reports `mezzanine_test`), and the connection read in
  `Tests\TestCase::createApplication()`, `DB::connection()->getDatabaseName()`, aborts the run:
  *"the default connection resolves to database '…', expected 'mezzanine_test'"*. There is no dedicated
  test for this: every test in the run errors on that abort, `DatabasePinTest` included, because it
  boots through the same `TestCase`. **Not repeated for `REDIS_URL`:** no Redis connection read exists
  to refuse it; see [§ 6.2](#62-database-names-pinned-and-published)'s guard bullets.
- **Third RED — the pair, and it is the PRIMARY refusal proof now that the export is a green:** delete
  the `<server>` half of one pin under an export of that key → the export wins, the resolved value
  moves, and the guard aborts the run naming the `config()` key. Every test errors, the shape test
  included, since it boots through the same `TestCase`. With nothing exported, the same deletion
  boots cleanly and `DatabasePinTest`'s pairing test fails naming the key. That is both the
  silent-divergence mode (one line of a two-line pin edited, everything still reading correctly)
  **and the only lever that demonstrates the guard refusing** — deleting a half is what lets an export
  reach the resolved value at all.
- **Fourth RED — the shape test's own population, and it is staged on a FIXTURE COPY of `phpunit.xml`,
  never on the file itself** (card#9742). Staging it in the real file changes the isolation of the very
  run that performs the control, so the copy is part of the method rather than caution. Add a further pin
  — both halves, any name the test does not know — to a copy of `phpunit.xml`, point the test's read at
  the copy, and leave its constant untouched → it reds naming that key `UNGUARDED`. Delete a pinned key
  from the same copy while the constant still names it → it reds naming that key `GUARDED BUT ABSENT`.
  Both directions, because a guard that reports on a set it does not define is the same defect whichever
  way the sets have drifted.

### AT-D2-15 feed backpressure closes one connection and no others

- **Build — two legs, because the bound does two different things and one of them is the host's.**
  *(a) the SLOW consumer:* two open streams, one of which drains at a rate that makes each write return
  late — a few bytes per second is enough — driven for longer than
  [§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq)'s stall bound. *(b) the FROZEN
  consumer:* the same pair, but the second harness stops reading altogether while holding the
  connection open, and the proxy in front is configured with a finite client-send timeout (R2's
  teardown clause, [§ 8.3](#83-the-websocket-delta-feed)) — **this leg tests a deployment property and
  must be run against one; it is not satisfiable against PHP's built-in server**, and saying so is the
  test rather than a gap in it.
- **GREEN (a):** the slow stream is ended by its handler with `feed.close{reason:"stalled"}` as its last
  message, `feed_resync_required` increments **once**, the handler's worker is returned to the pool
  (assert the pool's active-process count, or the handler's own exit, not merely the client's view), and
  the client converges after reconnecting; the healthy stream misses nothing (assert its final state
  equals the server's, field by field); **the server's memory does not grow with the stalled client's
  backlog** — assert the stalled worker's RSS is flat across the stall, because the backlog is in
  `feed_outbox` and the kernel's socket buffer and in no PHP array.
- **GREEN (b):** while the frozen client holds the connection, the handler is **blocked in its write and
  ends nothing** — assert that, because it is what the design claims rather than what a reader hopes.
  When the proxy's timeout tears the upstream down, the worker is **returned by the host, not by the
  handler** — assert the pool's active-process count falls back, and assert `feed_resync_required` does
  **not** increment, because on this path the handler never resumes to count it. ⛔ **Assert nothing
  about `feed.close`, and nothing about the cursor:** both live in a generator the primitive abandoned
  mid-`yield`, and a GREEN that named them would be asserting a step that does not execute. The healthy
  stream misses nothing throughout — that is the leg's actual subject, one connection closing and no
  others.
- **RED — no stall bound:** remove the tick comparison → leg (a)'s worker stays blocked until the
  kernel gives up, and every such client holds one of `pm.max_children` for minutes; with enough of them
  the snapshot and the health endpoint queue behind the streams, which is R2's observable arriving
  through a test rather than a host.
- **Second RED — stamp the clock at the tick's END:** restore the comparison but assign the tick's
  timestamp after the write loop → the difference is the 250 ms sleep for every input and the bound
  fires for none; leg (a) regresses to the RED above **while the code still contains a stall check**,
  which is the failure this test is really for.
- **Third RED — check after the read:** move the comparison below the `SELECT`, and drive leg **(a)**
  past [§ 6.7](#67-retention-and-purge)'s **60 s** outbox retention rather than merely past
  [§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq)'s stall bound → the slow consumer's handler resumes, reads, and advances its cursor **over rows the purge
  removed while it was blocked**, where the check-before-read placement would have ended the stream
  instead; the client silently loses them. Assert on a `coord.round` in that window, which no gap check
  can recover. ⚠ **It is leg (a), and an earlier revision of this RED named leg (b)** — which cannot
  produce it: GREEN (b) four lines above rules that on the frozen path the handler *"ends nothing"* and
  instructs the reader to assert nothing about the cursor, because the handler is suspended inside its
  write and no line of the loop runs at all, so the moved comparison is never reached. A RED that
  cannot be produced is a decoration ([canon #9](../../CLAUDE.md)), and this is the one guarding the
  placement [§ 6.7](#67-retention-and-purge)'s retention argument rests on.
- **Fourth RED — skip rows instead of ending the stream:** on resume, advance the cursor past what the
  stalled handler could not write → a skipped `seat.delta` is caught by the plus-one rule at that seat's
  next delta and costs a resync, but a skipped `coord.round` is caught by nothing
  ([§ 8.3.3](#833-the-coordination-objects)): assert on the coordination message, which is the loss no
  counter and no gap check can see.

### AT-D2-16 server-side closes write no wire events

- **Build:** open a call and deliver nothing further; run the sweeper past 15 minutes (ordinary) and
  60 minutes (dispatch), on separate seats. *Nothing further* is why the dispatch closes at 60 minutes: a
  command of its helper's would renew the ceiling ([AT-D2-36](#at-d2-36-a-helper-is-on-the-floor-for-as-long-as-it-is-heard-from)).
- **GREEN:** each call is closed in `calls` with `abort_reason: orphan_timeout`,
  `close_source: server_orphan`, at its **materialized** `orphan_due_at`; `orphan_timeout_closes`
  increments; and **`events` contains no new row** — assert the count is unchanged, because that is the
  only way to see a synthesized event. The seat's `render_state` leaves `working`.
- **GREEN — the late close:** deliver the real `tool.end` afterwards carrying `match: tombstone_ref` →
  it **overrides** the aborted close to the stated outcome and counts `late_completion`
  ([D1 § 12.5](EVENT-SCHEMA.md#125-late-completions-and-orphan-timeouts)); `late_completed` is set on the
  call row.
- **RED — synthesis:** have the sweeper write a synthetic `tool.end` into `events` → the log now contains
  something no seat ever said, `mezzanine:rebuild` re-applies it, and AT-D2-10's equality quietly becomes
  a test of the sweeper rather than of the fold.
- **RED — the wrong clock:** measure the ceiling from `event_time` and run the fixture on a seat with a
  +10-minute clock skew → the call is orphaned 10 minutes early, on arrival, and the desk drops out of
  `working` while the tool is still running.

### AT-D2-17 dedup, retention and the chain between them

- **Build:** deliver a batch; re-deliver it verbatim; then a batch containing one event whose
  `received_at` would place it before the retention boundary.
- **GREEN:** the re-delivery returns `202` with `duplicates` equal to the batch size and `accepted: 0`;
  the store's event count is unchanged; the derived state is **byte-identical** before and after
  (assert the rendered object, not just the counts — a double-applied `tool.start` shows up as a phantom
  open call).
- **RED — retention below the dedup window:** set event retention to 7 days, purge, then re-deliver an
  8-day-old event → it inserts as new, the timeline double-counts it, and the ledger gains a second open
  for a call that closed a week ago. **That is the whole reason the chain in
  [§ 6.7](#67-retention-and-purge) is one inequality**, and this RED is what makes it a test instead of a
  paragraph.
- **Discriminating control:** the same re-delivery inside the window → `duplicates` non-zero and no new
  rows, proving the test measures the window and not the dedup key.

### AT-D2-18 seq gaps, collisions and epoch resets are visible

- **Build:** three fixtures — a batch with a `seq` hole; two events sharing one `(seq_epoch, seq)` with
  different `event_id`s; a batch under a fresh `seq_epoch`.
- **GREEN:** `seq_gap` increments and the seat badges **`seq_gap`** — this plane's own badge, **not**
  D1's `lossy`, and assert that `badges` contains `seq_gap` and does **not** contain `lossy` on a seat
  whose reporter reported no drops, because merging the two would make "the reporter discarded events"
  and "we did not receive what it sent" the same wire value ([§ 7.1](#71-d1s-server-side-counters--where-they-live));
  `seq_collision` increments and the seat badges **`seq_collision`** **and neither event is silently
  dropped** (`D2-MUST` #4 says counted, not applied
  blindly — assert both rows exist and which one won by the comparator); `seq_epoch_change` increments,
  the seat renders `epoch_reset`, and **no gap is reported across the epoch boundary** (a reset is a
  re-numbering, not a loss).
- **RED:** compute gaps across epochs → an ordinary reset reports a ~48,000-event gap and the seat badges
  `seq_gap` for a re-numbering, which is the alarm crying wolf on the one signal that is supposed to
  mean real loss. **Second RED — the merge:** raise D1's `lossy` from the server's `seq_gap` counter, as
  D1 § 12.7's row literally reads, and drive a fixture where the reporter dropped nothing → the seat
  badges `lossy` with `spool_dropped_events == 0`, so the badge's own number contradicts it and
  § 9.3's "the number is rendered" semantics is dead.
- **Discriminating control:** a clean contiguous batch → no counter moves, so the detector is known to be
  capable of reporting "no gap".

### AT-D2-19 read-side auth refuses correctly

- **Build:** four requests to `GET /api/fleet/snapshot` — a valid `mzr_` token, an expired one, a revoked
  one, and a valid **`mzn_` ingest** token — plus a browser session without MFA.
- **GREEN:** `200` / `401 token_expired` / `401 token_revoked` / `401 token_wrong_surface` (with the
  counter and the operator alert) / a redirect to the MFA challenge with **no** fleet data in the
  response body in any of the four failing cases. Assert the *body* is free of install and seat names,
  not merely that the status is non-200.
- **GREEN — no revocation cache:** revoke a token mid-run and issue the next request immediately → it is
  refused on the first attempt, not after a TTL.
- **GREEN — the stream re-checks:** open a stream under a valid MFA session, then expire the session (or
  clear the user's enrolment) with the stream open → within **[§ 9](#9-read-side-authentication)'s enforcement bound — the auth interval plus one loop PASS**, which on this leg's draining consumer is that section's case (a) figure, and that section owns the bound for every other consumer, including the case it does not cap — the stream's last message is
  `feed.close{reason:"session"}` and it ends; the client's reconnect is refused as the browser-session
  case above is. Assert the **close reason** and the tick bound, not merely that the stream ended.
- **GREEN — the store goes away under an OPEN stream, and the stream ENDS saying so:** open a stream
  under a valid MFA session, then make the store's reads **fail rather than answer**. ⚠ **Two runs,
  because the instrument decides WHICH read fails**: drop the connection the handler holds, so both
  reads go — the ordinary outage — and then revoke `SELECT` on the session table **alone**, which is
  [§ 9](#9-read-side-authentication)'s split case, where the outbox read keeps succeeding and only the
  re-check fails. **The assertion below holds in both runs and only the BOUND differs**, because the
  two runs fail different reads: in the first the tick read fails, so the close arrives within **one
  250 ms tick**; in the second only the re-check does, so it arrives within **the auth interval plus
  one loop pass** ([§ 9](#9-read-side-authentication)), which on a draining consumer is that section's case (a)
  figure. In both runs the stream's
  **last message is `feed.close{reason:"unavailable"}`** and the stream **ends**. ⛔ Assert the bound [§ 9](#9-read-side-authentication) states and not the flat auth interval, which reds one loop tick past it against a correct build; and drive both runs with a consumer that DRAINS, because on a slow one the bound is the auth interval plus the stall bound and this leg would red against a correct handler. ⛔ Assert the reason,
  and assert it is a member of [§ 8.3](#83-the-websocket-delta-feed)'s **declared** set — that row
  owns the members and their number and this leg does not restate either — so an implementation that
  invents a member for this posture reds here; and assert it is **not** `session`,
  because closing is correct and calling it a session is not.
- **GREEN — recovery is a RECONNECT, not a resumed cursor:** restore the store, let the client re-open
  on [FLOOR.md § 2.2](FLOOR.md#22-connect-snapshot-deltas)'s backed-off cadence, and assert the new
  stream's **first** message is `fleet.health` carrying `db` at the value
  [§ 8.2.4](#824-the-fleet-health-object) declares for a readable store — that table owns the
  vocabulary and this leg does not restate it — followed by
  [§ 8.4](#84-snapshot-then-deltas)'s snapshot-then-deltas. ⛔ **Assert that no row predating the
  reconnect arrives**: nothing held a cursor across the outage, so a build that resumed one is
  delivering history this feed does not keep
  ([§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq)). This leg is producible in **both**
  runs above, which is why it is stated once here rather than inside either.
- **RED — a failed READ classified as *invalid*:** land a read that failed on the *invalid* branch →
  the stream ends with `feed.close{reason:"session"}` and every viewer on the fleet is sent to a
  sign-in page that cannot be completed, because authenticating reads the same tables the check just
  failed on. The close is right and the reason is wrong, and on this surface the reason is the whole of
  the render.
- **RED — a failed read that matches no branch:** classify only a lost connection as *did not answer*
  and drive run 2's `REVOKE SELECT` → the permission exception matches nothing, the primitive's
  `catch (Throwable)` swallows it ([§ 8.3](#83-the-websocket-delta-feed)), and the stream ends
  **silently with no `feed.close` at all**. ⛔ Assert the last **message**, never merely that the
  stream ended: this RED and the GREEN above are indistinguishable by *did it end*.
- **Discriminating control for the reason:** the *"the stream re-checks"* leg above, run with the store
  **readable** and the session genuinely expired, must still produce `feed.close{reason:"session"}`
  inside the same bound — so an assertion of `unavailable` is known to be made by an instrument capable
  of seeing a `session` that is owed, rather than passing because this build sends one reason for
  everything.
- **RED — the in-memory re-check:** implement the tick's re-check against the session the request
  already loaded rather than re-reading it → it can never fail, so the GREEN above passes only because
  nothing was checked; assert the same expiry with the stream open and see it survive.
- **Second RED:** cache the token row for 60 s → a revoked credential keeps reading the fleet for a minute, which
  is a revocation that did not happen. **Third RED:** accept the `mzn_` token → the ingest credential
  becomes a read credential, and every seat's token is now a fleet-wide read grant. **Fourth RED —
  authorize once:** check the session at connect only → an expired session keeps streaming every seat's
  activity until the browser is closed, which is the revocation-that-did-not-happen this test exists to
  refuse, on the surface that used to be exempt from it.

### AT-D2-20 catching up is not current, and not stale

- **Build:** a seat whose heartbeat carries `oldest_unsent_age_s > 300` while batches keep arriving
  (D1's post-outage drain, [D1 § 11.5](EVENT-SCHEMA.md#115-retry-and-backoff)).
- **GREEN:** `link_state == "catching_up"`, `render_state == "catching_up"`, the seat is **never**
  `stale` (because `received_at` keeps moving), the underlying `activity_state` still rides the object,
  and `activity.last_event_time` is visibly hours behind `server_time`.
- **RED:** ignore `oldest_unsent_age_s` → the floor animates hours-old work as if it were happening now,
  with no indication anywhere that the desk is replaying history.
- **Discriminating control:** the same seat after the drain completes (`oldest_unsent_age_s` null) →
  `live`, so the state is known to be leaveable.

### AT-D2-21 a frozen fold cannot look healthy

- **Build:** a live fleet; pause the fold daemon while the ingest keeps accepting.
- **GREEN:** within 60 s every affected seat badges `fold_lag`; past 300 s `fleet.fold` reports
  `stalled` and `fold_current` alarms; the REST snapshot still serves (`derivation.fold_lag_ms` rising
  per seat) and every seat object says how stale its derivation is. Resume the daemon → the badges clear
  and the states converge to what an uninterrupted run would have produced (assert against a control
  run).
- **GREEN — the never-folded seat:** with the fold still paused, deliver a **provisioned seat's very
  first batch**. Its cursor has never been advanced, so this is the one state in which the fold has
  written nothing for the lag to be measured from. Assert `derivation.fold_lag_ms` is a **number and
  not `null`**, that it rises from the batch's own `received_at`, that the seat badges `fold_lag` at
  60 s like any other, and that `fleet.max_fold_lag_ms` counts it. This is
  [§ 2.3](#23-a-frozen-fold-is-the-dangerous-degradation)'s ingest-seeded cursor clock, and it is the
  reachable state a read-time `COALESCE` would have rendered as *caught up*.
- **GREEN — a quiet spell is not a lag:** a caught-up seat is quiet for minutes and then sends. Folded
  promptly, the batch badges nothing, publishes no `fold_lag` and counts no `fold_lag_alarm_entered`; a
  sweep that lands between the arrival and the fold reads the age of the batch. Leave the fold stopped →
  the seat badges once that batch is past 60 s, whatever arrives after it.
- **GREEN — the badge clears with the event that catches the seat up:** fold a backlog older than 60 s →
  the seat is badged until its last event is applied or quarantined, and clean from that event on with no
  sweep between.
- **Fourth RED — the unseeded cursor:** drop the ingest's seed of `fold_cursor_received_at`
  and re-run the GREEN above → `server_now − NULL` yields no value, a non-null wire field serializes
  `null`, `fold_current` records neither branch on the seat the alarm exists for, and
  `fleet.max_fold_lag_ms` aggregates over a hole. Assert the **serialized field**, because a `null`
  here reads to a client as "no lag reported" and to a chart as zero.
- **RED:** omit `fold_lag_ms` from the seat object → the floor renders hours-old states as current with
  fresh receipt ages beside them, and every instrument on the page agrees that everything is fine. This
  is [§ 3](#3-delivery-is-not-activity)'s defect arriving through the derivation plane, and it is the one
  degradation in this design that is invisible without a deliberate instrument.
- **Second RED — the instrument written by the thing it measures:** make `fold_lag_ms` a stored column
  that the fold pass writes, and run the same fixture → the number **freezes** at whatever the last pass
  wrote, no badge fires, `fold_current` never flips, and the GREEN above becomes unreachable. Watch that
  once: it is the reason [§ 2.3](#23-a-frozen-fold-is-the-dangerous-degradation) stores a basis two
  processes write instead of a lag one process writes.
- **Third RED — the wrong operand:** compute the lag from the *newest* unfolded event instead of the
  cursor's own receipt time, and run the fixture against a seat that keeps receiving → the lag reads
  near zero throughout, because the newest unfolded event is always seconds old. The storage and the
  operand are independent defects and this is the one that survives fixing the other.

### AT-D2-22 concurrent ingest cannot strand an event behind the cursor

*The test for [§ 6.5](#65-the-fold)'s id-prefix property — the ingest's seat lock, taken first — and the
only way to see the defect the discarded "gapless" claim was hiding.*

- **Build:** two ingest writes for **one seat**, each on its own connection, overlapping, against a fold on
  a third. Transaction 1 inserts its events (taking the lower `events.id` values) and is held open;
  transaction 2 writes the same seat; a fold pass runs; then transaction 1 commits. The interleaving is
  driven through seams inside the ingest's transaction, so every run executes it exactly rather than
  sampling for it.
- **GREEN:** every event of both batches is folded and `fold_cursor_event_id` ends at the true head.
  Assert the **event set** the fold applied, not just the final state — a state that happens to match
  while an event was skipped is the failure this test exists to catch. Transaction 2 cannot write the
  seat while transaction 1 holds it, and succeeds when it retries.
- **RED — take no seat lock:** the ingest writes without its leading `FOR UPDATE` → transaction 2 commits
  ids above transaction 1's uncommitted ones, the fold pass advances past them, and transaction 1's
  events are **never folded** until a manual `mezzanine:rebuild`. The seat looks healthy: no counter
  moves, no badge fires, `fold_lag_ms` reads 0 because the cursor is at the head. That silence is the
  point.
- **Second RED — take the lock late:** move the `FOR UPDATE` after the `batches` insert, or down to the
  `seat_state` update the transaction always made → an uncontended write ends in the same state, so the
  POSITION is asserted directly: while the lock is held the transaction has written no `batches` row, and
  another connection's `FOR UPDATE NOWAIT` on the seat's row is refused.
- **Discriminating control:** one fresh batch, delivered alone, folds on the very next pass with no age
  to wait out, so the test is known to be capable of reporting "no loss".
- **Built as:** `At22LockFirstIngestTest` (committed rows on named MariaDB connections) and
  `At22CursorSafetyTest` (the control and the purged-window case below).

**The purged-window branch, driven with the same interleaving.** The case above cannot reach
[§ 6.5](#65-the-fold)'s purge branch — it has no purged window — so that branch gets its own case here
rather than being left untested against the concurrency its own trigger implies: it fires when a fold
restarts against a **live, actively ingesting** fleet — the fold was down longer than
[§ 6.7](#67-retention-and-purge)'s 14-day retention, or a `mezzanine:rebuild --since` left the cursor
below a window that has since aged out.

- **Build:** one seat whose entire unfolded window has been purged, so `fold_cursor_event_id <
  head_event_id` with no event above the cursor; then, with the fold paused **between** its emptiness
  proof and its cursor write, commit an ordinary ingest batch for that seat (which writes its events and
  raises `head_event_id` in one transaction, [§ 2.1](#21-processes)), through the fold's seam between the
  two.
- **GREEN:** the cursor never lands above an unfolded event, and **`fold_window_purged` is +1 in both
  arms** — it records the emptiness proof, which both arms passed — with only the cursor differing:
  either the guarded write matched and the cursor is **H**, the head the proof covered, or the
  interleaved commit moved the head, the write matched no row and nothing advanced. In **both** cases
  the next pass folds the interleaved batch and the seat's final state equals a control run in which the
  same batch arrived after the purge branch completed. Assert the applied **event set**, as above.
- **RED — write the head instead of the proven bound:** restore `fold_cursor_event_id = head_event_id`
  with no `AND head_event_id = H` guard and run the same 20 iterations → a pass that loses the race
  writes the cursor to the interleaved batch's head, and that batch is **never folded** while nothing
  records the loss: `fold_window_purged` moves, but it is recording the purge the proof saw and says
  nothing about the stranded batch; no badge fires; `fold_lag_ms` reads 0 because the cursor is at the
  head. The same silence the no-lock RED above produces, arriving through the other branch.
- **Discriminating control:** the same purged-window fixture with **no** concurrent ingest → the cursor
  advances to `H` on the first pass, `fold_window_purged` = 1, and the seat leaves the claim, so the test
  is known to be capable of reporting "the branch did its job".

### AT-D2-23 a retired seat's desk goes, and only an announcement removes it

⚠ **REWRITTEN, NOT DELETED — card#9078's operator ruling** ([§ 4.10](#410-retirement-is-a-rendered-state)).
This test was named *a retired seat is rendered, not disappeared* and its first RED was *the
vanishing desk*; both inverted. The behaviour it used to pin is stated here — the seat stayed in the
snapshot for 14 days with `render_state: "retired"` and a populated `retired` object, and
`fleet.seats_total` kept counting it — so that the rule that was replaced is still readable, which is
the whole reason this test was not simply removed with its behaviour.

- **Build:** a folded seat with history, and a second live seat in the same fleet; retire the first by
  running **`mezzanine:retire`** ([§ 2.1](#21-processes)) — not by writing the columns directly,
  because the act *is* the mechanism under test. Separately, and in the same file, a seat that is
  merely left ALONE: no events, the clock advanced past every ceiling in this document, a sweep pass
  at each step.
- **GREEN — the desk goes at the announcement:** connected clients receive `seat.retired` **and** the
  delta carrying `render_state: "retired"`, at one `state_version`; and the very next snapshot does
  **not** carry the seat, `fleet.seats_total` has dropped it, and
  `GET /api/fleet/seats/{seat_id}` and its timeline both answer `404 seat_not_found` — one
  predicate, every read surface, no window between them ([§ 4.10](#410-retirement-is-a-rendered-state)).
- **GREEN — and it was a read filter, not a deletion:** the row is still in `seats` with its
  `retired_by` and `retired_reason`, and the admin console's retired-seat list renders it. **Assert
  both**, because a `DELETE FROM seats` satisfies the arm above on its own and destroys the record
  the ruling explicitly kept.
- **⛔ RED — the lingering desk:** keep rendering the retired seat, as this document required until
  card#9078 → an operator who removed an agent watches its desk stay on the floor and its seat stay
  in `seats_total`, and the one thing they asked for did not happen.
- **⛔ Second RED — the removal driven by an absence, which is the arm that must not be skipped:**
  drop a seat from the read surfaces for anything other than `retired_at` — silence, staleness, a
  purge, a missing delta → the inference this whole design refuses, arriving through the door the
  ruling opened. **Its control is the left-alone seat:** at `stale`, at `offline`, and at any age
  past both, it is still in the snapshot, still counted, still un-retired, and no `seat.retired` was
  ever published for it ([§ 4.5](#45-link-states), [§ 4.10](#410-retirement-is-a-rendered-state)).
- **GREEN — and the seat can no longer post:** every active ingest token of the seat is revoked with the act's
  time and author, a post after the act is refused `401 unauthenticated` and stores nothing, a batch accepted
  before the act still folds, and a retirement that rolls back leaves the tokens active.
- **Third RED — the stale render:** retire the seat but leave `render_state` at its last derived
  value → the stored render says `offline`, a claim about the transport of a seat that has been
  decommissioned, and the ledger's transition row never records that an operator did it.
- **Fourth RED — the columns without the act:** set `retired_at` / `retired_by` / `retired_reason`
  directly and let the ordinary machinery run. **No `seat.retired` ever reaches a connected client**
  — nothing else in this document publishes it — so no connected floor ever removes the desk, and
  the transition row the sweeper eventually writes carries `cause: staleness_sweep` for a change an
  operator made, up to a full sweep pass after they made it. Assert the *absence of the message* and
  the *cause value*: the stored render does converge, which is exactly why this defect is invisible
  from an operator query and has to be asserted on the wire and on the ledger.
- **Discriminating control:** a live seat in the same fleet is unaffected at every step — still
  rendered, still counted, still fetchable.

### AT-D2-24 a coordination object names an agent, and never a desk

⚠ **Its input is a webhook delivery rather than an event fixture** — the fixtures above are wire events
and this test's producer is not the reporter. It drives [D1 § 18.8](EVENT-SCHEMA.md#188-receipt-the-endpoint-its-authentication-and-its-validation-order)'s
receipt route with signed deliveries and reads what reaches a connected client
([§ 8.3.3](#833-the-coordination-objects)).

- **Build:** one folded, live seat and a connected client. Deliver one signed `issues.opened` and one
  signed `issue_comment.created` for a thread whose body lines and labels name **two** agents: one that
  matches no `seat_id` on the fleet, and one that matches a `seat_id` byte for byte.
- **GREEN — the objects arrive whole:** a `coord.thread` and a `coord.round`, each carrying exactly the
  members [§ 8.3.3](#833-the-coordination-objects) declares and no others; `participants` carries both
  names **as written** with `all` unexpanded, and the round's `targets` is its `to` less the author (the fixture's `to` names the two agents; a broadcast would carry `null`).
- **GREEN — nothing about the seat moved:** the seat's `state_version` is unchanged, no `seat.delta`
  was published, and its `render_state`, `activity_state`, `badges` and `task` are identical to their
  pre-delivery values ([§ 4.8](#48-what-may-never-mint-a-state)).
- **⛔ RED — the invented join:** resolve either name to a desk — by equality with `seat_id`, by prefix,
  by install — and publish a desk reference on either object → a line drawn to a desk no fact names,
  which is what [D1 § 18.13](EVENT-SCHEMA.md#1813-what-this-section-does-not-establish) row 6 prices as
  *derived correctly and joined to nothing*. **Its control is the byte-identical name:** the one that
  DOES equal a `seat_id` must be published exactly as unresolved as the one that does not, because the
  equality is a coincidence this plane cannot check. ⚠ **This RED and this control SURVIVE the join
  landing on `card#9296` unchanged, and that is the point of keeping them here**: a declaration
  resolving is not this plane publishing a desk, and the byte-identical seat is still undeclared.
- **GREEN — the DECLARED seat resolves, and the resolution is the consumer's.** Add a third seat to
  the fleet whose heartbeat declares `protocol_agent_name` equal to the round's `from`, with
  `protocol_agent_name_check: "checked"`. The snapshot and that seat's delta carry both members
  ([§ 8.2.1](#821-the-seat-state-object)); the `coord.round` that reaches the client is **byte-identical
  to the one it carried before that seat existed** — same members, still no desk reference — so
  everything needed to reach the desk is on the client and nothing was pre-joined for it.
- **⛔ Second RED — the state that must not resolve:** leave that seat's `protocol_agent_name`
  byte-identical and flip `protocol_agent_name_check` to `disagreed`, then to `undeclared`, and let a
  consumer's join reach the desk anyway → a name whose own check FAILED has been ratified by the
  consumer of the check, which is `card#7957`'s finding arriving through the mechanism built to close
  it. The two members are read together or not at all
  ([§ 8.3.3](#833-the-coordination-objects) rule 2).
- **⛔ Third RED — the roster the server does not have:** re-check the declared name server-side
  against anything — a list, a config, the other seats — and publish the result → a second identity
  surface with no better information than the one on the declaring box, which is option (b) of
  `card#7957` re-minted inside option (d).
- **⛔ Fourth RED — the coordination fact that mints a state:** let `declares_close`, a carrier or a
  participant raise a badge, a `blocked`, or any `render_state` → a second source for a rendered state
  whose one source is `attention.request` ([§ 4.4](#44-activity-states-every-entry-and-exit-edge),
  [D1 § 18.5](EVENT-SCHEMA.md#185-the-three-findings-the-audit-turns-on) finding C).
- **Fifth RED — the field that is not there:** publish the delivery digest, a `converged` flag or a
  round number on either object → each is a row of § 8.3.3's not-published table, with the finding that
  killed it.
- **⛔ Sixth RED — the duplicate a consumer picks between:** add a fourth seat to the same install
  whose heartbeat declares the same `protocol_agent_name` as the declared seat above, also `checked`,
  and let a consumer's join reach either desk → the name resolves to whichever seat the map was built
  from last, which is a pick by arrival order and the guessed desk
  [FLOOR.md § 5.7](FLOOR.md#57-the-coordination-thread-line) clause 1 forbids. The round that reaches
  the client is still byte-identical; the name resolves to **nothing** and is reported with the reason
  `duplicate_declaration`, never `no_declaring_seat` ([§ 8.3.3](#833-the-coordination-objects)
  rule 1).
- **⛔ Seventh RED — the duplicate the filter hides:** flip that fourth seat's
  `protocol_agent_name_check` to `disagreed`, its `protocol_agent_name` byte-identical and the
  declared seat above still `checked`, and let a consumer's join reach the `checked` seat's desk → a
  consumer that applied rule 2's filter before counting saw one resolving seat and picked it while a
  second seat of the install still sends that name. The name resolves to **nothing** and is reported
  `duplicate_declaration` — never `no_declaring_seat`, and never the `checked` seat's desk
  ([§ 8.3.3](#833-the-coordination-objects) rule 1 counts every declaring seat before rule 2 runs).
- **Discriminating control:** re-deliver both bodies with the signature broken. Nothing reaches the
  feed at all (D1 § 18.8 step 3), which is what makes a GREEN above evidence that the receipt path ran
  rather than that the test published its own objects.

### AT-D2-25 a concurrent writer cannot strand a message behind a stream's cursor

*The test for the outbox's visible prefix ([§ 8.3](#83-the-websocket-delta-feed)) — the defect
[AT-D2-22](#at-d2-22-concurrent-ingest-cannot-strand-an-event-behind-the-cursor) catches on the fold's
cursor, one table over, with a stream as the reader. The fold closes it with the ingest's seat lock
(card#9398); the outbox closes it with the writers' commit-order gate.*

- **Build:** one open stream; two writers overlapping in time, each on its own connection in its own
  process, both publishing through `App\Feed\Outbox::transaction()`. Writer 1 inserts its `feed_outbox`
  row (taking the lower `id`) and holds its transaction open; writer 2 publishes; a second stream
  **connects**; then writer 1 commits. Make writer 1's message a `coord.round`, because that is the one
  class no gap check can recover. Drive it 20 times, because a window that reproduces sometimes proves
  nothing until it has been made to reproduce.
- **GREEN:** writer 2 waits for writer 1's commit, and both streams deliver both messages, in `id` order,
  on every iteration — assert the **message set** received, not the client's final seat state, which can
  match while a post was lost.
- **RED — remove the gate**, or leave the read without its `FOR UPDATE` → writer 2 commits the higher `id`
  first; a tick that lands between the two commits advances the open stream's cursor past writer 1's lower
  `id`, the connecting stream starts above it, and that post is **never delivered** to either: no counter
  moves and no client detects it.
- **Second RED — the missing row:** delete the gate's `plane_state` row and publish → the transaction
  throws and writes neither the message nor the state change beside it. Without the null check it
  publishes, with nothing holding the order.
- **Third RED — the gate taken early:** take it at the transaction's start instead of before the `INSERT`
  → a writer still working after it enqueued stops every other publisher for the length of its
  transaction. This is the RED for the writer-side rule that the gate and the `INSERT` are the last two
  statements before the `COMMIT`.
- **Fourth RED — a clock in the read:** add `created_at <= server_now - INTERVAL 2 SECOND` to the tick →
  a row committed before a tick is not delivered by it.

### AT-D2-26 the receipt publishes the message and holds nothing

**Property:** [§ 6.12](#612-the-coordination-store)'s ruling — a delivery leaves a digest and its
`coord.round`(s) on the feed, and no thread, post or membership anywhere.

- **GREEN:** one `issue_comment.created` yields exactly one `feed_outbox` row, `t = coord.round`, with
  `scope` and `install_id` from the binding; one `issues.opened` yields exactly one, the opening post;
  `issues.closed`, `issues.reopened`, `issues.labeled` and a `ping` yield none and count
  `coord_delivery_ignored.<event_type>` with no digest; after any of them the store's only new row is
  the digest. `GET /api/fleet/snapshot` and every other read surface are byte-identical before and after.
- **RED:** derive a `coord.thread` from the `opened` → a second row the feed table says is not
  published. **Second RED:** persist the post → a table the schema does not declare is written, which
  the migration test reds by name.

### AT-D2-27 the digest, the derivation and the feed rows commit together or not at all

**Property:** D1 § 18.8 step 9's *"steps 7 and 9 commit together"*, as a property of
`App\Feed\Outbox::transaction()` rather than of a call site.

- **GREEN:** a delivery whose derivation throws after the digest insert leaves **no** `coord_deliveries`
  row and no outbox row, and answers `500 server_error` with `detail: "internal"` (a store fault
  answers `503` with `store_contended` / `store_failed`); the same body re-posted
  afterwards derives and is `202`. A Redeliver of a committed delivery inside 14 days is `202` with
  `status: "duplicate"`, `coord_delivery_duplicate` moves and nothing else does; two byte-identical
  deliveries posted concurrently to one binding commit one row and one set of objects and **both answer
  `202`**; **a second unrevoked binding for a repository that already has one is refused at issue**, whatever
  its scope (r4 MINOR-2: two bindings on one repository would be two messages on the server and one bird
  on the client), and after the first is revoked the second is issued.
  **The concurrent pair (r1 F3):** two **distinct** comment deliveries on one thread, posted at the same
  instant → both `202`, two digest rows, two `coord.round` outbox rows, zero `503`s; and a forced
  `QueryException` on the **outbox insert** — the statement whose bindings are the serialized message —
  leaves `storage/logs` with no line containing a name from the fixture's `FROM:`/`TO:` lines, and the
  `StoreFault` it raises has no `previous`: the SQLSTATE, the driver code and the digest, nothing else.
- **RED (the pair):** replace the `ON DUPLICATE KEY UPDATE` insert with a plain insert behind the
  pre-check and post one delivery twice concurrently → one copy answers `503` on `1062` and is never
  retried by GitHub. **RED (the leak):** rethrow the outbox insert's `QueryException` as `StoreFault`'s
  `previous` → the log line carries the message's bindings, which is the leak the GREEN forbids; a plant
  on the digest insert cannot show it, because that statement's only binding is the digest. **RED (the
  key):** key `uq_binding` on `(repository, install_key, active_key)` as r3 had it → a repository is
  bound at both scopes, one body yields two messages, and the client draws one bird by arrival order.
- **RED:** commit the digest in its own transaction before the derivation → the failed delivery's
  Redeliver is absorbed as a duplicate and the post is lost forever, which is the exact shape step 9
  forbids. **Second RED:** purge `coord_deliveries` at 2 days and redeliver a 3-day-old delivery → the
  post is derived twice and the feed carries two `coord.round`s with one `post_ref`
  ([§ 6.7](#67-retention-and-purge)'s chain, broken on purpose).

### AT-D2-28 a fleet-scope message reaches every client, carrying no room

**Property:** [§ 8.3.3](#833-the-coordination-objects)'s `scope` and nullable `install_id`, end to end.

- **GREEN:** the spec holds **two** synthetic repositories, one per binding (one unrevoked binding per
  repository, card#12239 r4 MINOR-2); post one synthetic delivery from the spec's fleet repository to its
  `fleet`-scope binding and a **distinct** body from the spec's install repository to a `room`-scope
  binding for install `aimla`; open [§ 8.3](#83-the-websocket-delta-feed)'s stream with a session whose
  snapshot holds **no** install, read the two `coord.round` frames off it, and assert on the frames (not
  on the store): the first carries `scope: "fleet"`, `install_id: null` and `targets` equal to its `to`
  less the author (the fixture's `to` names seats; a `to: ["all"]` variant carries `targets: null`,
  r5); the second `scope: "install"`, `install_id: "aimla"` and its own `targets`. The two
  `feed_outbox` rows read `install_id` `NULL` and `aimla` respectively. A body naming the other
  binding's repository is D1 § 18.8 step 6's `403`, so the two deliveries cannot be one body.
- **RED:** have the receipt fill a fleet-scope row's `install_id` from the first row of `installs` when
  the binding has none → the frame carries a room and [§ 9](#9-read-side-authentication)'s per-install
  filter, when one exists, routes a fleet post to one room; the GREEN's `null` assertion is what catches
  it, and a GREEN written against the store rather than the frame would not.

### AT-D2-29 a binding holds at most two secrets

**Property:** [§ 6.12](#612-the-coordination-store)'s two-secret rule (r1 F16).

- **GREEN:** `coord-hook:issue --hook` on a binding with two unrevoked secrets is refused by name
  and writes nothing; after `coord-hook:revoke --secret` of one, it succeeds; verification accepts
  either unrevoked secret and refuses a revoked one with `401`.
- **RED:** drop the refusal → a third secret is issued and verification tries three HMACs per
  unauthenticated request.

### AT-D2-30 an out-of-date reporter is badged, a current one is not, and nothing is refused

**Property:** [§ 7.2](#72-this-planes-own-counters-and-badges)'s `update_required` and its four-answer
predicate (card#11818 part 2).

- **Build:** a live store, with `SchemaVersions::CURRENT_REPORTER_VERSION` read from the class under
  test; five seats. Three are fed one batch each whose envelope carries a lower `x.y.z`, the constant's
  own value, and a higher one — the lower or the higher being a version a **string comparison misorders**
  against the constant, whichever its digits allow (a higher `0.10.0` against `0.9.0`, a lower `0.9.0`
  against `0.10.0`); a fourth is provisioned and never fed; a fifth is fed a batch whose `reporter_version` is a
  string the grammar rejects (`"0.3.0-dev"`), which [D1 § 4.2](EVENT-SCHEMA.md#42-batch-envelope-fields)'s
  1…24-byte bound admits.
- **GREEN:** after the fold, the lower seat and the unparseable seat carry `update_required` in
  `badges`, and the delta that raised it on each names `badges` in `changed[]`; the equal, the higher
  and the never-fed seats do not carry it; every fed batch was `202` and no `batches_refused.*` row
  moved on any seat. Feed the lower seat one hook event in a batch at the constant's value → the badge
  is gone from its seat object on that event's recompute, before any sweep pass runs. Then the
  deploy case, by its mechanism rather than by rebinding a constant: with every seat quiet, write a
  lower `x.y.z` straight into the equal seat's `seat_state.reporter_version` (what a raised constant
  leaves behind is exactly a stored version that is now lower, with no batch to recompute on) and run
  **one** sweep pass → that seat is badged, no batch having arrived, and
  `badge_first_seen.update_required` on it is that pass's clock. `GET /api/ingest/health` with a
  valid seat token carries `current_reporter_version` equal to the constant.
  `Tests\Unit\Ingest\CurrentReporterVersionIsPinnedToTheArtifactTest` reads
  `fleet-reporter/fleet-reporter.js` from the repository tree, extracts its one `REPORTER_VERSION`
  line with the pattern `bin/reporter-version-guard.py` uses, and asserts it equals the constant.
- **RED — the comparison as a string:** compare the two versions with `strcmp` → a higher `0.10.0`
  against `0.9.0` reads as behind and is badged, and a lower `0.9.0` against `0.10.0` reads as ahead and is
  not; the misordered seat is what makes this RED reachable, so a fixture without one cannot see it. Against a
  constant whose components are all 0 or 1 (`1.0.0`, `1.1.0`) the two orders agree on every version, so no
  misordered seat exists and this plant changes no answer.
- **Second RED — the unreadable version read as current:** make the predicate answer *not outdated* for
  a value the grammar rejects → the fifth seat is unbadged, and a seat running a hand-built reporter
  looks current on the floor.
- **Third RED — the judgement frozen in the fold:** raise the badge in the fold's recompute only, never
  in the sweeper's → the deploy leg fails: the constant moves, no batch arrives, no pass re-judges, and
  the raised constant badges nobody until each seat next speaks — a silent seat never.
- **Fourth RED — the drifting constant:** bump `REPORTER_VERSION` in the artifact alone → the pin test
  reds, and `bin/reporter-version-guard.py` exits 1 naming `CURRENT_REPORTER_VERSION` (its selftest
  plants exactly this as `plant-bump-server-constant-stale`).

### AT-D2-31 a seat's character is allocated once, unique while it can be, and freed by retirement

*Built for card#12443 (designed 2026-10-26, revised through six design reviews, built 2026-10-27) —
[§ 6.13](#613-the-character-allocation--one-species-per-seat-allocated-at-creation-and-kept-for-life)'s
five rules, its preference order, its mutex, its lazy layout read and its two-pass migration, each a
property of this plane's own code. ⭐ **Built, card#13258:** the intern legs `plan-13258-intern-species.md`
§ 7 lists as T1–T5b — the exclusion filter in the unit test; the three arrival orders, the startup seed, the
rebuild and closed-history legs, the exhaustion order, the retired seat's interns, the room-less floor and a new
seat avoiding an open intern's species in `server/tests/Feature/Fleet/AnInternsCharacterIsAllocatedOnceTest.php`;
the one-pass backfill of every dispatch call in `TheInternSpeciesMigrationBackfillsEveryDispatchCallTest.php`; the
purge leg in `PurgeTest`; each seen red on its plant, none with a mutex leg, because the fold takes none ([§ 6.13](#613-the-character-allocation--one-species-per-seat-allocated-at-creation-and-kept-for-life)'s
card#13258 paragraph). **Three homes, split by what each needs from the store:**
`server/tests/Feature/Fleet/ASeatsCharacterIsAllocatedOnceTest.php` on `RefreshDatabase` carries the
rules, the floor, the unreadable-layout and the wire legs — they write a second install's seats, a
refused global `building_layout` row, `authored_revisions` and `global_counters`, which a rig that
cleans only its own install would leak into every later test and into this test's own exhaustion
arithmetic, and `RefreshDatabase`'s transaction discards every row those four legs write;
`server/tests/Feature/Fleet/TheCharacterMigrationKeepsEveryUniqueDrawTest.php`, **its own class in the
shape of `TheRoleMigrationKeepsEveryoneAnOperatorTest`, `TheCounterRiseMigrationKeepsEveryRowsLastRiseTest`
and `TheMigrationKeepsWhatWasAlreadyAuthoredTest`**, carries the migration leg — `RefreshDatabase`
has already applied the migration to an empty table, so the test runs it by hand (`down()`, the
fixtures, `up()`), and that is DDL, which implicitly commits on MariaDB, so the transaction cannot roll
its fixtures back: an explicit `tearDown()` deletes the `installs`, `seats` and `seat_state` rows the
leg committed, and `up()` re-seeds the mutex row `down()` dropped; and
`server/tests/Feature/Fleet/SeatCharacterAllocationLockOrderTest.php`, **its own class on the
real-commit rig `Tests\Feature\Fold\CommittedSeatTestCase`** in `SeatRetirementLockOrderTest`'s shape,
carries the two concurrency legs only, within the rig's single install — a probe connection that sees
committed rows and contends for real locks is what `RefreshDatabase` cannot give. The rig's `tearDown()`
resets `SeatTokens::$afterMutex` beside the seams it already resets. The pure function's legs are a unit
test over `CharacterAllocation::choose()` with no store.*

- **Build (`RefreshDatabase` half):** an empty store inside the test's transaction and the generator's
  list, read through `App\Characters\SpeciesList`. Issue
  tokens for `SPECIES_KEYS.length` seats across two installs, then one more; retire the seat holding the
  list's first species (`SPECIES_KEYS[0]`); issue another; re-issue a token to an existing seat. For the
  floor leg, save a layout composing the two installs onto one floor and repeat the over-full step. For the
  unreadable-layout leg, write a `building_layout` row the parser refuses (`"floors": {}`) and repeat
  both an under-full and an over-full issue.
- **Build (migration half):** the migration rolled back by hand (`down()`), then two `seats` fixtures
  written with their `installs` and `seat_state` rows, then `up()`: one fixture whose keys collide
  under `speciesOf` (two seats drawing one species, the later created second), and **the cascade
  fixture** — seat A and seat B drawing one species, and seat C, created after B, whose unique draw is
  the species B's preference order reaches first; plus one already-retired row. Every row the half
  commits is deleted in its `tearDown()`.
- **Build (committed-rig half):** the rig's store as `CommittedSeatTestCase` leaves it — its one
  install, holding the `<install>-pm` seat the rig provisions through the real issue command, every row
  of that install deleted in `tearDown()` and again in `setUp()` for a run that crashed before; nothing
  of any other install is touched or cleaned, which is why only these legs live here. Then
  [AT-D2-22](#at-d2-22-concurrent-ingest-cannot-strand-an-event-behind-the-cursor)'s **position
  pattern**, twice: one issue for a NEW seat of the rig's install run through a test seam placed right
  after the mutex lock (`SeatTokens::$afterMutex`, the shape of `SeatRetirement::$beforeRetire`), at
  which a PROBE connection — its session pinned to `innodb_lock_wait_timeout = 1`, as
  `FoldLockFirstTest` pins its gap connection's — *(presence)* runs `SELECT id FROM
  species_allocation_lock WHERE id = 1 FOR UPDATE NOWAIT`, and, in a second run, *(outcome)* **commits a
  live seat of the rig's install holding the issuing seat's own draw**, its `seat_id` chosen to sort
  into the issuing seat's `uq_seat` gap (`(install_ref, seat_id)` adjacent to it) — a test-only insert,
  since no application path inserts a seat without the mutex — and lets the issue proceed.
  **Precondition, asserted before the seam:** the issuing seat's own draw is free, and the live
  population of the store — the rig's `<install>-pm` seat counted — is below `SPECIES_KEYS.length`, so
  the leg is reading rule 1 and not rule 2 or 3. No second issue and no interleaving to schedule; the
  probe's one-second wait is what bounds a plant that makes it wait, and the statement-position
  assertion `recordFoldTransactions()` — private to `FoldLockFirstTest` today, **hoisted into
  `CommittedSeatTestCase` by this build** (Appendix B row 15) so both tests read one copy — is the
  third witness that the mutex statement came first. The outcome run is what tells *the mutex is held* from *the mutex is held
  FIRST*.
- **GREEN — rule 1:** the first `SPECIES_KEYS.length` seats hold all-distinct species, and each whose
  own draw (`SpeciesList::drawOf()`) was free at its creation holds exactly that draw; and
  while rule 1 answers, `Layouts::read()` is not called (a spy on the reader, or the unreadable row left
  in place with no refusal and no count).
- **GREEN — rules 2 and 3:** the next seat holds a species no live seat of its install holds (the
  layout is empty, so its floor is its install); with the two installs composed onto one floor, the next
  holds the species the fewest live seats on that floor hold, then the fewest fleet-wide, then the first
  in its preference order among those.
- **GREEN — the unreadable layout:** with the refused row stored, the under-full issue allocates under
  rule 1 with no count; the over-full issue allocates treating each install as its own floor,
  `character_floor_unread` reads one higher on `GET /api/fleet/health`, one log line names the refusal,
  and no issue is refused.
- **GREEN — rules 4 and 5:** re-issuing a token to an existing seat changes nothing in `seats.species`
  and bumps no `state_version`; after `SPECIES_KEYS[0]`'s holder is retired the next new seat may hold
  `SPECIES_KEYS[0]`, and under rule 1 with its preference order starting there does; `seats.species` on
  the retired row is unchanged.
- **GREEN — the wire:** the snapshot, the detail and `SeatDelta::WIRE_MEMBER` carry `character.species`
  for every live seat (`SeatObjectMatchesTheDocumentTest`'s delta-map leg, red on the member missing);
  `FleetReload::FEED_VERSION` and the stream envelope carry the bumped version; the console's agents
  page lists the species, labelled *today's draw* on a seat retired before the migration.
- **GREEN — concurrency, presence:** at the seam the probe's `FOR UPDATE NOWAIT` is **refused** (the
  lock-wait error, read by code), which is the statement that a second allocation would be waiting at
  its first statement; the probe's same statement after the commit succeeds, which is the control that
  the refusal was the lock and not the harness.
- **GREEN — concurrency, outcome:** with the probe's seat committed at the seam, the issuing seat is
  allocated **around** it — the next free species in its preference order, never its own draw — because
  the population was read after the mutex and so after the probe's commit. This is the leg that proves
  *first*: the read view of this store's REPEATABLE READ is opened by the transaction's first plain read
  ([§ 6.13](#613-the-character-allocation--one-species-per-seat-allocated-at-creation-and-kept-for-life)'s
  engine fact), so a population read that ran before the mutex would carry a snapshot the mutex cannot
  refresh, and the probe's seat would be invisible to it.
- **GREEN — the migration:** on the collision fixture the earlier-created seat keeps its hash species
  and the later one is re-allocated to the first free species in its preference order; **on the cascade
  fixture seat C keeps its own draw and seat B is allocated past it**; a retired fixture seat is written
  today's draw with `species_drawn_at` set, every live row and a seat issued afterwards with it `NULL`;
  `species` is `NOT NULL` afterwards; the console labels the marked row *today's draw* and the others
  not; the mutex table holds its one row; and the backfill's printed table names each seat that moved,
  with before and after.
- **GREEN — one source:** `SpeciesList::current()` equals what `node` imports from
  `resources/characters/creatures.js` (`SPECIES_KEYS` in order, `SPECIES_FIELD`), and `Draw::draw()`
  equals `node`'s `draw()` over every key of `tools/characters/roster.json` and the four `h` values
  FLOOR.md § 3.2 publishes.
- **RED — the mutex dropped:** take no lock on `species_allocation_lock` → at the seam the probe's
  `NOWAIT` read **succeeds**, and the leg names the statement that a second allocation would have run
  concurrently — the duplicate the rule exists to prevent, shown as the lock's absence rather than
  raced for.
- **Second RED — the mutex taken second, a CODE change with the seam left where it is:** move the
  population's plain read above the mutex lock → the presence leg still passes (the lock is held at the
  seam), and the **outcome leg reds on species**: the issuing seat is allocated its own draw, the one
  the probe's committed seat holds, because its snapshot predates the probe. Its sibling plant — the
  `uq_seat` lookup moved above the mutex — reds the outcome leg on species: the lookup is a plain read,
  so above the mutex it opens the read view, and the issuing seat is allocated the probe's species
  (measured on card#12461, which made the lookup a plain read; while it was a locking read, the probe's
  insert into the issuing seat's `uq_seat` gap could instead wait on its gap lock and time out at its
  pinned one second, `1205`). (The `1213` the review measured on
  MariaDB 11.8.6 under REPEATABLE READ in round 4 is the two-creations shape, which this one-issue
  harness does not form.) The leg reports whichever it meets by name, and the plant that moves the seam
  instead of the code is the one this RED deliberately is not.
- **Third RED — the floor read as the install:** resolve rule 2's population from the seat's install
  alone with the composed layout saved → the over-full seat takes a species its floor-mate holds.
- **Fourth RED — the layout read eagerly:** call `Layouts::read()` before rule 1 → with the refused row
  stored, the under-full issue is refused, and the leg names the refusal where an allocation was owed.
- **Fifth RED — the preference dropped:** take the first free species in list order instead of from the
  key's draw → a new seat whose own draw is free is not given it, so the rule-1 leg's *holds exactly its
  own draw* clause fails; and in the migration's second pass the displaced seat of the collision fixture
  lands on the list's first free entry instead of the first free entry past its draw, which the leg
  names — pass 1 is untouched by this plant, because reservation is by draw and not by preference,
  so no seat with a unique draw moves under it.
- **Sixth RED — one pass:** backfill in one pass, re-allocating each collision as it is met → on the
  cascade fixture seat C moves, and the leg names it as a seat with a unique draw that was moved.
- **Seventh RED — freed by a write:** make retirement null `seats.species` → the retired row's record
  loses the creature it wore, and the rule-5 leg's unchanged-row clause reds; the inverse plant — a
  retirement that does not free, by reading `seats` without the retirement filter — makes the
  post-retirement seat skip `SPECIES_KEYS[0]`.
- **Eighth RED — a second copy of the list:** declare the species list in PHP → the one-source leg is
  satisfied by nothing and reds the moment one list moves; its control appends a species to the
  generator alone and holds the leg red; and a 17-byte key in the generator's list is refused by the
  parse, naming the key, rather than truncated by the column. (A species removed while a row holds it is
  [§ 6.13](#613-the-character-allocation--one-species-per-seat-allocated-at-creation-and-kept-for-life)'s
  process rule, asserted by the removal's own migration and not by this suite, which cannot see the live
  store.)
- **Discriminating controls:** *(a)* the probe's `NOWAIT` read succeeds after the issue commits, so
  the presence leg's refusal is known to be the lock's, and the outcome run with the probe's seat
  committed BEFORE the issue starts allocates around it too, so the outcome leg is known able to say
  clean on a population it can see; *(b)* the migration leg over a fixture with no collision
  moves nobody, so *keeps its hash species* is a check that can fail.
- **Not mechanised:** that a floor's viewer finds two bodies distinguishable — [FLOOR.md § 10.4](FLOOR.md#104-the-art-direction-as-a-specification)'s
  review; and the on-floor duplicate a later layout composition can create, which is accepted by design
  ([§ 14](#14-open-questions-for-the-review-loop) item 18) and checked by nothing.
### AT-D2-32 an intern's activity is the reporter's word, and an open dispatch is working until it says otherwise

*Built for card#12451 (designed 2026-10-26, built 2026-10-28): [§ 6.5](#65-the-fold)'s projection,
[§ 8.2.1](#821-the-seat-state-object)'s member, [§ 4.8](#48-what-may-never-mint-a-state)'s row, driven by
`Tests\Feature\Fold\AnInternsActivityIsTheReportersWordTest` — each of the seven seats below one test there, on a
fresh store and the suite's default seat, every RED a plant seen to break its seat. Gated at
[Appendix B](#appendix-b--what-an-implementer-builds-from-this) row 16.*

- **Build:** a live store, the fold driven **one pass at a time** (round 1, M2); one seat fed a dispatch
  `tool.start` with its `subagent.spawn` and a child `tool.start` / `tool.end` pair under it
  (`parent_call_id` set) in one batch, **folded**; then `subagent.activity(idle)` for the dispatch in a
  second batch, **folded**; then `subagent.activity(working)` with a later `event_time` in a third,
  **folded**; a second seat fed the same dispatch and child pair and **no** activity event; a third fed the
  two activity events in the reverse arrival order across two batches, folded between them; a fourth fed an
  `idle` naming a `call_id` no row holds; a fifth fed the dispatch, the `idle` and the `working` **in one
  batch and one pass** (the net-result leg); a sixth fed a dispatch whose `tool.start` and `tool.end` ride
  one batch and one pass (the unseen leg); a seventh fed the dispatch, then `idle`, then — in a later pass — a
  `subagent.spawn` re-fill for the dispatch, its title arriving late ([§ 10](#10-worked-example-the-clear-trace-folded-end-to-end)
  E2's path) with a later `event_time`, then, in the pass after that, a `working` whose `event_time` is
  **between** the idle's and the spawn's. 
- **GREEN:** after the passes the first seat's `subagents[0].activity_state` is `working`; the pass that
  folded the `idle` produced one delta naming `subagents` in `changed[]` and patching the whole array with
  the element at `idle`, and the pass that folded the `working` one more at `working`; neither moved
  `activity_state`, `render_state`, `last_activity_*` or any badge of the seat, and no transition row was
  written for either. The second seat's element reads `working` with no activity event ever stored, three hours
  of server time after its child's last call. The
  third seat converges on `working`, the later `event_time` winning whatever the arrival order. The fourth
  seat's batch is `202`, the event is in `events`, no `calls` row was created, no seat-object member moved
  and no counter rose but the batch's own `accepted`. The fifth seat's one pass produced **two** deltas, the first with the element at `idle` and the second
  at `working`, in that order. The sixth seat's `subagents[]` carried the dispatch on one version and not
  on the next — a gain and a loss, two deltas — and the drill-down's timeline lists its call's `tool.start` and
  `tool.end`. The seventh
  seat's row ends open, `working`, with its title filled: the `working` was not refused by the spawn's
  later `applied_*` triple, and the spawn was not refused by the activity's.
  `GET /api/fleet/seats/{seat_id}`'s open-call list carries `activity_state` on every dispatch call,
  the capped array and the uncapped list agreeing element by element. `SeatObjectMatchesTheDocumentTest`
  passes with the row moved into the § 8.2.1 table, and `verify-fleet-state.py` re-prints the § 8.2.1 size
  table and the FLOOR G3 figures from the re-cut blocks.
- **RED — idle minted by the server:** derive the member from the child calls' `closed_at` against the
  sweep's clock → the second seat's element goes `idle` with no reporter word, and a seat behind on delivery
  shows idle interns that are working. Caught by: the second seat.
- **Second RED — the seat goes quiet with its interns:** let the `idle` event feed rule 4 or clear
  `open_turn` → the first seat's `activity_state` leaves `working` while a dispatch call is open. Caught by:
  the first seat.
- **Third RED — last-arrival wins:** project without the LWW guard → the third seat ends `idle`. Caught by:
  the third seat.
- **Fourth RED — the orphan creates a row:** upsert a `calls` row for the unknown `call_id` → the fourth
  seat gains a dispatch nobody opened, and an intern with no spawn, no start and no title appears on the
  floor. Caught by: the fourth seat.
- **Fifth RED — the null default:** make the column nullable and leave it unset at open → the second seat's
  element is `null`, which the floor has no render for (`FLOOR.md` § 5.6). Caught by: the second seat.
- **Sixth RED — one comparator for two facts:** guard the activity projection on the row's `applied_*`
  triple → the seventh seat's `working` is refused as older than the spawn, and the row ends `idle`.
  Caught by: the seventh seat.
- **Seventh RED — once per window:** version after the pass, over every event it projected (the
  pseudocode's shape, which round 1 took for the rule) → the fifth seat's pass yields one delta at
  `working`, the floor never fades for an `idle` the reporter did report, and the sixth seat's dispatch
  is carried by no version, so no intern walks for it. Caught by: the fifth and sixth seats.
### AT-D2-33 the to-do tier is set and ended by its events, and rebuilt equal

*Built for card#12447 (Appendix B row 17): `Tests\Feature\Fold\TheTodoTierIsSetAndEndedByItsEventsTest`, each RED a plant in the code under test, seen to fail.*

**Property:** [§ 4.9](#49-the-task-title-merge-and-what-is-not-specified-here)'s tier 4 — its
precedence, its one home on the seat, its reporter-owned life and its reproducibility.

- **Build:** a seat with a live tier-3 title (an open dispatch call); fold a `todo.progress` with
  `title: "Measuring the room"`; then one with `title: null`; then one with a title, followed by the
  session's `session.end` with `end_reason: other` and **no** `todo.progress` beside it; then a
  `todo.progress` with `title: null, tool_name: "SessionEnd"`; separately, a session the flusher closed
  with `session.end(inferred_silence)` followed by the reporter's boundary `todo.progress` carrying
  **that session's `session_id`**; separately, a seat with a title whose sessions offline quiescence
  closes; separately, a seat with a fresh `seat_board_task` row inside the
  bound **and** a tier-4 title, then the row aged past the bound; separately, a seat with a tier-4 title
  whose last batch's `reporter_version` is `0.3.0`.
- **GREEN:** after the first event `task.source = todo`, `task.title` the to-do, `task.ref = null`,
  `task.as_of` the event's `received_at`, `task.degraded = false`, and a `seat.delta` carrying `task`;
  after the null the seat is back on `telemetry`, `task.degraded` still false; after the `session.end`
  **the to-do still answers** — this plane clears nothing on a close — and after the reporter's own
  `null` it does not; the boundary event under the silence-closed session's id leaves that session
  **closed**, `sessions.reopened` and `session_reopened` unmoved; under quiescence `todo_title` stands unchanged while `render_state` is
  `offline`, and no desk draws it (FLOOR.md § 5.1 rule 3 owns that half); on the board-titled seat tier 1
  wins and the to-do is nowhere in the rendered object, and once the board row ages out the to-do
  answers with `task.degraded = true`; the `0.3.0` seat answers `telemetry` while its `todo_title` stands
  in the store, and answers `todo` the moment a `0.5.0` batch lands; `mezzanine:rebuild` over every fixture above reproduces
  `todo_*` and `task_*` byte-identical to the fold's, with no exclusion added to
  [AT-D2-10](#at-d2-10-rebuild-equals-fold).
- **RED, each seen to fail:** give tier 4 a 30-minute clock — the title drops mid-step with
  `task.degraded` true; clear the slot in the `session.end` projection or at quiescence — a second
  writer of one fact, and the reporter's `resume` re-emit then finds a slot it did not clear;
  **resolve `ensureSession()` in the to-do projection** — the `inferred_silence` boundary's own event
  reopens the session it reports the end of, and `session_reopened` climbs on every silence close; let
  `reset()` skip the three columns — a rebuilt seat carries a title the replay never re-derived; set
  `task_degraded` on the tier-4 branch without reading whether tier 1 dropped — a to-do seat with no
  board ever reads degraded; read tier 4 without the version gate — a downgraded seat's last title stands
  for good.
- **Control:** the same fixture with no `todo.progress` at all must answer `telemetry` throughout,
  so the assertion is known to be able to see the tier not answer.

### AT-D2-34 the to-do group converges out of order and under a skewed seat clock

*Built for card#12447 (Appendix B row 17): `Tests\Feature\Fold\TheTodoGroupConvergesOutOfOrderTest`, each RED a plant in the code under test, seen to fail.*

**Property:** the `todo` field group is guarded on `todo_event_time` ([§ 6.5](#65-the-fold)), so
delivery order and the server clock decide nothing about which title stands.

- **Build:** two `todo.progress` for one session, A stamped `event_time` 14:00:00 and B 14:00:05,
  delivered B then A in separate batches; then the same pair from a seat whose clock runs **10 minutes
  behind** the server, so both carry `received_at` later than either `event_time` and A's
  `received_at` is later than B's.
- **GREEN:** after both orders the seat holds B's title with `todo_event_time` 14:00:05, and the
  rendered `task.title` equals in-order delivery's; under the skewed clock B still stands and
  `task.as_of` is B's `received_at`; the `clock_skew` badge appears as AT-11 says and nothing else
  changes.
- **RED, each seen to fail:** fold two `todo.progress` for one seat with **equal** `event_time` — a
  `null` for X then a title for Y, the shape a reporter emitting per record inside one flusher section
  would send — and the second is refused as not newer, leaving the slot `NULL` while the agent works Y:
  the guard is doing its job, and the RED is what makes [D1 § 6.14](EVENT-SCHEMA.md#614-reporterheartbeat)'s
  one-emission-per-section rule a rule rather than a preference; guard the group on `todo_as_of` — under
  the skew the newer title B is refused as older whenever A's receipt is later; guard on the row's `applied_*` triple instead of the
  group's own column — B then loses to any later-received event of another kind on the same seat.
- **Control:** the in-order pair A then B produces the same row as the out-of-order pair, so the
  assertion is known to be comparing against the order it claims to converge on.

### AT-D2-35 the step is the main agent's latest command since the newest prompt, and its read is bounded

*Built for card#15488 (Appendix B row 19): `Tests\Feature\Fold\TheStepTest`, each RED a plant in the code under test, seen to fail.*

**Property:** [§ 4.11](#411-the-step--what-the-main-agents-latest-command-is)'s three conditions, who writes the
pointer, and what the read costs.

- **Build:** prompts, commands, dispatches, helpers' calls and session ends delivered in their ordinary orders:
  one terminal; two terminals; a session resumed after an exit; a seat that crosses `offline` and returns; a
  silence close followed by a command. Then a seat with 5,000 calls and 150 sessions older than its newest
  prompt, and no eligible call since it.
- **GREEN:** the step outlives its call and its turn, with `open` and `turn_open` each false in turn; a prompt in
  any session and the end of the step's own session leave `null`; a dispatch and a helper's call leave the step
  as it was, and a call whose `agent_scope` is null becomes it; a resume leaves `null`, and the resumed session's command is the step with
  `turn_open` true, as the seat's `open_turn` is; the offline seat keeps its step, closed, and its next command
  is the step with `turn_open` true; one sweeper
  pass fills a null pointer with no new event; a rebuild names the same call; `asked` is true only for an
  unresolved request naming the call. On the long history the statement the recompute ran is planned on
  `ix_step` with both columns bounding the range and no filesort, and reads fewer than ten index entries.
- **RED, each seen to fail:** the scope test written `<> 'subagent'` (the null-scope call is dropped); the scope or
  the dispatch condition removed; condition 3 written `ended_at IS NULL` alone (the offline seat's step is lost), without its `started_at` test (the exited run's step returns with the resume) or
  removed; condition 2 bound on the step's own session (the other terminal's prompt clears nothing); only open
  calls selected; the pointer left to the fold alone (the sweeper pass fills nothing); the request matched on the
  seat instead of the call, or without its resolution. For the read: the prompt written as an inline subquery —
  the plan still names `ix_step` and shows no filesort, and only the key length and the entries read give it away.
- **Control:** each null above is asserted after a non-null step on the same seat.

### AT-D2-36 a helper is on the floor for as long as it is heard from

*Built for card#16106: `Tests\Feature\Sweep\AHelperStaysForAsLongAsItIsHeardFromTest`; each RED a plant in
`Projector`, seen to fail.*

**Property:** a dispatch call's ceiling is 60 minutes after the last command its helper started
([§ 4.6](#46-every-open-fact-has-a-ceiling), [§ 6.5](#65-the-fold)), live and rebuilt.

- **Build:** an agent that sends a heartbeat every minute, the sweeper run every minute, and a helper that starts a
  command every ten minutes, each `tool.start` naming the dispatch as `parent_call_id`. Six helpers: one that works
  three hours after its agent's turn ended, and stops (once with `match: agent_id`, once with `sole_open`); one that
  works 30 minutes, then sends one `subagent.activity` `idle` and nothing more; one silent for 61 minutes with no
  sweep run, that then starts a command; one that stopped, with a command folded after the stop; one carried across a
  `/clear`, working under the new session; one that stopped and was revived under a new call.
- **GREEN:** the working helper's call is open at every minute, `subagents_open` is 1, the seat is `working`,
  `orphan_timeout_closes` is 0, and its stop closes it `completed`. The silent one's `orphan_due_at` is exactly 60
  minutes after its last command's receipt; the call is open one minute before that and closed `orphan_timeout` at it.
  A command received after the ceiling and before any sweep renews the call, and no `helper_returns` row is written. One
  folded after the stop leaves the ceiling and the close as they were. The carried and the revived helper stay for two hours.
- **RED, each seen to fail:** no renewal (the working, carried and revived helpers leave); the renewal without its
  open-call condition (the stopped call's ceiling moves); a renewal that asks whether the ceiling has passed (the late
  command renews nothing); renewed on `subagent.activity` as well, or
  by a longer figure (the silent helper's ceiling is late); scoped by the command's session (the carried helper
  leaves).
- **Control:** AT-D2-16's dispatch, which starts nothing, still closes at 60 minutes.

### AT-D2-37 a helper the server let go comes back at its next command

*Built for card#16148: `Tests\Feature\Sweep\AHelperTheServerLetGoComesBackTest`, `Tests\Feature\Stats\StatsCollectionTest`
for the figures, and `Tests\Feature\Sweep\PurgeTest` for the record's retention; each RED a plant, seen to fail.*

**Property:** a command undoes a close the server made on a guess and none the seat made ([§ 6.5](#65-the-fold)); a rebuild
leaves the same row and the same absences ([§ 6.6](#66-rebuild-from-the-log)); and the stats count the helper for the time
the floor had it, by every path (`plan-16028-stats.md` § 5.2).

- **Build:** a helper silent for 61 minutes on an agent that reports, that then works three hours and stops; one whose
  agent sends nothing for 16 minutes, that then starts a command inside the old ceiling; one whose command and stop arrive
  together after such a gap; four closed by the seat (its stop, a turn-end reap, a reporter-restart reap over a sweeper's
  close, a `logout`), each then named by a command; one brought back by a backlog that also holds the session's
  `inferred_silence` end, and the same with a `logout`; one silent for 95 minutes with an `inferred_silence` end at 90; one
  reported `idle` before it was dropped, that sends `working` and a command; one whose command was received before the
  quiescence and folded after it; one that starts a command every ten minutes for 200 minutes with the sweeper running and the
  fold stopped, the backlog then folded an event at a time with a sweep after each; the same for one that stopped two hours before the
  fold resumed.
- **GREEN:** the helper is in `subagents[]` from its next command, in one delta, under the same `call_id` and `opened_*`, with
  a ceiling 60 minutes after that command's receipt, and one `helper_returns` row from when the floor dropped it to the
  fold's clock. The one that had finished is seen and gone in two deltas. The seat's four closes stand and record nothing.
  The `inferred_silence` end leaves the helper open and closes the session's ordinary call; the `logout` closes both. The
  idle one reads `working`. The one in the backlog is back at its first command folded within an hour of its receipt, not before, and stays, with one
  `helper_returns` row; the one that had stopped is never shown again and records nothing. `mezzanine:rebuild` leaves each helper's row and its absences equal. The scheduled runs, a
  repair, a rebuild with a repair and a first fill count one figure, the time on the floor.
- **RED, each seen to fail:** no reopen; one column of the close left standing; only `server_orphan` a guess; `left_at` taken
  from the ceiling for both closes; any closed call reopened; `server_session_close` a guess; an `inferred_silence` end that
  closes a helper (the backlog's and the rebuild's helpers leave); the reopen marked on the row; `helper_returns` deleted by
  the rebuild, not read by the stats, or purged ahead of them; the quiescence bound asked from the open; `returned_at` taken
  from the command's receipt; a closed call's activity report dropped; a command that brings its helper back whatever its age.
- **Control:** AT-D2-36's command after a stop, and AT-D2-16's closes, which write no event.

### AT-D2-38 a helper stays while its desk waits for a person

*Built for card#16149: `Tests\Feature\Sweep\AHelperStaysWhileItsDeskWaitsTest`, and `Tests\Feature\Stats\StatsCollectionTest` for
the figures; each RED a plant, seen to fail.*

**Property:** while a seat has a request open the sweeper keeps each of its helpers that was launched, or started a command, since the
seat's last wait ended ([§ 4.6](#46-every-open-fact-has-a-ceiling)); the first resolution of the request gives it 60 minutes from its receipt
([§ 6.5](#65-the-fold)); and a rebuild leaves the same ceiling ([§ 6.6](#66-rebuild-from-the-log)).

- **Build:** an agent that sends a heartbeat every minute, the sweeper run every minute, and requests that open six seconds after
  the command they are about. One helper that waits six hours, answered, and the same beside one that stops and one that is silent; a second
  seat with a silent helper and no request; each end a wait can have, and the reporter's later relabel of the server's two; a wait during
  which the seat is out of contact for 16 minutes, and one in which it is late by nine; two terminals whose requests overlap, the later
  answered first. For the sign of life: a helper that died on Friday beside a session that starts on Monday and asks, answered at once and
  left waiting; a helper that asks twice, on a seat whose clock runs 20 minutes ahead; one launched between two waits; one silent across two waits
  that then starts a command; a dead one beside a live one; one whose command starts during another helper's wait and is still running at its
  end, in four timings; the same one dead, across three waits. A rebuild after a long wait and work, after one its terminal ended, after one
  that outlasted its helper, after a wait that began past a helper's ceiling, and where a silent session's end closed the command. A waiting
  seat whose heartbeats turn to `enabled: false`, and a rebuild of it.
- **GREEN:** the waiting helper's call is open at every minute with `subagents_open` 1 and the seat `blocked`, and no `helper_returns` row is
  written. After each end the ceiling is that event's receipt plus 60 minutes to the millisecond, a relabel does not move it, and the silent
  helper leaves at it. The helper's own pending command closes at 15 minutes, the other seat's helper at 60, and the one that stopped at its stop.
  A helper closed `server_offline` during the wait keeps its ceiling. Friday's helper leaves at Monday 10:00 in both cases. The helper that asks
  twice, the one launched between, and the one with a command across the end are kept; the one silent across two waits leaves an hour after the
  first and is kept from its next command; the dead one is kept through one wait, or two when its last command began in the first. Each rebuilt row
  equals the live one. The helper of the seat whose reporting is off leaves at its hour, with the request open, live and at the pass after the rebuild.
  The scheduled runs, a repair, a rebuild with a repair and a first fill count one figure, the time on the floor.
- **RED, each seen to fail:** no hold; a hold with no request open, on another seat's, on a live link only, on commands too, or on the
  request's own `call_id`; a hold that skips the row without moving its ceiling; no renewal at the wait's end, at the reporter's resolution only, or at a relabel too; the last wait read
  after the resolution is written, or taken from the newest resolution whatever else is open, or null read as *nobody*; the renewal of open calls
  only, of calls closed on a guess, or of a ceiling already past; the sign of life left out of the hold, or of the renewal; read from the launch only, from commands only, or on the
  server's clock; without part 3, without its bound on when the command started, with a guessed close or a session's close read as a finish, or with an open
  command not counted; the seat's `enabled` flag not read.
- **Control:** AT-D2-36's silent helper and AT-D2-16's dispatch, on a seat that waits for nobody, still close at 60 minutes.

### AT-D2-39 a waiting desk's helper comes back when its seat does

*Built for card#16149: `Tests\Feature\Sweep\AHelperComesBackWithItsWaitingDeskTest`, and `Tests\Feature\Stats\StatsCollectionTest`
for the figures; each RED a plant, seen to fail.*

**Property:** the first heartbeat of a seat that was out of contact, and is back with a request still open, reopens the helpers
quiescence closed during that wait, each with a sign of life since the seat's last wait, and no others ([§ 6.5](#65-the-fold)).

- **Build:** a helper that asks at 12:06 beside a seat silent from 12:10 to 12:40, the heartbeat folded seven seconds after it is received.
  Then, each behind that heartbeat and followed by another: the helper's stop with the request still open; the answer and the stop; a
  restarted reporter's reap. The same outage with no request; one that ended before the request opened; one the seat is back from with
  `enabled: false`. AT-D2-38's Friday helper beside a helper of Monday's session, both lost at 09:51; its helper whose command ran past the
  last wait's end. On a seat that stays in contact, the fold stopped while a helper works and then asks, its call closed at the ceiling before the
  fold resumes: with the request open, received before that close and after it, and with it answered half an hour before. A helper silent for an hour
  when another's wait begins. A seat out of contact whose heartbeats are all over an hour old when they are folded.
- **GREEN:** the helper is open under the same `call_id` with a ceiling 60 minutes after the heartbeat's receipt to the millisecond, in one delta,
  with one `helper_returns` row from the sweep's close to the fold's clock, and the seat is `blocked`. Closed by its stop or by the reap it stays
  closed, with one `helper_returns` row. With no request, a request opened since, or `enabled: false`, nobody is back. Monday's helper is back and
  Friday's is not; the one with the command across the end is. The helper that asked while the fold was stopped is back when the fold is, with one row, and stays for
  the wait, or for an hour from its answer, and a rebuild after the answer leaves the same row. The silent one stays away, and the old heartbeats bring nobody back. The scheduled runs, a repair, a rebuild with a repair and a first fill count one
  figure, the time on the floor.
- **RED, each seen to fail:** no return; no return of a call closed at its ceiling, a return of one whose hour was up when the wait began, or its
  hour read from the row's ceiling alone; a return by a heartbeat whatever its age; a ceiling from the fold's clock; a return with no request open, of a call closed before the request, or of a
  call the seat closed; the sign of life left out, read without its bound on when the command started, or without part 3; the seat's
  `enabled` flag not read, or read by the sweeper alone.
- **Control:** AT-D2-37's helper, whose agent waits for nobody, is not back at a heartbeat.

---

## 12. Every number, and where it comes from

One table, so a reviewer can audit the arithmetic without reading the prose and a future change can find
every number that moves with it.

**Cited** = D1's or the policy's number, used unchanged and not re-derived here. **Derived** = computed
from another number in this table or in D1. **Chosen** = a judgement call, with its reasoning and what
would re-derive it. **Measured** = produced by serializing or counting a worked artefact in this
document.

| Value | Number | Basis | Where |
|---|---|---|---|
| `coord_deliveries` retention | 14 days | **Derived** — the event retention, reused so the purge pass has one history retention; its floor is the row below | [§ 6.7](#67-retention-and-purge) |
| GitHub redelivery reach | 3 days | **Cited** — the vendor's documentation (DOCS-CITED, `docs/design/COORD-STORE.md § 2.3`); the floor under the digest retention | [§ 6.7](#67-retention-and-purge) |
| GitHub delivery response bound | 10 s | **Cited** — the vendor's documentation (DOCS-CITED); bounds the receipt write | [§ 2.2](#22-fail-posture-per-path) |
| Seat `stale` threshold | 300 s | **Cited** — D1 § 9.1 | [§ 4.5](#45-link-states) |
| Seat `offline` threshold | 900 s | **Cited** — D1 § 9.1 | [§ 4.5](#45-link-states) |
| `catching_up` threshold | `oldest_unsent_age_s > 300` | **Cited** — D1 § 9.1 states the obligation and the number | [§ 4.5](#45-link-states) |
| Orphan timeout, ordinary call | 15 min | **Cited** — D1 § 12.5; measured here from `received_at`, [§ 4.7](#47-which-clock-each-ceiling-is-measured-from) | [§ 4.6](#46-every-open-fact-has-a-ceiling) |
| Orphan timeout, dispatch call | 60 min of silence, held an hour at a time while the seat waits for a person for a helper with a sign of life since the seat's last wait ([§ 4.6](#46-every-open-fact-has-a-ceiling) says what counts), and counted again from the wait's end | **Cited** — D1 § 12.5. The renewal is **Derived** — `plan-16106-helper-ceiling.md` § 4.3's measurement of how long a live helper goes without starting a command | [§ 4.6](#46-every-open-fact-has-a-ceiling) |
| `attention_long_wait` threshold | 60 min | **Chosen** — the figure of the attention ceiling card#9527 removed, so the counter reads as how often that ceiling would have cleared a wait that was real. Visibility only: nothing resolves at it, and there is no attention ceiling | [§ 4.4](#44-activity-states-every-entry-and-exit-edge), [§ 7.2](#72-this-planes-own-counters-and-badges) |
| Session `inferred_silence` | 90 min | **Cited** — D1 § 6.2; consumed, never re-implemented (the flusher emits it) | [§ 4.6.1](#461-the-turn-has-no-timer-of-its-own) |
| Clock-skew badge | ±120 s | **Cited** — D1 § 10.1 | [§ 7.1](#71-d1s-server-side-counters--where-they-live) |
| Counter-derived badge window | 24 h | **Cited** — D1 § 9.3's window, from the operator's ruling of 2026-09-14 on card#9491 (`Badges::COUNTER_WINDOW_MS`) | [§ 7.2](#72-this-planes-own-counters-and-badges) |
| Dedup window | 10 days | **Cited** — `D2-MUST` #3; the floor under event retention | [§ 6.7](#67-retention-and-purge) |
| Spool residency (the chain's lower bound) | 8 days | **Cited** — D1 § 11.3 | [§ 6.7](#67-retention-and-purge) |
| **Event retention** | **14 days** | **Derived** — the 10-day dedup floor plus a 4-day margin, the margin being the hourly purge job's failure budget: it can be dead four days before the guarantee is at risk, and a four-day outage of an hourly job is ~96 missed runs | [§ 6.7](#67-retention-and-purge) |
| Projection and transition retention | 14 days | **Derived** — same number, one home: a closed fact must not outlive, or predecease, the log it was derived from, or a rebuild answers differently from the live fold | [§ 6.7](#67-retention-and-purge) |
| Sweep cadence | 15 s | **Derived** — 5 % of the tightest deadline any time-derived transition has (the 300 s `stale` threshold), at 5,760 passes/day of two indexed range scans | [§ 2.1](#21-processes) |
| `fold_lag` badge | 60 s | **Derived** — one heartbeat interval (D1 § 9.1): a seat a whole heartbeat behind in derivation has certainly missed an input, so the badge cannot fire on a healthy pass. Healthy value is under ~1 s | [§ 2.3](#23-a-frozen-fold-is-the-dangerous-degradation) |
| `fleet.fold = stalled` | 300 s | **Derived** — the `stale` threshold reused, so transport silence and derivation silence become visible at the same age and are comparable in one unit | [§ 2.3](#23-a-frozen-fold-is-the-dangerous-degradation) |
| Authored document size bound | **512 KiB** | **Chosen** — the console's write bound on one Tiled document (`App\Floor\FloorMap::MAX_BYTES`, card#9085), carried into this contract because the read surface serves what the console accepted. A CSV-encoded 1,200-tile layer is ~6 KB, so a room of a dozen layers is under a tenth of it, and the bound exists so a pasted document that is not a map fails on size before it fails on shape. Sixty-four times the 8 KiB feed message bound, which is the arithmetic behind the document never riding a message | [§ 8.7](#87-the-building-surface--the-layout-the-room-maps-and-the-message-that-says-one-changed) |
| Fold batch size | 500 events | **Derived** — ~2.5 D1 batches (200-event cap); ~70 min of one seat's ceiling traffic, so it binds only during a drain. The transaction's hold on its seat's lock is bounded by the fold window budget, not by this size | [§ 6.5](#65-the-fold) |
| Fold claim size | 8 seats | **Chosen** — small enough that a second worker partitions cleanly under `SKIP LOCKED`, large enough that a four-seat fleet is one claim | [§ 6.5](#65-the-fold) |
| Purge batch / budget | 5,000 rows / 60 s | **Chosen** — bounded DELETEs keep the transaction and the binlog small; the wall-clock budget makes a purge that cannot keep up fall behind *visibly* (`purge_backlog_rows`) instead of holding a long transaction | [§ 6.7](#67-retention-and-purge) |
| Stats cadence and bucket | 5 min | **Chosen** — the finest step the product owner asked for (card#16028); one run in five minutes keeps the newest bucket under ten minutes old | [§ 2.1](#21-processes) |
| `fleet.stats = stalled` | 15 min | **Derived** — three stats cadences, so one skipped run is not a fault | [§ 8.2.4](#824-the-fleet-health-object) |
| Stats detail retention | 90 days | **Chosen** — the operator's ruling of 2026-12-29; the hourly rows are kept for good | [§ 6.7](#67-retention-and-purge) |
| Purge hold behind the stats position | 60 min | **Derived** — the dispatch orphan ceiling, which is above the 45 minutes by which the `offline_quiesce` of a helper still counted in a stretch can precede it. The hold of a waiting seat's helper writes a ceiling at most an hour ahead, and the end of a wait does not move one the server let go | [§ 6.7](#67-retention-and-purge) |
| `events` table-size alarm | 20 GB | **Derived** — ~2.9× the 50-seat 14-day figure below, so it can only fire on a fleet far larger than planned or a long-dead purge | [§ 6.7](#67-retention-and-purge) |
| `events` row cost | **~756 B** | **Derived** — 479 B clustered (449 B of columns + ~30 B header) × 1.05, plus 153 B of the `uq_dedup`, `ix_seat_seq`, `ix_seat_recv` and `ix_fold` index entries × 1.5 for fill and overhead, plus ~24 B measured for `ix_purge` | [§ 6.8](#68-sizing) |
| Render-state changes per seat-day | **~1,400** | **Derived** — ~1,200 turn boundaries (each `turn.start` enters `working`, each `turn.end` leaves it) + ~200 attention edges + a handful of staleness and ceiling transitions. **Not** the 13,916 delta rate: a transition row is written only on a `render_state` change and the two are different populations ([§ 6.5](#65-the-fold)) | [§ 6.8](#68-sizing) |
| Store per seat-day | **~16.1 MB** | **Derived** — 13.9 MB of `events` (18,356 × 756 B) + 2.2 MB of projections (calls 3,000 × 300 B, transitions 1,400 × 160 B, other 1,740 × 200 B, × 1.4, plus `ix_purge` measured at 24 B a transition and at most 29 B on the 1,740, and `ix_step` at 36 B a call) | [§ 6.8](#68-sizing) |
| Store per seat, 14 days | **~225 MB** | **Derived** — × 14 | [§ 6.8](#68-sizing) |
| Store, 4 / 12 / 50 seats | **0.90 / 2.7 / 11.3 GB** | **Derived** — × seat count. Inherits D1's volume *estimate*; re-derived from the first week of live data | [§ 6.8](#68-sizing) |
| Seat-state object | **2,381 B** typical, **6,996 B** worst | **Measured** — the [§ 8.2.2](#822-worked-snapshot) snapshot's seat object and the `patch` of [§ 8.3.2](#832-worked-worst-case-delta), each serialized with no insignificant whitespace. Both artefacts are published in this document precisely so the figures are reproducible, and `tools/design/verify-fleet-state.py` re-derives them | [§ 8.2.1](#821-the-seat-state-object) |
| Fleet snapshot | **9.9 KB** (4 seats) … **119 KB** (50 seats) | **Measured** — 362 B envelope + n × the above | [§ 8.2.1](#821-the-seat-state-object) |
| Snapshot pagination trigger | 200 seats (~477 KB) | **Derived** — stated as the trigger, deliberately not built for a four-seat fleet | [§ 8.2.1](#821-the-seat-state-object) |
| Delta message | **323 B** typical, **7,789 B** worst | **Measured** — [§ 8.3.1](#831-worked-delta) and [§ 8.3.2](#832-worked-worst-case-delta) serialized | [§ 8.3](#83-the-websocket-delta-feed) |
| Feed traffic per connected client | **~2.5 KiB/s** at 50 seats | **Derived** — 8.05 msg/s × the measured 323 B typical delta = 2,600 B/s | [§ 8.3](#83-the-websocket-delta-feed) |
| Worst-case integer magnitude | 2⁵³−1 (16 digits) | **Chosen** — the JS-safe ceiling D1 § 6.0 admits, used for every integer whose own bound is open, so the worst-case object cannot be falsified by a fleet that outlives its estimates | [§ 8.2.1](#821-the-seat-state-object) |
| Feed message bound | 8 KiB | **Chosen** — 1.05× the measured worst case, so a conforming message cannot breach it and a future field addition that would break a test rather than a client. SSE imposes no per-message maximum of its own, and `feed_outbox.message` carries the same figure as a `CHECK` (card#9287) | [§ 8.3](#83-the-websocket-delta-feed) |
| `subagents` array cap | 8, with `subagents_open` carrying the truth | **Chosen** — D1's index cap admits 64 open calls and a side table rendering 64 interns is a list. The cap is what holds the worst-case object inside the message bound | [§ 8.2.1](#821-the-seat-state-object) |
| Stream tick | 250 ms | **Derived** — below the ~300 ms at which a human notices added latency, which is D1's own basis for its hook budget and the same order as the status-line debounce D1 records; bounds a stream's delivery at 4 batches/s, and merges nothing (card#9287) | [§ 8.3](#83-the-websocket-delta-feed) |
| Delta volume | **13,916/seat/day = 0.161 msg/s/seat**; 8.1 msg/s at 50 seats | **Derived** — from D1 § 6.0's kind-table ranges, every kind but the heartbeat: 6,000 tool + 1,200 turn + 1,440 context + 120 subagent + 80 session + 100 attention + 40 compaction + 4,936 subagent activity flips, which is D1's own 18,356 ceiling less its 1,440 heartbeats and the 3,000 duplicate `working`s its `subagent.activity` row bounds, which emit no delta (card#12451). Ordinary heartbeats are excluded and that exclusion is a design rule, not an omission; the edge-triggered deltas that are not events at all — [§ 6.5](#65-the-fold)'s heartbeat exceptions and the sweeper's own transitions — are single digits a seat-day and this event count does not carry them | [§ 8.3](#83-the-websocket-delta-feed) |
| Feed heartbeat | 15 s, dead at 45 s | **Derived** — the same assert-and-alarm shape as D1's 60 s/300 s heartbeat pair, scaled to a channel whose round trip is milliseconds; 3× is the same multiple D1's flusher-lock staleness uses against its own cadence | [§ 8.3](#83-the-websocket-delta-feed) |
| Stream stall bound | 45 s | **Derived** — the feed's own dead-feed figure (the heartbeat row above) applied server-side: the handler gives up on a client that has not drained a tick for as long as a client gives up on a server that has sent nothing (card#9287; the earlier 256-message / 512 KiB queue bound had no referent under SSE) | [§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq) |
| `feed_outbox` retention | 60 s | **Derived** — the stall bound plus one heartbeat interval, so a stream inside its bound finds every row it may still deliver | [§ 6.7](#67-retention-and-purge) |
| Stream session re-check | 15 s | **Derived** — the heartbeat tick, reused so the stream has one clock; a per-message check would be a session read per delta for a property that moves once a day. ⚠ **This is the INTERVAL and not the enforcement bound**, and reading it as one is how the bound stood on the record ~4× short: the check fires on a loop pass, and a pass is bounded by the stall bound above rather than by the tick, so the bound is this interval plus that one — [§ 9](#9-read-side-authentication) states it and owns it | [§ 9](#9-read-side-authentication) |
| `feed_outbox` row cost | **~400 B** | **Derived** — the measured 323 B typical delta ([§ 8.3.1](#831-worked-delta)) carried whole in `message`, plus the row's own `id`, `created_at`, `t` and `install_id` columns and InnoDB's per-row overhead | [§ 6.7](#67-retention-and-purge), [§ 6.8](#68-sizing) |
| `feed_outbox` lingering size | **~11.6 MB** | **Derived** — one hour of ceiling traffic between hourly purge passes: 13,916 × 50 ÷ 24 = 28,992 rows (plus 240 heartbeat rows, immaterial) × ~400 B | [§ 6.8](#68-sizing) |
| `fleet.sweep = stalled` | 60 s | **Derived** — four sweep passes at the 15 s cadence: one missed pass is a hiccup, four is a dead daemon, and the fleet object needs a threshold it can render ([§ 8.2.4](#824-the-fleet-health-object)) | [§ 2.2](#22-fail-posture-per-path) |
| Compaction ceiling | 15 min | **Derived** — the ordinary orphan ceiling reused, because a compaction is a harness operation of the same order as a tool call and reusing the number keeps one home for it | [§ 4.6](#46-every-open-fact-has-a-ceiling) |
| Leaving-live clear of `stalled` | 300 s | **Cited** — the `stale` threshold, reused because D1 words the clause as *"the seat leaving live state (`stale` at 300 s…)"*; it is not a second number. `blocked` is not cleared here since card#9527 ([§ 4.4](#44-activity-states-every-entry-and-exit-edge)) | [§ 4.5](#45-link-states) |
| Retired-seat render window | **none — the seat leaves the read surfaces at `retired_at`** | **Ruled** — operator, card#9078 (2026-09-09): *"when an agent is removed, its seat and desk should go away immediately."* The row keeps its place with no figure rather than being deleted, because this table's job is to answer *where did this number come from* — and for a reader who remembers the fourteen days, *there is no longer a number here* is the answer | [§ 4.10](#410-retirement-is-a-rendered-state) |
| REST poll fallback (feed down) | 10 s | **Cited** — D1's flush interval, the pass that carries a seat's heartbeat and backs up its event-driven sends | [§ 2.2](#22-fail-posture-per-path) |
| Ingest lock-wait bound (`innodb_lock_wait_timeout`) | 11 s | **Derived** — D1 § 3.5's 15 s request deadline less its 2.1 s upload, ~1 s TLS setup and 500 ms processing target (11.4 s), floored to whole seconds; pinned on the ingest's session only (`App\Ingest\IngestPipeline::LOCK_WAIT_TIMEOUT_S`, card#9465) | [§ 2.2](#22-fail-posture-per-path) |
| Ingest idle-transaction bound (`idle_transaction_timeout`) | 10 s | **Derived** — one second under the lock-wait bound above, so a post queued behind a transaction the server ends is granted the lock before its own wait expires (`IngestPipeline::IDLE_TRANSACTION_TIMEOUT_S`) | [§ 2.2](#22-fail-posture-per-path) |
| Fold window budget (`Fold::WINDOW_BUDGET_MS`) | 9,500 ms | **Derived** — the ingest idle-transaction bound above less D1 § 3.5's server-processing target: a window stops holding its seat's lock with that target unspent, for the event in flight and its commit, so a post queued at the window's lock grant is granted the lock inside its own wait. A window stops at this or at the fold batch size, whichever it reaches first (`App\Fold\Fold::WINDOW_BUDGET_MS`, card#9464) | [§ 6.5](#65-the-fold) |
| Read token entropy / storage | 256 bits / SHA-256 | **Cited** — D1 § 3.3 | [§ 9](#9-read-side-authentication) |
| Read token expiry | 90 days | **Chosen** — quarterly rotation; a forgotten token dies. Multiple active tokens make rotation issue-then-revoke with no overlap to specify | [§ 9](#9-read-side-authentication) |
| Rate limit, read token | 120 req/min | **Cited** — D1's per-seat request ceiling, reused so the fleet has one number; ~120× the watchdog's real cadence | [§ 9](#9-read-side-authentication) |
| Rate limit, browser session | 600 req/min | **Chosen** — ~10 req/s, above any human interaction and far below anything the store notices | [§ 9](#9-read-side-authentication) |
| Task-title tier staleness | 30 min | **Chosen** — how long a title is believable while the board does not answer, in minutes and not in polls (`BOARD-TASK.md § 3.2`, whose cadence is [§ 2.1](#21-processes)'s), with a hard floor of *more than two cadences*, because at two a single transient failure clears every tier-1 title on the floor at once. ⛔ **Chosen and not Derived**: it is computed from no number in this table and none in D1. **It is checked against that floor whenever the cadence moves** | [§ 4.9](#49-the-task-title-merge-and-what-is-not-specified-here) |
| Task-title tier 4 ceiling | **none of this plane's** — the reporter's own `todo.progress` carrying `title: null` is the title's only end | **Chosen** (card#12447) — the fact is *the agent marked this step in progress and has not moved it*, which a long step keeps true for hours; a clock would drop a true title mid-step, and the reporter sees every boundary this plane would infer plus the one it cannot (a `resume`), so it is the one writer of the title's life and this plane adds no ceiling ([§ 4.6](#46-every-open-fact-has-a-ceiling)'s to-do row; [D1 § 6.16](EVENT-SCHEMA.md#616-todoprogress)). Re-derive if the harness ever gives a to-do a timestamp of its own | [§ 4.9](#49-the-task-title-merge-and-what-is-not-specified-here) |
| `board_user_declared` width | `INT UNSIGNED` | **Cited** — `seats.board_user_id`'s own, the column the declaration is checked into (card#12447) | [§ 6.4](#64-ddl) |
| Predicate criteria | constant-`false` over ≥ 5,760/7 d (`seat_live`), constant over ≥ 5,760/7 d (`activity_recent`), 0 % or 100 % over ≥ 200/24 h (`turn_clean`), ≥ 5 % server-closed over ≥ 1,000/24 h, over the last COMPLETED window (`call_closed_by_wire`), constant-`false` for 2 consecutive passes (`ingest_receiving`, `fold_current`) — one clause per row of [§ 5](#5-server-side-predicates-and-their-controls), transcribed rather than summarised | **Chosen provisionally** — each is reachable by its own predicate's evaluation rate, which is the property review must preserve; every one is re-picked from the first week of live per-predicate counts | [§ 5](#5-server-side-predicates-and-their-controls) |
| Store version floor | 11.8.6 | **Ruled** — operator, card#7523 (2026-09-09), replacing MySQL ≥ 8.0.12. The features under it are DOCS-CITED to the MariaDB Knowledge Base: `SKIP LOCKED` (10.6.0), `ALGORITHM=INSTANT` (10.3.2/10.4 by operation), `DATETIME(3)`, and `JSON` as a `LONGTEXT` alias rather than a binary type; **verified at provisioning** | [§ 6.1](#61-deployment-posture) |
| Redis test databases | 11 / 10 | **Chosen** — against the values other fleet seats have claimed (14/15, 13/12, 15/14, 2/3) and clear of the `0`/`1` defaults every unpinned seat gets | [§ 6.2](#62-database-names-pinned-and-published) |

**Three figures rest on an estimate and say so at their definition:** everything derived from D1's
18,356 events/seat/day ceiling (the store sizing, the delta volume, the fold's batch-size reasoning).
Each names what re-derives it — the first week of live data — and each has ≥ 2× headroom in the
direction that fails safely.

**Tool-checked versus hand-verified.** `tools/design/verify-fleet-state.py` is **this document's**
verifier and it ships with this change. It is a third, separate script rather than an extension of
D1's two: `verify-event-schema.py` and `verify-harness-facts.py` hard-code
`docs/design/EVENT-SCHEMA.md` and are **not modified here**, because widening a working guard to a
second document is a change to that guard and belongs in its own round. The split below is what the
tool actually re-derives, stated so a reader can tell a checked figure from a read one:

| Check | What the tool re-derives | Status |
|---|---|---|
| **Byte figures** — the seven rows of [§ 8.2.1](#821-the-seat-state-object)'s size table and their restatements here — **and the stream's stall bound** | `json.loads` + `json.dumps(separators)` + `len` over all three published blocks; the worst case is measured from [§ 8.3.2](#832-worked-worst-case-delta), which exists so it can be. And [§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq)'s stall bound, held equal to [§ 8.3](#83-the-websocket-delta-feed)'s dead-feed figure, to [§ 6.7](#67-retention-and-purge)'s `feed_outbox` retention less one heartbeat interval, and to its two copies that cannot point at it: the `tick_started > N s` comparison in [§ 8.3](#83-the-websocket-delta-feed)'s handler fence, and this section's `Stream stall bound` row, its figure bolded or not — each copy with a control that reds when it cannot be found or read (card#9326) | **tool-checked** |
| **Field table ↔ worked examples, both directions** | the **97** field names of [§ 8.2.1](#821-the-seat-state-object) against the flattened paths of every seat object in the document, set-differenced each way — **and this row's own count against that table**, because a population size stated in prose beside a tool that re-derives it is a number free to disagree with the document while the tool reports clean, which is what it did for one member's worth of drift | **tool-checked** |
| **DDL `ENUM` member reachability** | every member of every `ENUM` in [§ 6.4](#64-ddl), counted across the rest of the file; a member occurring only in its own declaration is a member no path can produce | **tool-checked** |
| **Cross-document enum containment** | D2's `abort_reason` / `close_source` / `resolution` / `resolution_source` extension sets against D1's declared sets, with the counts stated in the DDL comments | **tool-checked** |
| **Feed message-type closure** | every use of a message type in a namespace [§ 8.3](#83-the-websocket-delta-feed)'s own table declares — the namespaces are the ROOTS of that table's types, re-derived per run rather than listed in the tool, and whether an occurrence is a *use* is decided by what this document DOES with the token (a whole token, so a path or a host name is not one; carrying a payload object rather than a scalar value) instead of by whether it is written in backticks, so § 8.3's and § 8.4's fences are inside the population | **tool-checked**, with **two holes declared rather than closed**, both reported on every run: a namespace with **no row in that table at all** is invisible, because the table it would be held against never names it; and a message name written in the `name: scalar` field form reads as a field and is skipped — that skip is **counted** beside the population, and one occurring **inside a fenced block is a failure**, which bounds the hole to prose |
| **Counter closure** | every counter WRITTEN — a counting verb before or after its name — in prose, an AT or a pseudocode fence against [§ 7.1](#71-d1s-server-side-counters--where-they-live) / [§ 7.2](#72-this-planes-own-counters-and-badges), the name backticked or, as the fences write it, bare snake_case (`count feed_resync_required`); ⚠ outside that population, and declared at the tool: a fence's `x += 1`, which no spelling separates from [§ 6.5](#65-the-fold)'s `state_version += 1`, a bare name with no `_`, and a family member written by its dotted path in either spelling (`count x_y.member`) — a family is written by its base name; including the `Stored` and `Exposed` columns; that a counter naming **fleet health** as its surface is carried by [§ 8.2.4](#824-the-fleet-health-object)'s `counters` member, because a surface that does not carry the thing is no surface; D1 § 12.7's population against § 7.1; and the **count** of that population as this document states it in prose | **tool-checked** |
| **[§ 12](#12-every-number-and-where-it-comes-from) ↔ definition site** | each row's number as a **whole numeric token** at the section it cites, with its unit beside it where this table gives one; then the same match **perturbed** to prove it can fail for that row | **tool-checked**, with its own residue printed — not "checked" flatly, because an earlier version of this check was a substring search over the whole cited section and could not see a two-digit value change at all. Numbers for which some other value would also have matched — one- and two-digit values in sections full of them — are listed individually on every run rather than counted as passes |
| **Appendix A** | its three stated counts against its own row counts; the **split** between the rows D1's obligation markers reach and the manual residue, re-derived per row; every D1 section containing a literal `D2` against the sections Appendix A cites **from a D1-attributed position only** — the D1-source column, an explicit `D1 §`, or a link into D1, never the "Discharged in" column, whose `§ n` links are this document's own sections and once satisfied the requirement by collision; and, since [§ 14](#14-open-questions-for-the-review-loop) item 13 landed, that no D1 section mentions D2 **without marking which sentence is the obligation** — the S29 shape, which a section-level check reported clean over | **tool-checked**, with a stated limit: a row whose D1-source column names no section number cannot be reached by any marker convention, so the tool re-derives that residue per run and prints it by name rather than folding it into a pass count |
| **Fixture arity** | a fixture described as "§ N's *k* events" against § N's own row count | **tool-checked** |
| **Retention chain** `8 < 10 < 14` | the three numbers extracted from their one home each, as an inequality | **tool-checked** |
| **§ 10's trace** | delta count and transition count re-derived from the table's own columns | **tool-checked** |
| **The declared agent-name join, across the two identity surfaces** | the `protocol_agent_name_check` value set, re-derived from [D1 § 6.14](EVENT-SCHEMA.md#614-reporterheartbeat)'s field-table row and set-differenced against [§ 6.4](#64-ddl)'s `ENUM` and [§ 8.2.1](#821-the-seat-state-object)'s row — three homes for one set, two documents, and a rename on any of them reds; **and** that neither coordination object in [§ 8.3.3](#833-the-coordination-objects) declares a field naming a desk, which is the refusal the join had to survive — as a **shape** match — the segment says *seat* or *desk* — over every dot- and bracket-separated segment of every field row those two tables declare, beside name-equality against the three members [§ 8.2.1](#821-the-seat-state-object) declares today, so a `coord_thread.desk` or a nested `…[].seat_ref` reds rather than passing under a name the tool was never told; and with the control's own denominator re-derived from the two tables' row counts rather than written in the tool | **tool-checked** |
| **`feed.close` reason closure, and the ruling the reasons carry** | the reason set re-derived from every `feed.close{reason:"…"}` this document writes, held against [§ 8.3](#83-the-websocket-delta-feed)'s declaring row **and against the size that row states**; then the three sites that state card#9287's close rule — [§ 2.2](#22-fail-posture-per-path)'s two stream rows, [§ 9](#9-read-side-authentication)'s re-check and [§ 8.3](#83-the-websocket-delta-feed)'s handler loop — each required to name `feed.close{reason:"unavailable"}`, so a site that reverts to a stream surviving the outage stops naming it and reds; that token is read off the declaring row by its member's description rather than written into the tool, and **every member the row declares** must be written by a pseudocode fence inside [§ 8.3](#83-the-websocket-delta-feed), the member set re-derived from the row and held to the size it states — so a member declared with no close in the buildable loop reds, whatever it is called (card#9326) | **tool-checked** |
| **The enforcement bound's owner figures** | [§ 9](#9-read-side-authentication) case (a)'s *under* figure, re-derived as the auth interval plus [§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq)'s stall bound, and its draining figure, re-derived as the auth interval plus one stream tick — the interval and the tick read from [§ 8.3](#83-the-websocket-delta-feed)'s handler — with a control that reds when any input cannot be read. ⚠ **Copies of either bound elsewhere are not searched for**: every site other than the owners and the two inline stall-bound copies the *Byte figures* row above holds points at its owner and carries no figure, and that deletion — not a scanner — is what prevents a drifted copy (card#9326) | **tool-checked** |
| The store sizing model (row costs, index entry sizes) | — | **hand-verified**: it needs a provisioned host to measure, and [§ 6.8](#68-sizing) says so |
| Every **Cited** row's agreement with D1 | — | **hand-verified**: the tool checks the number's presence at its D2 home, not its truth at D1's |

**What the tool deliberately does not do.** It does not check prose for meaning, it does not verify
MariaDB behaviour (no host exists), and it does not re-derive the D1 obligations that carry no marker.
Where a guard class could not be mechanised without implementing the system, the tool implements the
nearest checkable invariant and **says so in its own output** rather than reporting a clean over a
population it never measured.

---

## 13. Decisions taken, revisable at review

This document contains no placeholders and no deferred decisions. Where a call was genuinely
contestable it was **made**, and it is listed here with the alternative and the cost of being wrong, so
review can reverse it deliberately rather than discover it later.

| # | Decision | Alternative considered | Why this one | Cost if wrong |
|---|---|---|---|---|
| 1 | **State is a pure function of stored facts, recomputed on every fold pass** | a stored state machine with explicit transitions | A machine has states that can be entered and not left — the one-way trapdoor D1 had to fix twice (`blocked`, `stalled`). A function over facts cannot: bound the facts and the state is bounded. It also makes replay meaningful and `rebuild == fold` checkable | a recomputation per applied event. Measured cost is one function over ~8 in-memory values; if a much larger fleet makes it matter, the function is memoizable on the facts it reads |
| 2 | **Two axes (`link_state`, `activity_state`) plus a server-computed `render_state`** | one scalar state | `D2-MUST` #2 forbids `stale` rendering as `idle`; with one scalar the collapse happens at write time and the answer to "what was it doing when it went dark" is destroyed. Computing `render_state` on the server keeps the precedence in one home rather than in D3's render switch | three fields instead of one on the wire (~60 B/seat), and D3 must be told to render `render_state` rather than inventing its own collapse |
| 3 | **`blocked` outranks `working`** | `working` outranks `blocked` | A permission prompt fires for a call that is already open, so both facts are true at once and **D1 states no precedence**. Under the alternative, *blocked* is unreachable on the exact path that produces it, and `docs/PLAN.md § 7`'s required state never renders | a seat with an open call and a stale unresolved attention request renders `blocked` rather than `working` — bounded by the request's own exits rather than by a clock ([§ 4.4](#44-activity-states-every-entry-and-exit-edge)) |
| 4 | **Derivation is asynchronous, behind a per-seat cursor** | derive inside the ingest transaction | [D1 § 4.6](EVENT-SCHEMA.md#46-successful-response) already decided it: `202` means accepted for asynchronous processing. Synchronous derivation also puts a fold bug on the ingest's critical path, where it becomes a `5xx` for a seat whose data is fine | fold lag, which is why `fold_lag_ms` is a first-class rendered quantity and [AT-D2-21](#at-d2-21-a-frozen-fold-cannot-look-healthy) exists |
| 5 | **Per-seat fold cursors, not one global cursor** | one global cursor over `events.id` | A global cursor makes one unprojectable event freeze the whole fleet's derivation — "one bad batch wedges the stream", which D1 refuses in the spool for the same reason | eight cursors to advance instead of one, and a `SKIP LOCKED` claim; the parallelism is free rather than a cost |
| 6 | **Visit in `events.id` order — ordered by the ingest's seat lock, taken first — apply with `(event_time, seq_epoch, seq)` last-write-wins** | order the cursor by `(seq_epoch, seq)` | `seq` can have permanent holes ([D1 § 10.2](EVENT-SCHEMA.md#102-ordering-seq-and-gap-detection)), so a cursor over it can wait forever for an event that will never arrive. `events.id` is **not** gapless and the cursor does not need it to be — what it needs is that no row at or below it becomes visible afterwards, which the ingest's seat lock buys for the reading advance (card#9398, replacing a 2 s visibility lag) and a guarded write buys for the purged-window one ([§ 6.5](#65-the-fold)) | three `applied_*` columns on every projection row (~40 B), and a post waits while another transaction holds its seat's row |
| 7 | **The comparator includes `seq_epoch`** | `(event_time, seq)` exactly as `D2-MUST` #4 words it | `seq` restarts at a new epoch, so the literal two-part key is not a total order across a reset. The three-part key reduces to it whenever the epoch is constant, which is every comparison but one | none functionally; it is a wording divergence from D1 and is filed as such ([§ 14](#14-open-questions-for-the-review-loop) item 4) rather than left to be discovered |
| 8 | **The feed's ordering key is a server-minted `state_version`, not `(seq_epoch, seq)`** | order deltas by the wire key | State transitions are also minted by rules with **no wire event** — orphan closes, staleness, ceilings, quiescence. Those carry no `seq` and there is no honest value to invent. A `seq`-ordered feed could not sequence precisely the transitions that fire when a seat goes quiet | two ordering keys in the system, which is why [§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq) states the division explicitly and the snapshot carries the wire key as provenance |
| 9 | **Resync per seat on a gap; no server-side delta replay buffer** | keep a bounded per-connection replay buffer and re-send the missing range | A replay buffer is a second stateful copy of recent history whose correctness must be maintained against the store, to save a request that costs less than the buffer's own memory (~1.7 KB for one seat). `feed_outbox` (card#9287) is not that buffer: a stream never starts below the head it connected at and `Last-Event-ID` is never written ([§ 8.3](#83-the-websocket-delta-feed)) | a gapped client makes one extra HTTP request. `feed_gap_detected` measures how often |
| 10 | **The live feed is browser-only; machine consumers poll REST** — ⚠ **the reason changed on card#9287 and the decision did not** | authenticate the stream with an `mzr_` token too | Until card#9287: a long-lived socket needs revocation *on an open connection*, which was a mechanism nobody had asked for. Since: the stream re-checks its session every 15 s ([§ 9](#9-read-side-authentication)) and could re-check a token the same way, so the blocker is gone — and admitting machines is an authorization ruling with its own costs (a worker per consumer, a rate limit that means nothing on a stream), and the operator ruled it **no, for now**, on 2026-09-13 ([§ 14](#14-open-questions-for-the-review-loop) item 15) | a future consumer needing sub-second fleet state gets polling latency, and that need reopens item 15; reversing this is one row here, one tick check and a new ruling — not a mechanism |
| 11 | **REST carries the compatibility discipline; the stream does not** | apply `docs/VERSIONING.md § Wire compatibility` to both | Only REST has a consumer that upgrades on someone else's schedule. An N/N-1 window on a channel whose two ends ship in one act is an obligation nobody can exercise, and therefore one nobody maintains | if the delta feed ever gains an independent consumer this is wrong — which is a checkable condition, stated in [§ 8.1](#81-two-surfaces-two-compatibility-postures) as the trigger |
| 12 | **`events` is not partitioned** | RANGE partition on `received_at` for O(1) purge by `DROP PARTITION` | MariaDB requires every unique key to contain every partitioning column, so `uq_dedup` would become `(seat_ref, event_id, received_at)` — under which a re-sent event on a later day no longer conflicts and **`D2-MUST` #3's dedup silently stops working**. A cheap purge is not worth the guarantee it would break | purge is bounded `DELETE`s with a wall-clock budget instead, and `purge_backlog_rows` says when that stops keeping up |
| 13 | **`data` stays opaque JSON; the fold projects every field the state model reads** | generated/stored columns or functional indexes over `data` | One home per fact, and a projection change needs no `ALTER` on the largest table — just a rebuild. Indexing into a JSON column would make the log's shape part of the query plan | the projections must be kept in step with D1's field tables, which is what [AT-D2-10](#at-d2-10-rebuild-equals-fold) and the fixtures are for |
| 14 | **ULIDs stored as `CHAR(26) ascii_bin`** | `BINARY(16)` | 10 B/row cheaper is ~0.1 MB/seat/day against every diagnostic query needing a conversion function, on a store whose total is single-digit gigabytes. Legibility wins where storage is not scarce | ~1.4 % of the store |
| 15 | **Integer surrogate keys (`seat_ref`) on every hot table** | natural keys (`install_id`, `seat_id`) everywhere | ~76 B against 4 on every event row *and* in every index entry — the one place in this schema where the storage argument actually binds | one join to render a seat name, on a table with tens of rows |
| 16 | **No materialized activity table; the timeline is a bounded query over `events`** | a projection table for the drill-down timeline | It would be a second copy of rows already retained for 14 days, with its own retention, backfill and opportunity to disagree with the log | one indexed range scan per drill-down open, on an index the purge needs anyway |
| 17 | **`seat_state_transitions` exists, and is not a duplicate** | derive "why did it change" from `events` on demand | The transition row records **which rule fired** — including the rules that have no event (orphan, ceiling, sweep) — which the log does not contain. It is new information, and it is what the acceptance tests assert against | ~0.35 MB/seat/day (1,400 render changes × (160 B × 1.4 + 24 B measured for `ix_purge`)) and a 14-day retention |
| 18 | **The server closes facts D1 leaves open: turns at session close, everything at `offline`** | leave them to the wire and render whatever arrives | D1 bounds calls and attention; it does not state whether the flusher's `inferred_silence` close carries a `turn.end`, and an offline seat's facts have no wire-side ceiling at all. An unbounded open fact renders `working` forever | if D1 later states that the flusher does emit a `turn.end`, this server close becomes redundant — harmlessly, because the wire event and the server close converge on the same row through the same idempotent upsert |
| 19 | **An attention request has no ceiling; the server resolves it only when its own session ends or a session of the seat starts with `source` `startup`, `resume` or `fork`, and a late `attention.resolved` relabels without reopening** (card#9527, superseding the 60-minute ceiling this row first recorded; narrowed by card#16008, which removed the waiting session's next `turn.start`, `turn.end` and `tool.end`) | a ceiling at 60 min from `event_time` — what this row decided until the operator's ruling of 2026-09-14 | The operator: *"it is common for an agent to be stuck waiting for operator input for hours at a time. Mezzanine should assume agent is stuck until it gets another status update from that agent."* A ceiling un-blocks a desk whose agent is still waiting, which is D1's false-idle defect in another costume. The session start is the trapdoor's backstop a ceiling used to be, and it fires on evidence instead of on time. A finished command, an ended turn or a prompt is not that evidence: it can be another agent's of the same session, and the operator ruled on card#16008 that the sign never drops while a prompt may be waiting; D1's late-completion doctrine ("an observation overrides an inference") still covers the ordering | a request whose resolution is lost stays `blocked` over later work until its session ends or a session starts, and one whose session never speaks again and whose seat starts no new session stays open, rendered under `stale` / `offline` once the seat goes quiet ([§ 4.4](#44-activity-states-every-entry-and-exit-edge)) |
| 20 | **Orphan ceilings are measured from `received_at`; the seat-activity exit compares `event_time`s** (the second clause re-stated by card#9527, which removed the attention ceiling it used to name) | one clock for both | A timeout is a claim about how long *we* waited, so a skewed seat must not expire its calls early — but *did this event come after the request* is a question about one seat's own sequence, and its clock answers it with no skew at all | the two clocks differ by the skew, which is bounded and badged at ±120 s; both choices are stated in [§ 4.7](#47-which-clock-each-ceiling-is-measured-from) rather than inherited |
| 21 | **The ceiling is materialized on the row by the fold, and moved forward by the sweeper for a helper a waiting seat keeps ([row 71](#13-decisions-taken-revisable-at-review))** (a call's `orphan_due_at`; the attention request's `ceiling_at` went with its ceiling, card#9527) | compute it in the sweeper's `WHERE` clause from a constant | An indexed range scan instead of a full scan, and — the real reason — **changing a constant later does not retroactively re-date history**, so `late_completion` stays interpretable across the change | one column per bounded fact |
| 22 | **The quiet age is computed from `activity.last_received_at`, not from `event_time`** | the seat's own clock, which is what the seat actually experienced | A skewed seat renders "last active in 3 hours" ([D1 § 10.1](EVENT-SCHEMA.md#101-two-clocks-and-which-is-authoritative-for-what) names that outcome) | the age **understates** true quiet time by the transit lag — ≤ 70 s on a healthy seat, unbounded while `catching_up`, which is why `catching_up` outranks the activity state. Both timestamps ride the wire so a consumer can compute the other reading |
| 23 | **An ordinary heartbeat emits no delta** — one that moves nothing but the six `delivery` bookkeeping members and `reporter.uptime_s` — which is enforced by naming the version-bearing field set as a subtraction ([§ 6.5](#65-the-fold)) rather than as "any field of the object" | a delta per heartbeat so clients always hold fresh ages | 1,440/seat/day of messages carrying no rendered change — a 16 % traffic increase for nothing. Clients compute ages from `server_time` plus stored timestamps instead, and every quantity rendered from an excluded member is one that cannot be moving when it is read ([§ 6.5](#65-the-fold)). Stated for the *ordinary* heartbeat because the subtraction is closed both ways: a heartbeat that carries **news** does move a version-bearing member and does emit — edge-triggered, single digits a seat-day, and [§ 6.5](#65-the-fold) is where that set is named, once, rather than enumerated again here | a client that ignores `feed.heartbeat`'s `server_time` renders ages against its own clock; the protocol requires it not to, and [§ 3.3](#33-the-two-ages-and-the-arithmetic-each-one-is-computed-by) says why |
| 24 | **Every counter-derived badge is windowed at 24 h — the reporter's `degraded` members and this plane's counter-derived badges** (operator ruling 2026-09-14, card#9491) | render the members as "since reporter start" with `reporter.uptime_s` beside them, which is what this row said until card#9491 | The counters persist across flusher restarts and are never reset server-side, so "since reporter start" was false and an all-time badge made a seat that had one bad minute look permanently broken. The window lets a badge clear while its total stays readable ([§ 7.2](#72-this-planes-own-counters-and-badges), [§ 7.3](#73-how-the-reporters-own-counters-are-handled)) | a condition that recurs less often than once a day shows as clear between occurrences; its total still records each one. The window is the ruling's starting figure and moves in one row of [§ 12](#12-every-number-and-where-it-comes-from) and one of D1 § 14 |
| 25 | **The task-title merge is specified here; its producers are not** — ⚠ **narrowed since, three times**: tier 2's producer was designed at [D1 § 18](EVENT-SCHEMA.md#18-the-coordination-event-producer); then ⭐ **tier 2 itself was RETIRED by operator ruling, card#9234 (2026-09-10)**; and then tier 1's board poller was designed too, in [`docs/design/BOARD-TASK.md`](BOARD-TASK.md) (`card#7582`, ratified 2026-09-12). ⇒ **this row's decision stands and its waiting is over**: every producer is designed OUTSIDE this document, which is the decision, and what this document gained is the store column and the merge ([§ 4.9](#49-the-task-title-merge-and-what-is-not-specified-here), [§ 6.4](#64-ddl)) | specify the GitHub/board ingest here too, or specify nothing | The merge is a state-model question and is D2's; the producers are a separate plane with their own auth, cadence and failure modes. And **the proposal's three-tier status fallback is not in this repo** — writing tiers from the phrase alone would put a guessed rule in a contract | an implementer building today gets tier 3 only, which needs nothing new and renders correctly — tier 1 is designed and built (`card#11289`) rather than unspecified, and `BOARD-TASK.md § 10` names the three conditions that keep it dark. ⛔ Retiring tier 2 did **not** retire the coordination producer: it removed the second consumer of one producer, and [§ 8.3.3](#833-the-coordination-objects) is the first one, unchanged |
| 26 | **Database names and Redis databases are pinned, paired and published in this document** | pin them in `phpunit.xml` at build time, as every seat believed it had already done | The shared-host collision measured three separate mechanisms that leave a pin looking correct while it resolves wrong: an exported variable, `force="true"` without `<server>`, and a `_URL` key replacing the parts. Publishing the values is what let two seats discover a mutual collision in four minutes | the claimed values (`mezzanine`, `mezzanine_sandbox`, `mezzanine_test`, Redis 11/10) constrain other seats not to take them, which is the point of publishing |
| 27 | **The guard asserts the resolved value (`config()`), not the declaration** | assert the `phpunit.xml` contents | All three mechanisms above leave the declaration correct. Reading `getenv()` would have shown `force="true"` "working" in the measurement that disproved it | one extra bootstrap assertion, and a hostile-export run in CI |
| 28 | **`DB_CONNECTION` is deliberately not forced** | force every DB variable | Forcing a variable a CI matrix exports to select a backend silently re-runs every leg on the wrong backend: green, testing nothing. Nothing in this repo does that today, and the absence is commented as load-bearing so nobody "fixes" it | if a future matrix does select by export, this comment is what stops the next person forcing it |
| 29 | **The read plane exposes no field D1 did not send** | enrich the snapshot with server-side context (host names, IPs, token identifiers) | D1 minimizes at the reporter so a secret cannot transit even if the server misbehaves; a read surface that adds fields the wire never carried would reintroduce exactly what that buys | the drill-down cannot show anything the seat did not report, which is the correct constraint |
| 30 | **`seat_predicates` uses a reserved `seat_ref = 0` for fleet-wide predicates and carries no foreign key** | create a synthetic seat row for the fleet | The table's population is *predicates*, not seats. A synthetic seat row would be a desk on the floor that is not a seat, and every query over `seats` would have to exclude it | one documented sentinel, stated at the DDL |
| 31 | **Retention purges by bounded `DELETE` with a wall-clock budget** | delete everything past the boundary in one statement per pass | A long transaction on the largest table blocks the ingest's writes and inflates the binlog; a budget makes a purge that cannot keep up fall behind *visibly* | `purge_backlog_rows` must be watched; a purge permanently behind is a real signal about volume |
| 32 | **`fold_lag_ms` is computed from a basis the ingest and the fold write separately, not stored by the fold** | one `fold_lag_ms` column the fold pass maintains | An instrument written only by the process it measures dies with it: a paused fold leaves the number frozen, so the badge never fires and the one degradation this design calls "could look healthy" stays invisible. Two writers means the reader can always tell them apart ([§ 2.3](#23-a-frozen-fold-is-the-dangerous-degradation)). The ingest also **seeds** the cursor clock from any batch that finds the seat caught up, which makes the lag the age of the oldest unfolded event rather than of the quiet before it, and makes the second branch total rather than null on a never-folded seat | two extra columns on `seat_state`, one conditional column in the ingest's own `seat_state` update, and an expression in the snapshot query — all on the seat's own row, so the one-query budget is unaffected |
| 33 | **Leaving `live` CLEARS `stalled`, and only MASKS `idle` and `blocked`** (`blocked` moved from the first half to the second by card#9527) | mask all three at the render layer, or clear all three | D1 names leaving-live as a clear for `stalled`, a claim that the seat is *currently* refused by its API — a returning seat must not re-assert a rate limit from five-minute-old evidence. `idle` is a claim about something that already happened, which silence does not falsify, and [AT-D2-3](#at-d2-3-stale-offline-and-disabled-are-rendered-never-idle) requires it preserved. `blocked` was cleared here until the operator's ruling of 2026-09-14: a wait on a human does not lapse while the seat is quiet, so a seat returning still waiting re-renders it, and its exits are events ([§ 4.4](#44-activity-states-every-entry-and-exit-edge)) | one sweeper rule, one `sessions.stalled_cleared_by` column and one `unknown_reason` member; the asymmetry has to be stated or an implementer will make all three the same |
| 34 | **A clean turn's `idle` survives its session's `session.end`** | `session.end` resets the seat to `unknown` | The `idle` was minted by the `turn.end`, which is `D2-MUST` #1's only permitted minter; a `session.end` changes no fact rule 4 reads. Replacing a positive observation ("the agent said it finished") with an absence of one is a loss of information, not a gain in caution | `L` is seat-scoped and outlives its session, which has to be stated in the fact list or two sections disagree. D1 is silent, so it is filed ([§ 14](#14-open-questions-for-the-review-loop) item 10) |
| 35 | **`retired` is a `render_state` member, and a retired seat leaves the read surfaces AT `retired_at`** — ⚠ **REVERSED by operator ruling, card#9078 (2026-09-09)**; this row previously decided the opposite and the alternative column is where that reading now lives | keep the seat in the snapshot for the 14-day retention window, rendered `retired` with its `at` / `by` / `reason` — the shape this row chose until the ruling | The window was defended as keeping *"we removed it"* distinguishable from *"it went quiet"*, and that is false on this document's own render table: a quiet seat is visibly present and degraded, so a removed seat being gone is maximally different from it. [§ 4.5](#45-link-states)'s "never vanishes between two refreshes" is a guard against a client INFERRING a removal from missing data, and an operator retirement is an announcement, not an inference — so the invariant is fully served by removing on the explicit event | the retirement record has no rendered home, so the admin console gains one (card#9070) — better than a ghost desk: queryable, unbounded by a window, and it consumes no slot on a finite floor. And the removal path must now be exactly one thing: the announcement |
| 36 | **A server counter never writes a member of D1's `degraded` array** | follow D1 § 12.7's `seq_gap` row literally and raise `lossy` | D1 contradicts itself here — § 9.3 declares `seq_gap` a server badge and *not* a member, § 12.7 and § 10.2 say the server renders the seat `lossy` — and § 9.3's reading is the one with a mechanism: `lossy` means the reporter discarded events *and counted them*, so a server-raised `lossy` with a zero counter beside it is a badge contradicting its own number | D2 carries its own `seq_gap` badge, so a consumer sees two members where D1's text implies one; filed as an amendment need ([§ 14](#14-open-questions-for-the-review-loop) item 12) |
| 37 | **A D2 verifier ships with this document** | leave it to the build phase, as an earlier draft of [§ 14](#14-open-questions-for-the-review-loop) item 8 recommended | The review that produced this revision found four blockers and nineteen majors, of which ten were single-surface edits to multi-surface facts — a class a set-difference catches in milliseconds and a reader catches on the third pass, if ever. Deferring the guard until after the facts had been fixed by hand would be deferring it past the moment it was most needed | one more script to keep true, and every figure in this document is now a figure a change must move in all its homes at once |
| 38 | **The floor map is SERVED AT RUNTIME from the admin console's store, on a surface of its own ([§ 8.7](#87-the-building-surface--the-layout-the-room-maps-and-the-message-that-says-one-changed)); the fleet plane still publishes no map member, and the seat→desk binding is still the whole of what it declares for a floor** ([§ 8.2](#82-rest), [§ 8.2.1](#821-the-seat-state-object)) — ⚠ **REVERSED by operator ruling, card#9208 (2026-09-12)**; this row previously decided the opposite — *a build artifact of the client, never served at runtime* — and the alternative column is where that reading now lives, beside the two shapes the first ruling also declined | **the first ruling's shape (2026-09-09)**: the map is a build artifact shipped with the client, never served, and a floor edit is a redeploy; **(c)** the map riding the snapshot as an additive member; **(a′)** a map endpoint under `/api/fleet/` rather than under a prefix of its own | The reason the first ruling was taken — a map that changes is a design act, not a runtime event — was answered by the operator at the product level: floors ARE to be configured at runtime, separately, and the scope widened from a map of desk slots to **room design** — walls, furniture, the layout itself — which is authoring, and authoring wants a save to take effect without a deploy. That is a reason that was not on the table on 2026-09-09, which is the bar [FLOOR.md § 14](FLOOR.md#14-open-questions-for-the-review-loop) item 16 set for a reversal. (c) is still refused for the reason it was refused then — bytes that change on a designer's schedule on every snapshot of every seat, and a watchdog paying for furniture; (a′) is refused because an authored document on the fleet plane looks like something the fleet reported ([FLOOR.md § 4.6](FLOOR.md#46-the-building-layout)) | **Floor layout leaves version control** — no diff, no review, no revert and no blame for free — and the answer to that is designed rather than defaulted: [§ 6.11](#611-the-authored-building-store--room-maps-the-layout-and-their-revisions)'s append-only revisions give back three of the four and say which one they do not. A second irreplaceable population joins `events` in the store ([§ 6.10](#610-durability-posture)). And the read plane gains a surface, a compatibility posture ([§ 8.1](#81-two-surfaces-two-compatibility-postures)) and two feed messages, each priced in § 8.7 |
| 39 | **The coordination objects are first-class objects on the existing feed, not members of the seat object** ([§ 8.3.3](#833-the-coordination-objects)) | a `coord` member on [§ 8.2.1](#821-the-seat-state-object)'s seat object, replicated onto each participant's desk | A thread spans desks and its participants may name agents no desk holds, so a per-seat copy is one fact with N homes, free to disagree with itself and free to make a seat object's size a function of another plane's traffic. The ruling's own words are that **the thread is the object on the wire**, and [§ 4.8](#48-what-may-never-mint-a-state) is where the corollary is written — a coordination fact touches no seat state — added there in this same change rather than asserted here, so the rule sits with the rules of its kind | a consumer wanting *this desk's threads* filters `participants` itself, over whatever the feed has delivered since it connected — over names that resolve to a desk only where that desk's seat **declared** the name (`card#7957`'s (d), built on the server's side on `card#9296` and on the reporter's on `card#9375`; [§ 8.3.3](#833-the-coordination-objects)), and to no desk at all where none did |
| 40 | ✅ **STANDS — reversed by card#12239's first draft (a fifth endpoint for a backfill) and restored the same day by the operator's ruling that the floor holds no coordination state (row 53); the reason has moved from *the store is undesigned* to *nothing held is served*.** As written: **The coordination objects ride the delta feed only — no snapshot member, no fifth endpoint** ([§ 8.3.3](#833-the-coordination-objects)) | a `threads[]` member on `GET /api/fleet/snapshot`, or a coordination endpoint beside [§ 8.2](#82-rest)'s four | A snapshot is a read of stored state, and the coordination store is explicitly a later slice: [D1 § 18.13](EVENT-SCHEMA.md#1813-what-this-section-does-not-establish) hands both of its open decisions — the receipt route's counters, and the idempotency digest's retention — to *"the slice that designs the coordination store"*. Specifying a read over a store nobody has designed is how a guessed rule enters a contract | a client that has just connected draws no thread line until the next post on that thread. Priced at § 8.3.3 and carried as [§ 14](#14-open-questions-for-the-review-loop) item 14, rather than discovered when the floor is built |
| 41 | **The building surface is its own REST prefix, `/api/building/*`, browser-only — not a fleet endpoint and not a snapshot member** ([§ 8.1](#81-two-surfaces-two-compatibility-postures), [§ 8.7](#87-the-building-surface--the-layout-the-room-maps-and-the-message-that-says-one-changed)) | a fifth row in [§ 8.2](#82-rest)'s table; `installs[].map_version` and the layout as additive snapshot members; the layout inlined with the page and only the map fetched | An authored document is not a fact the fleet reported, and putting it on the fleet plane would make it look like one ([FLOOR.md § 4.6](FLOOR.md#46-the-building-layout)) — and the fleet plane has a machine consumer with a support window that furniture must not be billed to. A snapshot member would put a designer's bytes on every seat of every snapshot, which is (c)'s cost under another name. Inlining the layout with the page while fetching the map from an endpoint gives one building two delivery paths, which is the *which of the two am I looking at* question that section refuses | two more routes behind one gate, and a client that fetches three things on connect instead of one. If a machine consumer ever wants the map, [§ 8.1](#81-two-surfaces-two-compatibility-postures)'s third row says which row it moves to and what that costs |
| 42 | **A client learns that a map or the layout changed from a feed notification carrying the new version, and then fetches — never by polling, never by `fleet.reload`, and the message never carries the document** ([§ 8.3](#83-the-websocket-delta-feed), [§ 8.7](#87-the-building-surface--the-layout-the-room-maps-and-the-message-that-says-one-changed)) | poll `/api/building` on a cadence; publish `fleet.reload` on every save; carry the document on the message; a `private-building` channel of its own | Polling is N seconds of a wrong building per save and a request per client per N seconds for a document that changes on a designer's schedule. `fleet.reload` ends every open stream, and on a changed `feed_version` demands a reload, which is the right response to a deploy and the wrong one to furniture. The document cannot ride the message: 512 KiB against an 8 KiB bound. A channel of its own was one more subscription and one more authorization for two messages that already had a home — both rode every channel, as the heartbeat did, `room.map` too, because the client's subscriptions were the snapshot's installs and the room just drawn may have no seat reporting — and since card#9287 there are no channels: both ride the one fleet-wide stream ([§ 8.3](#83-the-websocket-delta-feed)), so the alternative has no referent | a client in polling mode (F1) sees neither message and holds the old building until it reconnects, stated in § 8.7 rather than met on a floor; and each save is one message on the one stream, which every client receives once and fetches on by version. **And `room.map` spends a property**: it is the one message carrying another install's `install_id` to every subscriber, so a per-install ACL, should [§ 14](#14-open-questions-for-the-review-loop) item 7 reopen, must filter it per subscriber — and the fleet-wide `fleet{}` every subscriber receives is that ACL's other unanswered question, recorded on that item beside it |
| 43 | **Recovery is an append-only revision log: every save is a revision, a restore is a forward revision that copies an older one, a removal is a revision with no document, and nothing is ever purged** ([§ 6.11](#611-the-authored-building-store--room-maps-the-layout-and-their-revisions)) | *the database is the record* — the current row and nothing else; a ring of the last N revisions; export-only, with the repository as the one history | The ruling owes an answer on recovery and refuses the default. The current row alone is what the console shipped with (card#9085) and it loses a layout on the first bad save. A ring bounds a population that is already bounded by a person pressing *save* and would purge exactly the revision someone wants back. Export-only puts the history where an operator has to remember to put it. Append-only with restore-as-forward keeps the log a log: nothing rewrites it, and *undo* is a row rather than a deletion | the store grows by one document per save, forever ([§ 6.7](#67-retention-and-purge)) — costed in § 6.11 and small; and **review is not recovered**, said in that section's own table rather than implied by the word *revisions* |
| 44 | **One shipped default map, `resources/floor/default.tmj`, is what every room renders until it is authored — and there is no per-room shipped tier** ([§ 8.7](#87-the-building-surface--the-layout-the-room-maps-and-the-message-that-says-one-changed), [FLOOR.md § 10.3](FLOOR.md#103-the-floor-map)) | `resources/floor/<install_id>.tmj` per room, then the default; seed the store from vendored files at first boot; no default — an unauthored room draws every desk in the overflow row | A per-room shipped file is a third answer to *where does this room's map come from* on top of *authored* and *default*, and the first question anyone asks of a wrong room is which of the three they are looking at. Seeding is a write-site with an *already seeded?* state of its own. No default draws a new install as a room full of overflow, which is legal and honest and a bad product for the case [FLOOR.md § 4.6](FLOOR.md#46-the-building-layout) exists to make good — provisioning an install renders it without a deploy | card#7341's floor-v1 map lands at **this** path rather than at the per-room `resources/floor/aimla.tmj` the reversed ruling declared for it, and nothing is renamed because the path moved before any file existed at either. ⛔ **Whether a map is vendored at it is not restated here.** An earlier revision of this cell said the map was *still that card's to author* and that the tileset pull *vendored no map*; both were false the day card#9269 authored one (`PupFuzz/mezzanine#115`), which is how a state written into a cell drifts. Re-derive it — `git ls-files resources/floor` — and note that `verify-floor.py` holds the tree to § 10.3's declared path in both directions, so a map landing at the old path reds by name in every state: CONTRADICTED while § 10.3 still declares the absence, MISPLACED after it — instead of the default, or beside it ([FLOOR.md § 10.3](FLOOR.md#103-the-floor-map) states the branches) |
| 45 | **The floor plan — a room's position and a floor's hallway — rides the layout document: no new table, no new `authored_revisions.kind`, no new endpoint and no new message** ([§ 6.11](#611-the-authored-building-store--room-maps-the-layout-and-their-revisions), [§ 8.7](#87-the-building-surface--the-layout-the-room-maps-and-the-message-that-says-one-changed); the plan's shape is [FLOOR.md § 4.6](FLOOR.md#46-the-building-layout)'s, card#9292) | a `floor_plan` revision kind with a subject of its own; `GET /api/building/floors/{floor}/hallway`; a `floor.plan` message | A revision subject and an endpoint both need a key, and a floor's key is derived and moves when a lower-sorting room is added ([FLOOR.md § 4.6](FLOOR.md#46-the-building-layout)) — a document keyed by it has to move when it does, its history split across subjects on every re-key. Inside the layout the plan has the layout's revisions, its restore, its diff, its `building.layout` and its one fetch for free, and the reason maps were given revisions (row 43) is satisfied by inheritance rather than by a second mechanism | `GET /api/building` carries every hallway inline on every connect, and the layout document — one revision per save — grows by every hallway toward the 512 KiB write bound: a building of many large hallways meets it at a save, refused by name. And a room map's write now reads the layout for the overlap check ([§ 6.11](#611-the-authored-building-store--room-maps-the-layout-and-their-revisions)), a second table in that transaction |
| 46 | **The feed's transport is native Server-Sent Events served by PHP-FPM — no daemon, no broadcasting package, no protocol library, no websocket-capable proxy** ([§ 8.3](#83-the-websocket-delta-feed)). ⭐ **Operator ruling, 2026-09-12, card#9287**, reversing the Reverb pin on the fact that the feed is one-way | **(1)** install Reverb by downgrading guzzle 8.1 / psr7 3.1 / promises 3.0 to their previous majors — a configuration the framework declares supported, inert for this app's code, reversible the day Reverb moves; **(2)** wait for Reverb to widen its pin — issues disabled, no branch, no timeline; **(3)** a hosted broadcaster — a data-governance decision made by default, the fleet's activity picture transiting a third party; **(4)** a fork of Reverb with the pin widened — verified to resolve and pass its own suite, costing a fork to rebase forever; **(5)** the runner-up, Centrifugo — Apache-2.0, current, a unidirectional SSE transport of its own, the one candidate with a verified byte bound on a slow consumer, costing a daemon | Every option on the card that priced the four was an answer to *how do we keep a Reverb-shaped thing*; the question was *what does the feed require*. It requires server→client only, a session-gated read, and per-message publish. SSE from the framework's own `eventStream()` is those three with nothing to install, nothing to supervise, nothing to proxy, an on-connect `fleet.health` that was previously *not built and cannot be*, and a revocation re-check that was previously the reason the feed was browser-only. What it costs is priced under § 8.3 — a worker per browser, an outbox write per message, ≥ 2 s of delivery latency, two host conditions that are requirements and not assumptions — and the two things on the card's F1 that this transport does **not** provide: a count-or-bytes backpressure bound and a `resync_required` close frame, replaced by a time bound and a last message ([§ 8.5](#85-gaps-reconnect-and-why-state_version-is-not-seq)). ⚠ **And a correction to that F1, recorded where the ruling is:** it said the bound was *provided by no candidate transport* — true of the four it priced, false of the field. Centrifugo bounds it (`centrifuge/writer.go:299-301`, `client.queue_max_size`, disconnect 3008) and Mercure bounds it (`localsubscriber.go`, `outBufferLength = 1000`), both read at source on the card's 2026-09-12 comment. The claim that survives is that no candidate provides exactly *256 messages or 512 KiB closed with `resync_required`* — and under SSE that exact shape has no referent anyway. The sentence lives on the card and nowhere in this repository (audited by grep for its shape across every design document); it is corrected here because this row is where the ruling it misled is recorded | **switch to the runner-up if** the host cannot stream from FPM — R1 or R2 unmeetable — or one worker per browser is judged unacceptable at the fleet's real browser count, or the design grows a client→server need on the feed. **Reversing to Reverb** re-imports the pin, the daemon, the proxy module, the on-connect hook that does not exist, and the § 2.1 gap; the message table, the envelope and the snapshot protocol are unchanged by this row and survive either way, which is what bounds the reversal at the transport section rather than the document |
| 47 | **Fan-in is a `feed_outbox` table polled at the stream's own 250 ms tick — transient, retained 60 s, never resumed from** ([§ 6.4](#64-ddl), [§ 6.7](#67-retention-and-purge), [§ 8.3](#83-the-websocket-delta-feed)) | Redis pub/sub between the daemons and the handlers; an in-process channel in a daemon of the feed's own; no fan-in — each handler recomputes from `seat_state` on a timer | Redis is not in this tree — no `predis`, no `ext-redis` — and the host's Redis is unknown, so a design resting on it would rest on an assumption this document refuses to make. A daemon of the feed's own is the thing this ruling removed. Recomputing from `seat_state` per stream loses the messages that are not state — `seat.retired`, the coordination objects, the building notifications. A table is the one primitive every writer here already has a transaction open on, and it makes [§ 6.5](#65-the-fold)'s *enqueues a delta in the same transaction* literally true | a write per message, retained a minute; four outbox reads per second per open stream; at most one tick of delivery latency; and one row lock per publishing transaction, which puts the writers' commits in id order, all priced in § 8.3. If Redis is ever provisioned and read into this tree, the outbox becomes the durable half of a pub/sub and the tick becomes a subscription — a migration of one read loop, not of the contract |
| 48 | **Two host conditions — R1, the proxy must not buffer the stream; R2, the FPM pool must hold a worker per browser and release a dead one — are declared as checked deploy requirements with named observables, never assumed** ([§ 8.3](#83-the-websocket-delta-feed)) | assume them and let the first deploy find out; design around them silently — a short stream lifetime the handler ends on a timer, or a chunked-polling fallback | Neither condition can be established from this repository, and a design that assumed either would be reporting a clean that nobody measured. Designing around them silently would cost every browser a reconnect-and-snapshot on the handler's timer, to hedge a host fact an operator can check in one command. Declaring them with a check and an observable is what lets a false one be found on the day it is false, by name | a deploy that skips the checks and meets neither: R1 false renders every floor *feed down* against a healthy fleet with REST green; R2 false takes the console down with the fleet healthy. Both are named in [FLOOR.md § 9](FLOOR.md#9-failure-paths-and-their-observables) F19/F20 so the symptom is recognisable |
| 49 | **The declared agent-name join is resolved by the CONSUMER against the seat population; this plane publishes the DECLARATION and never a desk reference** ([§ 8.2.1](#821-the-seat-state-object), [§ 8.3.3](#833-the-coordination-objects)) | resolve it server-side and publish `seat_id` on `coord_thread` / `coord_round`, which is where a reader first looks for it | `card#7957`'s (d) rests on **one party knowing both facts**, and that party is the SEAT. This plane knows only what the seat said, so resolving here would move a join whose weaker end is a human-typed string onto objects whose every other field is token-bound or hook-bound — and a consumer could no longer tell which kind it was reading. It would also give one fact N homes: a thread spans desks, so a desk reference per participant per message is a copy free to disagree with the seat object it was copied from, which is [§ 13](#13-decisions-taken-revisable-at-review) row 39's argument one field along | every consumer implements the same three join rules instead of reading one member. [§ 8.3.3](#833-the-coordination-objects) states them once so the implementations are the same, and a consumer that gets them wrong is wrong in its own client rather than in the store |
| 50 | **A protocol agent name is UNIQUE per room (⭐ *per install* until card#13117, when the coordination scope became the console's room, [§ 8.3.3](#833-the-coordination-objects) rule 1); a name more than one seat declares is a misconfiguration that resolves to nothing and is reported as its own reason** ([§ 8.2.1](#821-the-seat-state-object), [§ 8.3.3](#833-the-coordination-objects), [FLOOR.md § 5.7](FLOOR.md#57-the-coordination-thread-line)) | ⭐ **Operator ruling, 2026-09-12, `card#9296`.** The alternative on the table was the one three surfaces of this document had already written down: a name may resolve to **a set**, because one agent running two seats is two desks and not a collision. A second was a store `UNIQUE KEY` on the name per install, which would refuse the second seat's heartbeat or fail its fold and keep whichever seat arrived first | The set reading legalised a resolution nothing could then govern. [FLOOR.md § 6.2](FLOOR.md#62-the-animation-table--the-closed-set) A18 triggers on participants resolving to *a desk*, singular, and the client's `resolve()` returns one `seat_id` — so the map a builder was told to construct was last-writer-wins over an unordered seat population and A18 drew to whichever seat was folded last. That is the guessed desk § 5.7 clause 1 forbids, arrived at by obeying the documents. Ruling the duplicate a **misconfiguration** removes the pick instead of specifying it | **a seat cannot enforce it.** Its own check asks whether its name is in the roster, and two seats declaring one name both pass — so the invariant is declared on this plane and enforced at the consumer, which is the only party that sees both seats. [AT-D2-24](#at-d2-24-a-coordination-object-names-an-agent-and-never-a-desk)'s sixth and seventh REDs specify the refusal — the seventh for a `checked` seat beside a `disagreed` one, which counts toward the duplicate by the scope [§ 8.3.3](#833-the-coordination-objects) rule 1 states — and nothing runs them until the consumer's join is built |
| 51 | **`longest_open_call` is published on the seat object — the oldest open call's `call_id`, `tool_name` and server-clock `started_received_at` — because `action` is the NEWEST open call and a consumer asking how long a seat's longest call has run cannot answer it from `action`** ([§ 8.2.1](#821-the-seat-state-object); card#12113, for [D3 § 4.1](FLOOR.md#41-the-lobby--the-building-summary)'s directory plaque) | let D3 read `action.started_received_at` and say so honestly as *the current call has run N*; publish the whole open-call list on the seat object; publish only a timestamp with no tool name | the first under-reports the exact case the operator asked about — a dispatch an hour old under a seconds-old intern call ([§ 10](#10-worked-example-the-clear-trace-folded-end-to-end) E3) — and would have had the lobby's attention line miss every long dispatch; the whole list is [§ 8.2.3](#823-the-seat-detail-response)'s and is priced out of the snapshot there; a bare timestamp leaves the consumer unable to say what is running. The rows already exist in `calls`, selected by `ix_open (seat_ref, closed_at)` and carrying `opened_received_at`, so this is a second ordering of the open set the fold already reads for `action`, moving on edges that already emit a delta | the seat object grows by the bytes [§ 8.2.1](#821-the-seat-state-object)'s size table re-measures (its worst case still inside the 8 KiB bound, [D3 § 8.1](FLOOR.md#81-the-cap-stays-at-8--the-arithmetic-and-the-reason) re-derives the cap's margin from it), and `seat_state` gains one nullable reference column; if a later consumer needs the descriptor or the scope, that is one more member on this object rather than a redesign |
| 52 | **card#12239: the coordination store is three tables — bindings, secrets, digests — written synchronously by the receipt request in one outbox transaction; no `events` row, no fold step, and since the operator's ruling of 2026-10-23 no thread or post table** ([§ 6.12](#612-the-coordination-store), [§ 6.4](#64-ddl)) | a synthetic `events` row folded by `mezzanine:fold`; a raw-delivery table drained by a daemon; or the five-table store with a thread lifecycle and a backfill that the first draft designed | the first widens the primitive every seat event depends on to admit a producer that fails all nine of [D1 § 18.9](EVENT-SCHEMA.md#189-why-this-does-not-ride-the-batch-contract)'s invariants; the second adds a daemon for a derivation that is one pure function and stores the raw body D1 § 18.10 forbids; the third held state for a render the operator ruled out — *"I only want to show the message animations"* | no rebuild from a log and no history beyond the digest; a derivation defect is fixed forward, and GitHub's 3-day Redeliver is the only replay |
| 53 | **card#12239 r2: no backfill and no held coordination state anywhere — every coordination render is an edge on arrival** ([§ 8.3.3](#833-the-coordination-objects), [§ 8.4](#84-snapshot-then-deltas), FLOOR.md § 5.7) | the first draft's `GET /api/fleet/coord` and client-held thread state, bounded and evicted | operator ruling 2026-10-23: too many open connections to show; a held line, marker or label would have to be served to a just-loaded page and evicted on a long-lived one (r1 F1 showed the eviction losing lines for good), and none of that is wanted | a viewer who was not looking when a post arrived did not see it, by design; the client's own event log carries its record of what it drew |
| 54 | ⚠ **WITHDRAWN at r2 — moot: no thread is held, so none is derived from a comment.** Was: a thread the store does not hold is derived from the first comment that names it | — | the ruling removed the consumer | — |
| 55 | ⚠ **WITHDRAWN at r2 — moot: no lifecycle is held.** Was: the held lifecycle is moved by the payload's `issue.updated_at` | — | the ruling removed the consumer | — |
| 56 | **card#12239 (operator 2026-10-23): the two coordination objects carry a `scope`, and a fleet-scope object has `install_id: null` and rides the outbox as a fleet-wide row** ([§ 8.3.3](#833-the-coordination-objects), [§ 6.4](#64-ddl)) | a second object pair for the fleet's repository; or `install_id` set to the first participant's install | a second pair is two formats for one fact, the defect this document refuses everywhere; a borrowed `install_id` would put a cross-install thread in one room and make [§ 9](#9-read-side-authentication)'s future per-install ACL filter it wrongly in both directions | a consumer reads `scope` before it reads `install_id`; the ACL question for fleet-scope objects is named at `docs/design/COORD-STORE.md § 11` and decided when that ACL is |
| 57 | **card#12239 (operator 2026-10-23): the join gains a fleet arm through a second seat declaration, `roundtable_agent_name`, and the arms never cross** ([§ 8.3.3](#833-the-coordination-objects) rule 1, [§ 8.2.1](#821-the-seat-state-object)) | derive the roundtable name from the protocol agent name by a suffix rule; or a mapping table the operator keeps; or resolve fleet-scope names through `protocol_agent_name` where the strings happen to match | each is the guessed join card#7957 refused, one surface over: the only party that knows both names is the seat, and `card#7957`'s (d) says the seat declares. A string match between vocabularies is a coincidence this plane cannot check, exactly as `seat_id` equality is | two declarations per seat, two columns, two members; a fleet whose seats declare no roundtable name draws no roundtable line, which is today's render and a supported state |
| 58 | ⚠ **WITHDRAWN at r2 — moot: r1 F1/F7's thread object and client thread hold served the thread line the operator retired the same day.** The surviving part of r1 is the receipt's concurrency primitive and fault discipline (F3), now at [§ 6.12](#612-the-coordination-store) | — | — | — |
| 59 | **card#11818 part 2 (seat ruling, reversible): a seat whose last reported reporter build is behind the server's `CURRENT_REPORTER_VERSION` is BADGED `update_required` and its batches are still accepted; `MIN_REPORTER_VERSION` keeps its informational meaning and `ACCEPTED` alone refuses** ([§ 7.2](#72-this-planes-own-counters-and-badges)) | raise `MIN_REPORTER_VERSION` to the current build and refuse a lower reporter at the ingest, in the shape of D1 § 12.1 step 6's schema refusal | the operator's rule is that a seat which skipped an update is VISIBLE. A refusal empties the one surface the rule asks for: the refused seat's desk goes dark within 900 s, and under D1 § 11.5 the refusal is permanent for that batch. A badge marks the seat while it keeps reporting, the drill-down names the build it runs, and the badge survives the seat going quiet. The badge is a current comparison rather than a windowed counter because the condition has no rise to date and does not lapse | an operator finds a stale seat by reading the floor or the seat object, never from an ingest counter; a seat that is behind AND dark shows the badge on an empty chair for as long as the store still holds one of its batches, which is the honest picture; after a rebuild that finds none (dark past `batches` retention) the badge is gone with the version it was judged on, the same loss every batch-sourced reporter field carries, and no fallback is built for it. Reversible: moving `CURRENT_REPORTER_VERSION` is a release act its docblock already names, and removing the badge is a change to `Badges::SERVER` and its one comparison |
| 60 | **card#12210 (operator ruling opq-1792660567-cb5f, 2026-10-22, option A): the `seq_gap` rule runs at the ingest, once per accepted batch, over every `seq` the batch carried — stored, duplicate and ignored unknown kinds — against a received mark the ingest keeps on `seat_state`** ([D1 § 10.2](EVENT-SCHEMA.md#102-ordering-seq-and-gap-detection)) | keep the rule in the fold and give it each batch's received range (`batches.seq_min` / `seq_max`) read beside `reporter_version` | the fold visits stored rows only: a request that is all duplicates and carries no heartbeat stores no row, so the fold never visits it and its range never advances the mark — the false gap moves to the next stored row. Closing that from the fold needs a running maximum over earlier batches per event and a new index; the ingest already holds every `seq` of the batch, under the seat lock, exactly once | one more rule on the request path (a max and one count over a batch's seqs, a counter write only when a gap exists) and three `seat_state` columns in an update the transaction already makes. Not counted: a refused batch's run is still a gap; a real loss between the last batch a build that does not maintain the mark accepted and the first batch one that does accepts (the first deploy, every roll-forward or re-land after a rollback or revert) — that batch sets the mark; and a loss across an epoch change, which on a seat fed by two lanes under two epochs (one server under two spellings) is every loss there, since the mark changes on every accepted batch of the other epoch, stored rows or not |
| 61 | **Built for card#12443 (designed 2026-10-26, ruled 2026-10-27, § 14 item 18), the operator's ask: a seat's SPECIES is allocated by this plane at the seat's creation, stored on `seats.species`, unique among live seats while the list allows, then unique on the seat's floor, then least-used; kept for life; freed by retirement through the read filter** ([§ 6.13](#613-the-character-allocation--one-species-per-seat-allocated-at-creation-and-kept-for-life), [§ 6.4](#64-ddl), [§ 8.2.1](#821-the-seat-state-object)) | **(A)** keep the pure hash and re-search the salt whenever the live fleet repeats a body — the mechanism FLOOR.md § 10.4's salt bullet names; **(B)** allocate in the client — each browser picks a free species over the snapshot it holds; **(C)** a `UNIQUE` index over `(species, live)` as the guarantee; **(D)** a table of its own, `seat_characters`, with the allocation's time and the rule that fired; **(E)** a named lock (`GET_LOCK`) for the concurrency instead of the one-row mutex | (A) cannot hold the property: a salt is one pass over one roster, the fleet is unbounded and seats are minted after any search — the sandbox repeated three bodies within four days of the last re-pick, and each re-pick re-draws approved bodies (decision 73's cost, paid twice already). (B) makes two browsers disagree — the one property FLOOR.md § 3.1 holds for the character — and a reload would re-pick. (C) enforces what rules 2 and 3 deliberately relax: once the list is exhausted a repeat is correct, so uniqueness is a preference and the store must not refuse it. (D) is a second row per seat to free, join and retain for one value that is freed by the seat's own `retired_at`; a column on `seats` is freed by the predicate every read already applies, and the allocation's own time is the seat's `created_at`. (E) is a second serialisation primitive beside the row-lock form `Layouts::serialise()` already uses for the building layout, with nothing the one-row mutex lacks — the allocation rate is the seat-creation rate, re-printed by `SELECT DATE(created_at), COUNT(*) FROM seats GROUP BY 1` (a handful of creation days in a store's life, bursty), so what the mutex costs (one row lock per rare operator act) is the right size | two columns and a one-row mutex table, one row lock at seat creation — **the mutex replaced a full-scan locking read after three review rounds each found a defect in the concurrency class (r1: lock order against `issue()`'s own `uq_seat` gap lock; r2: a test asserting the absence of an error; r3: a harness in which that test could neither pass nor discriminate), at which the review's pre-committed tripwire stopped the patching and re-derived upstream: seat creation is a rare operator act, so it needs a mutex, not next-key semantics** — a `feed_version` bump so a page from before the release banners instead of drawing the key's bodies, two field rows and the bytes [§ 8.2.1](#821-the-seat-state-object)'s size table re-measures, a strict parse of the generator's list and a PHP port of its draw, each guarded against `node`; and the first stored appearance fact, which FLOOR.md § 10.4 called a disguise — it is not one, because it is stored for every seat on the one plane every browser reads, and the rest of the appearance stays a pure function of the key. Reversing it is dropping the column and the two rows and restoring `speciesOf` as the body's source, with the repeats that implies |
| 62 | **card#12451 (designed 2026-10-26, built 2026-10-28): an intern's working/idle is a per-dispatch fact the REPORTER mints and the fold stores — `calls.activity_state`, `subagents[].activity_state`, never null, `working` at open** ([§ 6.5](#65-the-fold), [§ 8.2.1](#821-the-seat-state-object)) | derive it server-side from the child calls' stored timestamps and a sweep; or a nullable member with the floor choosing a default | the server reading silence is the defect [§ 3](#3-delivery-is-not-activity) exists to refuse — it cannot tell no hooks from no delivery — where the reporter can; and a null is a third state the floor would have to draw as one of the two. `working` at open is what [D1 § 8.6](EVENT-SCHEMA.md#86-server-side-interpretation-of-open-call-state) already says of an open call | a reporter that never upgrades shows interns typing while they wait — badged `update_required`, which names the cause |
| 63 | **card#12451 — design round 2, the seat's ruling B (2026-10-27), built 2026-10-28: the fold's per-event versioning stands, and the once-per-window rule round 1 wrote into [§ 6.5](#65-the-fold)'s designed paragraph is withdrawn** | version once per fold pass, so an undone flip inside one batch never reaches the floor | the shipped `StateRecompute` recomputes after every projected event and [§ 10](#10-worked-example-the-clear-trace-folded-end-to-end) counts ten deltas for ten events; a design that contradicts the build it amends is a defect, and per-event is also what shows the shortest subagent — it walks in and turns round, which the operator's item 5 asks for — where once-per-window hid it | a flip undone inside one batch costs the floor a fade that reverses when its two deltas reach two renders, and nothing when they reach one; nothing else |
| 64 | **card#12447 (operator ruling 2026-10-26): the task-title merge gains tier 4, the seat's own in-progress to-do, between the board card and telemetry, as ONE slot per seat projected from a new wire kind whose life the REPORTER alone writes — the rules are [D1 § 6.16](EVENT-SCHEMA.md#616-todoprogress)'s, not this row's — guarded on `todo_event_time`, projected without resolving a session row, with no session rule, no quiescence clear and no clock of this plane's (re-derived on review round 3)** ([§ 4.9](#49-the-task-title-merge-and-what-is-not-specified-here), [§ 4.6](#46-every-open-fact-has-a-ceiling), [§ 6.4](#64-ddl)) | renumber the tiers 1-2-3; a 30-minute clock like tier 1's; a tier below telemetry; a per-session slot read through open session rows with a widened reopen rule (round 2's draft) | the number 2 is retired and never reused (card#9234); tier 1's clock bounds a poller's *knowledge*, and a to-do's input is an event whose session already has a ceiling; the operator's order is board card, else to-do, with the monitor keeping the action; a per-session slot imported every lifecycle rule of the session rows (round 3's M1, M2), and the reporter sees every boundary this plane would infer plus the resume it cannot | a dead session's title lives to the flusher's 90-minute silence close; an offline seat's slot stands unseen until its first event back |
| 65 | **card#12447: a seat's board-user declaration is folded into two `seat_state` columns off the seat object, checked and written into `seats.board_user_id` by the board poll's link pass under a `board_user_source` column, with the operator's command as a pin (`operator`) and a refusal (`refused`) that the pass never overrides and `--clear` as the way back to automatic; two unmapped seats contending for one user in one pass map neither; a refused CHANGED declaration clears the mapping it no longer declares; the link's failure modes are per-seat counters, not members** ([§ 2.1](#21-processes), [§ 6.4](#64-ddl), [§ 6.5](#65-the-fold), [§ 7.2](#72-this-planes-own-counters-and-badges); `BOARD-TASK.md § 4.4`) | map directly from the heartbeat at the fold; publish the declaration and its check state on the seat object; keep the command as the only writer and have the installer run it over SSH | the fold is replayable and must not write a durable input; two new seat-object members would re-measure every worked block for a fact that moves single digits of times per seat-lifetime; an installer that writes the server's store needs a server credential on every seat, which is the shape D1 § 3.3 forbids | why a declaring seat is unlinked is read in the drill-down's detail counters, not on the desk; a conflict is counted on every refused seat and resolved by a human; the one state the pass cannot see — a seat declaring a person's or a shared account, which no field of the members response marks (`account_type` does not: agent logins measure `human`, so the pass reads no account type) — is the operator's precondition at `BOARD-TASK.md § 14` item 12 |
| 66 | **card#13117 (slice S3, plan `plan-13117-seat-identity.md` § 4.1–§ 4.2): a ROOM is a record the console creates, names and retires, and a seat's room is a console act — the room move — rather than its token's issue; the authored store's "a room (an install)" ([§ 6.11](#611-the-authored-building-store--room-maps-the-layout-and-their-revisions), row 38's store) now names an `installs` row the Rooms module wrote** ([§ 4.10](#410-retirement-is-a-rendered-state), [§ 6.5](#65-the-fold), [§ 6.11](#611-the-authored-building-store--room-maps-the-layout-and-their-revisions)) | rooms minted at token issue (card#9267's derivation, which card#13117's S1 already retired); a seat's room carried in its key, so that a move re-identifies the desk | the operator's direction on card#13117: *the mapping of seat-id to a floor should take place in the admin console*; a move keyed into the identity would be a retirement plus a stranger's arrival on every connected floor, where it is one delta | a room move changes which `pm` a team repository's post resolves to (§ 8.3.3 rule 1's room arm), and the console's two warnings are the whole defence; a room is never deleted, and its key never reused |
| 67 | ⭐ **Built — card#13258 (designed 2026-11-14, `plan-13258-intern-species.md`, S1 built 2026-11-14, S2 — the floor's half — 2026-11-15; the operator ruled its Q1 (a), one pool, and Q2 (a), no cool-down), the operator's words *"I want subagents unique too (repeat is Ok once all species have been used up)"*: an INTERN's species is allocated by this plane in the fold, at the moment its dispatch row becomes an open dispatch, by [§ 6.13](#613-the-character-allocation--one-species-per-seat-allocated-at-creation-and-kept-for-life)'s rules over live seats AND open interns together, with its own seat's body excluded; stored in `intern_species`, a durable input a rebuild does not destroy, delivered as `subagents[].species`, kept for the call's life, freed by the close through the read filter; the fold takes no mutex** ([§ 6.4](#64-ddl), [§ 6.13](#613-the-character-allocation--one-species-per-seat-allocated-at-creation-and-kept-for-life), [§ 8.2.1](#821-the-seat-state-object), [§ 14](#14-open-questions-for-the-review-loop) item 18) | **(A)** a browser-side rule over the open set — moves a sibling's body when another leaves (FLOOR.md decision 47's property); **(B)** a read-time derivation on the server — the same defect, and snapshot and delta disagree; **(C)** a reservation table ahead of the fold — a fresh snapshot bought with a second writer, a second table and a sweeper for reservations whose call never came | the stored answer is the only state that makes every viewer and every reload agree and holds 47; (C) defends a hazard whose outcome the rules already admit | with one fold worker, a seat creation racing a dispatch open can allocate one species twice while species remain (the plan's § 3.4, with the query that shows it); the decision is re-opened when a second fold worker is introduced (card#7523; [§ 6.5](#65-the-fold)); a new seat's body for life is chosen around an intern's for minutes (the plan's Q1, recommended so) |
| 68 | **card#15488: the seat object gains `step`, the main agent's newest non-dispatch call since the seat's newest prompt, open or finished, derived on every recompute into one pointer** ([§ 4.11](#411-the-step--what-the-main-agents-latest-command-is), [§ 8.2.1](#821-the-seat-state-object)) | read `action` for it; store a step row written on edges (a command starts, a prompt arrives, a session ends); bound it on the step's own session's prompt; publish the call's descriptor in it | `action` is null between commands and is a helper's call while one runs; a stored row needs a writer and a guard per edge, and each is one more thing that can miss; the per-session bound leaves a dead or idle terminal's step standing while another one works; the descriptor at 200 B does not fit the message bound beside the rest | a prompt in one terminal clears the other's running step until either starts a command; a command that outlasts an offline spell reads as finished until the next one; `calls` carries one more index, written on every open |
| 69 | **card#16106: a helper's ceiling measures silence — it is renewed by the `tool.start`s that name its dispatch call as `parent_call_id`. This narrows [§ 4.8](#48-what-may-never-mint-a-state)'s rule that the member gates nothing: it still closes nothing and selects no state** ([§ 4.6](#46-every-open-fact-has-a-ceiling), [§ 4.7](#47-which-clock-each-ceiling-is-measured-from), [§ 6.5](#65-the-fold); `plan-16106-helper-ceiling.md`) | renew on `subagent.activity`; on a command's end as well; pass an inner helper's commands up to the outer one; compute the silence in the sweeper; remove the ceiling and trust the reporter's closes; have the reporter list its open helpers on each heartbeat | the start of a command is the one signal every bound, working helper sends. Activity reports are edges, so the steadiest helpers send none and most long helpers would still be dropped; a command's end and an inner helper's commands changed no measured figure; the sweeper's join reverses row 21 and leaves the Stats no column to read; without a ceiling a helper whose stop was lost never leaves; the heartbeat list is a reporter change | one more single-row write for each command a helper starts. A helper silent for an hour, one waiting for a person's permission included, still leaves, as does one whose agent was out of contact for 15 minutes; row 70 brings either back |
| 70 | **card#16148, on the operator's ruling of 2026-12-29 (`come-back`): a helper the server closed on a guess is reopened by its next command, and each absence is recorded for the stats; a session end the reporter only inferred closes no helper** ([§ 4.6](#46-every-open-fact-has-a-ceiling), [§ 4.6.1](#461-the-turn-has-no-timer-of-its-own), [§ 6.4](#64-ddl), [§ 6.5](#65-the-fold), [§ 6.6](#66-rebuild-from-the-log); `plan-16148-helper-comes-back.md`) | leave the row closed and open a second one; keep the absence on the `calls` row, or as a `seat_state_transitions` row; work it out from receipt times with nothing stored; count the absence as time on the floor; reopen on a command's end or on a `working` report as well; ask for an event newer than the close | the `call_id` is the helper's identity everywhere, so the row is the same row; a mark on it would differ from the row a rebuild makes; a receipt cannot see a quiescence; a stats figure is what the floor showed; the next command is the trigger the ruling names, and a `working` report is sent just before it by the same hook; a call's server close carries no agent's stamp to compare with | one read by unique key for each command a helper starts. A helper that died without a stop is put back by commands its reporter held through a gap, until its ceiling. One whose reporter restarted is not brought back: its commands no longer name its call |
| 71 | **card#16149, on the operator's rulings of 2026-12-29 (`keep-showing-wait`) and 2026-12-30 (`opq-1798612498-3e19`, *one sign of life per wait*): a seat that waits for a person keeps its helpers, each for one wait on one sign of life** — a launch or a command since the seat's last wait ended. **Part 3 of the sign, a command started during that wait and still running at its end, is the seat's addition after review and not the operator's words**; the operator was told its cost on 2026-12-30 and no objection is recorded ([§ 4.6](#46-every-open-fact-has-a-ceiling), [§ 4.7](#47-which-clock-each-ceiling-is-measured-from), [§ 6.5](#65-the-fold), [§ 6.6](#66-rebuild-from-the-log); `plan-16149-keep-showing-wait.md`) | the reporter names the helper that waits; the server works it out from the open commands; skip a held row and have the stats read the requests; remove the ceiling at the request and restore it at the end; exempt a waiting seat from quiescence; a time limit on the hold; an `idle` report for a waiting helper. For the sign: limit the hold to the request's session; a column for the last command's receipt; read it from the ceiling; the newest resolution as the last wait's end; one wait in a helper's life; any command the seat has not closed; no part 3 | no hook says which helper asked, and the desk's sign is the seat's; the stats read the ceiling as when the floor let a helper go, so the hold moves it; a second clock would take a helper away while its desk still says a person is needed. The request's session was measured and is not the dispatch's for a quarter of all helpers. The other readings each lose a helper that waits or keep a dead one for good | three indexed reads and one write when a helper's hour comes up beside a waiting desk and when a wait ends. A dead helper is drawn through one wait, or two, and an hour. A live one that has shown no sign of life is let go beside a waiting desk until its next command |
| 72 | **card#16149, two rulings of the seat, reversible and not put to the operator: a seat that is back from being out of contact still waiting for a person has its helpers back at its first heartbeat; and a seat whose reporting is switched off keeps no helper through a wait** ([§ 4.6](#46-every-open-fact-has-a-ceiling), [§ 6.5](#65-the-fold), [§ 6.6](#66-rebuild-from-the-log); `plan-16149-keep-showing-wait.md` § 13) | leave the helper away until its next command; exempt a waiting seat from quiescence; put back every helper lost in the outage, whatever its close. For the switch: read `link_state`; end the wait when reporting stops | a gap in contact is not an answer, and the desk already goes back to *waiting for a person*; a waiting helper starts no command, and a heartbeat is the one event a returning seat always sends. With reporting off the answer and the stop are never sent while heartbeats go on, so a hold would never end; `link_state` depends on the clock, which a replay does not have | one indexed read for each heartbeat, and one more on a seat that waits. A helper that stopped, or died in a restart of its machine, during the outage is seen to come back and leave again. One let go while reporting was off is drawn again at its next command |

---

## 14. Open questions for the review loop

Each names what it blocks, what this document does in the meantime, and what would close it. Items 1,
2, 4, 5, 10, 11 and 12 were **D1 amendment needs**: this document does not edit D1
([§ 1.3](#13-the-boundary-stated-as-a-rule)), so they were written here as requests. In every one of
the seven, D2 stated a well-defined rule of its own and said which reading it took — an amendment need
is never a reason to leave two readings live.

**All seven, and item 13's marker convention, were ruled on and landed in D1 (card#7521); each is
closed below with the D1 anchor its amendment landed at.** Where D2 had stated a reading, the
amendment adopted that reading, so no rule in this document moved — what changed is that the second
reading is gone from D1 rather than merely unused here. Items 6 and 9 remain open and are not
D1's: they need an operator answer or D3. Items 3 and 7, also not D1's, have since been closed by
operator ruling.

1. **✅ CLOSED — the flusher's `inferred_silence` `session.end` carries no `turn.end`.**
   D1 § 6.0's kind table lists `turn.end` as hook-emitted, and § 6.2's turn-closing reap is on the
   `SessionEnd` **hook** path; the flusher's 90-minute close is neither, and
   [D1 § 6.2](EVENT-SCHEMA.md#62-sessionend) now says so outright — that close walks none of the calls
   the flusher's index holds and observes no turn ending, so the server closes the turn. **Closed at** D1 § 6.2, the
   paragraph beginning *"The flusher's 90-minute `inferred_silence` close is not that path"*, which
   points back at [§ 4.6.1](#461-the-turn-has-no-timer-of-its-own). The ruling's reason is the one
   this item offered: a hook-path exception on the flusher buys nothing the idempotent server close
   does not already provide. Nothing in this document changes.

2. **✅ CLOSED — the orphan timeout runs on the server's `received_at`.**
   D1 § 8.6 says "record `started_at = event_time`" and § 12.5 gives the ceilings; neither said whose
   clock the 15/60-minute ceiling ran on, and on a seat skewed +10 minutes the two readings differ by
   the whole ordinary ceiling. **Closed at** [D1 § 12.5](EVENT-SCHEMA.md#125-late-completions-and-orphan-timeouts):
   both ceiling rows now name the clock and the paragraph below the table states the reason this
   document gave — `started_at = event_time` is right for a *duration* and wrong for a *ceiling*,
   because seat clock skew must not move a server ceiling. It matches
   [§ 4.7](#47-which-clock-each-ceiling-is-measured-from), so no rule here moves.

3. **✅ CLOSED — the proposal's three-tier status fallback, and the board producer.** ⭐ **Operator
   ruling, 2026-09-14:** *"close"*. **What it changes:** the item's last open part, the proposal's
   tiers, closes without the proposal's text. The definition is the task-title merge `card#7582`
   settled — [§ 4.9](#49-the-task-title-merge-and-what-is-not-specified-here)'s tier 1 over tier 3,
   numbered non-contiguously because tier 2 was retired on `card#9234` — and this document still
   does not invent the proposal's tiers. **What remained was a build item rather than an open
   question** — the board poller — **and it is built** (`card#11289`); `BOARD-TASK.md § 10` names the
   conditions that keep tier 1 dark until an operator configures it. **History:**
   `docs/PLAN.md § 2` assigns D2 a three-source merge and names a "three-tier status fallback from the
   proposal"; the proposal is not in this repo and this document **does not invent its tiers**
   ([§ 4.9](#49-the-task-title-merge-and-what-is-not-specified-here)). ⚠ **All three of this item's producer
   questions have closed since it was written, by three different acts.** *(a)* The GitHub producer was designed —
   [D1 § 18](EVENT-SCHEMA.md#18-the-coordination-event-producer) — and this document carries its read
   surface at [§ 8.3.3](#833-the-coordination-objects). *(b)* ⭐ **Tier 2 was then RETIRED outright by
   operator ruling, card#9234 (2026-09-10)**, which took the tier-2 join with it: the join was needed
   because a GitHub-sourced *title* had to reach a desk, and there is no longer such a title. The
   agent-name→`seat_id` declaration `card#7957` ruled was still wanted — for the **thread line**, which
   is [D3 § 5.7](FLOOR.md#57-the-coordination-thread-line)'s and not this merge's — so it was not
   closed here, it moved off this item, and it was **built on the server's side on `card#9296`, and on
   the reporter's on `card#9375`**
   ([§ 8.2.1](#821-the-seat-state-object), [§ 8.3.3](#833-the-coordination-objects)). *(c)* ⭐ **The LAST third closed on `card#7582`: the board
   producer is designed**, in [`docs/design/BOARD-TASK.md`](BOARD-TASK.md), and the ruling this item
   asked for is that it is a **document of its own** — which is where
   [§ 1.2](#12-non-goals--stated-so-an-implementer-cannot-widen-scope-in-good-faith) had already put
   it. **Blocks:** nothing here any longer — tier 1 has a producer; what it does not have is a BUILT
   one, and `BOARD-TASK.md § 10` names the three conditions that keep it dark and how each one
   reads. A floor built today still shows telemetry-derived titles only, now for that reason rather
   than for want of a design. What was left after *(c)* was the proposal's text, and the operator's
   2026-09-14 ruling closed the item without it.

4. **✅ CLOSED — `D2-MUST` #4's ordering key gained `seq_epoch`.**
   The key was written `(event_time, seq)`; `seq` restarts at a new epoch, so the two-part key was
   not total across a reset. **Closed at** [D1 § 12.6](EVENT-SCHEMA.md#126-the-five-d2-must-constraints)
   row 4, which now reads `(event_time, seq_epoch, seq)` and states that it reduces to the old key
   whenever the epoch is constant; D1 § 10.2's out-of-order row moved with it, so the key has one
   spelling in D1 rather than two. This document's comparator ([§ 6.5](#65-the-fold)) is now the
   literal reading of the constraint rather than a refinement of it.

5. **✅ CLOSED, RE-DERIVED on card#9491 — the badges are windowed at 24 h.** This item first closed as
   *sticky-until-restart is intended*, on D1's statement that the counters are monotonic since flusher
   start, so a restart would clear a member. The reporter's code persisted them across restarts in
   `state.json`, so that premise was false and a member raised once stayed raised for the life of the
   seat. The operator ruled on 2026-09-14 (card#9491): the counters keep persisting, because a
   monotonic total makes "it rose" unambiguous and a reset would read as a drop to zero, and every
   counter-derived badge is raised while its counter **rose within the last 24 h**. **Closed at**
   [D1 § 9.3](EVENT-SCHEMA.md#93-degradation-counters) for the reporter's members and
   [§ 7.2](#72-this-planes-own-counters-and-badges) for this plane's. **No wire change**: the array
   keeps its type and members, and the totals ride `counters` as before.

6. **⇢ Operator — backups for the store, and where the sandbox's MariaDB lives.**
   [§ 6.10](#610-durability-posture) argues that backups are an operational choice rather than a
   correctness requirement, because everything but `events` is rebuildable and `events` expires in 14
   days. That is a recommendation, not a ruling. Separately: prod's store is local to the prod host
   (D-15's 2026-09-14 amendment), but D-13's **sandbox** instance may land on a shared box — if it
   does, the pinned names of [§ 6.2](#62-database-names-pinned-and-published) are load-bearing rather than precautionary.
   **Blocks:** provisioning (D-15). **Closes it:** two operator answers.
   ⚠ **Raised, not closed, by card#9208's reversal (2026-09-12):** the store now also holds the
   authored room maps and the building layout ([§ 6.11](#611-the-authored-building-store--room-maps-the-layout-and-their-revisions)), which no replay re-derives
   and which [§ 6.10](#610-durability-posture) now names as the second irreplaceable population — so the
   backup answer this item asks for covers everything an operator ever drew, not fourteen days of
   history. The console's export is the operator's own copy in the meantime, and it is a copy someone
   has to remember to take.

7. **✅ CLOSED — fleet-read is all-or-nothing, for now.** ⭐ **Operator ruling, 2026-09-13.** Any
   MFA-authenticated user and any `fleet_read` token sees every install
   ([§ 9](#9-read-side-authentication)). **What it changes:** nothing in the design. It confirms the read
   § 9 already specified, so the stream handler's per-subscriber filter
   ([§ 8.3](#83-the-websocket-delta-feed)) keeps admitting everything and no ACL is built.
   **Reopens:** before a second organisation's install reports in. The price of the ACL that reopening
   would buy stays here so it is not re-derived, as three edits. First, the handler's one
   per-subscriber filter becomes a predicate over `feed_outbox.install_id` — the **room** key since
   card#13117, `unassigned` for a roomless seat's rows (card#9287 moved the attachment point there from
   a channel per install), and that predicate is also the filter
   [§ 8.7](#87-the-building-surface--the-layout-the-room-maps-and-the-message-that-says-one-changed)'s
   `room.map` needs, because it carries another install's `install_id`. Second, a product answer for
   the fleet-wide `fleet{}` that `feed.heartbeat` and `fleet.health` carry (the `NULL`-`install_id`
   rows), which is a design question and not a filter. Third, per-caller filtering of `installs[]` on
   the fleet-wide snapshot and health endpoints, which take no per-install parameter
   ([§ 8.2](#82-rest)).

8. **✅ CLOSED — a D2 verifier exists and ships with this document.**
   `tools/design/verify-fleet-state.py` mechanises **fourteen** guard classes (G1–G14), listed with their
   status in [§ 12](#12-every-number-and-where-it-comes-from); it is a separate script and D1's two
   verifiers are unmodified. It runs green on this document, and every check in it has been watched
   failing against a planted defect.

   **That last sentence was written once before it was true, and the correction is the useful part of
   this item.** A later review planted defects against the checks rather than against the document and
   found **two that could not fail**: the [§ 12](#12-every-number-and-where-it-comes-from) check was a
   bare substring search over the cited section, so `2 s` could be restated as `7 s` and pass on the
   `7` inside "~70 minutes"; and the Appendix A check built its cited-section set from the whole row,
   so this document's own `§ 6.4` links satisfied a requirement to cite **D1** § 6.4. Both are
   repaired — the first matches a whole numeric token with its unit and then **perturbs it to prove
   the match can fail for that row**, the second reads only D1-attributed positions — and both were
   re-planted red before this sentence was rewritten. A check that has been watched failing is
   evidence; a check *described* as having been is not.

   **Two things were left open here, and one of them has since closed.** First, the obligation
   table's *semantic* population: **fourteen** of Appendix A's twenty-nine rows cited D1 sections that
   carried no `D2` marker, so they were not re-derivable by grep. **That is closed** — item 13's
   marker convention landed in D1 § 1 and was applied at every position this appendix cites, the tool
   derives the split from those obligation markers, and the manual remainder is **one row**, printed
   per run. Second, the [§ 12](#12-every-number-and-where-it-comes-from) check prints a **residue**:
   the numbers for which some other value would also have matched at the definition site, mostly one-
   and two-digit values in sections that are full of them. The residue is printed on every run instead
   of being folded into a pass count, because a count of vacuous passes reports where the searcher
   stopped. **That one stays open:** nothing cheap closes it — it is a property of prose, and it is
   stated so a reader knows which rows the gate is holding.

9. **⇢ Review — the `subagents` cap of 8.**
   It is a rendering judgement made in a state document because it bounds the wire object
   ([§ 8.2.1](#821-the-seat-state-object)). If D3 wants a different number the cap moves and the
   worst-case byte figure moves with it — measurably now, because the worst case is a published block
   ([§ 8.3.2](#832-worked-worst-case-delta)) and each further subagent adds a **measured 319 B** —
   the block's own element, **318 B** serialized, plus its comma separator — against **403 B** of
   spare under the 8 KiB bound (D3 § 8.1 carries the re-derived table). ⌊spare ÷ 319⌋ more therefore fit and one more does not: **the cap could
   reach 8 plus that many** — [D3 § 8.1](FLOOR.md#81-the-cap-stays-at-8--the-arithmetic-and-the-reason)
   carries the figures as measured now and re-derives them on every run — and the next element
   **breaches** the 8,192 B bound the same sentence invokes. An earlier revision of this item offered ~16, which
   is the wrong side of the boundary it exists to locate. **Closes it:** D3's drill-down design.

10. **✅ CLOSED — a clean turn's `idle` survives its session's `session.end`.**
    D1 § 6.4 stated the idle rule as a property of the `turn.end` and said nothing about what a later
    `session.end` did to the state it minted. Both readings were defensible and they differ on the
    most ordinary path there is — a seat that finishes and the operator types `/exit`. **Closed at**
    [D1 § 6.4](EVENT-SCHEMA.md#64-turnend), inside the `D2-MUST` #1 block: the idle rule reads two
    facts off the `turn.end` and a `session.end` falsifies neither, so the state survives. D1 also
    distinguishes it from the `stalled` exits in the same block, which clear a refused state rather
    than a finished turn — the reading collision this item did not name. Matches
    [§ 4.3](#43-the-derivation-function) decision 34.

11. **✅ CLOSED — `mzr_` is in D1 § 7.3 rule 3's regex.**
    This document mints a second Mezzanine credential prefix for the read plane
    ([§ 9](#9-read-side-authentication)); D1's known-prefix sanitizer enumerated `mzn_` only, so a
    read token appearing in a descriptor would have passed that rule unredacted. **Closed at**
    [D1 § 7.3](EVENT-SCHEMA.md#73-redaction-rules-applied-in-this-order) rule 3, and the rule-7
    backstop paragraph that enumerated `mzn_` alone moved with it — a fix in the pattern and a
    restatement of it left stale would have been the same defect twice. Reachability was low either
    way (D1 § 7.1's allowlist runs first); it was filed rather than worked around because
    [§ 1.3](#13-the-boundary-stated-as-a-rule) requires it, and filing it is what got it fixed.

12. **✅ CLOSED — the server's badges are a separate vocabulary, stated once in D1 § 12.7.**
    § 9.3's member table is "the field's value set" and its closing note said `seq_gap` is a
    server-derived badge that is **not** a member; § 12.7's `seq_gap` row said "seat badge `lossy`"
    and § 10.2 said the server "renders the seat `lossy`". They could not both hold. The ruling took
    § 9.3's reading, which is this document's ([§ 7.1](#71-d1s-server-side-counters--where-they-live),
    decision 36). **Closed at** [D1 § 12.7](EVENT-SCHEMA.md#127-server-side-counters) — and by the
    **second** of the two closes this item offered, not the first: rather than re-word the `seq_gap`
    row alone, D1's § 12.7 preamble now states as a class that every badge that table names belongs
    to the server's own vocabulary and none is a member of § 9.3's array. That disposes of the
    `seq_collision` and `batches_refused.<error>` rows this item flagged in the same breath, which a
    row-by-row fix would have left standing. The `seq_gap` row and D1 § 10.2's two bullets were
    re-worded under it.

13. **✅ CLOSED — D1 § 1 declares the marker convention, and the tool now derives the split from it.**
    [Appendix A](#appendix-a--every-d1-obligation-and-where-it-is-discharged) used to be re-derivable
    by tool only for the obligations D1 spelled `D2` anywhere in their section; S29 is one D1
    addresses to "a consumer" instead, and it was missed by exactly the grep that finds the others —
    its D1 section carries the marker elsewhere, which is why a section-level coverage check stayed
    green over it. **Closed at** [D1 § 1](EVENT-SCHEMA.md#1-non-goals), the storage-schema row:
    `D2-MUST` for the five numbered constraints, and a **`D2:`** prefix or a *constraining D2* note
    for every other consumer-addressed obligation, **on the obligation sentence rather than somewhere
    in its section** — applied across D1 at every position this appendix cites.
    `tools/design/verify-fleet-state.py` now derives the split from those obligation markers instead
    of from any mention of D2, **and fails on a section that mentions D2 without marking which
    sentence is the obligation** — the S29 shape itself, which the old derivation reported clean
    over. The manual sweep is **one row**, not fourteen: **S25**, whose D1-source column names a
    decision-register row rather than a section number, so no marker convention in D1 can reach it.
    The tool prints that residue per row on every run rather than folding it into a pass count.

14. **✅ CLOSED (card#12239, 2026-10-23) — the slice that designs the coordination store is
    [§ 6.12](#612-the-coordination-store): the counters' home ([§ 7.1](#71-d1s-server-side-counters--where-they-live))
    and the digest's bound (14 days against GitHub's documented 3-day redelivery reach,
    [§ 6.7](#67-retention-and-purge)) are answered, and the snapshot half is answered by its absence:
    the operator ruled the same day that the floor holds no coordination state, so there is no stored
    thread to serve and no client that would draw one ([§ 13](#13-decisions-taken-revisable-at-review)
    row 53). The item's text stays as the record of what was owed:** ⇢ The slice that designs
    the coordination store — a snapshot half for the coordination objects.
    [§ 8.3.3](#833-the-coordination-objects) puts both objects on the delta feed and on no REST
    surface, because a snapshot is a read of stored state and that store is
    [D1 § 18.13](EVENT-SCHEMA.md#1813-what-this-section-does-not-establish)'s named later slice.
    **Blocks:** a floor that has just connected, which draws no thread line until the next post on a
    thread — and, transitively, any render that needs to know a thread is *currently* open rather than
    that it was opened while this client was listening. **Closes it:** that slice, which owes three
    things this one deliberately does not answer — the store and its retention (and with it *which
    threads are current enough to serve*), a home on [§ 7.1](#71-d1s-server-side-counters--where-they-live)'s
    plane for the receipt route's counters, and a stated bound on the idempotency digest. ⚠ **The last
    two are D1 § 18.13's own last two rows, addressed to that slice by name; this item is where they
    are visible from this document rather than only from D1.** If the objects are then served over
    [§ 8.2](#82-rest)'s REST surface, D1 § 18.7's enum-classification obligation attaches at that
    publication — the trigger is the act, not a review round.

15. **✅ CLOSED — no: a machine consumer may not hold the stream, for now.** ⭐ **Operator ruling,
    2026-09-13.** The known machine consumer polls REST at a cadence of minutes and is served exactly
    that way. **What it changes:** nothing is built. [§ 9](#9-read-side-authentication)'s surface table
    keeps *the stream, from a machine consumer* at **not supported**, and the refusal now rests on this
    ruling. It no longer rests on a missing revocation story: card#9287's stream re-checks its session
    every 15 s and could re-check an `mzr_` token against `feed_tokens.revoked_at` on the same tick.
    **Reopens:** a machine consumer that needs fleet state faster than REST polling gives it. A yes would
    cost one FPM worker pinned per machine consumer under R2's arithmetic, a 120 req/min token limit
    that bounds nothing on a stream, and the all-or-nothing fleet read (item 7) granted to a credential
    rather than a person. It would land as one row in § 9's surface table, the token re-check on the
    tick, and a per-token stream cap, in one change.

16. **✅ CLOSED — a connected page keeps its operator signed in.** ⭐ **Operator ruling, 2026-10-26
    (card#12434):** *"As long as the browser is connected, the login should not time out."* It had been
    deferred on 2026-09-13 until the floor existed, with a kiosk credential as the likely shape. The ruling
    knowingly spends the idle-expiry property this item used to protect: a page left open and connected
    stays signed in for as long as it stays connected. **What it changes:** while its stream is
    connected, the client asks for `GET /api/session/keepalive` once every quarter of `SESSION_LIFETIME`,
    and that request refreshes the session row and re-issues the cookie.
    [§ 9](#9-read-side-authentication) states the mechanism and why the 15 s tick still writes nothing.
    **What still expires:** a closed tab's session, `SESSION_LIFETIME` after its last request; and a
    session the keepalive cannot reach, on a page whose browser cannot reach the server. Logout, a
    password reset and a retired account still end an open stream within the 15 s re-check. ⚠ The
    lifetime is **this application's configuration, not a constant**: it is `SESSION_LIFETIME` in
    `server/.env`. The page carries it to the client, so a deployment that changes it changes the
    keepalive interval with it.

17. **✅ CLOSED (card#9300, 2026-09-13, operator ruling D15: decide it when the feed is built) — what ends a
    stream that misses `fleet.reload`: the deploy SIGTERMs it, found through the stream pool's status.**
    [§ 2.1](#21-processes)'s feed-reload row states the mechanism and [§ 8.3](#83-the-websocket-delta-feed) R2
    the pool it needs; `bin/deploy.sh`'s `drain_previous_streams` is the build, and its selftest drives it
    both ways (a stream the previous release opened is ended, one younger than `fleet.reload` is not, and the
    release's own deploy.sh with the kill cut out leaves it running). **Measured before it was written**, on
    the sandbox host, against a throwaway non-root `php-fpm8.5` master serving this route behind a throwaway
    Apache with the host's vhost shape — never the live pools:
    - **The listing identifies a stream by its START, not its URI.** Behind the front controller every request
      in `pm.status_path`'s full listing is `request uri=/index.php`; a `Running` request whose `request
      duration` exceeds the time since `fleet.reload` was written is one that began before it, and in a
      DEDICATED pool that is a stream — which is why R2's dedication is a premise of this mechanism and not
      only of F20.
    - **The status must be read over `pm.status_listen`**: with every worker pinned, the pool's own socket
      queued the status request until a 5 s timeout; the listener answered in 0.17 s (R2).
    - **SIGTERM from the pool's user ends the worker at once, and the master replaces it**: FPM logged `child
      … exited on signal 15 (SIGTERM)` then `child … started`, and the listing showed the fresh worker idle.
    - **What the client sees**: the stream simply stops, with no `feed.close` — curl reported the transfer cut
      (`exit 18`, *transfer closed with outstanding read data remaining*) on one run and a clean end (`exit 0`)
      on the real route through the proxy on another. Either way it is the unexplained end
      [FLOOR.md § 9](FLOOR.md#9-failure-paths-and-their-observables) F3 routes to reconnect, which is correct
      for a stream whose consumer had stopped taking messages.
    - **The ordinary path, for contrast**: `mezzanine:feed-reload` under an open stream delivered `fleet.reload`
      2.5 s after the command started and `feed.close{reason:"reload"}` 0.03 s later; the stream ended, and
      the command returned after it had.
    ⚠ **Not measured, and named:** the live pool workers under this host's ROOT master carry real, effective
    and saved uid 1002 (read from `/proc`, nothing signalled), which is what `kill(2)` checks — but the
    respawn was exercised under a non-root master only; and no browser was driven, so what an `EventSource`
    does with the cut transfer is DOCS-CITED (a network error, WHATWG HTML § *Server-sent events*), not seen.

18. **✅ CLOSED — the character allocation, card#12443
    ([§ 6.13](#613-the-character-allocation--one-species-per-seat-allocated-at-creation-and-kept-for-life),
    [§ 13](#13-decisions-taken-revisable-at-review) row 61): the operator's ruling of 2026-10-27, *"I accept
    your recommendations for all questions"*, and the build followed it the same day.** Each question below
    is closed on the recommendation it carried, stated after it as **Ruled**. The record as it was put — the
    questions only the operator could answer, a new mechanism being ask-first (`USER-GATING.md § 2g`):
    - *(1)* **The migration's change set.** On the sandbox population read on 2026-10-26, the two-pass
      backfill ([§ 6.13](#613-the-character-allocation--one-species-per-seat-allocated-at-creation-and-kept-for-life))
      moves exactly the later-created member of each colliding pair the evidence paragraph counts — three
      seats, put to the operator by name on card#12443 and re-printed by the migration's table — and every
      other live seat keeps its draw; a seat already retired is written today's draw, labelled so.
      The migration prints the same table when it runs. **Recommendation:** accept — it is the operator's own
      rule (*keep the earlier, move the later*) applied to the repeats the floor shows today, and nothing
      else moves. **Ruled: accepted** — the three moves exactly as card#12443 lists them.
    - *(2)* **A floor composed after its seats were allocated — which is the ordinary order.** An install
      exists from its first seat's token issue and is placed on a floor in the console afterwards, so rule 2
      reads *the install alone* for every new install, and rule 4 keeps the species for life. While the live
      fleet is smaller than the species list this costs nothing: rule 1 keeps every live seat distinct
      fleet-wide, whatever floor it later joins. Once it is larger, a floor composed later can hold two
      seats of one species that were each allocated under rule 2 against a smaller floor. Three answers
      were weighed: *(a)* accept it, visible on the floor, with no mechanism (the recommendation);
      *(b)* have the layout's save **name** the duplicates it would compose, as a notice and never a
      refusal — a layout write already computes every room's extent and could read the species beside
      it, one more notice on a page that has them; *(c)* re-allocate the later-created member when a
      layout composes a duplicate — refused outright, because it breaks rule 4, and a seat changing body
      because a room was placed is the surprise the ask forbids. **Recommendation:** *(a)* now, *(b)* as
      its own card the day a real floor shows it — the condition is a live fleet larger than the species
      list (`SPECIES_KEYS.length`), which the sandbox's is not. **Ruled: *(a)*** — accepted and visible, with
      no mechanism; *(b)* is not built.
    - *(3)* **Whether the console shows the species.** The design lists it beside each seat on the agents
      page, live and retired (a seat retired before the migration labelled *today's draw*), read-only, so
      the allocation can be read without a floor open. **Recommendation:** yes, and no edit control — an
      operator who wants a seat to be a different creature is asking for the re-allocation rule 4 refuses,
      and that is a new ruling, not a button. **Ruled: yes, read-only** — the agents page lists each seat's
      character, live and retired.
    - *(4)* **Does a moved agent keep its character?** A seat whose config comes to name a different
      `(install_id, seat_id)` is a new seat under D1 § 3.1's identity rule, so the design allocates it a
      body of its own and the old row keeps its species until an operator retires it — after which that
      species is free, and the new seat holds whatever it drew. Two ways to carry a body across were
      weighed: *(a)* an operator act on the console, *transfer this retired seat's character to that seat*,
      which is a second writer of `seats.species` and a re-allocation of the receiving seat — the thing
      rule 4 forbids, made deliberate; *(b)* nothing — the move is a re-identification, and a re-identified
      desk starts over, as its slot does ([FLOOR.md § 3.1](FLOOR.md#31-the-keys-and-why-they-are-the-only-ones)).
      **Recommendation:** *(b)*; *(a)* is one operator act and one column write if the operator wants it,
      designed as its own card, and the retire-then-reissue order is what makes the old body available.
      **Ruled: *(b)*** — a moved agent is a new seat and gets a new character, with no carry-over.
    - *(5)* **Does an intern count as an agent for uniqueness?** [FLOOR.md § 10.4](FLOOR.md#104-the-art-direction-as-a-specification)
      quotes the operator's earlier ruling — *"each agent and subagent needs their own appearance and
      personality"* — and this design allocates a body to **seats only**: an intern keeps decision 54's
      rule (a body that is never its seat's delivered one, siblings told apart by colourway, face and what
      they wear, and a repeated body among siblings the common case). The reason is what an intern is:
      keyed per dispatch (`seat~<call_id>`, a fresh ULID), alive for minutes, with no row of its own to
      allocate against — a stored allocation per intern is a write on the ingest's request path at every
      `subagent.spawn` and a free at every `subagent.stop`, on a population that churns daily where seats
      churn on an operator's act: the two rates are re-derived by `SELECT DATE(received_at), COUNT(*) FROM
      events WHERE kind = 'subagent.spawn' GROUP BY 1` against `SELECT DATE(created_at), COUNT(*) FROM
      seats GROUP BY 1`, which on the sandbox store on 2026-10-27 read spawns in the tens to low hundreds
      on each of the preceding seven days against seat creations on five days of the store's life. The alternative weighed: a per-desk allocation computed in the
      client over the open `subagents[]`, pure over that set — which moves a sibling's body when another
      sibling leaves, the exact property decision 47 keyed interns per call to prevent.
      **Recommendation:** no — seats are agents for this rule, interns are not, and the ask's own words
      (*"a unique character for each new agent"*) are about seats; if the operator wants interns distinct
      among siblings too, that is the client-side set rule above, designed as its own card with decision
      47's cost stated. **Ruled: no** — interns are not agents for the rule, and keep re-drawing away from
      their seat's delivered species.
      ⭐ **Reversed by the operator on 2026-11-14 (card#13258):** *"I want subagents unique too (repeat is Ok
      once all species have been used up)"*. The design is `docs/design/plan-13258-intern-species.md` and the
      rule is [§ 6.13](#613-the-character-allocation--one-species-per-seat-allocated-at-creation-and-kept-for-life)'s
      card#13258 paragraph: the server allocates and stores an intern's species at its dispatch's open, over
      seats and interns together — not the client-side set rule weighed here, which would have moved a
      sibling's body — so decision 47's property is held by a column. The cost this item weighed (a write on
      the ingest path at every spawn) is paid: one row in `intern_species` per dispatch open, beside the insert
      the fold already makes, and two plain selects; the plan's § 6 prices it and § 3.4 names what the fold's snapshot
      cannot guarantee.

---

19. **⇢ Review — the intern activity member's one open point (card#12451, designed 2026-10-26, built 2026-10-28).** The
    seat-detail response ([§ 8.2.3](#823-the-seat-detail-response)) lists every open dispatch call uncapped;
    the member rides each dispatch call of it, so the drill-down can say `working` / `idle` past the cap. What
    it does not carry is **when** the state was entered: no `activity_since`, because the floor renders no
    age for it and a stored instant nobody renders is a column that drifts. If a consumer appears that wants
    *idle for how long*, the instant is the event's own `event_time`, already in `events`, and the column is
    one migration — stated as the trigger, not built.

## Appendix A — every D1 obligation, and where it is discharged

[D1 § 12.6](EVENT-SCHEMA.md#126-the-five-d2-must-constraints) carries **five numbered `D2-MUST`
constraints**. D1 also addresses this document in **thirty-four** further places — a `D2` mention, a
"constraining D2" note, a server-side rule that only this plane can implement. All of them are
enumerated here, because an obligation a downstream document did not notice is indistinguishable from
one it declined. The two counts above and the two tables' row counts are checked against each other by
`tools/design/verify-fleet-state.py`, so a row added to a table and not to a sentence reds the gate.

**The population had two halves and only one was machine-derivable; D1's marker convention has since
collapsed the gap, and the remainder is stated because that is where the last miss was.**
**Thirty-three** of the thirty-four cite a D1 section carrying a marker on the obligation sentence
itself — `D2-MUST`, a `D2:` prefix, or a *constraining D2* note, the convention
[D1 § 1](EVENT-SCHEMA.md#1-non-goals) declares; the remaining **one** is S25, whose D1-source column
names a decision-register row rather than a section number, so no marker anywhere in D1 can reach it.
Both counts are re-derived by `tools/design/verify-fleet-state.py` on every run — from D1's own
obligation markers and from this table's D1-source column — rather than counted by hand, because an
earlier revision of this paragraph claimed twenty-eight and one *against a real fourteen-row manual
half*, and it was that understatement, not the sweep, that
[§ 14](#14-open-questions-for-the-review-loop) item 8 scoped its closure by. The figure is twenty-nine
and one now; the difference is that a tool derives it and prints the remaining row by name.

**The tool checks two directions now, and they are different properties.** The first is coverage: every
D1 section carrying the marker is cited by some row below, from a position this document attributes to
D1 — never from the "Discharged in" column, whose `§ n` links are D2's own sections and which used to
satisfy the requirement by collision. The second is the convention itself: a D1 section that mentions
D2 **without marking which sentence is the obligation** is now a failure. **S29 is why the second one
exists.** Its obligation line carried no marker — D1 § 6.2 addresses it to "a consumer" — even though
§ 6.2 elsewhere carried one, so the grep that finds the others walked past it three times while a
section-level check stayed green over it; coverage was satisfied by a different row citing the same
section. That shape now reds. What is left is the one row no marker can reach, S25, which the tool
prints by name on every run rather than reporting a clean over it.

### The five numbered constraints

| # | Obligation | Discharged in | Tested by |
|---|---|---|---|
| **1** | *(D1 § 12.6, restated at § 6.4; the worked flow that exercises it is D1 § 8.7, replayed at [§ 10](#10-worked-example-the-clear-trace-folded-end-to-end))* **Idle only from `turn.end(stop_hook, aborted_call_ids == [])`**; every other ending is `unknown`, except `api_error` → `stalled` carrying `api_error_type`; `failed` does not block idle, `interrupted` does; `stalled` clears on the next `turn.start`, that session's `session.end` (incl. `inferred_silence`), or leaving live, and then renders `unknown` | [§ 4.3](#43-the-derivation-function) rule 4 (the only idle rule), [§ 4.4](#44-activity-states-every-entry-and-exit-edge) `stalled` (all three exits, each recording `stalled_cleared_by`), [§ 4.5](#45-link-states) (leaving live **clears** the flag at 300 s — a sweeper rule, not a render mask, so a returning seat cannot re-assert it), [§ 8.2.1](#821-the-seat-state-object) (`api_error_type` is a **wire field**, not only a `sessions` column), [§ 4.8](#48-what-may-never-mint-a-state), [§ 10](#10-worked-example-the-clear-trace-folded-end-to-end) | [AT-D2-1](#at-d2-1-idle-is-minted-by-exactly-one-rule), [AT-D2-2](#at-d2-2-the-clear-trace-mints-no-idle), [AT-D2-6](#at-d2-6-stalled-is-a-state-with-three-exits) |
| **2** | **`stale` (300 s) and `offline` (900 s) are visibly degraded rendered states, never `idle`**, and a seat with `degraded` non-empty renders its badge | [§ 4.2](#42-render-precedence) (short-circuits above the activity axis), [§ 4.5](#45-link-states), [§ 7.3](#73-how-the-reporters-own-counters-are-handled) | [AT-D2-3](#at-d2-3-stale-offline-and-disabled-are-rendered-never-idle) |
| **3** | **Per-event dedup on `(install_id, seat_id, event_id)`, 10-day window, exceeding the 8-day spool residency** | [§ 6.4](#64-ddl) `events.uq_dedup`, [§ 6.7](#67-retention-and-purge) (the chain, and why retention is the window's real floor) | [AT-D2-17](#at-d2-17-dedup-retention-and-the-chain-between-them) |
| **4** | **Transitions ordered by `(event_time, seq)`, never arrival order; `received_at` the only clock for liveness, retention and cross-seat comparison; a repeated `(seq_epoch, seq)` with differing `event_id`s counted as `seq_collision`, not silently applied** | [§ 6.5](#65-the-fold) (the LWW comparator, with `seq_epoch` inserted — a refinement, filed at [§ 14](#14-open-questions-for-the-review-loop) item 4), [§ 4.7](#47-which-clock-each-ceiling-is-measured-from), [§ 6.7](#67-retention-and-purge), [§ 7.1](#71-d1s-server-side-counters--where-they-live) | [AT-D2-11](#at-d2-11-out-of-order-batches-converge), [AT-D2-18](#at-d2-18-seq-gaps-collisions-and-epoch-resets-are-visible) |
| **5** | *(D1 § 12.6, stated in full at D1 § 6.13 with its resolution edges)* **Blocked only from `attention.request`, cleared only by its matching `attention.resolved` (by `request_id`), the session ending, or a session of the seat starting with `source` `startup`, `resume` or `fork` — never by a clock and never by the seat going quiet; no second predicate over `notification_kind` is needed or wanted** | [§ 4.4](#44-activity-states-every-entry-and-exit-edge) `blocked` (all three exits, and the rows that say leaving live, offline quiescence and time are **not** exits — card#9527), [§ 4.5](#45-link-states) (the leaving-live clear touches the `stalled` flag only), [§ 4.3](#43-the-derivation-function) (precedence rule 1), [§ 6.4](#64-ddl) (`notification_kind` has three members and no `other`) | [AT-D2-5](#at-d2-5-blocked-has-an-exit-including-when-the-exit-event-is-lost) |

### The thirty-four further obligations

| # | D1 source | Obligation | Discharged in |
|---|---|---|---|
| S1 | § 1 non-goals | D2 owns the storage schema, retention and state model; D1 says what arrives and what it means | [§ 1.1](#11-what-this-document-owns), [§ 1.3](#13-the-boundary-stated-as-a-rule) |
| S2 | § 2.3, § 10.2 | The `(seq_epoch, seq)` ordering key is load-bearing; a collision is counted and badged, never assumed away | [§ 6.5](#65-the-fold), [§ 7.1](#71-d1s-server-side-counters--where-they-live) |
| S3 | § 6.4, § 8.6 | `stalled` is a rendered state of its own, carrying `api_error_type` for the drill-down — never folded into `unknown` | [§ 4.4](#44-activity-states-every-entry-and-exit-edge), [§ 8.2.1](#821-the-seat-state-object) (the `api_error_type` **field row**, in the worked snapshot, asserted by [AT-D2-6](#at-d2-6-stalled-is-a-state-with-three-exits) against the wire object) |
| S4 | § 6.12, decision 36 | `notification_kind` has three members and no `other`; D2 must not build a render branch nothing can reach | [§ 6.4](#64-ddl) (the `ENUM` is three members), [§ 4.4](#44-activity-states-every-entry-and-exit-edge) |
| S5 | § 8.2 | A `lifo_tool_name` match of a call the reporter still holds can swap two concurrent same-tool calls' ids and durations but never counts or outcomes, so the idle rule is unaffected — and the match quality must stay legible. A guess for a call no longer held can end a running one; from reporter `0.11.13` only a close with no reference is guessed | [§ 4.8](#48-what-may-never-mint-a-state), [§ 6.4](#64-ddl) (`calls.match_kind` stored and rendered) |
| S6 | § 8.3 | A reap that ends a session emits `attention.resolved(session_ended)` **after** the boundary event; D2 needs that exit edge | [§ 4.4](#44-activity-states-every-entry-and-exit-edge) `blocked` exits |
| S7 | § 8.6 | The server ledger's seven rules: open on `tool.start`; `duplicate_open`; close on `tool.end`; **override** a `tombstone_ref` close over an abort; create-closed and never reopen on a late `tool.start` (`late_open`); orphan-close server-side; any open call ⇒ `working` | [§ 4.3](#43-the-derivation-function) rule 3, [§ 4.6](#46-every-open-fact-has-a-ceiling), [§ 6.5](#65-the-fold), [AT-D2-11](#at-d2-11-out-of-order-batches-converge), [AT-D2-16](#at-d2-16-server-side-closes-write-no-wire-events) |
| S8 | § 8.6 | The ledger is **seat-scoped and models no agent scope**; `agent_scope` and `parent_call_id` are labels the server never reaps on; `parent_call_id` renews the ceiling of the dispatch it names, and reopens one the server closed on a guess | [§ 4.8](#48-what-may-never-mint-a-state) (last row), [§ 6.4](#64-ddl) (stored), [§ 6.5](#65-the-fold) (the renewal and the reopen) |
| S9 | § 9.1 | A seat with `oldest_unsent_age_s > 300` renders **catching up**, not current | [§ 4.5](#45-link-states), [§ 4.2](#42-render-precedence) (it outranks the activity state) · [AT-D2-20](#at-d2-20-catching-up-is-not-current-and-not-stale) |
| S10 | § 9.1 "Rendering (constraining D2/D3)" | `stale`/`offline` are a distinct rendered desk; an empty floor and a broken floor must never look alike | [§ 4.2](#42-render-precedence), [§ 2.2](#22-fail-posture-per-path) (the read fails closed rather than serving an empty fleet) |
| S11 | § 9.4 | The **server** alarms `predicate_constant`, surfaced per seat, per predicate, at criteria each predicate's own volume can reach | [§ 5](#5-server-side-predicates-and-their-controls), [§ 7.3](#73-how-the-reporters-own-counters-are-handled) (windows computed from retained heartbeats, no second copy) |
| S12 | § 10.1 | Never rewrite `event_time`; never render a seat timestamp as an absolute clock; compute `clock_skew_ms` per batch and badge past ±120 s | [§ 3.3](#33-the-two-ages-and-the-arithmetic-each-one-is-computed-by), [§ 6.4](#64-ddl) (`events.event_time` stored verbatim), [§ 7.1](#71-d1s-server-side-counters--where-they-live) |
| S13 | § 10.2 | A missing `seq` inside an epoch is a real gap → `seq_gap`, seat `lossy`; a spool-overflow drop produces **no** gap and the two losses must not be conflated | [§ 7.1](#71-d1s-server-side-counters--where-they-live), [AT-D2-18](#at-d2-18-seq-gaps-collisions-and-epoch-resets-are-visible) |
| S14 | § 10.4 | `batch_id` remembered for 24 h; a repeat returns the previous response; per-event dedup remains the correctness mechanism | [§ 6.4](#64-ddl) `batches` (a timestamp comparison, never a deletion) |
| S15 | § 12.5 | Orphan timeouts 15 min / 60 min, the 60 renewed by the helper's commands and held while the seat waits for a person for a helper launched, or that started a command, since its last wait ended; the close is **server-side only, with no wire event synthesized**; a late `completed`/`failed` carrying `tombstone_ref` **overrides** the abort and counts `late_completion` | [§ 4.6](#46-every-open-fact-has-a-ceiling), [§ 4.8](#48-what-may-never-mint-a-state), [AT-D2-16](#at-d2-16-server-side-closes-write-no-wire-events) |
| S16 | § 12.7 | The twenty-six server-side counters (and the `clock_skew_ms` gauge), each with its consequence — the coordination route's derived ones among them, enrolled there by pointer on card#12239; the set is re-derived by the gate, never counted by hand | [§ 7.1](#71-d1s-server-side-counters--where-they-live) (one row each: storage, surface, badge) |
| S17 | § 6.14 | `enabled: false` renders **disabled** — a seat that is off and a seat that is gone must not look alike | [§ 4.2](#42-render-precedence), [§ 4.5](#45-link-states) |
| S18 | § 6.14, § 9.3 | The `degraded` array is the badge source so a consumer never re-derives badges from raw counters; twelve members, closed | [§ 7.2](#72-this-planes-own-counters-and-badges) (server badges kept **separate**, never merged into D1's array), [§ 7.3](#73-how-the-reporters-own-counters-are-handled) |
| S19 | § 6.2, § 12.7 | An event for a session closed by `inferred_silence` **re-opens it** server-side and counts `session_reopened`. An event also re-opens a session the sweeper closed when its seat went offline (`closed_by = server_offline`), and that reopen is not counted ([§ 4.6](#46-every-open-fact-has-a-ceiling)). A `session.start` re-opens a session the seat itself ended, as a resume does, uncounted. Every reopen needs an event stamped after the close: an older one is history from the live session (card#11561) | [§ 4.6](#46-every-open-fact-has-a-ceiling), [§ 6.4](#64-ddl) (`sessions.reopened`) |
| S20 | § 6.6 | A close with no open is **synthesized at the reporter**, so the ledger is total and the anomaly is a visible flag rather than a negative count | [§ 6.4](#64-ddl) (`calls.synthesized`), [§ 4.8](#48-what-may-never-mint-a-state) (the `match: synthesized` row: created already closed, flag stored and rendered) |
| S21 | § 6.8 | The subagent title lives on `subagent.spawn` only; the consumer joins on `call_id`; a lost spawn yields a **title-less stop**, an honest orphan never papered over | [§ 8.2.1](#821-the-seat-state-object) (`subagents[].title` is nullable and **never invented** — a later `subagent.spawn` for the same `call_id` does fill it, and what is forbidden is deriving a title from anything else) |
| S22 | § 6.11 | `used_pct_source` keeps the two branches distinguishable rather than silently averaged | [§ 8.2.1](#821-the-seat-state-object) (`context.source` rides every object; no aggregate mixes them) |
| S23 | § 5 rule 3, § 12.7 | An unknown `data` key at a known version is ignored and counted `ignored_unknown_fields`, per seat | [§ 7.1](#71-d1s-server-side-counters--where-they-live) |
| S24 | § 12.1 | Every refusal is attributed to the **token's binding**; refusals before authentication degrade no seat and are global only | [§ 7.1](#71-d1s-server-side-counters--where-they-live) (the three global-only counters and why) |
| S25 | decision 19 | The store does **not** stamp `schema_version` onto events at ingest — the event carries it | [§ 6.4](#64-ddl) (`events.schema_version`, whose column comment states it: *"stored exactly as received; the server never writes or rewrites it"*) |
| S26 | § 6.4, § 6.6, decision 13 | A `failed` tool call is a closed call and does not block idle; an `interrupted` one closes `aborted` and does | [§ 4.4](#44-activity-states-every-entry-and-exit-edge), [AT-D2-1](#at-d2-1-idle-is-minted-by-exactly-one-rule) (the `failed_call` fixture is a GREEN, not an edge case) |
| S27 | § 3.4, § 9.2 | The heartbeat plus a server-side staleness alarm is the structural backstop; no gating on undocumented environment markers; every predicate reports both branches and is alarmed when one goes constant | [§ 5](#5-server-side-predicates-and-their-controls) (all three rules, restated for this plane with its own predicates and controls) |
| S28 | § 9.3, § 11.3 | `spool_dropped_events` badges the seat `lossy` **and the number is rendered** — a loss is never a badge alone | [§ 7.3](#73-how-the-reporters-own-counters-are-handled) (badges render with their counter value and `uptime_s`), [§ 7.1](#71-d1s-server-side-counters--where-they-live) (no server counter writes `lossy`, so the rendered number always belongs to the badge beside it) |
| S29 | § 6.2 | **A consumer must not read `end_reason: "other"` as a degradation signal** — it is "a common value, not a residue", the majority of D1's own capture run, and what a non-interactive `claude -p` session ends with | [§ 6.4](#64-ddl) (`sessions.end_reason` carries `other` as an ordinary member), [§ 4.8](#48-what-may-never-mint-a-state) (the explicit row: no badge, no degradation, no rule reads it), [AT-D2-1](#at-d2-1-idle-is-minted-by-exactly-one-rule) (a `clean_turn_then_exit` with `end_reason: other` leaves `badges` empty and moves no counter) |
| S30 | § 6.3 | `console_url` is stored against its session as of the newest `turn.start`, a value failing D1's pattern is refused at the fold, and the member reaches an **operator** only — never the seat object, the snapshot or the stream (card#9416) | [§ 6.4](#64-ddl) (`sessions.console_url`), [§ 7.2](#72-this-planes-own-counters-and-badges) (`format_refused.console_url`), [§ 8.2.3](#823-the-seat-detail-response) (`detail.console_url`, gated) |
| S31 | § 4.1 | a seat whose last reported `reporter_version` is behind `current_reporter_version` — the server's copy of the build it was built with, pinned to the artifact — is badged `update_required`, and neither reporter-version member refuses a batch (card#11818 part 2) | [§ 7.2](#72-this-planes-own-counters-and-badges) (the predicate, where the constant lives, what it never refuses), [§ 13](#13-decisions-taken-revisable-at-review) row 59 |
| S32 | § 6.15 | a `subagent.activity` sets the `activity_state` of the one OPEN DISPATCH call it names, guarded on that call's own last-writer-wins triple and never on its `applied_*` one, moves no seat state, no `last_activity_*` and no badge, and creates no row; `subagents[].activity_state` is `working` from the call's open (card#12451) | [§ 6.4](#64-ddl) (`calls.activity_state` and its triple), [§ 6.5](#65-the-fold) (the projection), [§ 3.2](#32-the-activity-event-set) and [§ 4.8](#48-what-may-never-mint-a-state) (not activity, mints no state), [§ 8.2.1](#821-the-seat-state-object) (the member), [AT-D2-32](#at-d2-32-an-interns-activity-is-the-reporters-word-and-an-open-dispatch-is-working-until-it-says-otherwise) |
| S33 | § 3.1 (*`board_user_id` and `board_api_base`*, card#12447) | the seat's declared board user and board fingerprint are stored off the seat object as the last heartbeat's values and **checked against the board before anything joins on them** — by the board poll's link pass, never the fold | [§ 2.1](#21-processes) (the board poll row), [§ 6.4](#64-ddl) (`board_user_declared`, `board_fingerprint_declared`, `seats.board_user_source`), [§ 6.5](#65-the-fold), [§ 7.2](#72-this-planes-own-counters-and-badges); `BOARD-TASK.md § 4.4` |
| S34 | § 6.16 (`todo.progress`, card#12447) | the to-do tier is one slot per seat, guarded on the event's own time, cleared by nothing of this plane's — the reporter's `title: null` is its only end — and `todo.progress` is not an activity kind | [§ 3.2](#32-the-activity-event-set), [§ 4.6](#46-every-open-fact-has-a-ceiling), [§ 4.9](#49-the-task-title-merge-and-what-is-not-specified-here), [§ 6.5](#65-the-fold); [AT-D2-33](#at-d2-33-the-to-do-tier-is-set-and-ended-by-its-events-and-rebuilt-equal) |

**Nothing in D1 addressed to D2 is undischarged.** Four obligations were discharged with a stated
divergence rather than literally, and each was filed as a D1 amendment need in
[§ 14](#14-open-questions-for-the-review-loop) rather than absorbed silently. **All four divergences
are now closed at the D1 end (card#7521): D1 says what this document said, so these are discharged
literally and the notes below record what moved rather than a live gap.**

1. `D2-MUST` #4's ordering key **now reads `(event_time, seq_epoch, seq)` in D1**
   ([D1 § 12.6](EVENT-SCHEMA.md#126-the-five-d2-must-constraints) row 4), so
   [§ 6.5](#65-the-fold)'s comparator is the literal constraint and no longer a refinement of it —
   item 4, closed.
2. S7's ledger gains server-side closes D1 does not enumerate
   ([§ 4.6](#46-every-open-fact-has-a-ceiling)). The two facts that made those closes ambiguous are
   settled in D1: the flusher's `inferred_silence` close emits no `turn.end`
   ([D1 § 6.2](EVENT-SCHEMA.md#62-sessionend)) and the orphan ceilings run on `received_at`
   ([D1 § 12.5](EVENT-SCHEMA.md#125-late-completions-and-orphan-timeouts)) — items 1 and 2, closed.
   The closes themselves remain this plane's, which is [§ 1.1](#11-what-this-document-owns)'s
   division and never was a divergence.
3. `D2-MUST` #1's *"leaving live"* clause is discharged for `stalled` by **clearing the fact at the
   `stale` boundary**, not by masking the render ([§ 4.5](#45-link-states)). The same clause's
   silence about whether a clean `idle` survives a `session.end` is **filled**: D1 § 6.4 now states
   that it does, which is this document's reading ([§ 4.3](#43-the-derivation-function), decision 34)
   — item 10, closed.
4. S13's *"seat `lossy`"* is discharged by this plane's own `seq_gap` badge. **D1 § 9.3 and § 12.7 no
   longer disagree**: D1 § 12.7 states as a class that the badges it names are the server's own
   vocabulary and never members of § 9.3's array, so this plane's separate badge
   ([§ 7.1](#71-d1s-server-side-counters--where-they-live)) is what D1 now asks for — item 12,
   closed.

---

## Appendix B — what an implementer builds from this

In dependency order, with the gate each must pass before the next is trusted. Card #7339
(`docs/PLAN.md § 3`) is the whole of it; card #7338 (the ingest, from D1) is a prerequisite for
everything from step 3 onward.

| Order | Artifact | Gate |
|---|---|---|
| 0 | the pinned test database, the paired `phpunit.xml` entries and the resolved-value guard | **[AT-D2-14](#at-d2-14-the-store-is-pinned-and-the-pin-bites)** RED (delete one half of a pin under an export — NOT the hostile export alone, which correctly passes) then GREEN — first, because every test below runs against a database, and a suite that cannot prove its isolation must not run |
| 1 | migrations: `installs`, `seats`, `events`, `batches` | the ingest can write and the dedup key holds — [AT-D2-17](#at-d2-17-dedup-retention-and-the-chain-between-them) |
| 2 | migrations: `sessions`, `calls`, `attention_requests`, `seat_state`, `seat_state_transitions`, counters, predicates, `feed_tokens`, `feed_outbox` | schema only |
| 3 | `project()` — the per-kind projections, with the LWW comparator | [AT-D2-11](#at-d2-11-out-of-order-batches-converge) |
| 4 | `derive_activity()` + link states + `render_state` | [AT-D2-1](#at-d2-1-idle-is-minted-by-exactly-one-rule), **[AT-D2-2](#at-d2-2-the-clear-trace-mints-no-idle)** — the gate on trusting the derived signal at all — [AT-D2-5](#at-d2-5-blocked-has-an-exit-including-when-the-exit-event-is-lost), [AT-D2-6](#at-d2-6-stalled-is-a-state-with-three-exits) |
| 5 | `mezzanine:fold` — cursor, transaction, claim, the id read under the ingest's seat lock (card#9398), poison rule and the concurrency errors it does not quarantine | [AT-D2-9](#at-d2-9-the-fold-is-idempotent-across-a-restart), [AT-D2-10](#at-d2-10-rebuild-equals-fold), [AT-D2-22](#at-d2-22-concurrent-ingest-cannot-strand-an-event-behind-the-cursor) |
| 6 | `mezzanine:rebuild` | [AT-D2-10](#at-d2-10-rebuild-equals-fold) |
| 7 | `mezzanine:sweep` — the time-derived jobs [§ 2.1](#21-processes) lists, which is their one home | [AT-D2-3](#at-d2-3-stale-offline-and-disabled-are-rendered-never-idle), [AT-D2-4](#at-d2-4-a-heartbeat-only-seat-never-looks-busy), [AT-D2-13](#at-d2-13-every-predicate-can-answer-both-ways), [AT-D2-16](#at-d2-16-server-side-closes-write-no-wire-events) |
| 8 | REST: snapshot, seat detail (with `resync_from`), timeline, health — with the fail-closed postures and the retirement read filter | [AT-D2-12](#at-d2-12-the-store-failing-is-never-a-quiet-zero), [AT-D2-19](#at-d2-19-read-side-auth-refuses-correctly) — **its REST, token and MFA legs only; every leg that opens a stream gates step 9, where the handler they drive is built** — [AT-D2-20](#at-d2-20-catching-up-is-not-current-and-not-stale), [AT-D2-23](#at-d2-23-a-retired-seats-desk-goes-and-only-an-announcement-removes-it) |
| 9 | ✅ **BUILT — card#9300 (2026-09-13).** The stream handler and `feed_outbox` — the on-connect `fleet.health`, deltas in `id` order as a visible prefix behind the writers' commit-order gate, the feed heartbeat, the stall bound, the session re-check — are `App\Feed\FeedStream` behind `GET /api/fleet/stream` (session + MFA), `App\Feed\Outbox` (every writer's row as its transaction's last statement: the fold, the sweeper, the retirement act, the heartbeat daemon, the console's room-map and layout saves — no coordination receipt route existed at this row; card#12239 added it at row 12, and it writes `coord.round` alone), the migration, `mezzanine:purge`'s 60 s pass, and `mezzanine:feed-reload`. `bin/deploy.sh`'s edit — the Reverb unit was already retired, with systemd (`docs/PLAN.md § 5`) — runs `mezzanine:feed-reload` immediately **before** the opcache wait, where the ⚑ marker stood, and then drains the stream pool ([§ 2.1](#21-processes)'s feed-reload row; [§ 14](#14-open-questions-for-the-review-loop) item 17, closed). ⭐ **The R1/R2 ini and pool gate IS in this row now**, and was built only after its measurement landed, which is the rule [§ 8.3](#83-the-websocket-delta-feed) R1 states: `fpm_code_reload_ready` refuses `zlib.output_compression`, `output_handler` and `ignore_user_abort` on the stream pool, a stream pool that is not the deploy user's, has a non-zero `request_terminate_timeout`, or lacks `pm.status_path` / `pm.status_listen`, and a status that does not answer; `output_buffering`, measured defeated by the handler's flush, is reported and never refused. R1's **wire** half is `bin/feed-stream-check.sh`, an operator runbook step (`docs/PLAN.md § 5`), seen PASS/FAIL/FAIL/PASS against a proxy before it was trusted. The retirement of the previous transport's wiring is done: `->withBroadcasting()`, `/broadcasting/auth`, `routes/channels.php`, the `ShouldBroadcastNow` markers (`App\Events\SeatRetired` moved to `App\Feed`), `CapturingBroadcaster` and `BROADCAST_CONNECTION` are gone; the MFA-stack assertions MOVED to the stream route (`AuthSurfaceTest`, `MfaGateTest`, `IngestAuthSeparationTest`); and every test that reached the broadcaster — re-derived with `grep -rlF '$this->wire->' server/tests` and, because that grep misses them, `grep -rl 'SeatRetired' server/tests` — was re-pointed to `feed_outbox` rows and a consumed `text/event-stream` in the commit BEFORE the one that deleted it. ⚠ **What the gates below reach and what they cannot**: AT-D2-7 and AT-D2-8 consume the route's stream; AT-D2-15's slow leg and the frozen leg's in-process half run two concurrent streams on one clock, and the frozen leg's worker return (the proxy's send timeout) and the stalled worker's RSS need a real deployment; AT-D2-19's stream legs inject the failed read at the handler's boundary rather than revoking a grant; AT-D2-25 runs its race between writer processes on real MariaDB connections | [AT-D2-7](#at-d2-7-snapshot-then-deltas-has-no-window), [AT-D2-8](#at-d2-8-a-delta-gap-is-detected-and-resynced), [AT-D2-15](#at-d2-15-feed-backpressure-closes-one-connection-and-no-others), **[AT-D2-19](#at-d2-19-read-side-auth-refuses-correctly) — its stream legs, which step 8 scopes out of its own gate because the handler does not exist until this row**, [AT-D2-25](#at-d2-25-a-concurrent-writer-cannot-strand-a-message-behind-a-streams-cursor) |
| 10 | `mezzanine:purge`, the size alarm, `fold_lag` fleet health | [AT-D2-17](#at-d2-17-dedup-retention-and-the-chain-between-them), [AT-D2-21](#at-d2-21-a-frozen-fold-cannot-look-healthy) |
| 11 | **retirement** — the three columns, the recomputed render, the `cause: operator` transition row and the two publishes, in one transaction, behind whichever operator entry points § 2.1 lists ([§ 2.1](#21-processes), [§ 4.10](#410-retirement-is-a-rendered-state)). It comes after step 9 because it publishes on the feed. ⚠ **And it therefore DEPENDED on what step 9 deleted**: its gate AT-D2-23 drove step 9's `CapturingBroadcaster`. ✅ Step 9 (card#9300) re-pointed every AT-D2-23 test — the store half and the wire half — to `feed_outbox` rows and a consumed stream BEFORE deleting the class, so this row's gate runs against the transport that ships | [AT-D2-23](#at-d2-23-a-retired-seats-desk-goes-and-only-an-announcement-removes-it) |
| 12 | ✅ **BUILT — card#12239 (2026-10-24).** **the coordination receipt** (card#12239, design approved 2026-10-24): the three tables of [§ 6.4](#64-ddl), the binding commands with the two-secret rule, the receipt route in D1 § 18.8's order with the `{hook}` selector, the `coord.round` derivation, the one-transaction write with its `ON DUPLICATE KEY` primitive and fault discipline, and the counters' homes ([§ 6.12](#612-the-coordination-store), [§ 7.1](#71-d1s-server-side-counters--where-they-live)); `App\Sweep\Purge` gains the digest row and the 3-day floor | D1's **AT-23**, **AT-24**'s round half, **AT-25**, **AT-26**; [AT-D2-26](#at-d2-26-the-receipt-publishes-the-message-and-holds-nothing), [AT-D2-27](#at-d2-27-the-digest-the-derivation-and-the-feed-rows-commit-together-or-not-at-all), [AT-D2-28](#at-d2-28-a-fleet-scope-message-reaches-every-client-carrying-no-room), [AT-D2-29](#at-d2-29-a-binding-holds-at-most-two-secrets); [AT-D2-17](#at-d2-17-dedup-retention-and-the-chain-between-them) extended with the digest chain. The build order and each test's RED plant are `docs/design/COORD-STORE.md § 9`'s |
| 13 | ✅ **BUILT — card#12239 (2026-10-24).** **the roundtable-name declaration, server half** — the two `seat_state` columns, the ingest registry rows, the fold, `SeatDelta`'s map and the two seat-object members ([§ 6.4](#64-ddl), [§ 8.2.1](#821-the-seat-state-object), [§ 8.3.3](#833-the-coordination-objects) rule 1's fleet arm) | `SeatObjectMatchesTheDocumentTest`'s delta-map leg and the heartbeat registry test, each red on the member missing; FLOOR.md's AT-D3-29 for the consumer's arm |
| 14 | ✅ **BUILT — card#11818 part 2 (2026-10-24).** **the reporter-outdated badge, server half** (card#11818 part 2; `docs/design/plan-11818-reporter-outdated.md` is the build plan): `SchemaVersions::CURRENT_REPORTER_VERSION` with its pin test, `SchemaVersions::reporterIsOutdated()`, the `update_required` member of `Badges::SERVER` raised in `serverFor()` ([§ 7.2](#72-this-planes-own-counters-and-badges)), `current_reporter_version` on `GET /api/ingest/health` ([D1 § 4.1](EVENT-SCHEMA.md#41-endpoints)), and `bin/reporter-version-guard.py`'s constant-equality leg. No column, no migration: the badge is derived into `seat_state.server_badges` as the others in [§ 7.2](#72-this-planes-own-counters-and-badges)'s list are | [AT-D2-30](#at-d2-30-an-out-of-date-reporter-is-badged-a-current-one-is-not-and-nothing-is-refused) RED on each of its plants, then GREEN; `Tests\Unit\Fold\BadgesServerMatchesTheDocumentTest` (holds `Badges::SERVER` to [§ 7.2](#72-this-planes-own-counters-and-badges)'s list in both directions, with its plant seen to report both mismatches); FLOOR.md's AT-D3-30 for the consumer's half |
| 15 | ✅ **BUILT — card#12443 (2026-10-27), on the operator's ruling of [§ 14](#14-open-questions-for-the-review-loop) item 18.** **the character allocation, server half** ([§ 6.13](#613-the-character-allocation--one-species-per-seat-allocated-at-creation-and-kept-for-life)): the migration adding `seats.species`, the nullable marker `seats.species_drawn_at` and the one-row `species_allocation_lock` table it seeds, with its **two-pass** backfill (reserve the unique draws, then re-allocate the displaced in `id` order) run under that mutex, its *today's draw* write for already-retired rows (the marker set, which the console labels) and its printed change table ([§ 6.4](#64-ddl)'s fence); `App\Characters\SpeciesList` (the strict parse of `resources/characters/creatures.js`'s `SPECIES_KEYS` and `SPECIES_FIELD`, `FurnitureBox`'s shape, refusing a key over 16 bytes) and `App\Characters\Draw` (the `fnv1a32` / `mix32` port), each held to `node` by `TheSpeciesListHasOneSourceTest`; `App\Fleet\CharacterAllocation::choose()` (the pure function: rules 1–3 with rule 3's floor-then-fleet order, the preference order, and the floor population taken from a thunk it calls only when rule 1 has no answer); on `SeatTokens::issue()`: `SELECT id FROM species_allocation_lock WHERE id = 1 FOR UPDATE` as the transaction's **first** statement on every path, before the `uq_seat` lookup, the live population by a plain read under it, the choice on the insert branch, the lazy `Layouts::read()` behind the thunk with `InvalidBuildingLayout` caught into *each install its own floor* plus `character_floor_unread` ([§ 7.2](#72-this-planes-own-counters-and-badges)) and one log line, the method's single attempt kept, the position seam `SeatTokens::$afterMutex` the concurrency legs' probe runs at, and `FoldLockFirstTest`'s private `recordFoldTransactions()` hoisted into `CommittedSeatTestCase` so the lock-order test reads the one copy; `Snapshot`'s select, `SeatObject::build()`, `SeatFacts::versionBearing()` and `SeatDelta::WIRE_MEMBER` carrying `character.species`; **the one trait constant `FeedEnvelope::FEED_VERSION` bumped — in the SAME release as row 26 and never alone** ([§ 6.13](#613-the-character-allocation--one-species-per-seat-allocated-at-creation-and-kept-for-life)'s one-release rule: the member, its migration, the painter's path and the client constant are one build merged into one release), so a page from before it shows the reload banner instead of drawing the key's bodies — and with it every site that pins the value, by this derivation over the three literal forms and not by a list: `git grep -n -E "\"feed_version\": ?1\b|'feed_version' => 1\b|assertSame\(1, .*feed_version|FEED_VERSION = 1" -- server tools` (on the day of this design: the JSON form in every `server/tests/Feature/Floor/fixtures/fx-*.json`, the coord generated rounds under `server/tests/fixtures/coord/generated/rounds/` and `tools/coord/synthesize-fixtures.py`, which regenerates them; the PHP array form in `At15BackpressureTest`, `At25ConcurrentWriterTest` and `VisiblePrefixTest`'s outbox rows; the literal asserts in `FeedSurfaceTest`, `At23WireSurfaceTest` and `StreamHandlerTest` — **which the build points at `FeedEnvelope::FEED_VERSION` instead of re-pinning**, as `FeedSurfaceTest`'s reload leg already does; and `TheStreamRecoveryIsTheDocumentsTest`'s plants, which hold `wire/fleet-client.js`'s constant to the server's), plus [§ 8.3](#83-the-websocket-delta-feed)'s envelope line and every worked block from [§ 8.3.1](#831-worked-delta) on that carries an envelope; the console's agents page listing the species; one shared fixture helper that inserts a seat row with its species for the tests that insert `seats` directly — `FloorConsoleTest`, `TheConsoleHoldsDeskSlotsToTheFurnitureBoxTest` and `TheConsoleListsMapsNamingRetiredArtTest` on the day of this design, re-derived by `git grep -ln "table('seats')->insert" -- server/tests` — so the `NOT NULL` strands no fixture; and the doc rows this build moved from prose beside them into their tables, each re-measured by the tools on that run: [§ 6.4](#64-ddl)'s column, [§ 8.2.1](#821-the-seat-state-object)'s two rows and worst-case list entry, [§ 8.2.2](#822-worked-snapshot) and [§ 8.3.2](#832-worked-worst-case-delta)'s members, the size table and [§ 12](#12-every-number-and-where-it-comes-from)'s field-count and byte rows, and in FLOOR.md § 5.1's body row, § 8.1's and § 12's cap arithmetic. Depends on the generator declaring `SPECIES_KEYS` as one literal line (FLOOR.md Appendix B row 26's first step, which lands first or in the same change). Doc rows already amended as prose, marked with the card: [§ 4.10](#410-retirement-is-a-rendered-state)'s table, [§ 6.5](#65-the-fold)'s lock paragraph, [§ 6.6](#66-rebuild-from-the-log), [§ 7.2](#72-this-planes-own-counters-and-badges)'s counter row, [§ 13](#13-decisions-taken-revisable-at-review) row 61, [§ 14](#14-open-questions-for-the-review-loop) item 18, and in FLOOR.md § 3.1, § 2.5, § 9 F14, § 10.2, § 10.4 (the table's species row, the interns, salt, growth and collision bullets), AT-D3-24, § 13 row 81, § 14 items 33(7) and 42, Appendix A T41 and Appendix B row 26; outside the design documents, `tools/characters/roster.json`'s note and `tools/characters/salt-control.json` (retired with the salt leg), `resources/characters/seed.js`'s header (*nothing stored*), and `README.md`'s character-tree lines | [AT-D2-31](#at-d2-31-a-seats-character-is-allocated-once-unique-while-it-can-be-and-freed-by-retirement) RED on each of its plants, then GREEN; `SeatObjectMatchesTheDocumentTest`'s delta-map leg red on the member missing; FLOOR.md's AT-D3-24 for the consumer's half |
| 16 | ✅ **BUILT — card#12451 (2026-10-28).** **the subagent activity member, server half**: the `calls.activity_state` column with its own `activity_event_time` / `activity_seq_epoch` / `activity_seq` triple, and their one migration ([§ 6.4](#64-ddl)'s fence, `2026_10_28_000000_add_activity_state_to_calls.php`), `subagent.activity` in `App\Ingest\KindRegistry` with its two-member enum and no unknown member, the fold's projection (`Projector::subagentActivity()`) and the `working` at open — the column's default ([§ 6.5](#65-the-fold)), `subagents[].activity_state` on `App\Read\SeatObject` and `SeatFacts::openSubagents()` (`SeatDelta`'s map carries `subagents` whole, so it needed no row), and on the seat-detail response's dispatch calls (`FleetController::dispatchActivity()`), the § 8.2.1 row and the § 3.2 and § 4.8 rows moved from prose into their tables, the [§ 8.2.2](#822-worked-snapshot) and [§ 8.3.2](#832-worked-worst-case-delta) blocks re-cut with the member and the size figures re-printed from the tool, and every fixture seat carrying it. Depends on nothing above for the column and the object; the member is populated only by a reporter at D1 § 16 row 11's build. `FLOOR.md` Appendix B row 27 is the consumer's half | [AT-D2-32](#at-d2-32-an-interns-activity-is-the-reporters-word-and-an-open-dispatch-is-working-until-it-says-otherwise) RED on each of its plants, then GREEN; `SeatObjectMatchesTheDocumentTest` and `EveryFixtureSeatMatchesThePublishedSeatObjectTest` green over the moved row; `verify-fleet-state.py` G2 and G3 green over the re-cut blocks |
| 17 | ✅ **BUILT — card#12447 (2026-10-28).** The server half of the to-do tier and the automatic board link: the one migration [§ 6.4](#64-ddl)'s fence and its paragraph state (`seats.board_user_source` with its `operator` backfill, `seat_state.board_user_declared` and `board_fingerprint_declared`, `seat_state.todo_title`, `todo_as_of` and `todo_event_time`, `task_source`'s `todo` member restating the whole list), `SchemaVersions::reporterAtLeast()` and its read-time gate on tier 4 in `task()`, the integer arm and the `conforming()` check on the two declared members, the `todo.progress` registry entry (`fields: title, title_truncated, tool_name`; `bounds: title 120, tool_name 64`; no enums) and its `seat_state` projection on `contextSample()`'s model — no session row resolved — with `reset()` nulling the triple, the heartbeat fold of the two declared members, `StateRecompute::task()`'s tier-4 branch over the seat's slot with the one `task_degraded` rule, the board poll's link pass with the counters [§ 7.2](#72-this-planes-own-counters-and-badges) names for it, `SeatBoardUserCommand`'s `--refuse` and `board_user_source` writes, the retirement act clearing `board_user_source` with the mapping, and `SeatDelta`'s unchanged `task` group | [AT-D2-33](#at-d2-33-the-to-do-tier-is-set-and-ended-by-its-events-and-rebuilt-equal) and [AT-D2-34](#at-d2-34-the-to-do-group-converges-out-of-order-and-under-a-skewed-seat-clock) RED on each plant then GREEN; `BOARD-TASK.md § 11`'s AT-D4-9 to AT-D4-13; AT-D2-10 unchanged, with rebuild equality over a to-do-titled seat held by AT-D2-33's rebuild leg; `Tests\Feature\Read\TaskSourceValueSetMatchesTheDocumentTest` — `SeatObjectMatchesTheDocumentTest` holds [§ 8.2.1](#821-the-seat-state-object)'s field NAMES and states that it checks no value set — holding the `task_source` ENUM and `SeatObject`'s `task.source` to [§ 8.2.1](#821-the-seat-state-object)'s members, seen to red on a member missing from either side |
| 18 | ✅ **BUILT — card#13258 (`plan-13258-intern-species.md` § 8, slice S1, 2026-11-14).** **The intern's character, server half** ([§ 6.13](#613-the-character-allocation--one-species-per-seat-allocated-at-creation-and-kept-for-life)'s card#13258 paragraph): the migration creating `intern_species` and backfilling every dispatch call then in `calls` — open ones by the rules, closed ones their key's first species that is not their seat's — under the mutex, with its printed table ([§ 6.4](#64-ddl)'s fence); `InternSpecies::seed()`, that backfill's one body, also run by `FoldCommand` once before its first `pass()` — a throw logged, counted in `intern_species_seed_failed` ([§ 7.2](#72-this-planes-own-counters-and-badges), on fleet health) and never stopping the fold — and **not** by `RebuildCommand` or `deploy.sh`; `intern_species` in `Purge::PLAN` after `events` and in `Purge::orderColumns()` ([§ 6.7](#67-retention-and-purge)); `CharacterAllocation::choose()`'s `$excluded`, `openInterns()` under `RetirementFilter::renderable()`, the union read `characters()`, and an empty floor for a room-less seat; `App\Fleet\InternSpecies::ensure()` (find, allocate, `INSERT … ON DUPLICATE KEY UPDATE call_id = call_id`, nothing returned; the species list kept per worker process) at the fold's three dispatch-open sites; the second-worker sentence in `Fold::claim()`'s docblock ([§ 6.5](#65-the-fold)); with the rebuild leg — a seat rebuilt with an open intern delivers the same `subagents[].species` ([§ 6.6](#66-rebuild-from-the-log), AT-D2-10) (the dispatch `tool.start` insert, the spawn-first insert, the spawn that flips an open row to a dispatch); `SeatTokens::issue()` reading the union; `SeatFacts::openSubagents()` selecting the column and `SeatObject` delivering `subagents[].species` ([§ 8.2.1](#821-the-seat-state-object)); the plan's T1–T5b and T8's server half (`SeatObjectMatchesTheDocumentTest`'s fixture given an open intern, and its parser reading `subagents[].x` rows, which it had silently skipped), each seen red on its plant. **No `feed_version` bump in this row:** the bump lands with FLOOR.md Appendix B row 59, and one release carries both (the ⭐ paragraph of § 6.13) |
| 19 | ✅ **BUILT — card#15488 (2026-12-23).** **The step, server half** ([§ 4.11](#411-the-step--what-the-main-agents-latest-command-is)): `tool.start`'s `purpose` and `purpose_truncated` in `App\Ingest\KindRegistry`; two migrations, the columns `calls.purpose` and `seat_state.step_call_ref` by `ALGORITHM=INSTANT` and the index `ix_step` by `ALGORITHM=INPLACE, LOCK=NONE` ([§ 6.4](#64-ddl)); `Projector::toolStart()` writing the purpose; `StateRecompute::stepCall()` picking the row and `SeatFacts::step()` reading it for the fingerprint and for `App\Read\SeatObject` alike; `SeatDelta::WIRE_MEMBER`'s entry; the pointer in `mezzanine:rebuild`'s reset. The reporter's half and the floor's drawing of it are separate steps, in [D1](EVENT-SCHEMA.md) and [D3](FLOOR.md) | [AT-D2-35](#at-d2-35-the-step-is-the-main-agents-latest-command-since-the-newest-prompt-and-its-read-is-bounded) RED on each of its plants, then GREEN; `SeatObjectMatchesTheDocumentTest`; [AT-D2-10](#at-d2-10-rebuild-equals-fold) |

**Three of these are hard requirements before anything downstream may treat this state as true:**
**AT-D2-2** (the `/clear` trace mints no idle — the D2 half of D1's headline test, and the reason both
documents exist in this order); **AT-D2-4** (a heartbeat-only seat never looks busy — the maxim, made
into a test); and **AT-D2-14** (the pin bites — proven by deleting half a pin, not by a hostile export, which an intact pin correctly defeats — because every other result here
is only as trustworthy as the database it was produced against).

**A note on order.** Steps 3 and 4 are separable and must stay so: `project()` writes facts and
`derive_activity()` reads them, and nothing in the derivation may write a fact. That separation is what
makes [AT-D2-10](#at-d2-10-rebuild-equals-fold)'s equality meaningful — if the derivation could write,
a rebuild would produce a different answer from the live fold and the divergence would be a property of
the design rather than a defect in it.
