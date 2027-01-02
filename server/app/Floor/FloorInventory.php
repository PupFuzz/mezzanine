<?php

namespace App\Floor;

use App\Building\Building;
use App\Building\BuildingLayout;
use App\Read\SeatIdentity;
use App\Read\Snapshot;
use Illuminate\Support\Collection;

/**
 * What the room maps module SHOWS: every room this deploy draws or holds a map for, and what an operator can only fix
 * here — a map whose room is no longer drawn, a room with too few desks for its seats, a current map that fails a
 * furniture box it was not validated against (`docs/design/FLOOR.md § 14` item 28(1)(iii)), and a current map naming a
 * tileset or a tile the repository does not ship (item 36(5), `App\Floor\RetiredArt`). Each is listed, never refused.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ THE SEAT SIDE IS `App\Read\Snapshot::seats()` — THE READ THE FLOOR ITSELF USES — AND NOT A SECOND QUERY.
 * `App\Read\RetirementFilter` decides which seats that is (`docs/design/FLEET-STATE.md § 4.10`). A hand-written
 * `select … from installs` here would list rooms the floor does not draw and count seats it does not render.
 *
 * ⚠ THE POPULATION IS THE UNION of the installs the snapshot renders, the installs a map has been authored for and the
 * rooms the BUILDING LAYOUT places, so a map whose room is no longer drawn, and a room placed on a floor which reports
 * nothing, are both SURFACED: a list that hid such a row would answer "why is my map not showing" with nothing at all.
 * `docs/design/FLOOR.md § 4.6` states the same rule for the floor itself.
 *
 * ⚠ A ROW IS A ROOM, NOT A FLOOR: a room is an install, and a floor is an operator-composed set of rooms (§ 3.1, § 4.6).
 * The module is called `floors` in its routes and its table; what it authors is one map per ROOM, and the `floor`
 * column below is where that room sits.
 */
