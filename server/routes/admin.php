<?php

use App\Http\Controllers\Admin\BuildingFloorsController;
use App\Http\Controllers\Admin\ConsoleController;
use App\Http\Controllers\Admin\FloorController;
use App\Http\Controllers\Admin\LayoutController;
use App\Http\Controllers\Admin\RoomController;
use App\Http\Controllers\Admin\SeatController;
use App\Http\Controllers\Admin\SeatTokenController;
use App\Http\Controllers\Admin\UserController;
use App\Support\Slug;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| The ADMIN CONSOLE
|--------------------------------------------------------------------------
|
| ITS OWN ROUTE FILE, for the same reason `routes/ingest.php` and `routes/fleet.php` have theirs:
| a surface with one authorization story states it once, in one place, rather than repeating a
| middleware list per route. The group that mounts this file — in `routes/web.php` — carries the
| prefix, the name prefix and the whole of that story.
|
| ⛔ AUTHORIZATION IS `auth` + `mfa` + `can:operate`. An account is an OBSERVER or an
| OPERATOR (`users.role`), and this whole console is operator-only: an observer who could reach user
| management could promote itself, which would void the tier. Observers keep everything the floor,
| the lobby and the drill-down show, which are outside this group — except the drill-down's console
| link, which `App\Http\Controllers\FleetController` publishes to an operator alone. The gate is
| `operate`, defined once in `App\Providers\AppServiceProvider`; the controllers make no `authorize`
| calls of their own, because the group's middleware is the whole statement. `README.md § The admin
| console` carries the same account for the operator who reads it.
|
| ⚠ `mfa` IS NOT OPTIONAL ON THIS SURFACE AND IS NOT A SEPARATE DECISION. `docs/PLAN.md` D-03
| makes the whole public deployment MFA-gated, and this is the surface that creates accounts and
| retires seats — a console reachable on a password alone would be a strictly weaker gate than the
| dashboard it administers. `Tests\Feature\Admin\ConsoleShellTest` observes it refusing a
| password-only session before it observes it allowing anything.
*/
Route::get('/', [ConsoleController::class, 'index'])->name('index');

Route::get('/users', [UserController::class, 'index'])->name('users.index');
Route::get('/users/create', [UserController::class, 'create'])->name('users.create');
Route::post('/users', [UserController::class, 'store'])->name('users.store');
Route::get('/users/{user}/edit', [UserController::class, 'edit'])->name('users.edit');
Route::patch('/users/{user}', [UserController::class, 'update'])->name('users.update');

/*
 * RETIRE IS A `POST` TO ITS OWN PATH, NOT A `DELETE` ON THE RESOURCE. The verb
 * is part of the statement: no user and no seat is ever deleted, and a `DELETE /users/{user}`
 * would describe an act this application deliberately does not have. This console registers no `DELETE`
 * verb at all, which `ConsoleShellTest::test_the_console_exposes_no_seat_create_and_no_user_delete`
 * asserts over the whole route table.
 */
Route::post('/users/{user}/retire', [UserController::class, 'retire'])->name('users.retire');

Route::get('/agents', [SeatController::class, 'index'])->name('agents.index');
// By the seat's id alone: at most one live seat carries an id.
Route::post('/agents/{seat_id}/retire', [SeatController::class, 'retire'])
    ->where('seat_id', Slug::SEAT_ID)
    ->name('agents.retire');
// The second operator act on a seat beside retirement: the room it is drawn in, `App\Fleet\SeatMove`. Nothing here
// pins a seat to a desk.
Route::patch('/agents/{seat_id}/room', [SeatController::class, 'room'])
    ->where('seat_id', Slug::SEAT_ID)
    ->name('agents.room');

/*
 * THE ROOMS MODULE. A room is an `installs` row; the console
 * creates it with a key typed once and a name, may place it on a floor of the current layout in the same act,
 * renames it, and retires it. `App\Building\Rooms` owns every act; the layout is written through
 * `Layouts::amend()`. No route here deletes a room: retirement is a POST to a named act, as a seat's is.
 */
Route::get('/rooms', [RoomController::class, 'index'])->name('rooms.index');
Route::post('/rooms', [RoomController::class, 'store'])->name('rooms.store');
Route::patch('/rooms/{room}', [RoomController::class, 'update'])
    ->where('room', Slug::INSTALL_ID)->name('rooms.update');
Route::post('/rooms/{room}/retire', [RoomController::class, 'retire'])
    ->where('room', Slug::INSTALL_ID)->name('rooms.retire');

/*
 * THE FLOORS MODULE. A floor is named, and its address is the slug of
 * its name; the console renames it (its old address kept, or taken over from another floor), themes it, forgets a
 * former address, creates a floor holding a room, and places a room on a floor. Every act is one
 * `App\Building\FloorEdits` closure written through `Layouts::amend()`. A floor is found by its address. No route
 * removes a floor: the reader refuses a floor of no rooms, and a floor goes with its last room.
 */
Route::get('/building', [BuildingFloorsController::class, 'index'])->name('building.index');
Route::post('/building/floors', [BuildingFloorsController::class, 'store'])->name('building.floors.store');
Route::patch('/building/floors/{floor}', [BuildingFloorsController::class, 'update'])->name('building.floors.update');
Route::post('/building/floors/{floor}/rooms', [BuildingFloorsController::class, 'place'])->name('building.floors.place');

/*
 * THE ROOM MAPS MODULE. A room's map is the authored artifact: how many desks the room has, where they sit, what it
 * looks like.
 *
 * ⛔ NO ROUTE HERE NAMES A SEAT. `docs/design/FLOOR.md § 3.2` puts a
 * seat at a desk by a pure function of the rendered seat set, "without a stored position and
 * without a server field". The absence is asserted in `Tests\Feature\Admin\FloorConsoleTest`, at the route
 * table and at the schema, because the edit that would cross this line is one column and one form field.
 *
 * ⛔ AND NO ROOM MAPS ROUTE CREATES A ROOM: the Rooms module above does (`App\Building\Rooms`). Adding a map here
 * means giving an existing room its map, and the write refuses a room no seat renders in — the virtual
 * install `unassigned` included.
 *
 * REMOVAL IS A `POST` TO A NAMED ACT: it writes a revision and deletes no document
 * (`App\Http\Controllers\Admin\FloorController::remove()`).
 */
Route::get('/floors', [FloorController::class, 'index'])->name('floors.index');
Route::get('/floors/create', [FloorController::class, 'create'])->name('floors.create');
Route::post('/floors', [FloorController::class, 'store'])->name('floors.store');
Route::get('/floors/{install_id}/edit', [FloorController::class, 'edit'])->name('floors.edit');
Route::patch('/floors/{install_id}', [FloorController::class, 'update'])->name('floors.update');
Route::post('/floors/{install_id}/remove', [FloorController::class, 'remove'])->name('floors.remove');

/*
 * THE REVISIONS, THE DIFF, THE RESTORE AND THE EXPORT — `docs/design/FLEET-STATE.md § 6.11`.
 *
 * ⛔ RESTORE IS A `POST` TO A NAMED ACT and it DESTROYS NOTHING: § 6.11 makes a restore "a new
 * revision whose `document` copies revision K's", so the verb is a write forward and never a
 * rewrite of history. The export is a `GET` because it is a read — it is the operator's own copy
 * against a lost store.
 */
Route::get('/floors/{install_id}/revisions', [FloorController::class, 'revisions'])->name('floors.revisions');
Route::get('/floors/{install_id}/diff', [FloorController::class, 'diff'])->name('floors.diff');
Route::get('/floors/{install_id}/revisions/{revision}/export', [FloorController::class, 'export'])
    ->whereNumber('revision')->name('floors.export');
Route::post('/floors/{install_id}/revisions/{revision}/restore', [FloorController::class, 'restore'])
    ->whereNumber('revision')->name('floors.restore');

/*
 * THE BUILDING LAYOUT MODULE — `docs/design/FLOOR.md § 4.6`: the document that says which rooms share a floor, edited
 * as text, with its revisions.
 *
 * ⛔ NO ROUTE HERE TAKES A FLOOR'S ADDRESS. The layout is ONE document with one revision history, so its routes name
 * at most a revision; the Floors module above is where one floor is acted on.
 */
Route::get('/layout', [LayoutController::class, 'edit'])->name('layout.edit');
Route::patch('/layout', [LayoutController::class, 'update'])->name('layout.update');
Route::get('/layout/revisions', [LayoutController::class, 'revisions'])->name('layout.revisions');
Route::get('/layout/diff', [LayoutController::class, 'diff'])->name('layout.diff');
Route::get('/layout/revisions/{revision}/export', [LayoutController::class, 'export'])
    ->whereNumber('revision')->name('layout.export');
Route::post('/layout/revisions/{revision}/restore', [LayoutController::class, 'restore'])
    ->whereNumber('revision')->name('layout.restore');

/*
 * THE AGENT TOKENS MODULE. Issue a seat's reporter token (creating the seat, in no room,
 * if its id is new), shown once on the issue response, and revoke one by its prefix.
 * `App\Http\Controllers\Admin\SeatTokenController` owns the show-once argument.
 *
 * ⛔ `password.confirm` ON THE WHOLE MODULE, GET INCLUDED, on top of the console's three gates: the
 * page mints credentials, so a session cookie alone must not reach it — the same middleware the
 * recovery codes and the authenticator move sit behind (`routes/web.php`). The password is asked for
 * before the page is reached, so a POST inside the window succeeds; a POST after it lapses is sent
 * to the confirmation and dropped, never replayed, and nothing is written.
 * `ConsoleShellTest::test_the_console_exposes_no_seat_create_and_no_user_delete` asserts the issue
 * route carries it.
 *
 * Issue is throttled per account (`seat-token-issue`, `App\Providers\AppServiceProvider`); revoke is
 * not — it creates nothing and is idempotent. The prefix is the only token material in a URL.
 */
Route::middleware('password.confirm')->group(function () {
    Route::get('/tokens', [SeatTokenController::class, 'index'])->name('tokens.index');
    Route::post('/tokens', [SeatTokenController::class, 'issue'])
        ->middleware('throttle:seat-token-issue')->name('tokens.issue');
    Route::post('/tokens/{prefix}/revoke', [SeatTokenController::class, 'revoke'])
        ->where('prefix', 'mzn_[A-Za-z0-9_-]{8}')->name('tokens.revoke');
});
