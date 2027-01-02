<?php

namespace App\Http\Controllers\Admin;

use App\Building\Building;
use App\Building\BuildingLayout;
use App\Building\FloorEditReport;
use App\Building\Layouts;
use App\Building\Rooms;
use App\Http\Controllers\Concerns\AnswersConsoleActs;
use App\Http\Controllers\Controller;
use Illuminate\Contracts\View\View;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

/**
 * The console's **Rooms** module: create a named room, optionally
 * on a floor of the current layout; rename it; retire it. Every act is `App\Building\Rooms`'s, and every one that
 * touches the layout goes through `Layouts::amend()` there; this controller turns their refusals into the
 * sentence the operator reads. Which seat is in which room is the Agents module's *Room* control.
 */
class RoomController extends Controller
{
    use AnswersConsoleActs;

    public function index(): View
    {
        // A stored layout a later rule refuses (docs/design/FLOOR.md § 9 F17) still lets this page list the rooms:
        // the floor column then says why it is empty rather than the page failing for a column.
        [$layout, $unreadable] = Layouts::layoutOrRefusal();

        return view('console.rooms.index', [
            'active' => 'rooms',
            'rooms' => Rooms::listing($layout),
            'floors' => $layout === null ? [] : self::floorChoices($layout),
            'unreadable' => $unreadable,
            'nameMax' => Rooms::NAME_MAX,
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'key' => ['required', 'string'],
            'name' => ['required', 'string'],
            'floor' => ['nullable', 'string'],
        ]);

        $floor = ($validated['floor'] ?? '') === '' ? null : $validated['floor'];

        return $this->act(function () use ($validated, $floor, $request): string {
            $report = new FloorEditReport;
            $version = Rooms::create($validated['key'], $validated['name'], $floor, self::by($request), $report);

            return $version === null
                ? sprintf('Room %s is created, on no floor. Place seats in it from the Agents page.', $validated['key'])
                : sprintf('Room %s is created and placed on the floor at /floor/%s, as layout revision %d.%s', $validated['key'], $floor, $version, $report->said());
        });
    }

    public function update(Request $request, string $room): RedirectResponse
    {
        $validated = $request->validate(['name' => ['required', 'string']]);

        return $this->act(fn (): string => Rooms::rename($room, $validated['name'])
            ? sprintf('Room %s is now named %s. Its key, its map and its links are unchanged.', $room, $validated['name'])
            : sprintf('Room %s already had that name; nothing changed.', $room));
    }

    public function retire(Request $request, string $room): RedirectResponse
    {
        return $this->act(function () use ($room, $request): string {
            $version = Rooms::retire($room, self::by($request));

            return sprintf('Room %s is retired%s. It is listed here as a record; its map history is kept.', $room,
                $version === null ? '' : sprintf(' and taken off its floor, as layout revision %d', $version));
        });
    }

    /** @param  callable(): string  $act */
    private function act(callable $act): RedirectResponse
    {
        return self::answer($act, 'admin.rooms.index', 'room');
    }

    /**
     * The floors a new room may be placed on: each floor the current layout composes, by the address the place act
     * finds it by, and the name it is shown by.
     *
     * @return list<array{key: string, name: string}>
     */
    private static function floorChoices(BuildingLayout $layout): array
    {
        return array_map(fn (array $floor): array => ['key' => $floor['floor'], 'name' => $floor['name']],
            Building::shownFloors($layout, Rooms::live()));
    }
}
