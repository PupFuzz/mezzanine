<?php

namespace Tests\Feature\Floor;

use Tests\TestCase;

/**
 * ⛔ APPENDIX B STEP 2's OWN GATE — `server/public/js/wire/animation-log.js` against the module
 * contract `docs/design/FLOOR.md § 11` states, bound by bound, driven under `node` through the
 * shipped file. Bound (v) is the id→class re-derivation and is
 * `AnimationLogClassPopulationMatchesTheDocumentTest`'s.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ EVERY CHECK IS A DEFECT LIST, AND THE SAME LIST IS WHAT ITS CONTROL READS. Each bound is one
 * method returning the defects it finds in a module directory; the bound's test requires that list
 * to be empty on the shipped module, and `test_the_guard_goes_red_against_each_defect_it_exists_to_catch`
 * plants the defect the bound exists to refuse into a copy and requires the SAME method to name it.
 * A control that re-asserted the predicate in its own words would be a second copy of the check,
 * free to pass while the first had gone blind.
 *
 * ⛔ A REFUSAL IS REQUIRED BY CLASS AND MESSAGE, AND THE LOG MUST NOT MOVE. "It threw" is not the
 * bound: a module that lost its episode guard still throws — a `TypeError` off an `undefined`
 * lookup — and a check satisfied by any throw passes it. So every refusal check names
 * `AnimationLogRefusal`, matches the refusal's own words, and compares `rows` before and after.
 *
 * ⛔ NO SCENARIO KNOWS AN ID'S CLASS. A scenario names the § 6.2 id it drives, and `opening()` reads
 * which entry point that id goes through from `documentAnimationClasses()`, so bound (v) holds for
 * this test as it does for the population test. A scenario can still depend on the class it was
 * written for — leaving an episode needs an id § 6.2 classes `held` — so each such dependency is
 * checked, and a § 6.2 reclass reds it as `stale:<id>` rather than quietly driving something else.
 *
 * ⚠ WHAT THIS DOES NOT CHECK, so a green is not read as more than it is: that a renderer starts
 * its animations through this module at all (§ 11's NOT MECHANIZED paragraph), and anything a
 * renderer does with a refusal (the steps that build a renderer own that). Bound (ii) is checked
 * over the identifiers a switch would have to read and over the module's export set; what neither
 * sees is stated in § 11 bound (ii), and is not restated here.
 */
class TheAnimationLogRecordsEveryClaimBearingEpisodeTest extends TestCase
{
    use DrivesTheAnimationLogModule;

    private const EPISODE_REFUSAL = '/is an unknown or already-left episode/';

    private const AT_REFUSAL = '/no `at` was supplied/';

    /** Identifiers a harness/production switch would have to read — the environment it runs in. */
    private const ENVIRONMENT = ['process', 'globalThis', 'window', 'document', 'navigator', 'location',
        'self', 'NODE_ENV', 'typeof', 'try', 'catch', 'import', 'require'];

    /** Identifiers a module that read its own clock would have to name. */
    private const CLOCKS = ['Date', 'performance', 'setTimeout', 'setInterval', 'requestAnimationFrame'];

    /** The module's whole export set, sorted — § 11's call surface names both. */
    private const EXPORTS = ['AnimationLogRefusal', 'createAnimationLog'];

    // ------------------------------------------------------------------------------ the bounds --

    public function test_a_row_is_section_11s_tuple_in_its_order_on_every_class_and_phase(): void
    {
        $this->assertNotSame([], $this->documentRowTuple(),
            "§ 11's row tuple did not parse — every key comparison below would be against nothing");

        $this->assertSame([], $this->tupleDefects(), 'a row the module writes is not § 11\'s tuple');
    }

    public function test_bound_i_an_unknown_episode_is_refused(): void
    {
        $this->assertSame([], $this->unknownEpisodeDefects(), 'RED 1 — bound (i), an unknown episode');
    }

    public function test_bound_i_an_already_left_episode_is_refused(): void
    {
        $this->assertSame([], $this->alreadyLeftDefects(), 'RED 2 — bound (i), a double `left`');
    }

    public function test_every_episode_id_is_fresh(): void
    {
        $this->assertSame([], $this->freshIdDefects(), 'RED 3 — two opening rows share an episode_id');
    }

