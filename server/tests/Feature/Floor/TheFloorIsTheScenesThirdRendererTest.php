<?php

namespace Tests\Feature\Floor;

use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * **AT-D3-38's world half** — `docs/design/FLOOR.md` § 11, *the floor in 3-D is the scene's third renderer*:
 * `floor/floor-world.js` lifts the scene the floor screen draws into the stage-1 world and adds no fact
 * (`docs/design/plan-13033-stage2-3d-floor.md` § 3.1, § 8 item 2; card#13033 stage 2 slice 2). The scenes are the
 * harness's own — the floor screen run over the shipped default with `fx-snapshot-4`'s seats, its overflowing run,
 * the interns' cap, a planned floor with a hallway, and the intern-walk, snack and turn-back runs whose walkers are in
 * flight — and `floor-world-probe.mjs` reads the world off each, the interns' seats on their couches included (the
 * couch measured off the kit's file, at one intern and at the cap), and each intern walker's rise onto its seat as it
 * steps back and fall off it as it steps off (card#13033), each piece stood against the wall its tile touches, its
 * model's plan inside its obstacle rect (rule W, the plan's § 15.3), and the couches, the interns and an intern's step
 * read along the way each desk declares its seats face — as drawn, and declared sideways (the plan's § 15.7) — and each desk's
 * screen picture on its monitor's screen face, the face measured off the kit's file.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ THE SCENES ARE BUILT ONCE PER TREE. The world is a pure function of a scene, so a plant in `floor-world.js` is read
 * over the shipped scenes; a plant in the scene's walls (`floor-walls.js`) rebuilds the scenes over the planted tree,
 * because that is where it moves what the world reads — except rule W's reading, which the probe's own fixture reads
 * through the planted `floor-walls.js` directly.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: a drawing. The renderer that draws the world is slice 4's, and its browser leg owns what a
 * viewer sees; the character half of AT-D3-38 (the bodies, the clock) is slices 3 and 5's.
 */
class TheFloorIsTheScenesThirdRendererTest extends TestCase
{
    use DrivesTheScene;

    /**
     * The runs, each with what its scenes are picked for besides its last: `null` the last alone; `walkers` a walker in
     * flight; `doors` an elevator door span; `restroom` a restroom door with a visit on its timeline; `birds` a bird or a
     * ring in flight; `desk` a desk's own row in flight (A5, A11, A24). The walking runs are AT-D3-23's (`fx-elevator`), AT-D3-31's (`fx-intern-walk`), AT-D3-32's
     * (`fx-snack`), AT-D3-33's (`fx-restroom`) and AT-D3-36's (`fx-turn-back`) — replayed so their walks lift to legal
     * points (card#13033 stage 2 slice 5).
     */
    private const RUNS = [
        'scene_default' => null,
        'scene_overflow' => null,
        'interns_cap' => null,
        'frame_planned' => null,
        'leave-stale' => 'doors',
        'return-from-stale' => 'walkers',
        'two-walkers' => 'walkers',
        'crossing' => 'walkers',
        'mass-departure' => 'doors',
        'arrive' => 'walkers',
        'leave-working' => 'walkers',
        'flip' => 'desk',
        'two-interns' => 'walkers',
        'capped-gain' => 'walkers',
        'idle-trip' => 'walkers',
        'busy-trip' => 'walkers',
        'intern-trip' => 'walkers',
        'two-visitors' => 'walkers',
        'idle-visit' => 'restroom',
        'intern-visit' => 'restroom',
        'back-visit' => 'restroom',
        'two-at-the-door' => 'walkers',
        'queue-of-three' => 'walkers',
        'turn-mid-floor' => 'walkers',
        'turn-twice' => 'walkers',
        'turn-from-restroom' => 'walkers',
        'turn-with-interns' => 'walkers',
        'coord' => 'birds',
        'coord_portal' => 'birds',
    ];

    /** How many scenes each picking run hands the probe, spread across the scenes that hold what it is picked for. */
    private const WALKING_SCENES = 3;

    /** @var array<string, list<array<string, mixed>>> the scenes, per tree */
    private static array $scenes = [];

    public function test_green_the_world_is_the_scene_lifted(): void
    {
        $world = $this->world();

        $this->assertSame([], $this->defects($world));

        foreach (['desk', 'placeholder'] as $on) {
            $this->assertEqualsCanonicalizing(['pennant', 'padlock', 'in-tray'], array_keys($world['printed']['props'][$on]), "the scenes stand no such prop at a {$on}");
        }

        $this->assertGreaterThan(0, $world['printed']['straps'], 'the scenes strap no desk');

        foreach (['write', 'none'] as $act) {
            $this->assertArrayHasKey($act, $world['printed']['acts'], "the scenes hold no act of a desk with {$act} on it");
        }
    }

    /**
     * ⛔ THE REDS — each the plan's plant (§ 8 item 2), seen red on the leg that names it.
     *
     * @return array<string, array{0: string, 1: string, 2: string, 3: string, 4: bool}>
     */
    public static function plants(): array
    {
        return [
            'worldOf()\'s z sign flipped — the sitter on the front side' => ['../floor/floor-world.js',
                'z: slab.box.z + (at.y - slab.extent.y) / UNIT,', 'z: slab.box.z - (at.y - slab.extent.y) / UNIT,', 'facing', false],
            'a wall\'s edge and partition swapped' => ['../floor/floor-walls.js',
                "kind: edge ? 'edge' : 'partition' }", "kind: edge ? 'partition' : 'edge' }", 'walls', true],
            'a walker lifted from its start instead of its point now' => ['../floor/floor-world.js',
                'const p = pointAt(walker.effect, tMs);', 'const p = pointAt(walker.effect, 0);', 'walkers', false],
            'a label\'s text re-fitted' => ['../floor/floor-world.js',
                "label('name', name, { text: name.text });", "label('name', name, { text: name.text.slice(0, 6) });", 'labels', false],
            'the status reading the chip\'s word, not the screen\'s' => ['../floor/floor-world.js',
                "text: monitor.lit === 'off' ? null : screenText?.text ?? null,", "text: monitor.lit === 'off' ? null : chip?.text ?? null,", 'status', false],
            'a camera member on the world' => ['../floor/floor-world.js',
                '        slab,
        extent: Object.freeze({ w: slab.box.w, d: slab.box.d }),', '        slab,
        camera: null,
        extent: Object.freeze({ w: slab.box.w, d: slab.box.d }),', 'frame', false],
            'a name\'s anchor given its drawn y for depth' => ['../floor/floor-world.js',
                'return Object.freeze({ x: el.x + el.w / 2, depth: desk.depth_y,', 'return Object.freeze({ x: el.x + el.w / 2, depth: el.y,', 'labels', false],
            'the status stood at its desk\'s front, in front of its sitter' => ['../floor/floor-world.js',
                'anchor: beside(PIN.hang),', 'anchor: Object.freeze({ ...beside(PIN.hang), depth: d.depth_y }),', 'beside', false],
            'the status and the bubble reaching nothing, over their sitter\'s body' => ['../floor/floor-world.js',
                'beside: reach,', 'beside: 0,', 'beside', false],
            'the bubble hanging from the status\'s point, over the status' => ['../floor/floor-world.js',
                'anchor: beside(PIN.stand), model', 'anchor: beside(PIN.hang), model', 'beside', false],
            'the bubble at its 2-D height, apart from the status\'s point' => ['../floor/floor-world.js',
                'anchor: beside(PIN.stand), model', 'anchor: Object.freeze({ ...beside(PIN.stand), height: anchor3d(d.bubble, d).height }), model', 'beside', false],
            'a label beside its sitter moved along the floor\'s x, not the camera\'s right (on the viewer\'s left from behind)' => ['../floor/floor-world.js',
                'return { x: p.x + right.x * reach, y: p.y + anchor.height / UNIT, z: p.z + right.z * reach };', 'return { x: p.x + reach, y: p.y + anchor.height / UNIT, z: p.z };', 'beside', false],
            'a desk\'s chair stood in front of its slab, not behind it with its sitter' => ['../floor/floor-world.js',
                "const chair = part('chair', () => sitterZ);", "const chair = part('chair', () => plan.y + plan.h * 2);", 'parts', false],
            'the pet\'s round bed centred on its foot line, half of it in a walker\'s lane' => ['../floor/floor-world.js',
                'y: s.y + s.h - s.w / 2 }), pose:', 'y: s.y + s.h }), pose:', 'pieces', false],
            'a standing piece placed at its cell\'s top, not its foot' => ['../floor/floor-world.js',
                'return { at: at({ x: cx, y: foot }) };', 'return { at: at({ x: cx, y: s.y }) };', 'pieces', false],
            'rule W\'s anchor ignored, every piece centred on its line (the front-row armchair over the floor\'s edge)' => ['../floor3d/furniture.js',
                "return anchor === 'back' ? -box.min.z : anchor === 'front' ? -box.max.z : null;", 'return null;', 'standing', false],
            'a side piece turned its back to the room' => ['../floor/floor-world.js',
                'turn: left ? Math.PI / 2 : -Math.PI / 2,', 'turn: left ? -Math.PI / 2 : Math.PI / 2,', 'standing', false],
            'a turned body not fitted inside its plan (the side-wall plant and armchair out of their rects)' => ['../floor3d/furniture.js',
                'return plan === null ? 1 : Math.min(1, plan.w / w, plan.d / d);', 'return 1;', 'standing', false],
            'the band\'s row dropped from the walls rule W reads (a top-row piece read free)' => ['../floor/floor-walls.js',
                'const wallAt = (x, y) => y === f.y || bodies.has(`${x}:${y}`);', 'const wallAt = (x, y) => bodies.has(`${x}:${y}`);', 'standing', false],
            'rule W\'s reach widened to the room\'s depth (a free piece read against the band)' => ['../floor/floor-walls.js',
                'for (let y = foot - 2 * T; y >= Math.max(top - T - CENTRING.reach, f.y); y -= T) {', 'for (let y = foot - 2 * T; y >= f.y; y -= T) {', 'standing', false],
            'rule W\'s scan from the foot cell\'s own row (a piece painted with its foot on a wall run read against it, no depth left)' => ['../floor/floor-walls.js',
                'for (let y = foot - 2 * T; y >= Math.max(top - T - CENTRING.reach, f.y); y -= T) {', 'for (let y = foot - T; y >= Math.max(top - T - CENTRING.reach, f.y); y -= T) {', 'standing', false],
            'rule W\'s scan from the picture\'s top (a picture above the band\'s row read free)' => ['../floor/floor-walls.js',
                'for (let y = foot - 2 * T; y >= Math.max(top - T - CENTRING.reach, f.y); y -= T) {', 'for (let y = top; y >= top - T - CENTRING.reach; y -= T) {', 'standing', false],
            'rule W\'s scan from the picture\'s top down, not from the foot up (a picture across a partition stood past it)' => ['../floor/floor-walls.js',
                'for (let y = foot - 2 * T; y >= Math.max(top - T - CENTRING.reach, f.y); y -= T) {', 'for (let y = Math.max(top, f.y); y >= Math.max(top, f.y) - T - CENTRING.reach; y -= T) {', 'standing', false],
            'a side restroom door\'s piece placed without its turn, its front to the floor\'s front beside the wall' => ['../floor/floor-world.js',
                "turn: d.facing === 'right' ? -Math.PI / 2 : Math.PI / 2,", 'turn: 0,', 'pieces', false],
            'a side restroom door\'s lintel left solid, a wall cell standing through the doorway' => ['../floor/floor-world.js',
                'const y = door === undefined ? 0 : door.h / UNIT;', 'const y = 0;', 'restroom', false],
            'the obstacle rule keeping a side door\'s tile, so a walker at its threshold stands in it (the lattice read off obstaclesOf())' => ['../floor/map-tiles.js',
                "(c.kind !== RESTROOM_DOOR.kind || geometryOf(c).facing === 'back')", 'true', 'lattice', false],
            'a standing walker stood a cell back and across from its spot (into its snack table)' => ['../floor/route.js',
                '        return { x: leg.at.x, y: leg.at.y, where, leg: k };', '        return { x: leg.at.x + 48, y: leg.at.y - 64, where, leg: k };', 'lattice', false],
            'the elevator\'s leaves closing after their span, not by its end' => ['../floor/floor-world.js',
                'Object.freeze({ start: d.to - ELEVATOR_DOOR.close, frames: ELEVATOR_DOOR.close, from: 1, to: 0 }),',
                'Object.freeze({ start: d.to, frames: ELEVATOR_DOOR.close, from: 1, to: 0 }),', 'doors', false],
            'a restroom door\'s rect stood from the tile\'s top, not its foot' => ['../floor/floor-world.js',
                'const onTile = (r) => Object.freeze({ x: at(r).x, w: r.w / UNIT, y: (foot - (r.y + r.h)) / UNIT, h: r.h / UNIT });',
                'const onTile = (r) => Object.freeze({ x: at(r).x, w: r.w / UNIT, y: (r.y - d.y) / UNIT, h: r.h / UNIT });', 'restroom', false],
            'A20\'s ring not carried into the world' => ['../floor/floor-world.js',
                "} else if (fx.animation_id === 'A20' && fx.at !== null && fx.at !== undefined) {",
                "} else if (fx.animation_id === 'A20-not' && fx.at !== null && fx.at !== undefined) {", 'effects', false],
            'an intern\'s laptop fade keyed by its seat, not its intern' => ['../floor/floor-world.js',
                "effects.push(Object.freeze({ kind: 'desk', key: fx.animation_id === 'A24' ? fx.intern_key : keyOf(fx), effect: fx }));",
                "effects.push(Object.freeze({ kind: 'desk', key: keyOf(fx), effect: fx }));", 'effects', false],
            'an intern stood on the floor, not on its couch\'s seat (inside the couch)' => ['../floor/floor-world.js',
                'y: topOf(slab) + internLift }),', 'y: topOf(slab) }),', 'seating', false],
            'a couch as wide as its side table\'s rect, its arms over the end interns' => ['../floor/floor-world.js',
                '        const left = p.x - COUCH_MARGIN;
        const right = p.x + (last.x + last.w - first.x) / UNIT + COUCH_MARGIN;', '        const left = at({ x: e.x, y: foot }).x + COUCH_SCALE * COUCH.seat.left;
        const right = at({ x: e.x + e.w, y: foot }).x - COUCH_SCALE * (COUCH.w - COUCH.seat.right);', 'seating', false],
            'the couch\'s seat height guessed, not the model\'s' => ['../floor/floor-world.js',
                'seat: Object.freeze({ y: 0.23,', 'seat: Object.freeze({ y: 0.2,', 'seating', false],
            'a couch as deep as its record at the couch\'s height scale, over its aisle' => ['../floor/floor-world.js',
                '            d: plan.h / UNIT,', '            d: COUCH_SCALE * COUCH.d,', 'seating', false],
            'an intern lifted onto its seat only at its foot, not as it steps back (the pop)' => ['../floor/floor-world.js',
                'const lift = step ? seat.lift * Math.min(1, Math.max(0, (seat.front - along) / seat.front)) : 0;',
                'const lift = step && Math.abs(along) < 1e-6 ? seat.lift : 0;', 'steps', false],
            'an intern never lifted off the floor as it steps onto its seat' => ['../floor/floor-world.js',
                'const lift = step ? seat.lift * Math.min(1, Math.max(0, (seat.front - along) / seat.front)) : 0;',
                'const lift = 0;', 'steps', false],
            'a padlock stood at its desk\'s corner, not in the middle of its strap' => ['../floor/floor-world.js',
                'const along = Math.min(e.x + e.w / 2, plan.x + plan.w);', 'const along = plan.x + plan.w;', 'labels', false],
            'a padlock hung at the monitor\'s height, off its strap' => ['../floor/floor-world.js',
                'height: (strap.at.y - strap.h / 2) * UNIT, pin', 'height: MONITOR_TOP / SCALE, pin', 'labels', false],
            'a strap on the desk\'s back, where its sitter\'s knees are' => ['../floor/floor-world.js',
                'y: down(stuck.y + stuck.h / 2), z: front.z', 'y: down(stuck.y + stuck.h / 2), z: back.z', 'straps', false],
            'a strap laid on the floor' => ['../floor/floor-world.js',
                'y: down(stuck.y + stuck.h / 2), z', 'y: 0, z', 'straps', false],
            'no strap on a desk that is stuck' => ['../floor/floor-world.js',
                "            strap,\n", "            strap: null,\n", 'straps', false],
            'an in-tray labelled twice' => ['../floor/floor-world.js',
                "for (const e of of('prop')) {", "for (const e of of('prop').flatMap((prop) => (prop.member === 'in_tray' ? [prop, prop] : [prop]))) {", 'labels', false],
            'an in-tray hung at the monitor\'s height, not stood on the floor' => ['../floor/floor-world.js',
                'height: 0, pin: PIN.foot', 'height: MONITOR_TOP / SCALE, pin: PIN.foot', 'labels', false],
            'a prop read as on the floor by comparing its foot with its desk\'s, two sums' => ['../floor/floor-world.js',
                'height: 0, pin: PIN.foot', 'height: e.y + e.h >= plan.y + plan.h ? 0 : MONITOR_TOP / SCALE, pin: PIN.foot', 'labels', false],
            'a pennant that extends over the facts' => ['../floor/floor-world.js', 'away: -1, x: along', 'away: 1, x: along', 'labels', false],
            'the facts hung from their column\'s middle' => ['../floor/floor-world.js', 'x: column.x, away: 1', 'away: 1', 'labels', false],
            'a pennant hung by its left edge' => ['../floor/floor-world.js',
                'depth: d.depth_y, beside: null, pin: PIN.centre };', 'depth: d.depth_y, beside: null, pin: { x: 0, y: 0.5 } };', 'labels', false],
            'a prop hung by its left edge at a placeholder desk alone' => ['../floor/floor-world.js',
                'depth: d.depth_y, beside: null, pin: PIN.centre };', 'depth: d.depth_y, beside: null, pin: { ...PIN.centre, ...(d.placeholder ? { x: 0 } : {}) } };', 'labels', false],
            'a prop stood on the floor at a placeholder desk alone' => ['../floor/floor-world.js',
                'x: along, height: MONITOR_TOP / SCALE })', 'x: along, height: d.placeholder ? 0 : MONITOR_TOP / SCALE })', 'labels', false],
            'a work act\'s prop with no label' => ['../floor/floor-world.js',
                "for (const e of of('prop')) {", "for (const e of of('prop').filter((prop) => prop.member !== 'act')) {", 'labels', false],
            'a work act\'s prop on the viewer\'s right, over its sitter\'s words' => ['../floor/floor-world.js',
                'beside: -reach, pin: PIN.left', 'beside: reach, pin: PIN.stand', 'labels', false],
            'a couch not turned to its desk\'s seat facing' => ['../floor/floor-world.js',
                '            d: plan.h / UNIT,
            turn,', '            d: plan.h / UNIT,
            turn: 0,', 'seating', false],
            'the turn dropped from the couch\'s placement, the sofa stood facing the floor\'s front' => ['../floor3d/furniture-placements.js',
                'd: couch.d, turn: couch.turn });', 'd: couch.d });', 'seating', false],
            'an intern\'s turn left 0, not its seat\'s facing' => ['../floor/floor-world.js',
                '                h: e.h / UNIT,
                turn,', '                h: e.h / UNIT,
                turn: 0,', 'seating', false],
            'an intern\'s step read down the screen, not along its seat\'s facing' => ['../floor/floor-world.js',
                '    const along = seat === null ? 0 : (p.x - seat.foot.x) * seat.facing.x + (p.y - seat.foot.y) * seat.facing.y;
    const across = seat === null ? 0 : (p.x - seat.foot.x) * seat.facing.y - (p.y - seat.foot.y) * seat.facing.x;',
                '    const along = seat === null ? 0 : p.y - seat.foot.y;
    const across = seat === null ? 0 : p.x - seat.foot.x;', 'steps', false],
            'a bird flown along the chord, its arc\'s lift dropped' => ['../floor/floor-world.js',
                'y: lerp(bird.from.y, bird.to.y) + bird.lift * 4 * u * (1 - u),', 'y: lerp(bird.from.y, bird.to.y),', 'birds', false],
            'the cab as deep as it is wide' => ['../floor/floor-world.js',
                'const [w, d, h] = [door.w, cmU(CAB.d), door.h];', 'const [w, d, h] = [door.w, door.w, door.h];', 'cab', false],
            'the cab at its own size behind the doorway, its corners behind the band' => ['../floor/floor-world.js',
                'const [w, d, h] = [door.w, cmU(CAB.d), door.h];', 'const [w, d, h] = [cmU(CAB.w), cmU(CAB.d), Math.min(cmU(CAB.h), ROOM_H_U)];', 'cab', false],
            'the cab stood in front of the band, not behind it' => ['../floor/floor-world.js',
                'const room = Object.freeze({ x: door.x, y: 0, z: z - d, w, h, d });', 'const room = Object.freeze({ x: door.x, y: 0, z, w, h, d });', 'cab', false],
            'the cab started at the leaves\' seam, not the doorway\'s left jamb' => ['../floor/floor-world.js',
                'cab: cabRoom({ x: at({ x: band.elevator.x, y: top }).x,', 'cab: cabRoom({ x: at({ x: band.elevator.seam, y: top }).x,', 'cab', false],
            'the handrail\'s height at the door view\'s scale, not fitted to the doorway' => ['../floor/floor-world.js',
                'const y = rail.y * up - s / 2;', 'const y = cmU(rail.y) - s / 2;', 'cab', false],
            'a handrail stood off the outside of its wall' => ['../floor/floor-world.js',
                'box(wall + into * off - s / 2, y,', 'box(wall - into * off - s / 2, y,', 'cab', false],
            'the rear handrail stood at the open front, not the rear wall' => ['../floor/floor-world.js',
                'room.z + rearOff - s / 2', 'z - rearOff - s / 2', 'cab', false],
            'no rear handrail' => ['../floor/floor-world.js',
                "            box(rearPosts[0], y, room.z + rearOff - s / 2, rearPosts[1] - rearPosts[0], s, s),\n", '', 'cab', false],
            'a rider stepping in the cab carried past its far wall' => ['../floor/route.js',
                'return { x: step.from.x + (step.to.x - step.from.x) * u, y: step.from.y + (step.to.y - step.from.y) * u, where, leg: k };',
                'return { x: step.from.x + (step.to.x - step.from.x) * u, y: step.from.y + (step.to.y - step.from.y) * u - 200, where, leg: k };', 'cab', false],
            'a rider hidden the moment it leaves the floor (the cab drawn empty as its leaves close)' => ['../floor/floor-world.js',
                "const shown = p.where === 'floor' || (ride !== null && tMs >= ride.from && tMs < ride.to);", "const shown = p.where === 'floor';", 'cab', false],
            'a rider kept in the cab once its leaves have shut (riding on, seen through the band)' => ['../floor/floor-world.js',
                "const shown = p.where === 'floor' || (ride !== null && tMs >= ride.from && tMs < ride.to);", "const shown = p.where !== 'inside';", 'cab', false],
            'the cab span read from the cab legs\' starts alone (a boarder gone as its last leg begins)' => ['../floor/route.js',
                'to: Math.max(...legs.map((l) => l.start + l.frames)) * I,', 'to: Math.max(...legs.map((l) => l.start)) * I,', 'cab', false],
            'a desk\'s screen stood upright a few hundredths in front of its monitor, the face leaning back behind it' => ['../floor3d/monitor-screen.js',
                'return fitted(BOX, monitorPlacement(desk)).multiply(FACE);',
                'return new Matrix4().makeTranslation(desk.parts.monitor.at.x, desk.slab.top + desk.parts.monitor.h * 0.34, desk.parts.monitor.at.z - 0.06).multiply(new Matrix4().makeRotationY(Math.PI)).multiply(new Matrix4().makeScale(desk.parts.monitor.w * 0.82, desk.parts.monitor.h * 0.38, 1));', 'screens', false],
            'a desk\'s screen lifted a hair off its monitor\'s face' => ['../floor3d/monitor-screen.js',
                '.setPosition(centre);', '.setPosition(centre.addScaledVector(out, 0.004));', 'screens', false],
            'the monitor\'s screen face recorded wider than its file\'s' => ['../floor3d/monitor-screen.js',
                'bottomRight: [0.38591232895851135,', 'bottomRight: [0.40591232895851135,', 'screens', false],
            'the birdhouse\'s picture row read as depth, not height' => ['../floor/floor-world.js',
                'const onWall = (p) => Object.freeze({ x: at(p).x, y: (top - p.y + BIRD_LIFT) / UNIT, z: slab.box.z + BIRD_DEPTH });',
                'const onWall = (p) => Object.freeze({ x: at(p).x, y: DESK_H_U + BIRD_LIFT / UNIT, z: at(p).z });', 'birds', false],
        ];
    }

    /**
     * The bodies' routes the scenes must hold, so a green over them read every one: a seated character, an intern on its
     * couch, a seat and an intern walking to and from the elevator, and each on a snack and a restroom break.
     */
    private const IDENTITY_ROUTES = ['desk', 'stool', 'A1', 'A2', 'A10 intern', 'A25', 'A25 intern', 'A26', 'A26 intern'];

    /**
     * ⛔ ONE CHARACTER IN BOTH VIEWS — every body the 2-D painter draws and the 3-D floor builds over these scenes is the
     * same character, field by field (`character-identity-probe.mjs`): the operator saw a seat's interns wear its own body
     * in 3-D, where 2-D kept them off it — and, since card#13258, every intern is drawn in both in its delivered species.
     */
    public function test_green_one_character_in_both_views(): void
    {
        $answer = $this->identity();

        $this->assertSame([], $this->defects($answer));
        $this->assertSame([], array_values(array_diff(self::IDENTITY_ROUTES, array_keys($answer['printed']['routes']))),
            'a route the scenes hold no body on was read for nothing: '.json_encode($answer['printed']['routes']));
        $this->assertSame($answer['printed']['bodies'], $answer['printed']['compared'], 'a body was not compared across the views');
        // card#13258: every intern the scenes hold is delivered a species apart from its key's own draw, so a view that
        // re-drew one from its key would be seen by the delivered leg.
        $this->assertGreaterThan(0, $answer['printed']['delivered']['interns'], 'the scenes hold no intern — the delivered leg reads nothing');
        $this->assertSame($answer['printed']['delivered']['interns'], $answer['printed']['delivered']['apart'],
            'an intern of the scenes is delivered its key\'s own draw, where a re-draw from the key is invisible: '.json_encode($answer['printed']['delivered']));
    }

    /**
     * A seat object with no delivered species, and an intern with none, are § 9 F14's in both views — no body for either,
     * never the key's own draw and never the seat's, each reported under its own asset — and the 3-D guard that keeps it
     * so is seen red when it is planted away (`recipe()` draws the key's own body for an absent species).
     */
    public function test_a_character_with_no_species_has_no_body_in_either_view(): void
    {
        // The first scene with a desk that draws a character and seats an intern, that desk's seat object stripped.
        [$scene, $d] = (function (): array {
            foreach ($this->scenes(null) as $scene) {
                foreach ($scene['scene']['desks'] as $d => $desk) {
                    $kinds = array_column($desk['elements'], 'kind');

                    if (in_array('character', $kinds, true) && in_array('stool', $kinds, true)) {
                        return [$scene, $d];
                    }
                }
            }

            $this->fail('no scene holds a desk with a character and an intern — the leg reads nothing');
        })();
        $desk = &$scene['scene']['desks'][$d];
        $owed = [];

        foreach ($desk['elements'] as &$e) {
            if ($e['kind'] === 'character') {
                $e['species'] = null;
                $owed[] = 'character:'.$desk['key'];
            }

            if ($e['kind'] === 'stool') {
                $e['species'] = null;
                $owed[] = 'intern:'.$e['key'];
            }
        }
        unset($e, $desk);

        $script = __DIR__.'/character-identity-probe.mjs';
        $answer = $this->probe(['scenes' => [$scene]], null, $script);

        $this->assertSame([], $this->defects($answer));

        foreach (['2d', '3d'] as $view) {
            $this->assertSame([], array_values(array_diff($owed, $answer['printed']['failed'][$view])), "the {$view} view did not report every character with no species");
        }

        $planted = $this->probe(['scenes' => [$scene]], $this->mutatedModules(['../floor3d/body-paint.js',
            "if (typeof spec.species !== 'string') {", 'if (false) {']), $script)['legs'];

        $this->assertNotSame([], $planted['coverage'], 'the plant did not red the coverage leg: '.json_encode(array_filter($planted)));
    }

    /**
     * The identity probe's answer over the shipped scenes.
     *
     * @return array{legs: array<string, list<string>>, printed: array<string, mixed>}
     */
    private function identity(): array
    {
        return $this->probe(['scenes' => $this->scenes(null)], null, __DIR__.'/character-identity-probe.mjs');
    }

    #[DataProvider('plants')]
    public function test_red_each_plant_reds_its_leg(string $file, string $anchor, string $replacement, string $leg, bool $rebuild): void
    {
        $dir = $this->mutatedModules([$file, $anchor, $replacement]);
        $legs = $this->world($dir, $rebuild ? $dir : null)['legs'];

        $this->assertNotSame([], $legs[$leg], "the plant did not red the {$leg} leg: ".json_encode(array_filter($legs)));
    }

    /**
     * The probe's answer over the scenes of `$sceneDir`'s tree (the shipped one by default), its world module `$dir`'s.
     *
     * @return array{legs: array<string, list<string>>, printed: array<string, mixed>}
     */
    private function world(?string $dir = null, ?string $sceneDir = null): array
    {
        return $this->probe(['scenes' => $this->scenes($sceneDir)], $dir, __DIR__.'/floor-world-probe.mjs');
    }

    /** @return list<array<string, mixed>> */
    private function scenes(?string $dir): array
    {
        $tree = $dir ?? 'shipped';

        if (isset(self::$scenes[$tree])) {
            return self::$scenes[$tree];
        }

        $scenes = [];

        foreach (self::RUNS as $run => $pick) {
            $renders = $this->floorRun($run, $dir)['floor_renders'];
            $drawn = array_values(array_filter(array_keys($renders), fn (int $i): bool => is_array($renders[$i]['frame']['scene'] ?? null)));

            $this->assertNotSame([], $drawn, "[{$run}] no frame drew a scene");

            $picked = [end($drawn)];

            if ($pick !== null) {
                $holds = fn (array $scene): bool => match ($pick) {
                    'walkers' => array_filter($scene['effects'], static fn (array $fx): bool => ($fx['legs'] ?? []) !== []) !== [],
                    'doors' => ($scene['doors'] ?? []) !== [],
                    'restroom' => array_filter($scene['restroom_doors'] ?? [], static fn (array $d): bool => $d['leaf'] !== []) !== [],
                    'birds' => array_filter($scene['effects'], static fn (array $fx): bool => in_array($fx['animation_id'], ['A19', 'A20', 'A22'], true)) !== [],
                    'desk' => array_filter($scene['effects'], static fn (array $fx): bool => in_array($fx['animation_id'], ['A5', 'A11', 'A24'], true)) !== [],
                };
                $holding = array_values(array_filter($drawn, fn (int $i): bool => $holds($renders[$i]['frame']['scene'])));

                $this->assertNotSame([], $holding, "[{$run}] no scene holds {$pick} — the run was not read for what it is here for");

                for ($k = 0; $k < self::WALKING_SCENES; $k++) {
                    $picked[] = $holding[intdiv($k * (count($holding) - 1), max(1, self::WALKING_SCENES - 1))];
                }
            }

            foreach (array_unique($picked) as $i) {
                $scenes[] = ['run' => $run, 'i' => $i, 'walking' => $pick === 'walkers', 'scene' => $renders[$i]['frame']['scene']];
            }
        }

        // no run holds a desk stuck on its account, whose strap lies across the desk where the pennant stands past it
        $scenes[] = ['run' => 'stuck on the account', 'i' => 0, 'walking' => false, 'scene' => $this->stuckScene($dir)];
        // and none draws every desk as its placeholder, or stands one at a height that is no whole pixel
        $scenes[] = ['run' => 'waiting, no furniture', 'i' => 0, 'walking' => false, 'scene' => $this->sceneOf('scene_default_theme_fails', $dir)];
        $scenes[] = ['run' => 'stuck on the account, no furniture', 'i' => 0, 'walking' => false, 'scene' => $this->stuckScene($dir, ['theme:studio'])];
        $scenes[] = ['run' => 'a desk at a fractional y', 'i' => 0, 'walking' => false, 'scene' => $this->fractionalScene($dir)];

        return self::$scenes[$tree] = $scenes;
    }

    /**
     * The shipped default's first desk alone, stood at y 240.007 as `placeDesk()` stands one — each of its heights the y and
     * the height's offset in the box — where the desk's foot and its in-tray's, equal on paper, are sums that differ in
     * floating point (the plant that compares the two reds on it).
     *
     * @return array<string, mixed>
     */
    private function fractionalScene(?string $dir): array
    {
        $scene = $this->sceneOf('scene_default', $dir);
        $desk = $scene['desks'][0];
        $from = $desk['box']['y'];

        array_walk_recursive($desk, static function (mixed &$value, int|string $key) use ($from): void {
            if (in_array($key, ['y', 'depth_y', 'anchor_y', 'bubble_bottom'], true)) {
                $value = 240.007 + ($value - $from);
            }
        });

        return [...$scene, 'desks' => [[...$desk, 'seat_facing' => $scene['desks'][0]['seat_facing']]], 'rugs' => []];
    }

    /**
     * @param  array{legs: array<string, list<string>>}  $world
     * @return list<string>
     */
    private function defects(array $world): array
    {
        return array_merge(...array_values($world['legs']));
    }
}
