<?php

namespace App\Sweep;

use App\Feed\Outbox;
use App\Fold\Badges;
use App\Fold\Clock;
use App\Fold\Derivation;
use App\Fold\Projector;
use App\Fold\SeatFacts;
use App\Fold\ServerClose;
use App\Fold\SignOfLife;
use App\Fold\StateRecompute;
use App\Ingest\Counters;
use App\Support\ExceptionFacts;
use Illuminate\Contracts\Database\ConcurrencyErrorDetector;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * `docs/design/FLEET-STATE.md § 2.1`'s **sweep** process: the time-derived jobs, every 15 s.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * WHAT A DEAD SWEEPER COSTS, WHICH IS WHY THIS IS A SUPERVISED DAEMON AND NOT A CRON ENTRY. § 2.2:
 * "a dead fold freezes wire-driven transitions, a dead sweep freezes TIME-driven ones, and only the
 * second one can leave a dead seat rendering `working`." Nothing in this design reaches `stale`
 * without a pass of this loop, because a seat that has stopped sending has no unfolded events and
 * is therefore never claimed by the fold (§ 6.5's claim predicate is
 * `fold_cursor_event_id < head_event_id`). The one delta a permanently quiet desk will ever get is
 * this loop's `live → stale`.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * THE JOBS, AND THE ORDER, WHICH § 4.6 MAKES LOAD-BEARING RATHER THAN TIDY.
 *
 * § 2.1 lists them as "staleness, orphan-timeout closes, compaction ceilings, the leaving-live
 * clears, offline quiescence and the predicate-constant alarms", and § 4.6 says outright that the
 * list IS an execution order: quiescence "neither re-clears `stalled_since` nor resolves an
 * attention request", and the reason for the first is that "§ 2.1's job list is an execution
 * order and states the leaving-live clears BEFORE offline quiescence". That precedence is
 * what deletes four ENUM members from § 6.4 (`stalled_cleared_by: server_offline`,
 * `resolution: seat_offline`, `resolution_source: server_offline`) as values no path can select.
 *
 * ⚠ AND A CORRECTION TO WHAT AN EARLIER REVISION OF THIS COMMENT CLAIMED, WHICH A MUTATION RUN
 * DISPROVED: the stated order is followed, but it is NOT what makes those four members unreachable
 * here. What makes them unreachable is that **quiescence writes a set of facts DISJOINT from the
 * leaving-live clear's** — it touches `calls`, the open turn, the open compaction and `ended_at`,
 * and never `stalled_cleared_by` or an attention resolution. Swapping the two jobs was driven and
 * every assertion still held, which is the honest reading: § 4.6's argument is about there being
 * ONE WRITE-SITE PER FACT, and the order is how the document reaches that conclusion rather than
 * the mechanism that enforces it. The order is kept because it is the document's and costs nothing;
 * the property is bought by the disjointness, and `quiesce()`'s docblock is where that is stated.
 *
 * ⚠ ONE DEVIATION FROM THE LITERAL LIST, AND IT IS FLAGGED: STALENESS RUNS LAST, NOT FIRST.
 * "Staleness" is not a job with a write of its own — it is § 4.5's cascade producing `stale` or
 * `offline`, which reaches the store only through the per-seat recompute § 2.1 states SEPARATELY
 * from the list ("each pass ALSO recomputes `link_state` and `render_state` for every seat"). Run
 * first, that recompute would derive the seat's state from facts the four closing jobs are about to
 * change, and a seat quiesced in this pass would keep rendering the activity state of an hour-old
 * open call until the NEXT pass — 15 s of exactly the lateness the cadence exists to bound. Run
 * last, one pass produces one honest answer. The ORDER THE DOCUMENT ARGUES FOR — leaving-live
 * before quiescence — is preserved exactly.
 *
 * ⚠ THE LEAVING-LIVE CLEAR AND QUIESCENCE ARE LEVEL-TRIGGERED, NOT EDGE-TRIGGERED, AND § 4.5's OWN
 * GUARDS ARE WHY THAT IS THE SAME THING. § 4.5 fires the clear when a seat's `link_state` "FIRST
 * becomes `stale` or `offline`" and then states two conditions on the write —
 * `stalled_since IS NOT NULL` and `stalled_cleared_by IS NULL` — insisting they "are not defensive
 * padding; each excludes a real write", the second because "a clear is a one-shot record of WHO
 * cleared it; a rule that can run twice must say which write wins, and here the first one does".
 * Those guards are self-extinguishing, so running the job on every pass while the seat is quiet is
 * indistinguishable from running it on the edge — and it is strictly more robust, because an edge
 * observed through a stored column is an edge a sweeper restart can MISS. Same for quiescence,
 * whose every write is guarded on the fact still being open.
 */
