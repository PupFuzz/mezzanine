<?php

namespace Tests\Support;

use App\Fold\Clock;
use Illuminate\Support\Facades\DB;

/** A seat with a token the test knows, and the counters that seat's deliveries move. The class using it holds `$seatRef`, its default seat. */
trait IssuesSeatTokens
{
    /**
     * @return array{string, int} [plaintext token, seat_ref]
     */
    protected function issueToken(string $install, string $seat): array
    {
        $this->artisan('mezzanine:ingest-token:issue', ['seat_id' => $seat, '--by' => 'suite'])->assertSuccessful();

        // The command prints the plaintext and stores only its hash, so the suite mints its own
        // known value the same way rather than scraping stdout: it inserts a second token row for
        // the same seat, which is exactly the 7-day-overlap state D1 § 3.3 describes as ordinary.
        // A seat is issued in no room; the fixture's seat is in `$install`'s room.
        $seatRef = Rooms::place($seat, $install);

        $token = 'mzn_'.rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');

        DB::table('ingest_tokens')->insert([
            'token_hash' => hash('sha256', $token),
            'prefix' => substr($token, 0, 12),
            'seat_ref' => $seatRef,
            'created_at' => Clock::sql(now()),
            'created_by' => 'suite',
        ]);

        return [$token, $seatRef];
    }

    protected function counter(string $name, ?int $seatRef = null): int
    {
        return (int) (DB::table('seat_counters')
            ->where('seat_ref', $seatRef ?? $this->seatRef)->where('name', $name)->value('value') ?? 0);
    }
}
