<?php

namespace Tests\Feature\Board;

use App\Board\BoardPoll;
use App\Board\CandidateRead;
use App\Fold\Clock;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * AT-D4-14 — the every-minute read is small, and picks the card the full read picks
 * (`docs/design/BOARD-TASK.md § 11`, § 6.7, § 3.2).
 *
 * The full read, `CandidateRead::winners()`, is the reference in every comparison here.
 */
class AtD4_14TheEveryMinuteReadIsSmallAndExactTest extends BoardTaskTestCase
{
    /** The § 4.2 winner's id for the seat's user, by reading every configured board whole. */
    private function fullWinner(int $user = self::USER): ?int
    {
        $ids = CandidateRead::boardIds((string) config('mezzanine.board.board_ids'));

        return CandidateRead::winners($ids, self::BASE, self::TOKEN)[$user]['id'] ?? null;
    }

    private function rowCard(): ?int
    {
        $id = $this->boardRow()['card_id'];

        return $id === null ? null : (int) $id;
    }

    private function daysAgo(float $days): string
    {
        return Carbon::now('UTC')->subSeconds((int) ($days * 86400))->format('Y-m-d\TH:i:s\Z');
    }

    /** Poll once and return the requests it made. */
    private function requestsOfAPoll(): array
    {
        $this->requested = [];
        $this->assertSame(0, $this->poll()[0]);

        return $this->requested;
    }

    public function test_every_user_the_recent_read_answers_has_the_full_reads_winner(): void
    {
        mt_srand(15508);
        $since = Carbon::now('UTC')->subDays(BoardPoll::RECENT_DAYS);
        $answered = $unanswered = 0;

        for ($round = 0; $round < 20; $round++) {
            $pages = [];
            $id = 1;

            foreach ([14, 15, 16] as $board) {
                foreach ([1, 2] as $page) {
                    $rows = [];

                    for ($i = 0; $i < 12; $i++) {
                        // Whole hours, and few of them, so exact ties and the threshold itself occur.
                        $at = $since->copy()->startOfDay()->addHours(6 * mt_rand(-8, 8))->format('Y-m-d\TH:i:s\Z');
                        $card = $this->card($id++, [null, ...range(1, 12)][mt_rand(0, 12)], $at, null, $board);
                        $rows[] = mt_rand(0, 9) === 0 ? ['archived_at' => $at] + $card : $card;
                    }

                    $pages[$board][$page] = $this->page($rows, 2, $page);
                }
            }

            $this->board($pages);
            $full = CandidateRead::winners([14, 15, 16], self::BASE, self::TOKEN);
            $recent = CandidateRead::recentWinners([14, 15, 16], self::BASE, self::TOKEN, $since->format('Y-m-d'));

            foreach ($recent as $user => $card) {
                $this->assertSame($full[$user], $card, "round $round, user $user");
            }

            $answered += count($recent);
            $unanswered += count(array_diff_key($full, $recent));
        }

        $this->assertGreaterThan(0, $answered);
        $this->assertGreaterThan(0, $unanswered, 'no round left a user to the full read, so the threshold cut nothing');
    }

    public function test_a_seat_with_a_recent_card_costs_one_request_a_poll_over_every_board(): void
    {
        $this->map();
        $this->configure(self::BASE, self::TOKEN, '14,15,16,17,18');
        $this->board([14 => [1 => $this->page([$this->card(9234, self::USER, $this->daysAgo(0.5))])]]
            + array_fill_keys([15, 16, 17, 18], [1 => $this->page([])]));

        for ($minute = 0; $minute < 12; $minute++) {
            $this->assertCount(1, $this->requestsOfAPoll());
            $this->assertSame(9234, $this->rowCard());
            $this->assertSame(Clock::sql(now()), $this->boardRow()['observed_at']);
            $this->advanceServerClock(60);
        }
    }

