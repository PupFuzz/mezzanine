<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **AT-D3-15 — the lobby never invents a count.** `docs/design/FLOOR.md § 11`, gated at Appendix B
 * **step 9**, the lobby's own row. card#7341 step 9.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ THE HARNESS DRIVES THE SHIPPED LOBBY OVER THE SHIPPED CLIENT PROTOCOL. Every run below is
 * `fx-snapshot-4` replayed through `fleet-client-probe.mjs` with `lobby: true`, which starts
 * `lobby/lobby-screen.js` over the same `FleetClient` and records every frame it renders — so the
 * words are read as the lobby rendered them, and the fetches as the protocol issued them. The Build
 * bullet's *drop one seat from the client's map without a snapshot* is `lobby_short`'s connect
 * snapshot predating `aimla-review`: the client holds three desks while every snapshot it is served
 * agrees with itself, which is what `EveryFixtureSeatMatchesThePublishedSeatObjectTest` holds every
 * fixture to.
 *
 * ⛔ ONE TRIGGER, AND IT IS THE PROTOCOL'S (Appendix B row 9). A lobby
 * that fetched a snapshot of its own for § 4.1's disagreement beside the protocol's would fetch twice.
 *
 * ⭐ `lobby_over`'s pair RESOLVES: the one discovery fetch it
 * triggers reads a snapshot that omits `aimla-review`, and § 2.3 row 4's full-snapshot backstop removes
 * the desk the client should have lost on the announcement it missed — one record line, and the counts
 * agree.
 */
class TheLobbyNeverInventsACountTest extends TestCase
{
    use DrivesTheFleetClientModule;

    private const SHORT = 'showing 3 of 4 desks — one desk could not be read';

    private const OVER = 'showing 4 desks — the building lists 3';

    /** RED — the record rendered as nothing: the lobby draws no event log. */
    private const NO_LOG = ['../lobby/lobby-screen.js',
        'event_log: client.eventLog,',
        'event_log: [],'];

    public function test_green_n_below_m_renders_the_shortfall_fetches_once_and_then_agrees(): void
    {
        $this->assertSame([], $this->shortDefects($this->replay('lobby_short')));
        $this->assertSame([], $this->shortDefects($this->replay('lobby_short', null, $this->streamSpeaksFirst('lobby_short', 100))),
            'a stream that speaks before the disagreement changes what the lobby fetches');
    }

    public function test_green_n_above_m_renders_the_buildings_count_and_the_second_identical_heartbeat_fetches_nothing(): void
    {
        $this->assertSame([], $this->overDefects($this->replay('lobby_over')));
    }

    /** The discriminating control: the intact fixture renders no discrepancy notice and issues no fetch. */
    public function test_control_the_intact_fixture_renders_no_notice_and_fetches_nothing(): void
    {
        $result = $this->replay('lobby_intact');

        $this->assertCount(2, $this->snapshotRequests($result),
            'the intact fixture issued a discovery fetch');
        $this->assertNotSame([], $this->framesWithSummary($result), 'the lobby rendered nothing to check');

        foreach ($result['lobby_renders'] as $render) {
            $this->assertNull($render['frame']['discrepancy'], "at {$render['at']} the intact fixture rendered a notice");
        }

        $this->assertSame('4 agents · 4 reporting', $this->frameAt($result, 16000)['summary']['totals']);
    }

    /**
     * § 5.5: what this page saw is said with the time it loaded, and is never the fleet's: the count of a turn it watched
     * end moves no figure of the building's.
     */
    public function test_green_the_pages_own_count_is_dated_and_moves_no_figure_of_the_fleets(): void
    {
        $this->assertSame([], $this->narrationDefects(null));
        $this->assertArrayHasKey('fleet', $this->narrationDefects($this->mutatedModules(['../lobby/lobby-screen.js',
            'heldBody(this.#client.seats.values(), this.#client.fleet, ',
            'heldBody(this.#client.seats.values(), { ...this.#client.fleet, seats_total: this.#client.fleet.seats_total + this.#narration.turns }, '])),
            'the RED — a count of this page added to the fleet\'s — did not bite');
        $this->assertArrayHasKey('counted', $this->narrationDefects($this->mutatedModules(['../wire/animation-set.js',
            "entry.t === 'seat.delta' && entry.outcome === 'applied'", "entry.t === 'seat.delta' && entry.outcome === 'discarded'"])),
            'the RED — a turn never counted — did not bite');
    }

