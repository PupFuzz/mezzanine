<?php

namespace Tests\Feature\Desk;

use Tests\TestCase;

/**
 * The thought bubble over the members it reads — `docs/design/FLOOR.md § 5.1`'s bubble rules and
 * tables (the headline, the step's words and prefix, the helpers, the foot), and § 5.6's null renders.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ EVERY EXPECTED STRING HERE IS EITHER D3's OWN, VERBATIM, OR A VALUE OFF THE WIRE. A string
 * invented by this test would assert that the client agrees with the test rather than with the
 * document.
 *
 * ⛔ THE ABSENCES ARE THE SUBJECT, NOT THE EDGE CASE. § 5.1 rule 2 and § 5.6's `task` row both
 * say the same thing in different words — a bubble with nothing to headline is no bubble, never an
 * empty one and never a placeholder — and AT-D3-14's desk half asserts it as a GREEN on `nulls-a`,
 * whose desk **draws a character**, so that absence is the members' and not the empty chair's. What runs here is the MODEL's half of it, which is the half
 * that decides; the drawn half is Appendix B row 14's scene and painter, gated by AT-D3-20
 * (`Tests\Feature\Floor\SeatFurnitureNeverOverlapsTest`).
 */
class DeskDrawsTheThoughtBubbleTest extends TestCase
{
    use DrivesTheDeskClient;

    /**
     * The module's wiring — that it is there, that every relative import in it resolves, and
     * that it reaches for the SHARED copy of each thing it shares rather than growing its own.
     *
     * ⚠ THE BUBBLE IS DRAWN BY ROW 14's LAYER, NOT BY THIS MODULE. `floor/scene.js` lays it out
     * through `bubbleLayout()` and `floor/painter.js` draws it, so the bubble's drawn contract is
     * AT-D3-20's (`SeatFurnitureNeverOverlapsTest`) and the painter's elements are
     * `FloorPageWiringTest`'s. What this asserts is that the module is internally coherent, and
     * `FloorPageWiringTest`'s import resolution that it loads.
     */
    public function test_the_module_is_wired_to_the_shared_copies_it_shares(): void
    {
        $dir = $this->moduleDir();

        $this->assertFileExists($dir.'/task-bubble.js');

        $found = $this->assertEveryRelativeImportResolves($dir);

        $this->assertGreaterThan(0, $found, 'no relative import was found — the check measured nothing');

        $module = (string) file_get_contents($dir.'/task-bubble.js');

        // ONE implementation of the `task` member's rules. `DrillDownModuleWiringTest` sweeps the
        // whole shipped tree for a second one; this asserts the desk is reading the first.
        $this->assertStringContainsString("from '../wire/task.js'", $module,
            'the bubble no longer reads the shared `task` decision — if it grew its own, that '
            .'copy is free to disagree with the panel about the same seat');

        // § 5.4's membership test comes from the ONE published member set
        // (`lobby/render-state.js`: "every surface in this client that needs the members imports
        // this array; none of them writes a second one").
        $this->assertStringContainsString("from '../lobby/render-state.js'", $module,
            'the bubble no longer imports the published `render_state` member set — a second copy '
            .'of it is how the unrecognised case gets lost again');
    }

