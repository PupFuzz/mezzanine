<?php

namespace Tests\Feature\Fleet;

use App\Feed\Outbox;
use App\Fleet\SeatRetirement;
use Illuminate\Support\Facades\DB;
use Tests\Feature\Sweep\SweepTestCase;

/**
 * Retiring a seat revokes its ingest tokens for good, in the act's own transaction —
 * `docs/design/FLEET-STATE.md § 4.10`.
 *
 * `issueToken()` gives a seat two active tokens, the command's own and the fixture's, so the seat under test
 * is mid-rotation at every retirement here. The interleavings with an issue, a revocation and a post in flight
 * need real commits: `SeatTokenReissueRetirementLockOrderTest`.
 */
class RetirementRevokesTheSeatsTokensTest extends SweepTestCase
{
    public function test_a_post_after_the_retirement_is_refused_and_stores_nothing(): void
    {
        $this->deliver($this->cleanTurn());
        $stored = $this->storedEvents();
        $this->assertGreaterThan(0, $stored);

        $this->retire();

        $this->postBatch($this->cleanTurn())->assertStatus(401)->assertJsonPath('error', 'unauthenticated');
        $this->assertSame($stored, $this->storedEvents(), 'the refused post was stored');
        $this->assertSame(1, (int) DB::table('global_counters')->where('name', 'revoked_token_presented')->value('value'),
            'the refusal is not the one a revoked token gets');
    }

    public function test_every_active_token_is_revoked_with_the_retirements_author_and_time(): void
    {
        $this->assertSame(2, $this->activeTokens($this->seatRef), 'the seat must hold several active tokens');

        $this->retire();

        $retiredAt = DB::table('seats')->where('id', $this->seatRef)->value('retired_at');
        $tokens = DB::table('ingest_tokens')->where('seat_ref', $this->seatRef)->get();

        $this->assertCount(2, $tokens);
        foreach ($tokens as $token) {
            $this->assertSame($retiredAt, $token->revoked_at);
            $this->assertSame('operator@aimla', $token->revoked_by);
        }
    }

    public function test_another_seats_tokens_are_untouched_and_still_accepted(): void
    {
        [$otherToken, $other] = $this->issueToken(self::INSTALL, 'aimla-impl');

        $this->retire();

        $this->assertSame(0, $this->activeTokens($this->seatRef));
        $this->assertSame(2, $this->activeTokens($other));
        $this->postBatch($this->cleanTurn(), token: $otherToken, seat: 'aimla-impl')->assertStatus(202);
    }

    public function test_a_token_already_revoked_keeps_its_first_time_and_author(): void
    {
        $prefix = substr($this->token, 0, 12);
        $this->artisan('mezzanine:ingest-token:revoke', ['prefix' => $prefix, '--by' => 'first'])->assertSuccessful();
        $at = DB::table('ingest_tokens')->where('prefix', $prefix)->value('revoked_at');

        $this->advanceServerClock(60);
        $this->retire();

        $token = DB::table('ingest_tokens')->where('prefix', $prefix)->first();
        $this->assertSame($at, $token->revoked_at);
        $this->assertSame('first', $token->revoked_by);
        $this->assertSame(0, $this->activeTokens($this->seatRef), 'the seat\'s other token is still active');
    }

    /**
     * The outbox gate row is missing, so the act's last statement throws — after every write it makes.
     */
    public function test_a_retirement_that_rolls_back_leaves_the_tokens_active(): void
    {
        DB::table('plane_state')->where('name', Outbox::GATE)->delete();

        try {
            app(SeatRetirement::class)->retire(self::SEAT, 'operator@aimla', 'decommissioned');
            $this->fail('the retirement committed without its message');
        } catch (\LogicException $e) {
            $this->assertStringContainsString(Outbox::GATE, $e->getMessage());
        }

        $this->assertNull(DB::table('seats')->where('id', $this->seatRef)->value('retired_at'));
        $this->assertSame(2, $this->activeTokens($this->seatRef), 'a retirement that did not happen revoked a token');
    }

    private function activeTokens(int $seatRef): int
    {
        return DB::table('ingest_tokens')->where('seat_ref', $seatRef)->whereNull('revoked_at')->count();
    }

    private function storedEvents(): int
    {
        return DB::table('events')->where('seat_ref', $this->seatRef)->count();
    }
}
