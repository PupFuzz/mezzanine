<?php

namespace Tests\Feature\Floor;

use Tests\Feature\Support\DrivesAShippedClientModule;
use Tests\TestCase;

/**
 * **A desk is named at every zoom, and pointing at one shows its card** — `docs/design/FLOOR.md § 4.2`'s *name tags* and
 * *peek card*, with § 12's figures: `floor/desk-tags.js` and `floor/desk-overlay.js` through `desk-overlay-probe.mjs`.
 *
 * Each plant puts one defect in a copy of the shipped modules and names the case it breaks. ⚠ How a tag looks over the drawing
 * is `tools/design/floor-fixture.browser.mjs`'s page to show.
 */
class TheDesksAreReadableAtAnyZoomTest extends TestCase
{
    use DrivesAShippedClientModule;
    use PlantsBreakTheirOwnCase;

    /** The nameplate's 13 px reach 11 px at a zoom of 11 / 13; a 440 px desk is 150 px wide at 0.341. */
    private const MODES = [
        'at 0.84' => [[0.84, 440], 'full'], 'at 0.86' => [[0.86, 440], 'off'], 'at 1' => [[1, 440], 'off'],
        'a desk 151 px wide' => [[0.3432, 440], 'full'], 'a desk 149 px wide' => [[0.3386, 440], 'tight'],
    ];

    /** The card is 300 × 90 in a 1400 × 700 stage: the desk's box, and where the card stands. */
    private const PLACES = [
        'a desk on the left' => [['left' => 100, 'right' => 300, 'top' => 200], ['left' => 308, 'top' => 200]],
        'a desk on the right' => [['left' => 1100, 'right' => 1300, 'top' => 200], ['left' => 792, 'top' => 200]],
        'a desk at the foot' => [['left' => 100, 'right' => 300, 'top' => 680], ['left' => 308, 'top' => 602]],
        'a desk above the stage' => [['left' => 100, 'right' => 300, 'top' => -40], ['left' => 308, 'top' => 8]],
        'a desk as wide as the stage' => [['left' => 10, 'right' => 1390, 'top' => 200], ['left' => 1092, 'top' => 200]],
    ];

    /** Each walk's steps, and after each the name on the card and whether it stands beside that desk. */
    private const WALKS = [
        'closed, and repainted under the keyboard' => ['keyboard on one' => ['one', true], 'dismiss' => null, 'repaint, focus put back' => null],
        'the mouse on and off' => ['mouse on one' => ['one', true], 'mouse off one' => null],
        'the mouse from desk to desk' => ['mouse on one' => ['one', true], 'mouse on two' => ['two', true]],
        'a touch' => ['touch on one' => null],
        'a repaint under the mouse' => ['mouse on one' => ['one', true], 'repaint' => ['one', true]],
        'a repaint without the desk' => ['mouse on one' => ['one', true], 'one goes' => null],
        'the keyboard on and off' => ['keyboard on one' => ['one', true], 'keyboard off one' => null],
        'a repaint under the keyboard' => ['keyboard on one' => ['one', true], 'repaint, focus put back' => ['one', true]],
        'a press that focuses' => ['a press focuses one' => null],
        'the viewer moves the camera' => ['mouse on one' => ['one', true], 'the viewer moves the camera' => null, 'repaint' => null],
        'the camera follows the keyboard' => ['keyboard on one' => ['one', true], 'the camera follows the keyboard' => ['one', true]],
        'closed, and the mouse still there' => ['mouse on one' => ['one', true], 'dismiss' => null, 'mouse on one ' => null, 'mouse off one' => null, 'mouse on one  ' => ['one', true]],
    ];

    protected function moduleDir(): string
    {
        return $this->jsRoot().'/floor';
    }

    protected function probeScript(): string
    {
        return __DIR__.'/desk-overlay-probe.mjs';
    }

    public function test_every_tag_and_card_is_the_one_the_document_gives(): void
    {
        $this->assertSame([], $this->defects());
    }