final class Sweep
{
    /**
     * § 2.1's cadence, DERIVED AND NOT CHOSEN — and this comment is the derivation, not a citation
     * of one. The tightest deadline any time-derived transition has is the `stale` threshold, 300 s
     * (D1 § 9.1). A 15 s cadence bounds lateness at 15 s = **5 %** of that threshold, at 5,760
     * passes/day. "A 60 s cadence would be 20 % late on the tightest deadline; a 1 s cadence would
     * multiply the query load by 15 to buy lateness nobody can see."
     */
    public const CADENCE_S = 15;

    /**
     * § 4.6 — an open compaction's ceiling: "**15 min** after the `compaction.start` receipt — the
     * ordinary orphan ceiling reused, because a compaction is a harness operation of the same order
     * as a tool call and `PostCompact` is one of D1's un-driven hook stubs".
     */
    public const COMPACTION_CEILING_MS = 15 * 60 * 1000;

    public function __construct(
        private readonly StateRecompute $recompute = new StateRecompute,
    ) {}

    /**
     * One pass over every seat — § 2.1 says the recompute covers "**every** seat", and the sizing
     * that justifies it is § 2.1's own: "one scan of `seat_state`, which carries exactly one row
     * per seat".
     */
    public function pass(): SweepPass
    {
        $nowSql = Clock::sql(now());
        $nowMs = Clock::toMs($nowSql);

        $seats = DB::table('seat_state')->orderBy('seat_ref')->pluck('seat_ref');
        $failed = 0;

        foreach ($seats as $seatRef) {
            try {
                // ONE TRANSACTION PER SEAT, the same grain § 6.5 gives the fold and for the same
                // reason: a crash between closing a call and recording the state that closure
                // implies would leave a ledger and a render disagreeing, with nothing to say which
                // is right.
                $contended = ! Outbox::transaction(fn () => $this->seat((int) $seatRef, $nowMs, $nowSql));

                if ($contended) {
                    $this->contended((int) $seatRef, 'seat_state held');
                }
            } catch (\Throwable $e) {
                // ⛔ A CONCURRENCY ERROR IS CONTENTION, NOT A FAILURE — card#9466. The seat lock
                // `seat()` takes first covers `seat_state`, and every transaction that samples the
                // seat's fingerprint takes it first (§ 6.5). It does not cover a downstream row
                // (`sessions`, `calls`, `attention_requests`, `seat_counters`) written outside those
                // transactions — § 6.5 names the writers outside the lock — and a job's write to such
                // a row can still time out (`1205`), deadlock (`1213`) or find it changed (`1020`).
                // Nothing was written, and the next pass retries the seat.
                if (app(ConcurrencyErrorDetector::class)->causedByConcurrencyError($e)) {
                    $this->contended((int) $seatRef, 'a downstream row held');

                    continue;
                }

                // ⛔ THE ERROR BOUNDARY IS THE POINT, AND THE TRANSACTION IS NOT IT. An earlier
                // revision of this comment claimed the per-seat TRANSACTION was what made "one
                // seat's failure cost one desk". It is not: a transaction bounds what is WRITTEN,
                // not where the throw goes. Without this catch a single seat's raise leaves the
                // foreach, leaves `pass()`, leaves `SweepCommand::handle()` and exits the process —
                // under a supervisor, a crash loop that freezes EVERY seat's time-derived
                // transitions. That is the one degradation § 2.2 singles out as able to leave a
                // dead seat rendering `working`, and it contradicts § 2.1's "individually
                // restartable". The raise is REACHABLE and not hypothetical:
                // `SeatFacts::foldLagMs()` throws by design on a seat whose cursor clock was never
                // seeded (§ 2.3), and it sits on this seat's recompute AND on its `fold_current`
                // evaluation.
                //
                // COUNTED PER SEAT, mirroring § 7.2's `fold_error` — the other per-seat derivation
                // failure, stored the same way — because a seat can be named for it and the answer
                // is about that seat: its time-derived transitions did not advance this pass.
                // § 7.2 declares it as `sweep_seat_error`.
                $failed++;

                rescue(fn () => Log::error('sweep: seat pass failed; continuing', [
                    'seat_ref' => (int) $seatRef,
                    ...ExceptionFacts::of($e),
                ]), report: false);

                Counters::seat((int) $seatRef, 'sweep_seat_error');
            }
        }

        // JOB 7, fleet half. `ingest_receiving` is the predicate "that separates 'every seat died'
        // from 'our pipe is broken', and without it a fleet-wide ingest outage renders as 40
        // independently-stale desks" (§ 5). It has no seat, so it takes § 6.4's reserved sentinel.
        Predicates::record(Predicates::FLEET, 'ingest_receiving', $this->ingestReceiving($nowMs), $nowSql);

        // JOB 7 proper: the alarms, over every recorded predicate — including the three this
        // process does not evaluate, whose branches the fold records at their own evaluation sites.
        Predicates::alarm($nowMs, $nowSql);

        // LAST, AND AFTER THE WORK RATHER THAN BEFORE IT. § 8.2.4 reads this as "the sweeper ran",
        // and a stamp written at the top of a pass that then died would assert a pass that never
        // finished — the same class of claim § 2.3 refuses for a fold-written lag.
        //
        // STAMPED EVEN WHEN SEATS FAILED, and that is deliberate rather than an oversight: the pass
        // DID run, and withholding the stamp would report a dead sweeper — a different and larger
        // claim than the true one. What says the pass was PARTIAL is the count returned beside it,
        // which is why the count exists at all.
        PlaneClock::stamp(PlaneClock::SWEEP, $nowSql);

        return new SweepPass($seats->count(), $failed);
    }