    /**
     * Every row of § 5.1's headline table and every way the lines under it are said, over the members each reads. `want`
     * is the bubble's lines, top first, or `null` for no bubble.
     *
     * @return array<string, array{seat: array<string, mixed>, want: list<string>|null}>
     */
    private function rows(): array
    {
        $step = fn (array $s): array => ['step' => array_merge(['tool_name' => 'Bash', 'purpose' => null, 'file' => null,
            'open' => true, 'turn_open' => true, 'asked' => false], $s)];
        $task = fn (string $source, string $title, ?string $ref = null, bool $degraded = false): array => ['task' => [
            'title' => $title, 'source' => $source, 'ref' => $ref, 'as_of' => null, 'degraded' => $degraded]];
        $helpers = fn (int $open, ?string ...$titles): array => ['subagents_open' => $open,
            'subagents' => array_map(fn (?string $t): array => ['title' => $t], $titles)];
        $card = $task('board_card', 'Export the weekly report', 'card#4821');
        $headline = 'card#4821 — Export the weekly report';
        $raw = $task('telemetry', self::COMMAND);
        $none = ['task' => null];
        $finished = ['open' => false, 'turn_open' => false];

        return array_map(fn (array $r): array => ['seat' => $r[0], 'want' => $r[1]], [
            // The headline, first row that has a value — each beside every later row's members, so an order swapped shows.
            'the board card' => [$card + $step(['purpose' => 'Run the export tests']) + $helpers(1, 'draft the column map'),
                [$headline, 'Now: Run the export tests', 'Helper: draft the column map']],
            'the to-do' => [$task('todo', 'Measuring an export') + $step(['purpose' => 'Run the export tests']), ['Measuring an export', 'Now: Run the export tests']],
            'the purpose, over a raw task and the helpers' => [$raw + $step(['purpose' => 'Run the export tests']) + $helpers(1, 'draft the column map'),
                ['Run the export tests', 'Helper: draft the column map']],
            'the phrase' => [$raw + $step([]), ['Running a command']],
            'the helpers alone' => [$none + ['step' => null] + $helpers(2, 'draft the column map', 'review the export query'),
                ['2 helpers: draft the column map · review the export query']],
            'a raw task and nothing else' => [$raw + ['step' => null], null],
            'a tier this client does not know' => [$task('branch', 'feature/export') + ['step' => null], null],
            'a card with no title' => [array_replace_recursive($card, ['task' => ['title' => null]]) + $step([]), ['Running a command']],

            // The step: its phrase, and the purposes that are not words.
            'a file named' => [$none + $step(['tool_name' => 'Edit', 'file' => 'ReportExport.php']), ['Editing ReportExport.php']],
            'a file name a replacement would read as a pattern' => [$none + $step(['tool_name' => 'Read', 'file' => "a\$&b\$'.php"]), ["Reading a\$&b\$'.php"]],
            'no file named' => [$none + $step(['tool_name' => 'Edit']), ['Editing a file']],
            'an mcp tool' => [$none + $step(['tool_name' => 'mcp__board__list']), ['Using a tool']],
            'a tool named as an object\'s own method' => [$none + $step(['tool_name' => 'constructor']), ['Using a tool']],
            'a redacted purpose' => [$none + $step(['purpose' => 'Run the auth ‹redacted›']), ['Running a command']],
            'a blank purpose' => [$none + $step(['purpose' => " \n\t"]), ['Running a command']],

            // The prefix, in both places.
            'between commands' => [$card + $step(['purpose' => 'Run the export tests', 'open' => false]), [$headline, 'Now: Run the export tests']],
            'finished, under a card' => [$card + $step(['purpose' => 'Run the export tests'] + $finished), [$headline, 'Last: Run the export tests']],
            'finished, the headline' => [$none + $step(['tool_name' => 'Edit', 'file' => 'ReportExport.php'] + $finished), ['Last: Editing ReportExport.php']],
            'asked, under a card' => [$card + $step(['purpose' => 'Restart the workers', 'asked' => true]), [$headline, 'Asking: Restart the workers']],
            'asked, the headline' => [$none + $step(['purpose' => 'Restart the workers', 'asked' => true]), ['Asking: Restart the workers']],
            'asked, with a phrase' => [$none + $step(['tool_name' => 'AskUserQuestion', 'asked' => true]), ['Asking a question']],
            'blocked, the request naming no call' => [['render_state' => 'blocked'] + $none + $step(['purpose' => 'Count the rows']), ['Count the rows']],
            'a resumed session\'s running command' => [$none + ['open_turn' => false, 'open_calls' => 0] + $step(['purpose' => 'Run the export tests']), ['Run the export tests']],

            // The helpers' line and the foot.
            'one helper with no title' => [$card + $helpers(1, null), [$headline, '1 helper']],
            'titles missing, and more open than listed' => [$card + $helpers(9, 'draft the column map', null), [$headline, '9 helpers: draft the column map']],
            'several helpers, no titles' => [$card + $helpers(3, null, null, null), [$headline, '3 helpers']],
            'the project' => [$card + ['session' => ['project_label' => 'reports']], [$headline, 'in reports']],
            'the project alone' => [$none + ['session' => ['project_label' => 'reports']], null],
            'a dropped title, over the project' => [$task('todo', 'Measuring an export', null, true) + ['session' => ['project_label' => 'reports']],
                ['Measuring an export', 'stale title dropped']],
            'everything at once' => [$card + $step(['purpose' => 'Run the export tests']) + $helpers(2, 'draft the column map', 'review the export query')
                + ['session' => ['project_label' => 'reports']],
                [$headline, 'Now: Run the export tests', '2 helpers: draft the column map · review the export query', 'in reports']],

            // The step is the member's, never the open call's.
            'an open call and no step' => [$none + ['step' => null, 'action' => ['tool_name' => 'Bash', 'descriptor' => self::COMMAND]], null],
        ]);
    }

