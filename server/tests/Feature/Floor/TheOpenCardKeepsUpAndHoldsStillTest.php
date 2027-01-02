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

    private const TWELVE = ['the page loads', 'the agent has twelve helpers', 'the desk is opened from the drawing', 'the page repaints'];

    /** A card over twelve helpers: two steps that change none of them, two that do, and a last that does not. */
    private const CHANGES = [...self::TWELVE, 'the newest helper falls idle', 'the page repaints again',
        'the two oldest helpers finish', 'the oldest helper finishes as another is dispatched', 'the page repaints'];

    private const UNANSWERED = [...self::TWELVE, 'the detail stops answering', 'the two oldest helpers finish', 'the page repaints again'];

    private const RELOADED = [...self::TWELVE, 'two helpers finish as the server deploys', 'the page repaints again'];

    private const SELECT = [...self::OPEN, 'the reader selects a helper', 'the page repaints again'];

    public function test_the_helpers_are_the_ones_the_agent_has_now(): void
    {
        $this->assertSame([['draft the D1 event schema'], ['check the changelog', 'draft the D1 event schema'], []], $this->helpers());
    }

    /** Past eight the feed names the newest eight alone, so the card asks for the detail again and lists every helper it names. */
    public function test_past_eight_the_card_lists_the_helpers_at_work_now(): void
    {
        $this->assertSame([
            [self::named(12, 1), ''],
            [self::named(12, 3), ''],
            [self::named(13, 3), ''],
            [self::named(12, 3), ''],
            [self::named(11, 3), ''],
            [self::named(10, 3), ''],
        ], $this->lists([...self::TWELVE, 'the two oldest helpers finish', 'a thirteenth helper is dispatched',
            'the newest helper finishes', 'the newest helper finishes', 'the newest helper finishes']));
        $this->assertSame([[...self::named(8, 1), 'draft the D1 event schema'], ''],
            last($this->lists([...self::OPEN, 'eight more helpers are dispatched'])));
    }

    public function test_the_detail_is_asked_for_once_a_change_of_the_helpers_and_never_otherwise(): void
    {
        $this->assertSame([1, 1, 1, 2, 3, 3], $this->reads(self::CHANGES));
        $this->assertSame([1, 1, 1], $this->reads([...self::OPEN, 'a helper is dispatched', 'every helper finishes']), 'eight or fewer asked for the detail');
    }

    /** Until that answer comes, and where it fails, the newest eight stand under a note that says they are not all. */
    public function test_without_a_newer_answer_the_card_lists_the_newest_eight_and_says_so(): void
    {
        $eight = [self::named(12, 5), 'showing the 8 newest helpers only'];

        $this->assertSame([$eight, $eight, [self::named(12, 3), '']], array_slice($this->lists([...self::TWELVE,
            'the next detail answer is held', 'the two oldest helpers finish', 'the page repaints', 'the held answer comes']), -3));
        $this->assertSame([$eight, $eight], array_slice($this->lists(self::UNANSWERED), -2));
        $this->assertSame([1, 1, 2, 2], $this->reads(self::UNANSWERED), 'a detail that did not answer was asked for again with nothing changed');
    }

    /** FLOOR.md § 2.2: inside a reload's grace the page asks the server for nothing of its own accord. */
    public function test_nothing_is_asked_while_the_server_deploys(): void
    {
        $this->assertSame([1, 1, 1], $this->reads(self::RELOADED));
        $this->assertSame([self::named(12, 5), 'showing the 8 newest helpers only'], last($this->lists(self::RELOADED)));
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
            ['../drilldown/drilldown-model.js', 'namesEveryHelper(seat) || helpersMoved', 'helpersMoved'])), 'CONTROL (the list as of the open) did not bite');
        $past = [...self::TWELVE, 'the two oldest helpers finish'];
        $this->assertSame([self::named(12, 1), ''], last($this->lists($past, $this->mutatedModules(
            ['../drilldown/drilldown-panel.js', 'helpers_moved: this.#helpersMoved(held),', ''],
            ['../drilldown/drilldown-panel.js', '        this.#followHelpers();', '']))), 'CONTROL (the list as of the open, past eight) did not bite');
        $this->assertSame([1, 1, 1, 2, 2, 2], $this->reads(self::CHANGES, $this->mutatedModules(
            ['../drilldown/drilldown-model.js', 'return [seat.subagents_open, ...(seat.subagents ?? []).map(({ call_id: id }) => id).sort()].join(\' \');', 'return String(seat.subagents_open);'])),
            'CONTROL (the helpers counted and not told apart) did not bite');
        $this->assertNotSame([1, 1, 1, 2, 3, 3], $this->reads(self::CHANGES, $this->mutatedModules(
            ['../drilldown/drilldown-model.js', '.map(({ call_id: id }) => id).sort()', '.map((helper) => JSON.stringify(helper))'])),
            'CONTROL (a helper that falls idle taken for a change of them) did not bite');
        $this->assertGreaterThan(2, last($this->reads(self::UNANSWERED, $this->mutatedModules(
            ['../drilldown/drilldown-panel.js', 'over === this.#askedOver || ', '']))), 'CONTROL (a request on every repaint) did not bite');
        $this->assertGreaterThan(1, last($this->reads(self::RELOADED, $this->mutatedModules(
            ['../drilldown/drilldown-panel.js', " || this.#client.feed.mode === 'grace'", '']))), 'CONTROL (a request inside the reload grace) did not bite');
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

    /** @return list<array{list<string>, string}> after each step since the card was opened, its helpers' labels and the note over them */
    private function lists(array $steps, ?string $dir = null): array
    {
        return array_map(static fn (array $step): array => [
            array_map(static fn (string $line): string => explode(' · ', $line)[0], $step['helpers']), $step['helpers_note'],
        ], $this->card($steps, $dir));
    }

    /** @return list<int> after each step since the card was opened, how often its detail had been asked for */
    private function reads(array $steps, ?string $dir = null): array
    {
        return array_column($this->card($steps, $dir), 'detail_reads');
    }

    /** @return list<array<string, mixed>> the steps after the one that opened the card */
    private function card(array $steps, ?string $dir = null): array
    {
        return array_slice(array_filter($this->steps($steps, dir: $dir, answers: [self::DETAIL => $this->detail()]),
            static fn (array $step): bool => $step['open']), 1);
    }

    /** @return list<string> the labels of the helpers numbered `$from` down to `$to` */
    private static function named(int $from, int $to): array
    {
        return array_map(static fn (int $i): string => "helper {$i}", range($from, $to));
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
