<?php

namespace App\Http\Controllers\Admin;

use App\Admin\ConsoleModules;
use App\Building\InvalidBuildingLayout;
use App\Building\Layouts;
use App\Building\Rooms;
use App\Fleet\SeatTokens;
use App\Floor\Floors;
use App\Fold\Badges;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Read\Snapshot;
use Illuminate\Contracts\View\View;

/**
 * The console's landing page: one card per module of `App\Admin\ConsoleModules`, with how much each holds and what
 * in it waits on an operator.
 *
 * Every figure is read through the class the module's own page reads, and is the number of rows that page lists as
 * current: a retired account, room or agent and a revoked token stay on their pages as records and are not counted.
 *
 * The count of tokens is shown outside the password confirmation the tokens page asks for: it is a count, like the
 * agents' beside it, and carries no token and no prefix.
 */
class ConsoleController extends Controller
{
    public function index(): View
    {
        return view('console.index', [
            'active' => 'overview',
            'modules' => ConsoleModules::all(),
            'facts' => self::facts(),
        ]);
    }

    /**
     * What each card says beside its module's name and description, by module key: `count`, `action` — the one line
     * asking for something, null when nothing is asked — and `saved_at`. A module with nothing to say has no entry.
     *
     * @return array<string, array{count?: int|null, action?: string|null, saved_at?: string|null}>
     */
    private static function facts(): array
    {
        // A stored layout a later rule refuses (docs/design/FLOOR.md § 9 F17) still opens the console, which leads to
        // the editor that repairs it. No floor is counted then, and no room is said to be on none.
        try {
            $layout = Layouts::layout();
        } catch (InvalidBuildingLayout) {
            $layout = null;
        }

        $rooms = collect(Rooms::listing($layout))->whereNull('retired_at');
        $unplaced = $layout === null ? 0 : $rooms->whereNull('floor')->count();
        $agents = Snapshot::seats();
        $outdated = $agents->filter(fn (object $seat): bool => in_array('update_required', Badges::render($seat), true))->count();
        $tokens = SeatTokens::listing()->whereNull('revoked_at');
        $unused = $tokens->whereNull('last_used_at')->count();

        return [
            'users' => ['count' => User::query()->active()->count()],
            'building' => ['count' => $layout === null ? null : count($layout->floors)],
            // The live rooms' maps: the Room maps page lists a retired room's too, as a record on no floor.
            'floors' => ['count' => Floors::versions()->count()],
            'layout' => [
                'action' => $layout === null ? 'The saved layout cannot be read' : null,
                'saved_at' => Layouts::current()?->updated_at,
            ],
            'rooms' => ['count' => $rooms->count(), 'action' => $unplaced === 0 ? null : "{$unplaced} on no floor"],
            'agents' => [
                'count' => $agents->count(),
                'action' => $outdated === 0 ? null : $outdated.($outdated === 1 ? ' needs' : ' need').' a reporter update',
            ],
            'tokens' => ['count' => $tokens->count(), 'action' => $unused === 0 ? null : "{$unused} issued and never used"],
        ];
    }
}
