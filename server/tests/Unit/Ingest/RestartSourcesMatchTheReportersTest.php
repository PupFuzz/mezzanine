<?php

namespace Tests\Unit\Ingest;

use PHPUnit\Framework\TestCase;

/**
 * The server ends every request a seat has open when a session of it starts by one of the `source` values that
 * can follow a killed harness, and the reporter forgets the same requests at the same event
 * (`docs/design/EVENT-SCHEMA.md § 6.13`). A value on one end's list alone leaves the other end holding a
 * request the first has ended: held by the reporter, it swallows that session's next prompt.
 *
 * Each list is read from the source of the program that owns it, so this compares the two declarations and
 * says nothing of what either program does with its own.
 */
class RestartSourcesMatchTheReportersTest extends TestCase
{
    private const REPORTER = __DIR__.'/../../../../fleet-reporter/fleet-reporter.js';

    private const PROJECTOR = __DIR__.'/../../../app/Fold/Projector.php';

    public function test_both_ends_end_a_wait_at_the_same_session_start_sources(): void
    {
        $reporter = $this->sources(self::REPORTER, "/^const RESTART_SOURCES = \[([^\]]*)\];$/m");
        $server = $this->sources(self::PROJECTOR, "/^ *private const RESTART_SOURCES = \[([^\]]*)\];$/m");

        $this->assertSame($server, $reporter,
            'fleet-reporter.js and Projector.php each declare RESTART_SOURCES: they move together, in the same PR');
    }

    /** @return list<string> the declared values, sorted; a declaration not found exactly once, or empty, fails */
    private function sources(string $file, string $declaration): array
    {
        $this->assertSame(1, preg_match_all($declaration, (string) file_get_contents($file), $m),
            basename($file).' does not declare RESTART_SOURCES on exactly one line');
        preg_match_all("/'([a-z_]+)'/", $m[1][0], $values);
        $this->assertNotEmpty($values[1], basename($file).' declares an empty RESTART_SOURCES');
        sort($values[1]);

        return $values[1];
    }
}
