<?php

namespace Tests\Feature\Stats;

use App\Fold\Clock;
use App\Models\User;
use App\Stats\StatsJob;
use App\Stats\Stretch;
use App\Sweep\PlaneClock;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Tests\Feature\Feed\FeedTestCase;

/**
 * `GET /api/stats/series` and `GET /api/stats/agents` (`docs/design/plan-16028-stats.md § 9`), over rows written
 * here: what the collection writes is `StatsCollectionTest`'s. The server clock is 2026-08-26 12:00:00.
 */
class StatsReadTest extends FeedTestCase
{
    private const DAY = ['from' => '2026-08-25T00:00:00.000Z', 'to' => '2026-08-26T00:00:00.000Z'];

    private const ROUTES = ['/api/stats/series?step=1h&measures=turns&from=2026-08-25T00:00:00.000Z&to=2026-08-26T00:00:00.000Z',
        '/api/stats/agents?from=2026-08-25T00:00:00.000Z&to=2026-08-26T00:00:00.000Z'];

    // ── who may read ─────────────────────────────────────────────────────────────────────────

    public function test_a_signed_out_request_a_password_only_session_and_a_machines_token_are_each_refused(): void
    {
        $passwordOnly = User::factory()->twoFactorUnenrolled()->create();

        foreach (self::ROUTES as $url) {
            $this->getJson($url)->assertUnauthorized()->assertJsonMissingPath('series')->assertJsonMissingPath('agents');
            $this->asMachine($this->readToken(), $url)->assertUnauthorized();
            $this->asMachine($this->token, $url)->assertUnauthorized();
            $this->actingAs($passwordOnly)->getJson($url)->assertForbidden()->assertJsonPath('error', 'two_factor_required');
            $this->app['auth']->forgetGuards();
        }
    }

    public function test_an_observer_and_an_operator_both_read(): void
    {
        foreach ([$this->observer(), $this->operator()] as $user) {
            foreach (self::ROUTES as $url) {
                $this->actingAs($user)->getJson($url)->assertOk();
            }
        }
    }

    public function test_the_two_hundred_and_forty_first_request_of_a_minute_is_refused(): void
    {
        $user = $this->operator();

        for ($i = 0; $i < 240; $i++) {
            $this->actingAs($user)->getJson('/api/stats/agents')->assertUnprocessable();
        }

        $this->actingAs($user)->getJson('/api/stats/agents')->assertTooManyRequests()
            ->assertJsonPath('error', 'rate_limited')->assertJsonPath('limit', 240)->assertHeader('Retry-After');
    }

    // ── what a retired agent is to each ──────────────────────────────────────────────────────

