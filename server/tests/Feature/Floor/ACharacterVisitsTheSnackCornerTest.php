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
 *
 * ⛔ TWO IDLE WALKERS AT THE TABLES AT ONCE CHAT, AND A BUSY ONE NEVER DOES: when, towards whom and who speaks are re-derived
 * here from the two trips' own stands, never read back from the module that pairs them.
 */
class ACharacterVisitsTheSnackCornerTest extends TestCase
{
    use FollowsACharactersBreak;
    use ReadsTheWalkersThought;
    use DrivesTheFloorScreen;

    private const BREAK = 'snack';

    private const BREAK_ROW = 'A25';

    private const IMPL_1 = 'aimla-impl-1';

    private const IMPL_2 = 'aimla-impl-2';

    private const PM = 'aimla-pm';

    private const IN_FLIGHT = '../floor/in-flight.js';

    private const TRIPS = '../floor/trips.js';

    private const LINE = 'no open route between its desk and the snack table — drawn without the trip';

    // ── what a run drew ──────────────────────────────────────────────────────────────────────

    /** The first frame drawing a trip of the walker, with its effect. @return array{0: array, 1: array, 2: int} */
    private function firstTrip(array $result, string $walker, string $legKind = self::BREAK): array
    {
        return $this->anyTrip($result, $walker, $legKind) ?? $this->fail("the run drew no `{$legKind}` trip for {$walker}");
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
        $recall = $this->breakRun('recall-mid-trip');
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
                || ($this->deskIn($seated[0]['frame'], self::IMPL_2)['held']['animation_id'] ?? null) !== 'A7') {
                $defects[] = 'recall-mid-trip\'s walker is not seated with its hand up at the refresh that ends its walk home';
            }
        }

        // leave-mid-trip: A2's walk begins at the trip's point at the applying render's instant.
        $leave = $this->breakRun('leave-mid-trip');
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
        $stop = $this->breakRun('intern-stop-mid-trip');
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

            foreach ($this->drawn($this->breakRun($run)) as $r) {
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
        $none = $this->breakRun('no-corner');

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

        $route = $this->breakRun('no-route');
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

        foreach ($this->drawn($this->breakRun('two-visitors')) as $r) {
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
        $busy = $this->breakRun('busy-trip', $dir);
        $trip = $this->anyTrip($busy, self::IMPL_1, self::BREAK);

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

            $desk = $this->deskIn($r['frame'], self::IMPL_1);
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

        if ($ends === null || $ends['trigger'] !== 'walk end' || ($this->deskIn($ends['frame'], self::IMPL_1)['held']['animation_id'] ?? null) !== 'A4') {
            $defects[] = 'no paint-only refresh at busy-trip\'s end seats its walker thinking';
        }

        if ($ends === null || ($this->deskIn($ends['frame'], self::IMPL_1)['bubble']['text'] ?? null) === null
            || ($this->deskIn($ends['frame'], self::IMPL_1)['bubble']['trail'] ?? []) === []) {
            $defects[] = 'busy-trip\'s task bubble, with its trail, is not back when its walker sits down again';
        }

        // wakes-mid-trip: idle at the start — no thought — then `working` at 35 s: the trip goes on, and the walker thinks of
        // its break's food from that render.
        $wakes = $this->breakRun('wakes-mid-trip', $dir);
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
        $old = $this->breakRun('intern-old-reporter', $dir);
        $call = $this->snapshotSeat('intern-old-reporter', 'aimla-pm')['subagents'][0]['call_id'];
        $ot = $this->anyTrip($old, self::PM."~{$call}", self::BREAK);

        if ($ot === null || ($ot[1]['thought']['text'] ?? null) !== $lines[$this->breakAt(self::PM."~{$call}", $ot[1]['start_s'])['line'] ?? -1]) {
            $defects[] = 'intern-old-reporter\'s busy intern carries no food thought, or another line than its break\'s';
        }

        // intern-trip: an idle intern carries none.
        foreach ($this->drawn($this->breakRun('intern-trip', $dir)) as $r) {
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
        $busy = $this->breakRun('busy-trip');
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

    // ── GREEN — the chat ───────────────────────────────────────────────────────────────────────────────────────────

    /** § 12's *Snack chat*: how many loop frames each of two chatting walkers has the speech mark. */
    private function chatFrames(): int
    {
        $this->assertSame(1, preg_match('/^\| \*\*Snack chat\*\* \| the speech mark held for \*\*(\d+)\*\* loop frames/m', $this->floorMd(), $m), '§ 12 carries no *Snack chat* row in the form this test reads');

        return (int) $m[1];
    }

    /**
     * The chat two idle walkers' trips give each of them, re-derived from their stands at the table: per walker, the step to
     * the other's spot, the span both stand there and the spans it speaks through, ms into its own trip — or no entry where
     * their stands do not overlap.
     *
     * @param  array{0: array, 1: array}  $trips
     * @return array<string, array{toward: array{x: float, y: float}, span: array{0: int, 1: int}, turns: list<array{0: int, 1: int}>}>
     */
    private function chatOf(array $trips): array
    {
        $stands = [];

        foreach ($trips as $t) {
            $leg = $t['legs'][1];
            $from = $t['started_at'] + $leg['start'] * $t['frame_interval_ms'];
            $stands[] = ['trip' => $t, 'from' => $from, 'to' => $from + $leg['frames'] * $t['frame_interval_ms']];
        }

        usort($stands, static fn ($a, $b) => $a['from'] <=> $b['from']);
        [$from, $to] = [$stands[1]['from'], min(array_column($stands, 'to'))];
        $turn = $this->chatFrames() * $trips[0]['frame_interval_ms'];
        $chats = [];

        foreach ($to > $from ? $stands : [] as $i => $s) {
            $me = $s['trip'];
            $other = $stands[1 - $i]['trip'];
            $turns = [];

            for ($at = $from + $i * $turn; $at < $to; $at += 2 * $turn) {
                $turns[] = [(int) round($at - $me['started_at']), (int) round(min($to, $at + $turn) - $me['started_at'])];
            }

            $chats[$me['walker_key']] = [
                'toward' => ['x' => $other['spot']['at']['x'] - $me['spot']['at']['x'], 'y' => $other['spot']['at']['y'] - $me['spot']['at']['y']],
                'span' => [(int) round($from - $me['started_at']), (int) round($to - $me['started_at'])],
                'turns' => $turns,
            ];
        }

        return $chats;
    }

    /** @return list<string> */
    private function chatDefects(?string $dir = null): array
    {
        $defects = [];
        $span = static fn (array $w): array => [(int) round($w['from_ms']), (int) round($w['to_ms'])];

        foreach (['two-visitors' => PHP_INT_MAX, 'chat-turns-busy' => 35000] as $run => $busyFrom) {
            $before = $after = 0;

            foreach ($this->drawn($this->breakRun($run, $dir)) as $r) {
                $trips = $this->trips($r['frame']);
                $want = count($trips) === 2 && $r['at'] < $busyFrom ? $this->chatOf($trips) : [];
                $before += (int) ($want !== []);
                $after += (int) (count($trips) === 2 && $r['at'] >= $busyFrom);

                foreach ($trips as $t) {
                    $got = array_map(static fn (array $c): array => ['toward' => $c['toward'], 'span' => $span($c), 'turns' => array_map($span, $c['turns'])], $t['chats']);
                    $mine = isset($want[$t['walker_key']]) ? [$want[$t['walker_key']]] : [];

                    if ($got != $mine) {
                        $defects[] = "at {$r['at']} ms {$run}'s {$t['walker_key']} ".($mine === [] ? 'chats' : 'does not chat as the two stands say').': '.json_encode($got);
                    }
                }
            }

            if ($before === 0 || ($busyFrom < PHP_INT_MAX && $after === 0)) {
                $defects[] = "{$run} draws no frame with two walkers at the table on each side of its premise — nothing to read";
            }
        }

        return $defects;
    }

    public function test_green_two_idle_walkers_at_the_tables_chat_and_a_busy_one_does_not(): void
    {
        $this->assertSame([], $this->chatDefects());
    }

    /**
     * More than two at the tables, which no run of `fx-snack` draws: at each instant the walkers standing at one corner pair
     * off in the order they arrived, one left over with nobody, and a walker at another corner is in none of it.
     */
    public function test_green_walkers_at_one_corner_pair_off_in_the_order_they_arrived(): void
    {
        // A stand of `$from` … `$to` s at `x`, its trip begun a second before it, at 4 loop frames a second.
        $visitor = static fn (string $key, int $from, int $to, int $x, string $corner = 'aimla'): array => ['key' => $key, 'corner' => $corner, 'effect' => [
            'started_at' => ($from - 1) * 1000, 'frame_interval_ms' => 250,
            'legs' => [['kind' => 'walk', 'start' => 0, 'frames' => 4], ['kind' => 'stand', 'why' => 'snack', 'start' => 4, 'frames' => ($to - $from) * 4, 'at' => ['x' => $x, 'y' => 0]]],
        ]];
        $visitors = [$visitor('d', 30, 70, 400), $visitor('a', 10, 40, 100), $visitor('b', 12, 60, 200), $visitor('c', 20, 70, 300),
            $visitor('far', 10, 70, 900, 'other')];
        // restroom visits and walks home stand at no table
        $visitors[] = ['key' => 'home', 'corner' => 'aimla', 'effect' => ['started_at' => 0, 'frame_interval_ms' => 250, 'legs' => [['kind' => 'walk', 'start' => 0, 'frames' => 400]]]];
        $at = [11000, 12000, 25000, 35000, 45000, 65000, 70000];
        $said = $this->probe(['mode' => 'chats', 'cases' => [['visitors' => $visitors, 'at' => $at]]], null, __DIR__.'/walk-probe.mjs')[0];
        // who each of them is turned to, by the step to its partner's place
        $places = ['a' => 100, 'b' => 200, 'c' => 300, 'd' => 400];
        $with = [];

        foreach ($places as $key => $x) {
            $with[$key] = implode('', array_map(static fn (?array $c): string => $c === null ? '-' : array_search($x + $c['toward']['x'], $places, true), $said[$key]));
        }

        // 11 s: a alone. 12 and 25 s: a–b, c alone. 35 s: a–b, c–d. 45 s: a has left, so b–c. 65 s: b too, so c–d. 70 s: nobody.
        $this->assertSame(['a' => '-bbb---', 'b' => '-aaac--', 'c' => '---dbd-', 'd' => '---c-c-'], $with);
        $this->assertSame([null], array_values(array_unique([...$said['far'], ...$said['home']], SORT_REGULAR)), 'a walker at another corner, or at no table, chats');
        $this->assertSame([true, false], [$said['a'][1]['speaking'], $said['b'][1]['speaking']], 'the first to arrive does not speak first');
    }

    /**
     * The first frame of two-visitors with both walkers away, its two trips and the chat each has.
     *
     * @return array{0: array, 1: list<array>, 2: array}
     */
    private function chattingFrame(): array
    {
        foreach ($this->drawn($this->breakRun('two-visitors')) as $r) {
            $trips = $this->trips($r['frame']);

            if (count($trips) === 2 && ($chats = $this->chatOf($trips)) !== []) {
                return [$r['frame'], $trips, $chats];
            }
        }

        $this->fail('two-visitors draws no frame with both walkers away');
    }

    /** two-visitors' chat, painted: the mark over the one that speaks, the 3-D bodies turned to each other, the 2-D eyes turned. */
    public function test_green_the_chat_is_drawn_on_both_floors(): void
    {
        [$frame, $trips, $chats] = $this->chattingFrame();
        $paints = array_map(function (array $t) use ($frame, $chats): array {
            $c = $chats[$t['walker_key']];

            // the middle of each of the chat's turns, its own and its partner's
            $turn = $this->chatFrames() * $t['frame_interval_ms'];

            return ['scene' => $frame['scene'], 'effect' => $t, 'at' => range($c['span'][0] + $turn / 2, $c['span'][1] - 1, $turn)];
        }, $trips);
        $gazes = [];

        foreach ($this->probe(['paints' => $paints], dirname($this->moduleDir()), __DIR__.'/thought-paint-probe.mjs') as $i => ['chat' => $drawn]) {
            $key = $trips[$i]['walker_key'];
            $c = $chats[$key];

            $this->assertSame($c['turns'], $drawn['two_d']['mark'], "{$key}: the 2-D speech mark is not drawn through its turns alone");
            $this->assertSame([$c['span']], $drawn['two_d']['hidden'], "{$key}: the 2-D standing image does not give way through the chat alone");
            $this->assertSame([[$c['span']]], array_column($drawn['two_d']['gazes'], 'spans'), "{$key}: the 2-D turned eyes are not drawn through the chat alone");
            $gazes[] = $drawn['two_d']['gazes'][0]['href'];
            $spoken = 0;

            foreach ($drawn['three_d'] as $p) {
                $speaking = array_filter($c['turns'], static fn ($w) => $p['ms'] >= $w[0] && $p['ms'] < $w[1]) !== [];
                $spoken += (int) $speaking;

                $this->assertSame($speaking, $p['mark'], "{$key}: at {$p['ms']} ms the 3-D speech mark is ".($p['mark'] ? 'drawn' : 'missing'));
                $this->assertEqualsWithDelta(atan2($c['toward']['x'], $c['toward']['y']), $p['turn'], 1e-9, "{$key}: at {$p['ms']} ms the 3-D body does not face its partner");
            }

            $this->assertTrue($spoken > 0 && $spoken < count($drawn['three_d']), "{$key}: no instant read where it speaks, or none where it listens");
        }

        $this->assertNotSame($gazes[0], $gazes[1]);
    }

    /**
     * A chat that is over leaves each 3-D body standing the way it walked in: the walker whose partner left first, both of
     * them on the render that finds one working, and a page first painted there.
     */
    public function test_green_a_walker_whose_chat_is_over_stands_the_way_it_walked_in(): void
    {
        [$frame, $trips, $chats] = $this->chattingFrame();
        $paints = $walkedIn = $left = [];

        foreach ($trips as $t) {
            $key = $t['walker_key'];
            [$from, $to] = $chats[$key]['span'];
            $stand = $t['legs'][1];
            // The run walks both in facing front, the way a body nothing ever turned faces: these come in from the side.
            $points = [['x' => $stand['at']['x'] - 100, 'y' => $stand['at']['y']], $stand['at']];
            $t['legs'][0] = ['points' => $points, 'length' => 100] + $t['legs'][0];
            $walkedIn[$key] = M_PI / 2;
            $end = ($stand['start'] + $stand['frames']) * $t['frame_interval_ms'];
            $middle = ($from + $to) / 2;

            $this->assertNotEqualsWithDelta(atan2($chats[$key]['toward']['x'], $chats[$key]['toward']['y']), $walkedIn[$key], 0.1, "{$key} walks in facing its partner — a kept chat heading would not show");

            // chatting, then where it still stands alone — the one that stays longer
            $paints["{$key} painted mid-chat"] = ['scene' => $frame['scene'], 'effect' => $t, 'at' => [$middle, ...($end > $to ? [($to + $end) / 2] : [])], 'cut_at' => $middle];
            $paints["{$key} first painted there"] = ['scene' => $frame['scene'], 'effect' => ['elapsed_ms' => $middle, 'chats' => []] + $t];
            $left[$key] = $end > $to;
        }

        $this->assertCount(1, array_filter($left), 'not one of the two outstays the other');

        $turned = [];

        foreach (array_combine(array_keys($paints), $this->probe(['paints' => array_values($paints)], dirname($this->moduleDir()), __DIR__.'/thought-paint-probe.mjs')) as $name => ['chat' => $drawn]) {
            $key = explode(' ', $name)[0];
            $want = $walkedIn[$key];
            $turns = str_ends_with($name, 'there') ? ['a page first painted there' => $drawn['first_turn']] : ['one of them turned working' => $drawn['cut_turn']];

            if (isset($drawn['three_d'][1])) {
                $turns['its partner left'] = $drawn['three_d'][1]['turn'];
            }

            foreach ($turns as $how => $turn) {
                if ($turn === null || abs($turn - $want) > 1e-6) {
                    $turned[] = "{$key}, {$how}: turned ".json_encode($turn).", walked in at {$want}";
                }
            }
        }

        $this->assertSame([], $turned);
    }

    // ── RED ───────────────────────────────────────────────────────────────────────────────────────────

    /** RED — the bubble over the empty chair (card#12994): the away desk drawn keeping its task bubble. */
    public function test_red_the_bubble_over_the_empty_chair(): void
    {
        $dir = $this->mutatedModules([self::IN_FLIGHT, "    return Object.freeze({ ...model, character: false, pose: 'empty-chair', act: null, bubble: null, held: null });",
            "    return Object.freeze({ ...model, character: false, pose: 'empty-chair', act: null, held: null });"]);

        $this->assertNotSame([], array_filter($this->busyDefects($dir), static fn ($d) => str_contains($d, 'draws its task bubble while its walker is away')),
            'a desk drawing its task bubble over its empty chair and the busy guard saw nothing');
    }

    /** RED — a busy walker that chats: the corner handing the pairing every walker that may trip, not the idle ones alone. */
    public function test_red_a_working_walker_chats(): void
    {
        $dir = $this->mutatedModules([self::TRIPS, 'walkers.filter((w) => w.eligible && !w.busy)', 'walkers.filter((w) => w.eligible)']);

        $this->assertNotSame([], array_filter($this->chatDefects($dir), static fn ($d) => str_contains($d, "chat-turns-busy's aimla-impl-2 chats")),
            'a working walker chatting at the snack tables and the chat guard saw nothing');
    }
}
