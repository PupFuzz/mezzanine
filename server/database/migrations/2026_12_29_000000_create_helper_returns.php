<?php

use App\Support\Ddl;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * `helper_returns` (`docs/design/FLEET-STATE.md § 6.4`): one row for each time a helper the server took off the
 * floor comes back, from when the floor dropped it to when the fold put it back. The fold writes it, the Stats
 * read it, a rebuild keeps it.
 *
 * Created empty. `calls` is not altered and nothing is written for the calls already closed: a helper the server
 * dropped before this migration comes back by the same rule, from the close its row already holds.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('helper_returns', function (Blueprint $table) {
            $table->unsignedInteger('seat_ref');
            Ddl::ascii($table->char('call_id', 26));
            $table->dateTime('left_at', 3);
            $table->dateTime('returned_at', 3);

            $table->primary(['seat_ref', 'call_id', 'returned_at']);
            $table->index('returned_at', Ddl::index('helper_returns', 'ix_returned'));
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('helper_returns');
    }
};