    public function test_an_operator_reads_each_retired_agent_and_an_observer_one_unnamed_entry_for_all(): void
    {
        [, $other] = $this->issueToken(self::INSTALL, 'zinnia');
        [, $third] = $this->issueToken(self::INSTALL, 'aster');
        $this->hour('2026-08-25 10:00:00', ['working_ms' => 100]);
        $this->hour('2026-08-25 10:00:00', ['working_ms' => 20], $other);
        $this->hour('2026-08-25 10:00:00', ['working_ms' => 3], $third);
        $this->retire('zinnia');
        $this->retire('aster');
        $ten = ['step' => '1h', 'from' => '2026-08-25T10:00:00.000Z', 'to' => '2026-08-25T11:00:00.000Z', 'measures' => 'working_ms'];
        $byKey = fn (TestResponse $r): array => array_combine($r->json('series.*.key'), $r->json('series.*.values.working_ms.0'));

        foreach ([self::SEAT => 'owl', 'aster' => 'panda', 'zinnia' => 'fox'] as $seat => $species) {
            DB::table('seats')->where('seat_id', $seat)->update(['species' => $species]);
        }

        $this->actingAs($this->operator());
        $this->assertSame([
            ['key' => self::SEAT, 'seat_id' => self::SEAT, 'retired' => false, 'species' => 'owl'],
            ['key' => 'aster', 'seat_id' => 'aster', 'retired' => true, 'species' => 'panda'],
            ['key' => 'zinnia', 'seat_id' => 'zinnia', 'retired' => true, 'species' => 'fox'],
        ], $this->getJson('/api/stats/agents?'.http_build_query(self::DAY))->json('agents'));
        $this->assertSame([self::SEAT => 100, 'aster' => 3, 'zinnia' => 20], $byKey($this->series(['by' => 'agent'] + $ten)));
        $this->assertSame(20, $this->series(['agents' => 'zinnia'] + $ten)->json('series.0.values.working_ms.0'));

        $this->actingAs($this->observer());
        $agents = $this->getJson('/api/stats/agents?'.http_build_query(self::DAY));
        $this->assertSame([
            ['key' => '_retired', 'seat_id' => null, 'retired' => true, 'species' => null],
            ['key' => self::SEAT, 'seat_id' => self::SEAT, 'retired' => false, 'species' => 'owl'],
        ], $agents->json('agents'));
        $byAgent = $this->series(['by' => 'agent'] + $ten);
        $this->assertSame(['_retired' => 23, self::SEAT => 100], $byKey($byAgent));
        $total = $this->series($ten);
        $this->assertSame([123, 3], [$total->json('series.0.values.working_ms.0'), $total->json('series.0.values.agents_with_working.0')]);
        $this->assertSame(23, $this->series(['agents' => '_retired'] + $ten)->json('series.0.values.working_ms.0'));

        $retired = $this->series(['agents' => 'zinnia'] + $ten);
        $unknown = $this->series(['agents' => 'nobody'] + $ten);
        $retired->assertUnprocessable();
        $this->assertSame($unknown->getContent(), $retired->getContent(), 'the two cannot be told apart');

        foreach ([$agents, $byAgent, $total, $retired] as $response) {
            $this->assertStringNotContainsString('zinnia', (string) $response->getContent());
            $this->assertStringNotContainsString('aster', (string) $response->getContent());
        }
    }

    public function test_an_agent_that_holds_a_retired_ones_name_has_its_own_face(): void
    {
        [, $old] = $this->issueToken('another', 'old-row');
        $this->hour('2026-08-25 10:00:00', ['working_ms' => 1]);
        $this->hour('2026-08-25 10:00:00', ['working_ms' => 1], $old);
        $this->retire('old-row');
        // Rows of one id in two installs, as a store kept from per-install ids holds them; the retired one is the later row.
        DB::table('seats')->where('seat_id', self::SEAT)->update(['species' => 'owl']);
        DB::table('seats')->where('seat_id', 'old-row')->update(['seat_id' => self::SEAT, 'species' => 'fox']);

        $this->assertSame([['key' => self::SEAT, 'seat_id' => self::SEAT, 'retired' => false, 'species' => 'owl']],
            $this->actingAs($this->operator())->getJson('/api/stats/agents?'.http_build_query(self::DAY))->json('agents'));
    }

    // ── the sums ─────────────────────────────────────────────────────────────────────────────

