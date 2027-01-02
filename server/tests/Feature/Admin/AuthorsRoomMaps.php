<?php

namespace Tests\Feature\Admin;

use App\Building\Layouts;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Tests\Support\SeatRows;

/** An operator, a provisioned seat and a map authored through the form, for the tests of the console's room-maps module. */
trait AuthorsRoomMaps
{
    private const INSTALL = 'aimla';

    private ?User $operator = null;

    /**
     * ONE operator per test, memoised: several arms act as the operator twice, and a second
     * `create()` on the same address is a unique-key violation rather than a finding.
     */
    private function operator(): User
    {
        return $this->operator ??= User::factory()->twoFactorConfirmed()->create([
            'email' => 'ops@example.com',
        ]);
    }

    /**
     * A provisioned seat, in the shape `App\Console\Commands\IssueIngestToken` writes it —
     * `docs/design/FLOOR.md § 3.4`'s provisioned-but-silent desk: `offline` / `no_data_yet`.
     *
     * ⚠ THE ROWS ARE WRITTEN DIRECTLY RATHER THAN BY RUNNING THE ISSUE COMMAND, and the reason is
     * canon #20 rather than speed: that command mints and PRINTS a real bearer token, and a test
     * that called it would put a credential in CI output for no assertion's benefit. What this
     * borrows from it is the row shape, which is the part the reads under test actually see.
     */
    private function provisionSeat(string $seatId, string $installId = self::INSTALL, ?string $retiredAt = null): int
    {
        $now = now()->format('Y-m-d H:i:s.v');

        $installRef = DB::table('installs')->where('install_id', $installId)->value('id')
            ?? DB::table('installs')->insertGetId(['install_id' => $installId, 'created_at' => $now]);

        $seatRef = SeatRows::insert($installRef, $seatId, [
            'created_at' => $now,
            'retired_at' => $retiredAt,
            'retired_by' => $retiredAt === null ? null : 'ops@example.com',
            'retired_reason' => $retiredAt === null ? null : 'host decommissioned',
        ]);

        DB::table('seat_state')->insert([
            'seat_ref' => $seatRef,
            'render_state' => $retiredAt === null ? 'offline' : 'retired',
            'link_state' => 'offline',
            'activity_state' => 'unknown',
            'unknown_reason' => 'no_data_yet',
            'state_computed_at' => $now,
            'updated_at' => $now,
        ]);

        return $seatRef;
    }

    /**
     * The document reaches the reader through the write path an operator uses.
     *
     * @param  list<array<string, mixed>>  $floors
     */
    private function composeTheBuilding(array $floors): void
    {
        Layouts::save((string) json_encode(['floors' => $floors], JSON_PRETTY_PRINT), 'ops@example.com', Layouts::version());
    }

    private function author(string $installId, string $map, ?User $as = null): TestResponse
    {
        return $this->actingAs($as ?? $this->operator())
            ->post(route('admin.floors.store'), ['install_id' => $installId, 'map' => $map]);
    }
}
