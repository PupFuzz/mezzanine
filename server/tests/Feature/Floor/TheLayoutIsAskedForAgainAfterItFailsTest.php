<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * `docs/design/FLOOR.md § 9` F17's recovery: a layout request that failed is asked again on § 2.2's backed-off cadence, by
 * the client every page reads the layout through (`wire/building.js`), until it answers.
 *
 * Every request time is read off the scenario clock; the cadence's figures are the document's
 * (`TheStreamRecoveryIsTheDocumentsTest`).
 */
class TheLayoutIsAskedForAgainAfterItFailsTest extends TestCase
{
    use DrivesTheFleetClientModule;

    private const LAYOUT = '/api/building';

    private const REFUSED = 'the building layout could not be loaded — HTTP 503';

    /** The entry's read, the read behind the stream at 300 ms, then the retries: 10, 20, 40, 80 and 80 s apart, and none after the answer. */
    public function test_a_refused_layout_is_retried_on_the_backed_off_cadence_until_it_answers(): void
    {
        $answered = 300 + 10000 + 20000 + 40000 + 80000 + 80000;
        $run = $this->replay('layout_retry_lobby');

        $this->assertSame([0, 300, 10300, 30300, 70300, 150300, $answered], $this->requestTimes($run, self::LAYOUT));

        foreach ($run['lobby_renders'] as ['at' => $at, 'frame' => $frame]) {
            if ($at >= 300 && $frame['summary'] !== null) {
                $this->assertSame($at < $answered ? self::REFUSED : null, $frame['summary']['layout_statement'], "at {$at}");
                $this->assertCount($at < $answered ? 0 : 1, $frame['summary']['floors'], "at {$at}");
            }
        }

        // ⛔ CONTROL — no retry: the lobby stays on the statement for as long as the stream lives.
        $stuck = $this->replay('layout_retry_lobby', $this->mutatedModules(['building.js', '                this.#armRetry();', '']));

        $this->assertSame([0, 300], $this->requestTimes($stuck, self::LAYOUT), 'the control did not bite');
        $this->assertSame(self::REFUSED, end($stuck['lobby_renders'])['frame']['summary']['layout_statement'], 'the control did not bite');
    }

    /** The read behind the re-opened stream, at 5.3 s, takes the place of the retry pending for 10.3 s, and starts the cadence again. */
    public function test_a_stream_that_reopens_during_the_wait_replaces_the_pending_retry(): void
    {
        $times = fn (?string $dir): array => $this->requestTimes($this->replay('layout_retry_reconnect', $dir, allowUnscripted: true), self::LAYOUT);

        $this->assertSame([0, 300, 5300, 15300], $times(null));

        // ⛔ CONTROLS — the pending retry left standing beside the new one, and a cadence carried over from the last failures.
        $this->assertNotSame([0, 300, 5300, 15300], $times($this->mutatedModules(['building.js', "        this.#cancelRetry();\n", ''])));
        $this->assertNotSame([0, 300, 5300, 15300], $times($this->mutatedModules(['building.js', "        this.#backoff.reset();\n", ''])));
    }

    /** The floor kept the layout it held; the retry's answer replaces it, and the room whose map moved with it is fetched. */
    public function test_a_retried_layout_brings_the_floor_its_new_rooms(): void
    {
        $seen = function (?string $dir): array {
            $run = $this->replay('layout_retry_floor', $dir);
            $frame = end($run['floor_renders'])['frame'];

            return [$frame['floor']['name'], $frame['statement'], count($this->requestTimes($run, '/api/building/rooms/aimla/map'))];
        };

        $this->assertSame(['Floor 8', null, 2], $seen(null));
        $this->assertSame([0, 300, 1000, 11000], $this->requestTimes($this->replay('layout_retry_floor'), self::LAYOUT));

        // ⛔ CONTROL — a floor that does not notice a layout read it did not ask for keeps the room's old map.
        $this->assertSame(1, $seen($this->mutatedModules(['../floor/floor-screen.js', 'if (this.#building.layoutRead !== this.#roomsReadAt) {', 'if (false) {']))[2]);
    }

    /** F6: a `401` asks for a sign-in, and the page reads nothing more by itself. */
    public function test_a_layout_refused_for_want_of_a_session_is_not_retried(): void
    {
        $times = fn (?string $dir): array => $this->requestTimes($this->replay('layout_retry_signed_out', $dir, allowUnscripted: true), self::LAYOUT);

        $this->assertSame([0], $times(null));
        $this->assertNotSame([0], $times($this->mutatedModules(['building.js', 'if (!answered && status !== 401) {', 'if (!answered) {'])));
    }
}