    public function test_a_bucket_is_a_sum_a_zero_or_nothing_and_says_how_much_was_collected(): void
    {
        [, $other] = $this->issueToken(self::INSTALL, 'zinnia');
        $this->covered('2026-08-25 10:00:00', 12);
        $this->covered('2026-08-25 11:00:00', 12);
        $this->covered('2026-08-25 13:00:00', 3);
        $this->hour('2026-08-25 10:00:00', ['working_ms' => 5, 'turns' => 2], covered: false);
        $this->hour('2026-08-25 10:00:00', ['working_ms' => 7], $other, covered: false);
        $this->hour('2026-08-25 13:00:00', ['turns' => 9], covered: false);
        DB::table('stats_gaps')->insert([
            ['from_at' => '2026-08-25 12:00:00', 'to_at' => '2026-08-25 13:00:00', 'reason' => 'skip_to'],
            ['from_at' => '2026-08-20 12:00:00', 'to_at' => '2026-08-20 13:00:00', 'reason' => 'skip_to'],
        ]);
        PlaneClock::stamp(PlaneClock::STATS, '2026-08-26 11:55:00.000');
        PlaneClock::stamp(PlaneClock::STATS_THROUGH, '2026-08-26 11:50:00.000');

        $this->actingAs($this->operator());
        $response = $this->series(['step' => '1h', 'from' => '2026-08-25T10:20:00.000Z', 'to' => '2026-08-25T13:01:00.000Z', 'measures' => 'working_ms,turns']);

        $this->assertSame([
            'step' => '1h', 'tz' => 'UTC', 'from' => '2026-08-25T10:00:00.000Z', 'to' => '2026-08-25T14:00:00.000Z',
            'collected' => [
                'from' => '2026-08-25T10:00:00.000Z', 'through' => '2026-08-26T11:50:00.000Z',
                'gaps' => [['from' => '2026-08-25T12:00:00.000Z', 'to' => '2026-08-25T13:00:00.000Z']],
                'held_by' => null, 'as_of' => '2026-08-26T12:00:00.000Z',
            ],
            'buckets' => [
                ['start' => '2026-08-25T10:00:00.000Z', 'ms' => 3_600_000, 'collected_ms' => 3_600_000],
                ['start' => '2026-08-25T11:00:00.000Z', 'ms' => 3_600_000, 'collected_ms' => 3_600_000],
                ['start' => '2026-08-25T12:00:00.000Z', 'ms' => 3_600_000, 'collected_ms' => 0],
                ['start' => '2026-08-25T13:00:00.000Z', 'ms' => 3_600_000, 'collected_ms' => 900_000],
            ],
            'series' => [['key' => 'total', 'values' => [
                'working_ms' => [12, 0, null, 0], 'turns' => [2, 0, null, 9], 'agents_with_working' => [2, 0, null, 0],
            ]]],
        ], $response->json());
    }

    public function test_the_five_minute_step_reads_the_five_minute_rows(): void
    {
        $this->covered('2026-08-25 10:00:00', 2);
        DB::table('stats_5m')->insert(['bucket_start' => '2026-08-25 10:05:00', 'seat_ref' => $this->seatRef, 'turns' => 4]);
        $this->hour('2026-08-25 10:00:00', ['turns' => 99], covered: false);

        $this->actingAs($this->operator());
        $this->assertSame([0, 4, null], $this->series([
            'step' => '5m', 'from' => '2026-08-25T10:00:00.000Z', 'to' => '2026-08-25T10:15:00.000Z', 'measures' => 'turns',
        ])->json('series.0.values.turns'));
    }

    public function test_a_breakdown_reads_its_own_labels_and_shows_the_twenty_largest_and_the_rest(): void
    {
        $at = '2026-08-25 10:00:00';
        $this->covered($at, 12);
        $label = fn (string $dim, string $label, int $n, int $ms = 0): array => ['bucket_start' => $at, 'seat_ref' => $this->seatRef, 'dim' => $dim, 'label' => $label, 'n' => $n, 'ms' => $ms];
        DB::table('stats_dim_1h')->insert([
            $label('error', 'overloaded', 2), $label('helper_type', 'coder', 3, 4_500_000_000), $label('model', '7', 50),
            ...array_map(fn (int $i): array => $label('model', "m{$i}", 100 + $i), range(1, 22)),
        ]);
        $hour = ['step' => '1h', 'from' => '2026-08-25T10:00:00.000Z', 'to' => '2026-08-25T11:00:00.000Z'];
        $this->actingAs($this->operator());

        $this->assertSame([['key' => 'overloaded', 'values' => ['turns_errored' => [2]]]],
            $this->series(['by' => 'error', 'measures' => 'turns_errored'] + $hour)->json('series'));
        $this->assertSame([['key' => 'coder', 'values' => ['helpers_started' => [3], 'helper_ms' => [4_500_000_000]]]],
            $this->series(['by' => 'helper_type', 'measures' => 'helper_ms,helpers_started'] + $hour)->json('series'));

        $models = $this->series(['by' => 'model', 'measures' => 'samples'] + $hour)->json('series');
        $this->assertCount(Stretch::LABELS + 1, $models);
        $this->assertSame(['key' => 'other', 'values' => ['samples' => [101 + 102 + 50]]], $models[array_search('other', array_column($models, 'key'), true)]);
        $this->assertNotContains('m2', array_column($models, 'key'));
    }