final class FloorInventory
{
    /**
     * @param  BuildingLayout|null  $layout  the current layout, or null when it cannot be read: no row then has a floor
     *                                       or a form, and a room only the layout names has no row
     * @return list<array{
     *     install_id: string, floor: string|null, form: string|null, seats: int, renders: bool,
     *     authored: bool, map_version: int|null, slots: int|null, unreadable: string|null,
     *     fails_the_box: list<string>, retired_art: list<string>, short_by: int, updated_at: string|null,
     *     updated_by: string|null
     * }>
     */
    public static function rows(?BuildingLayout $layout): array
    {
        $seats = self::roomSeats()->groupBy('install_id');
        $floors = Floors::all();
        $validatedAgainst = Floors::validatedAgainst();

        // ⭐ § 14 item 28(1)(iii) — THE RE-VALIDATION LISTING. A room whose current revision was validated against a
        // box with a different signature, or records none, is re-validated below against THIS box.
        $box = app(FurnitureBox::class);

        // ⛔ ONE DERIVATION OF WHERE A ROOM SITS, AND IT IS THE COMPOSER'S. Reading the layout
        // directly here — "its floor if it is placed, else the Unassigned floor" — would be a second copy
        // of `App\Building\Building::compose()`'s rule, and the two would disagree the first time one
        // of them learned about a new case. So the building is composed once and flattened, over the
        // population the browser composes from too: the rendered rooms and the live rooms with a map.
        $placement = [];
        $composed = $layout === null ? [] : Building::compose(
            $layout,
            $seats->keys()->map(strval(...))->all(),
            Floors::versions()->pluck('install_id')->map(strval(...))->all(),
        );

        foreach ($composed as $floor) {
            foreach ($floor['rooms'] as $room) {
                $placement[$room['install']] = ['floor' => $floor['floor'], 'form' => $room['form']];
            }
        }

        $ids = $seats->keys()
            ->merge($floors->keys())
            ->merge(array_keys($placement))
            ->unique()
            // § 2.1 row 6: rooms by `install_id` ascending.
            ->sort()
            ->values();

        $rows = [];

        foreach ($ids as $installId) {
            $count = $seats->has($installId) ? $seats->get($installId)->count() : 0;
            $floor = $floors->get($installId);

            $slots = null;
            $unreadable = null;
            $failsTheBox = [];

            if ($floor !== null) {
                try {
                    $map = FloorMap::parse($floor->map);
                    $slots = $map->slots;

                    // ⛔ LISTED, NEVER REFUSED. The map stays current and on the floor, where the
                    // scene draws F21's notice over it, until its author saves one that passes;
                    // refusing it after the fact would blank a room for a document the console
                    // accepted (F16's *Never*). A room validated against THIS box passed it at
                    // the write, so it is not judged twice.
                    if (($validatedAgainst[$installId] ?? null) !== $box->signature()) {
                        $failsTheBox = DeskSlots::refusals($map, $box);
                    }
                } catch (InvalidFloorMap $e) {
                    // Reachable, and named rather than swallowed: the write validates with the
                    // rules of the day, so a later TIGHTENING of them leaves a stored map this
                    // parser refuses. Rendering `S` as 0 there would read as "this floor has no
                    // desks", which is a different claim and a false one.
                    $unreadable = $e->getMessage();
                }
            }

            $rows[] = [
                'install_id' => (string) $installId,
                // The composer puts every rendered, placed or live authored room on a floor — the Unassigned floor
                // when the layout places it nowhere. null is a RETIRED room's map: kept as a record,
                // and drawn nowhere — or every room's, when the layout cannot be read.
                'floor' => $placement[(string) $installId]['floor'] ?? null,
                'form' => $placement[(string) $installId]['form'] ?? null,
                'seats' => $count,
                'renders' => $count > 0,
                'authored' => $floor !== null,
                // § 6.11: the revision this row IS. Shown beside the map because *which revision
                // am I looking at* is the first question a restore makes askable.
                'map_version' => $floor === null ? null : (int) $floor->map_version,
                'slots' => $slots,
                'unreadable' => $unreadable,
                // Each item-28(1) refusal the current map earns against today's box, when it was
                // not validated against this box at its write; empty for a map that passes.
                'fails_the_box' => $failsTheBox,
                // § 14 item 36(5): what the current map names that the repository does not ship — read out
                // of the stored document, because the parser refuses such a map at a write.
                'retired_art' => $floor === null ? [] : RetiredArt::of($floor->map),
                // § 3.2's overflow, which the floor shows as *floor map is short N desks*: shown here too, because
                // here is where the map can be made longer.
                'short_by' => $slots === null ? 0 : max(0, $count - $slots),
                'updated_at' => $floor?->updated_at,
                'updated_by' => $floor?->updated_by,
            ];
        }

        return $rows;
    }

    /**
     * The install ids a map may be authored for: the rooms this deploy renders.
     *
     * ⛔ THIS IS ALSO THE WRITE-SIDE GUARD, and it is deliberately the same list the form offers rather than a second
     * rule beside it: a `<select>` constrains a browser, and the console takes POSTs.
     *
     * @return list<string>
     */
    public static function renderedInstalls(): array
    {
        return self::roomSeats()
            ->pluck('install_id')
            ->unique()
            ->sort()
            ->values()
            ->map(fn ($id) => (string) $id)
            ->all();
    }

    /**
     * The rendered seats that are in a ROOM. ⛔ The snapshot groups the seats in no room under the virtual
     * install `unassigned`, which is not a room: no map may be authored for it and no console row offers it as one,
     * so its seats are left out here — the one population both the rows and the write-side guard above read.
     */
    private static function roomSeats(): Collection
    {
        return Snapshot::seats()->where('install_id', '!==', SeatIdentity::UNASSIGNED)->values();
    }

    /** @return list<string> the rendered installs with no map yet — what "add a floor" offers */
    public static function installsWithoutAMap(): array
    {
        $authored = Floors::all();

        return array_values(array_filter(
            self::renderedInstalls(),
            fn (string $id) => ! $authored->has($id),
        ));
    }
}
