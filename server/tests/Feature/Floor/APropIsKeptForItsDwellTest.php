<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **A work act's prop, once drawn, stands for its dwell** (`docs/design/FLOOR.md` § 6.9, § 12's *Prop dwell*), over `fx-acts`:
 * commands that change several times inside one dwell show the first and then the newest, and nothing in between.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ A DWELL'S END IS A SWAP AND NO PAINT. The floor is not rendered again for it, so no § 6.2 row is written and nothing else
 * in the drawing is touched.
 *
 * ⛔ THE PROP ALONE WAITS. An agent that starts to think leans back at once with its last prop still on the desk, not moving;
 * one that waits for a person or goes idle has its desk cleared at once.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: that the swap reaches the drawing — `ADeskPropIsDrawnTest` puts each prop in the painter's.
 */
class APropIsKeptForItsDwellTest extends TestCase
{
    use DrivesTheFloorScreen;
    use ReadsTheDrawnScenes;

    private const PM = 'aimla-pm';

    private const OTHER = 'aimla-impl-1';

    /** @return list<array{int, ?string, ?bool}> each change of what one desk's act slot draws: when, the prop, and whether it moves */
    private function stood(array $result, string $seat): array
    {
        $stood = [];

        foreach ($this->drawn($result) as $r) {
            $slots = array_values(array_filter($this->deskIn($r['frame'], $seat)['elements'], static fn (array $e): bool => $e['member'] === 'act'));
            $now = $slots === [] ? 'no slot' : [$slots[0]['prop'], $slots[0]['animation']['motion'] ?? false];

            if ($stood === [] || end($stood)[1] !== $now) {
                $stood[] = [$r['at'], $now];
            }
        }

        $this->assertNotSame([], $stood, "no scene draws {$seat}");

        return $stood;
    }

    /** @return list<array{int, array<string, ?string>}> each swap: when, and the prop put on each desk */
    private function swaps(array $result): array
    {
        return array_map(static fn (array $s): array => [$s['at'], array_combine(
            array_map(static fn (array $c): string => $c['key'], $s['changes']),
            array_map(static fn (array $c): ?string => $c['element']['prop'], $s['changes']),
        )], $result['prop_swaps']);
    }

    public function test_green_of_three_acts_in_one_dwell_the_first_is_drawn_and_then_the_newest(): void
    {
        $result = $this->floorRun('acts-in-one-dwell');
        $stood = $this->stood($result, self::PM);

        // the prop kept past its act is still, and the newest is on the desk from the swap on
        $this->assertSame([['run', true], ['read', true], ['read', false]], array_slice(array_column($stood, 1), 0, 3));
        $this->assertSame([3000, 3500], [$stood[1][0], $stood[2][0]]);
        $this->assertSame([[5000, [self::PM => 'write']]], $this->swaps($result));

        // the first act of a page is drawn with its first scene
        $this->assertSame($this->drawn($result)[0]['at'], $stood[0][0]);
    }

    public function test_green_a_dwells_end_renders_no_floor_and_writes_no_row(): void
    {
        $result = $this->floorRun('acts-in-one-dwell');

        $this->assertSame([], array_filter($result['floor_renders'], static fn (array $r): bool => $r['at'] === 5000));
        // the log's clock is the page's: its first row is the first scene's, drawn at 0
        $opened = $result['animation_log'][0]['at'];
        $this->assertSame(0, $this->drawn($result)[0]['at']);
        $this->assertSame([], array_filter($result['animation_log'], static fn (array $row): bool => $row['at'] === $opened + 5000));
    }

    public function test_green_an_act_that_comes_back_inside_its_dwell_is_never_swapped(): void
    {
        $result = $this->floorRun('acts-return');

        $this->assertSame([['run', true], ['read', true], ['read', false], ['read', true]], array_column($this->stood($result, self::PM), 1));
        $this->assertSame([], $this->swaps($result));
    }

    public function test_green_an_agent_that_starts_to_think_leans_back_at_once_and_its_prop_goes_at_its_dwells_end(): void
    {
        $result = $this->floorRun('acts-to-thinking');

        $this->assertSame([], $this->poseDefects($result));
        $this->assertSame([['run', true], ['read', true], ['read', false]], array_slice(array_column($this->stood($result, self::PM), 1), 0, 3));
        $this->assertSame([[5000, [self::PM => null]]], $this->swaps($result));
    }

    /** @return list<string> every scene whose drawn pose is not the row's the log says is held at that instant */
    private function poseDefects(array $result): array
    {
        $rows = array_values(array_filter($result['animation_log'], static fn (array $row): bool => $row['seat_id'] === self::PM && $row['phase'] === 'entered' && in_array($row['animation_id'], ['A3', 'A4'], true)));
        $this->assertSame(['A3', 'A4'], array_column($rows, 'animation_id'), 'the run holds one row — there is no change of pose to compare');
        $defects = [];

        foreach ($this->drawn($result) as $r) {
            $held = array_values(array_filter($rows, static fn (array $row): bool => $r['at'] >= $row['at'] - $rows[0]['at']));
            $row = end($held)['animation_id'];
            $sitter = array_values(array_filter($this->deskIn($r['frame'], self::PM)['elements'], static fn (array $e): bool => $e['kind'] === 'character'))[0];

            if ($sitter['pose'] !== ['A3' => 'at-keyboard', 'A4' => 'leaning-back'][$row]) {
                $defects[] = "at {$r['at']} ms {$sitter['pose']} is drawn on {$row}";
            }
        }

        return $defects;
    }