    public function test_a_sum_past_what_php_holds_exactly_is_a_number_of_the_right_size(): void
    {
        // Two hours of the most the column holds. One agent's token cannot reach it alone; a month of many can.
        foreach (['2026-08-03 10:00:00', '2026-08-04 10:00:00'] as $at) {
            $this->covered($at, 12);
            DB::table('stats_1h')->insert(['bucket_start' => $at, 'seat_ref' => $this->seatRef, 'ask_wait_ms' => '18446744073709551615']);
        }

        $this->actingAs($this->operator());

        foreach (['total', 'agent'] as $by) {
            $response = $this->series(['step' => '1mo', 'by' => $by, 'from' => '2026-08-01T00:00:00.000Z', 'to' => '2026-09-01T00:00:00.000Z', 'measures' => 'ask_wait_ms'])->assertOk();
            $sum = $response->json('series.0.values.ask_wait_ms.0');

            $this->assertIsNotString($sum);
            $this->assertEqualsWithDelta(3.6893488147419e19, $sum, 1e10);
        }
    }

    // ── days, weeks and months are the viewer's ──────────────────────────────────────────────

    public function test_day_buckets_follow_the_viewers_zone_and_hold_the_same_total(): void
    {
        foreach (['2026-08-24 23:00:00' => 1, '2026-08-25 03:00:00' => 10, '2026-08-25 08:00:00' => 100] as $at => $turns) {
            $this->covered($at, 12);
            $this->hour($at, ['turns' => $turns], covered: false);
        }

        $days = ['step' => '1d', 'from' => '2026-08-24T12:00:00.000Z', 'to' => '2026-08-25T12:00:00.000Z', 'measures' => 'turns'];
        $this->actingAs($this->operator());
        $utc = $this->series($days);
        $west = $this->series(['tz' => 'America/Los_Angeles'] + $days);     // seven hours behind in August

        $this->assertSame([1, 110], $utc->json('series.0.values.turns'));
        $this->assertSame([11, 100], $west->json('series.0.values.turns'));
        $this->assertSame(['2026-08-24', '2026-08-25'], $west->json('buckets.*.label_date'));
        $this->assertSame(['2026-08-24T07:00:00.000Z', '2026-08-25T07:00:00.000Z'], $west->json('buckets.*.start'));
    }

    public function test_a_calendar_step_starts_where_the_zone_says(): void
    {
        $this->actingAs($this->operator());

        foreach ([
            // A clock change: 25 October 2026 is 25 hours long in London.
            [['1d', 'Europe/London', '2026-10-25T05:00:00.000Z', '2026-10-25T06:00:00.000Z'], '2026-10-24T23:00:00.000Z', '2026-10-26T00:00:00.000Z', ['2026-10-25']],
            // Midnight there is 18:30 UTC, and the bucket starts on the hour before.
            [['1d', 'Asia/Kolkata', '2026-08-25T18:10:00.000Z', '2026-08-25T18:20:00.000Z'], '2026-08-25T18:00:00.000Z', '2026-08-26T18:00:00.000Z', ['2026-08-26']],
            // A Sunday is in the week of the Monday before it.
            [['1w', 'UTC', '2026-08-23T10:00:00.000Z', '2026-08-24T00:00:00.001Z'], '2026-08-17T00:00:00.000Z', '2026-08-31T00:00:00.000Z', ['2026-08-17', '2026-08-24']],
            [['1mo', 'UTC', '2026-01-31T10:00:00.000Z', '2026-03-01T00:00:00.000Z'], '2026-01-01T00:00:00.000Z', '2026-03-01T00:00:00.000Z', ['2026-01-01', '2026-02-01']],
        ] as [[$step, $tz, $from, $to], $first, $end, $dates]) {
            $response = $this->series(compact('step', 'tz', 'from', 'to') + ['measures' => 'turns'])->assertOk();

            $this->assertSame([$first, $end, $dates], [$response->json('from'), $response->json('to'), $response->json('buckets.*.label_date')], "{$step} {$tz}");
            $this->assertSame(Clock::toMs(Clock::fromWire($end)) - Clock::toMs(Clock::fromWire($first)), array_sum($response->json('buckets.*.ms')));
        }
    }