    public function test_a_seat_whose_newest_card_is_old_is_read_in_full_once_and_then_confirmed(): void
    {
        $this->map();
        $this->configure(self::BASE, self::TOKEN, '14,15,16');
        $this->board([14 => [1 => $this->page([$this->card(9234, self::USER, $this->daysAgo(60))])]]
            + array_fill_keys([15, 16], [1 => $this->page([])]));

        // The recent read, then one full read of each board; from then on, the recent read and one lookup.
        $this->assertCount(4, $this->requestsOfAPoll());

        for ($minute = 0; $minute < 5; $minute++) {
            $this->advanceServerClock(60);
            $this->assertCount(2, $this->requestsOfAPoll());
            $this->assertSame(9234, $this->rowCard());
            $this->assertSame(Clock::sql(now()), $this->boardRow()['observed_at']);
        }
    }

    public function test_an_old_card_that_is_archived_gives_way_to_the_next_one_at_the_next_poll(): void
    {
        $this->map();
        $next = $this->card(9100, self::USER, $this->daysAgo(70));
        $card = $this->card(9234, self::USER, $this->daysAgo(60));
        $this->board([self::BOARD => [1 => $this->page([$card, $next])]]);
        $this->poll();
        $this->assertSame(9234, $this->rowCard());

        $this->board([self::BOARD => [1 => $this->page([['archived_at' => $this->daysAgo(0)] + $card, $next])]]);
        $this->advanceServerClock(60);
        $this->poll();

        $this->assertSame(9100, $this->fullWinner());
        $this->assertSame(9100, $this->rowCard());
    }

    public function test_a_board_added_to_the_list_is_read_in_full(): void
    {
        $this->map();
        $this->board([
            14 => [1 => $this->page([$this->card(9100, self::USER, $this->daysAgo(70))])],
            15 => [1 => $this->page([$this->card(9234, self::USER, $this->daysAgo(60), null, 15)])],
        ]);
        $this->poll();
        $this->assertSame(9100, $this->rowCard());

        $this->configure(self::BASE, self::TOKEN, '14,15');
        $this->advanceServerClock(60);
        $this->poll();
        $this->assertSame(9234, $this->rowCard());

        $this->advanceServerClock(60);
        $this->assertCount(2, $this->requestsOfAPoll(), 'the longer list is read in full once');
    }

    /** @return array<string, array{?int, int}> the card left on the readable board, and the requests of a poll */
    public static function keptAnswers(): array
    {
        return ['no card' => [null, 1], 'a wrong older card' => [9100, 2]];
    }

    /** A board the token cannot read answers 200 with no rows, and becoming readable touches no card. */
    #[DataProvider('keptAnswers')]
    public function test_a_board_that_becomes_readable_again_is_seen_within_the_hour(?int $older, int $requests): void
    {
        $this->map();
        $this->configure(self::BASE, self::TOKEN, '14,15');
        $readable = $older === null ? [] : [$this->card($older, self::USER, $this->daysAgo(70))];
        $hidden = $this->card(9234, self::USER, $this->daysAgo(60), null, 15);

        $this->board([14 => [1 => $this->page($readable)], 15 => [1 => $this->page([])]]);
        $this->assertCount(3, $this->requestsOfAPoll(), 'the recent read, then each board whole');
        $this->assertSame($older, $this->rowCard());

        $this->board([14 => [1 => $this->page($readable)], 15 => [1 => $this->page([$hidden])]]);

        for ($minute = 1; $minute < 60; $minute++) {
            $this->advanceServerClock(60);
            $this->assertCount($requests, $this->requestsOfAPoll(), "minute $minute read a board whole");
            $this->assertSame($older, $this->rowCard());
        }

        $this->advanceServerClock(60);
        $this->assertCount(3, $this->requestsOfAPoll(), 'the hourly full read');
        $this->assertSame(9234, $this->rowCard());

        $this->advanceServerClock(60);
        $this->assertCount(2, $this->requestsOfAPoll(), 'and the next hour starts');
    }