    /**
     * A seat this pass yielded to another writer: counted and logged below ERROR, and kept out of
     * `SweepPass::$failed`, because the next pass — `CADENCE_S` later — retries it (§ 2.2, § 7.2).
     */
    private function contended(int $seatRef, string $why): void
    {
        Counters::seat($seatRef, 'sweep_seat_contended');

        rescue(fn () => Log::info('sweep: seat contended ('.$why.'); yielding to the next pass', ['seat_ref' => $seatRef]), report: false);
    }

    /**
     * One seat, one transaction: jobs 2 and 4–6 (3 is retired), then the recompute that is job 1's
     * whole effect.
     *
     * Returns `false`, having written nothing, when another writer holds the seat's `seat_state` row.
     */
    private function seat(int $seatRef, int $nowMs, string $nowSql): bool
    {
        // ⛔ THE SEAT'S `seat_state` ROW LOCK FIRST — card#9466, § 6.5's lock-first rule — and
        // `SKIP LOCKED`, so a seat another writer holds is passed over at once rather than waited
        // on: the next pass is 15 s away, and a sweep that queued behind a rebuild's replay would
        // stall every seat after this one. A skipped seat reads as no row.
        //
        // No `lockForUpdate()` fallback for an engine without `SKIP LOCKED`: MariaDB is the only
        // engine this runs on. `bin/deploy.sh`
        // refuses any `DB_CONNECTION` but `mysql`, `Tests\TestCase` aborts a suite whose resolved
        // default connection is anything else, and `config/database.php` states both.
        $state = DB::table('seat_state')->where('seat_ref', $seatRef)
            ->lock('for update skip locked')
            ->first();

        if ($state === null) {
            return false;
        }

        // § 4.5's cascade, computed BEFORE the closing jobs because it is what decides which of
        // them are due. It reads receipt and heartbeat fields only, none of which any job below
        // touches, so computing it early and writing it late cannot disagree with itself.
        $link = Derivation::link(
            Clock::toMs($state->last_receipt_at),
            $state->enabled === null ? null : (bool) $state->enabled,
            $state->oldest_unsent_age_s === null ? null : (int) $state->oldest_unsent_age_s,
            $nowMs,
        );

        $this->orphanCloses($seatRef, $nowSql);                  // JOB 2
        $this->compactionCeilings($seatRef, $nowMs);             // JOB 4 (JOB 3 is retired)

        // The stall a connected client holds, read before JOB 5 clears it. `$state` still names the client's
        // activity: a stall outranks an open call (§ 4.3), so JOB 2 cannot have moved the seat into or out
        // of `stalled`.
        $stall = SeatFacts::stall($seatRef, (string) $state->activity_state);

        if (in_array($link, ['stale', 'offline'], true)) {
            $this->leavingLive($seatRef, $nowSql);               // JOB 5
        }

        if ($link === 'offline') {
            $this->quiesce($seatRef, $nowSql);                   // JOB 6
        }

        // JOB 1 — staleness. The recompute writes `link_state` and `render_state` and, through
        // § 6.5's per-writer rule, bumps `state_version` and enqueues the delta when a
        // version-bearing field moved. `staleness_sweep` is § 4.5's cause value for both the
        // render itself and the leaving-live writes: "one rule, one cause value".
        //
        // THE FINGERPRINT IS SAMPLED HERE, WITH JOB 5's TWO MEMBERS CARRIED OVER FROM ABOVE IT. Jobs 2 and
        // 6 sample before their own writes and settle them, so what is read here is what the client
        // holds, except for JOB 5's: it settles through this recompute, so its clear is already in the
        // store and the stall would read the same on both sides and never reach the patch.
        //
        // Sampling the whole fingerprint above JOB 5 instead would be wrong: JOB 6 settles in between
        // and moves `render_state`, so this recompute would record that render change a second time.
        $this->recompute->forSeat(
            $seatRef,
            [
                ...SeatFacts::versionBearing($seatRef),
                'api_error_type' => $stall?->api_error_type,
                'stalled_since' => $stall?->stalled_since,
            ],
            'staleness_sweep',
            ['job' => 'sweep', 'link_state' => $link],
        );

        $this->predicates($seatRef, $nowMs, $nowSql);            // JOB 7, per-seat half

        return true;
    }

