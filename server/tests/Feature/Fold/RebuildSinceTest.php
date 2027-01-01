<?php

namespace Tests\Feature\Fold;

use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * D2 § 6.6 — a `--since` the rebuild cannot use is refused before anything is written.
 *
 * A rebuild that deletes the projections and replays nothing leaves the cursor at 0 below a head that
 * is not, and the live fold then applies the seat's whole retained history as new: counted and
 * published. So each refusal below is followed by a live fold, which must find nothing to do.
 */
class RebuildSinceTest extends FoldTestCase
{
    public function test_a_since_after_the_newest_event_is_refused_and_writes_nothing(): void
    {
        $newest = $this->foldOneTurn();

        $this->assertRefused('2026-12-01', [
            'received at or after 2026-12-01 00:00:00.000',
            'newest was received at '.$newest,
            'leave --since out',
        ]);
    }

    #[DataProvider('unusable')]
    public function test_a_since_that_is_not_a_datetime_is_refused_and_writes_nothing(string $since): void
    {
        $this->foldOneTurn();

        $this->assertRefused($since, ['--since is not a date and time', '2026-08-23 14:23:14']);
    }

    /** @return array<string, array{string}> */
    public static function unusable(): array
    {
        return [
            'a word' => ['yesteday'],
            'nothing' => [''],
            'a day the month does not have' => ['2026-02-30'],
            'an hour the day does not have' => ['2026-08-26 25:00:00'],
            'a NUL byte' => ["2026-08-26\0"],
            'an offset, which the stored UTC clock does not carry' => ['2026-08-26T12:00:00+02:00'],
        ];
    }

    public function test_a_seat_with_no_events_refuses_every_since(): void
    {
        $this->assertRefused('2026-08-26', ['the seat has no events']);
    }

    /** The fixture's events are received at 2026-08-26 12:00:00.000 UTC, so each of these reaches all of them. */
    #[DataProvider('usable')]
    public function test_every_accepted_spelling_replays_from_that_time(string $since): void
    {
        $this->foldOneTurn();
        $events = DB::table('events')->where('seat_ref', $this->seatRef)->count();

        $exit = Artisan::call('mezzanine:rebuild', ['--seat' => self::SEAT, '--since' => $since]);

        $this->assertSame(0, $exit);
        $this->assertStringContainsString('from '.$events.' event(s)', Artisan::output());

        $this->assertSame((int) $this->state()->head_event_id, (int) $this->state()->fold_cursor_event_id);
    }

    /** @return array<string, array{string}> */
    public static function usable(): array
    {
        return [
            'a day' => ['2026-08-26'],
            'to the minute' => ['2026-08-26 12:00'],
            'to the second' => ['2026-08-26 12:00:00'],
            'as stored' => ['2026-08-26 12:00:00.000'],
            'RFC 3339' => ['2026-08-26T12:00:00Z'],
            'as the API writes it' => ['2026-08-26T12:00:00.000Z'],
        ];
    }

    /** @return string the newest event's receipt */
    private function foldOneTurn(): string
    {
        $this->deliver($this->cleanTurn());
        $this->fold();

        return DB::table('events')->where('seat_ref', $this->seatRef)->max('received_at');
    }

    /** @param  list<string>  $says */
    private function assertRefused(string $since, array $says): void
    {
        $before = $this->stored();

        $exit = Artisan::call('mezzanine:rebuild', ['--seat' => self::SEAT, '--since' => $since]);
        $output = Artisan::output();

        $this->assertSame($before, $this->stored(), 'the refused rebuild wrote something');

        $this->fold();
        $this->assertSame($before, $this->stored(), 'the live fold replayed history after the refusal');

        $this->assertNotSame(0, $exit);
        foreach ($says as $text) {
            $this->assertStringContainsString($text, $output);
        }
    }

    /** @return array<string, list<array<string, mixed>>> every seat-scoped row a rebuild or a fold writes */
    private function stored(): array
    {
        $rows = [];

        foreach ([
            'seat_state', 'sessions', 'calls', 'attention_requests',
            'seat_state_transitions', 'seat_counters', 'seat_predicates',
        ] as $table) {
            $rows[$table] = DB::table($table)->where('seat_ref', $this->seatRef)->get()
                ->map(fn ($r) => (array) $r)->all();
        }

        return $rows + ['feed_outbox' => DB::table('feed_outbox')->get()->map(fn ($r) => (array) $r)->all()];
    }
}
