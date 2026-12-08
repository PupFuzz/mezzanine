<?php

namespace Tests\Feature\Floor;

use PHPUnit\Framework\Attributes\DataProvider;

/**
 * The shape every 3-D floor probe test shares: a node probe in this directory read over the shipped default's last drawn
 * scene (`DrivesTheScene`'s `sceneProbe()`), green over the shipped client tree, and red on the leg each plant names over
 * a mutated copy of it. A test names its probe (`PROBE`, a class constant), lists its plants (`plants()`: `[file, anchor, replacement,
 * leg]` by description) and states its green as a test of its own, through `assertProbeGreen()`; the red test is this
 * trait's, one case a plant — each plant seen red on the leg that names it.
 */
trait HoldsASceneProbeToItsPlants
{
    use DrivesTheScene;

    /**
     * @return array<string, array{0: string, 1: string, 2: string, 3: string}>
     */
    abstract public static function plants(): array;

    /** Every leg of the probe clean over the shipped client tree. */
    protected function assertProbeGreen(): void
    {
        $this->assertSceneProbeGreen(__DIR__.'/'.static::PROBE, ['scene_default']);
    }

    #[DataProvider('plants')]
    public function test_red_each_plant_reds_its_leg(string $file, string $anchor, string $replacement, string $leg): void
    {
        $this->assertPlantRedsLeg(__DIR__.'/'.static::PROBE, ['scene_default'], [$file, $anchor, $replacement], $leg);
    }
}
