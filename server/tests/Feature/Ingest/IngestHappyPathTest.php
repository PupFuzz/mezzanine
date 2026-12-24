<?php

namespace Tests\Feature\Ingest;

use App\Ingest\BatchWriter;
use App\Ingest\SchemaVersions;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * The `202` path, the § 4.6 response body, and the seat_state columns the ingest writes.
 */
class IngestHappyPathTest extends IngestTestCase
{
    protected function tearDown(): void
    {
        BatchWriter::$afterLock = null;
        Carbon::setTestNow();

        parent::tearDown();
    }

    public function test_a_valid_batch_is_accepted_with_the_section_4_6_body(): void
    {
        $batch = $this->validBatch();

        $response = $this->postBatch($batch);

        $response->assertStatus(202)
            ->assertJson([
                'batch_id' => $batch['batch_id'],
                'accepted' => 1,
                'duplicates' => 0,
                'ignored_unknown_kinds' => 0,
                'coerced_enum_values' => 0,
            ]);

        // § 4.6's body has exactly these six keys. `ignored_unknown_fields` is a § 12.7 counter
        // and is deliberately NOT here: adding it would be a wire change with no version bump
        // behind it, on the one response the whole fleet parses.
        $this->assertSame([
            'batch_id', 'accepted', 'duplicates', 'ignored_unknown_kinds',
            'coerced_enum_values', 'server_time',
        ], array_keys($response->json()));

        $this->assertSame(1, $this->storedEvents());
    }

    public function test_the_stored_event_keeps_the_seat_clock_and_the_ordering_key_verbatim(): void
    {
        $this->postBatch($this->validBatch([
            $this->event(['event_time' => '2026-08-23T14:06:58.004Z', 'seq' => 48209]),
        ]))->assertStatus(202);

        $row = DB::table('events')->where('seat_ref', $this->seatRef)->first();

        // D1 § 12.5 / D2-MUST #4: `event_time` is the seat clock, stored verbatim and never
        // rewritten, and `(event_time, seq_epoch, seq)` is the ordering key. `received_at` is a
        // SEPARATE column, not a replacement for it.
        $this->assertStringStartsWith('2026-08-23 14:06:58.004', (string) $row->event_time);
        $this->assertSame('01K3T0000A5N7M2X9V4B6D0FGH', $row->seq_epoch);
        $this->assertSame(48209, (int) $row->seq);
        $this->assertNotSame((string) $row->event_time, (string) $row->received_at);
    }

    public function test_the_ingest_writes_head_receipt_and_skew_and_seeds_the_fold_cursor_once(): void
    {
        $before = DB::table('seat_state')->where('seat_ref', $this->seatRef)->first();

        // The provisioned-but-silent state D2 § 6.4's comment describes.
        $this->assertSame(0, (int) $before->head_event_id);
        $this->assertNull($before->fold_cursor_received_at);
        $this->assertNull($before->last_receipt_at);
        $this->assertSame('offline', $before->render_state);
        $this->assertSame('no_data_yet', $before->unknown_reason);

        $this->postBatch($this->validBatch())->assertStatus(202);

        $first = DB::table('seat_state')->where('seat_ref', $this->seatRef)->first();

        $this->assertGreaterThan(0, (int) $first->head_event_id);
        $this->assertNotNull($first->fold_cursor_received_at);
        $this->assertNotNull($first->last_receipt_at);
        $this->assertNotNull($first->clock_skew_ms);

        $seed = $first->fold_cursor_received_at;

        // D2 § 2.3: only a batch that finds the seat caught up seeds the clock, and the fold has not
        // run. A second write would drag `fold_lag_ms` back to zero on every batch, which is
        // the frozen-fold instrument silently disabling itself.
        $this->travel(2)->seconds();
        $this->postBatch($this->validBatch())->assertStatus(202);

        $second = DB::table('seat_state')->where('seat_ref', $this->seatRef)->first();

        $this->assertSame($seed, $second->fold_cursor_received_at);
        $this->assertGreaterThan((int) $first->head_event_id, (int) $second->head_event_id);
        $this->assertNotSame($first->last_receipt_at, $second->last_receipt_at);
    }

