<?php

namespace Tests\Feature\Read;

use App\Fold\Clock;
use App\Models\User;
use App\Read\Headlines;
use Illuminate\Support\Facades\DB;
use Tests\Feature\Feed\FeedTestCase;

/**
 * `GET /api/fleet/headlines` (`docs/design/FLEET-STATE.md § 8.2.5`), the server's half of FLOOR.md's AT-D3-43: the trailing
 * 24 hours in aggregate, for a signed-in browser alone. The first test's rows are the fold's, from a turn delivered through
 * the ingest; the others are written at the instants and with the resolutions a clause is about.
 */
class TheHeadlinesAnswerTheLastDayTest extends FeedTestCase
{
    private const PATH = '/api/fleet/headlines';

    private const NOTHING = [
        'window_hours' => 24,
        'turns_finished' => ['total' => 0, 'most' => null],
        'requests_answered' => ['total' => 0, 'longest_open_ms' => null],
    ];

    public function test_a_turn_the_fold_saw_end_is_counted(): void
    {
        $this->assertSame(self::NOTHING, $this->headlines());

        $this->deliver($this->cleanTurn());
        $this->fold();

        $this->assertSame(['total' => 1, 'most' => ['seat_id' => self::SEAT, 'turns' => 1]], $this->headlines()['turns_finished']);
    }

    /** A turn ended is `working` to `idle` and no other move; the seat with the most is named, the lower id of two alike. */
    public function test_turns_are_counted_over_the_window_and_the_seat_with_the_most_is_named(): void
    {
        [, $other] = $this->issueToken(self::INSTALL, 'aimla-aster');

        foreach ([1, 60, 1439, 1440] as $minutesAgo) {
            $this->moved($this->seatRef, $minutesAgo);
        }

        $this->moved($this->seatRef, 1441);
        $this->moved($this->seatRef, 5, 'blocked');
        $this->moved($this->seatRef, 5, 'working', 'stalled');
        $this->moved($other, 5);

        $this->assertSame(['total' => 5, 'most' => ['seat_id' => self::SEAT, 'turns' => 4]], $this->headlines()['turns_finished']);

        array_map(fn (int $ago) => $this->moved($other, $ago), [6, 7, 8]);

        $this->assertSame(['total' => 8, 'most' => ['seat_id' => 'aimla-aster', 'turns' => 4]], $this->headlines()['turns_finished']);
    }

    /**
     * A rebuild (§ 6.6) writes a second transition row for every turn it replays, at the instant it runs. A turn stays one
     * turn, in the hours its `turn.end` was received in.
     */
    public function test_a_rebuild_neither_repeats_a_turn_nor_brings_an_old_one_into_the_window(): void
    {
        [$otherToken, $other] = $this->issueToken(self::INSTALL, 'aimla-aster');

        array_map(fn () => $this->deliverAndFold($this->cleanTurn()), range(1, 3));
        $this->advanceServerClock(25 * 3600);
        $this->assertSame(self::NOTHING, $this->headlines());

        $this->deliverAndFold($this->cleanTurn());

        foreach ([1, 2] as $turn) {
            $this->deliver($this->cleanTurn(), token: $otherToken, seat: 'aimla-aster');
            $this->fold();
        }

        $true = ['total' => 3, 'most' => ['seat_id' => 'aimla-aster', 'turns' => 2]];
        $this->assertSame($true, $this->headlines()['turns_finished']);

        $rows = DB::table('seat_state_transitions')->where('from_render_state', 'working')->where('to_render_state', 'idle');
        $this->artisan('mezzanine:rebuild', ['--seat' => self::SEAT])->assertSuccessful();

        $this->assertSame([8, 2], [(clone $rows)->where('seat_ref', $this->seatRef)->count(), $rows->where('seat_ref', $other)->count()]);
        $this->assertSame($true, $this->headlines()['turns_finished']);
    }