    // ── JOB 2: orphan-timeout closes (§ 4.6, § 4.7) ──────────────────────────────────────────

    /**
     * Close every call past its MATERIALIZED `orphan_due_at`, but the helpers a waiting seat keeps
     * (`keptByAWait()`).
     *
     * The due time is written onto the row by the fold, at the open, at each renewal of a
     * dispatch's and at the end of a wait (§ 4.7), rather than computed here, and that is not an
     * optimisation: "changing a constant later does not retroactively rewrite history — a call
     * opened under a 15-minute rule keeps its 15-minute deadline even if the constant moves, which
     * is what makes the `late_completion` counter interpretable across a change." So the close is one
     * indexed range scan and reads no constant at all. The hold is the one place this process
     * writes a due time, an hour ahead at a time.
     *
     * The BASIS is `received_at`, already baked into `orphan_due_at` by the projector: "a timeout
     * is a statement about how long WE have waited. Measuring it on the seat's clock makes a
     * +10-minute skewed seat's calls expire on arrival and a −10-minute one's expire ten minutes
     * late" (§ 4.7).
     */
    private function orphanCloses(int $seatRef, string $nowSql): void
    {
        $due = DB::table('calls')
            ->where('seat_ref', $seatRef)
            ->whereNull('closed_at')
            ->whereNotNull('orphan_due_at')
            ->where('orphan_due_at', '<=', $nowSql)
            ->get(['id', 'call_id', 'is_dispatch', 'opened_at']);

        if ($due->isEmpty()) {
            return;
        }

        $held = $this->keptByAWait($seatRef, $due->where('is_dispatch', true));
        ServerClose::putOff($held, Clock::fromMs(Clock::toMs($nowSql) + Projector::ORPHAN_DISPATCH_MS));
        $due = $due->pluck('id')->diff($held);

        if ($due->isEmpty()) {
            return;
        }

        // ⛔ SAMPLED BEFORE THE CLOSES BELOW — card #7837's defect, in the sweeper. `subagents` and
        // `subagents_open` read `calls` DIRECTLY (`SeatFacts::openSubagents()`, `closed_at IS
        // NULL`), so a fingerprint sampled after this job's UPDATEs has the orphaned intern gone
        // from BOTH sides and § 8.3's patch never carries it — a desk keeps rendering a subagent
        // the server timed out fifteen minutes ago. Nothing else here moves: the UPDATE touches no
        // `seat_state` column, so `render_state` and therefore this job's transition row are
        // unchanged by moving the sample.
        //
        // ⚠ BELOW THE EARLY RETURN AND NOT AT THE TOP OF THE METHOD, so this job costs a seat with
        // nothing due exactly what it cost before — this method runs on every seat on every one of
        // § 4.6's 5,760 passes a day, and a fingerprint read is ~5 indexed SELECTs. The hold above
        // writes `orphan_due_at` alone, which is in no fingerprint, so sampling after it still
        // satisfies the rule (`$before` is taken before the first write that moves a member of it).
        $before = SeatFacts::versionBearing($seatRef);

        // The server's own close time on both clocks: it observed nothing on the seat's.
        ServerClose::calls($due, $nowSql, $nowSql, 'orphan_timeout', 'server_orphan');

        // § 5's `call_closed_by_wire`, SERVER branch: one evaluation per call closed above, recorded in
        // one write.
        Predicates::record($seatRef, 'call_closed_by_wire', false, $nowSql, $due->count());

        Counters::seat($seatRef, 'orphan_timeout_closes', $due->count());

        $this->recompute->forSeat(
            $seatRef,
            $before,
            'orphan_timeout',
            ['job' => 'orphan_timeout', 'calls' => $due->count()],
            owesRow: true,
        );
    }

