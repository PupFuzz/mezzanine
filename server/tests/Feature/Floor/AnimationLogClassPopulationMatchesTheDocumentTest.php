<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * ⛔ BOUND (v) OF `docs/design/FLOOR.md § 11`'s MODULE CONTRACT — the § 6.2 id→class table is
 * RE-DERIVED from the document by the suite, never hand-copied into the module or a test.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * WHY IT EXISTS WHEN THE MODULE HOLDS NO TABLE: the module writes `class` from the entry point it
 * is called through — `edge` writes `edge`, `enterHeld`/`leaveHeld` write `held` — and bound (iii)
 * forbids it from checking an `animation_id` against § 6.2. So which entry point an id belongs to
 * is a fact only the document holds, and every test that drives the log for a § 6.2 row (this
 * one and `TheAnimationLogRecordsEveryClaimBearingEpisodeTest` now; the closed-set half of AT-D3-1
 * at step 6) reads it from
 * `DrivesTheAnimationLogModule::documentAnimationClasses()` rather than from a list of its own.
 * A table edit in § 6.2 is then what moves every such test, and a stale copy has nowhere to live.
 *
 * ⚠ WHAT THIS DOES NOT CHECK: that a renderer calls the right entry point for an id. No renderer
 * exists at step 2; this asserts that the population parses, that it is the whole table, and that
 * driving each row through its class's entry point yields a row of that class.
 */
class AnimationLogClassPopulationMatchesTheDocumentTest extends TestCase
{
    use DrivesTheAnimationLogModule;

    public function test_every_section_62_row_driven_through_its_class_writes_a_row_of_that_class(): void
    {
        $classes = $this->documentAnimationClasses();

        // A CONTROL ON THE PARSER FIRST: an empty parse makes every assertion below vacuous. The
        // ids must run A1…An with no gap — a row the parse skipped is a gap — and all three classes
        // must be present: `edge`, `held`, and since card#12239 `retired` (an id kept and never
        // renumbered, which nothing fires).
        $this->assertNotSame([], $classes, '§ 6.2\'s table did not parse — the population is unread');
        $this->assertSame(
            array_map(static fn (int $n): string => "A{$n}", range(1, count($classes))),
            array_keys($classes),
            '§ 6.2\'s ids did not parse as a contiguous A1…An in table order',
        );
        $seen = array_values(array_unique($classes));
        sort($seen);
        $this->assertSame(['edge', 'held', 'retired'], $seen, '§ 6.2\'s Class column did not parse to `edge`, `held` and `retired`');

        $this->assertSame([], $this->classDefects($classes),
            'a § 6.2 row driven through its own class\'s entry point wrote a row of another class');
    }

    /**
     * @param  array<string, string>  $classes
     * @return array<string, string>
     */
    private function classDefects(array $classes): array
    {
        $ops = [];

        foreach ($classes as $id => $class) {
            $args = ['animation_id' => $id, 'cause' => 'v-8', 'install_id' => 'aimla', 'seat_id' => 'aimla-pm', 'motion' => true, 'at' => 2000];

            if ($class === 'edge') {
                $ops[] = ['op' => 'edge', 'args' => $args];

                continue;
            }

            // A `retired` row has no entry point to drive: nothing fires it, and the animation set
            // carries no method for it (`TheAnimationSetIsTheDocumentsClosedSetTest` holds that half).
            if ($class === 'retired') {
                continue;
            }

            $ops[] = ['op' => 'enterHeld', 'args' => $args];
            $ops[] = ['op' => 'leaveHeld', 'episode' => ['returned_by' => count($ops) - 1], 'args' => ['cause' => 'v-9', 'at' => 3000]];
        }

        $defects = [];

        foreach ($this->drive($ops)['rows'] as $row) {
            if ($row['class'] !== ($classes[$row['animation_id']] ?? null)) {
                $defects["{$row['animation_id']}/{$row['phase']}"] = "wrote class {$row['class']}, § 6.2 says "
                    .($classes[$row['animation_id']] ?? 'nothing');
            }
        }

        return $defects;
    }
}
