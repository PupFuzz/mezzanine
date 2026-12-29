<?php

namespace Tests\Feature\Feed;

/**
 * **AT-D2-8 — a delta gap is detected and resynced** (`docs/design/FLEET-STATE.md § 11`, § 8.5).
 *
 * § 8.5's rule: "a client applies a delta iff `delta.state_version == local.state_version + 1`. If
 * it is greater, deltas were lost: the client **re-syncs that one seat** via
 * `GET /api/fleet/seats/{seat_id}?resync_from=<its last applied version>`."
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ THE SERVER PROPERTY THIS TEST IS REALLY ABOUT: ONE DELTA IS EXACTLY ONE VERSION.
 *
 * § 11's GREEN is "the client sees `state_version` **jump by 2**" after exactly one delta is
 * dropped. That sentence is only evidence of a gap if the server never skips a version and never
 * repeats one — so `test_every_delta_is_exactly_one_version_above_its_predecessor` below asserts
 * that directly, and it is the premise everything else here rests on.
 *
 * ⚠ IT IS ALSO WHY CARD #7827 DOES NOT COALESCE, and the reason is a D2 incoherence reported in
 * that card's PR body rather than resolved here: § 8.3's "one delta per seat per 250 ms … merged
 * into one message" and § 8.5's `== local + 1` cannot both hold, because a merged message at v6
 * is byte-indistinguishable, to a client holding v4, from a lost delta at v5. AT-D2-8 is the
 * document's own strongest statement of which of the two it means.
 *
 * ⭐ RE-POINTED AT THE SSE TRANSPORT (card#9300): the GREEN consumes the deltas off
 * `GET /api/fleet/stream`; the premise reads the `feed_outbox` rows the fold committed, which are the bytes every stream writes (`OutboxWire`).
 *
 * See `ClientHarness` for what a test built on it is and is not evidence of.
 */
class At8DeltaGapTest extends FeedTestCase
{
    /**
     * ⛔ THE PREMISE. Every delta a seat emits is its predecessor's version plus exactly one — no
     * skips, no repeats — across a fixture that drives ten state changes.
     */
    public function test_every_delta_is_exactly_one_version_above_its_predecessor(): void
    {
        $this->deliver($this->clearKill());     // § 10's ten events, ten deltas
        $this->fold();
        $this->deliver($this->blockedPair());
        $this->fold();

        $versions = array_map(
            fn ($m) => $m['payload']['state_version'],
            $this->wire->deltasFor(self::INSTALL, self::SEAT),
        );

        $this->assertGreaterThanOrEqual(10, count($versions), 'the fixture produced too few deltas');

        $this->assertSame(
            range($versions[0], $versions[0] + count($versions) - 1),
            $versions,
            'a delta skipped or repeated a version — § 8.5\'s gap check cannot mean anything',
        );

        // …and the last one equals the seat's own stored version, so a client that applied every
        // delta is exactly where the server is.
        $this->assertSame((int) $this->state()->state_version, end($versions));
    }

    /**
     * GREEN — drop exactly one delta in flight.
     *
     * "the client sees `state_version` jump by 2, fetches `?resync_from=…`, converges to the
     * server's state, and **the server** increments `feed_gap_detected` — assert the counter ON
     * THE SERVER after the request, because the counter has exactly one write path and it is that
     * query parameter."
     *
     * ⭐ IN FLIGHT, OFF THE REAL STREAM (card#9300): the deltas are the frames `GET /api/fleet/stream`
     * wrote, the drop happens between the wire and the client, and the resync is fired from inside the
     * still-open stream as a real client's would be.
     */
    public function test_one_dropped_delta_is_detected_resynced_and_counted(): void
    {
        [$otherToken, $otherRef] = $this->secondSeat();
        $this->deliver($this->cleanTurn(), token: $otherToken, seat: 'aimla-impl');
        $this->fold();

        $this->deliver($this->cleanTurn());
        $this->fold();

        $client = new ClientHarness;
        $client->subscribe();
        $client->applySnapshot($this->snapshot());

        $otherVersionBefore = (int) $this->state($otherRef)->state_version;
        $dropped = null;
        $received = 0;
        $resync = $this->resyncUsing();

        $stream = $this->openStream($this->enrolled(), [
            // Two further changes on THIS seat, so there is a delta to drop and one to notice it with.
            fn () => $this->deliver($this->blockedPair(requestOnly: true)),
            fn () => $this->fold(),
            ...$this->idle(12),
            $this->reloadStep(),
            ...$this->idle(10),
        ], function (array $envelope) use ($client, $resync, &$dropped, &$received) {
            if ($envelope['t'] !== 'seat.delta') {
                return;
            }

            $received++;

            // ⛔ DROP EXACTLY ONE, IN FLIGHT — the first of the run, so every later one is above the
            // hole and the FIRST of them is the one that reveals it.
            if ($dropped === null) {
                $dropped = $envelope;

                return;
            }

            $client->apply($envelope, $resync);
        });

        $this->assertGreaterThanOrEqual(2, $received, 'the fixture produced too few deltas to drop one');
        $this->assertSame('reload', $stream->last()['reason']);

        // 1 — THE CLIENT SAW A JUMP AND RESYNCED THAT ONE SEAT.
        $this->assertSame([self::SEAT], $client->resynced);

        // 2 — AND CONVERGED.
        $this->assertSame(
            (int) $this->state()->state_version,
            $client->seat(self::SEAT)['state_version'],
        );
        $this->assertSame('blocked', $client->seat(self::SEAT)['render_state']);

        // 3 — THE SERVER COUNTED IT. One write path, and it is the query parameter.
        $this->assertSame(1, $this->globalCounter('feed_gap_detected'));

        // 4 — "The rest of the fleet is untouched — assert other seats' versions DID NOT MOVE."
        $this->assertSame($otherVersionBefore, (int) $this->state($otherRef)->state_version);
        $this->assertNotContains('aimla-impl', $client->resynced);
    }

