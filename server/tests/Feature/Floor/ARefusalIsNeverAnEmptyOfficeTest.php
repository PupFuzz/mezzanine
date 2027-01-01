<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **AT-D3-8 — a refusal is never an empty office.** `docs/design/FLOOR.md § 11`, gated at Appendix B
 * **step 8**, and one of the three hard requirements before anything downstream may treat the floor
 * as honest. card#7341 step 8.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ `fx-refusals`, EACH RESPONSE IN ITS OWN RUN, COLD AND WARM. Every run is the floor screen over
 * the shipped client protocol WITH its stream recovery (`recovery: true`), and every assertion reads
 * what the screen drew — its failure renders, its status strip and its desks — plus the streams the
 * client opened and closed and the requests it issued.
 *
 * ⛔ THE WORDS ARE THE DOCUMENT's. F4's statement, *last known good*, F8's banner and F1's strip
 * words are read out of § 9's own cells; the reload grace and the cadence out of § 2.2's.
 *
 * ⛔ EVERY GREEN IS A FUNCTION RETURNING ITS DEFECTS, keyed by the clause each breaks.
 */
class ARefusalIsNeverAnEmptyOfficeTest extends TestCase
{
    use DrivesTheFloorScreen;

    /** RED — the floor keeps animating behind the sign-in prompt. */
    private const ANIMATES_BEHIND = ['../desk/desk-render.js', ' && facts.stilled !== true;', ';'];

    // ── GREEN ────────────────────────────────────────────────────────────────────────────────

    public function test_green_a_503_renders_the_store_statement_over_the_floor_kept_or_in_words(): void
    {
        $this->assertSame([], $this->storeDefects('refusal_503_cold', false));
        $this->assertSame([], $this->storeDefects('refusal_503_warm', true));
    }

    /**
     * A web server in front of the application answers a `503` with a page of its own, which is not JSON and carries no
     * instant. The connect read and a poll refused that way state the store unavailable and retry when the JSON `503` does.
     */
    public function test_green_a_503_that_is_not_json_renders_the_store_statement_and_is_retried(): void
    {
        foreach (['refusal_503_cold' => false, 'refusal_503_warm' => true] as $run => $warm) {
            // Long enough for the backoff's first retry, which the page refuses too.
            $http = $this->fixture($run)['http'];
            $http['/api/fleet/snapshot'][count($http['/api/fleet/snapshot']) - 1]['times'] = 2;
            $pages = $this->refusedWithAPage($run)['http'];
            $pages['/api/fleet/snapshot'][count($pages['/api/fleet/snapshot']) - 1]['times'] = 2;
            $json = $this->floorRun($run, null, ['http' => $http, 'until_ms' => 12000]);
            $page = $this->floorRun($run, null, ['http' => $pages, 'until_ms' => 12000]);
            $frame = $this->lastFloor($page);

            $this->assertSame('fleet state is unavailable — the store could not be read at not reported', $frame['failure']['statement'], "[{$run}]");
            $this->assertSame([], $this->keptDefects($frame, $warm, $run));
            $this->assertSame($json['final']['phase'], $page['final']['phase'], "[{$run}]");

            $reads = $this->requestTimes($page, '/api/fleet/snapshot');

            $this->assertSame($this->requestTimes($json, '/api/fleet/snapshot'), $reads, "[{$run}] the page is not retried when the JSON refusal is");
            $this->assertGreaterThan($warm ? 3 : 1, count($reads), "[{$run}] the refused read was never retried");
        }
    }

    public function test_green_a_401_renders_the_sign_in_over_a_dimmed_still_floor_and_closes_the_stream(): void
    {
        $this->assertSame([], $this->signInDefects('refusal_401_cold', false));
        $this->assertSame([], $this->signInDefects('refusal_401_warm', true));
        $this->assertSame([], $this->signInDefects('refusal_401_line', true));
        // card#12239: the thread line is retired, so the stilled floor owes a coordination post nothing
        // held — no A18 row is written on it at all.
        $this->assertSame([], array_values(array_filter($this->floorRun('refusal_401_line')['animation_log'],
            static fn (array $r): bool => $r['animation_id'] === 'A18')), 'an A18 row was written — the retired thread line is back');
    }

