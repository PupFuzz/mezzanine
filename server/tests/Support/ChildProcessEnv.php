<?php

namespace Tests\Support;

use Illuminate\Support\Facades\DB;

/** The environment for a PHP process a test starts, so that it uses the store the test does. */
final class ChildProcessEnv
{
    /**
     * This process's environment, with the settings `$connection` resolved to. They beat the child's own
     * `.env`. They include the store's password, so the array is for `proc_open()` and never for output.
     *
     * @return array<string, string>
     */
    public static function on(string $connection): array
    {
        $db = DB::connection($connection)->getConfig();

        return array_merge(getenv(), [
            'APP_ENV' => 'testing',
            'DB_CONNECTION' => 'mysql',
            'DB_URL' => '',
            'DB_HOST' => (string) ($db['host'] ?? ''),
            'DB_PORT' => (string) ($db['port'] ?? ''),
            'DB_SOCKET' => (string) ($db['unix_socket'] ?? ''),
            'DB_DATABASE' => (string) $db['database'],
            'DB_USERNAME' => (string) $db['username'],
            'DB_PASSWORD' => (string) ($db['password'] ?? ''),
        ]);
    }
}
