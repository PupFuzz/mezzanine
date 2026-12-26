<?php

/*
 * suite-parts.php — splits the PHPUnit suite of `server/` into parts that run side by side, one per
 * `php-suite-<n>` job of .github/workflows/php-tests.yml, and shows that the parts add up to the suite.
 *
 *   php tools/suite-parts.php files <part> <parts>   print the test files of one part
 *   php tools/suite-parts.php check <parts>          exit 1 unless the parts hold every test exactly once
 *   php tools/suite-parts.php slowest <junit.xml>    print the classes a finished part spent its time in
 *
 * PHPUnit has no option that runs one part of a suite, but it lists its own test files and accepts files
 * as arguments, so nothing here decides what a test file is and a new one is in a part with no list to edit.
 *
 * THE PART IS THE CRC32 OF THE FILE'S PATH. A file therefore stays in its part when others are added or
 * removed. No timing takes part in the split: `slowest` prints what is needed to see when the parts have
 * drifted apart.
 *
 * `files` and `check` need `server/vendor` and `server/.env`, as the suite itself does; no test runs.
 */

const SERVER = __DIR__.'/../server';

function fail(string $message): never
{
    fwrite(STDERR, "::error::suite-parts: {$message}\n");
    exit(1);
}

/**
 * What PHPUnit lists for `$option`, over the whole suite or over `$files` alone.
 *
 * @param  list<string>  $files
 * @return list<string>
 */
function listed(string $option, array $files = []): array
{
    $command = implode(' ', array_map('escapeshellarg', [PHP_BINARY, 'vendor/bin/phpunit', $option, ...$files]));
    exec('cd '.escapeshellarg(SERVER)." && {$command}", $lines, $status);
    $items = preg_filter('/^ - /', '', $lines);

    if ($status !== 0 || $items === []) {
        fail("phpunit {$option} exited {$status} and listed ".count($items)." item(s):\n".implode("\n", array_slice($lines, 0, 20)));
    }

    return array_values($items);
}

/**
 * The test files of every part, keyed 1 to `$parts`, as paths under `server/`.
 *
 * @return array<int, list<string>>
 */
function split(int $parts): array
{
    $split = array_fill(1, $parts, []);
    $root = realpath(SERVER).'/';

    foreach (listed('--list-test-files') as $file) {
        $path = str_replace($root, '', $file);
        $split[crc32($path) % $parts + 1][] = $path;
    }

    return $split;
}

function check(int $parts): void
{
    $suite = array_count_values(listed('--list-tests'));
    $together = [];

    foreach (split($parts) as $part => $files) {
        $tests = listed('--list-tests', $files);
        $together = [...$together, ...$tests];
        printf("part %d: %d files, %d tests\n", $part, count($files), count($tests));
    }

    $together = array_count_values($together);
    $wrong = [];

    foreach ($suite + $together as $test => $_) {
        if (($suite[$test] ?? 0) !== ($together[$test] ?? 0)) {
            $wrong[] = sprintf('%s: %d in the suite, %d in the parts', $test, $suite[$test] ?? 0, $together[$test] ?? 0);
        }
    }

    if ($wrong !== []) {
        fail(count($wrong)." test(s) are not in exactly one part:\n".implode("\n", array_slice($wrong, 0, 20)));
    }

    printf("the %d parts hold each of the suite's %d tests once\n", $parts, array_sum($suite));
}

function slowest(string $junit): void
{
    $seconds = [];

    foreach (simplexml_load_file($junit)->xpath('//testcase') as $test) {
        $class = (string) $test['class'];
        $seconds[$class] = ($seconds[$class] ?? 0) + (float) $test['time'];
    }

    arsort($seconds);
    printf("%.0f s in %d classes; the slowest:\n", array_sum($seconds), count($seconds));

    foreach (array_slice($seconds, 0, 15) as $class => $time) {
        printf("%7.1f s  %s\n", $time, $class);
    }
}

[, $command, $first, $second] = $argv + [null, '', '', ''];

if ($command === 'files' && (int) $first >= 1 && (int) $first <= (int) $second) {
    echo implode("\n", split((int) $second)[(int) $first]), "\n";
} elseif ($command === 'check' && (int) $first >= 1) {
    check((int) $first);
} elseif ($command === 'slowest' && is_file($first)) {
    slowest($first);
} else {
    fail('usage: suite-parts.php files <part> <parts> | check <parts> | slowest <junit.xml>, with 1 <= part <= parts and a log that exists');
}
