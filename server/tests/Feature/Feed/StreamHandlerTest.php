<?php

namespace Tests\Feature\Feed;

use App\Feed\BuildingLayoutChanged;
use App\Feed\FeedStream;
use App\Feed\FleetReload;
use App\Feed\Outbox;
use App\Feed\StreamClock;
use Illuminate\Support\Facades\Auth;

/**
 * `GET /api/fleet/stream` — `docs/design/FLEET-STATE.md § 8.3`'s handler, consumed as the
 * `text/event-stream` the route writes (card#9300). The framing, the first frame, the cursor,
 * the tick and the reload end; the gates with their own AT are in their own files (AT-D2-7, -8, -15, -19, -25).
 */
class StreamHandlerTest extends FeedTestCase
{
    public function test_the_first_frame_is_fleet_health_and_a_reload_ends_the_stream_saying_so(): void
    {
        $this->deliver($this->cleanTurn());
        $this->fold();

        $stream = $this->openStream($this->enrolled(), [
            fn () => $this->deliver($this->blockedPair(requestOnly: true)),
            fn () => $this->fold(),
            ...$this->idle(10),
            $this->reloadStep(),
            ...$this->idle(10),
        ]);

        // § 8.3: the FIRST frame is `fleet.health`.
        $this->assertSame('fleet.health', $stream->types()[0]);
        $this->assertSame('ok', $stream->frames[0]['envelope']['fleet']['db']);

        // ⛔ EVERY frame is `event: mezzanine` — the one listener's name; never the primitive's `update`.
        foreach ($stream->frames as $frame) {
            $this->assertSame(FeedStream::EVENT, $frame['event']);
            $this->assertSame(FleetReload::FEED_VERSION, $frame['envelope']['feed_version']);
        }

        // The delta written after connect is delivered, in the order the fold wrote it.
        $this->assertNotEmpty($stream->ofType('seat.delta'), 'a delta committed after connect never arrived');

        // ⛔ `fleet.reload` is TERMINAL, and the stream SAYS it chose the end.
        $types = $stream->types();
        $this->assertSame(['fleet.reload', 'feed.close'], array_slice($types, -2));
        $this->assertSame('reload', $stream->last()['reason']);
        $this->assertSame(FleetReload::FEED_VERSION, $stream->ofType('fleet.reload')[0]['feed_version']);

        // …and NOTHING after the close: `endStreamWith: null`, so no `</stream>` terminator; and no
        // `id:` (the replay buffer § 8.5 refuses) and no `retry:` (the cadence is the client's).
        $this->assertStringEndsWith("\n\n", $stream->text);
        $this->assertStringNotContainsString('</stream>', $stream->text);
        $this->assertStringNotContainsString("\nid:", "\n".$stream->text);
        $this->assertStringNotContainsString("\nretry:", "\n".$stream->text);
        $this->assertStringNotContainsString('event: update', $stream->text);
    }

    public function test_the_stream_carries_the_headers_that_ask_nothing_between_to_buffer_it(): void
    {
        $this->app->instance(StreamClock::class, new ScriptedStreamClock([$this->reloadStep()]));
        $user = $this->enrolled();

        $response = $this->actingAs($user)
            ->withSession([Auth::guard()->getName() => $user->id])
            ->get('/api/fleet/stream');

        $response->assertOk();
        $response->assertHeader('X-Accel-Buffering', 'no');
        $this->assertStringContainsString('no-cache', (string) $response->headers->get('Cache-Control'));
    }

    /** § 8.3/§ 8.5: "no history, ever" — a row committed before the stream connected is not delivered to it. */
    public function test_a_stream_starts_at_the_head_and_never_replays_what_was_written_before_it(): void
    {
        $this->deliver($this->cleanTurn());
        $this->fold();

        $this->assertNotEmpty($this->wire->ofType('seat.delta'), 'the fixture wrote no row to not replay');

        $stream = $this->openStream($this->enrolled(), [...$this->idle(10), $this->reloadStep(), ...$this->idle(10)]);

        $this->assertSame(['fleet.health', 'fleet.reload', 'feed.close'], $stream->types());
    }

    /**
     * § 8.4: the client reads the snapshot when the first frame arrives, so a change committed from that
     * moment on may be in no snapshot and must be on the stream. The row here commits while the handler is
     * still suspended on that frame.
     */
    public function test_a_row_committed_as_the_first_frame_arrives_is_delivered(): void
    {
        $stream = $this->openStream($this->enrolled(), [...$this->idle(4), $this->reloadStep(), ...$this->idle(4)],
            function (array $envelope) {
                if ($envelope['t'] === 'fleet.health') {
                    ($this->layoutRowStep())();
                }
            });

        $this->assertSame(['fleet.health', 'building.layout', 'fleet.reload', 'feed.close'], $stream->types(),
            'the stream took its cursor after its first frame, past a change no snapshot had');
    }

    /**
     * § 8.3's delivery latency is at most ONE TICK: a row committed while the handler sleeps is delivered by
     * the read that ends that sleep, with no further tick between them.
     */
    public function test_a_committed_row_is_delivered_by_the_very_next_tick(): void
    {
        $user = $this->enrolled();
        $delivered = [];

        $stream = $this->openStream($user, [
            ...$this->idle(3),
            $this->layoutRowStep(),                        // tick 4: committed before tick 4's read
            ...$this->idle(4),
            $this->reloadStep(),
        ], function (array $envelope, StreamClient $client) use (&$delivered) {
            if ($envelope['t'] === 'building.layout') {
                $delivered[] = $client->frames[count($client->frames) - 1]['tick'];
            }
        });

        $this->assertSame([4], $delivered, 'the row was lost, duplicated, or held back past the tick that followed its commit');
        $this->assertContains('feed.close', $stream->types());
    }

    private function layoutRowStep(): \Closure
    {
        return fn () => Outbox::transaction(fn () => Outbox::enqueue(new BuildingLayoutChanged(7, '2026-08-26T12:00:00.000Z')));
    }
}
