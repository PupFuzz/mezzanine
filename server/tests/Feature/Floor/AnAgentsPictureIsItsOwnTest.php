<?php

namespace Tests\Feature\Floor;

use Tests\Feature\Support\DrivesAShippedClientModule;
use Tests\TestCase;

/**
 * **The picture on an agent's card and roster card** — `docs/design/FLOOR.md` § 4.2: its own character in the pose its desk
 * draws, or the empty chair, drawn once until it changes, and no picture at all where the page has no art for it.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: evidence of what a picture looks like.
 */
class AnAgentsPictureIsItsOwnTest extends TestCase
{
    use DrivesAShippedClientModule;
    use PlantsBreakTheirOwnCase;

    private const PICTURES = [
        'at its desk' => 'character 101.2x110, 1 drawn',
        'the same again' => 'the same, 0 drawn',
        'another pose' => 'another, 1 drawn',
        'another agent of its kind' => 'another, 1 drawn',
        'gone quiet' => 'chair, 1 drawn',
        'not re-read' => 'chair, 1 drawn',
        'a state the page does not know' => 'chair, 0 drawn',
        'no art' => 'none, 0 drawn',
        'no art, gone quiet' => 'none, 0 drawn',
        'a character the tree cannot draw' => 'none, 0 drawn',
    ];

    protected function moduleDir(): string
    {
        return public_path('js/floor');
    }

    protected function probeScript(): string
    {
        return __DIR__.'/agent-picture-probe.mjs';
    }

    public function test_each_agent_is_shown_as_its_desk_draws_it(): void
    {
        $this->assertSame([], $this->defects());
    }

    /** @return array<string, array{list<string>, string}> */
    public static function plants(): array
    {
        return [
            'a drawing made on every paint' => [['agent-picture.js', 'if (last?.key === key) {', 'if (false) {'], 'the same again'],
            'a picture held through a change of pose' => [['agent-picture.js', 'last?.key === key', 'last !== undefined'], 'another pose'],
            'the whole frame, not the head' => [['agent-picture.js', 'return still.replace(FRAME_VIEW, ', 'return still.replace(/$^/, '], 'at its desk'],
            'an agent nobody can confirm shown at its desk' => [['../desk/desk-poses.js', '!confirmed || !Object', '!Object'], 'not re-read'],
        ];
    }

    /** @return array<string, string> */
    private function defects(?string $floorDir = null): array
    {
        return array_diff_assoc($this->treeProbe($this->probeScript(), 'the picture probe', $floorDir === null ? null : dirname($floorDir)), self::PICTURES);
    }
}