    /** @return array<string, array{list<string>, string}> */
    public static function plants(): array
    {
        return [
            'the bound a pixel higher' => [['desk-tags.js', 'LEGIBLE_PX = 11', 'LEGIBLE_PX = 12'], 'at 0.86'],
            'the bound a pixel lower' => [['desk-tags.js', 'LEGIBLE_PX = 11', 'LEGIBLE_PX = 10'], 'at 0.84'],
            'the word kept on a narrow desk' => [['desk-tags.js', 'TIGHT_PX = 150', 'TIGHT_PX = 140'], 'a desk 149 px wide'],
            'the card off the stage' => [['desk-tags.js', 'top: within(desk.top, card.height, stage.height)', 'top: desk.top'], 'a desk at the foot'],
            'the card on the crowded side' => [['desk-tags.js', 'stage.width - desk.right >= desk.left', 'true'], 'a desk on the right'],
            'the tag over the furniture' => [['desk-layout.js', 'y: (plate.y + chip.y + chip.h) / 2', 'y: box.height - plate.y'], 'covers'],
            'the state read before whether the page holds the seat' => [['../desk/state-words.js', "    if (!confirmed) {\n        return GLANCE_UNCONFIRMED;\n    }\n\n", ''], 'tags'],
            'a tag left behind by its desk' => [['desk-overlay.js', '                    node.remove();', ''], 'left'],
            'the card left where it was' => [['desk-overlay.js', "            rows = new Map(read.map((row) => [row.key, row]));\n            show();", '            rows = new Map(read.map((row) => [row.key, row]));'], 'a repaint under the mouse'],
            'a repaint read as the keyboard leaving' => [['desk-overlay.js', '            painting = true;', ''], 'closed, and repainted under the keyboard'],
            'a card for a touch' => [['desk-overlay.js', "event.pointerType === 'mouse' && ", ''], 'a touch'],
            'a card for a press' => [['desk-overlay.js', " && event.target.matches(':focus-visible')", ''], 'a press that focuses'],
            'a closed card that comes back' => [['desk-overlay.js', 'key === dismissed?.key || ', ''], 'closed, and the mouse still there'],
        ];
    }

    /** @return array<string, string> what each case that is not as expected says instead */
    private function defects(?string $floorDir = null): array
    {
        $stage = ['width' => 1400, 'height' => 700];
        $card = ['width' => 300, 'height' => 90];
        $said = $this->probe([
            'modes' => array_map(static fn (array $case): array => $case[0], self::MODES),
            'places' => array_map(static fn (array $case): array => [$case[0], $stage, $card], self::PLACES),
            'seats' => [$this->seat('one'), $this->seat('two', ['render_state' => 'blocked']), $this->seat('gone')],
            'lost' => 'gone',
            'walks' => array_map(static fn (array $walk): array => array_map(trim(...), array_keys($walk)), self::WALKS),
        ], $floorDir);
        $expected = array_map(static fn (array $case): mixed => $case[1], self::MODES + self::PLACES)
            + array_map(array_values(...), self::WALKS)
            + [
                'covers' => true,
                'tags' => ['two' => ['two needs you', 'needs'], 'one' => ['one finished', 'other'], 'gone' => ["gone can't confirm", 'other']],
                'layer' => ['full', 'scale(0.5) translate(-30px, -10px)', '0.5'],
                'left' => ['one', 'gone'],
            ];
        $got = $said['modes'] + $said['places'] + $said['walks'] + array_intersect_key($said, ['covers' => 1, 'tags' => 1, 'layer' => 1, 'left' => 1]);

        return array_map(static fn (mixed $answer): string => (string) json_encode($answer, JSON_UNESCAPED_UNICODE),
            array_filter($got, static fn (mixed $answer, string $name): bool => $answer !== $expected[$name], ARRAY_FILTER_USE_BOTH));
    }

    /**
     * @param  array<string, mixed>  $members
     * @return array<string, mixed>
     */
    private function seat(string $id, array $members = []): array
    {
        $run = json_decode((string) file_get_contents(__DIR__.'/fixtures/fx-snapshot-4.json'), true)['runs']['slots'];
        $held = $run['http']['/api/fleet/snapshot'][0]['body']['installs'][0]['seats'][0];

        return $members + ['seat_id' => $id, 'render_state' => 'idle'] + $held;
    }
}
