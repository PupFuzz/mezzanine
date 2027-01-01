<?php

namespace Tests\Feature\Floor;

use DateTimeImmutable;
use DateTimeZone;
use Tests\Feature\Support\DrivesAShippedClientModule;

/**
 * The rig the client-protocol tests share — the PROTOCOL's half of it. The generic half (run the
 * shipped module under `node`, run a mutated copy, assert a plant's anchor exists exactly once,
 * strip a module's comments for a source-level bound) is
 * `Tests\Feature\Support\DrivesAShippedClientModule` and is not restated here.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ WHAT IS LEFT HERE IS WHAT IS THE PROTOCOL'S: which directory ships (`wire/`), which probe
 * drives it, and the FIXTURE FILES — because a fixture is the thing a test must not inline.
 *
 * ⛔ EVERY BYTE A TEST REPLAYS IS IN THE DIFF. Each run lives under a named key in a checked-in
 * JSON file and is loaded by name; no test builds a snapshot, a delta or a scripted response in
 * PHP. A scenario assembled in a test is a scenario only that test's author has ever read, and the
 * whole point of `docs/design/FLOOR.md § 11`'s fixture table is that the same bytes are replayable
 * by anyone.
 *
 * ⛔ `replay()` ASSERTS NO UNSCRIPTED REQUEST AND NO UNHANDLED REJECTION, on every run including a
 * planted one. A plant must red on the FIELD its defect diverges on — that is the class rule every
 * row of § 5's register obeys — and a plant that also happened to issue a stray request would
 * otherwise "red" for a reason nobody wrote down. The two opt-outs exist for the controls whose
 * defect IS one of those two things.
 */
trait DrivesTheFleetClientModule
{
    use DrivesAShippedClientModule;

    /** The one file this rig's plants are anchored in, and whose source the determinism bound scans. */
    protected const MODULE = 'fleet-client.js';

    protected function moduleDir(): string
    {
        return realpath(__DIR__.'/../../../public/js/wire')
            ?: $this->fail('server/public/js/wire does not exist — the module this suite tests is not there');
    }

    protected function probeScript(): string
    {
        return __DIR__.'/fleet-client-probe.mjs';
    }

    /**
     * One checked-in fixture file, decoded.
     *
     * @return array<string, mixed>
     */
    protected function fixtureFile(string $name): array
    {
        $path = __DIR__.'/fixtures/'.$name.'.json';

        $this->assertFileExists($path, "the fixture file {$name}.json is not there — no test may inline its bytes");

        $decoded = json_decode((string) file_get_contents($path), true);

        $this->assertIsArray($decoded, "{$name}.json is not JSON");

        return $decoded;
    }

    /**
     * Every checked-in fixture file's name, DERIVED from the directory rather than listed.
     *
     * ⛔ ONE POPULATION FOR EVERY READER. The run lookup below and the seat-object check
     * (`EveryFixtureSeatMatchesThePublishedSeatObjectTest`) each carried their own hand list of
     * these names, so a new fixture file was loadable by one and invisible to the other — a seat
     * object no check had read. A run name held by two files is refused, because which of them a
     * lookup returned would depend on the order the directory happened to list them in.
     *
     * @return list<string>
     */
    protected function fixtureFileNames(): array
    {
        return $this->fixtureIndex()['files'];
    }

    /**
     * The fixture files' names, and the file each run is in — derived once per process, since the files are checked-in
     * bytes and every run lookup reads this.
     *
     * @return array{files: list<string>, runs: array<string, string>}
     */
    private function fixtureIndex(): array
    {
        static $derived = null;

        if ($derived !== null) {
            return $derived;
        }

        $names = array_map(
            static fn (string $path): string => basename($path, '.json'),
            glob(__DIR__.'/fixtures/*.json') ?: [],
        );

        sort($names);

        $this->assertNotSame([], $names, 'no fixture file was found — every lookup below would read nothing');

        $runs = [];

        foreach ($names as $name) {
            foreach (array_keys($this->fixtureFile($name)['runs'] ?? []) as $run) {
                if (isset($runs[$run])) {
                    $this->fail("the run {$run} is held by both {$runs[$run]} and {$name}");
                }

                $runs[$run] = $name;
            }
        }

        return $derived = ['files' => $names, 'runs' => $runs];
    }

