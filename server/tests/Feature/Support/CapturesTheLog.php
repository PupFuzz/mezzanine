<?php

namespace Tests\Feature\Support;

use Illuminate\Support\Facades\Log;

/**
 * Points the application's log at a temp file of the test's own, for a class that asserts what the
 * log does not hold.
 *
 * Laravel's `setUpTraits()` calls `setUp<Trait>` after `RefreshDatabase` has migrated and before the
 * rest of the using class's own `setUp()`, and `tearDown<Trait>` before the application is destroyed.
 * A using class adds the `use` line and calls neither.
 */
trait CapturesTheLog
{
    private string $logFile;

    protected function setUpCapturesTheLog(): void
    {
        $this->logFile = tempnam(sys_get_temp_dir(), 'mezzanine-log-').'.log';

        config([
            'logging.default' => 'single',
            'logging.channels.single' => ['driver' => 'single', 'path' => $this->logFile, 'level' => 'debug'],
        ]);

        Log::forgetChannel();
    }

    protected function tearDownCapturesTheLog(): void
    {
        @unlink($this->logFile);
    }

    private function log(): string
    {
        // THE CANARY — written after the exercise, read back with it. If this string is missing,
        // the file is not the log this application writes to and every "absent" assertion beside
        // it is meaningless rather than reassuring: "no secret in the log" and "no log" are the
        // same bytes.
        Log::error('canary-line-proving-this-file-is-live');

        $contents = is_file($this->logFile) ? (string) file_get_contents($this->logFile) : '';

        $this->assertStringContainsString('canary-line-proving-this-file-is-live', $contents,
            'the log capture is not live, so nothing below is a measurement');

        return $contents;
    }
}
