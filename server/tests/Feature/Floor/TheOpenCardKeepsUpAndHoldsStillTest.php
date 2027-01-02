<?php

namespace Tests\Feature\Floor;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * **An agent's card left open** — `docs/design/FLOOR.md` § 4.3: its helpers are the agent's helpers now, and not those it had
 * as the card was opened; and a line of it that has not changed is left as it is by the 1 s repaint, so what a reader selected
 * stays selected. The page's own wiring over the served page, stepped through by `panel-keyboard-probe.mjs`.
 */
class TheOpenCardKeepsUpAndHoldsStillTest extends TestCase
{
    use RefreshDatabase;
    use StepsThroughTheFloorPage;

    private const OPEN = ['the page loads', 'the desk is opened from the drawing', 'the page repaints'];

    private const SELECT = [...self::OPEN, 'the reader selects a helper', 'the page repaints again'];

    public function test_the_helpers_are_the_ones_the_agent_has_now(): void
    {
        $this->assertSame([['draft the D1 event schema'], ['check the changelog', 'draft the D1 event schema'], []], $this->helpers());
    }

    /** Past eight the feed names the newest eight alone, and the one answer read at the open cannot name a later helper. */
    public function test_a_ninth_helper_leaves_the_newest_eight_and_a_note_that_says_so(): void
    {
        $this->assertSame([array_map(static fn (int $i): string => "helper {$i}", range(8, 1)), 'showing the first 8 helpers only'], $this->nine());
    }

    public function test_a_repaint_leaves_what_the_reader_selected(): void
    {
        $this->assertTrue($this->stillSelected());
    }

    /** The sheet draws a warning that carries a badge's id as a badge. */
    public function test_a_warning_in_a_badges_place_is_not_marked_as_one(): void
    {
        $badge = ['reports lost', ['badge' => 'lossy']];
        $warning = ['its reporter is switched off — the agent may still be working', []];

        $this->assertSame([[$badge], [$warning, $badge]], $this->flags());
    }

    /** ⛔ THE CONTROLS — each plants one defect in the shipped modules and watches its card change. */
    public function test_each_check_goes_red_against_the_defect_it_exists_to_catch(): void
    {
        $this->assertNotSame($this->helpers(), $this->helpers($this->mutatedModules(
            ['../drilldown/drilldown-model.js', 'subagents.length === open', 'false'])), 'CONTROL (the list as of the open) did not bite');
        $this->assertSame([['draft the D1 event schema'], ''], $this->nine($this->mutatedModules(
            ['../drilldown/drilldown-model.js', 'subagents.some(({ call_id: id }) => !read.has(id))', 'false'])), 'CONTROL (the list as of the open, past eight) did not bite');
        $this->assertFalse($this->stillSelected($this->mutatedModules(
            ['../wire/page-element.js', "const item = held[i] ?? doc.createElement('li');", "held[i]?.remove();\n        const item = doc.createElement('li');"],
            ['../wire/page-element.js', 'if (i >= held.length) {', 'if (true) {'])), 'CONTROL (a list made again on every paint) did not bite');
        $this->assertFalse($this->stillSelected($this->mutatedModules(
            ['../wire/page-element.js', "if (node.textContent !== (text ?? '')) {", 'if (true) {'])), 'CONTROL (a line written on every paint) did not bite');
        $this->assertNotSame($this->flags(), $this->flags($this->mutatedModules(
            ['../drilldown/main.js', 'delete dataset[key];', ''])), 'CONTROL (a data attribute left behind) did not bite');
    }

    /** @return list<list<string>> the labels of the helpers on the open card: as opened, with one more, and with none */
    private function helpers(?string $dir = null): array
    {
        $seen = $this->steps([...self::OPEN, 'a helper is dispatched', 'every helper finishes'], dir: $dir, answers: [self::DETAIL => $this->detail()]);

        return array_map(static fn (array $step): array => array_map(
            static fn (string $line): string => explode(' · ', $line)[0], $step['helpers']), array_slice($seen, 2));
    }

    /** @return array{list<string>, string} the labels on a card opened with one helper once eight more are at work, and the note over them */
    private function nine(?string $dir = null): array
    {
        $card = last($this->steps([...self::OPEN, 'eight more helpers are dispatched'], dir: $dir, answers: [self::DETAIL => $this->detail()]));

        return [array_map(static fn (string $line): string => explode(' · ', $line)[0], $card['helpers']), $card['helpers_note']];
    }

    private function stillSelected(?string $dir = null): ?bool
    {
        return last($this->steps(self::SELECT, dir: $dir, answers: [self::DETAIL => $this->detail()]))['selected'];
    }

    /** @return list<list<array{string, array<string, string>}>> the card's warnings, as opened and once the reporter is switched off */
    private function flags(?string $dir = null): array
    {
        return array_slice(array_column($this->steps([...self::OPEN, "the agent's reporter is switched off"], dir: $dir), 'flags'), 2);
    }

    /** @return array<string, mixed> the detail answer as the card is opened: the one helper the agent has then */
    private function detail(): array
    {
        $seat = collect($this->snapshotHttp()['/api/fleet/snapshot']['installs'][0]['seats'])->firstWhere('seat_id', self::SEAT);

        return ['server_time' => '2026-08-23T14:23:14.400Z', 'detail' => ['counters' => [], 'open_calls' => array_map(
            static fn (array $helper): array => $helper + ['is_dispatch' => 1, 'opened_at' => $helper['started_at']], $seat['subagents'])]] + $seat;
    }
}
