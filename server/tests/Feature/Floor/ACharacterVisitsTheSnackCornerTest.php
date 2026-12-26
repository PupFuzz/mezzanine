<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * AT-D3-32 — a character visits the snack corner every one to two hours, stands at its own table, and comes straight back
 * (`docs/design/FLOOR.md § 11`, card#12749, card#12785): § 6.6's trip, § 6.2's row A25, over `fx-snack`.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ A TRIP IS PRESENTATION, NEVER STATE: it is asserted on the scene each render and each paint-only refresh drew —
 * `frame.scene.effects` (each A25 effect with frames), the desk's elements and its `held` — the model the painter draws. The
 * look of the corner is the operator's reading of the sandbox, and no clause here asserts it.
 *
 * ⛔ A BREAK IS RE-DERIVED: the chain of breaks and each break's lines from § 12's *Snack anchor* and *Snack gap* through this
 * test's own copy of the character tree's seeded draw (`seedDraw()`), a walker's point through `route.js`'s `pointAt()`.
 *
 * ⛔ THE RECALL WALKS HOME. The operator ruled on § 14 item 44 Q2 (2026-11-02, *"Walk back"*): a walker recalled to work
 * mid-trip walks home along its route, the desk's facts rendering the new state at once.
 *
 * ⛔ A BUSY CHARACTER GOES TOO (card#12785, the operator's ruling of 2026-11-02): a `working` seat or intern takes its
 * break with a food thought over its head, its desk keeping every fact at the desk; `blocked` and the degraded states
 * still keep a character home and recall one away; `idle ↔ working` and `working → working` never cut a trip.
 */
class ACharacterVisitsTheSnackCornerTest extends TestCase
{
    use ReadsTheDrawnScenes;
    use ReadsTheWalkersThought;
    use DrivesTheFloorScreen;

    private const IMPL_1 = 'aimla-impl-1';

    private const IMPL_2 = 'aimla-impl-2';

    private const PM = 'aimla-pm';

    private const IN_FLIGHT = '../floor/in-flight.js';

    private const LINE = 'no open route between its desk and the snack table — drawn without the trip';

    /** @var array<string, array<string, mixed>> the shipped tree's runs, replayed once per process */
    private static array $runs = [];

    // ── what a run drew ──────────────────────────────────────────────────────────────────────

    /** One run of the shipped tree (cached), or of a planted copy. */
    private function snackRun(string $run, ?string $dir = null): array
    {
        return $dir === null ? self::$runs[$run] ??= $this->floorRun($run) : $this->floorRun($run, $dir);
    }

    /** @return list<array<string, mixed>> the snack trips a frame draws (A25 effects with frames), of one walker where named */
    private function trips(array $frame, ?string $walker = null): array
    {
        return array_values(array_filter($frame['scene']['effects'] ?? [], static fn (array $e): bool => $e['animation_id'] === 'A25'
            && ($e['frames'] ?? 0) > 0 && ($walker === null || $e['walker_key'] === $walker)));
    }

    /** @return list<array<string, mixed>> the held rows of one id one seat wrote */
    private function held(array $result, string $key, string $id): array
    {
        return array_values(array_filter($result['animation_log'], static fn (array $r): bool => $r['class'] === 'held'
            && $r['animation_id'] === $id && $r['seat_id'] === $key));
    }

    private function desk(array $frame, string $key): array
    {
        foreach ($frame['scene']['desks'] as $desk) {
            if ($desk['key'] === $key) {
                return $desk;
            }
        }

        $this->fail("the scene draws no desk {$key}");
    }

    private function drawsCharacter(array $frame, string $key): bool
    {
        return in_array('character', array_column($this->desk($frame, $key)['elements'], 'kind'), true);
    }

    /** The first frame drawing a trip of the walker, with its effect. @return array{0: array, 1: array, 2: int} */
    private function firstTrip(array $result, string $walker, string $legKind = 'snack'): array
    {
        return $this->anyTrip($result, $walker, $legKind) ?? $this->fail("the run drew no `{$legKind}` trip for {$walker}");
    }

    /** `firstTrip()`, or `null` where the run drew none — for a defect list, where no trip is a defect to name. */
    private function anyTrip(array $result, string $walker, string $legKind = 'snack'): ?array
    {
        foreach ($this->drawn($result) as $r) {
            foreach ($this->trips($r['frame'], $walker) as $t) {
                if ($t['leg_kind'] === $legKind) {
                    return [$r['frame'], $t, $r['at']];
                }
            }
        }

        return null;
    }

    /** The run's clock 0 as a corrected server instant, ms — its snapshot's `server_time`, which the run fetches at 0. */
    private function clockZero(string $run): int
    {
        $time = $this->fixture($run)['http']['/api/fleet/snapshot'][0]['body']['server_time'];

        return (int) round((float) (new \DateTimeImmutable($time))->format('U.u') * 1000);
    }

    /** One seat of a run's snapshot, as the fixture holds it. */
    private function snapshotSeat(string $run, string $seatId): array
    {
        foreach ($this->fixture($run)['http']['/api/fleet/snapshot'][0]['body']['installs'][0]['seats'] as $seat) {
            if ($seat['seat_id'] === $seatId) {
                return $seat;
            }
        }

        $this->fail("{$run}'s snapshot holds no {$seatId}");
    }

    /** Where an effect stands `$ms` after its start, through `route.js`'s own `pointAt()`. */
    private function pointAt(array $effect, float $ms): array
    {
        $p = $this->probe(['mode' => 'points', 'cases' => [['effect' => $effect, 'times' => [$ms]]]], null, __DIR__.'/walk-probe.mjs')[0][0];

        return ['x' => $p['x'], 'y' => $p['y']];
    }

    /** The snack corner as the scene module declares it: its food lines and its return lines. */
    private function corner(): array
    {
        return $this->probe(['mode' => 'snack', 'spots' => []], null, __DIR__.'/walk-probe.mjs');
    }

    // ── § 12's rows ──────────────────────────────────────────────────────────────────────────

    /** @return array{gap: array{0: int, 1: int}, day: int, anchor: int} */
    private function section12(): array
    {
        $md = $this->floorMd();
        $read = function (string $re, string $what) use ($md): array {
            $this->assertSame(1, preg_match($re, $md, $m), "§ 12 carries no {$what} row in the form this test reads");

            return $m;
        };
        $g = $read('/^\| \*\*Snack gap\*\* \| \*\*([\d,]+) … ([\d,]+) s\*\*/m', '*Snack gap*');
        $a = $read("/^\\| \\*\\*Snack anchor\\*\\* \\| one break a day, at `day × ([\\d,]+) \\+ draw\\(key, 'snack-anchor:' \\+ day\\) mod ([\\d,]+)` s/m", '*Snack anchor*');

        return [
            'gap' => [(int) str_replace(',', '', $g[1]), (int) str_replace(',', '', $g[2])],
            'day' => (int) str_replace(',', '', $a[1]),
            'anchor' => (int) str_replace(',', '', $a[2]),
        ];
    }

    // ── the chain, re-derived ───────────────────────────────────────────────────────────────────────────────────────

    /** The character tree's seeded draw (`resources/characters/seed.js`): FNV-1a over `key#field`, then fmix32. */
    private function seedDraw(string $key, string $field): int
    {
        $mul = static fn (int $a, int $b): int => (($a * ($b & 0xFFFF)) + ((($a * ($b >> 16)) & 0xFFFF) << 16)) & 0xFFFFFFFF;
        $h = 2166136261;

        foreach (unpack('C*', "{$key}#{$field}") as $byte) {
            $h = $mul($h ^ $byte, 16777619);
        }

        $h ^= $h >> 16;
        $h = $mul($h, 0x85EBCA6B);
        $h ^= $h >> 13;
        $h = $mul($h, 0xC2B2AE35);

        return $h ^ ($h >> 16);
    }

    /** @var array<string, list<int>> */
    private static array $chains = [];

    /**
     * § 12's *Snack anchor* and *Snack gap*, re-derived: the start seconds of walker `$key`'s breaks of day `$day`, from
     * its anchor up to the next day's, each gap uniform over the range and narrowed only to land a whole gap before the
     * next anchor (§ 6.6 item 4).
     *
     * @return list<int>
     */
    private function chainOf(string $key, int $day): array
    {
        return self::$chains["{$key} {$day}"] ??= (function () use ($key, $day): array {
            $f = $this->section12();
            $anchor = fn (int $d): int => $d * $f['day'] + $this->seedDraw($key, "snack-anchor:{$d}") % $f['anchor'];
            $next = $anchor($day + 1);
            $starts = [$anchor($day)];

            for ($s = $starts[0]; $next - $s > $f['gap'][1];) {
                $hi = min($f['gap'][1], $next - $s - $f['gap'][0]);
                $s += $f['gap'][0] + $this->seedDraw($key, "snack-gap:{$s}") % ($hi - $f['gap'][0] + 1);
                $starts[] = $s;
            }

            return $starts;
        })();
    }

    /**
     * The break of `$key` beginning at `$start`, re-derived — its line's index and its return line's — or `null` if no break
     * does.
     */
    private function breakAt(string $key, int $start): ?array
    {
        $f = $this->section12();
        $day = intdiv($start, $f['day']);

        foreach ([$day - 1, $day] as $d) {
            if (in_array($start, $this->chainOf($key, $d), true)) {
                return [
                    'start_s' => $start,
                    'line' => $this->seedDraw($key, "snack-line:{$start}") % count($this->corner()['lines']),
                    'return_line' => $this->seedDraw($key, "snack-return-line:{$start}") % count($this->corner()['return_lines']),
                ];
            }
        }

        return null;
    }

    /** The first break of `$key` after second `$after`, re-derived. */
    private function nextBreak(string $key, int $after): int
    {
        $f = $this->section12();

        for ($d = intdiv($after, $f['day']) - 1; ; $d++) {
            foreach ($this->chainOf($key, $d) as $s) {
                if ($s > $after) {
                    return $s;
                }
            }
        }
    }

    /** The walker's point at the server instant `$serverMs`, from one frame's effect. */
    private function pointIn(array $trip, string $run, int $renderAt, float $serverMs): array
    {
        return $this->pointAt($trip, $serverMs - ($this->clockZero($run) + $renderAt - $trip['elapsed_ms']));
    }

    // ── GREEN — the interrupts ───────────────────────────────────────────────────────────────

    /** @return list<string> */
    private function interruptDefects(): array
    {
        $defects = [];
        $applied = 35000;

        // recall-mid-trip: an attention request (`idle → blocked`, card#12785) — the desk renders `blocked` at once, the walker
        // walks home from where it stood, and raises its hand at the refresh that ends the walk (the operator's ruling of
        // 2026-11-02, *"Walk back"*).
        $recall = $this->snackRun('recall-mid-trip');
        $prior = null;
        $priorAt = null;
        $home = null;
        foreach ($this->drawn($recall) as $r) {
            if ($r['at'] < $applied) {
                if (($t = $this->trips($r['frame'], self::IMPL_2)) !== []) {
                    [$prior, $priorAt] = [$t[0], $r['at']];
                }

                continue;
            }

            if ($r['at'] === $applied && $r['trigger'] === 'render') {
                $home = $this->trips($r['frame'], self::IMPL_2)[0] ?? null;

                if ($r['frame']['desks']['desks'][self::IMPL_2]['render_state']['value'] !== 'blocked' || $this->drawsCharacter($r['frame'], self::IMPL_2)) {
                    $defects[] = 'recall-mid-trip\'s applying render does not draw the desk blocked with its walker still away';
                }
            }
        }

        if ($home === null || $home['leg_kind'] !== 'snack-home' || $prior === null
            || $home['legs'][0]['points'][0] != $this->pointIn($prior, 'recall-mid-trip', $priorAt, $this->clockZero('recall-mid-trip') + $applied)
            || end($home['legs'][0]['points']) != $prior['anchor']) {
            $defects[] = 'recall-mid-trip\'s walker does not walk home from where it stood to its desk';
        } else {
            $endAt = $applied + $home['frames'] * 250;
            $seated = array_values(array_filter($this->drawn($recall), static fn ($r) => $r['at'] === $endAt && $r['trigger'] === 'walk end'));

            if ($seated === [] || ! $this->drawsCharacter($seated[0]['frame'], self::IMPL_2)
                || ($this->desk($seated[0]['frame'], self::IMPL_2)['held']['animation_id'] ?? null) !== 'A7') {
                $defects[] = 'recall-mid-trip\'s walker is not seated with its hand up at the refresh that ends its walk home';
            }
        }

        // leave-mid-trip: A2's walk begins at the trip's point at the applying render's instant.
        $leave = $this->snackRun('leave-mid-trip');
        $was = null;
        $wasAt = null;
        $a2 = null;
        foreach ($this->drawn($leave) as $r) {
            if ($r['at'] < $applied && ($t = $this->trips($r['frame'], self::IMPL_2)) !== []) {
                [$was, $wasAt] = [$t[0], $r['at']];
            }

            if ($r['at'] === $applied && $r['trigger'] === 'render') {
                $a2 = array_values(array_filter($r['frame']['scene']['effects'], static fn ($e) => $e['animation_id'] === 'A2' && ($e['frames'] ?? 0) > 0))[0] ?? null;

                if ($this->trips($r['frame'], self::IMPL_2) !== [] || $this->drawsCharacter($r['frame'], self::IMPL_2)) {
                    $defects[] = 'leave-mid-trip\'s applying render still draws the trip or the character at the desk';
                }
            }
        }

        if ($a2 === null || $was === null
            || $a2['legs'][0]['points'][0] != $this->pointIn($was, 'leave-mid-trip', $wasAt, $this->clockZero('leave-mid-trip') + $applied)) {
            $defects[] = 'leave-mid-trip\'s A2 walk does not begin where the walker stood';
        }

        // intern-stop-mid-trip: the A10 walk begins at the intern's point on its walk out.
        $stop = $this->snackRun('intern-stop-mid-trip');
        $was = null;
        $wasAt = null;
        $a10 = null;
        $lost = 7000;
        foreach ($this->drawn($stop) as $r) {
            if ($r['at'] < $lost && ($t = $this->trips($r['frame'])) !== []) {
                [$was, $wasAt] = [$t[0], $r['at']];
            }

            if ($r['at'] === $lost && $r['trigger'] === 'render') {
                $a10 = array_values(array_filter($r['frame']['scene']['effects'], static fn ($e) => $e['animation_id'] === 'A10' && ($e['frames'] ?? 0) > 0))[0] ?? null;
            }
        }

        if ($a10 === null || $was === null
            || $a10['legs'][0]['points'][0] != $this->pointIn($was, 'intern-stop-mid-trip', $wasAt, $this->clockZero('intern-stop-mid-trip') + $lost)) {
            $defects[] = 'intern-stop-mid-trip\'s A10 walk does not begin where the intern was';
        }

        // map-moves-table and stilled-mid-trip: the trip ends on the render that applies the map, or stills the floor, and
        // the sleeper is at its desk from it on.
        foreach (['map-moves-table' => static fn (array $f): bool => ($f['rooms'][0]['map']['map_version'] ?? null) === 4,
            'stilled-mid-trip' => static fn (array $f): bool => ($f['failure']['sign_in'] ?? null) !== null] as $run => $from) {
            $reached = false;

            foreach ($this->drawn($this->snackRun($run)) as $r) {
                $reached = $reached || $from($r['frame']);

                if ($reached && ($this->trips($r['frame']) !== [] || ! $this->drawsCharacter($r['frame'], self::IMPL_2))) {
                    $defects[] = "[{$run}] at {$r['at']} ms the trip is still drawn, or the sleeper not at its desk";

                    break;
                }
            }

            if (! $reached) {
                $defects[] = "[{$run}] no render applied the change the run is about";
            }
        }

        return $defects;
    }

    public function test_green_the_interrupts(): void
    {
        $this->assertSame([], $this->interruptDefects());
    }

    // ── GREEN — no corner, no route; reduced motion ──────────────────────────────────────────

    /** @return list<string> */
    private function cornerDefects(): array
    {
        $defects = [];
        $none = $this->snackRun('no-corner');

        if ($none['final']['event_log'] !== [] && array_filter($none['final']['event_log'], static fn ($l) => str_contains($l, 'snack')) !== []) {
            $defects[] = 'no-corner wrote a snack line';
        }

        if ($this->held($none, self::IMPL_2, 'A25') === []) {
            $defects[] = 'no-corner did not keep idle-trip\'s A25 row';
        }

        foreach ($this->drawn($none) as $r) {
            if ($this->trips($r['frame']) !== []) {
                $defects[] = "no-corner walks at {$r['at']} ms to a corner its map does not place";

                break;
            }
        }

        $route = $this->snackRun('no-route');
        $lines = array_values(array_filter($route['final']['event_log'], static fn ($l) => str_contains($l, 'snack table')));

        if (count($lines) !== 1 || ! str_ends_with($lines[0], self::IMPL_2.': '.self::LINE)) {
            $defects[] = 'no-route did not write its one line: '.json_encode($lines);
        }

        foreach ($this->drawn($route) as $r) {
            if ($this->trips($r['frame']) !== []) {
                $defects[] = "no-route walks at {$r['at']} ms";

                break;
            }
        }

        return $defects;
    }

    public function test_green_no_corner_no_route(): void
    {
        $this->assertSame([], $this->cornerDefects());
    }

    /** two-visitors: two visitors away at one time stand at least a seat's drawn width and its side margin (§ 12) apart. */
    public function test_green_two_visitors_never_stand_on_one_point(): void
    {
        $this->assertSame(1, preg_match('/^\| \*\*Character rect\*\* \| \*\*([\d.]+) × [\d.]+\*\* px \|/m', $this->floorMd(), $w), '§ 12 carries no *Character rect* row in the form this test reads');
        $this->assertSame(1, preg_match('/^\| \*\*Walker clearance\*\* \| \*\*(\d+) px beside;/m', $this->floorMd(), $m), '§ 12 carries no *Walker clearance* row in the form this test reads');
        $pairs = 0;

        foreach ($this->drawn($this->snackRun('two-visitors')) as $r) {
            $at = array_column(array_column($this->trips($r['frame']), 'spot'), 'at');

            if (count($at) === 2) {
                $pairs++;
                $this->assertGreaterThanOrEqual((float) $w[1] + (int) $m[1], hypot($at[0]['x'] - $at[1]['x'], $at[0]['y'] - $at[1]['y']), "at {$r['at']} ms the two visitors stand on each other");
            }
        }

        $this->assertGreaterThan(0, $pairs, 'no frame draws both visitors — the run\'s premise is broken');
    }

    public function test_green_reduced_motion(): void
    {
        foreach (['idle-trip', 'intern-trip', 'two-visitors', 'recall-mid-trip', 'busy-trip'] as $run) {
            $r = $this->floorRun($run, null, ['reduce' => true]);
            $rows = array_values(array_filter($r['animation_log'], static fn ($x) => $x['animation_id'] === 'A25'));

            $this->assertNotSame([], $rows, "[{$run}] reduced motion wrote no A25 row");

            foreach ($rows as $row) {
                $this->assertFalse($row['motion'], "[{$run}] an A25 row under reduce has motion");
            }

            foreach ($this->drawn($r) as $x) {
                $this->assertSame([], $this->trips($x['frame']), "[{$run}] a trip under reduce");
                $this->assertEqualsCanonicalizing(['snack-table', 'snack-table-low'], array_values(array_intersect(['snack-table', 'snack-table-low'], array_column($x['frame']['scene']['scenery'], 'kind'))),
                    "[{$run}] the corner's tiles are not drawn under reduce");
            }
        }
    }

    /** A copy of the shipped tree with each `[file, anchor, replacement]` applied, every anchor found exactly once. */
    private function planted(array ...$edits): string
    {
        $dir = $this->mutatedModules(array_shift($edits));

        foreach ($edits as [$file, $anchor, $replacement]) {
            $target = $dir.DIRECTORY_SEPARATOR.$file;
            $original = (string) file_get_contents($target);
            $this->assertSame(1, substr_count($original, $anchor), "the plant's anchor is not in {$file} exactly once");
            file_put_contents($target, str_replace($anchor, $replacement, $original));
        }

        return $dir;
    }

    // ── card#12785 — GREEN — the busy break ──────────────────────────────────────────────────────────────────────────

    /** @return list<string> */
    private function busyDefects(?string $dir = null): array
    {
        $defects = [];
        $lines = $this->corner()['lines'];
        $returns = $this->corner()['return_lines'];
        $applied = 35000;

        // busy-trip: aimla-impl-1, `working`, goes with its break's line over its head, its desk drawing its facts at the
        // desk — `working`, the monitor lit, the chip — with the chair empty and no task bubble (card#12994: a bubble shows
        // only while its agent is at the desk); the working → working delta at 35 s does not cut the trip; the refresh at
        // its end seats it thinking (A4), its task bubble back with its trail.
        $busy = $this->snackRun('busy-trip', $dir);
        $trip = $this->anyTrip($busy, self::IMPL_1);

        if ($trip === null) {
            return ['busy-trip draws no trip for its working seat'];
        }

        [, $t, $at] = $trip;
        $break = $this->breakAt(self::IMPL_1, $t['start_s']);

        if ($break === null || $t['start_s'] !== $this->nextBreak(self::IMPL_1, intdiv($this->clockZero('busy-trip'), 1000) - 1)) {
            $defects[] = 'busy-trip\'s trip is not its chain\'s break';
        }

        $starts = [];
        $ends = null;

        foreach ($this->drawn($busy) as $r) {
            $now = $this->trips($r['frame'], self::IMPL_1);

            if ($now === []) {
                $ends ??= $r['at'] > $at ? $r : null;

                continue;
            }

            $starts[] = $now[0]['start_s'].' '.$now[0]['leg_kind'];

            if (($now[0]['thought']['text'] ?? null) !== $lines[$break['line'] ?? -1]) {
                $defects[] = "at {$r['at']} ms busy-trip's walker does not carry its break's line";
            }

            // card#13521: and its break's return line for the walk back, beside it.
            if (($now[0]['return_thought']['text'] ?? null) !== $returns[$break['return_line'] ?? -1]) {
                $defects[] = "at {$r['at']} ms busy-trip's walker does not carry its break's return line";
            }

            $desk = $this->desk($r['frame'], self::IMPL_1);
            $model = $r['frame']['desks']['desks'][self::IMPL_1];
            $kinds = array_column($desk['elements'], 'kind');

            if ($model['render_state']['value'] !== 'working' || $model['monitor']['lit'] === 'off' || ! in_array('chip', $kinds, true)
                || ! in_array('chair', $kinds, true) || $this->drawsCharacter($r['frame'], self::IMPL_1) || $desk['held'] !== null) {
                $defects[] = "at {$r['at']} ms busy-trip's desk does not draw its working facts and its empty chair";
            }

            if ($desk['bubble'] !== null) {
                $defects[] = "at {$r['at']} ms busy-trip's desk draws its task bubble while its walker is away";
            }
        }

        if (array_values(array_unique($starts)) !== ["{$t['start_s']} snack"] || ! in_array($applied, array_column(array_filter($this->drawn($busy),
            fn ($r) => $this->trips($r['frame'], self::IMPL_1) !== []), 'at'), true)) {
            $defects[] = 'busy-trip\'s working → working delta cut the trip, or the trip was not drawn on its render';
        }

        if ($ends === null || $ends['trigger'] !== 'walk end' || ($this->desk($ends['frame'], self::IMPL_1)['held']['animation_id'] ?? null) !== 'A4') {
            $defects[] = 'no paint-only refresh at busy-trip\'s end seats its walker thinking';
        }

        if ($ends === null || ($this->desk($ends['frame'], self::IMPL_1)['bubble']['text'] ?? null) === null
            || ($this->desk($ends['frame'], self::IMPL_1)['bubble']['trail'] ?? []) === []) {
            $defects[] = 'busy-trip\'s task bubble, with its trail, is not back when its walker sits down again';
        }

        // wakes-mid-trip: idle at the start — no thought — then `working` at 35 s: the trip goes on, and the walker thinks of
        // its break's food from that render.
        $wakes = $this->snackRun('wakes-mid-trip', $dir);
        $wbreak = $this->breakAt(self::IMPL_2, $this->firstTrip($wakes, self::IMPL_2)[1]['start_s']);
        $kinds = [];

        foreach ($this->drawn($wakes) as $r) {
            foreach ($this->trips($r['frame'], self::IMPL_2) as $wt) {
                $kinds[] = $wt['leg_kind'];
                $want = $r['at'] >= $applied ? $lines[$wbreak['line']] : null;
                $wantBack = $r['at'] >= $applied ? $returns[$wbreak['return_line']] : null;

                if (($wt['thought']['text'] ?? null) !== $want || ($wt['return_thought']['text'] ?? null) !== $wantBack) {
                    $defects[] = "at {$r['at']} ms wakes-mid-trip's walker's thoughts are not ".($want === null ? 'none' : 'its break\'s lines');
                }
            }
        }

        if (array_values(array_unique($kinds)) !== ['snack']) {
            $defects[] = 'wakes-mid-trip\'s idle → working delta cut the trip';
        }

        // intern-old-reporter: its interns read `working` at their word, so the intern goes thinking of food.
        $old = $this->snackRun('intern-old-reporter', $dir);
        $call = $this->snapshotSeat('intern-old-reporter', 'aimla-pm')['subagents'][0]['call_id'];
        $ot = $this->anyTrip($old, self::PM."~{$call}");

        if ($ot === null || ($ot[1]['thought']['text'] ?? null) !== $lines[$this->breakAt(self::PM."~{$call}", $ot[1]['start_s'])['line'] ?? -1]) {
            $defects[] = 'intern-old-reporter\'s busy intern carries no food thought, or another line than its break\'s';
        }

        // intern-trip: an idle intern carries none.
        foreach ($this->drawn($this->snackRun('intern-trip', $dir)) as $r) {
            foreach ($this->trips($r['frame']) as $it) {
                if (($it['thought'] ?? null) !== null || ($it['return_thought'] ?? null) !== null) {
                    $defects[] = "at {$r['at']} ms intern-trip's idle intern carries a food thought";
                }
            }
        }

        return $defects;
    }

    public function test_green_the_busy_break(): void
    {
        $this->assertSame([], $this->busyDefects());
    }

    // ── card#13521 — GREEN — the walk back's line ──────────────────────────────────────────────────────────────────────

    /**
     * busy-trip's walker, painted on both floors: its food line through its walk out and its dwell, its break's return
     * line from the first frame of its walk home, and no bubble on the frame that seats it.
     *
     * @return list<string>
     */
    private function returnPaintDefects(): array
    {
        $busy = $this->snackRun('busy-trip');
        [$frame, $trip, $at] = $this->firstTrip($busy, self::IMPL_1);
        $seated = null;

        foreach ($this->drawn($busy) as $r) {
            if ($r['at'] > $at && $this->trips($r['frame'], self::IMPL_1) === []) {
                $seated = $r['frame'];

                break;
            }
        }

        if ($seated === null) {
            return ['busy-trip draws no frame with its walker back at its desk'];
        }

        return $this->thoughtPaintDefects('busy-trip', $frame, $trip, $seated);
    }

    public function test_green_the_walk_back_carries_the_return_line_on_both_floors(): void
    {
        $this->assertSame([], $this->returnPaintDefects());
    }

    // ── RED ───────────────────────────────────────────────────────────────────────────────────────────

    /** RED — the bubble over the empty chair (card#12994): the away desk drawn keeping its task bubble. */
    public function test_red_the_bubble_over_the_empty_chair(): void
    {
        $dir = $this->planted([self::IN_FLIGHT, "    return Object.freeze({ ...model, character: false, pose: 'empty-chair', bubble: null, held: null });",
            "    return Object.freeze({ ...model, character: false, pose: 'empty-chair', held: null });"]);

        $this->assertNotSame([], array_filter($this->busyDefects($dir), static fn ($d) => str_contains($d, 'draws its task bubble while its walker is away')),
            'a desk drawing its task bubble over its empty chair and the busy guard saw nothing');
    }
}