    /** Only a person's answer is counted, whatever the column's other members are, and the longest is the longest of those. */
    public function test_requests_a_person_answered_are_counted_and_the_longest_open_is_theirs(): void
    {
        $type = DB::selectOne("SHOW COLUMNS FROM attention_requests LIKE 'resolution'")->Type;
        preg_match_all("/'([a-z_]+)'/", $type, $m);
        $unanswered = array_values(array_diff($m[1], Headlines::ANSWERED));

        $this->assertCount(count($m[1]) - 3, $unanswered, 'an answer the endpoint counts is no member of the column');
        $this->assertNotSame([], $unanswered);

        foreach ($unanswered as $resolution) {
            $this->resolved($resolution, 5, 9_000_000);
        }

        $this->resolved(null, null, null);
        $this->resolved('granted', 1441, 9_000_000);
        $this->assertSame(['total' => 0, 'longest_open_ms' => null], $this->headlines()['requests_answered']);

        $this->resolved('granted', 1439, 1_000);
        $this->resolved('denied', 5, 65_000);
        $this->resolved('human_input', 5, 2_000);
        $this->assertSame(['total' => 3, 'longest_open_ms' => 65_000], $this->headlines()['requests_answered']);
    }

    public function test_a_retired_seat_leaves_the_headlines(): void
    {
        $this->moved($this->seatRef, 5);
        $this->resolved('granted', 5, 1_000);
        $this->assertNotSame(self::NOTHING, $this->headlines());

        $this->retire();

        $this->assertSame(self::NOTHING, $this->headlines());
    }

    /** § 9: a signed-in browser with its second factor, an observer included; and nobody else learns a seat's name. */
    public function test_only_a_signed_in_browser_reads_them(): void
    {
        $this->moved($this->seatRef, 5);

        foreach ([
            [$this->getJson(self::PATH), 401],
            [$this->asMachine($this->readToken(), self::PATH), 401],
            [$this->asMachine($this->token, self::PATH), 401],
            [$this->actingAs(User::factory()->create())->getJson(self::PATH), 403],
        ] as $i => [$response, $status]) {
            $response->assertStatus($status);
            $this->assertStringNotContainsString(self::SEAT, (string) $response->getContent(), "refusal {$i} names a seat");
        }

        $this->actingAs(User::factory()->twoFactorConfirmed()->observer()->create())->getJson(self::PATH)
            ->assertOk()->assertJsonPath('turns_finished.most.seat_id', self::SEAT);
    }

    /** @return array<string, mixed> the body less its envelope, whose members are asserted here */
    private function headlines(): array
    {
        $body = $this->actingAs($this->enrolled())->getJson(self::PATH)->assertOk()->json();

        $this->assertSame(['api_version' => 2, 'server_time' => Clock::wire(Clock::sql(now()))], array_slice($body, 0, 2));

        return array_slice($body, 2);
    }

    private function moved(int $seatRef, int $minutesAgo, string $from = 'working', string $to = 'idle'): void
    {
        DB::table('seat_state_transitions')->insert([
            'seat_ref' => $seatRef, 'state_version' => 1, 'at' => Clock::sql(now()->subMinutes($minutesAgo)),
            'from_render_state' => $from, 'to_render_state' => $to, 'cause' => 'wire_event',
        ]);
    }

    private function resolved(?string $resolution, ?int $minutesAgo, ?int $openMs): void
    {
        $at = Clock::sql(now()->subDays(2));

        DB::table('attention_requests')->insert([
            'seat_ref' => $this->seatRef, 'request_id' => $this->ulid(), 'source' => 'notification_hook', 'notification_kind' => 'permission_required',
            'opened_at' => $at, 'opened_received_at' => $at, 'applied_event_time' => $at, 'applied_seq_epoch' => $this->ulid(), 'applied_seq' => 1,
            'resolved_at' => $minutesAgo === null ? null : Clock::sql(now()->subMinutes($minutesAgo)), 'resolution' => $resolution, 'waited_ms' => $openMs,
        ]);
    }
}
