<?php

namespace Tests\Feature\Floor;

use Tests\Feature\Support\DrivesAShippedClientModule;
use Tests\TestCase;

/**
 * **An idle desk draws its sleeper** — card#12159 and card#12187, `docs/design/FLOOR.md` § 6.2 A6, § 7.1's `idle`
 * row and § 10.4's frame contract item 4: an idle seat's character is slumped asleep on its desk, its eyes closed, the
 * monitor off, with three z's standing fixed above its head on the side away from its roll — z1 the lowest — lit in turn
 * by a pulse of brightness, each halo behind its z, drawn in its overdraw past the character's rect and kept out of the
 * floor's clear rects; a still ahead of the loop (`loopFrom` 1), the loop started at the seat's own offset; under
 * reduced motion it is the still, every z at full brightness (§ 6.4). And beside it, AT-D3-5's comparison on the
 * drawing: a `stale` desk draws no character.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ THE CHECK IS `sleeper-probe.mjs`, AND IT READS THE DRAWING: the painter over a fake DOM with the REAL
 * character tree, each painted `<image>`'s SVG document decoded and read by its `data-*` marks. The model
 * named `idle` → `asleep` all along while the floor drew an upright creature stepping the walk's frames side
 * to side (card#12159's defect), so a check of the model alone reads green over exactly that.
 */
class AnIdleDeskDrawsItsSleeperTest extends TestCase
{
    use DrivesAShippedClientModule;

    private const PROBE = __DIR__.'/sleeper-probe.mjs';

    protected function moduleDir(): string
    {
        return $this->jsRoot().DIRECTORY_SEPARATOR.'wire';
    }

    protected function probeScript(): string
    {
        return self::PROBE;
    }

    public function test_green_the_idle_desk_draws_its_sleeper_in_every_species(): void
    {
        $run = $this->sleeperRun();

        $this->assertSame([], $run['defects'], "the shipped floor does not draw its idle desk asleep:\n".implode("\n", $run['defects']));
        // Each leg read something: a document, the z's in it, the loop's steps, every species' sleeper and two staggered seats.
        $this->assertGreaterThan(0, $run['counts']['frames'], 'no sleeper document was read');
        $this->assertGreaterThan(0, $run['counts']['zs'], 'no z was read');
        $this->assertGreaterThan(0, $run['counts']['steps'], 'the held loop was never stepped');
        $this->assertGreaterThan(0, $run['counts']['species'], 'no species was drawn asleep');
        $this->assertSame(2, $run['counts']['stagger'] ?? 0, 'the stagger leg did not read two seats whose offsets differ');
    }

    /** @return array{counts: array<string, int>, defects: list<string>} */
    private function sleeperRun(): array
    {
        $out = (string) shell_exec('node '.escapeshellarg(self::PROBE).' 2>&1');
        $decoded = json_decode($out, true);

        $this->assertIsArray($decoded, "the sleeper probe printed something that is not JSON:\n".substr($out, 0, 800));

        return $decoded;
    }
}