    public function test_green_db_down_renders_the_store_statement_and_the_stream_ends(): void
    {
        $this->assertSame([], $this->dbDownDefects('db_down_cold', false));
        $this->assertSame([], $this->dbDownDefects('db_down_warm', true));
    }

    public function test_green_an_unknown_feed_version_raises_the_banner_stops_deltas_and_reopens_nothing(): void
    {
        $this->assertSame([], $this->unknownVersionDefects('reload_unknown'));
    }

    public function test_green_a_known_feed_version_renders_nothing_and_reopens_on_the_cadence_inside_the_grace(): void
    {
        $this->assertSame([], $this->graceDefects('reload_known_8s'));
        $this->assertSame([], $this->graceDefects('reload_known_42s'));
    }

    public function test_green_the_grace_ends_sixty_seconds_after_the_close_in_step_7s_render(): void
    {
        $this->assertSame([], $this->graceEndDefects('reload_never'));
    }

    public function test_green_a_stream_ending_with_no_reason_takes_f1_at_once(): void
    {
        $this->assertSame([], $this->drainDefects('drain_end'));
    }

    /** The discriminating control: a `200` renders the floor, and nothing above fires on it. */
    public function test_control_a_200_renders_the_floor_normally(): void
    {
        $frame = $this->lastFloor($this->floorRun('refusal_control'));

        $this->assertNull($frame['failure']['statement']);
        $this->assertNull($frame['failure']['kept']);
        $this->assertNull($frame['failure']['sign_in']);
        $this->assertNull($frame['failure']['banner']);
        $this->assertSame('live', $frame['strip']['feed']);
        $this->assertSame('connected', $frame['strip']['connection']);
        $this->assertCount(count($this->snapshotSeats('refusal_control')), $frame['desks']['desks']);
    }

    // ── RED ──────────────────────────────────────────────────────────────────────────────────

    public function test_red_a_floor_animating_behind_the_sign_in_is_caught(): void
    {
        $defects = $this->signInDefects('refusal_401_warm', true, $this->mutatedModules(self::ANIMATES_BEHIND));

        $this->assertSame(['motion'], array_keys($defects), 'the RED failed some other clause, or none: '.json_encode($defects));
    }

    // ── The GREENs, as defect lists ──────────────────────────────────────────────────────────

    /** @return array<string, string> */
    private function storeDefects(string $run, bool $warm): array
    {
        $result = $this->floorRun($run);
        $frame = $this->lastFloor($result);
        $defects = [];
        $refusal = $this->fixture($run)['http']['/api/fleet/snapshot'][$warm ? 1 : 0]['body'];

        if ($frame['failure']['statement'] !== $this->documentStoreStatement($refusal['server_time'])) {
            $defects['statement'] = 'the statement reads '.json_encode($frame['failure']['statement']);
        }

        $defects += $this->keptDefects($frame, $warm, $run);

        return $defects;
    }

    /** @return array<string, string> */
    private function keptDefects(array $frame, bool $warm, string $run): array
    {
        if ($warm) {
            $defects = [];

            if ($frame['failure']['kept'] !== $this->documentLastKnownGood()) {
                $defects['kept'] = 'the kept floor is labelled '.json_encode($frame['failure']['kept']);
            }

            if (count($frame['desks']['desks']) !== count($this->snapshotSeats($run))) {
                $defects['floor'] = 'the floor did not keep its last state: '.count($frame['desks']['desks']).' desks';
            }

            return $defects;
        }

        // Cold: no floor to keep, "and the screen says so in words" — never an empty office.
        return $frame['failure']['kept'] === null || $frame['failure']['kept'] === $this->documentLastKnownGood()
            ? ['kept' => 'a cold start says nothing about having no floor to keep: '.json_encode($frame['failure']['kept'])]
            : [];
    }