    /** @return array<string, string> */
    private function narrationDefects(?string $dir): array
    {
        $http = $this->fixture('clean_finish')['http'] + ['/api/building' => $this->fixture('slots')['http']['/api/building']];
        $result = $this->replay('clean_finish', $dir, ['lobby' => true, 'http' => $http]);
        $frames = $this->framesWithSummary($result);
        [$first, $last] = [$frames[0]['frame'], $this->lastFrame($result)];
        $defects = [];

        if ([$first['narration']['turns'], $last['narration']['turns']] !== [0, 1]) {
            $defects['counted'] = "{$first['narration']['turns']} turns counted before the turn ended and {$last['narration']['turns']} after";
        }

        foreach (['totals', 'building_line'] as $figure) {
            $said = static fn (array $frame): mixed => $figure === 'totals' ? $frame['summary']['totals'] : $frame['summary']['building_line']['counts'];

            if ($said($first) !== $said($last)) {
                $defects['fleet'] = "{$figure} moved with the page's own count: ".json_encode([$said($first), $said($last)], JSON_UNESCAPED_UNICODE);
            }
        }

        return $defects;
    }

    /** § 4.1: "A fetch that fails … spends nothing, so the next heartbeat retries the same (N, M)". */
    public function test_green_a_failed_discovery_spends_nothing_and_the_next_heartbeat_retries_it(): void
    {
        $this->assertSame([], $this->refundDefects($this->replay('lobby_short_fails')));
    }

    /**
     * § 4.1: "one such fetch is in flight at a time, a `fleet{}` admitted meanwhile being evaluated
     * when it ends". The meanwhile heartbeat carries a pair the budget has never spent, so the
     * in-flight rule is the only thing that stops it.
     */
    public function test_green_one_discovery_is_in_flight_at_a_time(): void
    {
        $this->assertSame([], $this->inFlightDefects($this->replay('lobby_short_inflight')));
    }

    /**
     * § 4.1's silence: "once no check can EVER run for it, because the initial snapshot itself failed
     * and the client has not been re-run … this line does not need a wording of its own for that
     * case, only silence."
     */
    public function test_green_no_words_while_no_check_can_ever_run(): void
    {
        $this->assertSame([], $this->silenceDefects($this->replay('lobby_cold_silent')));
    }

    /**
     * Appendix B row 9: the lobby renders the record's *membership changes* lines for a seat or an
     * install a discovery fetch adds, which the client protocol writes.
     */
    public function test_green_the_lobby_renders_the_membership_lines_a_discovery_writes(): void
    {
        $this->assertSame([], $this->membershipDefects($this->replay('lobby_discovers_room')));
    }

    /**
     * A standing pair — the snapshot a disagreement fetched did not resolve it — is fetched ONCE: the
     * connect read and the one discovery, however many identical heartbeats follow.
     */
    public function test_green_a_standing_pair_is_fetched_once(): void
    {
        $this->assertSame([], $this->standingDefects($this->replay('lobby_persistent_unheld')));
    }

    /** @return array<string, string> */
    private function standingDefects(array $result): array
    {
        $fetches = count($this->snapshotRequests($result));
        $defects = [];

        if ($result['final']['discrepancy_state'] === null) {
            $defects['standing'] = 'the run ends with the counts agreeing — it holds no standing pair to re-fetch';
        }

        if ($fetches !== 3) {
            $defects['fetches'] = "{$fetches} snapshot requests over one standing pair — the connect’s two reads and ONE discovery";
        }

        return $defects;
    }

