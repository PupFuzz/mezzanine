<?php

namespace Tests\Feature\Admin;

use Illuminate\Support\Facades\DB;
use Tests\Support\SeatRows;

trait ProvisionsARoom
{
    /** A seat in the room, so the console lists it and its form admits it (`FloorInventory::renderedInstalls()`). */
    private function provisionTheRoom(string $installId): void
    {
        $now = now()->format('Y-m-d H:i:s.v');
        $installRef = DB::table('installs')->insertGetId(['install_id' => $installId, 'created_at' => $now]);
        $seatRef = SeatRows::insert($installRef, 'aimla-pm', ['created_at' => $now]);

        DB::table('seat_state')->insert([
            'seat_ref' => $seatRef,
            'render_state' => 'offline',
            'link_state' => 'offline',
            'activity_state' => 'unknown',
            'unknown_reason' => 'no_data_yet',
            'state_computed_at' => $now,
            'updated_at' => $now,
        ]);
    }
}