    public function test_the_ingest_does_not_write_the_columns_card_7339_owns(): void
    {
        // Not a tidiness assertion. `last_event_seq` is the APPLIED mark — the newest
        // `(seq_epoch, seq)` the fold has applied, which `delivery.last_seq` publishes — and the
        // ingest moving it on arrival would publish a position the fold has not reached and move
        // it backwards on a late batch (AT-12's defect, one column over). The ingest writes its own
        // RECEIVED mark instead (card#12210), asserted below. `state_version` bumped here would
        // mint a feed delta for a heartbeat, which D2 § 6.4 excludes by construction.
        $this->postBatch($this->validBatch())->assertStatus(202);

        $row = DB::table('seat_state')->where('seat_ref', $this->seatRef)->first();

        $this->assertNull($row->last_event_seq);
        $this->assertNull($row->last_event_seq_epoch);
        $this->assertSame(0, (int) $row->state_version);
        $this->assertSame(0, (int) $row->fold_cursor_event_id);
        $this->assertNull($row->last_activity_event_time);
        $this->assertNull($row->last_activity_kind);

        // card#12210 — the received mark: the batch's epoch, its highest `seq`, and the row's own
        // receipt, so the next batch trusts it.
        $this->assertSame('01K3T0000A5N7M2X9V4B6D0FGH', $row->last_received_seq_epoch);
        $this->assertSame(48209, (int) $row->last_received_seq);
        $this->assertNotNull($row->last_receipt_at);
        $this->assertSame($row->last_receipt_at, $row->last_received_seq_at);
    }

    public function test_the_batch_row_records_the_per_batch_counters_and_the_skew_gauge(): void
    {
        $this->postBatch($this->validBatch([$this->event(), $this->event()]))->assertStatus(202);

        $row = DB::table('batches')->where('seat_ref', $this->seatRef)->first();

        $this->assertSame(2, (int) $row->event_count);
        $this->assertSame(2, (int) $row->accepted);
        $this->assertSame(0, (int) $row->duplicates);
        $this->assertSame(202, (int) $row->response_status);
        $this->assertSame('linux', $row->reporter_platform);

        // `sent_at` in the fixture is in the past, so the server clock is ahead: a positive skew.
        $this->assertGreaterThan(0, (int) $row->clock_skew_ms);
    }

    public function test_a_wait_for_the_seat_lock_moves_received_at_and_leaves_the_skew_gauge_on_the_arrival_clock(): void
    {
        // card#9398: `received_at` is stamped AFTER the seat lock, and `clock_skew_ms` keeps D1
        // § 10.1's meaning — the request's ARRIVAL against the seat's `sent_at`. Were the gauge read
        // off the post-lock stamp, a post that waited out a fold window for this seat would carry
        // the wait into the skew and could cross the ±120 s `clock_skew` badge on a correct clock.
        Carbon::setTestNow(Carbon::parse('2026-08-23 14:07:20.000', 'UTC'));
        $waitS = 30;

        // The wait itself is simulated at the seam that fires once the lock is held.
        BatchWriter::$afterLock = function () use ($waitS) {
            BatchWriter::$afterLock = null;
            Carbon::setTestNow(Carbon::now()->addSeconds($waitS));
        };

        $this->postBatch($this->validBatch(overrides: ['sent_at' => '2026-08-23T14:07:11.482Z']))->assertStatus(202);

        $batch = DB::table('batches')->where('seat_ref', $this->seatRef)->first();
        $state = DB::table('seat_state')->where('seat_ref', $this->seatRef)->first();
        $arrivalSkewMs = (int) round((Carbon::parse('2026-08-23 14:07:20.000', 'UTC')->getPreciseTimestamp(3)
            - Carbon::parse('2026-08-23 14:07:11.482', 'UTC')->getPreciseTimestamp(3)));

        $this->assertSame('2026-08-23 14:07:50.000', substr((string) $batch->received_at, 0, 23),
            'received_at was not stamped after the seat lock');
        $this->assertSame($arrivalSkewMs, (int) $batch->clock_skew_ms, 'the lock wait moved the batch skew gauge');
        $this->assertSame($arrivalSkewMs, (int) $state->clock_skew_ms, 'the lock wait moved the seat skew gauge');
    }

    public function test_health_reports_the_one_declared_accepted_set(): void
    {
        $this->call('GET', '/api/ingest/health', server: $this->serverHeaders([
            'Authorization' => 'Bearer '.$this->token,
        ]))->assertOk()->assertJson([
            'accepted_schema_versions' => [1],
            'min_reporter_version' => '0.1.0',
            // The constant itself, never a literal: a literal here would be a copy of the version
            // every reporter bump must edit, which neither the pin test nor the guard watches.
            'current_reporter_version' => SchemaVersions::CURRENT_REPORTER_VERSION,
        ]);
    }

    public function test_health_refuses_without_a_token(): void
    {
        $this->call('GET', '/api/ingest/health', server: $this->serverHeaders([]))
            ->assertStatus(401)
            ->assertJson(['error' => 'unauthenticated']);
    }
}