    public function test_bound_i_an_edge_rows_id_is_refused_like_an_unknown_one(): void
    {
        $this->assertSame([], $this->edgeIdDefects(), 'RED 4 — bound (i), an edge row\'s id handed to leaveHeld');
    }

    public function test_a_seatless_row_records_null_as_null(): void
    {
        $this->assertSame([], $this->nullSeatDefects(), 'RED 5 — A14/A17\'s null seat and install');
    }

    public function test_bound_ii_a_refusal_throws_and_nothing_in_the_module_asks_where_it_runs(): void
    {
        $this->assertSame([], $this->switchDefects(),
            'bound (ii) — the module carries something a harness/production switch would read');
    }

    public function test_bound_iii_an_out_of_table_animation_and_a_null_cause_are_recorded_as_given(): void
    {
        $this->assertSame([], $this->unvalidatedDefects(), 'RED 6 — bound (iii), no validation against § 6.2');
    }

    public function test_a_left_row_never_claims_motion(): void
    {
        $this->assertSame([], $this->leftMotionDefects(), 'RED 7 — a `left` row with motion');
    }

    public function test_bound_vi_at_is_the_callers_on_every_call_and_a_call_without_one_is_refused(): void
    {
        $this->assertSame([], $this->callerClockDefects(), 'RED 8 — bound (vi), the caller\'s `at`');
    }

    public function test_bound_iv_a_left_row_earlier_than_its_entry_is_recorded(): void
    {
        $this->assertSame([], $this->orderingDefects(), 'RED 9 — bound (iv), no ordering check in the module');
    }

    // ------------------------------------------------------------------------ the defect lists --

    /**
     * A refused op: the refusal's class and words, and a log that did not move.
     *
     * @param  array<string, mixed>  $result
     * @return array<string, string>
     */
    private function refusalDefects(array $result, string $pattern): array
    {
        $defects = [];
        $error = $result['error'];

        if ($error === null) {
            $defects['refusal'] = "{$result['op']}(".json_encode($result['episode']).') was not refused';
        } elseif ($error['name'] !== self::REFUSAL || preg_match($pattern, $error['message']) !== 1) {
            $defects['refusal'] = "{$result['op']}(".json_encode($result['episode'])
                .") threw {$error['name']}: {$error['message']} — not this refusal";
        }

        if ($result['rows_after'] !== $result['rows_before']) {
            $defects['rows'] = "{$result['op']} was refused and the log changed anyway: "
                .json_encode(array_slice($result['rows_after'], count($result['rows_before'])));
        }

        return $defects;
    }

    /** @return array<string, string> */
    private function accepted(array $result): array
    {
        return $result['error'] === null ? [] : ['refused' => "{$result['op']} threw "
            ."{$result['error']['name']}: {$result['error']['message']}"];
    }

    /** @return array<string, string> */
    private function tupleDefects(): array
    {
        $tuple = $this->documentRowTuple();
        $out = $this->scenario([
            $this->opening('A1'),
            $this->opening('A3'),
            ['op' => 'leaveHeld', 'episode' => ['returned_by' => 1], 'args' => ['cause' => 'v-9', 'at' => 3000]],
        ]);

        $defects = $out['stale'];
        $written = [];

        foreach ($out['rows'] as $row) {
            $written[] = "{$row['class']}/{$row['phase']}";

            if (array_keys($row) !== $tuple) {
                $defects["tuple:{$row['class']}"] = "{$row['class']}/{$row['phase']} row keys "
                    .json_encode(array_keys($row)).' against § 11\'s '.json_encode($tuple);
            }
        }

        // "On every class and phase" is this scenario's point: a reclass that left it writing one
        // class only would compare nothing on the other.
        if ($written !== [] && array_diff(['edge/fired', 'held/entered', 'held/left'], $written) !== []) {
            $defects['tuple:coverage'] = 'the scenario wrote '.json_encode($written).', not a row of every class and phase';
        }

        return $defects + ($out['rows'] === [] ? ['tuple:edge' => 'no row was written'] : []);
    }

