<?php

/**
 * `php artisan mezzanine:fold`, unbounded, as `Tests\Feature\Fold\TheIngestWakesTheFoldTest` starts it: the
 * shipped command and its shipped `FoldWake`, which here prints a line each time the fold begins to wait, so
 * a test acts on a fold known to be idle. The first argument replaces the wait's length in ms; none keeps it.
 */

use App\Fold\FoldWake;
use Illuminate\Contracts\Console\Kernel;

require __DIR__.'/../../vendor/autoload.php';

$app = require __DIR__.'/../../bootstrap/app.php';
$kernel = $app->make(Kernel::class);
$kernel->bootstrap();

$app->instance(FoldWake::class, new class(isset($argv[1]) ? (int) $argv[1] : null) extends FoldWake
{
    public function __construct(private readonly ?int $stretchedMs) {}

    public function wait(int $ms): void
    {
        fwrite(STDOUT, "waiting\n");
        parent::wait($this->stretchedMs ?? $ms);
    }
});

exit($kernel->call('mezzanine:fold'));