    /**
     * One named run out of the file that holds it. § 4.3's table says which file that is; this is
     * the same mapping, derived from the files themselves rather than restated.
     *
     * @return array<string, mixed>
     */
    protected function fixture(string $run): array
    {
        $file = $this->fixtureIndex()['runs'][$run]
            ?? $this->fail("no checked-in fixture file holds a run named {$run}");

        return $this->fixtureFile($file)['runs'][$run];
    }

    /**
     * Replay one run and return its record list.
     *
     * @param  array<string, mixed>  $overrides  merged into the scenario (`repeat`, for instance)
     * @return array{records: list<array<string, mixed>>, final: array<string, mixed>, unscripted: list<string>, listeners: list<array<string, int>>, pending_timers: int, rejections: list<string>}
     */
    protected function replay(string $run, ?string $moduleDir = null, array $overrides = [], bool $allowUnscripted = false, bool $allowRejections = false): array
    {
        return $this->settledRun($run, $this->probe(array_merge($this->fixture($run), $overrides), $moduleDir), $allowUnscripted, $allowRejections);
    }

    /**
     * Many runs, each replayed as `replay()` replays one and held to the same assertions, `cores()` probes alive together.
     * `$each($run, $result)` is called run by run as each probe ends, in no fixed order, so a caller that keeps only what it
     * reads never holds every run's frames at once.
     *
     * Each run has a probe of its own unless `$shared`, which deals the runs out over a few probes — starting one and
     * warming up the scene code costs about what a short run does. ⛔ `$shared` IS FOR A CHECK THAT READS EACH RUN BY ITSELF.
     * The runs of one probe share whatever the shipped modules remember (`floor/trips.js` keeps the break chains it has
     * derived), as two viewers' pages never do, so a check comparing one run with another could miss a page-dependent answer.
     *
     * @param  array<string, array<string, mixed>>  $runs  the overrides of each run, by run name
     * @param  callable(string, array<string, mixed>): void  $each
     */
    protected function replayEach(array $runs, callable $each, ?string $moduleDir = null, bool $shared = false): void
    {
        // Shared, four hands to a core, so one hand of long runs does not leave the other cores idle at the end.
        $hands = $shared ? 4 * $this->cores() : max(1, count($runs));
        $names = [];
        $payloads = [];

        foreach (array_keys($runs) as $i => $run) {
            $names['hand '.$i % $hands][] = $run;
            $payloads['hand '.$i % $hands]['scenarios'][] = array_merge($this->fixture($run), $runs[$run]);
        }

        $this->runProbes($payloads, $this->cores(), null, function (string $hand, ?int $status, string $stdout, string $stderr) use ($each, $names): void {
            // One line per run, in order: the first run with no line is the one the probe died on.
            $lines = $stdout === '' ? [] : explode("\n", rtrim($stdout, "\n"));

            foreach ($names[$hand] as $i => $run) {
                $each($run, $this->settledRun($run, $this->probeAnswer(isset($lines[$i]) ? 0 : $status, $lines[$i] ?? '', "[{$run}] ".$stderr)));
            }

            $this->assertSame(0, $status, "the client probe failed after its last run:\n".$stderr);
        }, $moduleDir);
    }

    /**
     * The one run of a probe's answer, held to what every replayed run must be.
     *
     * @param  array<string, mixed>  $out
     * @return array<string, mixed>
     */
    private function settledRun(string $run, array $out, bool $allowUnscripted = false, bool $allowRejections = false): array
    {
        $this->assertArrayHasKey('runs', $out, 'the fleet-client probe printed no runs');

        $result = $out['runs'][0];

        if (! $allowUnscripted) {
            $this->assertSame([], $result['unscripted'],
                "[{$run}] the client issued requests the fixture scripted no response for — the run is "
                .'not the scenario anyone wrote');
        }

        if (! $allowRejections) {
            $this->assertSame([], $result['rejections'],
                "[{$run}] the client left a promise rejection unhandled — a run that threw inside its own "
                .'continuation is not a green run');
        }

        return $result;
    }