    /** @return array<string, string> */
    private function unknownEpisodeDefects(): array
    {
        $out = $this->scenario([
            $this->opening('A3'),
            ['op' => 'leaveHeld', 'episode' => 'ep-unknown', 'args' => ['cause' => 'v-9', 'at' => 3000]],
        ]);

        return $out['stale'] + $this->refusalDefects($out['results'][1], self::EPISODE_REFUSAL);
    }

    /** @return array<string, string> */
    private function alreadyLeftDefects(): array
    {
        $out = $this->scenario([
            $this->opening('A3'),
            ['op' => 'leaveHeld', 'episode' => ['returned_by' => 0], 'args' => ['cause' => 'v-9', 'at' => 3000]],
            ['op' => 'leaveHeld', 'episode' => ['returned_by' => 0], 'args' => ['cause' => 'v-10', 'at' => 4000]],
        ]);

        $first = $this->accepted($out['results'][1]);

        return $out['stale'] + ($first === [] ? [] : ['first-leave' => $first['refused']])
            + $this->refusalDefects($out['results'][2], self::EPISODE_REFUSAL);
    }

    /** @return array<string, string> */
    private function freshIdDefects(): array
    {
        $out = $this->scenario([
            $this->opening('A3'),
            $this->opening('A7', null, ['seat_id' => 'aimla-review']),
            $this->opening('A5'),
        ]);

        // The two returned ids compared below exist only if § 6.2 still classes A3 and A7 `held`:
        // `edge` returns nothing, and a null beside an id compares as two different ids.
        $stale = $out['stale'];

        foreach (['A3', 'A7'] as $i => $id) {
            if ($out['results'][$i]['returned'] === null) {
                $stale["stale:{$id}"] = "{$id}'s opening returned no episode id — § 6.2 no longer classes {$id} `held`, "
                    .'and this scenario compares the ids two held entries return';
            }
        }

        $ids = array_column($out['rows'], 'episode_id');

        return $ids === array_unique($ids) && $out['results'][0]['returned'] !== $out['results'][1]['returned']
            ? $stale : $stale + ['fresh' => 'opening rows share an episode_id: '.json_encode($ids)];
    }

    /** @return array<string, string> */
    private function edgeIdDefects(): array
    {
        $out = $this->scenario([
            $this->opening('A3'),
            $this->opening('A5'),
            ['op' => 'leaveHeld', 'episode' => ['row' => 1], 'args' => ['cause' => 'v-9', 'at' => 3000]],
        ]);

        // The id handed to leaveHeld must be an EDGE row's, or the refusal below is bound (i)'s
        // ordinary case and says nothing about the id space the two classes share.
        $handed = $out['results'][2]['rows_before'][1] ?? null;
        $stale = ($handed['class'] ?? null) === 'edge' ? [] : ['stale:A5' => 'the row this scenario hands to '
            .'leaveHeld is '.json_encode($handed).', not an edge row — § 6.2 no longer classes A5 `edge`'];

        return $out['stale'] + $stale + $this->refusalDefects($out['results'][2], self::EPISODE_REFUSAL);
    }

    /** @return array<string, string> */
    private function nullSeatDefects(): array
    {
        $out = $this->scenario(array_map(fn (string $id): array => $this->opening($id, null, [
            'cause' => 'hb-1', 'install_id' => null, 'seat_id' => null, 'motion' => true, 'at' => 1000,
        ]), ['A14', 'A17']));

        foreach ($out['rows'] as $row) {
            if ($row['install_id'] !== null || $row['seat_id'] !== null) {
                return $out['stale'] + ['null' => "{$row['animation_id']} wrote install_id ".json_encode($row['install_id'])
                    .' and seat_id '.json_encode($row['seat_id']).' for a null it was given'];
            }
        }

        return $out['stale'] + (count($out['rows']) === 2 ? [] : ['null' => 'the heartbeat rows were not written']);
    }

