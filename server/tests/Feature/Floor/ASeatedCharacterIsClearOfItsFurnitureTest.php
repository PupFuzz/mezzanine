<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **A seated character on the 3-D floor sits on its chair clear of its desk and its chair, sleeps on the desk or leaning
 * back without passing through either, and shows its whole face above its desk** — `docs/design/plan-13033-stage2-3d-floor.md`
 * § 16 (card#15102). `seated-body-probe.mjs` seats every species at a desk of the floor screen's own scene
 * of the shipped default through the shipped `floor3d/seat-fit.js`, reads its points through Three's skinning in every
 * pose a sitter shows, and holds them to the desk, the chair's boxes at its placement (`chairSolids()`, held to the
 * built chair) and what stands on the desk, measured off the built models; holds the built desk to its slab;
 * reads the empty chair of `leave-stale`'s stale desk where it stands; and paints a floor again with a desk moved, holding
 * the sitter and its chair to where a floor first painted so stands them.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: a drawing. Whether a sleeper's lean reads well is an eye's — the browser leg's pictures —
 * and a face hidden by another sitter or its own body is outside the probe (its header says so).
 */
class ASeatedCharacterIsClearOfItsFurnitureTest extends TestCase
{
    use DrivesTheScene;

    private const PROBE = __DIR__.'/seated-body-probe.mjs';

    /** The shipped default's seats, and a floor where one seat has gone stale and left its chair empty. */
    private const RUNS = ['scene_default', 'leave-stale'];

    public function test_green_every_species_sits_clear_of_its_furniture_and_shows_its_face(): void
    {
        $this->assertSceneProbeGreen(self::PROBE, self::RUNS);
    }
}