    // ── what is refused ──────────────────────────────────────────────────────────────────────

    public function test_a_request_outside_the_lists_and_limits_is_refused_in_a_sentence_that_says_what_is_allowed(): void
    {
        $this->actingAs($this->operator());
        $good = ['step' => '1h', 'measures' => 'turns'] + self::DAY;
        $long = fn (string $step, string $from): array => ['step' => $step, 'from' => $from, 'to' => '2026-08-26T00:00:00.000Z'];
        $this->series($good)->assertOk();

        foreach ([
            [['step' => null], '`step` must be one of: 5m, 1h, 1d, 1w, 1mo'],
            [['step' => ['1h']], '`step` must be one of'],
            [['step' => '2h'], '`step` must be one of'],
            [['by' => 'scope'], '`by` must be one of: total, agent, error, helper_type, model.'],
            [['measures' => null], 'With `by=total`, `measures` must be'],
            [['measures' => 'turns,seat_ref'], 'With `by=total`, `measures` must be'],
            [['measures' => 'input_tokens'], 'With `by=total`, `measures` must be'],
            [['measures' => 'turns) FROM users --'], 'With `by=total`, `measures` must be'],
            [['measures' => 'samples'], 'With `by=total`, `measures` must be'],
            [['by' => 'error'], 'With `by=error`, `measures` must be a comma-separated list of: turns_errored.'],
            [['by' => 'model'], 'With `by=model`, `measures` must be a comma-separated list of: samples.'],
            [['by' => 'helper_type'], 'With `by=helper_type`, `measures` must be a comma-separated list of: helpers_started, helper_ms.'],
            [['tz' => '+05:00'], '`tz` must be an IANA time zone name'],
            [['tz' => ['UTC']], '`tz` must be an IANA time zone name'],
            // Files of the host's zone database that PHP lists beside the zones.
            [['tz' => 'leapseconds'], '`tz` must be an IANA time zone name'],
            [['tz' => 'tzdata.zi'], '`tz` must be an IANA time zone name'],
            [['from' => '2026-08-25'], '`from` and `to` must be UTC times'],
            [['from' => "2026-08-25T00:00:00\0.000Z"], '`from` and `to` must be UTC times'],
            [['from' => '2026-02-31T00:00:00.000Z', 'to' => '2026-03-04T00:00:00.000Z'], '`from` and `to` must be UTC times'],
            [['to' => ['x']], '`from` and `to` must be UTC times'],
            [['from' => self::DAY['to']], '`from` must be before `to`'],
            // A zone is refused for itself, whatever agents are chosen beside it.
            [['tz' => 'Mars/Olympus', 'agents' => self::SEAT], '`tz` must be an IANA time zone name'],
            [['agents' => ''], '`agents` must be'],
            [['agents' => [self::SEAT]], '`agents` must be'],
            [['agents' => self::SEAT.",x' OR 1=1"], '`agents` must be'],
            [$long('5m', '2026-08-18T00:00:00.000Z'), 'A `5m` request covers at most 7 days.'],
            [$long('1h', '2026-05-25T00:00:00.000Z'), 'A `1h` request covers at most 92 days.'],
            [$long('1d', '2024-06-16T00:00:00.000Z'), 'A `1d` request covers at most 800 days.'],
            [$long('1w', '2021-08-25T00:00:00.000Z'), 'A `1w` request covers at most 5 years.'],
            [$long('1mo', '2016-08-25T00:00:00.000Z'), 'A `1mo` request covers at most 10 years.'],
            [['step' => '5m', 'from' => '2026-05-28T11:55:00.000Z', 'to' => '2026-05-28T13:00:00.000Z'], 'Detail before 2026-05-28 12:00 UTC is kept by the hour.'],
        ] as [$with, $says]) {
            $response = $this->series(array_filter($with + $good, fn ($v): bool => $v !== null))->assertUnprocessable()->assertJsonPath('error', 'bad_stats_query');
            $this->assertStringContainsString($says, $response->json('message'), json_encode($with));
            // What the page offers a longer step on: the range's length, and how long five minutes are kept. And every agent: the choice of them.
            $this->assertSame([preg_match('/^(A `|Detail before)/', $says) === 1, str_starts_with($says, '`agents`')], [$response->json('longer_step'), $response->json('every_agent')], json_encode($with));
        }

        // At each limit, and at the ends of what a time can be written as.
        foreach ([
            $long('5m', '2026-08-19T00:00:00.000Z'), $long('1h', '2026-05-26T00:00:00.000Z'), $long('1d', '2024-06-17T00:00:00.000Z'),
            $long('1w', '2021-08-26T00:00:00.000Z'), $long('1mo', '2016-08-26T00:00:00.000Z'),
            ['step' => '1mo', 'from' => '9999-12-30T00:00:00.000Z', 'to' => '9999-12-31T23:59:59.999Z'],
            ['step' => '1h', 'from' => '0001-01-01T00:00:00.001Z', 'to' => '0001-01-01T01:00:00.000Z'],
        ] as $with) {
            $this->series($with + $good)->assertOk();
        }

        $this->getJson('/api/stats/agents?from=2026-08-25T00:00:00.000Z')->assertUnprocessable()->assertJsonPath('error', 'bad_stats_query');
    }

