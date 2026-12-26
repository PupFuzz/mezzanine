<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * AT-D3-23 — a seat leaves by the elevator and returns by it (`docs/design/FLOOR.md § 11`, card#9566, card#12194):
 * § 6.2's walk note over `fx-elevator`.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ A WALK IS PRESENTATION, NEVER STATE. The rows are the animation log's and are asserted there; the
 * walk is asserted on the scene each render (and each paint-only refresh) drew — `frame.scene.effects`,
 * `frame.scene.doors` and the desk's elements — because that is the model the painter draws and the
 * last thing in this tree a test can read without a browser. The browser half — the glide, the floor stack's
 * order and focus, a press on the elevator through a waiting walker, the cab — is `tools/design/floor-ride.browser.mjs`'s
 * `walker-*` rows.
 *
 * ⛔ WHAT THESE TESTS HOLD is what a person at the floor would report: a walk through a wall or a desk, a walker that
 * jumps or vanishes, a person drawn at the desk and on the floor at once, a chair left empty or filled wrongly. The leg table, the
 * waits, the order at the call plates and the cab's standing points are read by eye.
 *
 * ⛔ EVERY PLACE IS RE-DERIVED. Where a walker stands at an instant is re-derived here from its legs by arc length; the
 * cells a path may not enter are the map's `wall` and standing tiles as `walk-probe.mjs` resolves them through the scene's
 * tile reader, and the desks the scene drew — so nothing here is a copy free to agree with a wrong module.
 */
class ASeatLeavesByTheElevatorAndReturnsByItTest extends TestCase
{
    use ReadsTheDrawnScenes;
    use ChecksTheCommittedPast;
    use ChecksTheElevatorQueue;
    use DrivesTheFloorScreen;

    private const IMPL_1 = 'aimla-impl-1';

    private const PM = 'aimla-pm';

    /** The runs that draw a routed walk over the shipped default, whose every leg the geometry guards read. */
    private const ROUTED_RUNS = ['leave-stale', 'return-from-stale', 'two-walkers', 'crossing', 'mass-departure', 'repaint', 'delta-under-walk'];

    // ── § 12's rows, read out of the document ────────────────────────────────────────────────

    /** @return array{open: int, step: int, close: int} */
    private function door(): array
    {
        $this->assertSame(1, preg_match('/^\| \*\*Elevator leaves: opening \/ step \/ closing\*\* \| \*\*(\d+) \/ (\d+) \/ (\d+) frames\*\* \|/m', $this->floorMd(), $m),
            '§ 12 carries no *Elevator leaves* row in the form this test reads');

        return ['open' => (int) $m[1], 'step' => (int) $m[2], 'close' => (int) $m[3]];
    }

    /** § 12's loop rate, frames per second. */
    private function loopFps(): int
    {
        $this->assertSame(1, preg_match('/export const LOOP_FPS = (\d+);/', (string) file_get_contents($this->moduleDir().'/animation-set.js'), $m));

        return (int) $m[1];
    }

    // ── The probes ──────────────────────────────────────────────────────────────────────────────

    /** @param array<string, mixed> $payload */
    private function walkProbe(string $mode, array $payload = []): array
    {
        return $this->probe(['mode' => $mode] + $payload, null, __DIR__.'/walk-probe.mjs');
    }

    /** The shipped default as the scene reads it, routed (`walk-probe.mjs`'s `shipped`). */
    private function shipped(): array
    {
        static $cached = null;

        return $cached ??= $this->walkProbe('shipped', ['repeat' => 5]);
    }

    // ── What a run drew ─────────────────────────────────────────────────────────────────────────

    /** @return list<array<string, mixed>> the run's edge rows other than the heartbeat's two */
    private function edgeRows(array $result): array
    {
        return array_values(array_filter($result['animation_log'], static fn (array $r): bool => $r['class'] === 'edge'
            && ! in_array($r['animation_id'], ['A14', 'A17'], true)));
    }

    /** @return list<string> `ID key` for every A1/A2 row */
    private function walkRows(array $result): array
    {
        return array_values(array_map(static fn (array $r): string => "{$r['animation_id']} {$r['seat_id']}",
            array_filter($this->edgeRows($result), static fn (array $r): bool => in_array($r['animation_id'], ['A1', 'A2'], true))));
    }

    /** @return list<array<string, mixed>> the walks a frame's scene draws (A1/A2 effects with frames) */
    private function walks(array $frame): array
    {
        return array_values(array_filter($frame['scene']['effects'] ?? [], static fn (array $e): bool => in_array($e['animation_id'], ['A1', 'A2'], true)
            && ($e['frames'] ?? 0) > 0));
    }

    /** @return list<array<string, mixed>> every A1/A2 effect a frame's scene carries, drawn with its walk or without */
    private function walkEffects(array $frame): array
    {
        return array_values(array_filter($frame['scene']['effects'] ?? [], static fn (array $e): bool => in_array($e['animation_id'], ['A1', 'A2'], true)));
    }

    /** The drawn frames that carry a scene, each `{at, trigger, frame}`. */

    private function frameAt(array $result, int $at, string $trigger = 'render', bool $last = true): array
    {
        $hits = array_values(array_filter($this->drawn($result), static fn (array $r): bool => $r['at'] === $at && $r['trigger'] === $trigger));

        $this->assertNotSame([], $hits, "no {$trigger} at {$at} ms drew a scene");

        return $hits[$last ? count($hits) - 1 : 0]['frame'];
    }

    private function deskIn(array $frame, string $key): array
    {
        foreach ($frame['scene']['desks'] as $desk) {
            if ($desk['key'] === $key) {
                return $desk;
            }
        }

        $this->fail("the scene draws no desk {$key}");
    }

    /** @return list<string> the element kinds a desk draws */
    private function kinds(array $desk): array
    {
        return array_column($desk['elements'], 'kind');
    }

    /** card#12466: the walks of `aimla-impl-1` a run draws from `$from` ms on that are NOT a turn-round — a chain, where one is drawn. */
    private function chained(array $result, int $from): array
    {
        return array_values(array_filter($this->walkersFor($result, self::IMPL_1), static fn (array $w): bool => $w['at'] >= $from
            && ($w['walk']['leg_kind'] ?? null) !== 'turn'));
    }

    /** card#12466: `aimla-impl-1`'s turn-round as the render at `$at` ms drew it. */
    private function turnAt(array $result, int $at): array
    {
        foreach ($this->walks($this->frameAt($result, $at)) as $w) {
            if ($this->keyOf($w) === self::IMPL_1 && ($w['leg_kind'] ?? null) === 'turn') {
                return $w;
            }
        }

        $this->fail("the render at {$at} ms draws no turn-round for ".self::IMPL_1);
    }

    /** Every A1/A2 walker any drawn frame carries for one seat, `at => trigger` included. */
    private function walkersFor(array $result, string $key): array
    {
        $out = [];

        foreach ($this->drawn($result) as $r) {
            foreach ($this->walks($r['frame']) as $w) {
                if ($this->keyOf($w) === $key) {
                    $out[] = ['at' => $r['at'], 'trigger' => $r['trigger'], 'walk' => $w];
                }
            }
        }

        return $out;
    }

    private function keyOf(array $walk): string
    {
        return $walk['seat_id'];
    }

    /** Each distinct walk a run drew, at the frame that first drew it (its applying render): `[frame, walk]`. */
    private function firstDraws(array $result): array
    {
        $out = [];

        foreach ($this->drawn($result) as $r) {
            foreach ($this->walks($r['frame']) as $w) {
                $id = "{$w['animation_id']} {$this->keyOf($w)} {$w['cause']}";

                if (! isset($out[$id]) && ($w['elapsed_frames'] ?? 0) === 0) {
                    $out[$id] = [$r['frame'], $w];
                }
            }
        }

        return array_values($out);
    }

    /** @return list<array<string, mixed>> a walk's legs of one kind */
    private function legsOf(array $walk, string $kind): array
    {
        return array_values(array_filter($walk['legs'], static fn (array $l): bool => $l['kind'] === $kind));
    }

    /** A polyline's length, re-summed. */
    private function lengthOf(array $points): float
    {
        $length = 0.0;

        for ($i = 1; $i < count($points); $i++) {
            $length += hypot($points[$i]['x'] - $points[$i - 1]['x'], $points[$i]['y'] - $points[$i - 1]['y']);
        }

        return $length;
    }

    // ── The geometry a path is held to (§ 6.2's walk note item 3) ────────────────────────────

    /** @return array{0: int, 1: int} the lattice cell holding a point, half-open */
    private function cellOf(array $p, array $origin, int $c): array
    {
        return [(int) floor(($p['x'] - $origin['x']) / $c), (int) floor(($p['y'] - $origin['y']) / $c)];
    }

    /** @return list<string> `"x,y"` for every cell a rect meets (half-open: touching edges do not) */
    private function cellsMeeting(array $r, array $origin, int $c): array
    {
        if ($r['w'] <= 0 || $r['h'] <= 0) {
            return [];
        }

        $out = [];

        for ($y = (int) floor(($r['y'] - $origin['y']) / $c); $y * $c + $origin['y'] < $r['y'] + $r['h']; $y++) {
            for ($x = (int) floor(($r['x'] - $origin['x']) / $c); $x * $c + $origin['x'] < $r['x'] + $r['w']; $x++) {
                $out[] = "{$x},{$y}";
            }
        }

        return $out;
    }

    /**
     * What one walker may not stand in, on the scene that drew it: the shipped default's `wall` and standing tiles,
     * every other desk's slot and drawn box, its own desk off its anchor's row and off its chair's column behind the
     * anchor (card#12513), its own desk's side table and interns' rows (`solid`, the probe's — every seat of the shipped
     * default reaches the elevator without crossing them), and everything outside the extent.
     *
     * @return array{blocked: array<string, true>, own: array<string, true>, solid: array<string, true>, row: int, col: int, origin: array, c: int, cols: int, rows: int}
     */
    private function forbidden(array $frame, string $key): array
    {
        $shipped = $this->shipped();
        $c = $shipped['cell'];
        $extent = $frame['scene']['extent'];
        // The floor's extent, not the scene's (which holds the band): the room's grid at the room's origin.
        $origin = ['x' => $shipped['extent']['x'], 'y' => $shipped['extent']['y']];
        $anchor = $frame['scene']['anchors'][$key];
        [$col, $row] = $this->cellOf($anchor, $origin, $c);
        $blocked = [];
        $own = [];
        $solid = [];
        // The furniture a seat keeps its feet off, box-relative, as the probe reads it off the desk layout.
        $probeDesk = $shipped['desks'][0];

        foreach ($shipped['obstacles'] as $o) {
            foreach ($this->cellsMeeting($o, $origin, $c) as $cell) {
                $blocked[$cell] = true;
            }
        }

        foreach ($frame['scene']['desks'] as $desk) {
            foreach (array_filter([$desk['slot_rect'], $desk['box']]) as $r) {
                foreach ($this->cellsMeeting($r, $origin, $c) as $cell) {
                    if ($desk['key'] === $key) {
                        $own[$cell] = true;
                    } else {
                        $blocked[$cell] = true;
                    }
                }
            }

            if ($desk['key'] === $key) {
                foreach ($probeDesk['solid'] as $r) {
                    $at = ['x' => $desk['box']['x'] + $r['x'] - $probeDesk['box']['x'], 'y' => $desk['box']['y'] + $r['y'] - $probeDesk['box']['y'], 'w' => $r['w'], 'h' => $r['h']];

                    foreach ($this->cellsMeeting($at, $origin, $c) as $cell) {
                        $solid[$cell] = true;
                    }
                }
            }
        }

        foreach (array_keys($own) as $cell) {
            [$x, $y] = array_map('intval', explode(',', $cell));

            if (($y !== $row && ($x !== $col || $y > $row)) || isset($solid[$cell])) {
                $blocked[$cell] = true;
            }
        }

        unset($extent);

        return ['blocked' => $blocked, 'own' => $own, 'solid' => $solid, 'row' => $row, 'col' => $col, 'origin' => $origin, 'c' => $c,
            'cols' => (int) ceil($shipped['extent']['width'] / $c), 'rows' => (int) ceil($shipped['extent']['height'] / $c)];
    }

    private function inside(array $f, array $cell): bool
    {
        return $cell[0] >= 0 && $cell[1] >= 0 && $cell[0] < $f['cols'] && $cell[1] < $f['rows'];
    }

    /**
     * Every cell a segment passes through — a supercover: where it crosses a lattice corner exactly, both cells beside
     * the corner are counted too.
     *
     * @return list<array{0: int, 1: int}>
     */
    private function supercover(array $p, array $q, array $origin, int $c): array
    {
        [$x, $y] = $this->cellOf($p, $origin, $c);
        $end = $this->cellOf($q, $origin, $c);
        $cells = [[$x, $y]];
        $dx = $q['x'] - $p['x'];
        $dy = $q['y'] - $p['y'];
        $sx = $dx <=> 0;
        $sy = $dy <=> 0;
        $tMaxX = $dx == 0 ? INF : ((($sx > 0 ? $x + 1 : $x) * $c + $origin['x']) - $p['x']) / $dx;
        $tMaxY = $dy == 0 ? INF : ((($sy > 0 ? $y + 1 : $y) * $c + $origin['y']) - $p['y']) / $dy;
        $tdx = $dx == 0 ? INF : $c / abs($dx);
        $tdy = $dy == 0 ? INF : $c / abs($dy);

        for ($guard = 0; [$x, $y] !== $end && $guard < 10000; $guard++) {
            if (min($tMaxX, $tMaxY) > 1 + 1e-9) {
                break;
            }

            if (abs($tMaxX - $tMaxY) < 1e-9) {
                $cells[] = [$x + $sx, $y];
                $cells[] = [$x, $y + $sy];
                $x += $sx;
                $y += $sy;
                $tMaxX += $tdx;
                $tMaxY += $tdy;
            } elseif ($tMaxX < $tMaxY) {
                $x += $sx;
                $tMaxX += $tdx;
            } else {
                $y += $sy;
                $tMaxY += $tdy;
            }

            $cells[] = [$x, $y];
        }

        return $cells;
    }

    /**
     * H1, H5, H14: the defects in one walk's paths over the cells its scene forbids it — every walk leg's, a departure's
     * walk from a spot beside the threshold to it included (card#12705); H14 reads the leg that leaves or reaches the desk.
     */
    private function routeDefects(array $frame, array $walk): array
    {
        $key = $this->keyOf($walk);
        $f = $this->forbidden($frame, $key);
        $legs = $this->legsOf($walk, 'walk');
        $defects = [];

        foreach ($legs as $leg) {
            $points = $leg['points'];

            // H1: no segment passes through a forbidden cell or out of the floor.
            for ($i = 1; $i < count($points); $i++) {
                foreach ($this->supercover($points[$i - 1], $points[$i], $f['origin'], $f['c']) as $cell) {
                    if (! $this->inside($f, $cell) || isset($f['blocked'][implode(',', $cell)])) {
                        $defects[] = "H1 {$walk['animation_id']} {$key}: the segment ".json_encode([$points[$i - 1], $points[$i]]).' crosses cell '.implode(',', $cell);

                        break 2;
                    }
                }
            }

            // The path's cells, in order (its centres between the two ends).
            $legCells = array_map(fn ($p) => $this->cellOf($p, $f['origin'], $f['c']), array_slice($points, 1, -1));

            // H5: every diagonal step has both orthogonal neighbours open.
            for ($i = 1; $i < count($legCells); $i++) {
                [$ax, $ay] = $legCells[$i - 1];
                [$bx, $by] = $legCells[$i];

                if ($ax !== $bx && $ay !== $by
                    && (isset($f['blocked']["{$bx},{$ay}"]) || isset($f['blocked']["{$ax},{$by}"]))) {
                    $defects[] = "H5 {$walk['animation_id']} {$key}: the diagonal {$ax},{$ay} → {$bx},{$by} cuts a corner";

                    break;
                }
            }
        }

        // The cells of the leg at the desk: A2's first walk, A1's only one.
        $cells = array_map(fn ($p) => $this->cellOf($p, $f['origin'], $f['c']), array_slice($legs[0]['points'], 1, -1));

        // H14: every own-desk cell is on the anchor's row or on the chair's column behind the anchor (card#12513), none
        // is on the desk's side table or its interns' rows, and the first cell off the own desk is on that row or that
        // column — the walker leaves and reaches its desk sideways or from behind its chair, never across its couch.
        $ordered = $walk['animation_id'] === 'A2' ? $cells : array_reverse($cells);

        foreach ($ordered as $cell) {
            $id = implode(',', $cell);

            if (isset($f['own'][$id])) {
                if (isset($f['solid'][$id])) {
                    $defects[] = "H14 {$walk['animation_id']} {$key}: own-desk cell {$id} is on its side table";

                    break;
                }

                if ($cell[1] !== $f['row'] && ($cell[0] !== $f['col'] || $cell[1] > $f['row'])) {
                    $defects[] = "H14 {$walk['animation_id']} {$key}: own-desk cell {$id} is off the anchor's row {$f['row']} and off the chair's column {$f['col']} behind it";

                    break;
                }

                continue;
            }

            if ($cell[1] !== $f['row'] && $cell[0] !== $f['col']) {
                $defects[] = "H14 {$walk['animation_id']} {$key}: the first cell off its desk, {$id}, is on neither the anchor's row nor the chair's column";
            }

            break;
        }

        return $defects;
    }

    /** Where a walk's feet are `$t` ms after its start, re-derived from its legs by arc length. */
    private function feetAt(array $walk, float $t): array
    {
        $I = $walk['frame_interval_ms'];
        $legs = $walk['legs'];
        $leg = end($legs);

        foreach ($legs as $l) {
            if ($t < ($l['start'] + $l['frames']) * $I) {
                $leg = $l;

                break;
            }
        }

        // card#12744: a rider stepping inside the cab, between the threshold and its spot, at uniform speed.
        if ($leg['kind'] === 'cab' && ($step = $this->cabStep($leg)) !== null) {
            $u = min(1, max(0, ($t - $step['start'] * $I) / ($step['frames'] * $I)));

            return ['x' => $step['from']['x'] + ($step['to']['x'] - $step['from']['x']) * $u,
                'y' => $step['from']['y'] + ($step['to']['y'] - $step['from']['y']) * $u, 'where' => 'cab'];
        }

        if ($leg['kind'] !== 'walk') {
            return ['x' => $leg['at']['x'], 'y' => $leg['at']['y'], 'where' => $leg['kind'] === 'cab' ? 'cab' : 'floor'];
        }

        $s = $this->lengthOf($leg['points']) * min(1, max(0, ($t - $leg['start'] * $I) / ($leg['frames'] * $I)));
        $points = $leg['points'];

        for ($i = 1; $i < count($points); $i++) {
            $seg = hypot($points[$i]['x'] - $points[$i - 1]['x'], $points[$i]['y'] - $points[$i - 1]['y']);

            if ($s <= $seg && $seg > 0) {
                return ['x' => $points[$i - 1]['x'] + ($points[$i]['x'] - $points[$i - 1]['x']) * $s / $seg,
                    'y' => $points[$i - 1]['y'] + ($points[$i]['y'] - $points[$i - 1]['y']) * $s / $seg, 'where' => 'floor'];
            }

            $s -= $seg;
        }

        $last = end($points);

        return ['x' => $last['x'], 'y' => $last['y'], 'where' => 'floor'];
    }

    /** Every loop frame's instant and every leg boundary of a walk, in ms. @return list<float> */
    private function instants(array $walk): array
    {
        $I = $walk['frame_interval_ms'];
        $out = [];

        for ($f = 0; $f <= $walk['frames']; $f++) {
            $out[] = $f * $I;
        }

        foreach ($walk['legs'] as $l) {
            $out[] = $l['start'] * $I;
            $out[] = ($l['start'] + $l['frames']) * $I - 0.001;
        }

        sort($out);

        return array_values(array_unique($out, SORT_REGULAR));
    }

    /** H15: the instants at which a walker's feet stand in a forbidden cell or off the floor. */
    private function feetDefects(array $frame, array $walk): array
    {
        $f = $this->forbidden($frame, $this->keyOf($walk));

        foreach ($this->instants($walk) as $t) {
            $p = $this->feetAt($walk, $t);

            // In the cab the feet are on the cab's floor behind the leaves, never on the floor's grid (card#12744);
            // `cabDefects()` holds them there over the runs of `test_green_no_walker_jumps_between_renders`.
            if ($p['where'] === 'cab') {
                continue;
            }

            $cell = $this->cellOf($p, $f['origin'], $f['c']);

            if (! $this->inside($f, $cell) || isset($f['blocked'][implode(',', $cell)])) {
                return ["H15 {$walk['animation_id']} {$this->keyOf($walk)}: at {$t} ms its feet are at ".json_encode($p).', in cell '.implode(',', $cell)];
            }
        }

        return [];
    }

    // ── The GREENs ──────────────────────────────────────────────────────────────────────────────

    /** H1, H5, H14, H15: every path of every run goes through open floor, and the feet never stand in an obstacle. */
    public function test_green_paths_go_through_open_floor(): void
    {
        $seen = 0;

        foreach (self::ROUTED_RUNS as $run) {
            foreach ($this->firstDraws($this->floorRun($run)) as [$frame, $walk]) {
                $this->assertSame([], [...$this->routeDefects($frame, $walk), ...$this->feetDefects($frame, $walk)], "[{$run}]");
                $seen++;
            }
        }

        $this->assertGreaterThan(5, $seen, 'too few walks were measured for the guard to stand for the shipped default');
    }

    /**
     * H17 and H9: every `desks` object of the committed shipped default routes to the elevator under § 2's rules, the
     * PM's through its office doorway, every path held to H1 and H5; and the lattice with every desk's route on it costs
     * less than one loop frame — the median of five runs; the first (a cold engine's) is printed beside it.
     */
    public function test_green_the_shipped_default_routes_every_desk(): void
    {
        $shipped = $this->shipped();

        $this->assertSame([], $this->unroutable($shipped), 'a desk of the committed shipped default cannot reach the elevator');
        $this->assertTrue($this->pmThroughDoorway($shipped), "the PM's route does not pass through its office doorway");

        $costs = $shipped['cost_ms'];
        $sorted = $costs;
        sort($sorted);
        $median = $sorted[intdiv(count($sorted), 2)];
        fwrite(STDERR, sprintf("\n[H9] lattice + %d routes on the shipped default: %s ms (median %.1f; one loop frame is %d ms)\n",
            count($shipped['desks']), implode(', ', array_map(static fn ($c) => sprintf('%.1f', $c), $costs)), $median, intdiv(1000, $this->loopFps())));
        $this->assertLessThan(1000 / $this->loopFps(), $median, 'the lattice and every route of the shipped default cost more than one loop frame');
    }

    /** @return list<int> the desk objects of a `shipped` answer that did not route */
    private function unroutable(array $shipped): array
    {
        return array_values(array_map(static fn ($d) => $d['id'], array_filter($shipped['desks'], static fn ($d) => $d['cells'] === null)));
    }

    /** Whether the PM's route (the reserved desk's object) passes through the open cells of its office's front wall. */
    private function pmThroughDoorway(array $shipped): bool
    {
        $pm = array_values(array_filter($shipped['desks'], fn ($d) => $d['id'] === $this->reservedDeskId()))[0];
        $wall = $this->officeWall();
        $doorway = array_map(static fn ($x) => [$x, $wall['row']], $wall['gap']);

        return array_intersect(array_map('json_encode', $pm['cells'] ?? []), array_map('json_encode', $doorway)) !== [];
    }

    /** The shipped default's reserved desk — the `desks` object whose `reserved_for` property is set. */
    private function reservedDeskId(): int
    {
        foreach ($this->defaultMap()['layers'] as $layer) {
            foreach ($layer['objects'] ?? [] as $o) {
                foreach ($o['properties'] ?? [] as $p) {
                    if ($p['name'] === 'reserved_for') {
                        return $o['id'];
                    }
                }
            }
        }

        $this->fail('the shipped default reserves no desk');
    }

    /**
     * The PM office's front wall in the shipped default's `walls` layer, re-derived: the row carrying the most wall cells
     * from the office's partition (the first wall cell left of the reserved slot) rightward, and the open cells of that
     * row between its first and last wall cell.
     *
     * @return array{row: int, gap: list<int>}
     */
    private function officeWall(): array
    {
        $map = $this->defaultMap();
        $walls = array_values(array_filter($map['layers'], static fn ($l) => $l['name'] === 'walls'))[0]['data'];
        $w = $map['width'];
        $slot = array_values(array_filter(array_values(array_filter($map['layers'], static fn ($l) => $l['name'] === 'desks'))[0]['objects'], fn ($o) => $o['id'] === $this->reservedDeskId()))[0];
        // the office's partition: the first wall cell left of the reserved slot on the slot's top row (card#12444 stood it
        // against the middle back slot, a walker's gap from the reserved one)
        $top = intdiv($slot['y'], $map['tileheight']);
        $from = intdiv($slot['x'], $map['tilewidth']);

        while ($from > 0 && $walls[$top * $w + $from] === 0) {
            $from--;
        }
        $best = null;

        for ($y = 0; $y < $map['height']; $y++) {
            $row = array_slice($walls, $y * $w + $from, $w - $from);
            $count = count(array_filter($row));

            if ($best === null || $count > $best[1]) {
                $best = [$y, $count, $row];
            }
        }

        [$y, , $row] = $best;
        $set = array_keys(array_filter($row));
        $gap = [];

        for ($x = min($set); $x <= max($set); $x++) {
            if ($row[$x] === 0) {
                $gap[] = $from + $x;
            }
        }

        return ['row' => $y, 'gap' => $gap];
    }

    private function defaultMap(): array
    {
        return json_decode((string) file_get_contents(base_path('../resources/floor/default.tmj')), true);
    }

    public function test_green_the_desk_under_an_inbound_walk(): void
    {
        $result = $this->floorRun('return-from-stale');
        $applying = $this->frameAt($result, 1000);
        $desk = $this->deskIn($applying, self::IMPL_1);

        $this->assertNotSame([], $this->walks($applying), 'the applying render draws no A1 walker');
        $this->assertNotContains('character', $this->kinds($desk), 'the desk draws the character while its walker is on the floor');
        $this->assertContains('chair', $this->kinds($desk));
        $this->assertNull($desk['bubble'], 'the desk draws a bubble over the empty chair while its walker is on the floor');

        $byKind = [];

        foreach ($desk['elements'] as $e) {
            $byKind[$e['kind']][] = $e;
        }

        $this->assertSame('working', $byKind['chip'][0]['text'] ?? null, 'the chip is not the applied object\'s');
        $this->assertSame('working', $byKind['label'][0]['text'] ?? null, 'the label line is not the applied object\'s');
        // The applied object's two interns: on their stools, or — since card#12450, the delta that brings the seat back
        // also brings them — walking in from the elevator beside it, each its own A10 walk.
        $walkingIn = array_filter($applying['scene']['effects'], static fn (array $e): bool => $e['animation_id'] === 'A10'
            && str_starts_with($e['intern_key'] ?? '', self::IMPL_1.'~') && ($e['frames'] ?? 0) > 0);
        $this->assertSame(2, count($byKind['stool'] ?? []) + count($walkingIn), 'the side table is not the applied object\'s');

        $end = $this->frameAt($result, $this->walkEnd($result), 'walk end');
        $seated = $this->deskIn($end, self::IMPL_1);

        $this->assertContains('character', $this->kinds($seated), 'the walk\'s last frame does not seat the character');
        $this->assertNotNull($seated['bubble']);
        $this->assertSame([], array_filter($result['floor_renders'], fn ($r) => $r['at'] === $this->walkEnd($result) && $r['trigger'] === 'render'),
            'a render ran at the walk\'s end — the refresh must be paint-only');
        $this->assertSame([], array_filter($result['animation_log'], fn ($r) => $r['seat_id'] === 'aimla-impl-1' && $r['phase'] === 'entered'
            && $r['at'] > $this->edgeRows($result)[0]['at']), 'the refresh wrote a held row');
    }

    public function test_green_cancel(): void
    {
        // card#12466 (item 6a): the opposite row turns the walker round from where it is — never a walk of its own from the
        // other end, which is the chain decision 51 refuses and the turn-round replaces.
        $rtl = $this->floorRun('return-then-leave');
        $this->assertSame(['A1 '.self::IMPL_1, 'A2 '.self::IMPL_1], $this->walkRows($rtl));
        $this->assertSame([], $this->chained($rtl, 1500), 'return-then-leave draws a walk of its own after the A2 cancelled the A1');
        $this->assertSame(['cab'], array_column($this->turnAt($rtl, 1500)['legs'], 'kind'), 'return-then-leave does not turn the arrival round in the cab');
        $this->assertNotContains('character', $this->kinds($this->deskIn($this->lastFloor($rtl), self::IMPL_1)));

        $ltr = $this->floorRun('leave-then-return');
        $this->assertSame([], $this->chained($ltr, 1500), 'leave-then-return draws a walk of its own after the A1 cancelled the A2');
        $this->assertSame(['walk'], array_column($this->turnAt($ltr, 1500)['legs'], 'kind'), 'leave-then-return does not turn the walker back to its desk');
        $this->assertNotContains('character', $this->kinds($this->deskIn($this->frameAt($ltr, 1500), self::IMPL_1)), 'the desk is not inbound under the walk back');
        $this->assertContains('character', $this->kinds($this->deskIn($this->lastFloor($ltr), self::IMPL_1)), 'the walk back does not seat the person');
    }

    /**
     * H7, clause 1: a same-side delta under an A1 leaves the walker on its way and the desk inbound; two opposite edges
     * applied in ONE render leave the side unchanged and still cancel — the two new rows draw nothing, the person is seated.
     */
    public function test_green_a_same_side_delta_keeps_the_walk_and_a_batch_of_edges_cancels_it(): void
    {
        $under = $this->floorRun('delta-under-walk');
        $at = $this->frameAt($under, 2000);

        $this->assertNotSame([], $this->walks($at), 'a `working → idle` delta cancelled the arrival walking in');
        $this->assertNotContains('character', $this->kinds($this->deskIn($at, self::IMPL_1)), 'the desk is not inbound under the walk');
        $this->assertSame(['A1 '.self::IMPL_1], $this->walkRows($under));

        $batched = $this->floorRun('batched-edges');
        $flush = $this->frameAt($batched, 1800);

        $this->assertSame(['A1 '.self::IMPL_1, 'A2 '.self::IMPL_1, 'A1 '.self::IMPL_1], $this->walkRows($batched), 'batched-edges did not apply both edges');
        $this->assertNotSame([], $this->walks($this->frameAt($batched, 1600)), 'no walk was in flight before the flush');
        $this->assertSame([], $this->walks($flush), 'the render that applied two opposite edges still draws a walker');
        $this->assertContains('character', $this->kinds($this->deskIn($flush, self::IMPL_1)), 'the person is not seated after the batch');
    }

    /**
     * Item 4's refresh is paint-only, so it leaves the viewer where the viewer is (§ 4.5): the camera a
     * zoom left after the applying render, and the ages at the refresh's own instant, as the 1 s tick reads them.
     */
    public function test_green_the_walk_end_keeps_the_viewer(): void
    {
        $result = $this->floorRun('zoom-mid-walk');
        $zoomed = $result['camera_acts'][count($result['camera_acts']) - 1]['after'];
        $end = $this->frameAt($result, $this->walkEnd($result), 'walk end');

        $this->assertNotEquals($zoomed, $this->frameAt($result, 1000)['camera'], 'the zoom moved no camera');
        $this->assertEquals($zoomed, $end['camera'], 'the walk\'s end moved the viewer back to the applying render\'s camera');
        $this->assertGreaterThan($this->frameAt($result, 1000)['desks']['now_ms'], $end['desks']['now_ms'],
            'the walk\'s end re-paints the applying render\'s ages');
    }

    /**
     * No walker's drawn position changes between two consecutive renders — in the queue runs, and in
     * queue-return-after-boarding, where an arrival's leaves open while a departure is already in the cab: the walker that
     * has stepped in stays in. In each of them nobody waits on another or in front of the doors, nobody steps in on a rider
     * stepping out, riders stand apart on the cab's floor, and the queue boards one at a time.
     */
    public function test_green_no_walker_jumps_between_renders(): void
    {
        $compared = 0;
        $pairs = ['waiting' => 0, 'crossing' => 0, 'riding' => 0];

        foreach (['two-walkers', 'mass-departure', 'crossing', 'queue-return-after-boarding', 'lane-arrival-meets-queue'] as $run) {
            $drawn = $this->drawn($this->floorRun($run));
            [$defects, $n] = $this->continuityDefects($drawn);
            $this->assertSame([], $defects, "[{$run}]");
            $compared += $n;
            // card#12466: the committed past AT-D3-36 holds — no walker jumps or vanishes, the leaves keep their motion.
            $this->assertSame([], $this->committedPastDefects($drawn)[0], "[{$run}] the committed past broke");

            [$defects, $read] = $this->elevatorDefects($drawn);
            $this->assertSame([], $defects, "[{$run}]");

            foreach ($read as $kind => $n) {
                $pairs[$kind] += $n;
            }

            foreach ($drawn as $r) {
                $this->assertSame([], $this->boardingDefects($r['frame'], $this->door())[0], "[{$run}] at {$r['at']} ms ({$r['trigger']})");
            }
        }

        $this->assertGreaterThan(0, $compared, 'no walk was drawn on two renders — the runs\' premise is broken');
        $this->assertGreaterThan(0, min($pairs), 'no two waited, crossed at the doors or rode together — the runs\' premise is broken: '.json_encode($pairs));
    }

    public function test_green_reduced_motion(): void
    {
        foreach (['leave-stale', 'return-from-stale', 'two-walkers'] as $run) {
            $result = $this->floorRun($run, null, ['reduce' => true]);

            $this->assertNotSame([], $this->walkRows($result), "[{$run}] the reduced replay wrote no walk row");

            foreach ($this->edgeRows($result) as $row) {
                $this->assertFalse($row['motion'], "[{$run}] a reduced row was written with motion");
            }

            foreach ($this->drawn($result) as $r) {
                $this->assertSame([], $this->walks($r['frame']), "[{$run}] the reduced replay drew a walker");
                $this->assertSame([], $r['frame']['scene']['doors'], "[{$run}] the reduced replay opened the leaves");
            }
        }
    }

    /**
     * H10: a row the scene cannot place — no open route (`walled-in`), a desk on no grid (`overflow-leaves`), a floor with
     * no band (`no-band-leaves`) — is drawn without its walk: no legs, frames 0, no door, logged `motion: true`; and only
     * the desk inside a room writes § 5.5's line.
     */
    public function test_green_a_row_with_no_route_is_drawn_without_the_walk(): void
    {
        foreach (['walled-in' => [self::PM, true], 'overflow-leaves' => [self::IMPL_1, false], 'no-band-leaves' => [self::IMPL_1, false]] as $run => [$key, $line]) {
            $this->assertSame([], $this->noRouteDefects($this->floorRun($run), $key, $line), "[{$run}]");
        }
    }

    private function noRouteDefects(array $result, string $key, bool $line): array
    {
        $defects = [];
        $rows = array_values(array_filter($this->edgeRows($result), static fn ($r) => $r['animation_id'] === 'A2' && $r['seat_id'] === $key));

        if (count($rows) !== 1 || $rows[0]['motion'] !== true) {
            $defects[] = 'the A2 row was not logged once, with motion';
        }

        foreach ($this->drawn($result) as $r) {
            foreach ($this->walkEffects($r['frame']) as $e) {
                if ($this->keyOf($e) === $key && ($e['frames'] !== 0 || $e['legs'] !== [] || $e['door'] !== null || $e['route'] !== 'none')) {
                    $defects[] = "the A2 at {$r['at']} ms is drawn with a walk: route {$e['route']}, {$e['frames']} frames";
                }
            }

            if ($r['frame']['scene']['doors'] !== []) {
                $defects[] = "the leaves opened at {$r['at']} ms";
            }
        }

        $written = array_values(array_filter($result['final']['event_log'], static fn ($l) => str_contains($l, "{$key}: no open route between its desk and the elevator — drawn without the walk")));

        if ($line !== ($written !== [])) {
            $defects[] = $line ? 'the event log does not name the seat with no open route' : 'the event log names a seat that is not a defect of a room\'s map';
        }

        return $defects;
    }

    /**
     * H16 and H18's headless halves: at every loop frame of every run, each walker is placed after every desk whose
     * depth key is at or above its feet and before the first deeper one, walkers among themselves by `(y, code-unit key)`,
     * and the desks keep their scene order — given here in that order and REVERSED, so a stack that sorted the desks
     * would show it.
     */
    public function test_green_the_floor_stack_orders_walkers_by_depth_and_never_moves_a_desk(): void
    {
        $this->assertSame([], $this->stackDefects(), 'the floor stack is not § 6.2 item 9\'s order');
    }

    private function stackDefects(): array
    {
        $cases = [];

        foreach (['crossing', 'mass-departure', 'two-walkers'] as $run) {
            foreach ($this->drawn($this->floorRun($run)) as $r) {
                $walks = $this->walks($r['frame']);

                if ($walks === []) {
                    continue;
                }

                $desks = array_map(static fn ($d) => ['key' => $d['key'], 'depth_y' => $d['depth_y']], $r['frame']['scene']['desks']);
                $end = max(array_map(static fn ($w) => ($w['frames'] - $w['elapsed_frames']) * 250, $walks));

                for ($t = 0; $t <= min($end, 20000); $t += 250) {
                    $walkers = array_map(fn ($w) => ['key' => $this->keyOf($w), 'y' => $this->feetAt($w, $w['elapsed_ms'] + $t)['y']], $walks);
                    $cases[] = ['desks' => $desks, 'walkers' => $walkers];
                    $cases[] = ['desks' => array_reverse($desks), 'walkers' => $walkers];
                }
            }
        }

        $orders = $this->walkProbe('stack', ['cases' => $cases]);
        $defects = [];

        foreach ($orders as $i => $order) {
            $desks = $cases[$i]['desks'];
            $deskOrder = array_values(array_map(static fn ($o) => $o['key'], array_filter($order, static fn ($o) => $o['kind'] === 'desk')));

            if ($deskOrder !== array_column($desks, 'key')) {
                $defects[] = "H18 case {$i}: the desks were re-ordered";
            }

            $placed = [];
            $slot = 0;

            foreach ($order as $o) {
                if ($o['kind'] === 'desk') {
                    $slot++;

                    continue;
                }

                $y = array_values(array_filter($cases[$i]['walkers'], static fn ($w) => $w['key'] === $o['key']))[0]['y'];
                $first = count($desks);

                foreach ($desks as $k => $d) {
                    if ($d['depth_y'] > $y) {
                        $first = $k;

                        break;
                    }
                }

                if ($slot !== $first) {
                    $defects[] = "H16 case {$i}: {$o['key']} at y {$y} is placed before desk {$slot}, not before the first deeper desk {$first}";
                }

                $placed[] = [$slot, $y, $o['key']];
            }

            for ($k = 1; $k < count($placed); $k++) {
                [$sa, $ya, $ka] = $placed[$k - 1];
                [$sb, $yb, $kb] = $placed[$k];

                if ($sa === $sb && ($ya > $yb || ($ya === $yb && strcmp($ka, $kb) > 0))) {
                    $defects[] = "H16 case {$i}: walkers {$ka} and {$kb} are not ordered by (y, code-unit key)";
                }
            }

            if (count($defects) > 5) {
                break;
            }
        }

        return $defects;
    }

    /**
     * The paint-only refresh at a run's first walk's end: the first refresh that draws no walk after a
     * frame that drew one. The refresh also fires when any other effect in flight ends (card#12239: one
     * end-timer over every held effect), so the first refresh is not necessarily a walk's.
     */
    private function walkEnd(array $result): int
    {
        $walking = false;

        foreach ($result['floor_renders'] as $r) {
            if ($walking && $r['trigger'] === 'walk end' && $this->walks($r['frame']) === []) {
                return $r['at'];
            }

            $walking = $walking || $this->walks($r['frame']) !== [];
        }

        $this->fail('the run has no walk-end refresh');
    }
}