    public function test_green_a_desk_that_stops_working_is_cleared_at_once(): void
    {
        $result = $this->floorRun('acts-stopped');

        foreach ([self::PM, self::OTHER] as $seat) {
            $stood = $this->stood($result, $seat);

            $this->assertSame([4000, 'no slot'], end($stood), $seat);
        }

        $this->assertSame([], $this->swaps($result));
    }

    public function test_green_dwells_that_end_inside_one_frame_are_swapped_together(): void
    {
        $this->assertSame([[5250, [self::PM => 'run', self::OTHER => 'run']]], array_map(static function (array $s): array {
            krsort($s[1]);

            return $s;
        }, $this->swaps($this->floorRun('acts-together'))));
    }

    public function test_green_the_3d_floors_page_with_no_webgl_takes_a_dwells_end(): void
    {
        $this->assertSame(['route' => '3d', 'swapped' => 'taken'], $this->probe([], null, __DIR__.'/list-only-probe.mjs'));
    }

    public function test_red_the_3d_floor_and_its_list_without_the_call(): void
    {
        $list = $this->mutatedModules(['../floor3d/main.js', ' swapProps() {},', '']);
        $this->assertStringContainsString('swapProps is not a function', $this->probe([], $list, __DIR__.'/list-only-probe.mjs')['swapped']);

        $world = $this->mutatedModules(['../floor3d/floor-paint.js', 'swapProps(changes) {', 'swap(changes) {']);
        $scene = $this->lastFloor($this->floorRun('scene_default'))['scene'];
        $legs = $this->probe(['scenes' => [['run' => 'scene_default', 'scene' => $scene]]], $world, __DIR__.'/context-restore-probe.mjs')['legs'];
        $this->assertStringContainsString('swapProps is not a function', implode("\n", $legs['swapped']));
    }

    public function test_red_the_3d_floors_swap_broken(): void
    {
        $scenes = ['scenes' => [['run' => 'scene_default', 'scene' => $this->lastFloor($this->floorRun('scene_default'))['scene']]]];

        foreach ([
            'the labels never told' => ['                    labels.swap(changes);', '', 'after a swap to the globe'],
            'no frame asked for' => ["labels.swap(changes);\n                    wake();", 'labels.swap(changes);', '0 frames were drawn for a swap'],
            'one before the kit has answered' => ["                    if (world === null) {\n                        return;\n                    }\n\n                    labels.swap", '                    labels.swap', 'properties of undefined'],
        ] as $name => [$anchor, $replacement, $caught]) {
            $dir = $this->mutatedModules(['../floor3d/floor-paint.js', $anchor, $replacement]);
            $this->assertStringContainsString($caught, implode("\n", $this->probe($scenes, $dir, __DIR__.'/context-restore-probe.mjs')['legs']['swapped']), $name);
        }
    }

    public function test_red_each_rule_broken(): void
    {
        $dwell = '../desk/act-dwell.js';

        // no dwell at all: every act is drawn as it comes
        $none = $this->mutatedModules([$dwell, 'PROP_DWELL = 8;', 'PROP_DWELL = 0;']);
        $this->assertContains(['search', true], array_column($this->stood($this->floorRun('acts-in-one-dwell', $none), self::PM), 1));

        // the act that came first after the kept one is the one swapped in, not the newest
        $oldest = $this->mutatedModules(
            [$dwell, 'standing.want = want;', 'standing.want = standing.want === standing.prop ? want : standing.want;'],
            [$dwell, 'kept: prop !== want }', 'kept: true }'],
        );
        $this->assertSame([[5000, [self::PM => 'search']]], $this->swaps($this->floorRun('acts-in-one-dwell', $oldest)));

        // the kept prop moves on
        $moving = $this->mutatedModules([self::FLOOR_SCREEN, 'asset: propAsset(prop), animation: null }', 'asset: propAsset(prop) }']);
        $this->assertNotContains(['read', false], array_column($this->stood($this->floorRun('acts-in-one-dwell', $moving), self::PM), 1));

        // the pose waits with its prop
        $posed = $this->mutatedModules([self::FLOOR_SCREEN, "asset: propAsset(prop), animation: null })\n                    : e))),", "asset: propAsset(prop), animation: null })\n                    : e.kind === 'character' ? Object.freeze({ ...e, pose: 'at-keyboard' }) : e))),"]);
        $this->assertSame('at 3500 ms at-keyboard is drawn on A4', $this->poseDefects($this->floorRun('acts-to-thinking', $posed))[0] ?? null);

        // a desk that stopped working keeps its prop waiting
        $held = $this->mutatedModules([$dwell, "            this.#standing.delete(key);\n        }\n\n        for", "        }\n\n        for"]);
        $this->assertNotSame([], $this->floorRun('acts-stopped', $held)['prop_swaps']);

        // the end rounded to no frame: two ends in one frame are two swaps
        $apart = $this->mutatedModules([self::FLOOR_SCREEN, 'Math.ceil(end) * 1000', 'end * 1000']);
        $this->assertCount(2, $this->swaps($this->floorRun('acts-together', $apart)));
    }
}
