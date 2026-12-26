<?php

namespace App\Console\Commands;

use App\Console\SeatOption;
use App\Fold\Clock;
use App\Fold\FoldEvent;
use App\Fold\Projector;
use App\Fold\SeatFacts;
use App\Fold\StateRecompute;
use App\Ingest\Counters;
use App\Read\SeatIdentity;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * `docs/design/FLEET-STATE.md § 6.6` — rebuild a seat's state from the log.
 *
 * THE COMMAND SHARES THE FOLD'S CODE, NOT A COPY OF IT: it replays `events` in `id` order through
 * the identical `Projector` and `StateRecompute` the live fold uses. A rebuild that runs different
 * code is a rebuild that proves nothing — and proving something is most of what this exists for.
 * § 6.6 gives three reasons in order of weight: it is the recovery path after a
 * `derivation_error`; it is the migration path when a projection gains a column; and it is the
 * STRONGEST AVAILABLE TEST OF THE DERIVED-NOT-STORED PROPERTY, because AT-D2-10 asserts a rebuilt
 * seat's state equals the incrementally folded one field for field. If it ever does not, some fold
 * rule is reading state that is not in the log, and that rule is a defect by construction.
 */
class RebuildCommand extends Command
{
    protected $signature = 'mezzanine:rebuild
        {--seat= : the seat id}
        {--since= : replay only events received at or after this UTC time, such as 2026-08-23 or "2026-08-23 14:23:14"}';

    protected $description = 'Replay a seat\'s events through the fold (docs/design/FLEET-STATE.md § 6.6)';

    /**
     * Attempts at the whole replay transaction when it throws a concurrency error
     * (`1020`/`1205`/`1213`) — card#9466. The count includes the first attempt.
     *
     * ⚠ THE RETRY IS NOT THE LOCK ORDER, AND IT IS NOT WHAT ABSORBS AN ORDINARY COLLISION. A holder
     * that releases inside the wait raises nothing: the blocked statement waits and proceeds, and
     * `DB::transaction()` retries only a callback that THREW. What the retry is for is the rarer
     * pair: a real `1213`, which MariaDB's deadlock detector breaks in milliseconds so the retry is
     * nearly free, and a `1205` against a holder that releases before the next attempt's own wait
     * runs out — a same-seat replay already in progress, or a fold window, which holds the seat lock
     * for at most `Fold::WINDOW_BUDGET_MS`, the event in flight and its commit (§ 6.5).
     *
     * THE WAIT IS THE SERVER'S DEFAULT `innodb_lock_wait_timeout` (50 s), NOT A PINNED ONE. This is
     * a console command with no HTTP deadline in front of it; `SeatRetirement` pins a short wait
     * because an operator's browser is waiting on that one. The bound is per BLOCKED STATEMENT, not
     * per attempt: `REPLAY_LOCK_ATTEMPTS` × `innodb_lock_wait_timeout` bounds the wait for the seat
     * lock, and once `reset()` holds that lock only a writer that does not lock the seat first can
     * still hold a row the replay touches.
     */
    public const REPLAY_LOCK_ATTEMPTS = 3;

    /**
     * The spellings `--since` takes, all UTC: a day, a time to the minute, second or millisecond, and
     * RFC 3339 with or without milliseconds, which is how the read API writes a receipt.
     */
    private const SINCE_FORMATS = [
        'Y-m-d', 'Y-m-d H:i', 'Y-m-d H:i:s', Clock::FORMAT, 'Y-m-d\TH:i:s\Z', 'Y-m-d\TH:i:s.v\Z',
    ];

    /** Test seam: runs at the top of `reset()`, before the seat lock, once per attempt. */
    public static $beforeReset = null;

    /** Test seam: runs right after `reset()`'s first DELETE. */
    public static $afterFirstDelete = null;