    /**
     * Of the helpers whose hour is up, those that stay because the seat waits for a person (§ 4.6).
     *
     * @param  Collection<int, object>  $helpers  dispatch calls past their due time
     * @return Collection<int, int> their `calls.id`
     */
    private function keptByAWait(int $seatRef, Collection $helpers): Collection
    {
        if ($helpers->isEmpty()
            || DB::table('attention_requests')->where('seat_ref', $seatRef)->whereNull('resolved_at')->doesntExist()) {
            return collect();
        }

        return SignOfLife::since(SignOfLife::lastWait($seatRef), $seatRef, $helpers);
    }

    // ── JOB 3: retired (card#9527) ───────────────────────────────────────────────────────────
    //
    // This was the 60-minute attention ceiling. The operator's ruling of 2026-09-14 removed it: a
    // seat waiting on a human stays `blocked` until an event ends the wait, so an attention
    // request has no time-derived exit and this process has nothing to do for one (§ 4.4). The
    // numbering of the jobs below is kept, so every "JOB n" reference in this file, its tests and
    // their history still names the same job.

    // ── JOB 4: compaction ceilings (§ 4.6) ───────────────────────────────────────────────────

    /**
     * Close an open `sessions.compaction_open_since` 15 minutes after the `compaction.start`
     * RECEIPT.
     *
     * NO TRANSITION ROW AND NO DELTA, and that is a consequence of § 4.8 rather than an omission:
     * "§ 4.3 reads no compaction fact, so a seat compacting between turns derives from `L`". The
     * compaction is a fact with a ceiling, a counter and a drill-down row, and it is deliberately
     * not a state — "a compaction is the harness reclaiming context, not the agent doing work, and
     * rendering `working` for it would put a busy desk on the floor for a seat whose agent is
     * idle". Nothing version-bearing moves, so nothing is announced.
     *
     * "Rising ⇒ `compaction.end` is not arriving; `PostCompact` is one of D1's un-driven hook
     * stubs, so this is the instrument that says so" (§ 7.2).
     */
    private function compactionCeilings(int $seatRef, int $nowMs): void
    {
        $closed = DB::table('sessions')
            ->where('seat_ref', $seatRef)
            ->whereNotNull('compaction_open_since')
            ->whereNotNull('compaction_open_received_at')
            ->where('compaction_open_received_at', '<=', Clock::fromMs($nowMs - self::COMPACTION_CEILING_MS))
            ->update(['compaction_open_since' => null, 'compaction_open_received_at' => null]);

        Counters::seat($seatRef, 'compaction_ceiling_closed', $closed);
    }

    // ── JOB 5: the leaving-live clears (§ 4.5) ───────────────────────────────────────────────