    public function test_after_a_long_outage_a_row_is_not_kept(): void
    {
        $this->map();
        $this->board([self::BOARD => [1 => $this->page([])]]);
        $this->poll();
        $this->assertNull($this->rowCard());

        // Assigned while the poller was down, and older than the recent read by the time it is back.
        $this->board([self::BOARD => [1 => $this->page([$this->card(9234, self::USER, $this->daysAgo(0))])]]);
        $this->advanceServerClock(3 * 86400);
        $this->poll();
        $this->assertSame(9234, $this->rowCard());
    }

    public function test_a_seat_with_no_card_shows_a_newly_assigned_one_at_the_next_poll(): void
    {
        $this->map();
        $old = $this->card(9100, null, $this->daysAgo(60));
        $this->board([self::BOARD => [1 => $this->page([$old])]]);
        $this->poll();
        $this->assertNull($this->rowCard(), 'the full read said: no card');

        $this->advanceServerClock(60);
        $this->poll();
        $this->assertNull($this->rowCard());

        // The assignment touches the card, which is what puts it in the recent read.
        $this->board([self::BOARD => [1 => $this->page([$this->card(9100, self::USER, $this->daysAgo(0))])]]);
        $this->advanceServerClock(60);
        $this->assertCount(1, $this->requestsOfAPoll());
        $this->assertSame(9100, $this->rowCard());
    }

    public function test_a_seat_linked_during_the_poll_is_not_written_as_having_no_card(): void
    {
        $this->members = [self::BOARD => ['data' => [$this->member(self::USER)]]];
        $this->board([self::BOARD => [1 => $this->page([$this->card(9234, self::USER, $this->daysAgo(60))])]]);
        $this->poll();
        $this->declare(self::USER);

        $this->poll();
        $this->assertSame([self::USER, 'declared'], $this->mapping());
        $this->assertNull($this->boardRow());

        $this->advanceServerClock(60);
        $this->poll();
        $this->assertSame(9234, $this->rowCard());
    }

    public function test_a_recent_card_that_leaves_the_seat_gives_way_to_the_older_one_at_the_next_poll(): void
    {
        $this->map();
        $older = $this->card(9100, self::USER, $this->daysAgo(60));
        $this->board([self::BOARD => [1 => $this->page([$this->card(9234, self::USER, $this->daysAgo(0.5)), $older])]]);
        $this->poll();
        $this->assertSame(9234, $this->rowCard());

        $this->board([self::BOARD => [1 => $this->page([$this->card(9234, null, $this->daysAgo(0)), $older])]]);
        $this->advanceServerClock(60);
        $this->poll();

        $this->assertSame(9100, $this->fullWinner());
        $this->assertSame(9100, $this->rowCard());
    }

    public function test_an_unchanged_card_publishes_nothing_and_a_renamed_one_publishes_once(): void
    {
        $this->liveTier3Seat();
        $this->map();
        $serve = fn (string $name) => $this->board([self::BOARD => [1 => $this->page([
            $this->card(9234, self::USER, $this->daysAgo(0.5), $name),
        ])]]);
        $serve('first name');
        $this->poll();
        $this->sweep();
        $this->assertSame('board_card', $this->state()->task_source);

        $version = (int) $this->state()->state_version;
        $deltas = DB::table('feed_outbox')->count();

        for ($minute = 0; $minute < 5; $minute++) {
            $this->advanceServerClock(10);
            $this->poll();
            $this->sweep();
        }

        $this->assertSame($version, (int) $this->state()->state_version);
        $this->assertSame($deltas, DB::table('feed_outbox')->count());
        $this->assertSame(Clock::sql(now()), $this->state()->task_as_of, 'the freshness mark did move');

        $serve('second name');
        $this->poll();
        $this->sweep();
        $this->assertSame($version + 1, (int) $this->state()->state_version);
        $this->assertSame('second name', $this->renderedTask()['title']);
    }

    public function test_the_poll_is_scheduled_every_minute_behind_a_ten_minute_lock(): void
    {
        $event = collect(app(Schedule::class)->events())
            ->first(fn ($event) => str_contains((string) $event->command, 'mezzanine:board-poll'));

        $this->assertSame('* * * * *', $event->expression);
        $this->assertTrue($event->withoutOverlapping);
        $this->assertSame(10, $event->expiresAt);
    }
}
