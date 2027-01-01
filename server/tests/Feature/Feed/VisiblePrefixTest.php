<?php

namespace Tests\Feature\Feed;

use App\Feed\FleetReload;
use App\Feed\Outbox;
use App\Fold\Clock;
use Illuminate\Support\Facades\DB;

/**
 * `docs/design/FLEET-STATE.md § 8.3`'s two outbox reads: every committed row, by id, with no clock in
 * either (`Outbox::visiblePrefixHead()`, `Outbox::after()`).
 *
 * ONE CONNECTION IS ENOUGH HERE. Every leg is about which COMMITTED rows a read returns. That no row can
 * commit below one already read is the writers' gate, tested on real connections by
 * `At25ConcurrentWriterTest`.
 *
 * Rows are written directly, with the stamps each leg needs, because the property is the READ's answer to
 * that table state however it arose.
 */
class VisiblePrefixTest extends FeedTestCase
{
    private int $floor = 0;

    protected function setUp(): void
    {
        parent::setUp();

        $this->floor = (int) DB::table('feed_outbox')->max('id');
    }

    /** A row stamped at this very instant is returned by the next read, with the clock advanced by nothing. */
    public function test_a_row_is_readable_the_moment_it_commits(): void
    {
        $id = $this->row(Clock::sql(now()));

        $this->assertSame([$id], $this->idsAfter($this->floor), 'the tick read held back a committed row');
        $this->assertSame($id, Outbox::visiblePrefixHead(), 'the connect read started a stream below a committed row');
    }

    /**
     * Stamps out of order with ids, and ahead of this process's clock — what two app hosts whose clocks
     * disagree leave — change neither read.
     */
    public function test_a_rows_stamp_decides_nothing(): void
    {
        $future = $this->row(Clock::sql(now()->addSeconds(162)));
        $old = $this->row(Clock::sql(now()->subSeconds(30)));
        $now = $this->row(Clock::sql(now()));

        $this->assertSame([$future, $old, $now], $this->idsAfter($this->floor));
        $this->assertSame([$old, $now], $this->idsAfter($future), 'a read past the cursor returned the wrong rows');
        $this->assertSame($now, Outbox::visiblePrefixHead());
    }

    public function test_an_empty_outbox_reads_as_zero_and_no_rows(): void
    {
        DB::table('feed_outbox')->delete();

        $this->assertSame(0, Outbox::visiblePrefixHead());
        $this->assertSame([], $this->idsAfter(0));
    }

    private function row(string $createdAt): int
    {
        return (int) DB::table('feed_outbox')->insertGetId([
            'created_at' => $createdAt,
            't' => 'coord.round',
            'install_id' => self::INSTALL,
            'message' => json_encode(['feed_version' => FleetReload::FEED_VERSION, 't' => 'coord.round', 'server_time' => Clock::wire($createdAt), 'coord_round' => ['post_ref' => 'mark']]),
        ]);
    }

    /** @return list<int> */
    private function idsAfter(int $cursor): array
    {
        return Outbox::after($cursor)->pluck('id')->all();
    }
}
