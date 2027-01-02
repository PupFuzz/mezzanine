<?php

namespace App\Floor;

/**
 * § 10.3's **shipped default** — `resources/floor/default.tmj`, "the map every room renders until
 * an operator authors one".
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⚠ IT IS A FILE, SO IT CAN BE MISSING: a partial upload or a pruned asset tree ships a deployment without it. `map()`
 * then answers `null`, and each caller says what that means — `App\Building\RoomExtents` refuses, by name, a floor plan
 * placing a room with no map of its own.
 */
final class ShippedDefaultMap
{
    /** The file's name without its extension; § 10.3 declares the path. */
    public const STEM = 'default';

    public static function path(): string
    {
        return FloorAssets::root().'/'.self::STEM.'.tmj';
    }

    /**
     * The shipped default, parsed — or `null` when this deployment has none.
     *
     * @throws InvalidFloorMap when a default is shipped that this store cannot read, naming why
     */
    public static function map(): ?FloorMap
    {
        if (! is_file(self::path())) {
            return null;
        }

        $document = file_get_contents(self::path());

        if ($document === false) {
            throw new InvalidFloorMap('The shipped default map exists at '.self::path().' and could not be read.');
        }

        return FloorMap::parse($document);
    }
}
