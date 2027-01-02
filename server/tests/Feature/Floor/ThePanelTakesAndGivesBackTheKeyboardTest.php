<?php

namespace Tests\Feature\Floor;

use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * **The keyboard, the drill-down and the Desks list** — `docs/design/FLOOR.md` § 4.3: opening the panel from a desk moves
 * focus into it, Escape closes it, closing hands focus back to where it was opened, and no repaint takes focus or drops
 * it; and § 4.5: a repaint keeps focus on a row of the list. The page's own wiring (`floor/floor-page.js`, which both
 * floor routes run) started over the served page by `panel-keyboard-probe.mjs`.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: evidence of either renderer's own desks, or that a browser answers the module's selectors as
 * the probe's stand-in document does.
 */
class ThePanelTakesAndGivesBackTheKeyboardTest extends TestCase
{
    use RefreshDatabase;
    use StepsThroughTheFloorPage;

    private const DESK = 'desk:'.self::SEAT;

    private const ROW = 'row:'.self::SEAT;

    public function test_opening_a_desk_moves_focus_into_the_panel_and_escape_gives_it_back(): void
    {
        $this->assertSame([
            'the page loads' => ['body', false],
            'the desk is opened from the drawing' => ['floor-panel', true],
            'the page repaints' => ['floor-panel', true],
            'Escape is pressed' => [self::DESK, false],
        ], $this->focus(['the page loads', 'the desk is opened from the drawing', 'the page repaints', 'Escape is pressed']));
    }

    public function test_a_close_gives_focus_back_to_the_desk_and_a_repaint_leaves_it_there(): void
    {
        $this->assertSame([self::DESK, false], $this->last(['the desk is opened from the drawing', 'Close is pressed']));
        $this->assertSame(['desk:'.self::OTHER, false],
            $this->last(['the desk is opened from the drawing', 'another desk is opened from the drawing', 'Close is pressed']));
    }

    /** A desk opened from the list goes back to its row; one then opened from the drawing goes back to the drawing. */
    #[DataProvider('routes')]
    public function test_a_close_gives_focus_back_to_the_row_the_desk_was_opened_from(string $suffix): void
    {
        $this->assertSame([self::ROW, false], $this->last(['the desk is opened from the list', 'Close is pressed', 'the page repaints'], suffix: $suffix));
        $this->assertSame(['desk:'.self::OTHER, false],
            $this->last(['the desk is opened from the list', 'another desk is opened from the drawing', 'Close is pressed'], suffix: $suffix));
        $this->assertSame([self::DESK, false],
            $this->last(['the desk is opened from the list', 'Escape is pressed', 'the desk is opened from the drawing', 'Close is pressed'], suffix: $suffix));
    }

    /**
     * A card in the roster brings its desk out from behind the panel, takes the keyboard back on a close, and the drawing is
     * whole again; a desk opened anywhere else moves no camera.
     */
    #[DataProvider('routes')]
    public function test_a_roster_card_brings_its_desk_into_view_and_takes_the_keyboard_back(string $suffix): void
    {
        $walk = fn (string $opened, ?string $dir = null): array => array_map(
            static fn (array $step): array => [$step['focus'], $step['moves']],
            array_slice($this->steps(['the page loads', $opened, 'the page repaints', 'Escape is pressed'], "/floor/aimla{$suffix}", $dir), 1),
        );
        $from = static fn (string $place, array $moves): array => [['floor-panel', $moves], ['floor-panel', []], [$place, ['uncover']]];
        $brought = $from('card:'.self::SEAT, [[self::SEAT, ['right' => 476]]]);

        $this->assertSame($brought, $walk('the desk is opened from the roster'));
        $this->assertSame($from(self::ROW, []), $walk('the desk is opened from the list'));
        $this->assertSame($from(self::DESK, []), $walk('the desk is opened from the drawing'));

        foreach ([['roster-paint.js', 'open(seatId, link);', 'open(seatId, null);'], ['floor-page.js', '        bringing = seatId;', '']] as $plant) {
            $this->assertNotSame($brought, $walk('the desk is opened from the roster', $this->mutatedModules($plant)), "CONTROL ({$plant[1]}) did not bite");
        }
    }