    /** @return array<string, string> */
    private function signInDefects(string $run, bool $warm, ?string $dir = null): array
    {
        $result = $this->floorRun($run, $dir);
        $defects = [];
        $signedAt = null;
        $signedFrame = null;

        foreach ($result['floor_renders'] as $i => $render) {
            if ($render['frame']['failure']['sign_in'] !== null && $signedAt === null) {
                $signedAt = $render['at'];
                $signedFrame = $i;
            }
        }

        if ($signedAt === null) {
            return ['sign_in' => 'no frame drew the sign-in prompt'];
        }

        $frame = $this->lastFloor($result);
        $signIn = $frame['failure']['sign_in'];

        // The page dims the floor beneath on `sign_in` standing at all.
        if ($signIn === null || preg_match('/^not live since (\d{2}:\d{2}:\d{2}|not reported)$/', $signIn['label']) !== 1) {
            $defects['dimmed'] = 'the last frame has no sign-in to dim the floor beneath on, or does not label it *not live since HH:MM:SS*: '.json_encode($signIn);
        }

        // "and the client closes the stream" — every stream it opened is closed, none opened after.
        foreach ($result['streams'] as $stream) {
            if ($stream['closed_at'] === null || $stream['opened_at'] > $signedAt) {
                $defects['stream'] = 'a stream is open after the 401, or was opened after it: '.json_encode($result['streams']);
            }
        }

        if ($warm) {
            // A frozen floor that still animates is the lie: every held render drawn still once the
            // prompt is up, against a floor that was moving before it (the discriminating half).
            $before = $this->heldMotion(array_slice($result['floor_renders'], 0, $signedFrame));
            $after = $this->heldMotion(array_slice($result['floor_renders'], $signedFrame));

            $this->assertContains(true, $before, "[{$run}] nothing moved before the 401 — the motion clause cannot fail");

            if (in_array(true, $after, true)) {
                $defects['motion'] = 'a desk behind the sign-in prompt still draws its loop';
            }

            $defects += array_diff_key($this->keptDefects($frame, true, $run), ['kept' => 1]);
        }

        return $defects;
    }

    /** @return list<bool> */
    private function heldMotion(array $renders): array
    {
        $out = [];

        foreach ($renders as $render) {
            foreach ($render['frame']['desks']['desks'] as $desk) {
                if ($desk['held'] !== null) {
                    $out[] = $desk['held']['motion'];
                }
            }
        }

        return $out;
    }

    /** @return array<string, string> */
    private function dbDownDefects(string $run, bool $warm): array
    {
        $result = $this->floorRun($run);
        $frame = $this->lastFloor($result);
        $health = $this->firstEnvelope($run, 'fleet.health');
        $defects = [];

        $this->assertSame('down', $health['fleet']['db'], "[{$run}] the stream's first message is not `db: \"down\"`");

        if ($frame['failure']['statement'] !== $this->documentStoreStatement($health['server_time'])) {
            $defects['statement'] = 'the statement reads '.json_encode($frame['failure']['statement']);
        }

        // Assert the END itself, and the indicator AFTER it.
        if ($result['streams'][0]['closed_at'] === null && $result['streams'][0]['ended_at'] === null) {
            $defects['ended'] = 'the stream is still open';
        }

        if ($frame['strip']['connection'] === 'connected') {
            $defects['connection'] = 'the indicator still reads *connected*';
        }

        if ($frame['strip']['live'] === true) {
            $defects['live'] = 'the strip claims *live*';
        }

        return $defects + $this->keptDefects($frame, $warm, $run);
    }

    /** @return array<string, string> */
    private function unknownVersionDefects(string $run): array
    {
        $result = $this->floorRun($run);
        $reloadAt = $this->messageAt($run, 'fleet.reload');
        $defects = [];

        foreach ($result['floor_renders'] as $render) {
            $banner = $render['frame']['failure']['banner'];

            if (($render['at'] >= $reloadAt) !== ($banner === $this->documentBanner())) {
                $defects['banner'] = "at {$render['at']} the banner is ".json_encode($banner);
            }
        }

        // "delta application stops immediately — assert a delta delivered after it changes nothing"
        $delta = $this->firstEnvelope($run, 'seat.delta');
        $key = $delta['seat_id'];

        if ($this->finalSeats($result)[$key] != $this->snapshotSeats($run)[$key]) {
            $defects['delta'] = 'a delta delivered after the banner changed the seat it names';
        }

        if (count($result['streams']) !== 1) {
            $defects['reopen'] = count($result['streams']).' streams were opened; the page reload is the reconnect';
        }

        return $defects;
    }