    // ── how far collection has got ───────────────────────────────────────────────────────────

    public function test_the_answer_says_what_holds_collection_back(): void
    {
        $this->actingAs($this->operator());
        $heldBy = fn () => $this->series(['step' => '1h', 'measures' => 'turns'] + self::DAY)->json('collected');

        $this->assertSame([null, null, null], [$heldBy()['from'], $heldBy()['through'], $heldBy()['held_by']], 'no run yet: nothing is collected');

        PlaneClock::stamp(PlaneClock::STATS, '2026-08-26 11:50:00.000');
        PlaneClock::stamp(PlaneClock::STATS_THROUGH, '2026-08-20 00:00:00.000');
        $this->assertSame('catching_up', $heldBy()['held_by']);

        $this->travelTo('2026-08-26 12:06:00');
        $this->assertSame('job', $heldBy()['held_by']);
    }

    // ── driving ──────────────────────────────────────────────────────────────────────────────

    private function operator(): User
    {
        return User::factory()->twoFactorConfirmed()->create();
    }

    private function observer(): User
    {
        return User::factory()->twoFactorConfirmed()->observer()->create();
    }

    /** @param  array<string, mixed>  $query */
    private function series(array $query): TestResponse
    {
        return $this->getJson('/api/stats/series?'.http_build_query($query));
    }

    /** One hourly row, in an hour that was collected unless the test says how much itself. @param  array<string, int>  $sums */
    private function hour(string $at, array $sums, ?int $seatRef = null, bool $covered = true): void
    {
        $covered && $this->covered($at, 12);
        DB::table('stats_1h')->insert(['bucket_start' => $at, 'seat_ref' => $seatRef ?? $this->seatRef] + $sums);
    }

    /** The first `$buckets` five-minute buckets from `$at` were collected. */
    private function covered(string $at, int $buckets): void
    {
        for ($i = 0; $i < $buckets; $i++) {
            DB::table('stats_coverage_5m')->insertOrIgnore(['bucket_start' => StatsJob::at(Clock::toMs($at.'.000') + $i * 300_000), 'collected_ms' => 300_000]);
        }
    }
}