    /** On a phone the page goes back to the drawing first, and the desk to what the card leaves of it: 338 of its 464 px, upright, and all of it under a short card. */
    #[DataProvider('routes')]
    public function test_a_roster_card_on_a_phone_brings_its_desk_out_from_behind_the_card(string $suffix): void
    {
        $moves = fn (string $window, ?string $dir = null): array => $this->steps(
            ['the page loads', $window, 'the desk is opened from the roster'], "/floor/aimla{$suffix}", $dir)[2]['moves'];
        $brought = [
            "the window is a phone's" => ['the drawing', [self::SEAT, ['bottom' => 126]]],
            "the window is a phone's, its card a short one" => ['the drawing', [self::SEAT, ['bottom' => 0]]],
            "the window is a phone's on its side" => ['the drawing', [self::SEAT, ['right' => 456]]],
        ];

        foreach ($brought as $window => $asked) {
            $this->assertSame($asked, $moves($window), $window);
        }

        foreach ([
            "the window is a phone's" => ["shared.dataset.stacked === 'true' || ", ''],
            "the window is a phone's, its card a short one" => ['Math.max(0, room.bottom - card.top)', 'room.bottom - card.top'],
            "the window is a phone's on its side" => [' || top < 0 || bottom > window.innerHeight', ''],
        ] as $window => $plant) {
            $this->assertNotSame($brought[$window], $moves($window, $this->mutatedModules(['floor-page.js', ...$plant])), "CONTROL ({$plant[0]}) did not bite");
        }
    }

    /** A page that draws no floor (the 3-D page in a browser with no WebGL 2, § 4.4) has no desk to bring out, so a roster card opens the panel and moves nothing. */
    public function test_a_roster_card_moves_nothing_where_no_floor_is_drawn(): void
    {
        $moves = fn (?string $dir = null): array => $this->steps(
            ['the page loads', 'the page can draw no 3-D floor', 'the desk is opened from the roster'], '/floor/aimla/3d', $dir)[2]['moves'];

        $this->assertSame([], $moves());
        $this->assertNotSame([], $moves($this->mutatedModules(['floor-page.js', "if (root.dataset.webgl !== 'none') {", 'if (true) {'])), 'CONTROL: the unguarded page moved nothing either');
    }

    /** The list is below the drawing, out of the window by then: a close to a row brings it into view, one to a desk moves nothing. */
    #[DataProvider('routes')]
    public function test_a_close_scrolls_to_a_row_and_never_to_a_drawn_desk(string $suffix): void
    {
        $this->assertSame([[self::ROW, true], [self::DESK, false]], $this->closes($suffix));

        foreach (['true', 'false'] as $always) {
            $planted = $this->mutatedModules(['../drilldown/panel-focus.js', 'preventScroll: place !== pressed', "preventScroll: {$always}"]);
            $this->assertNotSame([[self::ROW, true], [self::DESK, false]], $this->closes($suffix, $planted), "CONTROL (preventScroll always {$always}) did not bite");
        }
    }

    /** @return list<array{string, bool}> where a close goes and whether it scrolls there, opened from the list and from the drawing */
    private function closes(string $suffix, ?string $dir = null): array
    {
        return array_map(function (string $opened) use ($suffix, $dir): array {
            $seen = $this->steps(['the page loads', $opened, 'Escape is pressed'], "/floor/aimla{$suffix}", $dir);

            return [end($seen)['focus'], end($seen)['scrolled']];
        }, ['the desk is opened from the list', 'the desk is opened from the drawing']);
    }