    /** The grace's re-open waits for the stream to speak before it reads. One that never does is polled once the grace is over. */
    public function test_a_stream_that_opens_in_the_grace_and_never_speaks_is_polled_when_the_grace_ends(): void
    {
        $close = $this->messageAt('reload_known_8s', 'feed.close');
        $mute = ['until_ms' => 80000, 'messages' => array_values(array_filter($this->fixture('reload_known_8s')['messages'],
            static fn (array $m): bool => $m['at_ms'] <= $close))];
        $reads = array_values(array_filter($this->requestTimes($this->replay('reload_known_8s', null, $mute), '/api/fleet/snapshot'),
            static fn (int $at): bool => $at > $close));

        $this->assertSame([$close + 60000, $close + 70000], $reads);
    }

    /** @return array<string, string> */
    private function graceDefects(string $run): array
    {
        $result = $this->floorRun($run);
        $fixture = $this->fixture($run);
        $close = $this->messageAt($run, 'feed.close');
        $cadence = $this->documentCadenceMs();
        $silence = 45000;
        $acceptAt = $close + $cadence * (intdiv($fixture['stream_refusals'][0]['until_ms'] - $close, $cadence) + 1);
        $spoke = min(array_filter(array_column($fixture['messages'], 'at_ms'), static fn (int $t): bool => $t > $acceptAt));
        $defects = [];

        foreach ($result['floor_renders'] as $render) {
            $at = $render['at'];
            $frame = $render['frame'];

            if ($frame['failure']['banner'] !== null) {
                $defects['banner'] ??= "at {$at} a banner rendered over a deploy that moved nothing";
            }

            if ($frame['failure']['statement'] !== null) {
                $defects['statement'] ??= "at {$at} a statement rendered inside the grace";
            }

            if ($at < 100) {
                continue;
            }

            // *reconnecting* from 45 s after the last message (the `feed.close`) until the new stream
            // speaks; *live* at every other moment — which on the 8 s run is every moment.
            $want = $at >= $close + $silence && $at < $spoke ? 'reconnecting' : 'live';

            if ($frame['strip']['feed'] !== $want) {
                $defects['strip'] ??= "at {$at} the strip reads `{$frame['strip']['feed']}`, not `{$want}`";
            }
        }

        // The attempts on the 10 s cadence, the accepted one last.
        $attempts = array_values(array_filter(array_column($result['streams'], 'opened_at'), static fn (int $t): bool => $t > 0));

        if ($attempts !== range($close + $cadence, $acceptAt, $cadence)) {
            $defects['cadence'] = 're-opens at ['.implode(', ', $attempts).']';
        }

        // No snapshot poll before the stream re-opened, and one read once it speaks. The page's load
        // reads twice: at once, and again behind its stream's first message.
        $polls = $this->requestTimes($result, '/api/fleet/snapshot');

        if ($polls !== [0, min(array_column($fixture['messages'], 'at_ms')), $spoke]) {
            $defects['poll'] = 'snapshot requests at ['.implode(', ', $polls).']';
        }

        // And the re-run rendered without animation: no `edge` row after the close.
        $closeAt = $this->ms($this->firstEnvelope($run, 'feed.close')['server_time']);

        foreach ($result['animation_log'] as $row) {
            if ($row['class'] === 'edge' && $row['at'] > $closeAt) {
                $defects['animation'] = "an `edge` row ({$row['animation_id']}) fired after the re-open";
            }
        }

        return $defects;
    }

