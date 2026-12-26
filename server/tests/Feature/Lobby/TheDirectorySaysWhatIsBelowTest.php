<?php

namespace Tests\Feature\Lobby;

use Tests\TestCase;

/**
 * **The lobby's directory says what its list holds below its edge** — `docs/design/FLOOR.md § 4.1`, claim 16:
 * `lobby/directory-more.js` driven by `lobby-more-probe.mjs` over a stand-in face laid out as the sheet lays it out. That
 * the page wires it is `LobbyPageWiringTest`'s; how it stands on a render is `tools/design/lobby-directory.browser.mjs`'s
 * `more` check.
 */
class TheDirectorySaysWhatIsBelowTest extends TestCase
{
    use DrivesTheLobbyClient;

    /** Five floors of 100 px in a 280 px face; the fourth and the fifth carry an attention line. */
    private const FIVE = [['h' => 100], ['h' => 100], ['h' => 100], ['h' => 100, 'attention' => true], ['h' => 100, 'attention' => true]];

    public function test_green_the_button_says_what_is_below_and_a_press_scrolls_on_to_it(): void
    {
        // 204 px of list with the button under it: two floors less their last 2 px, so the second still goes to the top.
        $this->assertSame([], $this->defects([
            'a long list' => [['face' => 280, 'rows' => self::FIVE, 'steps' => ['paint', 'paint', 'focus', 'press', 'paint', 'press', 'press']], [
                ['3 more floors below, alerts on 2 floors', 0, null],
                ['3 more floors below, alerts on 2 floors', 0, null],
                ['3 more floors below, alerts on 2 floors', 0, 'button'],
                ['2 more floors below, alerts on 2 floors', 106, 'button'],
                ['2 more floors below, alerts on 2 floors', 106, 'button'],
                ['1 more floor below, alerts on 2 floors', 212, 'button'],
                // The end: nothing below, the button gone, and the keyboard on the last floor.
                [null, 284, 5],
            ]],
            'a wheel to the end and back' => [['face' => 280, 'rows' => self::FIVE, 'steps' => ['paint', 'wheel:900', 'wheel:-10', 'wheel:-90']], [
                ['3 more floors below, alerts on 2 floors', 0, null],
                [null, 284, null],
                // The last floor's name shows and its attention row does not; the fourth floor's shows whole and is not counted.
                ['More below, alerts on 1 floor', 274, null],
                ['1 more floor below, alerts on 2 floors', 184, null],
            ]],
            // 210 px of content in 210 px of list: it fits with no button, and showing one would have made it not fit.
            'a list that just fits' => [['face' => 246, 'rows' => [['h' => 100], ['h' => 100]], 'steps' => ['paint', 'face:240', 'face:246', 'rows:1']], [
                [null, 0, null],
                ['More below', 0, null],
                [null, 0, null],
                [null, 0, null],
            ]],
            'a floor taller than the list' => [['face' => 140, 'rows' => [['h' => 300], ['h' => 50]], 'steps' => ['paint', 'press', 'press']], [
                ['1 more floor below', 0, null],
                ['1 more floor below', 32, null],
                ['1 more floor below', 64, null],
            ]],
            'docked and back' => [['face' => 280, 'rows' => self::FIVE, 'steps' => ['paint', 'dock', 'face:280']], [
                ['3 more floors below, alerts on 2 floors', 0, null],
                [null, 0, null],
                ['3 more floors below, alerts on 2 floors', 0, null],
            ]],
            'rooms no floor claims' => [['face' => 140, 'rows' => array_fill(0, 5, ['h' => 40, 'unclaimed' => true]), 'steps' => ['paint']], [
                ['4 more rooms below', 0, null],
            ]],
        ]));
    }

    /**
     * Each run's states — what the button says, how far the list is scrolled, where the keyboard is — against those it
     * owes, and no paint that changes nothing re-writing the button's words.
     *
     * @param  array<string, array{0: array<string, mixed>, 1: list<array{0: string|null, 1: int, 2: int|string|null}>}>  $runs
     * @return list<string>
     */
    private function defects(array $runs): array
    {
        $defects = [];

        foreach ($runs as $name => [$run, $owed]) {
            $out = [];
            exec('echo '.escapeshellarg((string) json_encode($run)).' | node '.escapeshellarg(__DIR__.'/lobby-more-probe.mjs').' '.escapeshellarg($this->moduleDir()).' 2>&1', $out, $rc);
            $this->assertSame(0, $rc, "the probe failed on {$name}:\n".implode("\n", $out));
            $states = json_decode(implode("\n", $out), true);
            $this->assertCount(count($owed), $states, "{$name}: a state owed per step");

            foreach ($states as $i => $s) {
                if ([$s['says'], $s['top'], $s['focus']] !== $owed[$i]) {
                    $defects[] = "{$name}, step {$i} ({$s['step']}): ".json_encode([$s['says'], $s['top'], $s['focus']]).', not '.json_encode($owed[$i]);
                }

                if ($i > 0 && $s['says'] === $states[$i - 1]['says'] && $s['writes'] > 0) {
                    $defects[] = "{$name}, step {$i} ({$s['step']}): the button's words re-written with nothing changed";
                }
            }
        }

        return $defects;
    }
}
