<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * AT-D3-25's RE-LAID HALF — `docs/design/FLOOR.md` § 10.6's *The desk, re-laid*, built at Appendix B row 20
 * (card#11046): the desk's rects, the chair and the side table at every desk with art, the paint order of
 * § 10.6's rule 2, the bare-text half of its rule 3, the screen type role and its ink, and the one anchor —
 * and since card#11468 the facts plate (its paint order and that the facts column meets no art), the anchor's
 * height below every plate, and § 5.1's thought bubble as painted: its trail and its cloud.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ THE RECTS ARE READ OUT OF § 10.6's TABLE, NEVER WRITTEN HERE. Each row of the table states an element's
 * rect at the box; this test parses those rows and holds the scene's own rects to them, so the table and the
 * layout are two homes held equal and neither is a copy this file keeps.
 *
 * ⛔ THE PAINT ORDER IS READ OFF WHAT THE PAINTER PAINTS (`painter-probe.mjs`, which consumes the painted
 * nodes in element order and reds when a fact's node precedes an art node), and the ink off what the
 * painter's stylesheet names — `public/css/mezzanine.css`'s tokens, through `painter.js`'s rules.
 *
 * Every RED is planted in the shipped module the defect would live in, a mutated copy of the tree.
 */
class TheDeskIsReLaidTest extends TestCase
{
    use DrivesTheScene;

    private const SHIPPED = 'scene_default';

    private const CAP = 'interns_cap';

    /** § 10.6's art elements and the character; every other element of a desk is a fact. */
    private const ART = ['chair', 'character', 'desk-sprite', 'monitor-frame', 'desk-props', 'side-table'];

    /**
     * The facts column, which meets no art (§ 10.6's rule 3, card#11468): the facts plate, the facts on it — whose
     * backdrop is the plate — and the one bare text left on the floor, the *+N more* tag.
     */
    private const OFF_ART = ['facts-plate', 'label', 'currency', 'lag', 'gauge-bar', 'gauge-pct', 'badge', 'flag', 'quiet-age', 'stool-more'];

    /** § 10.6's table's element names → the layout's element kinds. */
    private const TABLE_KINDS = [
        'the character' => 'character', 'the chair' => 'chair', 'the desk' => 'desk-sprite',
        "the monitor's frame" => 'monitor-frame', 'the screen' => 'monitor', "the screen's text" => 'monitor-text',
        'the desk props' => 'desk-props', 'the side table' => 'side-table',
    ];

    // ── GREEN ─────────────────────────────────────────────────────────────────────────────────────

    public function test_green_the_table_leg(): void
    {
        foreach ([self::SHIPPED, self::CAP] as $run) {
            $this->assertSame([], $this->tableDefects($this->sceneOf($run)), "[{$run}] the table leg");
        }
    }

    public function test_green_the_paint_order_leg(): void
    {
        $run = $this->painterRun();

        $this->assertGreaterThan(0, $run['painted'], 'the painter probe read no painted node');
        $this->assertSame([], $this->orderDefects($run));
    }

    public function test_green_the_bare_text_leg(): void
    {
        foreach ([self::SHIPPED, self::CAP] as $run) {
            $this->assertSame([], $this->bareDefects($this->sceneOf($run)), "[{$run}] the facts-off-art leg");
        }
    }

    public function test_green_the_plate_and_bubble_legs(): void
    {
        $run = $this->painterRun();

        $this->assertGreaterThan(0, $run['bubbles'], 'the painter probe painted no bubble — the bubble leg read nothing');
        $this->assertSame([], $this->plateDefects($run));
        $this->assertSame([], $this->bubbleDefects($run));
    }

    public function test_green_the_anchor_height_leg(): void
    {
        foreach ([self::SHIPPED, self::CAP] as $run) {
            $this->assertSame([], $this->anchorHeightDefects($this->sceneOf($run)), "[{$run}] the anchor-height leg");
        }
    }

    public function test_green_the_screen_leg(): void
    {
        foreach ([self::SHIPPED, self::CAP] as $run) {
            $this->assertSame([], $this->screenDefects($this->sceneOf($run)), "[{$run}] the screen leg");
        }

        $this->assertSame([], $this->inkDefects($this->jsRoot().'/floor/painter.js'));
        $this->assertSame([], $this->plateInkDefects($this->jsRoot().'/floor/painter.js'));
    }

    // ── RED ───────────────────────────────────────────────────────────────────────────────────────

    public function test_red_art_painted_over_a_fact(): void
    {
        foreach ([
            'the chair emitted after the screen text' => ["        rect('chair', 'character', R.chair, { pose: desk.pose, unconfirmed: desk.unconfirmed, occupied: desk.character, doc: doc('chair') });\n", '',
                "    // Q4 (a): the chip reads the model's glyph", "    if (!ctx.placeholder) { rect('chair', 'character', R.chair, { pose: desk.pose, unconfirmed: desk.unconfirmed, occupied: desk.character }); }\n    // Q4 (a): the chip reads the model's glyph"],
            "today's order, the side table after the flag" => ["        rect('side-table', 'side_table', R['side-table'], {", "        false && rect('side-table', 'side_table', R['side-table'], {",
                '    // § 8: one sprite per intern, in front of the side table', "    if (!ctx.placeholder) { rect('side-table', 'side_table', R['side-table'], { seats: 4, seat_at: slots.slice(0, 4).map((slot) => ({ dx: slot.x - R['side-table'].x, dy: slot.y + slot.h - SEAT_H - R['side-table'].y })), seat: { w: STOOL_W, h: SEAT_H } }); }\n    // § 8: one sprite per intern, in front of the side table"],
        ] as $what => [$from1, $to1, $from2, $to2]) {
            $dir = $this->mutatedModules(['../floor/desk-layout.js', $from1, $to1]);
            $this->mutateAgain($dir, '../floor/desk-layout.js', $from2, $to2);

            $this->assertNotSame([], $this->orderDefects($this->painterRun(dirname($dir))), "RED ({$what}) did not fail the paint-order leg");
        }
    }

    public function test_red_a_rect_that_is_not_the_tables(): void
    {
        foreach ([
            // The frame's rect is `desk-geometry.js`'s `monitorFrame()`, which `deskRects()` and the cab's door view both read.
            'the frame 4 px further left' => ['../floor/desk-geometry.js', 'return { x: slab.x + slab.w - 96, y: slab.y - 46, w: 96, h: 46 };', 'return { x: slab.x + slab.w - 100, y: slab.y - 46, w: 96, h: 46 };', 'monitor-frame'],
            'the creature centred again' => ['../floor/desk-layout.js', 'const sitter = desk.x + desk.w / 3 - cw / 2;', 'const sitter = mid - cw / 2;', 'character'],
        ] as $what => [$file, $from, $to, $kind]) {
            $defects = $this->tableDefects($this->sceneOf(self::SHIPPED, $this->mutatedModules([$file, $from, $to])));

            $this->assertNotSame([], array_filter($defects, fn (string $d): bool => str_contains($d, "`{$kind}`")), "RED ({$what}) did not fail the table leg on `{$kind}`");
        }
    }

    public function test_red_a_facts_row_over_the_table(): void
    {
        // The stack laid from 40 px BELOW the top of the interns' rows rather than above them, down onto the side table
        // (card#11468; card#12444 anchored the stack above the back row, whose top is above the table's).
        $dir = $this->mutatedModules(['../floor/desk-layout.js',
            'const bottom = table.y - 2 - FACTS_PLATE_PAD_Y;', 'const bottom = table.y + 40 - FACTS_PLATE_PAD_Y;']);
        $defects = $this->bareDefects($this->sceneOf(self::SHIPPED, $dir));

        foreach (['facts-plate', 'quiet-age'] as $kind) {
            $this->assertNotSame([], array_filter($defects, fn (string $d): bool => str_contains($d, "`{$kind}` meets the art `side-table`")),
                "RED (the facts stack over the side table) did not fail the facts-off-art leg on `{$kind}`");
        }
    }

    public function test_red_the_plate_painted_after_a_fact(): void
    {
        $dir = $this->mutatedModules(['../floor/desk-layout.js', '        elements.splice(plateAt, 0, {', '        elements.push({']);

        $this->assertNotSame([], $this->plateDefects($this->painterRun(dirname($dir))),
            'RED (the facts plate emitted after the facts) did not fail the plate-order leg');
    }

    public function test_red_the_trail_missing_or_not_growing(): void
    {
        foreach ([
            'the trail not painted' => ['../floor/painter.js', "                node('circle', { cx: c.x, cy: c.y, r: c.r, class: 'bubble-trail' }, group);\n", '', 'paints 0 circles'],
            'two circles only' => ['../floor/desk-layout.js', 'export const TRAIL_RADII = Object.freeze([2, 3, 4]);', 'export const TRAIL_RADII = Object.freeze([2, 3]);', 'paints 2 circles'],
            'largest at the creature' => ['../floor/desk-layout.js', 'export const TRAIL_RADII = Object.freeze([2, 3, 4]);', 'export const TRAIL_RADII = Object.freeze([4, 3, 2]);', 'does not grow'],
            'one size' => ['../floor/desk-layout.js', 'export const TRAIL_RADII = Object.freeze([2, 3, 4]);', 'export const TRAIL_RADII = Object.freeze([3, 3, 3]);', 'does not grow'],
        ] as $what => [$file, $from, $to, $says]) {
            $dir = $this->mutatedModules([$file, $from, $to]);

            $this->assertNotSame([], array_filter($this->bubbleDefects($this->painterRun(dirname($dir))), fn (string $d): bool => str_contains($d, $says)),
                "RED ({$what}) did not fail the bubble leg with «{$says}»");
        }
    }

    public function test_red_a_trail_circle_on_the_creature(): void
    {
        $dir = $this->mutatedModules(['../floor/desk-layout.js', '    let y = top;', '    let y = top + 8 + TRAIL_GAP;']);

        $this->assertNotSame([], array_filter($this->bubbleDefects($this->painterRun(dirname($dir))), fn (string $d): bool => str_contains($d, "meets the character's")),
            'RED (the trail started 8 px inside the character\'s head) did not fail the bubble leg');
    }

    /**
     * card#12444, the operator's ruling of 2026-10-27 (*"anchor the bubble to the character. If necessary, add another
     * bubble to extend the height"*): the bubble set back in the box's top band leaves its character, and a trail held at
     * its normal reach stops short of a bubble set higher.
     */
    public function test_red_the_bubble_off_its_character_or_the_trail_short_of_it(): void
    {
        foreach ([
            "the bubble back in the box's top band" => ['../floor/scene.js', '            anchor: { x: centre, y: desk.bubble_bottom },', '            anchor: { x: centre, y: desk.box.y + 2 * LINE + 2 * BUBBLE_PAD },', 'not set on its character'],
            // 22 px, the trail's least reach (`TRAIL_REACH`), written as its figure so the plant reads alone
            'the trail at its least reach whatever the bubble' => ['../floor/scene.js', '            trail: trailCircles(foot.x, foot.y, rect.y + rect.h),', '            trail: trailCircles(foot.x, foot.y, foot.y - 22),', 'does not reach the bubble'],
            // the seat's ruling of the same day: the trail starts at the character's drawn head, not its frame's top
            'the trail started at the frame\'s top' => ['../floor/scene.js', '        return { crest: ctx.crest(model.seat_id, at), clear: ctx.headClear(model.seat_id, at) };', '        return { crest: 0, clear: ctx.headClear(model.seat_id, at) };', 'does not reach the head'],
            // card#12446 (the operator's *"The bubble can also be lowered"*): a bubble left where card#12444 set it, at the
            // character's frame whatever its face, is not set as low as the face allows
            'the bubble not lowered to the face' => ['../floor/desk-layout.js', '    const bottom = head === null', '    const bottom = head === null || true', 'not set on its character'],
        ] as $what => [$file, $from, $to, $says]) {
            $dir = $this->mutatedModules([$file, $from, $to]);

            $this->assertNotSame([], array_filter($this->bubbleDefects($this->painterRun(dirname($dir))), fn (string $d): bool => str_contains($d, $says)),
                "RED ({$what}) did not fail the bubble leg with «{$says}»");
        }
    }

    /**
     * card#12444, plan § 15.7: the layout emits the interns back seats first, each foot line left to right, so a nearer
     * intern is drawn over a farther one; emitted in slot order — each couch's front seat before the seat behind it — the
     * painter probe names it.
     */
    public function test_red_the_interns_painted_front_row_first(): void
    {
        $dir = $this->mutatedModules(['../floor/desk-layout.js', '.sort(([, a], [, b]) => slots[b].row - slots[a].row || slots[a].x - slots[b].x)', '.sort(([, a], [, b]) => a - b)']);

        $this->assertNotSame([], array_filter($this->painterRun(dirname($dir))['defects'], fn (string $d): bool => str_contains($d, 'not painted back row first')),
            'RED (the interns emitted in slot order, the front row first) did not fail the paint-order check');
    }

    public function test_red_the_cloud_escaping_its_box(): void
    {
        // The puffs centred on the rect's own edge rather than the inset one: every crown leaves the rect.
        $dir = $this->mutatedModules(['../floor/desk-layout.js',
            '    const [x0, y0, x1, y1] = [rect.x + p, rect.y + p, rect.x + rect.w - p, rect.y + rect.h - p];',
            '    const [x0, y0, x1, y1] = [rect.x, rect.y, rect.x + rect.w, rect.y + rect.h];']);
        $defects = $this->painterRun(dirname($dir))['defects'];

        $this->assertNotSame([], array_filter($defects, fn (string $d): bool => str_contains($d, "the bubble's cloud leaves the bubble's rect")),
            'RED (the cloud past its rect) did not fail the bubble leg');
        $this->assertNotSame([], array_filter($defects, fn (string $d): bool => str_contains($d, "a painted path (bubble)") && str_contains($d, "leaves the desk's box")),
            'RED (the cloud past its rect) did not fail the probe\'s containment on the desk\'s box');
    }

    public function test_red_the_anchor_back_at_the_box_mid_height(): void
    {
        $dir = $this->mutatedModules(['../floor/scene.js',
            '    return Object.freeze({ x: desk.anchor_x, y: desk.anchor_y });', '    return Object.freeze({ x: desk.anchor_x, y: desk.box.y + desk.box.h / 4 });']);

        // a quarter of the box's height: inside the plate's rows (card#12444's taller box put its mid-height under them)
        $this->assertNotSame([], $this->anchorHeightDefects($this->sceneOf(self::SHIPPED, $dir)),
            'RED (the thread anchor up in the box, inside the plate\'s rows) did not fail the anchor-height leg');
    }

    public function test_red_the_tables_seats_and_feet(): void
    {
        foreach ([
            'the empty table with no seats' => ['const seats = Math.max(SIDE_TABLE_SEATS, desk.side_table.seats);', 'const seats = desk.side_table.seats;', 'seats'],
            'the table 4 px short of the couches\' near ends' => ['const table = { x: reach.x, y: reach.y, w: W - reach.x, h: reach.h };', 'const table = { x: reach.x, y: reach.y, w: W - reach.x, h: reach.h - 4 };', '`side-table` has h'],
            'the seats a pixel above the desk\'s foot line' => ['COUCH_FOOTPRINT.front - STOOL_W / 2, y: foot - STOOL_H,', 'COUCH_FOOTPRINT.front - STOOL_W / 2, y: foot - STOOL_H - 1,', 'does not end on its couch\'s foot line'],
        ] as $what => [$from, $to, $says]) {
            $defects = $this->tableDefects($this->sceneOf(self::CAP, $this->mutatedModules(['../floor/desk-layout.js', $from, $to])));

            $this->assertNotSame([], array_filter($defects, fn (string $d): bool => str_contains($d, $says)), "RED ({$what}) did not fail the table leg");
        }
    }

    public function test_red_the_plate_in_the_facts_ink(): void
    {
        $dir = $this->mutatedModules(['../floor/painter.js', '.facts-plate{fill:var(--scene-plate);', '.facts-plate{fill:var(--scene-ink);']);

        $this->assertNotSame([], $this->plateInkDefects(dirname($dir).'/floor/painter.js'),
            'RED (the facts plate filled in the facts\' ink) did not fail the plate leg\'s contrast');
    }

    public function test_red_the_screen_text_in_the_facts_role(): void
    {
        $dir = $this->mutatedModules(['../floor/desk-layout.js', "{ role: 'screen', lit: desk.monitor.lit }", '{ lit: desk.monitor.lit }']);

        $this->assertNotSame([], array_filter($this->screenDefects($this->sceneOf(self::SHIPPED, $dir)), fn (string $d): bool => str_contains($d, 'role')),
            'RED (the screen text drawn in the fact role) did not fail the screen leg');
    }

    public function test_red_the_anchor_left_behind(): void
    {
        // The art column's centre — where the tail stood before row 20 — restored for the bubble's trail.
        $dir = $this->mutatedModules(['../floor/desk-layout.js', '    const x = head.x + head.w / 2;', '    const x = ART_W / 2;']);

        $this->assertNotSame([], array_filter($this->screenDefects($this->sceneOf(self::SHIPPED, $dir)), fn (string $d): bool => str_contains($d, 'anchor')),
            'RED (the bubble\'s trail back on the art column\'s centre) did not fail the anchor half of the screen leg');
    }

    // ── the legs ──────────────────────────────────────────────────────────────────────────────────

    /**
     * § 10.6's table, parsed: element name → [x, y, w|null, h|null].
     *
     * @return array<string, array{0: int, 1: int, 2: ?int, 3: ?int}>
     */
    private function table(): array
    {
        $doc = (string) file_get_contents(__DIR__.'/../../../../docs/design/FLOOR.md');
        $start = strpos($doc, '#### The desk, re-laid');
        $this->assertNotFalse($start, '§ 10.6 has no *The desk, re-laid* subsection');
        $section = substr($doc, $start, (int) strpos($doc, '**How a desk', $start) - $start);
        $rows = [];

        // decimals admitted: card#12444's character rect is 67.5 px wide, so its x and width are halves
        preg_match_all('/^\| (the [^|]+?) \| ([\d.]+), ([\d.]+), ([\d.]+)(?: × ([\d.]+)| wide)/mu', $section, $m, PREG_SET_ORDER);

        foreach ($m as $row) {
            $rows[$row[1]] = [0 + $row[2], 0 + $row[3], 0 + $row[4], isset($row[5]) && $row[5] !== '' ? 0 + $row[5] : null];
        }

        $this->assertSame(array_keys(self::TABLE_KINDS), array_keys($rows), "§ 10.6's table names other elements than the ones this leg reads");

        return $rows;
    }

    /** @return list<string> */
    private function tableDefects(array $scene): array
    {
        $defects = [];
        $table = $this->table();
        $seen = [];

        foreach ($scene['desks'] as $desk) {
            if ($desk['placeholder']) {
                continue;
            }

            $b = $desk['box'];

            foreach (['chair', 'side-table', 'desk-sprite', 'monitor-frame', 'desk-props', 'monitor'] as $kind) {
                if (count($this->elementsOf($desk, $kind)) !== 1) {
                    $defects[] = "{$desk['key']} draws ".count($this->elementsOf($desk, $kind))." `{$kind}`, not one";
                }
            }

            foreach (self::TABLE_KINDS as $name => $kind) {
                foreach ($this->elementsOf($desk, $kind) as $e) {
                    $seen[$kind] = true;
                    [$x, $y, $w, $h] = $table[$name];
                    $got = [$e['x'] - $b['x'], $e['y'] - $b['y'], $kind === 'monitor-text' ? null : $e['w'], $kind === 'monitor-text' ? null : $e['h']];

                    foreach (['x' => [$got[0], $x], 'y' => [$got[1], $y], 'w' => [$got[2], $w], 'h' => [$got[3], $h]] as $k => [$have, $want]) {
                        if ($want !== null && $have !== null && abs($have - $want) > 1e-6) {
                            $defects[] = "{$desk['key']}'s `{$kind}` has {$k} {$have}, and § 10.6's table states {$want}";
                        }
                    }
                }
            }

            // The side table: § 12's least seat count, one more per intern drawn past it; and each intern on its couch's
            // foot lines — a couch's front seat on the desk's foot line, the seat behind it a whole step higher
            // (card#12444's ruling D, turned by plan § 15.7).
            $table0 = $this->elementsOf($desk, 'side-table')[0] ?? null;
            $slab = $this->elementsOf($desk, 'desk-sprite')[0] ?? null;
            // in slot order (each element's `index`), couch-major; the layout emits them in paint order
            $stools = $this->elementsOf($desk, 'stool');
            usort($stools, static fn (array $a, array $b): int => $a['index'] <=> $b['index']);

            if ($table0 !== null && $slab !== null) {
                if ($table0['seats'] !== max(4, count($stools))) {
                    $defects[] = "{$desk['key']}'s side table has {$table0['seats']} seats, not max(4, ".count($stools).')';
                }

                $perCouch = count(array_filter($stools, static fn (array $x): bool => $x['x'] === ($stools[0]['x'] ?? null)));
                $step = isset($stools[1]) && $perCouch > 1 ? $stools[0]['y'] - $stools[1]['y'] : 0;

                foreach ($stools as $i => $s) {
                    $row = $perCouch > 0 ? $i % $perCouch : 0;

                    if (abs(($s['y'] + $s['h']) - ($slab['y'] + $slab['h'] - $row * $step)) > 1e-6) {
                        $defects[] = "{$desk['key']}'s intern {$s['index']} does not end on its couch's foot line — the desk's, a whole step up for a back seat";
                    }
                }
            }
        }

        foreach (['character', 'chair', 'side-table', 'monitor-frame'] as $kind) {
            if (! isset($seen[$kind])) {
                $defects[] = "no desk drew a `{$kind}` — the table leg read nothing for it";
            }
        }

        return $defects;
    }

    /** @return list<string> */
    private function orderDefects(array $run): array
    {
        return array_values(array_filter($run['defects'], fn (string $d): bool => str_contains($d, 'paint order')));
    }

    /** @return list<string> */
    private function plateDefects(array $run): array
    {
        return array_values(array_filter($run['defects'], fn (string $d): bool => str_contains($d, 'plate order') || str_contains($d, '(facts-plate)')));
    }

    /** @return list<string> */
    private function bubbleDefects(array $run): array
    {
        return array_values(array_filter($run['defects'], fn (string $d): bool => str_contains($d, 'bubble')));
    }

    /**
     * The thread's anchor below every facts plate of its desk (card#11468): a line meets a desk at the desk's
     * own mid-height, and no plate reaches it, so a line between two desks of one row runs under no plate.
     *
     * @return list<string>
     */
    private function anchorHeightDefects(array $scene): array
    {
        $defects = [];
        $read = 0;

        foreach ($scene['desks'] as $desk) {
            $anchor = $scene['anchors'][$desk['key']] ?? null;

            foreach ($this->elementsOf($desk, 'facts-plate') as $plate) {
                $read++;

                if ($anchor === null || $anchor['y'] <= $plate['y'] + $plate['h']) {
                    $defects[] = "{$desk['key']}'s thread anchor at y ".($anchor['y'] ?? 'none').' is not below its facts plate, which ends at '.($plate['y'] + $plate['h']);
                }
            }
        }

        if ($read === 0) {
            $defects[] = 'no facts plate was read — the leg read nothing';
        }

        return $defects;
    }

    /** @return list<string> */
    private function bareDefects(array $scene): array
    {
        $defects = [];
        $read = 0;

        foreach ($scene['desks'] as $desk) {
            foreach ($desk['elements'] as $e) {
                if (! in_array($e['kind'], self::OFF_ART, true)) {
                    continue;
                }

                $read++;

                foreach ($desk['elements'] as $art) {
                    if (in_array($art['kind'], self::ART, true) && $this->intersect($e, $art)) {
                        $defects[] = "{$desk['key']}'s facts-column `{$e['kind']}` meets the art `{$art['kind']}`";
                    }
                }
            }
        }

        if ($read === 0) {
            $defects[] = 'no facts-column element was read — the leg read nothing';
        }

        return $defects;
    }

    /** @return list<string> */
    private function screenDefects(array $scene): array
    {
        $defects = [];
        $read = 0;

        foreach ($scene['desks'] as $desk) {
            foreach ($this->elementsOf($desk, 'monitor-text') as $e) {
                $read++;

                if (($e['role'] ?? 'fact') !== 'screen') {
                    $defects[] = "{$desk['key']}'s monitor text is drawn in the «".($e['role'] ?? 'fact').'» role, not the screen role';
                }
            }

            $character = $this->elementsOf($desk, 'character')[0] ?? $this->elementsOf($desk, 'chair')[0] ?? null;

            if ($character !== null) {
                $centre = $character['x'] + $character['w'] / 2;

                if (abs($desk['anchor_x'] - $centre) > 1e-6) {
                    $defects[] = "{$desk['key']}'s anchor is at {$desk['anchor_x']}, not the character's centre line {$centre}";
                }

                foreach ($desk['bubble']['trail'] ?? [] as $i => $c) {
                    if (abs($c['x'] - $centre) > 1e-6) {
                        $defects[] = "{$desk['key']}'s bubble trail circle {$i} is at {$c['x']}, not the anchor {$centre}";
                    }
                }

                $anchor = $scene['anchors'][$desk['key']] ?? null;

                if ($anchor !== null && abs($anchor['x'] - $centre) > 1e-6) {
                    $defects[] = "{$desk['key']}'s thread and walk anchor is at {$anchor['x']}, not the character's centre line {$centre}";
                }
            }
        }

        if ($read === 0) {
            $defects[] = 'no monitor text was read — the leg read nothing';
        }

        return $defects;
    }

    /**
     * The screen's ink on each lit fill, at full and desaturated light (§ 10.6's floor-independent columns): the
     * token the painter's rule names for each, read out of the sheet.
     *
     * @return list<string>
     */
    private function inkDefects(string $painter): array
    {
        $style = (string) file_get_contents($painter);
        $css = (string) file_get_contents(base_path('public/css/mezzanine.css'));
        preg_match_all('/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/', $css, $m, PREG_SET_ORDER);
        $tok = [];

        foreach ($m as $row) {
            $tok[$row[1]] = $row[2];
        }

        $defects = [];

        // The lit screen alone: since card#12187 no state draws a dimmed screen (FLOOR.md § 10.6), so its RED is retired.
        foreach (['on' => 'lit-on'] as $lit => $class) {
            $ink = preg_match('/\.t-monitor-text\.'.$class.'\{fill:var\(--([a-z0-9-]+)\)\}/', $style, $a) === 1 ? $a[1] : null;
            $fill = preg_match('/\.monitor\.'.$class.'\{fill:var\(--([a-z0-9-]+)\)\}/', $style, $b) === 1 ? $b[1] : null;

            if ($ink === null || $fill === null || ! isset($tok[$ink], $tok[$fill])) {
                $defects[] = "the painter names no ink or no fill token for the {$lit} screen";

                continue;
            }

            foreach (['full' => 1.0, 'desaturated' => 0.3] as $light => $sat) {
                $c = $this->contrast($this->saturate($this->rgb($tok[$ink]), $sat), $this->saturate($this->rgb($tok[$fill]), $sat));

                if ($c < 4.5) {
                    $defects[] = sprintf('the %s screen holds its text at %.2f:1 at %s light, under 4.5:1', $lit, $c, $light);
                }
            }
        }

        return $defects;
    }

    /**
     * The facts' ink on the facts plate (§ 10.6's rule 3, card#11468): the token the painter's `text` rule names, on
     * the token its `.facts-plate` rule fills with, at full and desaturated light. The plate is opaque — a plate
     * rule with any opacity reds, because its backdrop would then be part floor.
     *
     * @return list<string>
     */
    private function plateInkDefects(string $painter): array
    {
        $style = (string) file_get_contents($painter);
        $css = (string) file_get_contents(base_path('public/css/mezzanine.css'));
        preg_match_all('/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/', $css, $m, PREG_SET_ORDER);
        $tok = array_column(array_map(fn (array $r): array => [$r[1], $r[2]], $m), 1, 0);
        $ink = preg_match('/(?:^|\n)text\{font:[^;]*;fill:var\(--([a-z0-9-]+)\)\}/', $style, $a) === 1 ? $a[1] : null;
        $rule = preg_match('/\.facts-plate\{([^}]*)\}/', $style, $b) === 1 ? $b[1] : null;
        $fill = $rule !== null && preg_match('/(?:^|;)fill:var\(--([a-z0-9-]+)\)/', $rule, $c) === 1 ? $c[1] : null;

        if ($ink === null || $fill === null || ! isset($tok[$ink], $tok[$fill])) {
            return ['the painter names no facts ink or no facts-plate fill token'];
        }

        $defects = str_contains((string) $rule, 'fill-opacity') || str_contains((string) $rule, ';opacity') ? ['the facts plate is not opaque'] : [];

        foreach (['full' => 1.0, 'desaturated' => 0.3] as $light => $sat) {
            $ratio = $this->contrast($this->saturate($this->rgb($tok[$ink]), $sat), $this->saturate($this->rgb($tok[$fill]), $sat));

            if ($ratio < 4.5) {
                $defects[] = sprintf('the facts on their plate hold %.2f:1 at %s light, under 4.5:1', $ratio, $light);
            }
        }

        return $defects;
    }

    /** @return array{0: float, 1: float, 2: float} */
    private function rgb(string $hex): array
    {
        return [hexdec(substr($hex, 1, 2)) / 255, hexdec(substr($hex, 3, 2)) / 255, hexdec(substr($hex, 5, 2)) / 255];
    }

    /** Filter Effects Level 1's saturate() matrix, in sRGB. */
    private function saturate(array $c, float $s): array
    {
        [$r, $g, $b] = $c;
        $m = [[0.213 + 0.787 * $s, 0.715 - 0.715 * $s, 0.072 - 0.072 * $s],
            [0.213 - 0.213 * $s, 0.715 + 0.285 * $s, 0.072 - 0.072 * $s],
            [0.213 - 0.213 * $s, 0.715 - 0.715 * $s, 0.072 + 0.928 * $s]];

        return array_map(fn (array $row): float => max(0.0, min(1.0, $row[0] * $r + $row[1] * $g + $row[2] * $b)), $m);
    }

    private function contrast(array $a, array $b): float
    {
        $l = function (array $c): float {
            $lin = fn (float $v): float => $v <= 0.04045 ? $v / 12.92 : (($v + 0.055) / 1.055) ** 2.4;

            return 0.2126 * $lin($c[0]) + 0.7152 * $lin($c[1]) + 0.0722 * $lin($c[2]);
        };
        [$x, $y] = [$l($a), $l($b)];

        return (max($x, $y) + 0.05) / (min($x, $y) + 0.05);
    }

    // ── helpers ───────────────────────────────────────────────────────────────────────────────────

    /** A second edit into a tree `mutatedModules()` already copied. */
    private function mutateAgain(string $moduleDir, string $file, string $anchor, string $replacement): void
    {
        $target = $moduleDir.DIRECTORY_SEPARATOR.$file;
        $original = (string) file_get_contents($target);

        $this->assertSame(1, substr_count($original, $anchor), "the control's second anchor is not in {$file} exactly once");
        file_put_contents($target, str_replace($anchor, $replacement, $original));
    }

    /** @return array{desks: int, painted: int, bubbles: int, defects: list<string>} */
    private function painterRun(?string $jsRoot = null): array
    {
        $out = shell_exec('node '.escapeshellarg(__DIR__.'/painter-probe.mjs').($jsRoot === null ? '' : ' --js '.escapeshellarg($jsRoot)).' 2>&1');
        $decoded = json_decode((string) $out, true);

        $this->assertIsArray($decoded, "the painter probe printed something that is not JSON:\n".substr((string) $out, 0, 500));

        return $decoded;
    }
}