    /** @return array<string, string> */
    private function graceEndDefects(string $run): array
    {
        $result = $this->floorRun($run);
        $end = $this->messageAt($run, 'feed.close') + $this->documentGraceMs();
        $defects = [];
        $reached = false;

        foreach ($result['floor_renders'] as $render) {
            $down = $render['frame']['strip']['feed'] === $this->documentFeedDown();

            if ($render['at'] < $end && $down) {
                $defects['early'] = "at {$render['at']} step 7's render came before the grace ended";
            }

            if ($render['at'] >= $end && ! $reached) {
                $reached = true;

                if (! $down) {
                    $defects['grace_end'] = "at {$render['at']}, the grace's end, the strip reads `{$render['frame']['strip']['feed']}`";
                }
            }
        }

        if (! $reached) {
            $defects['grace_end'] = 'no frame was drawn at or after the grace\'s end';
        }

        return $defects;
    }

    /** @return array<string, string> */
    private function drainDefects(string $run): array
    {
        $result = $this->floorRun($run);
        $endAt = $this->endAt($run);
        $defects = [];

        foreach ($result['floor_renders'] as $render) {
            if ($render['at'] >= $endAt && $render['frame']['strip']['feed'] !== $this->documentFeedDown()) {
                $defects['strip'] ??= "at {$render['at']} the strip reads `{$render['frame']['strip']['feed']}`";
            }
        }

        if (! in_array($endAt, $this->requestTimes($result, '/api/fleet/snapshot'), true)) {
            $defects['poll'] = 'no poll was issued at the end';
        }

        return $defects;
    }

    // ── Reading the fixture and the document ─────────────────────────────────────────────────

    private function messageAt(string $run, string $type): int
    {
        foreach ($this->fixture($run)['messages'] as $m) {
            if (($m['envelope']['t'] ?? null) === $type) {
                return $m['at_ms'];
            }
        }

        $this->fail("[{$run}] carries no {$type}");
    }

    private function endAt(string $run): int
    {
        foreach ($this->fixture($run)['messages'] as $m) {
            if (($m['end'] ?? false) === true) {
                return $m['at_ms'];
            }
        }

        $this->fail("[{$run}] never ends its stream");
    }

    private function firstEnvelope(string $run, string $type): array
    {
        foreach ($this->fixture($run)['messages'] as $m) {
            if (($m['envelope']['t'] ?? null) === $type) {
                return $m['envelope'];
            }
        }

        $this->fail("[{$run}] carries no {$type}");
    }

    private function nineRow(string $id): string
    {
        $this->assertSame(1, preg_match('/^\| '.$id.' \|.*$/m', $this->floorMd(), $m), "§ 9 {$id} did not parse");

        return $m[0];
    }

    /** F4's statement, with the instant substituted: "fleet state is unavailable — the store could not be read at 14:23:14". */
    private function documentStoreStatement(string $wire): string
    {
        $this->assertSame(1, preg_match('/\*\*(fleet state is unavailable — the store could not be read at) \d{2}:\d{2}:\d{2}\*\*/',
            $this->nineRow('F4'), $m));

        return $m[1].' '.substr($wire, 11, 8);
    }

    private function documentLastKnownGood(): string
    {
        $this->assertSame(1, preg_match('/labelled \*(last known good)\*/', $this->nineRow('F4'), $m));

        return $m[1];
    }

    private function documentBanner(): string
    {
        $this->assertSame(1, preg_match('/a full-width banner: \*\*([^*]+)\*\*/', $this->nineRow('F8'), $m));

        return $m[1];
    }

    private function documentFeedDown(): string
    {
        $this->assertSame(1, preg_match('/the status strip reads \*\*([^*]+)\*\*/', $this->nineRow('F1'), $m));

        return $m[1];
    }

    private function documentGraceMs(): int
    {
        $this->assertSame(1, preg_match('/\*\*The reload grace is (\d+) s from the `feed\.close`/', $this->floorMd(), $m),
            '§ 2.2\'s reload grace did not parse');

        return (int) $m[1] * 1000;
    }

    private function documentCadenceMs(): int
    {
        $this->assertSame(1, preg_match('/feed presumed dead: indicator, poll at (\d+) s/', $this->floorMd(), $m),
            '§ 2.2 step 7\'s cadence did not parse');

        return (int) $m[1] * 1000;
    }
}
