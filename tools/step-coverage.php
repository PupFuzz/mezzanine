#!/usr/bin/env php
<?php

/**
 * step-coverage.php — the share of open-turn time in which a desk has a step.
 *
 * It measures item 11 of `docs/design/plan-15488-agent-activity.md` § 8. That plan's § 16.9 owns the
 * definitions, and each choice below is stated there with its reason.
 *
 *   php tools/step-coverage.php --mode=turn-opener --from=2027-01-02T00:00:00Z --to=2027-01-05T00:00:00Z
 *   php tools/step-coverage.php --selftest
 *
 * `--mode=turn-opener` applies the rule of `docs/design/FLEET-STATE.md` § 4.11: a prompt inside a running
 * turn keeps the step. `--mode=newest-prompt` applies the rule before it: every prompt clears the step.
 * `--to` defaults to now. `--selftest` judges the calculation on invented logs and opens no database.
 *
 * It only reads: `read()` is the one place a statement is sent, and it writes the word SELECT itself, behind
 * a time limit the server enforces. It connects where the application connects (`server/.env`, or the
 * environment) and prints figures alone: a failure names the kind of error, because a database error's own
 * text can carry the host and the statement.
 */

declare(strict_types=1);

use App\Fold\Clock;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\DB;

const MODES = ['newest-prompt', 'turn-opener'];

/** A turn that began before the window is open inside it, and its opener and its step are older still. */
const LOOK_BACK_MS = 24 * 3600 * 1000;

const SLICE_MS = 24 * 3600 * 1000;

function fail(string $message): never
{
    fwrite(STDERR, "step-coverage: {$message}\n");
    exit(1);
}

/** @return list<object> */
function read(string $select, array $bindings = []): array
{
    return DB::select("SET STATEMENT max_statement_time=60 FOR SELECT {$select}", $bindings);
}

/**
 * The seat's prompts and turn ends as the calculation takes them, oldest first.
 *
 * @return list<array{at: int, session: string, kind: string, why: ?string}>
 */
function boundaries(int $seatRef, int $fromMs, int $toMs): array
{
    $out = [];
    $order = [];

    for ($at = $fromMs; $at < $toMs; $at += SLICE_MS) {
        foreach (read(
            "id, session_id, kind, event_time,
                    COALESCE(JSON_VALUE(data, '$.source'), JSON_VALUE(data, '$.end_reason')) AS why
               FROM events
              WHERE seat_ref = ? AND received_at >= ? AND received_at < ? AND session_id IS NOT NULL
                AND kind IN ('turn.start', 'turn.end', 'session.start', 'session.end')",
            [$seatRef, Clock::fromMs($at), Clock::fromMs(min($at + SLICE_MS, $toMs))],
        ) as $row) {
            $out[] = ['at' => Clock::toMs($row->event_time), 'session' => $row->session_id, 'kind' => $row->kind, 'why' => $row->why];
            $order[] = (int) $row->id;
        }
    }

    $times = array_column($out, 'at');
    array_multisort($times, SORT_ASC, $order, SORT_ASC, $out);

    return $out;
}

/**
 * The seat's calls that began in the range: when each main-agent, non-dispatch one began, and when a tool
 * of any agent ran in each session.
 *
 * @return array{0: list<int>, 1: array<string, list<int>>}
 */
function calls(int $seatRef, int $fromMs, int $toMs): array
{
    $main = [];
    $tools = [];

    for ($at = $fromMs; $at < $toMs; $at += SLICE_MS) {
        foreach (read(
            "s.session_id, c.opened_at, IF(c.outcome IN ('completed', 'failed'), c.closed_at, NULL) AS finished_at,
                    (c.is_dispatch = 0 AND NOT (c.agent_scope <=> 'subagent')) AS is_main
               FROM calls c LEFT JOIN sessions s ON s.id = c.session_ref
              WHERE c.seat_ref = ? AND c.opened_at >= ? AND c.opened_at < ?",
            [$seatRef, Clock::fromMs($at), Clock::fromMs(min($at + SLICE_MS, $toMs))],
        ) as $row) {
            $opened = Clock::toMs($row->opened_at);

            if ($row->is_main) {
                $main[] = $opened;
            }

            if ($row->session_id !== null) {
                $tools[$row->session_id][] = $opened;

                if ($row->finished_at !== null) {
                    $tools[$row->session_id][] = Clock::toMs($row->finished_at);
                }
            }
        }
    }

    sort($main);

    foreach ($tools as &$times) {
        sort($times);
    }

    return [$main, $tools];
}

/** The first time at or after `$from`, of a sorted list; null when there is none. @param  list<int>  $times */
function firstSince(array $times, int $from): ?int
{
    $low = 0;
    $high = count($times);

    while ($low < $high) {
        $middle = intdiv($low + $high, 2);

        if ($times[$middle] < $from) {
            $low = $middle + 1;
        } else {
            $high = $middle;
        }
    }

    return $times[$low] ?? null;
}