    /**
     * ⛔ CONTROL — "fetch the same endpoint **without** `resync_from` (an ordinary
     * drill-down open) → `feed_gap_detected` does not move, WHICH IS WHAT PROVES THE COUNTER
     * MEASURES GAPS AND NOT PANEL OPENS."
     */
    public function test_second_control_an_ordinary_drill_down_open_moves_no_counter(): void
    {
        $this->deliver($this->cleanTurn());
        $this->fold();

        $token = $this->readToken();

        for ($i = 0; $i < 5; $i++) {
            $this->asMachine($token, '/api/fleet/seats/'.self::SEAT)->assertOk();
        }

        $this->assertSame(0, $this->globalCounter('feed_gap_detected'));

        // A CLIENT ONE BEHIND IS NOT A GAP EITHER — § 8.5 counts only when "the seat's current
        // version EXCEEDS IT BY MORE THAN 1".
        $current = (int) $this->state()->state_version;
        $this->asMachine($token, '/api/fleet/seats/'.self::SEAT.'?resync_from='.($current - 1))
            ->assertOk();

        $this->assertSame(0, $this->globalCounter('feed_gap_detected'));

        // …and one that IS behind by more than 1 does move it, or the two lines above measure a
        // counter nothing can increment.
        $this->asMachine($token, '/api/fleet/seats/'.self::SEAT.'?resync_from='.($current - 3))
            ->assertOk();

        $this->assertSame(1, $this->globalCounter('feed_gap_detected'));
    }

    /**
     * § 8.5: "The server also validates it: `resync_from` GREATER than the seat's current version
     * is ignored and counted nowhere, BECAUSE A CLIENT CANNOT BE AHEAD OF THE SERVER."
     */
    public function test_a_client_claiming_to_be_ahead_of_the_server_is_counted_nowhere(): void
    {
        $this->deliver($this->cleanTurn());
        $this->fold();

        $current = (int) $this->state()->state_version;

        $this->asMachine($this->readToken(),
            '/api/fleet/seats/'.self::SEAT.'?resync_from='.($current + 500))
            ->assertOk();

        $this->assertSame(0, $this->globalCounter('feed_gap_detected'));
    }

    /** A `resync_from` that is no version is no report: the seat is served and nothing is counted. */
    public function test_a_resync_from_that_is_no_version_is_ignored(): void
    {
        $this->deliver($this->cleanTurn());
        $this->fold();
        $token = $this->readToken();

        foreach (['resync_from=x', 'resync_from=-1', 'resync_from[]=0'] as $query) {
            $this->asMachine($token, '/api/fleet/seats/'.self::SEAT.'?'.$query)->assertOk();
        }

        $this->assertSame(0, $this->globalCounter('feed_gap_detected'));
    }

    // ── helpers ──────────────────────────────────────────────────────────────────────────────

    /**
     * The client's resync: § 8.5's drill-down `GET` WITH the parameter, through the real HTTP
     * surface — because the counter's one write path is that parameter and a helper that called
     * the controller directly would not exercise it.
     */
    private function resyncUsing(): \Closure
    {
        $token = $this->readToken();

        return function (string $seatId, int $from) use ($token): array {
            return $this->asMachine(
                $token,
                '/api/fleet/seats/'.$seatId.'?resync_from='.$from,
            )->assertOk()->json();
        };
    }

    /** @return array<string, mixed> */
    private function snapshot(): array
    {
        return $this->asMachine($this->readToken(), '/api/fleet/snapshot')->assertOk()->json();
    }
}