    public function handle(Projector $projector): int
    {
        // ⚠ NOT the container's `StateRecompute`. A rebuild replays the seat's whole retained
        // history through the identical fold path (§ 6.6), so publishing § 8.3's `seat.delta` per
        // replayed event would re-announce, at versions clients already hold, state they were
        // told about the first time — tens of thousands of messages § 8.5 has every client
        // discard as stragglers. `publish: false` is that decision, made at the one line that can
        // see it is a rebuild. See `StateRecompute::__construct()`.
        $recompute = new StateRecompute(publish: false);

        $seat = (string) $this->option('seat');

        if (($refusal = SeatOption::refusal($seat)) !== null) {
            $this->error($refusal);

            return self::INVALID;
        }

        // The live seat of the id, else its latest retired one: a rebuild replays whatever history is kept.
        $seatRef = SeatIdentity::latest($seat)?->seat_ref;

        if ($seatRef === null) {
            $this->error('no such seat: '.$seat);

            return self::FAILURE;
        }

        $seatRef = (int) $seatRef;
        $since = $this->option('since');

        if ($since !== null && ($since = self::sinceSql($since)) === null) {
            $this->error('--since is not a date and time this command reads: give a UTC one, such as 2026-08-23 or "2026-08-23 14:23:14".');

            return self::INVALID;
        }

        $events = DB::table('events')->where('seat_ref', $seatRef)
            ->when($since !== null, fn ($q) => $q->where('received_at', '>=', $since))
            ->orderBy('id');

        $oldest = (clone $events)->value('received_at');

        // A `--since` that leaves nothing to replay is refused, not run as an empty rebuild. `reset()`
        // deletes the projections and sets the cursor to 0, and only a replayed event moves it on, so
        // the live fold would then apply the seat's whole retained history as new, counted and published.
        if ($since !== null && $oldest === null) {
            $newest = DB::table('events')->where('seat_ref', $seatRef)->max('received_at');

            $this->error($newest === null
                ? 'nothing to rebuild from: the seat has no events.'
                : sprintf('no event of %s was received at or after %s; its newest was received at %s. '
                    .'Give that time or an earlier one, or leave --since out to replay every event kept.', $seat, $since, $newest));

            return self::FAILURE;
        }

        DB::transaction(function () use ($seatRef, $events, $oldest, $projector, $recompute, $since) {
            $this->reset($seatRef, $oldest);

            // ⛔ THE REPLAY COUNTS NOTHING (card#11549). `seat_counters` and `seat_predicates` are
            // the record of what the live pipeline observed, and neither is reset, so the fold's
            // counters and predicates, run again over events they already counted, would add one
            // whole replay to every row.
            // `state_rebuilds` and `rebuild_truncated` below are this command's own observations
            // and are counted outside the scope. See `Counters::replaying()`.
            $count = Counters::replaying($seatRef, function () use ($seatRef, $events, $projector, $recompute): int {
                $count = 0;

                foreach ($events->cursor() as $row) {
                    $event = FoldEvent::fromRow($row);

                    // ⛔ THE FOURTH FOLD CALL SITE, AND IT TAKES CARD #7837's FIX BECAUSE § 6.6's
                    // WHOLE CLAIM IS THAT THIS COMMAND SHARES THE FOLD'S CODE RATHER THAN COPYING
                    // IT. A replay that sampled its fingerprint on the other side of `apply()` would
                    // be a rebuild deriving under a rule the live fold no longer uses — and
                    // AT-D2-10, whose entire job is asserting a rebuilt seat equals a folded one,
                    // compares the two through this loop. `publish: false` suppresses the DELTAS,
                    // never the comparison that decides `state_version`.
                    $before = SeatFacts::versionBearing($seatRef);

                    $projector->apply($event);
                    $recompute->after($event, $before);
                    $count++;

                    DB::table('seat_state')->where('seat_ref', $seatRef)->update([
                        'fold_cursor_event_id' => (int) $row->id,
                        'fold_cursor_received_at' => $row->received_at,
                    ]);
                }

                return $count;
            });

            Counters::seat($seatRef, 'state_rebuilds');

            // BOUNDED HONESTLY (§ 6.6): a rebuild can only reconstruct what the retention window
            // still holds. A seat rebuilt after 14 days starts from the oldest retained event, so
            // calls opened before the window are absent and the seat derives from what it has —
            // with this counted and a transition row recording it, rather than a silently
            // shortened history. `--since` is the other way in: it is the operator asking for a
            // shorter window on purpose, and it is truncated by the same definition.
            $truncated = $since !== null
                || DB::table('events')->where('seat_ref', $seatRef)->count() > $count;

            if ($truncated) {
                Counters::seat($seatRef, 'rebuild_truncated');
            }

            // THE MARKER ROW GETS A VERSION OF ITS OWN, like every other transition row (§ 6.5).
            // The replay above minted the seat's history through `StateRecompute`, so this row is
            // the only one written here directly — and read back without this bump it lands on the
            // version the replay's LAST row already announced (a window ending in a `turn.end`,
            // which is most of them), leaving two rows on one version and no delta saying the seat
            // was rebuilt. Bumping keeps `state_version` climbing, which is what § 8.5 needs of a
            // rebuild; AT-D2-10 compares a rebuilt seat to a folded one excluding this column for
            // exactly that reason.
            DB::table('seat_state')->where('seat_ref', $seatRef)
                ->update(['state_version' => DB::raw('state_version + 1')]);

            DB::table('seat_state_transitions')->insert([
                'seat_ref' => $seatRef,
                'state_version' => DB::table('seat_state')->where('seat_ref', $seatRef)->value('state_version'),
                'at' => Clock::sql(now()),
                'from_render_state' => null,
                'to_render_state' => DB::table('seat_state')->where('seat_ref', $seatRef)->value('render_state'),
                'cause' => 'rebuild',
                'cause_event_ref' => null,
                'detail' => json_encode(['events' => $count, 'truncated' => $truncated]),
            ]);

            $this->info(sprintf('rebuilt %s from %d event(s)%s', $seatRef, $count, $truncated ? ' (truncated)' : ''));
        }, self::REPLAY_LOCK_ATTEMPTS);

        return self::SUCCESS;
    }

