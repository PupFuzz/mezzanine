<?php

use App\Building\Layouts;
use App\Building\Rooms;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Names every room that has no name after the floor it is the only room of, where that floor has a name of its own:
 * room `solo-agents`, alone on floor *The Burrow*, is named *The Burrow*. A room sharing its floor, on no floor, on a
 * floor whose name is the room's own key, or under a floor name longer than a room name may be
 * (`Rooms::NAME_MAX`), keeps no name, and the console shows it by its key. Only `installs.display_name` is written;
 * the layout is read, never changed.
 *
 * The stored document is read as JSON and never through the reader: a document the reader refuses still names its
 * rooms, and this migration only reads names from it.
 *
 * `down()` clears each room name that equals the name of the one-room floor holding it — the names `up()` writes.
 * A name the operator later typed identical to that floor's name is cleared with them; nothing else is touched.
 */
return new class extends Migration
{
    public function up(): void
    {
        foreach ($this->floorNames() as $room => $name) {
            DB::table('installs')->where('install_id', $room)->whereNull('display_name')->update(['display_name' => $name]);
        }
    }

    public function down(): void
    {
        foreach ($this->floorNames() as $room => $name) {
            DB::table('installs')->where('install_id', $room)->where('display_name', $name)->update(['display_name' => null]);
        }
    }

    /**
     * Room key => the name of the floor it is the only room of, for each such floor named other than by that key.
     *
     * @return array<string, string>
     */
    private function floorNames(): array
    {
        $text = DB::table('building_layout')->where('id', Layouts::ROW_ID)->value('document');
        $floors = $text === null ? [] : (json_decode((string) $text)->floors ?? []);
        $out = [];

        // Typed because a stored document the reader refuses (docs/design/FLOOR.md § 9 F17) can hold any shape.
        foreach (is_array($floors) ? $floors : [] as $entry) {
            $name = $entry->name ?? null;
            $rooms = ($entry->rooms ?? null) instanceof stdClass ? array_keys(get_object_vars($entry->rooms)) : [];

            if (! is_string($name) || count($rooms) !== 1 || mb_strlen($name) > Rooms::NAME_MAX) {
                continue;
            }

            $room = (string) $rooms[0];

            if ($name !== $room) {
                $out[$room] = $name;
            }
        }

        return $out;
    }
};
