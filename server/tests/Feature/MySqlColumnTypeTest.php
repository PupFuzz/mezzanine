<?php

namespace Tests\Feature;

use App\Support\Ddl;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

/**
 * Two properties of the migrated MariaDB schema that nothing else reports when they break:
 *
 *   - a binary column is exactly the `VARBINARY` `docs/design/FLEET-STATE.md § 6.4` declares. Laravel's
 *     `binary()` without a length creates a `blob`, silently;
 *   - a digest or token column compares exactly (`ascii_bin`, § 6.1). The store's configured collation
 *     is case-insensitive, so without the override a lookup matches rows it does not equal.
 *
 * The columns are found by rule in `information_schema`, whichever migration made them, so a new table
 * is covered without an edit here. The columns named below must also exist: a rule that finds nothing
 * reports nothing.
 *
 * This reads declared types and collations. That the engine then refuses a 17th byte, or tells two
 * digests apart by case, is not exercised here.
 */
class MySqlColumnTypeTest extends TestCase
{
    use RefreshDatabase;

    private const BINARY_TYPES = ['binary', 'varbinary', 'tinyblob', 'blob', 'mediumblob', 'longblob'];

    /** `inet_pton()`'s widest output, an IPv6 address. */
    private const BINARY = 'varbinary(16)';

    /** Binary columns that hold something other than an address, with the type § 6.4 declares. */
    private const OTHER_BINARY = [
        'coord_hook_secrets.secret_ciphertext' => 'varbinary(512)',   // an encrypted secret, never a key
    ];

    /** The binary columns that must be there, each nullable: a token that was never used has no address. */
    private const ADDRESSES = ['feed_tokens.last_used_ip', 'ingest_tokens.last_used_ip'];

    /** The digests the application looks rows up by; each must be there, as the SHA-256 hex it is. */
    private const DIGESTS = [
        'coord_deliveries.digest',
        'feed_tokens.token_hash',
        'ingest_tokens.token_hash',
        'remembered_browsers.token_hash',
        'seat_token_issue_keys.key_hash',
        'two_factor_reset_tokens.token_hash',
    ];

    /**
     * The framework's token columns. No query compares either: the framework finds the row by the
     * account (`id`, `email`) and compares the token in PHP.
     */
    private const COMPARED_IN_PHP = ['users.remember_token', 'password_reset_tokens.token'];

    public function test_every_binary_column_has_its_declared_length(): void
    {
        $columns = $this->columns();

        foreach ([...self::ADDRESSES, ...array_keys(self::OTHER_BINARY)] as $name) {
            $this->assertArrayHasKey($name, $this->binary($columns), $name.' is not a binary column of the migrated schema');
        }

        foreach (self::ADDRESSES as $name) {
            $this->assertSame('YES', $columns[$name]->nullable, $name.' is not nullable');
        }

        $this->assertSame([], $this->wrongBinary($columns), 'a binary column is not the type § 6.4 declares');
    }

    public function test_every_digest_and_token_column_compares_exactly(): void
    {
        $columns = $this->columns();

        foreach (self::DIGESTS as $name) {
            $this->assertArrayHasKey($name, $this->digests($columns), $name.' is not a digest column of the migrated schema');
            $this->assertSame('char(64)', $columns[$name]->type, $name.' is not a SHA-256 in hex');
        }

        $this->assertSame([], $this->inexact($columns), 'a digest or token column does not compare exactly');
    }

    /** The exact collation is on the identifier alone: the tables and their prose keep the store's own. */
    public function test_the_columns_beside_a_digest_keep_the_stores_collation(): void
    {
        $prose = $this->columns()['two_factor_reset_tokens.consumed_user_agent'];

        $this->assertSame(['varchar(255)', 'YES', 'utf8mb4_unicode_ci'], [$prose->type, $prose->nullable, $prose->collation]);

        foreach (['two_factor_reset_tokens', 'remembered_browsers'] as $table) {
            $this->assertSame('utf8mb4_unicode_ci', DB::table('information_schema.TABLES')
                ->where('TABLE_SCHEMA', DB::raw('DATABASE()'))
                ->where('TABLE_NAME', $table)
                ->value('TABLE_COLLATION'), $table);
        }
    }

    /**
     * The control for the rules above: wrong columns in a table neither has heard of are reported, and
     * the right ones beside them are not. The table is made on a second connection, because creating it
     * on the test's own would commit the transaction the test is rolled back by.
     */
    public function test_wrong_columns_in_a_new_table_are_reported(): void
    {
        config(['database.connections.probe' => config('database.connections.mysql')]);
        $schema = Schema::connection('probe');

        try {
            $schema->create('probe', function (Blueprint $table) {
                $table->binary('without_length');
                $table->binary('shorter', 8);
                $table->binary('right', 16);
                $table->char('token_hash', 64);
                $table->char('sha', 64);
                Ddl::ascii($table->char('right_hash', 64));
            });

            $columns = $this->columns()->where('tbl', 'probe');
        } finally {
            $schema->dropIfExists('probe');
            DB::purge('probe');
        }

        $this->assertSame(['probe.shorter' => 'varbinary(8)', 'probe.without_length' => 'blob'], $this->wrongBinary($columns));
        $this->assertSame(['probe.sha' => 'utf8mb4_unicode_ci', 'probe.token_hash' => 'utf8mb4_unicode_ci'], $this->inexact($columns));
    }

    /** @return array<string, string> the type of every binary column that has the wrong one */
    private function wrongBinary(Collection $columns): array
    {
        return $this->binary($columns)
            ->map(fn (object $c): string => $c->type)
            ->reject(fn (string $type, string $name): bool => $type === (self::OTHER_BINARY[$name] ?? self::BINARY))
            ->all();
    }

    /** @return array<string, string> the collation of every digest or token column that is not exact */
    private function inexact(Collection $columns): array
    {
        return $this->digests($columns)
            ->except(self::COMPARED_IN_PHP)
            ->map(fn (object $c): string => $c->collation)
            ->reject(fn (string $collation): bool => $collation === 'ascii_bin')
            ->all();
    }

    private function binary(Collection $columns): Collection
    {
        return $columns->whereIn('family', self::BINARY_TYPES);
    }

    /** Text columns whose name says digest or token, and every `char(64)`: the shape of a SHA-256 in hex. */
    private function digests(Collection $columns): Collection
    {
        return $columns->whereNotNull('collation')->filter(fn (object $c): bool => $c->type === 'char(64)'
            || preg_match('/hash|digest|fingerprint|token/', $c->name) === 1);
    }

    /** @return Collection<string, object> every column of the migrated schema, by `table.column` */
    private function columns(): Collection
    {
        return DB::table('information_schema.COLUMNS')
            ->where('TABLE_SCHEMA', DB::raw('DATABASE()'))
            ->selectRaw('TABLE_NAME AS tbl, COLUMN_NAME AS name, DATA_TYPE AS family, COLUMN_TYPE AS type, COLLATION_NAME AS collation, IS_NULLABLE AS nullable')
            ->orderBy('TABLE_NAME')->orderBy('COLUMN_NAME')
            ->get()
            ->keyBy(fn (object $c): string => $c->tbl.'.'.$c->name);
    }
}
