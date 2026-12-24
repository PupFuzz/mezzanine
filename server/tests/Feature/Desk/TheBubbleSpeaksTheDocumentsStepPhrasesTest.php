<?php

namespace Tests\Feature\Desk;

use Tests\TestCase;

/**
 * The bubble's GUARDED COPY of `docs/design/FLOOR.md § 5.1`'s step-phrase table — `desk/task-bubble.js`'s
 * `STEP_PHRASES` and `ANY_OTHER_TOOL` — re-derived from the document on every run and compared whole, so a row on
 * either side alone, or one worded otherwise, reds. A browser cannot read § 5.1, so the client carries the words.
 *
 * ⛔ WHAT A ROW CONTRIBUTES IS STATED: every backticked tool name of its first cell, each with the second cell's italic
 * phrase, the code quotes inside it dropped. The row that opens *anything else* names no tool and is the default.
 */
class TheBubbleSpeaksTheDocumentsStepPhrasesTest extends TestCase
{
    use DrivesTheDeskClient;

    private const HEADER = "| `step.tool_name` | Phrase |\n|---|---|\n";

    public function test_every_phrase_is_section_5_1s(): void
    {
        $this->assertSame($this->document(), $this->shipped());
    }

    /** ⛔ THE CONTROLS — a drift planted on each side, and each seen to red. */
    public function test_the_guard_goes_red_on_a_drift_in_either_copy(): void
    {
        foreach ([
            'a phrase reworded in the module' => ["Bash: 'Running a command',", "Bash: 'Running something',"],
            'a tool dropped from the module' => ["    Glob: 'Searching the code',\n", ''],
            'a tool the document does not name' => ["    Bash: 'Running a command',\n", "    Bash: 'Running a command',\n    Skill: 'Using a skill',\n"],
            'the default reworded in the module' => ["ANY_OTHER_TOOL = 'Using a tool'", "ANY_OTHER_TOOL = 'Working'"],
        ] as $what => [$from, $to]) {
            $this->assertNotSame($this->document(), $this->shipped($this->mutatedModules(['task-bubble.js', $from, $to])),
                "CONTROL ({$what}) did not bite");
        }

        $edited = str_replace('| *Updating its to-do list* |', '| *Updating the to-do list* |', $this->floorMd());

        $this->assertNotSame($edited, $this->floorMd());
        $this->assertNotSame($this->document($edited), $this->shipped(), 'CONTROL (a phrase reworded in the document) did not bite');
    }

    /** @return array{phrases: array<string, string>, other: string} */
    private function shipped(?string $dir = null): array
    {
        $probe = $this->probe([], $dir);
        ksort($probe['phrases']);

        return ['phrases' => $probe['phrases'], 'other' => $probe['any_other_tool']];
    }

    /** @return array{phrases: array<string, string>, other: string} */
    private function document(?string $md = null): array
    {
        $md ??= $this->floorMd();
        $start = strpos($md, self::HEADER);

        $this->assertNotFalse($start, "§ 5.1's phrase table was not found");

        $table = substr($md, $start + strlen(self::HEADER));
        $phrases = [];
        $other = null;

        foreach (explode("\n", $table) as $row) {
            if (! str_starts_with($row, '|')) {
                break;
            }

            $this->assertSame(1, preg_match('/^\| ([^|]+) \| \*([^*|]+)\* \|$/', $row, $m), "a row of § 5.1's phrase table did not parse: {$row}");

            $phrase = str_replace('`', '', $m[2]);

            if (str_starts_with($m[1], 'anything else')) {
                $other = $phrase;

                continue;
            }

            $this->assertGreaterThan(0, preg_match_all('/`([^`]+)`/', $m[1], $tools), "a row of § 5.1's phrase table names no tool: {$row}");

            foreach ($tools[1] as $tool) {
                $phrases[$tool] = $phrase;
            }
        }

        $this->assertNotNull($other, "§ 5.1's phrase table has no row for a tool it does not name");
        ksort($phrases);

        return ['phrases' => $phrases, 'other' => $other];
    }
}
