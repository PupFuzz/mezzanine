<?php

namespace Tests\Feature\Desk;

use Tests\TestCase;

/**
 * **The work acts name exactly the tools the thought bubble names** (`docs/design/FLOOR.md` § 6.9, § 5.1): the keys of
 * `desk/work-act.js`'s `ACT_OF_TOOL` against `desk/task-bubble.js`'s `STEP_PHRASES`, in both directions and with no
 * exception, so a tool added to one is not left out of the other.
 */
class TheActTableCoversTheBubblesToolsTest extends TestCase
{
    use DrivesTheDeskClient;

    /** @return array{list<string>, list<string>} the tools only the bubble names, and those only the acts name */
    private function apart(?string $dir = null): array
    {
        $probe = $this->probe([], $dir);
        [$bubble, $acts] = [array_keys($probe['phrases']), array_keys($probe['act_of_tool'])];

        $this->assertNotSame([], $bubble, 'the bubble names no tool — there was nothing to compare');

        return [array_values(array_diff($bubble, $acts)), array_values(array_diff($acts, $bubble))];
    }

    public function test_green_the_two_tables_name_the_same_tools(): void
    {
        $this->assertSame([[], []], $this->apart());
    }

    public function test_red_a_tool_in_one_table_alone(): void
    {
        $bubble = $this->mutatedModules(['task-bubble.js', "    Bash: 'Running a command',\n", "    Bash: 'Running a command',\n    Skill: 'Using a skill',\n"]);
        $acts = $this->mutatedModules(['work-act.js', "    Bash: 'run',\n", "    Bash: 'run',\n    Skill: 'tool',\n"]);

        $this->assertSame([['Skill'], []], $this->apart($bubble));
        $this->assertSame([[], ['Skill']], $this->apart($acts));
    }
}