    /** A raw command, on every row's `action` as well as on the telemetry-sourced task. */
    private const COMMAND = 'Bash: cd ~/app && composer test -- --filter Export';

    /** @return array<string, list<string>|null> each row's lines, as drawn by the modules in `$dir` */
    private function drawn(?string $dir = null): array
    {
        $rows = $this->rows();
        $seats = array_map(fn (array $row): array => $this->seatBody($row['seat'] + [
            'action' => ['tool_name' => 'Bash', 'descriptor' => self::COMMAND, 'agent_scope' => 'subagent'],
        ]), $rows);
        $bubbles = $this->probe(['seats' => array_values($seats)], $dir)['bubbles'];

        return array_combine(array_keys($rows), array_map(fn (?array $b): ?array => $b === null ? null
            : array_values(array_filter([$b['text'], $b['step'], $b['helpers'], $b['foot']], fn (?string $l): bool => $l !== null)), $bubbles));
    }

    public function test_the_bubble_draws_each_row_of_the_documents_tables(): void
    {
        $this->assertSame(array_map(fn (array $row): ?array => $row['want'], $this->rows()), $this->drawn());
    }

    public function test_no_line_carries_the_raw_command_and_the_bubble_carries_no_source_and_no_link(): void
    {
        $drawn = array_filter($this->drawn());

        $this->assertNotSame([], $drawn);

        foreach ($drawn as $row => $lines) {
            $this->assertStringNotContainsString(self::COMMAND, implode("\n", $lines), "«{$row}» draws the raw command");
        }

        $bubble = $this->probe(['seat' => $this->seatBody()])['bubble'];

        // § 5.2 puts the reference on the drill-down as plain text; a member that is not there cannot be drawn as a link.
        $this->assertSame(['text', 'truncated', 'step', 'helpers', 'foot'], array_keys($bubble));
        $this->assertSame('card#7338 — ingest endpoint', $bubble['text']);
    }

    /** ⛔ THE CONTROLS on the rows: each defect in the shipped module, and the row that must see it. */
    public function test_the_rows_go_red_against_each_defect(): void
    {
        $plants = [
            'the step over the task' => ['const headline = task ?? step ?? helpers;', 'const headline = step ?? task ?? helpers;', 'the board card'],
            'the helpers over the step' => ['const headline = task ?? step ?? helpers;', 'const headline = task ?? helpers ?? step;', 'the purpose, over a raw task and the helpers'],
            'the raw action as the task' => ["['board_card', 'todo'].includes(facts.source)", "['board_card', 'todo', 'telemetry'].includes(facts.source)", 'the phrase'],
            'the redacted purpose drawn' => ['said === null || said.includes(REDACTION_MARK) ? null : said', 'said', 'a redacted purpose'],
            'the bubble reading the open call' => ['const step = stepText(seat.step, task === null);', 'const step = stepText(seat.action, task === null);', 'an open call and no step'],
            'the prefix read from the seat' => ['const step = stepText(seat.step, task === null);',
                'const step = stepText(seat.step && { ...seat.step, open: false, turn_open: seat.open_turn }, task === null);', 'a resumed session\'s running command'],
            'the phrase asked' => ['if (step.asked === true && purpose !== null) {', 'if (step.asked === true) {', 'asked, with a phrase'],
            'the array\'s length for the count' => ['const open = seat.subagents_open;', 'const open = (seat.subagents ?? []).length;', 'titles missing, and more open than listed'],
            'the project as a headline' => ['const headline = task ?? step ?? helpers;', 'const headline = task ?? step ?? helpers ?? footText(facts, seat);', 'the project alone'],
        ];
        $want = array_map(fn (array $row): ?array => $row['want'], $this->rows());

        foreach ($plants as $what => [$from, $to, $row]) {
            $this->assertNotSame($want[$row], $this->drawn($this->mutatedModules(['task-bubble.js', $from, $to]))[$row],
                "CONTROL ({$what}) did not change «{$row}»");
        }
    }

