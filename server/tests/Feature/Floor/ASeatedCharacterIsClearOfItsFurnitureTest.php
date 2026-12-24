<?php

namespace Tests\Feature\Floor;

use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * **A seated character on the 3-D floor sits on its chair clear of its desk and its chair, sleeps on the desk or leaning
 * back without passing through either, and shows its whole face above its desk** — `docs/design/plan-13033-stage2-3d-floor.md`
 * § 16 (card#15102). `seated-body-probe.mjs` seats every species at a desk of the floor screen's own scene
 * of the shipped default through the shipped `floor3d/seat-fit.js`, reads its points through Three's skinning in every
 * pose a sitter shows, and holds them to the desk, the chair and what stands on the desk, measured off the kit's files;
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

    #[DataProvider('plants')]
    public function test_red_each_plant_reds_its_leg(string $file, string $anchor, string $replacement, string $leg): void
    {
        $this->assertPlantRedsLeg(self::PROBE, self::RUNS, [$file, $anchor, $replacement], $leg);
    }

    /**
     * ⛔ THE REDS — each plant seen red on the leg that names it.
     *
     * @return array<string, array{0: string, 1: string, 2: string, 3: string}>
     */
    public static function plants(): array
    {
        $fit = '../floor3d/seat-fit.js';

        return [
            'the sitter standing on the floor, as it stood before it had a seat (inside its chair and its desk)' => [$fit,
                'const lift = seat - low;', 'const lift = -low;', 'seated'],
            'the sitter on the floor hides its face behind its desk' => [$fit,
                'const lift = seat - low;', 'const lift = -low;', 'face'],
            'the body never seated, its legs hanging into its chair' => [$fit,
                'const seated = (P, lift, shift) => ({ ...P, ...C.SEATED, root: { ...(P.root ?? {}), at: [0, lift / k, shift / k] } });',
                'const seated = (P) => P;', 'seated'],
            'the chair never widened for a wide body (its arms through the body)' => [$fit,
                'Math.max(desk.seat.half, half + CLEARANCE)', 'desk.seat.half', 'seated'],
            'a deep body never moved back from the desk\'s edge' => [$fit,
                'const shift = Math.min(0, slab.back - CLEARANCE - front);', 'const shift = 0;', 'seated'],
            'the forward sleeper slumped at the pose table\'s own pitch, as it did before (its head through the desk)' => [$fit,
                "const pitch = lean === 'forward' ? forward : pitchOf('back') ?? 0;", "const pitch = lean === 'forward' ? 34 : pitchOf('back') ?? 0;", 'seated'],
            'every sitter slumped forward, whether or not its head reaches the desk' => [$fit,
                "return rest !== null && rest <= REST ? 'forward' : 'back';", "return 'forward';", 'rest'],
            'the seat never raised for a low face (the face behind the desk)' => [$fit,
                'const seat = Math.max(SEAT_Y_U, slab.top + FACE_CLEAR - (faceLow - low));', 'const seat = SEAT_Y_U;', 'face'],
            'the chair record\'s seat guessed, not the file\'s' => ['../floor/floor-world.js',
                'seat: Object.freeze({ y: 0.2335 }),', 'seat: Object.freeze({ y: 0.2 }),', 'chair'],
            'the monitor\'s depth guessed, not its file\'s' => ['../floor3d/furniture-placements.js',
                'monitorFrame: 0.264851,', 'monitorFrame: 0.2,', 'chair'],
            'an empty chair pushed out across the floor, away from its desk' => ['../floor/floor-world.js',
                'padFront: seatAt.at.z - CHAIR.back.front * CHAIR_SCALE })', 'padFront: seatAt.at.z - CHAIR.back.front * CHAIR_SCALE - seatAt.w * 2 })', 'empty'],
            'a chair left where its body was fitted when its desk moves' => ['../floor3d/furniture-placements.js',
                'x: desk.chair.at.x + fitted.at.x, y: desk.chair.at.y + fitted.at.y, z: desk.chair.at.z + fitted.at.z', '...fitted.at', 'moved'],
            'a body never fitted again when its desk\'s own chair changed' => ['../floor3d/body-paint.js',
                '(b.fit !== null && b.fit.fits(b.spec.seat))', 'b.fit !== null', 'moved'],
            'a body fitted again at every paint' => ['../floor3d/body-paint.js',
                '(b.fit !== null && b.fit.fits(b.spec.seat))', 'false', 'moved'],
            'a body fitted again when its desk only moved' => [$fit,
                'const [x0, z0] = [placed.chair.at.x, placed.chair.at.z];', 'const [x0, z0] = [0, 0];', 'moved'],
        ];
    }
}