/**
 * The seat's bound at each of its prompts under the amended rule: the greatest opener over all its sessions.
 *
 * @param  list<array{at: int, session: string, kind: string, why: ?string}>  $log
 * @param  array<string, list<int>>  $tools
 * @return array<int, int> prompt time => bound
 */
function openerBounds(array $log, array $tools): array
{
    $bounds = [];
    $newest = PHP_INT_MIN;
    $open = [];       // session => its turn is running
    $silentAt = [];   // session => when the reporter closed it for silence with its turn running
    $resumed = [];    // session => resumed, and not prompted since

    foreach ($log as ['at' => $at, 'session' => $session, 'kind' => $kind, 'why' => $why]) {
        if ($kind === 'session.start') {
            if ($why !== 'compact') {
                $resumed[$session] = $why === 'resume';
            }

            continue;
        }

        if ($kind !== 'turn.start') {
            if ($kind === 'session.end' && $why === 'inferred_silence' && ($open[$session] ?? false)) {
                $silentAt[$session] = $at;
            } elseif ($kind === 'turn.end') {
                unset($silentAt[$session]);
            }

            $open[$session] = false;

            continue;
        }

        $running = ($open[$session] ?? false)
            || (isset($silentAt[$session]) && (firstSince($tools[$session] ?? [], $silentAt[$session] + 1) ?? PHP_INT_MAX) < $at);

        if (! $running || ($resumed[$session] ?? false)) {
            $newest = max($newest, $at);
        }

        $open[$session] = true;
        $resumed[$session] = false;
        unset($silentAt[$session]);
        $bounds[$at] = $newest;
    }

    return $bounds;
}

/**
 * One seat's turns that were open inside the window, the time they were open in it, and the part of that
 * time with a step.
 *
 * @param  list<array{at: int, session: string, kind: string, why: ?string}>  $log
 * @param  list<int>  $main
 * @param  array<string, list<int>>  $tools
 * @return array{turns: int, open: int, covered: int}
 */
function coverage(string $mode, array $log, array $main, array $tools, int $fromMs, int $toMs): array
{
    $sum = ['turns' => 0, 'open' => 0, 'covered' => 0];
    $bounds = $mode === 'turn-opener' ? openerBounds($log, $tools) : [];
    $prompts = array_values(array_unique(array_column(array_filter($log, fn ($e) => $e['kind'] === 'turn.start'), 'at')));

    $turns = [];
    $running = [];

    foreach ($log as ['at' => $at, 'session' => $session, 'kind' => $kind]) {
        if ($kind === 'session.start') {
            continue;
        }

        if (isset($running[$session])) {
            $turns[] = [$running[$session], $at];
            unset($running[$session]);
        }

        if ($kind === 'turn.start') {
            $running[$session] = $at;
        }
    }

    foreach ($running as $at) {
        $turns[] = [$at, $toMs];
    }

    $inWindow = fn (int $start, int $end): int => max(0, min($end, $toMs) - max($start, $fromMs));

    foreach ($turns as [$began, $ended]) {
        if ($inWindow($began, $ended) === 0) {
            continue;
        }

        $sum['turns']++;
        $sum['open'] += $inWindow($began, $ended);

        for ($start = $began; $start < $ended; $start = $end) {
            $end = min(firstSince($prompts, $start + 1) ?? $ended, $ended);
            $step = firstSince($main, $bounds[$start] ?? $start);

            if ($step !== null && $step < $end) {
                $sum['covered'] += $inWindow(max($start, $step), $end);
            }
        }
    }

    return $sum;
}