    /** @return array<string, string> */
    private function switchDefects(): array
    {
        // A flag a caller sets has to be reachable from outside the module, and the module's whole
        // outside is its export set — which an identifier scan of its source cannot see.
        $exports = $this->probe(['ops' => []])['exports'];
        sort($exports);

        $defects = $exports === self::EXPORTS ? [] : ['exports' => 'the module exports '.json_encode($exports)
            .', not exactly '.json_encode(self::EXPORTS).' — an export beyond those is a switch a caller can set'];

        return $defects + array_filter($this->sourceDefects(),
            static fn (string $key): bool => ! str_starts_with($key, 'clock:'), ARRAY_FILTER_USE_KEY);
    }

    /**
     * The source-level half of bounds (ii) and (vi), over the comment-stripped module.
     *
     * @return array<string, string>
     */
    private function sourceDefects(): array
    {
        $source = $this->animationLogSource();
        $defects = [];

        // § 11 (card#7341 step 8, § 14 item 26): the factory takes ONE optional argument, the
        // retention bound, and nothing else — a row count is not a switch, and any other parameter
        // (an options object, a flag) is one a caller sets.
        if (preg_match('/export function createAnimationLog\(\s*(retention\s*)?\)/', $source) !== 1) {
            $defects['factory-parameters'] = 'createAnimationLog takes an argument other than its retention bound — an option is a switch a caller sets';
        }

        foreach (['environment' => self::ENVIRONMENT, 'clock' => self::CLOCKS] as $kind => $names) {
            foreach ($names as $name) {
                if (preg_match('/(?<![\w$.])'.preg_quote($name, '/').'(?![\w$])/', $source) === 1) {
                    $defects["{$kind}:{$name}"] = "the module's code names `{$name}`";
                }
            }
        }

        return $defects;
    }

    /** @return array<string, string> */
    private function unvalidatedDefects(): array
    {
        $given = ['animation_id' => 'not-in-table', 'cause' => null, 'install_id' => 'i1', 'seat_id' => 's1', 'motion' => true, 'at' => 500];
        $out = $this->drive([
            ['op' => 'enterHeld', 'args' => $given],
            ['op' => 'edge', 'args' => ['animation_id' => 'breathe'] + $given],
        ]);

        $defects = $this->accepted($out['results'][0]) + $this->accepted($out['results'][1]);

        foreach ([['enterHeld', 'not-in-table'], ['edge', 'breathe']] as $i => [$op, $id]) {
            $row = $out['rows'][$i] ?? null;

            if ($row === null || $row['animation_id'] !== $id || $row['cause'] !== null) {
                $defects['refused'] ??= "{$op} did not record animation_id {$id} with a null cause: ".json_encode($row);
            }
        }

        return $defects;
    }

    /** @return array<string, string> */
    private function leftMotionDefects(): array
    {
        $out = $this->scenario([
            $this->opening('A3'),
            ['op' => 'leaveHeld', 'episode' => ['returned_by' => 0], 'args' => ['cause' => 'v-9', 'at' => 3000]],
        ]);

        $left = $out['rows'][1] ?? null;

        return $out['stale'] + ($left !== null && $left['motion'] === false
            ? [] : ['motion' => 'the left row of a moving episode reads '.json_encode($left)]);
    }

    /** @return array<string, string> */
    private function callerClockDefects(): array
    {
        $out = $this->scenario([
            $this->opening('A5', null, ['at' => 1000]),
            $this->opening('A3', null, ['at' => 999999999999]),
            $this->withoutAt($this->opening('A5')),
            $this->withoutAt($this->opening('A3')),
            ['op' => 'leaveHeld', 'episode' => ['returned_by' => 1], 'args' => ['cause' => 'v-9']],
            // the call forms with no argument object at all, and a leave with no options
            ['op' => 'edge'],
            ['op' => 'enterHeld'],
            ['op' => 'leaveHeld', 'episode' => ['returned_by' => 1]],
            // the same three calls given an explicit null where the argument object goes
            ['op' => 'edge', 'args' => null],
            ['op' => 'enterHeld', 'args' => null],
            ['op' => 'leaveHeld', 'episode' => ['returned_by' => 1], 'args' => null],
            // the refused leaves above must not have closed the episode: this one is accepted
            ['op' => 'leaveHeld', 'episode' => ['returned_by' => 1], 'args' => ['cause' => 'v-9', 'at' => 1000000000000]],
        ]);

        $defects = $out['stale'];
        $stamped = array_column(array_slice($out['results'][1]['rows_after'], 0, 2), 'at');

        if ($stamped !== [1000, 999999999999]) {
            $defects['at-replaced'] = 'rows given at 1000 and 999999999999 carry '.json_encode($stamped);
        }

        foreach (['omitted-at' => [2, 3, 4], 'no-argument' => [5, 6, 7], 'null-argument' => [8, 9, 10]] as $form => $indices) {
            foreach ($indices as $i) {
                foreach ($this->refusalDefects($out['results'][$i], self::AT_REFUSAL) as $what => $detail) {
                    $defects["{$form}:{$what}"] ??= $detail;
                }
            }
        }

        if ($out['results'][11]['error'] !== null) {
            $defects['refusal-moved-state'] = 'a leave refused for its missing `at` closed the episode anyway: '
                .$out['results'][11]['error']['message'];
        }

        return $defects + array_filter($this->sourceDefects(),
            static fn (string $key): bool => str_starts_with($key, 'clock:'), ARRAY_FILTER_USE_KEY);
    }

