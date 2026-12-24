<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * **At night the floor's windows show stars and one moon, each window its own stars; by day each throws a faint patch of
 * sunlight that lies on the floor, over the desks' rugs and under everything standing on them, and stops at a wall** — on both floors, by the
 * windows' own phase, and still. `FLOOR.md` § 10.4's sky bullet, § 10.6 item 3, § 12's *Window stars*, *Floor sunlight*
 * and *Floor 3-D sunlight* rows. `window-light-probe.mjs` reads the client's modules under node, over laid-out floors
 * and over the floor screen's own scenes of the shipped default.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: a drawing. How the sky and the sunlight look is an eye's.
 */
class TheWindowsCarryTheSkyAndTheSunTest extends TestCase
{
    use HoldsASceneProbeToItsPlants;

    protected const PROBE = 'window-light-probe.mjs';

    public function test_green_the_windows_show_the_night_and_let_in_the_day(): void
    {
        $this->assertProbeGreen();
    }

    /** The scenes a probe's plants are read over are the shipped client's, so the scene's own wiring is planted here. */
    public function test_red_a_scene_that_never_carries_its_sunlight(): void
    {
        $dir = $this->mutatedModules(['../floor/scene.js', 'Object.freeze(daylight(band, planes, walls))', '[]']);
        $legs = $this->probe(['scenes' => $this->lastDrawnScenes(['scene_default'], $dir)], null, __DIR__.'/'.self::PROBE)['legs'];

        $this->assertNotSame([], $legs['scene'], json_encode(array_filter($legs)));
    }

    public static function plants(): array
    {
        $light = '../floor/window-light.js';
        $painter = '../floor/painter.js';
        $rects = '../floor3d/shade-rects.js';
        $shade = '../floor3d/ground-shade.js';

        return [
            'every window shows the same stars' => [$light, 'const k = index * n + i + 1;', 'const k = i + 1;', 'stars'],
            'a moon in every window' => [$light, 'sky.moon && index === Math.floor(count / 2)', 'sky.moon', 'stars'],
            'stars by day' => [$light, 'const n = sky.stars ?', 'const n = phase !== null ?', 'stars'],
            'a star under a mullion' => [$light, 'Math.abs(x - glass.x - glass.w * MULLION.x) < NIGHT.bar', 'false', 'stars'],
            'sunlight in every phase' => [$light, '!sunlit(band.windows[0]?.sky ?? null)', 'band.windows.length === 0', 'sun'],
            'a partition read as a wall across the light\'s way' => [$light, 'const standing = walls.filter((w) => w.y >= foot && w.y <= foot + w.size);', 'const standing = [];', 'sun'],
            'sunlight over a wall across its way' => [$light, '...walls.filter((c) => c.y > foot + c.size && meets(c.x, c.size)).map((c) => c.y),', '', 'sun'],
            'sunlight past the hallway\'s own edge' => [$light, "planes[bay.plane].y + planes[bay.plane].h,\n", '', 'sun'],
            'sunlight from the hallway onto a nearer room' => [$light, '...planes.slice(bay.plane + 1).filter((p) => p.y > foot && meets(p.x, p.w)).map((p) => p.y),', '', 'sun'],
            'sunlight past a partition' => [$light, '.sort((a, b) => a - b);', '.sort((a, b) => a - b).filter((x, i, xs) => i === 0 || i === xs.length - 1);', 'sun'],
            'the 3-D sunlight upright, not slanted' => [$rects, 'shear: slant / (p.z1 - p.z0)', 'shear: 0', 'world'],
            'the 3-D sunlight stronger than its figure' => [$rects, 'turn: 0, round, soft, strength, blend: \'glow\'', 'turn: 0, round, soft, strength: 0.3, blend: \'glow\'', 'world'],
            'the 3-D sunlight not cut at its box' => [$shade, 'r.within === undefined ? floor : [r.within.x0, r.within.z0, r.within.x1, r.within.z1]', 'floor', 'world'],
            'the 3-D sunlight drawn under a rug' => [$shade, 'mesh.renderOrder = -1;', 'mesh.renderOrder = 1;', 'world'],
            'the sunlight never painted' => [$painter, 'scene.daylight.filter((p) => p.plane === n)', '[]', 'paint'],
            'the sunlight painted over the furniture' => [$painter, "class: 'sunlight' }, tiles);", "class: 'sunlight' }, svg);", 'paint'],
            'the sunlight painted under the rugs' => [$painter, "class: 'sunlight' }, tiles);", "class: 'sunlight' }, tiles);\n                tiles.insertBefore(seen, tiles.children.find((c) => c.children[0]?.getAttribute('class') === 'theme-rug') ?? null);", 'paint'],
            'the stars painted under the glass' => [$painter, "node('path', { ...mark, class: 'night-sky' }, g);", "g.insertBefore(node('path', { ...mark, class: 'night-sky' }, g), g.children[0]);", 'paint'],
        ];
    }
}
