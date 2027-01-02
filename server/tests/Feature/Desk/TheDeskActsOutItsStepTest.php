<?php

namespace Tests\Feature\Desk;

use Tests\TestCase;

/**
 * **A working desk acts out its agent's own tool, and a folder while it waits on helpers** — `docs/design/FLOOR.md`
 * § 6.9's table, every row from a whole seat object through the shipped desk model.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ A HELPER'S COMMAND IS NEVER THE AGENT'S. Either label the wire sends for one is enough — `agent_scope` or
 * `parent_call_id`, each alone — and the act and the monitor's *a helper's call* mark answer by one test.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: that a prop is drawn (`Tests\Feature\Floor\ADeskPropIsDrawnTest`), or for how long
 * (`Tests\Feature\Floor\APropIsKeptForItsDwellTest`).
 */
class TheDeskActsOutItsStepTest extends TestCase
{
    use DrivesTheDeskClient;

    private const NOW_MS = 1787495002400;

    /** An open call as the wire carries one: the agent's own unless a case labels it. */
    private const CALL = [
        'call_id' => '01K3TA4E5F6G7H8J9K0M1N2P3Q', 'tool_name' => 'Bash', 'descriptor' => 'Bash: composer test',
        'started_at' => '2026-08-23T14:23:09.882Z', 'started_received_at' => '2026-08-23T14:23:14.201Z', 'agent_scope' => 'main', 'parent_call_id' => null,
    ];

    private const BY_SCOPE = ['agent_scope' => 'subagent'];

    private const BY_PARENT = ['agent_scope' => null, 'parent_call_id' => '01K3TA6G7H8J9K0M1N2P3Q4R5T'];

    /** The act each tool of the agent's own is drawn as — § 6.9's rows, written out here. */
    private const OWN = [
        'Edit' => 'write', 'Write' => 'write', 'Read' => 'read', 'Grep' => 'search', 'Glob' => 'search', 'WebFetch' => 'browse', 'WebSearch' => 'browse',
        'Bash' => 'run', 'TodoWrite' => 'plan', 'TaskCreate' => 'plan', 'TaskUpdate' => 'plan', 'TaskList' => 'plan', 'AskUserQuestion' => 'question',
        'mcp__board__move' => 'tool', 'Skill' => 'tool', 'toString' => 'tool',
    ];

    private function step(string $tool, bool $open): array
    {
        return ['tool_name' => $tool, 'purpose' => null, 'file' => null, 'open' => $open, 'turn_open' => true, 'asked' => false];
    }

    /** @return array<string, array{array<string, mixed>, ?string}> name → what the seat carries over the base, and the act owed */
    private function cases(): array
    {
        $own = [];

        foreach (self::OWN as $tool => $act) {
            $own["its newest command is an open {$tool}"] = [['step' => $this->step($tool, true), 'action' => [...self::CALL, 'tool_name' => $tool]], $act];
        }

        $dispatch = [...self::CALL, 'tool_name' => 'Agent'];

        return [
            ...$own,
            'a finished command, its turn open' => [['step' => $this->step('Read', false), 'open_calls' => 0], 'think'],
            'a finished command beside its own still running' => [['step' => $this->step('Read', false), 'action' => self::CALL, 'subagents_open' => 1], 'run'],
            'its own open call with no scope sent' => [['action' => [...self::CALL, 'agent_scope' => null]], 'run'],
            'a call open that the seat does not name' => [['step' => $this->step('Read', false)], 'work'],
            'a helper\'s command, by its scope' => [['action' => [...self::CALL, ...self::BY_SCOPE]], 'delegate'],
            'a helper\'s command, by its parent' => [['action' => [...self::CALL, ...self::BY_PARENT]], 'delegate'],
            'a helper\'s question' => [['action' => [...self::CALL, ...self::BY_SCOPE, 'tool_name' => 'AskUserQuestion']], 'delegate'],
            'a helper\'s own dispatch' => [['action' => [...self::CALL, ...self::BY_SCOPE, 'tool_name' => 'Agent']], 'delegate'],
            'the dispatch call itself' => [['action' => $dispatch, 'subagents_open' => 1], 'delegate'],
            'the dispatch call by its other name' => [['action' => [...$dispatch, 'tool_name' => 'Task'], 'subagents_open' => 1], 'delegate'],
            'its own command beside a newer helper\'s' => [['step' => $this->step('Edit', true), 'action' => [...self::CALL, ...self::BY_SCOPE], 'subagents_open' => 2], 'write'],
            'waiting for a person over an open command' => [['render_state' => 'blocked', 'step' => $this->step('Bash', true), 'action' => self::CALL], null],
            'idle' => [['render_state' => 'idle', 'open_calls' => 0, 'open_turn' => false], null],
            'dark over an open command' => [['render_state' => 'stale', 'step' => $this->step('Bash', true), 'action' => self::CALL], null],
        ];
    }

