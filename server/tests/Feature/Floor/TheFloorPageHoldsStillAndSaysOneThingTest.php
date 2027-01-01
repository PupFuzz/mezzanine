<?php

namespace Tests\Feature\Floor;

use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * **What a floor page keeps still, and what it says in one voice** — `docs/design/FLOOR.md` § 4.2: the roster stands where it
 * stood until the window's own size changes, and the peek card stands beside its desk through a repaint; and § 4.4: the tab,
 * the header, the roster and the health line stop vouching for a silent feed at the same moment. The page's own wiring
 * (`floor/floor-page.js`) over the served page, stepped through by `panel-keyboard-probe.mjs`.
 */
class TheFloorPageHoldsStillAndSaysOneThingTest extends TestCase
{
    use RefreshDatabase;
    use StepsThroughTheFloorPage;

    /** Each walk, the member read after its steps, and what it reads; the first step's is left out. */
    private const WALKS = [
        'the roster on the tall side of the band' => [['the window is just tall enough for cards under the room', 'a notice takes 35 px', 'the notice goes'], 'dock', ['under', 'under', 'under']],
        'the roster on the low side of the band' => [['the window is just tall enough for cards under the room', 'the window is 35 px lower', 'a notice takes 35 px', 'the notice goes', 'the window is 35 px taller'],
            'dock', ['under', 'strip', 'strip', 'strip', 'under']],
        'the peek card through a repaint' => [['the mouse comes onto the desk', 'the page repaints'], 'peek', [self::SEAT, self::SEAT]],
        'the peek card once its desk is gone' => [['the mouse comes onto the desk', 'the desk goes'], 'peek', [self::SEAT, null]],
        'the peek card on Escape' => [['the mouse comes onto the desk', 'Escape is pressed', 'the page repaints'], 'peek', [self::SEAT, null, null]],
        'the peek card under the panel' => [['the mouse comes onto the desk', 'the desk is opened from the drawing'], 'peek', [self::SEAT, null]],
        'the peek card under the panel, the mouse kept still' => [['the mouse comes onto the desk', 'the desk is opened from the drawing', 'the page repaints under the mouse'], 'peek', [self::SEAT, null, null]],
    ];

    #[DataProvider('routes')]
    public function test_the_roster_and_the_peek_card_stay_where_they_are(string $suffix): void
    {
        foreach (self::WALKS as $name => [$steps, $member, $expected]) {
            $this->assertSame($expected, $this->walked($steps, $member, $suffix), $name);
        }
    }

    /** @return array<string, array{string}> */
    public static function routes(): array
    {
        return ['the 2-D page' => [''], 'the 3-D page' => ['/3d']];
    }

    /** At 45 s without a word the four places change in one tick: no moment shows the old count beside the new. */
    public function test_a_silent_feed_is_told_in_every_place_at_once(): void
    {
        $said = $this->walked(['nothing is heard for 45 s'], 'said')[0];

        $this->assertCount(2, $said, (string) json_encode($said));
        $this->assertStringStartsWith('(1) ', $said[0][0]);
        $this->assertSame(['1 needs you', '1 needs a person · 4 on this floor'], [$said[0][1], $said[0][2]]);
        $this->assertStringStartsWith('(not current) ', $said[1][0]);
        $this->assertSame(['', '4 on this floor'], [$said[1][1], $said[1][2]]);
        $this->assertNotSame($said[0][3], $said[1][3]);
    }

    /** ⛔ THE CONTROLS — each plants one defect in the shipped wiring and watches its walk change. */
    public function test_each_check_goes_red_against_the_defect_it_exists_to_catch(): void
    {
        foreach ([
            'the roster on the tall side of the band' => ['floor-page.js', ' && size !== dockedAt', ''],
            'the peek card once its desk is gone' => ['desk-overlay.js', "            close();\n\n            return;\n        }\n\n        const room", "            return;\n        }\n\n        const room"],
            'the peek card on Escape' => ['floor-page.js', "    peek.escape(window);\n", ''],
            'the peek card under the panel, the mouse kept still' => ['desk-overlay.js', 'if (left(dismissed)) {', 'if (dismissed?.key === key) {'],
            'the peek card under the panel' => ['floor-page.js', "        peek.dismiss();\n        panelFocus", '        panelFocus'],
        ] as $name => $plant) {
            [$steps, $member, $expected] = self::WALKS[$name];

            $this->assertNotSame($expected, $this->walked($steps, $member, '', $this->mutatedModules($plant)), "CONTROL ({$name}) did not bite");
        }

        $late = $this->walked(['nothing is heard for 45 s'], 'said', '', $this->mutatedModules(
            ['floor-page.js', 'paintDesks(lastFrame, desks.desks, paintAttention(lastFrame));', 'paintDesks(lastFrame, desks.desks, attentionNow(client, clock.now()));']))[0];

        $this->assertSame(['(1) ', '4 on this floor'], [substr($late[1][0], 0, 4), $late[1][2]], 'CONTROL (the header left behind by the tick) did not bite');
    }

    /** @return list<mixed> one member of the page after each step */
    private function walked(array $steps, string $member, string $suffix = '', ?string $dir = null): array
    {
        return array_slice(array_column($this->steps(['the page loads', ...$steps], "/floor/aimla{$suffix}", $dir), $member), 1);
    }
}
