<?php

namespace Tests\Feature\Fold;

use App\Sweep\Sweep;
use Illuminate\Support\Facades\DB;

/**
 * The migration that adds `sessions.turn_opened_at` leaves every seat the step it had, and gives a turn
 * that a `session.end` followed after an offline close the mark the fold now writes.
 *
 * It runs the migration by hand, on committed rows: `RefreshDatabase` applies it to an empty table, where
 * its two updates have nothing to do, and DDL commits whatever transaction it is in.
 */
class TheTurnOpenerMigrationKeepsEveryStepTest extends CommittedSeatTestCase
{
    /** @var array{plane: list<object>, fleetPredicates: list<object>} */
    private array $fleetState;

    protected function install(): string
    {
        return 'turn-opener-migration';
    }

    protected function setUp(): void
    {
        parent::setUp();

        $this->fleetState = $this->snapshotFleetState();
    }

    protected function tearDown(): void
    {
        $this->restoreFleetState($this->fleetState);

        parent::tearDown();
    }

    private function migrateAgain(callable $onThePreviousSchema): void
    {
        $this->on(self::FIXTURE, function () use ($onThePreviousSchema) {
            $migration = require database_path('migrations/2027_01_01_000000_add_turn_opened_at_to_sessions.php');
            $migration->down();

            try {
                $onThePreviousSchema();
            } finally {
                $migration->up();
            }
        });
    }

    public function test_a_seat_that_had_a_step_keeps_it(): void
    {
        $this->write(self::WRITER_1, $this->batch([$this->turnStart(), $this->toolStart($this->ulid())]));
        $this->foldUntilCaughtUp(self::FOLD);

        $step = $this->state()->step_call_ref;
        $this->assertNotNull($step, 'the control: the seat has a step');

        $this->migrateAgain(fn () => null);

        $session = DB::connection(self::FIXTURE)->table('sessions')->where('seat_ref', $this->seatRef)->first();
        $this->assertNotNull($session->turn_started_at, 'the control: the session was prompted');
        $this->assertSame($session->turn_started_at, $session->turn_opened_at);

        $this->on(self::SWEEP, fn () => app(Sweep::class)->pass());
        $this->assertSame($step, $this->state()->step_call_ref, 'the first recompute after the migration lost the step');
    }

    public function test_only_a_turn_whose_session_the_seat_ended_is_marked_as_ended(): void
    {
        $at = '2026-08-26 11:00:00.000';
        $row = fn (string $session, string $closedBy): array => [
            'seat_ref' => $this->seatRef, 'session_id' => $session, 'updated_at' => $at,
            'ended_at' => $at, 'closed_by' => $closedBy, 'turn_close_source' => 'server_offline',
            'applied_event_time' => $at, 'applied_seq_epoch' => '01K3T0000A5N7M2X9V4B6D0FGH', 'applied_seq' => 1,
        ];

        $this->migrateAgain(fn () => DB::table('sessions')->insert([
            $row('ended-by-the-seat', 'wire'), $row('still-offline', 'server_offline'),
        ]));

        $this->assertSame(
            ['ended-by-the-seat' => 'session_close', 'still-offline' => 'server_offline'],
            DB::connection(self::FIXTURE)->table('sessions')->where('seat_ref', $this->seatRef)
                ->orderBy('session_id')->pluck('turn_close_source', 'session_id')->all(),
        );
    }
}
