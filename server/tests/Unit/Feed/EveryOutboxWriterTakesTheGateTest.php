<?php

namespace Tests\Unit\Feed;

use PHPUnit\Framework\TestCase;
use Tests\Support\TableWrites;

/**
 * `docs/design/FLEET-STATE.md § 8.3`: `App\Feed\Outbox` holds the only write to `feed_outbox`.
 *
 * A stream reads `feed_outbox` by `id > cursor` and never looks back. That is safe only because every
 * writer locks the gate row before its INSERT assigns an id, which `Outbox::transaction()` does. An insert
 * anywhere else takes no gate, so its row can commit below an id a stream has already passed, and that
 * message is never delivered and nothing reports it.
 *
 * That the gate is taken before the insert is `At25ConcurrentWriterTest`'s. The scan, its population and
 * what it cannot see are `Tests\Support\TableWrites`' and `EventsHaveOneWriterTest`'s.
 */
class EveryOutboxWriterTakesTheGateTest extends TestCase
{
    private const THE_WRITER = 'app/Feed/Outbox.php';

    public function test_the_outbox_is_the_only_writer_and_has_one_insert(): void
    {
        $writes = [];

        foreach (TableWrites::applicationFiles() as $relative => $path) {
            foreach (TableWrites::in('feed_outbox', (string) file_get_contents($path)) as $finding) {
                $writes[] = $relative.'  '.$finding['shape'];
            }
        }

        $this->assertSame([self::THE_WRITER."  table('feed_outbox')->insert()"], $writes,
            'Every write to `feed_outbox` must be the one insert in App\Feed\Outbox::transaction(), which takes the '
            .'commit-order gate first (docs/design/FLEET-STATE.md § 8.3). Enqueue the message there instead.');
    }

    /**
     * A migration that publishes needs the gate row, so the migration that inserts it must run first.
     * Migrations run in file-name order.
     */
    public function test_the_gate_row_exists_before_any_migration_that_publishes(): void
    {
        $gate = [];
        $publishers = [];

        foreach (glob(TableWrites::serverPath().'/database/migrations/*.php') as $path) {
            $source = (string) file_get_contents($path);

            if (str_contains($source, "'name' => 'feed_outbox_gate'")) {
                $gate[] = basename($path);
            }

            if (preg_match('/\bOutbox::\w+\(/', $source)) {
                $publishers[] = basename($path);
            }
        }

        $this->assertCount(1, $gate, 'exactly one migration must insert the gate row');
        $this->assertNotSame([], $publishers, 'the scan found no migration that publishes; at least one does');
        $this->assertLessThan(min($publishers), $gate[0], 'a migration publishes before the gate row exists');
    }
}