    /**
     * The CURRENT-CLAIM fact a seat loses when it goes quiet: the `stalled` flag.
     *
     * § 4.5, stated once there and executed once here: when a seat's `link_state` becomes `stale`
     * **or `offline`** — both, "because a seat silent for more than 900 s between two sweep passes
     * takes `offline` directly and never has a pass in which rule 3 matched" — the sweeper clears
     * `sessions.stalled_since` for every session of that seat whose `stalled_since IS NOT NULL` and
     * whose `stalled_cleared_by IS NULL`.
     *
     * ⛔ AN OPEN ATTENTION REQUEST IS NOT CLEARED HERE ANY MORE (card#9527). Until then this job
     * also resolved it `seat_left_live`, and a laptop lid closed on a waiting prompt cleared a wait
     * that was still waiting when the lid opened. The operator's ruling of 2026-09-14 is that a
     * wait does not end because the seat went quiet: the request
     * stays open underneath, § 4.2 renders the transport state over it, and the seat renders
     * `blocked` again if it comes back still waiting (§ 4.4).
     *
     * `idle` IS DELIBERATELY NOT IN THIS RULE (§ 4.4, § 4.5), and neither is `blocked` now: both are
     * MASKED by leaving `live` through § 4.2's precedence rather than cleared. `stalled` is the one
     * claim this still clears: a rate limit is the API's, not a human's — it lapses on its own and
     * nobody is answering it — so a seat returning at 400 s must not re-render one whose evidence is
     * five minutes stale (§ 4.4's `stalled` rows).
     *
     * `stalled_since` IS NULLED and not merely stamped, which is the opposite of what the
     * projector's `session.end` path does, and the asymmetry is § 4.3's `S` fact:
     * *(`stalled_since` set AND `ended_at` null)*. A `session.end` makes `S` false through its
     * SECOND term, so nulling the first would destroy the narrative for nothing. A seat going quiet
     * ends no session, so only the first term is available.
     */
    private function leavingLive(int $seatRef, string $nowSql): void
    {
        $cleared = DB::table('sessions')
            ->where('seat_ref', $seatRef)
            ->whereNotNull('stalled_since')          // never stamp a session that was not stalled
            ->whereNull('stalled_cleared_by')        // never overwrite a clearer already recorded
            ->update(['stalled_since' => null, 'stalled_cleared_by' => 'left_live', 'updated_at' => $nowSql]);

        Counters::seat($seatRef, 'left_live_cleared_stalls', $cleared);

        // NO SETTLE OF ITS OWN. § 4.5: "The write records a transition `cause` of
        // `staleness_sweep`, which is the same cause the `stale` and `offline` renders themselves
        // carry: one rule, one cause value." The pass's own recompute is that row, and it runs
        // after this job — so the row records the render this clear helped produce, rather than a
        // second row for the same physical event of a seat going quiet.
    }

    // ── JOB 6: offline quiescence (§ 4.6) ────────────────────────────────────────────────────