    public function test_red_a_membership_line_not_rendered_is_caught(): void
    {
        $unwritten = $this->membershipDefects($this->replay('lobby_discovers_room', $this->plantedClient(FleetClientPlants::NOMEMBERSHIPLINE[0])));
        $undrawn = $this->membershipDefects($this->replay('lobby_discovers_room', $this->mutatedModules(self::NO_LOG)));

        $this->assertArrayHasKey('lines', $unwritten, 'the unwritten-line RED did not bite: '.json_encode($unwritten));
        $this->assertArrayHasKey('lines', $undrawn, 'the undrawn-log RED did not bite: '.json_encode($undrawn));
    }

    /**
     * N < M — the GREEN's four claims, as defects: the words, the totals verbatim, the summary a
     * count of HELD seats, and one fetch after which they agree.
     *
     * @return array<string, string>
     */
    private function shortDefects(array $result): array
    {
        $defects = [];
        $at = $this->frameAt($result, 1000);

        if ($at['discrepancy'] !== self::SHORT) {
            $defects['notice'] = 'at the heartbeat the lobby rendered '.json_encode($at['discrepancy']);
        }

        // § 4.1 row 3: `fleet.seats_total` / `fleet.seats_live` VERBATIM — the heartbeat's 4 and 4.
        if ($at['summary']['totals'] !== '4 agents · 4 reporting') {
            $defects['totals'] = "the totals read `{$at['summary']['totals']}` against a heartbeat reporting 4 agents · 4 reporting";
        }

        // § 2.1 row 5: the summary counts the seats the client HOLDS, which is three here.
        if ($this->summaryCount($at) !== 3) {
            $defects['summary'] = 'the per-floor summary counts '.$this->summaryCount($at).' seats while the client holds 3';
        }

        $fetches = count($this->snapshotRequests($result));

        if ($fetches !== 3) {
            $defects['fetches'] = "{$fetches} snapshot requests — the connect’s two reads and ONE discovery were expected";
        }

        $final = $this->lastFrame($result);

        if ($final['discrepancy'] !== null || $this->summaryCount($final) !== 4) {
            $defects['agree'] = 'after the fetch the counts do not agree: '.json_encode($final['discrepancy']);
        }

        return $defects;
    }

    /** @return array<string, string> */
    private function overDefects(array $result): array
    {
        $defects = [];
        $at = $this->frameAt($result, 1000);

        if ($at['discrepancy'] !== self::OVER) {
            $defects['notice'] = 'at the heartbeat the lobby rendered '.json_encode($at['discrepancy']);
        }

        if ($at['summary']['totals'] !== '3 agents · 3 reporting') {
            $defects['totals'] = "the totals read `{$at['summary']['totals']}` against a heartbeat reporting 3 agents · 3 reporting";
        }

        $fetches = count($this->snapshotRequests($result));

        if ($fetches !== 3) {
            $defects['fetches'] = "{$fetches} snapshot requests — the second identical heartbeat must issue none";
        }

        // § 2.3 row 4 (Appendix B step 10): the discovery's rows omit the desk the client missed the
        // retirement of, so it is removed — once, with a line naming it — and the counts then agree.
        if ($this->frameAt($result, 16000)['discrepancy'] !== null) {
            $defects['resolved'] = 'the discovery did not resolve the disagreement: '.json_encode($this->frameAt($result, 16000)['discrepancy']);
        }

        $removals = array_filter($result['final']['event_log'], static fn (string $l): bool => str_contains($l, 'aimla-review'));

        if (count($removals) !== 1) {
            $defects['resolved'] ??= count($removals).' record lines name the removed desk — the backstop writes exactly one';
        }

        return $defects;
    }

    /** @return array<string, string> */
    private function refundDefects(array $result): array
    {
        $defects = [];
        $fetches = count($this->snapshotRequests($result));

        if ($fetches !== 4) {
            $defects['fetches'] = "{$fetches} snapshot requests — the connect’s two reads, the failed discovery and its retry were expected";
        }

        if ($this->lastFrame($result)['discrepancy'] !== null) {
            $defects['agree'] = 'the retried discovery did not resolve the disagreement';
        }

        return $defects;
    }