/** The calculation on invented logs whose answers are worked out by hand, in seconds. */
function selftest(): never
{
    $prompt = fn (int $at, string $s = 'a') => ['at' => $at, 'session' => $s, 'kind' => 'turn.start', 'why' => null];
    $stop = fn (int $at, string $s = 'a') => ['at' => $at, 'session' => $s, 'kind' => 'turn.end', 'why' => 'stop_hook'];
    $end = fn (int $at, string $why) => ['at' => $at, 'session' => 'a', 'kind' => 'session.end', 'why' => $why];
    $start = fn (int $at, string $why) => ['at' => $at, 'session' => 'a', 'kind' => 'session.start', 'why' => $why];

    // name => [log, main-agent commands, tools by session, [open, covered] under the old rule and the amended one]
    $cases = [
        'a prompt inside a running turn' => [[$prompt(0), $prompt(50), $stop(100)], [10], [], [100, 40], [100, 90]],
        'a prompt after the turn ended' => [[$prompt(0), $stop(40), $prompt(50), $stop(100)], [10], [], [90, 30], [90, 30]],
        'a turn that began before the window' => [[$prompt(-100), $prompt(-20), $stop(60)], [-90], [], [60, 0], [60, 60]],
        'a turn still running at its end' => [[$prompt(150)], [160], [], [50, 40], [50, 40]],
        'a second terminal prompted' => [
            [$prompt(0), $prompt(50, 'b'), $stop(80, 'b'), $stop(100)], [10], [], [130, 40], [130, 40],
        ],
        'a second terminal prompted inside its own turn' => [
            [$prompt(0), $prompt(20, 'b'), $prompt(50, 'b'), $stop(80, 'b'), $stop(100)], [30], [], [160, 40], [160, 120],
        ],
        'the first prompt of a resumed session' => [[$prompt(0), $start(40, 'resume'), $prompt(50), $stop(100)], [10], [], [100, 40], [100, 40]],
        'a compaction inside the turn' => [[$prompt(0), $start(40, 'compact'), $prompt(50), $stop(100)], [10], [], [100, 40], [100, 90]],
        'a start that is not a resume' => [[$prompt(0), $start(40, 'startup'), $prompt(50), $stop(100)], [10], [], [100, 40], [100, 90]],
        'a silence close' => [[$prompt(0), $end(40, 'inferred_silence'), $prompt(50), $stop(100)], [10], [], [90, 30], [90, 30]],
        'a silence close, then a tool' => [
            [$prompt(0), $end(40, 'inferred_silence'), $prompt(50), $stop(100)], [10], ['a' => [10, 45]], [90, 30], [90, 80],
        ],
        'an exit, then a tool' => [[$prompt(0), $end(40, 'logout'), $prompt(50), $stop(100)], [10], ['a' => [10, 45]], [90, 30], [90, 30]],
    ];

    $failed = 0;

    foreach ($cases as $name => [$log, $main, $tools, $old, $amended]) {
        foreach (['newest-prompt' => $old, 'turn-opener' => $amended] as $mode => $expected) {
            $sum = coverage($mode, $log, $main, $tools, 0, 200);

            if ([$sum['open'], $sum['covered']] !== $expected) {
                $failed++;
                printf("FAIL  %s, %s: open %d and covered %d, expected %d and %d\n", $name, $mode, $sum['open'], $sum['covered'], ...$expected);
            }
        }
    }

    printf("%d cases in 2 modes, %d wrong\n", count($cases), $failed);
    exit($failed === 0 ? 0 : 1);
}

function parseTime(string $name, string $value): int
{
    $at = DateTimeImmutable::createFromFormat('!Y-m-d\TH:i:s\Z', $value, new DateTimeZone('UTC'));

    return $at === false ? fail("--{$name} takes a UTC time such as 2027-01-02T00:00:00Z.") : $at->getTimestamp() * 1000;
}

$options = getopt('', ['mode:', 'from:', 'to:', 'selftest'], $rest);

if ($rest !== $argc) {
    fail("unknown argument {$argv[$rest]}.");
}

if (isset($options['selftest'])) {
    selftest();
}

$mode = $options['mode'] ?? '';

if (! in_array($mode, MODES, true) || ! isset($options['from'])) {
    fail('usage: step-coverage.php --mode='.implode('|', MODES).' --from=<UTC time> [--to=<UTC time>], or --selftest');
}

$fromMs = parseTime('from', $options['from']);
$toMs = isset($options['to']) ? parseTime('to', $options['to']) : time() * 1000;

if ($toMs <= $fromMs) {
    fail('--to is not after --from.');
}

try {
    require __DIR__.'/../server/vendor/autoload.php';
    $app = require __DIR__.'/../server/bootstrap/app.php';
    $app->make(Kernel::class)->bootstrap();

    $total = ['seats' => 0, 'turns' => 0, 'open' => 0, 'covered' => 0];

    foreach (read('id FROM seats ORDER BY id') as $seat) {
        $log = boundaries((int) $seat->id, $fromMs - LOOK_BACK_MS, $toMs);

        if ($log === []) {
            continue;
        }

        $sum = coverage($mode, $log, ...[...calls((int) $seat->id, $fromMs - LOOK_BACK_MS, $toMs), $fromMs, $toMs]);
        $total['seats'] += $sum['turns'] > 0 ? 1 : 0;

        foreach ($sum as $name => $value) {
            $total[$name] += $value;
        }
    }
} catch (Throwable $e) {
    fail('the read failed: '.$e::class.' '.$e->getCode());
}

if ($total['open'] === 0) {
    fail('no turn was open in that window, so there is no share to print.');
}

printf(
    "%s, %s to %s: %.2f%% of %.1f open-turn hours had a step (%.1f hours without), %d turns on %d seats\n",
    $mode, Clock::fromMs($fromMs), Clock::fromMs($toMs),
    100 * $total['covered'] / $total['open'], $total['open'] / 3_600_000,
    ($total['open'] - $total['covered']) / 3_600_000, $total['turns'], $total['seats'],
);