    /** The reader stays on a row while its own lines change, others come and go, and the list is put in another order. */
    #[DataProvider('routes')]
    public function test_a_repaint_leaves_the_reader_on_the_row_and_the_list_true(string $suffix): void
    {
        $seen = array_column($this->steps(['the page loads', "the reader goes to the desk's row", 'the page repaints', "the desk's card ends",
            'another agent is retired', 'an agent arrives', 'the rows are turned round', 'the page repaints again'], "/floor/aimla{$suffix}"), null, 'step');

        $this->assertSame(['body', ...array_fill(0, 7, self::ROW)], array_column($seen, 'focus'));

        $rows = array_map(static fn (array $step): array => array_combine(array_map(basename(...), array_column($step['rows'], 1)), array_column($step['rows'], 2)), $seen);
        $here = array_keys($rows['the page loads']);
        $left = array_values(array_diff($here, [self::OTHER]));

        $this->assertSame([self::SEAT, self::OTHER], array_slice($here, 0, 2));
        $this->assertStringContainsString('ingest endpoint', implode("\n", $rows['the page loads'][self::SEAT]));
        $this->assertStringNotContainsString('ingest endpoint', implode("\n", $rows["the desk's card ends"][self::SEAT]));
        $this->assertStringContainsString('ingest endpoint', implode("\n", $rows["the desk's card ends"][self::OTHER]));
        $this->assertSame($left, array_keys($rows['another agent is retired']));
        $this->assertSame([...$left, self::ARRIVAL], array_keys($rows['an agent arrives']));
        $this->assertSame([self::ARRIVAL, ...array_reverse($left)], array_keys($rows['the rows are turned round']));
        $this->assertSame([...$left, self::ARRIVAL], array_keys($rows['the page repaints again']));

        foreach ($seen['the page repaints again']['rows'] as [$name, $href]) {
            $this->assertStringStartsWith(basename($href), $name);
            $this->assertStringStartsWith("/floor/aimla{$suffix}/", $href);
        }
    }

    /** @return array<string, array{0: string}> */
    public static function routes(): array
    {
        return ['the 2-D page' => [''], 'the 3-D page' => ['/3d']];
    }

    /** With no desk to go back to, focus stays on the drawing the desk stood in. */
    public function test_a_desk_that_is_gone_leaves_focus_beside_where_it_was(): void
    {
        $this->assertSame(['floor-drawing', false], $this->last(['the desk is opened from the drawing', 'the desk goes', 'Close is pressed']));
    }

    /** A panel the address opened takes no focus, and one closed from inside goes to that address's desk. */
    public function test_a_page_loaded_on_a_desks_address_is_not_moved_and_closes_to_that_desk(): void
    {
        $this->assertSame([
            'the page loads' => ['body', true],
            'the page repaints' => ['body', true],
            'Close is pressed' => [self::DESK, false],
        ], $this->focus(['the page loads', 'the page repaints', 'Close is pressed'], '/floor/aimla/'.self::SEAT));
    }

    public function test_a_repaint_leaves_the_reader_and_the_message_where_they_are(): void
    {
        $seen = $this->steps(['the page loads', 'the desk is opened from the drawing', 'a message is being typed', 'the page repaints']);

        $this->assertSame(['compose-text', true, 'half a sen', false], array_slice(array_values(end($seen)), 1, 4));

        // The floor stays usable under the panel: a reader who went back to it is not pulled in again.
        $this->assertSame(['desk:'.self::OTHER, true],
            $this->last(['the desk is opened from the drawing', 'the reader goes to another desk', 'the page repaints']));
    }

    /** The agent's card ends under a message being typed: message and focus stay; an empty box goes, its focus to the panel. */
    public function test_a_half_written_message_outlives_the_card_it_was_for(): void
    {
        $typing = $this->steps(['the page loads', 'the desk is opened from the drawing', 'a message is being typed', "the desk's card ends"]);
        $this->assertSame(['compose-text', true, 'half a sen', true], array_slice(array_values(end($typing)), 1, 4));

        $empty = $this->steps(['the page loads', 'the desk is opened from the drawing', 'the reader goes to the message box', "the desk's card ends"]);
        $this->assertSame(['floor-panel', true, '', true], array_slice(array_values(end($empty)), 1, 4));
    }

    /** The page's one message box, over two desks in turn. */
    public function test_a_message_stays_on_the_desk_it_was_typed_on(): void
    {
        $seen = $this->steps(['the page loads', 'the desk is opened from the drawing', 'a message is being typed',
            'another desk is opened from the drawing', 'the page repaints', 'the desk is opened from the drawing', 'the page repaints']);

        $this->assertSame(['half a sen', '', 'half a sen'], [$seen[2]['text'], $seen[4]['text'], $seen[6]['text']]);
    }

    public function test_a_control_a_repaint_withdraws_hands_its_focus_to_the_panel(): void
    {
        $this->assertSame(['floor-panel', true], $this->last(['the desk is opened from the drawing',
            'the reader goes to Older activity', 'Older activity is pressed on the last page']));
        // *Post*, disabled while its post is out.
        $this->assertSame(['floor-panel', true], $this->last(['the desk is opened from the drawing', 'a message is being typed', 'Post is pressed and the answer is out']));
    }