    /**
     * § 5.1 rule 2 and rule 3: nothing to say, and nobody to say it, are both NO BUBBLE — the same value on purpose, so no
     * caller can draw them apart.
     */
    public function test_a_seat_with_nothing_to_say_and_a_characterless_desk_both_render_nothing(): void
    {
        // AT-D3-14's `nulls-a`: a desk that DRAWS A CHARACTER, so the absence is the members' and not the empty chair's.
        $this->assertNull($this->probe(['seat' => $this->seatBody(['task' => null])])['bubble'],
            'a seat with nothing to headline drew a bubble — an empty one, or a placeholder');

        // Rule 3, over every member of § 7.1's Desk column that has nobody to anchor to, on a seat with a full task.
        foreach ($this->documentNoCharacterStates() as $state) {
            $this->assertNull(
                $this->probe(['seat' => $this->seatBody(['render_state' => $state])])['bubble'],
                "a `{$state}` desk drew a thought bubble — a thinker who is not there"
            );
        }
    }

    /**
     * § 5.1 rule 4: a title too long for the bubble is "truncated **with a mark**", because "a
     * title clipped with no mark is read as the whole title — a claim about the wire the wire
     * did not make". The bound is reachable inside D2 § 8.2.1's: `task.title` is bounded at 120 B, the cap is 120
     * code points (card#12446), and a `task.ref` and its separator ahead of a long title pass it.
     */
    public function test_a_long_title_is_truncated_with_a_mark(): void
    {
        $long = 'card#7338 — '.str_repeat('ingest endpoint ', 7);
        $probe = $this->probe(['seat' => $this->seatBody([
            'task' => ['title' => str_repeat('ingest endpoint ', 7), 'source' => 'board_card', 'ref' => 'card#7338', 'as_of' => null, 'degraded' => false],
        ])]);

        $bubble = $probe['bubble'];
        $mark = $probe['truncation_mark'];

        $this->assertGreaterThan($probe['max_chars'], mb_strlen($long),
            'the fixture no longer exceeds the cap — the truncation assertions below would be '
            .'clean over a title that was never cut');

        $this->assertTrue($bubble['truncated']);
        $this->assertStringEndsWith($mark, $bubble['text'],
            'the title was cut with no mark, which renders a fragment as the whole title');
        $this->assertSame($probe['max_chars'], mb_strlen($bubble['text']),
            'the mark is drawn BESIDE the cap rather than inside it, so the box the page measured '
            .'is not the box it draws');
        $this->assertStringStartsWith(mb_substr($bubble['text'], 0, -1), $long,
            'the drawn text is not a prefix of the wire\'s reference and title — something was reworded on the way');
    }

