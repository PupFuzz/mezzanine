<?php

namespace App\Console;

/**
 * The optional `--by=` of the commands that issue or revoke a credential: the name recorded as the
 * act's author, the OS user when none is given.
 */
final class ByOption
{
    public static function author(?string $given): string
    {
        return $given ?: (get_current_user() ?: 'unknown');
    }
}