    /**
     * `$run`'s messages behind a `fleet.health` at `$atMs`, for `replay()`'s overrides. A server's stream
     * opens with that frame, so the client's read behind it (FLOOR.md § 2.2) has answered before the
     * run's own first message arrives. It carries the first snapshot's own `fleet{}`, so it changes nothing.
     *
     * @return array{messages: list<array<string, mixed>>}
     */
    protected function streamSpeaksFirst(string $run, int $atMs): array
    {
        $fixture = $this->fixture($run);
        $snapshot = $fixture['http']['/api/fleet/snapshot'][0]['body'];

        $this->assertLessThan($fixture['messages'][0]['at_ms'], $atMs, "[{$run}] already has a message by {$atMs} ms");

        return ['messages' => [
            ['at_ms' => $atMs, 'envelope' => [
                'feed_version' => $fixture['messages'][0]['envelope']['feed_version'],
                't' => 'fleet.health',
                'server_time' => $snapshot['server_time'],
                'fleet' => $snapshot['fleet'],
            ]],
            ...$fixture['messages'],
        ]];
    }

    /**
     * `$run` with every snapshot `503` answered by a web server's own HTML page in place of the JSON refusal, for
     * `replay()`'s overrides. The page is the one `discovery_non_object` carries.
     *
     * @return array{http: array<string, list<array<string, mixed>>>}
     */
    protected function refusedWithAPage(string $run): array
    {
        $page = array_column($this->fixture('discovery_non_object')['http']['/api/fleet/snapshot'], 'text')[0];
        $http = $this->fixture($run)['http'];
        $pages = 0;

        foreach ($http['/api/fleet/snapshot'] as $i => $answer) {
            if ($answer['status'] === 503) {
                unset($answer['body']);
                $http['/api/fleet/snapshot'][$i] = ['text' => $page] + $answer;
                $pages++;
            }
        }

        $this->assertGreaterThan(0, $pages, "[{$run}] scripts no snapshot 503 to answer with a page");

        return ['http' => $http];
    }

    /**
     * Every run of a scenario, for the determinism bound: `repeat` runs in ONE probe process.
     *
     * @return list<array<string, mixed>>
     */
    protected function replayRepeatedly(string $run, int $times, ?string $moduleDir = null): array
    {
        $out = $this->probe(array_merge($this->fixture($run), ['repeat' => $times]), $moduleDir);

        $this->assertCount($times, $out['runs'], "the probe did not return {$times} runs");

        return $out['runs'];
    }

    /**
     * The seat map a run ends on, as `key => the held object`.
     *
     * @param  array<string, mixed>  $result
     * @return array<string, mixed>
     */
    protected function finalSeats(array $result): array
    {
        return $result['final']['seats'];
    }

    /**
     * Requests filtered to one surface — never the unfiltered list, because a seat-request count
     * asserted over a list that also carries snapshot requests moves for the wrong reason.
     *
     * @param  array<string, mixed>  $result
     * @return list<string>
     */
    protected function seatRequests(array $result): array
    {
        return array_values(array_filter(
            $result['final']['requests'],
            static fn (string $p): bool => str_starts_with($p, '/api/fleet/seats/'),
        ));
    }

    /**
     * @param  array<string, mixed>  $result
     * @return list<string>
     */
    protected function snapshotRequests(array $result): array
    {
        return array_values(array_filter(
            $result['final']['requests'],
            static fn (string $p): bool => $p === '/api/fleet/snapshot',
        ));
    }

    /**
     * The scenario instants at which each request for `$path` was issued, read off the records the probe took after every event.
     *
     * @param  array<string, mixed>  $result
     * @return list<int>
     */
    protected function requestTimes(array $result, string $path): array
    {
        $seen = 0;
        $at = [];

        foreach ($result['records'] as $record) {
            $count = count(array_filter($record['requests'], static fn (string $p): bool => $p === $path));

            for (; $seen < $count; $seen++) {
                $at[] = $record['at'];
            }
        }

        return $at;
    }

    /**
     * The LAST record written at an instant — assertions that read the middle of a run, not only
     * its end, are what make a buffered-then-drained value observable at all.
     *
     * @param  array<string, mixed>  $result
     * @return array<string, mixed>
     */
    protected function recordAt(array $result, int $at): array
    {
        $matching = array_values(array_filter($result['records'], static fn (array $r): bool => $r['at'] === $at));

        $this->assertNotSame([], $matching, "no record was written at t={$at}");

        return $matching[count($matching) - 1];
    }