    /** @return array<string, string> */
    private function inFlightDefects(array $result): array
    {
        $defects = [];
        $fetches = count($this->snapshotRequests($result));

        if ($fetches !== 3) {
            $defects['fetches'] = "{$fetches} snapshot requests — a heartbeat during the discovery must issue none";
        }

        // A pair the budget never spent, rendered with § 4.1's count agreement — and not fetched.
        if ($this->frameAt($result, 16000)['discrepancy'] !== 'showing 3 of 5 desks — two desks could not be read') {
            $defects['notice'] = 'while the discovery was in flight the new pair was not rendered: '
                .json_encode($this->frameAt($result, 16000)['discrepancy']);
        }

        if ($this->lastFrame($result)['discrepancy'] !== null) {
            $defects['agree'] = 'the discovery that landed did not resolve the disagreement';
        }

        return $defects;
    }

    /** @return array<string, string> */
    private function silenceDefects(array $result): array
    {
        $defects = [];

        // The premise, asserted rather than assumed: the PROTOCOL still reports a disagreement — a
        // client holding nothing against a heartbeat's four — so a silent line is the lobby's choice.
        $this->assertSame(['held' => 0, 'total' => 4, 'refreshing' => false], $result['final']['discrepancy_state'],
            'the run no longer holds the pair the silence is about');
        $this->assertSame('snapshot-failed', $result['final']['phase']);

        foreach ($result['lobby_renders'] as $render) {
            if ($render['frame']['discrepancy'] !== null) {
                $defects['silence'] ??= "at {$render['at']} the lobby rendered `{$render['frame']['discrepancy']}` for a client holding no population";
            }
        }

        // No population is drawn either: the page keeps its *waiting* placeholders rather than a
        // building — § 9 F4's "never an empty office" on the one screen that counts desks.
        if (array_filter($result['lobby_renders'], static fn (array $r): bool => $r['frame']['summary'] !== null) !== []) {
            $defects['summary'] = 'the lobby drew a building for a client that holds no population';
        }

        return $defects;
    }

    /** @return array<string, string> */
    private function membershipDefects(array $result): array
    {
        $defects = [];
        $log = $this->lastFrame($result)['event_log'];
        $wanted = ['room added to the building: aimla-win', 'seat added to the floor: win-1', 'seat added to the floor: win-2'];

        foreach ($wanted as $line) {
            if (array_filter($log, static fn (string $l): bool => str_ends_with($l, ' '.$line)) === []) {
                $defects['lines'] ??= "the lobby's event log carries no `{$line}`";
            }
        }

        // The discovery's own rows for the seats the client already held are not arrivals.
        if (array_filter($log, static fn (string $l): bool => str_contains($l, 'aimla/')) !== []) {
            $defects['spurious'] = 'a seat the client already held was narrated as an arrival';
        }

        // ONE discovery, and the lobby fetched no snapshot of its own for it.
        if (count($this->snapshotRequests($result)) !== 3) {
            $defects['fetches'] = count($this->snapshotRequests($result)).' snapshot requests — one discovery was expected';
        }

        return $defects;
    }

    /**
     * The LAST lobby frame rendered at an instant.
     *
     * @return array<string, mixed>
     */
    private function frameAt(array $result, int $at): array
    {
        $frames = array_values(array_filter($result['lobby_renders'], static fn (array $r): bool => $r['at'] === $at));

        $this->assertNotSame([], $frames, "the lobby rendered nothing at t={$at}");

        return $frames[count($frames) - 1]['frame'];
    }

    /** @return array<string, mixed> */
    private function lastFrame(array $result): array
    {
        $this->assertNotSame([], $result['lobby_renders'], 'the lobby rendered nothing');

        return $result['lobby_renders'][count($result['lobby_renders']) - 1]['frame'];
    }

    /** @return list<array<string, mixed>> */
    private function framesWithSummary(array $result): array
    {
        return array_values(array_filter($result['lobby_renders'], static fn (array $r): bool => $r['frame']['summary'] !== null));
    }

    /** Every count on every floor's summary line, summed — the held seats the lobby claims. */
    private function summaryCount(array $frame): int
    {
        $total = 0;

        foreach ($frame['summary']['floors'] as $floor) {
            preg_match_all('/(?:^|· )(\d+) /', $floor['summary'], $m);
            $total += array_sum(array_map('intval', $m[1]));
        }

        return $total;
    }
}