    /** @return array<string, string> */
    private function orderingDefects(): array
    {
        $out = $this->scenario([
            $this->opening('A3', null, ['at' => 2000]),
            ['op' => 'leaveHeld', 'episode' => ['returned_by' => 0], 'args' => ['cause' => 'v-9', 'at' => 1000]],
        ]);

        $left = $out['rows'][1] ?? null;

        return $out['stale'] + ($out['results'][1]['error'] === null && $left !== null && $left['at'] === 1000
            ? [] : ['ordering' => 'a left row earlier than its entry was not recorded as given: '
                .json_encode($out['results'][1]['error'] ?? $left)]);
    }

    // ------------------------------------------------------------------------------ the scenarios --

    /**
     * Drive `$ops`, and name every leave that pairs with an op which opened no episode.
     *
     * Only `enterHeld` returns an episode id, so a `returned_by` pairing with any other op is a
     * scenario whose id § 6.2 no longer classes `held`. It is keyed `stale:<id>`, so a reclass reds
     * by name rather than as a refusal the scenario never meant to provoke.
     *
     * @param  list<array<string, mixed>>  $ops
     * @return array{results: list<array<string, mixed>>, rows: list<array<string, mixed>>, stale: array<string, string>}
     */
    private function scenario(array $ops, ?string $moduleDir): array
    {
        $stale = [];

        foreach ($ops as $op) {
            $pair = is_array($op['episode'] ?? null) ? ($op['episode']['returned_by'] ?? null) : null;

            if ($pair !== null && $ops[$pair]['op'] !== 'enterHeld') {
                $id = $ops[$pair]['args']['animation_id'];
                $stale["stale:{$id}"] = "a leave pairs with {$id}, which § 6.2's class sends through "
                    ."`{$ops[$pair]['op']}` — that opens no episode, and this scenario was written for a held one";
            }
        }

        return $this->drive($ops, $moduleDir) + ['stale' => $stale];
    }

    /**
     * The opening call for a § 6.2 id, through the entry point the document's Class column names.
     *
     * @param  array<string, mixed>  $args  the fields that differ from `seatRow()`'s
     * @return array{op: string, args: array<string, mixed>}
     */
    private function opening(string $animationId, ?string $md = null, array $args = []): array
    {
        $class = $this->documentAnimationClasses($md)[$animationId]
            ?? $this->fail("{$animationId} is not a row of § 6.2's table as parsed — a scenario names an id the document does not carry");

        return ['op' => $class === 'held' ? 'enterHeld' : 'edge', 'args' => $args + $this->seatRow($animationId)];
    }

    /**
     * @param  array{op: string, args: array<string, mixed>}  $op
     * @return array{op: string, args: array<string, mixed>}
     */
    private function withoutAt(array $op): array
    {
        unset($op['args']['at']);

        return $op;
    }

    /**
     * An opening call's arguments on an ordinary seat.
     *
     * @return array<string, mixed>
     */
    private function seatRow(string $animationId): array
    {
        return ['animation_id' => $animationId, 'cause' => 'v-8', 'install_id' => 'aimla', 'seat_id' => 'aimla-pm', 'motion' => true, 'at' => 2000];
    }
}