    /**
     * ⛔ THE CONTROLS. Each one re-mints a real defect in the SHIPPED module and names the
     * assertion above that must catch it.
     */
    public function test_the_bubble_goes_red_against_each_defect_it_exists_to_catch(): void
    {
        // CONTROL 1 — a PLACEHOLDER for a null task, which is the defect § 5.1 rule 2 and § 5.6
        // both name in terms ("never a placeholder title").
        $placeholder = $this->probe(
            ['seat' => $this->seatBody(['task' => null])],
            $this->mutatedModules([
                'task-bubble.js',
                'const facts = taskFacts(seat?.task ?? null);',
                "const facts = taskFacts(seat?.task ?? { title: 'untitled', source: 'todo' });",
            ]),
        )['bubble'];

        $this->assertNotNull($placeholder,
            'CONTROL 1 did not bite: a placeholder title was planted for a null task and the '
            .'no-bubble assertion still passed');

        // CONTROL 2 — the BUBBLE OVER AN EMPTY CHAIR. `deskDrawsCharacter` is made to say yes to
        // everything, which is § 7.5's asleep-versus-gone confusion arriving through this element.
        $overEmptyChair = $this->probe(
            ['seat' => $this->seatBody(['render_state' => 'offline'])],
            $this->mutatedModules([
                'task-bubble.js',
                'return isRenderState(renderState) && !NO_CHARACTER_STATES.includes(renderState);',
                'return true;',
            ]),
        )['bubble'];

        $this->assertNotNull($overEmptyChair,
            'CONTROL 2 did not bite: every desk was given a character and an `offline` desk '
            .'still drew no bubble');

        // CONTROL 3 — the SILENT CLIP: the cut stays, the mark goes. This is the one the cap
        // exists for, and the one a fixed-width box would produce for free.
        $unmarked = $this->probe(
            ['seat' => $this->seatBody([
                'task' => ['title' => str_repeat('ingest endpoint ', 7), 'source' => 'board_card', 'ref' => 'card#7338', 'as_of' => null, 'degraded' => false],
            ])],
            $this->mutatedModules([
                'task-bubble.js',
                "text: points.slice(0, MAX_CHARS - 1).join('') + TRUNCATION_MARK,",
                "text: points.slice(0, MAX_CHARS - 1).join(''),",
            ]),
        )['bubble'];

        $this->assertStringEndsNotWith('…', $unmarked['text'],
            'CONTROL 3 did not bite: the truncation mark was deleted from the module and the '
            .'text still ended with one');

        // CONTROL 4 — the DEGRADED NOTE, sourced from the shared `wire/task.js` rather than from
        // a second copy in this module. Mutating the WIRE file must reach the desk, which is the
        // property the hoist exists for: one wording, and the panel and the desk read the same one.
        $reworded = $this->probe(
            ['seat' => $this->seatBody([
                'task' => ['title' => 'ingest endpoint', 'source' => 'todo', 'ref' => null, 'as_of' => null, 'degraded' => true],
            ])],
            $this->mutatedModules([
                '../wire/task.js',
                "export const STALE_TITLE_DROPPED = 'stale title dropped';",
                "export const STALE_TITLE_DROPPED = 'stale';",
            ]),
        )['bubble'];

        $this->assertSame('stale', $reworded['foot'],
            'CONTROL 4 did not bite: the shared wording was rewritten and the desk still drew '
            .'the old one, so the desk holds a SECOND copy of it');
    }

    /**
     * § 5.1 rule 6: the bubble "appears, changes and disappears on the frame the delta is
     * applied, with no fade, no drift, no bob and no float" — which is why the amendment needed
     * no § 6.2 animation row at all, and why § 5.1 refuses the upstream bubble's
     * fade / linger / fade state machine by name.
     *
     * ⛔ A TIMER IS THE DEFECT, NOT THE STYLE. The refusal is a correctness one: once a bubble
     * hides itself on a timer, *no bubble* stops meaning "there is nothing to say" and starts
     * meaning "nothing to say, OR the linger expired", and a null render two different facts produce is
     * not a null render at all. So this is a check, not a comment.
     */
    public function test_the_module_holds_no_motion_at_all(): void
    {
        $shipped = (string) file_get_contents($this->moduleDir().'/task-bubble.js');

        $this->assertSame([], $this->motionIn($shipped),
            'the bubble module reached for a timer, a frame callback or a transition — § 5.1 '
            .'rule 6 forbids all of them, and the fade-out is what destroys the null render');

        // THE CONTROL — the exact machine § 5.1 refuses, planted in the shipped file.
        $withLinger = $this->mutatedModules([
            'task-bubble.js',
            'export function taskBubble(seat) {',
            "export function taskBubble(seat) {\n    setTimeout(() => {}, 1200);",
        ]);

        $this->assertSame(['setTimeout'], $this->motionIn((string) file_get_contents($withLinger.'/task-bubble.js')),
            'CONTROL did not bite: a 1.2 s linger was planted in the module and the no-motion '
            .'check stayed clean');
    }

    /**
     * @return list<string> every motion primitive found, so a failure names what it found rather
     *                      than only that it found something
     */
    private function motionIn(string $source): array
    {
        // ⛔ THE COMMENTS ARE STRIPPED FIRST, and the module is why: its header NAMES every
        // primitive below in order to refuse it ("NO timer, NO interval, NO frame callback and
        // NO transition"). A scan over the raw file would red on the refusal itself — a check
        // that fails on the documentation of the rule it enforces is a check nobody can keep.
        $code = (string) preg_replace('#/\*.*?\*/#s', '', $source);
        $code = (string) preg_replace('#//[^\n]*#', '', $code);
        $found = [];

        foreach (['setTimeout', 'setInterval', 'requestAnimationFrame', '.animate(', 'transition'] as $primitive) {
            if (str_contains($code, $primitive)) {
                $found[] = $primitive;
            }
        }

        return $found;
    }
}