    private function seat(array $over): array
    {
        $fixture = json_decode((string) file_get_contents(__DIR__.'/../Floor/fixtures/fx-scene.json'), true);
        $seat = $fixture['runs']['scene_default']['http']['/api/fleet/snapshot'][0]['body']['installs'][0]['seats'][0];

        return [...$seat, 'render_state' => 'working', 'open_calls' => 1, 'open_turn' => true, 'step' => null, 'action' => null, 'subagents' => [], 'subagents_open' => 0, ...$over];
    }

    /** @return array<string, array<string, mixed>> what the desk model answers for every case, by name */
    private function read(?string $dir = null): array
    {
        $cases = $this->cases();
        $acts = $this->probe(['now_ms' => self::NOW_MS, 'acts' => array_map(fn (array $c): array => ['seat' => $this->seat($c[0])], array_values($cases))], $dir)['acts'];

        return array_combine(array_keys($cases), $acts);
    }

    /** @return list<string> every way the desks disagree with the table */
    private function defects(array $read): array
    {
        $defects = [];

        foreach ($this->cases() as $name => [, $act]) {
            // a value JSON cannot carry is dropped from the answer, and is not the act owed
            $r = $read[$name] + ['act' => 'no act of the table'];

            if ($r['act'] !== $act) {
                $defects[] = "[{$name}] acts ".json_encode($r['act']).', not '.json_encode($act);
            }

            if ($act !== null && $r['row'] !== ($act === 'think' ? 'A4' : 'A3')) {
                $defects[] = "[{$name}] is held on {$r['row']}";
            }

            if ($act !== null && $r['motion'] !== ($act !== 'question')) {
                $defects[] = "[{$name}] ".($r['motion'] ? 'moves' : 'is still');
            }

            if ($r['subagent_call'] !== $r['helper_call']) {
                $defects[] = "[{$name}] the monitor and the act disagree about whose call it is";
            }
        }

        return $defects;
    }

    public function test_green_every_row_of_the_table(): void
    {
        $this->assertSame([], $this->defects($this->read()));
    }

    public function test_green_a_seat_the_page_cannot_confirm_acts_nothing_out(): void
    {
        $seat = $this->seat(['step' => $this->step('Bash', true)]);
        $acts = $this->probe(['now_ms' => self::NOW_MS, 'acts' => [['seat' => $seat], ['seat' => $seat, 'missing' => true]]])['acts'];

        $this->assertSame(['run', null], array_column($acts, 'act'));
    }

    public function test_red_each_rule_broken(): void
    {
        foreach ([
            'a finished step answers its tool' => ['work-act.js', 'if (seat.step?.open === true) {', 'if ((seat.step ?? null) !== null) {', '[a finished command beside its own still running] acts "read"'],
            'a helper\'s call read as the agent\'s own' => ['work-act.js', 'action === null || isHelperCall(action) || DISPATCH_TOOLS', 'action === null || DISPATCH_TOOLS', '[a helper\'s command, by its scope] acts "run"'],
            'a dispatch read as a tool' => ['work-act.js', ' || DISPATCH_TOOLS.includes(action.tool_name)', '', '[the dispatch call itself] acts "tool"'],
            'the still-open own command passed over' => ['work-act.js', 'return action === null || isHelperCall(action) || DISPATCH_TOOLS.includes(action.tool_name) ? null : action.tool_name;', 'return null;', '[a finished command beside its own still running] acts "delegate"'],
            'a waiting desk acts' => ['work-act.js', "if (seat.render_state !== 'working') {", 'if (false) {', '[waiting for a person over an open command] acts "run"'],
            'the question card moves' => ['desk-render.js', "act !== 'question' && (state", '(state', '[its newest command is an open AskUserQuestion] moves'],
            'an inherited name read as a tool' => ['work-act.js', 'Object.hasOwn(ACT_OF_TOOL, tool)', 'tool in ACT_OF_TOOL', '[its newest command is an open toString] acts "no act of the table"'],
            'the mark by scope alone' => ['desk-render.js', 'subagent_call: isHelperCall(action),', "subagent_call: action.agent_scope === 'subagent',", '[a helper\'s command, by its parent] the monitor'],
            'the mark by parent alone' => ['desk-render.js', 'subagent_call: isHelperCall(action),', 'subagent_call: (action.parent_call_id ?? null) !== null,', '[a helper\'s command, by its scope] the monitor'],
        ] as $name => [$file, $from, $to, $caught]) {
            $this->assertStringContainsString($caught, implode("\n", $this->defects($this->read($this->mutatedModules([$file, $from, $to])))), $name);
        }
    }
}