    /** Escape is the page's wherever the reader is, and nobody's here in the cab or in an input method's composition. */
    public function test_escape_closes_the_panel_and_nothing_it_is_not_for(): void
    {
        $open = ['the page loads', 'the desk is opened from the drawing', 'a message is being typed'];

        $this->assertSame(['compose-text', true], $this->last([...$open, 'Escape is pressed in the cab']));
        $this->assertSame(['compose-text', true], $this->last([...$open, 'Escape is pressed in a composition']));
        $this->assertSame(['desk:'.self::OTHER, false], $this->last([...$open, 'the reader goes to another desk', 'Escape is pressed']));
    }

    /** ⛔ THE CONTROLS — each plants one defect in the shipped wiring and watches its check red. */
    public function test_each_check_goes_red_against_the_defect_it_exists_to_catch(): void
    {
        $module = '../drilldown/panel-focus.js';
        $typing = ['the desk is opened from the drawing', 'a message is being typed'];

        foreach ([
            'a panel that never takes focus' => [['floor-page.js', "        panelFocus.opening(seatId, link);\n", ''],
                ['the desk is opened from the drawing'], ['floor-panel', true]],
            'a repaint that takes focus' => [[$module, "            this.#entering = null;\n", ''],
                [...$typing, 'the page repaints'], ['compose-text', true]],
            'a close that hands nothing back' => [[$module, '        if (held) {', '        if (false) {'],
                ['the desk is opened from the drawing', 'Escape is pressed'], [self::DESK, false]],
            'a repaint that drops a withdrawn control\'s focus' => [['../wire/page-element.js', "if (!on.isConnected || on.disabled || on.closest('[hidden]') !== null) {", 'if (false) {'],
                ['the desk is opened from the drawing', 'the reader goes to Older activity', 'Older activity is pressed on the last page'], ['floor-panel', true]],
            'a press on Post that leaves the keyboard on the disabled button' => [['../wire/page-element.js', ' || on.disabled', ''],
                [...$typing, 'Post is pressed and the answer is out'], ['floor-panel', true]],
            'a refusal that hides the box being typed in' => [['../drilldown/main.js', " && text.value.trim() === ''", ''],
                [...$typing, "the desk's card ends"], ['compose-text', true]],
            'a refusal that disables the box being typed in' => [['../drilldown/main.js', 'text.readOnly = !view.enabled;', 'text.disabled = !view.enabled;'],
                [...$typing, "the desk's card ends"], ['compose-text', true]],
            'a list that puts new rows in on every paint' => [['floor-page.js', 'deskRows.get(key) ?? deskRow(', 'deskRow('],
                ["the reader goes to the desk's row", 'the page repaints'], [self::ROW, false]],
            'an ordering that moves the row the reader is on' => [['../wire/arrange.js', 'child !== focused && ', ''],
                ["the reader goes to the desk's row", 'the rows are turned round'], [self::ROW, false]],
            'a close that forgets the row' => [['floor-page.js', 'openDesk(seatId, row.link);', 'openDesk(seatId);'],
                ['the desk is opened from the list', 'Close is pressed'], [self::ROW, false]],
            'an Escape that closes the panel under the cab' => [[$module, ' && !cab.open', ''],
                [...$typing, 'Escape is pressed in the cab'], ['compose-text', true]],
        ] as $name => [$plant, $steps, $right]) {
            $this->assertSame($right, $this->last($steps), "{$name}: the shipped wiring");
            $this->assertNotSame($right, $this->last($steps, $this->mutatedModules($plant)), "CONTROL ({$name}) did not bite");
        }
    }

    /** @return array<string, array{string, bool}> each step's focus, and whether the panel is open */
    private function focus(array $steps, string $path = '/floor/aimla', ?string $dir = null): array
    {
        return array_map(fn (array $s): array => [$s['focus'], $s['open']], array_column($this->steps($steps, $path, $dir), null, 'step'));
    }

    /** @return array{string, bool} */
    private function last(array $steps, ?string $dir = null, string $suffix = ''): array
    {
        $seen = $this->focus(array_values(array_unique(['the page loads', ...$steps])), "/floor/aimla{$suffix}", $dir);

        return end($seen);
    }
}
