<?php

namespace Tests\Feature\Floor;

use Tests\Feature\Support\DrivesAShippedClientModule;
use Tests\TestCase;

/**
 * **The 3-D floor's label cull and texture size** — `floor3d/label-cull.js`'s `cullOverlaps()` keeps, of labels whose
 * boxes overlap, the first in reading order, a held one before any other, and `floor3d/svg-texture.js`'s `textureSize()`
 * holds a drawing's texture under the cap, both driven under `node` by `label-cull-probe.mjs`. The labels drawn over
 * a real camera are `tools/design/floor3d.browser.mjs`'s rows.
 */
class TheThreeDFloorsLabelsCullInReadingOrderTest extends TestCase
{
    use DrivesAShippedClientModule;

    protected function moduleDir(): string
    {
        return realpath(__DIR__.'/../../../public/js/floor3d')
            ?: $this->fail('server/public/js/floor3d does not exist — the module this suite tests is not there');
    }

    protected function probeScript(): string
    {
        return __DIR__.'/label-cull-probe.mjs';
    }

    public function test_green_the_cull_keeps_in_reading_order_and_the_texture_stays_under_the_cap(): void
    {
        $this->assertSame([], array_merge(...array_values($this->probe([])['legs'])));
    }
}
