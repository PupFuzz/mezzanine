<?php

namespace App\Support;

use Illuminate\Database\Schema\ColumnDefinition;

/**
 * `docs/design/FLEET-STATE.md § 6.1`'s identifier-column posture, and § 6.4's index names.
 *
 * § 6.1 requires "all identifier columns `ascii_bin`", because "ULIDs, slugs and session ids are
 * ASCII, and an `ascii_bin` key is 1 byte per character and compares exactly". Both halves of
 * that are about the deployed store: its configured collation is `utf8mb4_unicode_ci`
 * (`config/database.php`), which is case-INSENSITIVE, so without the override two ULIDs differing
 * only in case would compare equal and `uq_dedup` would silently merge two distinct events.
 */
final class Ddl
{
    public static function ascii(ColumnDefinition $column, bool $binaryCollation = true): ColumnDefinition
    {
        $column->charset('ascii');

        if ($binaryCollation) {
            $column->collation('ascii_bin');
        }

        return $column;
    }

    /**
     * `docs/design/FLEET-STATE.md § 6.4`'s index name for a table, verbatim: index names are per table,
     * so one name (`ix_open`) stands on two of them. `$table` is not read; the migrations pass it.
     */
    public static function index(string $table, string $name): string
    {
        return $name;
    }
}