    /**
     * When a seat crosses `offline`, close its open facts. Transition `cause: offline_quiesce`.
     *
     * ⛔ THE ORDER INSIDE THIS METHOD IS THE DOCUMENT'S AND IT DECIDES WHICH COUNTER MOVES.
     * § 4.6: quiescence closes the CALLS **before** it marks the session ended, "so here the
     * session close finds none: `last_turn_aborted_count` is **0**, `session_close_orphans` does
     * not move, and each of those calls is closed once and counted once, by
     * `offline_quiesced_calls`. The turn is this paragraph's for the same reason —
     * `turn_close_source: server_offline`, not `session_close`. One physical event, one set of
     * values, one counter; the alternative is two rules closing one call twice and a drill-down
     * left to guess which of the two closes was the real one."
     *
     * ⛔ AND WHAT IT DELIBERATELY DOES NOT TOUCH — WHICH IS THE PROPERTY, NOT THE ORDER. The
     * `stalled` flag and any open attention request are absent from every statement below. The
     * request is left open for the operator's ruling (card#9527): a seat that comes back from
     * `offline` still waiting renders `blocked` again, and one that comes back with activity has
     * that activity resolve it (§ 4.4). The flag's absence is load-bearing for § 4.6's rule: "a
     * `server_offline` clearer and a `seat_offline` resolution are
     * values no path can select; they were declared once and are DELETED rather than kept as
     * unreachable § 6.4 members" (§ 4.6). § 4.6 reaches that conclusion by ORDERING — the
     * leaving-live clear "ran ~40 sweep passes earlier, at 300 s; on the one-pass jump it runs in
     * THIS pass, ahead of quiescence" — but ordering alone would only make the second write
     * REDUNDANT, not impossible. What makes it impossible is that this method has no such write at
     * all, so § 4.6's real requirement holds however the two are scheduled: "ONE QUIET SEAT, ONE
     * WRITE-SITE, ON THE EARLIER EDGE… what is refused is a SECOND sweeper write for the one
     * physical event of a seat going quiet, the alternative being two sweeper jobs racing to record
     * different clearers for it, which § 4.3's reason table would then read as two different
     * diagnoses."
     *
     * NOTHING IS SYNTHESIZED ONTO THE WIRE (§ 4.8): these are ledger writes only. `events` contains
     * only what seats sent, which is what makes § 6.6's replay meaningful.
     *
     * WHY QUIESCE AT ALL, when the render already shows `offline`? "Because a seat that comes back
     * must not inherit an hour-old open call as CURRENT WORK, and because the facts feed counters
     * and the drill-down." The projections are idempotent upserts precisely so the return path is
     * ordinary: a `tool.end` for a call the server already closed is D1 § 12.5's late close, and an
     * event stamped after the close re-opens a session this job closed (`Projector::ensureSession`,
     * card#11547, card#11561). A helper's dispatch call re-opens at the helper's next command
     * (`Projector::helperStartedACommand`), or at the seat's first heartbeat if it is back still waiting for a person
     * (`Projector::putBackTheHelpersOfAWait`). The session's reopen does NOT count `session_reopened`,
     * whose consequence is the 90-minute `inferred_silence` rule; this job's close was counted here,
     * by `offline_quiesced_sessions`.
     */
    private function quiesce(int $seatRef, string $nowSql): void
    {
        $calls = DB::table('calls')
            ->where('seat_ref', $seatRef)->whereNull('closed_at')
            ->pluck('id');

        // NOTHING BELOW RUNS UNLESS THERE IS SOMETHING TO CLOSE. This job is level-triggered, so an
        // offline seat is visited on every one of the 5,760 passes a day and has nothing left open after
        // the first: turns and compactions are closed below only on sessions that have not ended. It is
        // also what lets the settle at the foot owe its row unconditionally: a seat with nothing open
        // must not be given a transition row and a delta on every pass.
        //
        // Read from the ledger under the seat's lock, which the fold also takes first, so no fold can
        // open a call or a session between this check and the commit; whatever a fold opens afterwards,
        // the next pass finds here.
        if ($calls->isEmpty()
            && DB::table('sessions')->where('seat_ref', $seatRef)->whereNull('ended_at')->doesntExist()) {
            return;
        }

        // ⛔ SAMPLED BEFORE THE CLOSES BELOW — card #7837, the same defect `orphanCloses()` above
        // carries and with a wider population, because this job closes EVERY open call and EVERY
        // open session. Sampled afterwards, `subagents` / `subagents_open` (read from `calls`) and
        // `api_error_type` and `stalled_since` (read from a `stalled_since IS NOT NULL AND ended_at IS NULL`
        // session) are already at their post-write values on both sides and never reach the patch.
        $before = SeatFacts::versionBearing($seatRef);

        // ⛔ THE TURN AND SESSION CLOSES ARE STAMPED ON THE SEAT'S CLOCK, NEVER ON `$nowSql`
        // (card#11559). `last_turn_ended_at` and `ended_at` are seat-clock columns: every wire close
        // writes its event's `event_time`, the fold orders the seat's next event against them
        // (`Projector::groupIsOlder`), and § 4.3's `L` is the session whose `last_turn_ended_at` is
        // greatest. A server instant in them refused every event the seat stamped before it — a
        // `turn.end` spooled through a network outage, or any event from a seat whose clock runs
        // behind — as older than a close the seat never made. The stamp is the earliest seat-clock
        // instant the close can have happened at: one millisecond after the newest event the fold
        // applied to any of this seat's sessions, because every one of those was observed while
        // the turn being closed was still open. So the close sorts after everything the seat said
        // before it went quiet and before anything it says once it is back (FLEET-STATE.md § 4.6).
        // The server's own instant is `updated_at`, and the transition row this job owes.
        $newest = DB::table('sessions')->where('seat_ref', $seatRef)->max('applied_event_time');
        $sealSql = $newest === null ? null : Clock::fromMs(Clock::toMs($newest) + 1);

        // The server's instant on both clocks, unlike the turn's and the session's below: no rule orders
        // a seat event against a call's `closed_at` (FLEET-STATE.md § 4.6).
        ServerClose::calls($calls, $nowSql, $nowSql, 'seat_offline', 'server_offline');
        Predicates::record($seatRef, 'call_closed_by_wire', false, $nowSql, $calls->count());

        $turns = DB::table('sessions')
            ->where('seat_ref', $seatRef)->whereNull('ended_at')->where('turn_open', true)
            ->update([
                'turn_open' => false,
                'turn_close_source' => 'server_offline',
                // A turn recorded as ended WITHOUT a `turn.end`, "so the derivation lands on
                // `unknown` / `session_closed_turn_open` rather than on a null `L`" (§ 4.6). Never
                // `idle`: no `turn.end(stop_hook, [])` was ever observed.
                'last_turn_end_reason' => 'server_session_close',
                'last_turn_ended_at' => $sealSql,
                // ZERO, and § 4.6 says why in terms: "the calls were closed by the step before this
                // one and counted there, so this turn close aborts none of its own".
                'last_turn_aborted_count' => 0,
                'updated_at' => $nowSql,
            ]);

        $compactions = DB::table('sessions')
            ->where('seat_ref', $seatRef)->whereNull('ended_at')->whereNotNull('compaction_open_since')
            ->update(['compaction_open_since' => null, 'compaction_open_received_at' => null, 'updated_at' => $nowSql]);

        $sessions = DB::table('sessions')
            ->where('seat_ref', $seatRef)->whereNull('ended_at')
            ->update(['ended_at' => $sealSql, 'closed_by' => 'server_offline', 'updated_at' => $nowSql]);

        Counters::seat($seatRef, 'offline_quiesced_calls', $calls->count());
        Counters::seat($seatRef, 'offline_quiesced_sessions', $sessions);
        Counters::seat($seatRef, 'compaction_ceiling_closed', $compactions);

        // The row is owed: something was closed, and `offline_quiesce` is its cause (§ 6.4).
        $this->recompute->forSeat(
            $seatRef,
            $before,
            'offline_quiesce',
            ['job' => 'offline_quiesce', 'calls' => $calls->count(), 'turns' => $turns, 'sessions' => $sessions],
            owesRow: true,
        );
    }