    /** The stored form of a `--since` in one of `SINCE_FORMATS`, or null for anything else. */
    private static function sinceSql(string $since): ?string
    {
        foreach (self::SINCE_FORMATS as $format) {
            $at = \DateTimeImmutable::createFromFormat('!'.$format, $since, new \DateTimeZone('UTC'));

            // PHP rolls 2026-02-30 over to a day in March; only a value that reads back the same is a real one.
            if ($at !== false && $at->format($format) === $since) {
                return Clock::sql($at);
            }
        }

        return null;
    }

    /**
     * Truncate that seat's projections and reset its cursor.
     *
     * THE CURSOR CLOCK GOES TO THE OLDEST EVENT ABOUT TO BE REPLAYED, NEVER TO `NULL`, so § 2.3's
     * lag stays computable and honest for the length of the run. Setting it null would make
     * `server_now − NULL` unavailable on exactly the seat an operator is watching recover, and
     * § 2.3 rejects the read-time `COALESCE` that would paper over it for the same reason: the
     * fallback reads HEALTHY on the one state the instrument is for.
     *
     * `seat_state.fold_errors` IS reset and `seat_counters.fold_error` is NOT. § 7.2 says the
     * counters are never reset, "not on a rebuild" — they are the monotonic record. The
     * `seat_state` column is DERIVED state (it is what raises the `derivation_error` badge), and a
     * rebuild whose whole purpose is recovering from a poison event must be able to clear the
     * badge it recovered from. Leaving it would also break AT-D2-10's column equality for a reason
     * that is not a defect.
     *
     * `state_version` is PRESERVED and keeps climbing: § 8.5 makes it the feed's ordering key and a
     * version that went backwards would make every connected client's gap check fire. AT-D2-10
     * excludes it from the comparison by name.
     *
     * ⛔ THE SEAT'S `seat_state` ROW LOCK IS THE FIRST STATEMENT, BEFORE THE DELETES — card#9466,
     * § 6.5's lock-first rule, which the ingest follows. Taken after them, the replay would already
     * hold `attention_requests`/`calls`/`sessions` rows while it waited for `seat_state`, and a
     * writer holding `seat_state` that then needed one of those rows would close the cycle. The
     * lock is held for the whole replay: `reset()` runs inside the replay's transaction, which
     * already wrote `seat_state` from here to its commit, so what moved is only WHEN it is taken.
     */
    private function reset(int $seatRef, ?string $oldest): void
    {
        if (self::$beforeReset !== null) {
            (self::$beforeReset)($seatRef);
        }

        DB::table('seat_state')->where('seat_ref', $seatRef)->lockForUpdate()->value('seat_ref');

        DB::table('attention_requests')->where('seat_ref', $seatRef)->delete();

        if (self::$afterFirstDelete !== null) {
            (self::$afterFirstDelete)($seatRef);
        }

        DB::table('calls')->where('seat_ref', $seatRef)->delete();
        DB::table('sessions')->where('seat_ref', $seatRef)->delete();

        DB::table('seat_state')->where('seat_ref', $seatRef)->update([
            'render_state' => 'offline',
            'link_state' => 'offline',
            'activity_state' => 'unknown',
            'unknown_reason' => 'no_data_yet',
            'current_session_ref' => null,
            'current_call_ref' => null,
            'longest_call_ref' => null,
            'step_call_ref' => null,
            'open_calls' => 0,
            'open_turn' => false,
            'open_attention_ref' => null,
            'idle_since' => null,
            'last_activity_event_time' => null,
            'last_activity_received_at' => null,
            'last_activity_kind' => null,
            'last_event_seq_epoch' => null,
            'last_event_seq' => null,

            // THE HEARTBEAT SNAPSHOT GROUP IS RESET TOO, AND THE REASON IS THE GUARD RATHER THAN
            // TIDINESS: `Projector::heartbeat` refuses a heartbeat whose `received_at` is older
            // than `last_heartbeat_received_at`, so leaving that column at the live fold's value
            // would make the rebuild SKIP EVERY REPLAYED HEARTBEAT and land on a different
            // `enabled`, a different `link_state` and a different badge set. AT-D2-10 would then
            // report a divergence caused by the rebuild's own bookkeeping rather than by a fold
            // rule reading outside the log, which is the one thing that test is for.
            'last_heartbeat_received_at' => null,
            'spool_lag_events' => null,
            'oldest_unsent_age_s' => null,
            'enabled' => null,
            'protocol_agent_name' => null,
            'protocol_agent_name_check' => null,
            'protocol_agent_role' => null,
            'roundtable_agent_name' => null,
            'roundtable_agent_name_check' => null,
            'board_user_declared' => null,
            'board_fingerprint_declared' => null,
            'reporter_uptime_s' => null,
            'reporter_version' => null,
            'reporter_platform' => null,
            'harness_label' => null,
            'heartbeat_counters' => null,
            'heartbeat_predicates' => null,
            'selftest_failed' => null,
            'reporter_degraded' => null,
            'server_badges' => null,

            // `badge_first_seen` is deliberately NOT reset. § 7.3 defines it as "the time THIS
            // SERVER first saw [the badge] present", and a rebuild is the same server — a badge
            // that has been up since Tuesday has been up since Tuesday whether or not its seat was
            // rebuilt this afternoon. `Badges::firstSeen` keeps the entry for a badge that is still
            // present and drops one that has cleared, so a rebuild that genuinely clears a badge
            // (the `derivation_error` it was run to recover from) still drops it.
            'context_used_pct' => null,
            'context_used_tokens' => null,
            'context_total_tokens' => null,
            'context_source' => null,
            'context_sampled_at' => null,
            'context_sampled_received_at' => null,
            'model_label' => null,
            'task_title' => null,
            'task_source' => null,
            'task_ref' => null,
            'task_as_of' => null,
            'task_degraded' => false,
            // card#12447: tier 4's slot is PROJECTION, so the replay re-derives it (D2 § 6.4) — and it must
            // be nulled here or the guard on `todo_event_time` would refuse every replayed `todo.progress`.
            'todo_title' => null,
            'todo_as_of' => null,
            'todo_event_time' => null,
            'fold_errors' => 0,
            'fold_cursor_event_id' => 0,
            'fold_cursor_received_at' => $oldest ?? Clock::sql(now()),
        ]);
    }
}
