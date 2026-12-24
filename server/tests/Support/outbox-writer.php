<?php

/**
 * One writer of `feed_outbox` in a process of its own — `Tests\Support\OutboxWriterProcess` starts it.
 *
 * Every row goes through `App\Feed\Outbox::transaction()`, so what is tested is the primitive the
 * application writes with, on its own database connection. A process and not a `Fiber`: a writer that
 * waits for the gate blocks its whole thread, and `Outbox` keeps its queue in statics.
 *
 * PROTOCOL, one line each way. stdin takes `{"mark": string, "pause": null|"working"|"inserted"}` and
 * publishes one `coord.round` whose `post_ref` is the mark. stdout answers `working` (enqueued, inside the
 * transaction), `inserted` (the row is inserted, its COMMIT not yet sent) — each only when `pause` names
 * it, and each then waits for a line — and `committed`.
 */

use App\Coord\CoordRound;
use App\Feed\Outbox;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Database\Events\TransactionCommitting;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;

require __DIR__.'/../../vendor/autoload.php';

$app = require __DIR__.'/../../bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

if (DB::connection()->getDatabaseName() !== 'mezzanine_test') {
    fwrite(STDERR, "the default connection does not resolve to mezzanine_test\n");
    exit(2);
}

DB::connection()->getPdo();

$say = function (string $event): void {
    fwrite(STDOUT, $event."\n");
};

$pauseAt = function (string $event) use ($say): void {
    $say($event);

    if (fgets(STDIN) === false) {
        exit(1);
    }
};

$pause = null;

// Laravel fires this immediately before the COMMIT, so nothing of the writer's own runs after the row.
Event::listen(TransactionCommitting::class, function () use (&$pause, $pauseAt) {
    if ($pause === 'inserted') {
        $pauseAt('inserted');
    }
});

$say('ready');

while (($line = fgets(STDIN)) !== false) {
    ['mark' => $mark, 'pause' => $pause] = json_decode($line, true, flags: JSON_THROW_ON_ERROR);

    Outbox::transaction(function () use ($mark, $pause, $pauseAt) {
        Outbox::enqueue(new CoordRound(['install_id' => null, 'post_ref' => $mark]));

        if ($pause === 'working') {
            $pauseAt('working');
        }
    });

    $say('committed');
}