    // ── JOB 7: predicates (§ 5) ──────────────────────────────────────────────────────────────

    /**
     * The three per-seat, per-pass predicates of § 5. Both branch counts, on every evaluation.
     *
     * `seat_live` and `activity_recent` ARE THE DISCRIMINATING PAIR and § 5 says so where it names
     * `activity_recent`'s control: "IF THESE TWO PREDICATES EVER MOVE TOGETHER, ACTIVITY IS BEING
     * WRITTEN FROM RECEIPT — that is the discriminating pair, and it is the mechanised form of
     * § 3." They are evaluated here, side by side, off two different columns, for exactly that
     * reason: the heartbeat-only fixture drives `activity_recent` false while `seat_live` stays
     * true, and no wiring mistake can make that happen if the two read one column.
     */
    private function predicates(int $seatRef, int $nowMs, string $nowSql): void
    {
        $state = DB::table('seat_state')->where('seat_ref', $seatRef)->first();

        // A seat that has never reported takes the FALSE branch rather than no branch: § 5 rule 2
        // is "both branch counts, on EVERY evaluation", and a row that skips is a row whose silence
        // is indistinguishable from a predicate nobody runs.
        $receipt = Clock::toMs($state->last_receipt_at);
        Predicates::record($seatRef, 'seat_live',
            $receipt !== null && ($nowMs - $receipt) / 1000 <= Derivation::STALE_AFTER_S, $nowSql);

        $activity = Clock::toMs($state->last_activity_received_at);
        Predicates::record($seatRef, 'activity_recent',
            $activity !== null && ($nowMs - $activity) / 1000 <= Derivation::OFFLINE_AFTER_S, $nowSql);

        // COMPUTED from the cursor and head columns per § 2.3, NEVER read from a stored lag. § 5:
        // "This control is only reachable because the sweeper and the fold are DIFFERENT PROCESSES
        // and the lag's basis is a timestamp two processes write — a stored lag the fold wrote
        // would freeze with it."
        Predicates::record($seatRef, 'fold_current',
            SeatFacts::foldLagMs($state, $nowMs) <= Badges::FOLD_LAG_MS, $nowSql);
    }

    /**
     * § 5's fleet-wide `ingest_receiving`: "any batch received fleet-wide in the last 300 s / none".
     *
     * Read from `seat_state.last_receipt_at`, which the ingest maintains per seat, rather than from
     * `batches` — the maximum over one row per seat is the newest receipt of any seat by
     * definition, and it is the same value § 8.2.4 publishes as `ingest_last_receipt_at`. One fact,
     * one home.
     */
    private function ingestReceiving(int $nowMs): bool
    {
        $newest = DB::table('seat_state')->max('last_receipt_at');

        return $newest !== null && ($nowMs - Clock::toMs($newest)) / 1000 <= Derivation::STALE_AFTER_S;
    }
}