    /**
     * `readStatus(<key>)` sampled at every settled event of a run.
     *
     * @param  array<string, mixed>  $result
     * @return list<array<string, mixed>>
     */
    protected function readStatusSeries(array $result, string $key): array
    {
        return array_map(
            static fn (array $r): array => ['at' => $r['at']] + $r['read_status'][$key],
            $result['records'],
        );
    }

    /**
     * `discrepancyState()` sampled the same way, with `null` (the counts agree) flattened so a
     * test can assert over one shape.
     *
     * @param  array<string, mixed>  $result
     * @return list<array<string, mixed>>
     */
    protected function discrepancySeries(array $result): array
    {
        return array_map(static fn (array $r): array => [
            'at' => $r['at'],
            'held' => $r['discrepancy_state']['held'] ?? 0,
            'total' => $r['discrepancy_state']['total'] ?? null,
            'refreshing' => $r['discrepancy_state']['refreshing'] ?? null,
        ], $result['records']);
    }

    /**
     * § 2.4's wording for one fact, with `duration` in place of the table's own exemplar — read out
     * of the wording table on every call, so the words are the document's.
     *
     * ⚠ HOISTED HERE AT ITS SECOND CALLER (card#7341 step 5): the age readout's test wrote it for
     * the three ticking ages, and the desk render's needs the fourth — the derivation lag.
     */
    protected function wording(string $fact, string $duration): string
    {
        $doc = $this->floorMd();
        $start = strpos($doc, '| Duration | Field | The string, verbatim | Where it may appear |');

        $this->assertNotFalse($start, '§ 2.4\'s wording table was not found — every wording below would be unread');

        $this->assertSame(1, preg_match('/^\s*\| \*\*'.preg_quote($fact, '/').'\*\* \| [^|]+ \| \*\*\*([^*]+)\*\*\* \|/m',
            substr($doc, $start), $m), "§ 2.4's wording table has no row for the {$fact}");

        $this->assertSame(1, preg_match('/^(.*?)\d+[hms](?: \d{2}[hms])?(.*)$/', $m[1], $parts),
            "the {$fact}'s published string carries no duration to substitute");

        return $parts[1].$duration.$parts[2];
    }

    /**
     * ⚠ THIS AND THE TWO BELOW ARE HOISTED HERE AT THEIR SECOND CALLER (card#7341 step 5): the age
     * readout's test wrote them, and the desk render's reads the same served snapshot and the same
     * wire instants.
     *
     * @return array<string, array<string, mixed>> the run's served snapshot, keyed as the client holds it
     */
    protected function snapshotSeats(string $run): array
    {
        $seats = [];

        foreach ($this->fixture($run)['http']['/api/fleet/snapshot'][0]['body']['installs'] as $install) {
            foreach ($install['seats'] as $seat) {
                $seats[$seat['seat_id']] = $seat;
            }
        }

        return $seats;
    }

    protected function serverTimeMs(string $run): int
    {
        return $this->ms($this->fixture($run)['http']['/api/fleet/snapshot'][0]['body']['server_time']);
    }

    /** An `rfc3339_ms` wire instant as epoch milliseconds — UTC-designated, so no zone question. */
    protected function ms(string $wire): int
    {
        $t = DateTimeImmutable::createFromFormat('Y-m-d\TH:i:s.v\Z', $wire, new DateTimeZone('UTC'));

        $this->assertNotFalse($t, "`{$wire}` is not an rfc3339_ms instant");

        return $t->getTimestamp() * 1000 + (int) $t->format('v');
    }

    /**
     * The SHIPPED `formatDuration` over these seconds, in order.
     *
     * @param  list<int|float>  $seconds
     * @return list<string>
     */
    protected function formatDurations(array $seconds): array
    {
        return $this->probe(['repeat' => 0, 'durations' => $seconds])['durations'];
    }

    /**
     * A copy of the shipped tree with one anchored edit in `wire/fleet-client.js`.
     *
     * @param  array{0: string, 1: string}  $plant  [anchor, replacement]
     */
    protected function plantedClient(array $plant): string
    {
        return $this->mutatedModules([self::MODULE, $plant[0], $plant[1]]);
    }

    /**
     * The same, for the plants that need more than one anchored edit, applied in order to one copy.
     *
     * @param  list<array{0: string, 1: string}>  $edits
     */
    protected function plantedClientWith(array $edits): string
    {
        return $this->mutatedModules(...array_map(static fn (array $e): array => [self::MODULE, ...$e], $edits));
    }
}
