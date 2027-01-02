<?php

namespace App\Building;

use App\Floor\FloorMap;
use App\Floor\InvalidFloorMap;
use App\Floor\ShippedDefaultMap;
use Illuminate\Support\Facades\DB;

/**
 * ⭐ WHERE A ROOM'S FOOTPRINT COMES FROM — `docs/design/FLOOR.md § 4.6`: "the room's extent is its map's grid …, read
 * from the document D2 § 8.7 answers for the room — authored, else the shipped default — and the plan carries no size,
 * so an extent in two homes is unrepresentable rather than checked."
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ ONE RESOLVER FOR BOTH WRITE SITES. `docs/design/FLEET-STATE.md § 6.11` checks the overlap at the layout's save or
 * restore AND at a room map's save, restore or removal, and the second is the one "an implementer misses". They differ
 * only in WHICH document is about to become current, which is what `$pending` below expresses.
 *
 * ⛔ AND IT REFUSES RATHER THAN GUESSES. A placed room whose extent cannot be read is named, and the write is refused: a
 * default width invented here would make the overlap check report clean over a room it never measured. That covers a
 * stored map this parser no longer accepts, and a deployment missing the shipped default, which is a FILE a partial
 * upload or a pruned asset tree can leave out (`App\Floor\ShippedDefaultMap`).
 */
final class RoomExtents
{
    /**
     * @param  list<string>  $installIds  the rooms whose extent is needed (`App\Building\FloorPlan::placedRooms()`)
     * @param  array<string, FloorMap|null>  $pending  documents about to become current in this transaction: a `FloorMap` for a save or restore, `null` for a removal
     * @return array<string, array{width: int, height: int}> each room's footprint in pixels
     *
     * @throws InvalidBuildingLayout naming the room whose extent cannot be read
     */
    public static function resolve(array $installIds, array $pending = []): array
    {
        $needed = array_values(array_unique($installIds));

        if ($needed === []) {
            return [];
        }

        // The rows `$pending` is about to replace are not read. A removal (`null` in it) therefore puts its room on the
        // shipped default, as an unauthored room is.
        $stored = DB::table('floors')
            ->whereIn('install_id', array_values(array_diff($needed, array_keys($pending))))
            ->pluck('map', 'install_id');

        $default = null;
        $extents = [];

        foreach ($needed as $installId) {
            $map = match (true) {
                ($pending[$installId] ?? null) instanceof FloorMap => $pending[$installId],
                $stored->has($installId) => self::stored($installId, (string) $stored->get($installId)),
                default => $default ??= self::shippedDefault($installId),
            };

            $extents[$installId] = ['width' => $map->pixelWidth(), 'height' => $map->pixelHeight()];
        }

        return $extents;
    }

    /** A room's stored map, which a rule tightened since it was saved can leave unreadable. */
    private static function stored(string $installId, string $document): FloorMap
    {
        try {
            return FloorMap::parse($document);
        } catch (InvalidFloorMap $e) {
            throw new InvalidBuildingLayout(sprintf(
                'Room `%s` is placed on a planned floor and its stored map can no longer '
                .'be read, so its footprint cannot be measured and the overlap check '
                .'(docs/design/FLOOR.md § 4.6) would pass over it unmeasured. The map '
                .'says: %s',
                $installId,
                $e->getMessage(),
            ), previous: $e);
        }
    }

    /** The map a room with none of its own draws; its refusal names both the room and the file, the two ways out. */
    private static function shippedDefault(string $installId): FloorMap
    {
        try {
            $default = ShippedDefaultMap::map();
        } catch (InvalidFloorMap $e) {
            throw new InvalidBuildingLayout(
                'The shipped default map cannot be read, so no unauthored room has a '
                .'footprint to check a floor plan against. It says: '.$e->getMessage(),
                previous: $e,
            );
        }

        return $default ?? throw new InvalidBuildingLayout(sprintf(
            'Room `%s` is placed on a planned floor and has no authored map, so its '
            .'footprint would be the shipped default\'s grid — and this deployment is '
            .'missing that file (`%s`; docs/design/FLOOR.md § 10.3, which card#9269 '
            .'vendored: a deployment without it is incomplete). Restore the file, or '
            .'author that room\'s map so the plan is checked against the room the '
            .'operator actually drew; a size guessed here would make this check report '
            .'clean over a room nothing measured.',
            $installId,
            'resources/floor/'.ShippedDefaultMap::STEM.'.tmj',
        ));
    }
}
