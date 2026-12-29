<?php

use App\Compose\ComposeCredential;
use App\Http\Controllers\ArtController;
use App\Http\Controllers\Auth\OtherSessionsController;
use App\Http\Controllers\Auth\RememberedBrowserController;
use App\Http\Controllers\Auth\TwoFactorMoveController;
use App\Http\Controllers\Auth\TwoFactorRecoveryCodeController;
use App\Http\Controllers\Auth\TwoFactorResetController;
use App\Http\Controllers\DeskComposeController;
use App\Support\Slug;
use Illuminate\Support\Facades\Route;

Route::get('/', fn () => redirect()->route('dashboard'));

/*
 * Reachable once authenticated, deliberately NOT behind `mfa`: it is the screen a user with
 * no second factor is sent to, so gating it would be a redirect loop. It renders one of three
 * states — the enrolment controls (Fortify's own routes under `password.confirm`), the recovery
 * codes after enabling, or a confirmed state — and the ⚠ paragraphs below own the last two.
 *
 * ⚠ IT NOW ALSO SHOWS THE RECOVERY CODES (card#9077): the branch that renders them is only
 * reachable after `two-factor.enable` has run, and THAT route is `auth` + `password.confirm`. The
 * view states how far that gate reaches — the session that ran it, not a later one.
 *
 * ⚠ A CONFIRMED ACCOUNT SEES NO ENROLMENT CONTROLS HERE (card#9445). The view renders a confirmed
 * state with links onward instead, which is what keeps this route loop-free without a redirect: `mfa`
 * sends only UNconfirmed accounts here, and a confirmed account that arrives by the back button or a
 * bookmark is shown where to go rather than bounced. The confirm POST itself lands on the dashboard
 * (`App\Http\Responses\TwoFactorConfirmedResponse`).
 */
Route::middleware('auth')->group(function () {
    Route::view('/two-factor-enroll', 'auth.two-factor-enroll')->name('two-factor.enroll');
});

/*
 * CARD#9077 · THE RECOVERY CODES, RE-DISPLAYABLE. `password.confirm` is the load-bearing
 * middleware — a stolen session cookie must not be able to copy eight standing bypasses of the
 * second factor — and `mfa` is here because an enrolled account's session has no reason not to
 * satisfy it. Fortify's own `GET /user/two-factor-recovery-codes` returns the same values as JSON
 * behind the same password confirmation and is unaffected; the controller explains why building a
 * "show once, never again" screen beside it would have bought a claim rather than a property.
 *
 * There is no application-owned REGENERATE route: Fortify's POST on that same path already calls
 * `Actions\GenerateNewRecoveryCodes`, and `App\Http\Responses\RecoveryCodesGeneratedResponse` is
 * bound so a browser lands back here instead of on a raw translation key.
 *
 * ⛔ CARD#9471 · THE MOVE TO A NEW AUTHENTICATOR IS APPLICATION-OWNED, CONFIRM-THEN-SWAP. It starts
 * from this page and lives under the same three gates. The new secret waits in the session until a
 * code from it is confirmed, and the account keeps its current second factor until then;
 * `App\Http\Controllers\Auth\TwoFactorMoveController` owns the argument. The confirm is throttled
 * by `two-factor-move` (`App\Providers\FortifyServiceProvider`). It replaces the recovery codes by
 * calling the `Actions\GenerateNewRecoveryCodes` that Fortify's regenerate route calls, so both
 * routes that replace the codes share one action.
 *
 * ⚠ FORTIFY'S `DELETE /user/two-factor-authentication` (`two-factor.disable`) STAYS REGISTERED. It is
 * part of `Features::twoFactorAuthentication()` and cannot be removed without the feature. It clears
 * the second factor outright, so no page a CONFIRMED account sees links it: its only form is the
 * enrolment page's "Start over", which that page draws for an account that has not confirmed.
 *
 * ⚠ SO DOES FORTIFY'S `POST /user/two-factor-authentication` (`two-factor.enable`), AND WITH `force=1`
 * IT REPLACES A CONFIRMED ACCOUNT'S SECOND FACTOR. `TwoFactorAuthenticationController::store` calls
 * `EnableTwoFactorAuthentication` with `force` true, which writes a new secret and a new set of
 * recovery codes and leaves `two_factor_confirmed_at` set (read at laravel/fortify v1.38.0,
 * `routes/routes.php` and `Actions\EnableTwoFactorAuthentication`). It is gated by `auth` +
 * `password.confirm` (`confirmPassword => true` in `config/fortify.php`), without `mfa`. No page a
 * confirmed account sees links it: its only form is the enrolment page's "Generate a secret", which
 * that page draws for an account with no secret. It adds no capability beyond the move: a session
 * inside the password-confirmation window can already replace the secret and codes through the move.
 */
Route::middleware(['auth', 'mfa', 'password.confirm'])->group(function () {
    Route::get('/two-factor/recovery-codes', [TwoFactorRecoveryCodeController::class, 'show'])
        ->name('two-factor.codes');

    Route::post('/two-factor/move', [TwoFactorMoveController::class, 'start'])
        ->name('two-factor.move.start');
    Route::get('/two-factor/move', [TwoFactorMoveController::class, 'show'])
        ->name('two-factor.move');
    Route::post('/two-factor/move/confirm', [TwoFactorMoveController::class, 'confirm'])
        ->middleware('throttle:two-factor-move')
        ->name('two-factor.move.confirm');

    // Card#12186 · "Remembered browsers" on the same page, under the same three gates;
    // `App\Http\Controllers\Auth\RememberedBrowserController` owns the argument.
    Route::delete('/two-factor/remembered-browsers/{browser}', [RememberedBrowserController::class, 'destroy'])
        // At most 18 digits, so every id the route admits fits the controller's `int`; a longer one is a 404.
        ->where('browser', '[0-9]{1,18}')
        ->name('two-factor.browsers.forget');
    Route::delete('/two-factor/remembered-browsers', [RememberedBrowserController::class, 'destroyAll'])
        ->name('two-factor.browsers.forget-all');

    // Card#12964 · "Sign out everywhere else", in the same section and under the same three gates;
    // `App\Http\Controllers\Auth\OtherSessionsController` owns the argument.
    Route::delete('/sessions/others', [OtherSessionsController::class, 'destroy'])
        ->name('sessions.sign-out-others');
});

/*
 * CARD#9077 · THE EMAILED RESET, on the operator's ruling. `guest`, matching the two-factor
 * challenge it is reached from: the person this exists for has proved a password and is held by
 * Fortify with a pending `login.id` and no authenticated session.
 *
 * ⛔ BOTH WRITE ROUTES ARE THROTTLED AND NEITHER LIMITER IS OPTIONAL. `two-factor-reset` is keyed
 * on the SUBMITTED address *and* the source IP (two limits, both applied) — the first throttles one
 * address being asked for repeatedly, the second stops one source walking a list of addresses; keying
 * on the submitted value rather than on a found account is what keeps a throttled answer from being an
 * enumeration oracle in itself. What bounds the mail one account receives, however its address is
 * spelled, is the silent per-account cap in `App\Auth\TwoFactorReset::request()`.
 * `two-factor-reset-confirm` is keyed on the source alone, because the confirm request carries no
 * account identifier at all. Both are defined in
 * `App\Providers\FortifyServiceProvider` beside the login and challenge limiters, because they are
 * one surface's rate-limiting story and splitting it across two files is how two of them come to
 * disagree.
 *
 * ⚠ THE CODE IS NEVER A ROUTE PARAMETER. There is no `/two-factor-reset/{token}` here and there
 * must not be: a token in a path is written to the web server's access log and leaks through
 * `Referer`. It is typed into the POST body of `two-factor.reset.consume`.
 */
Route::middleware('guest')->group(function () {
    Route::get('/two-factor-reset', [TwoFactorResetController::class, 'create'])
        ->name('two-factor.reset');
    Route::post('/two-factor-reset', [TwoFactorResetController::class, 'send'])
        ->middleware('throttle:two-factor-reset')
        ->name('two-factor.reset.send');

    Route::get('/two-factor-reset/confirm', [TwoFactorResetController::class, 'confirm'])
        ->name('two-factor.reset.confirm');
    Route::post('/two-factor-reset/confirm', [TwoFactorResetController::class, 'consume'])
        ->middleware('throttle:two-factor-reset-confirm')
        ->name('two-factor.reset.consume');
});

/*
 * GATE 1 — the browser page. The other two surfaces card #7334 gated are elsewhere and neither
 * is a `web` route: both the REST read plane and the feed's stream (which replaced the retired
 * /broadcasting/auth handshake on card#9300) are routes/fleet.php.
 *
 * ⚠ THE `/api/fleet/snapshot` 501 STUB THAT USED TO SIT HERE IS GONE, NOT MOVED. #7334 wrote it
 * to hold the gate while the body was another card's: "the BODY belongs to card #7339 and is
 * deliberately absent rather than stubbed, so nothing downstream can read a placeholder as a
 * fleet that is empty." Card #7827 is that card. The route now lives in routes/fleet.php with
 * the other three, behind `fleet.read` — which is a WIDER credential rule than `auth`+`mfa`
 * (§ 9 adds the `mzr_` machine path) and could not be expressed by leaving the route here.
 */
Route::middleware(['auth', 'mfa'])->group(function () {
    // The lobby. ⛔ IT CARRIES NO BUILDING LAYOUT (`docs/design/FLOOR.md` Appendix B row 13,
    // card#9208): the client fetches the layout from `GET /api/building` (D2 § 8.7,
    // `routes/fleet.php`), so the one place a layout is read for a browser — and refused, per
    // request, when the stored document no longer passes the reader — is that surface.
    Route::get('/dashboard', fn () => view('dashboard'))
        ->name('dashboard');

    // THE STATS PAGE — `docs/design/plan-16028-stats.md` § 10, for every signed-in account. Like the lobby it carries no
    // data: the client reads § 9's endpoints (`routes/fleet.php`), and the view it shows is in the address's query.
    Route::get('/stats', fn () => view('stats'))->name('stats');

    // THE FLOOR PAGE — `docs/design/FLOOR.md` Appendix B row 8, § 4.4's `/floor/{floor}`. The
    // segment is a floor's KEY (card#9273), handed to the page as data and resolved by the client
    // against the composed floors it fetches; a segment naming a room that is not its floor's key
    // is redirected BY THE CLIENT (§ 4.4 row 3), because only the fetched layout knows which floor
    // holds the room. Like the lobby it carries no layout and no fleet data — both are fetched.
    // ⚠ `composeRefusal` is BOARD-TASK § 15.5's render-time answer — `ComposeCredential::refusal()`,
    // the same question the compose route asks — which an operator's page draws the compose block's
    // reason from. An observer's page carries no block, so the value is unused there.
    Route::get('/floor/{floor}', fn (string $floor) => view('floor', [
        'floor' => $floor, 'seat' => null, 'composeRefusal' => ComposeCredential::refusal(),
    ]))->name('floor');

    // `/building` — the address of the retired 3-D building view (card#13033): a bookmark of it lands on the lobby,
    // which is the whole building's page (`docs/design/FLOOR.md` § 4.4).
    Route::get('/building', fn () => redirect()->route('dashboard'));

    // § 4.4's `/floor/{floor}/3d` and `/floor/{floor}/3d/{seat_id}` — THE FLOOR IN 3-D (card#13033 stage 2 slice 4;
    // `docs/design/plan-13033-stage2-3d-floor.md` § 3.8, B2): the same page over the 3-D renderer, the segments handed
    // over as data as the 2-D page's are. ⛔ REGISTERED BEFORE THE SEAT ROUTE, which is unconstrained, so registration
    // order alone sends `/floor/x/3d` here rather than to a drill-down on a seat named `3d` — and no seat can be named
    // `3d`: `App\Fleet\SeatTokens::issue()` refuses the id where seats are minted.
    Route::get('/floor/{floor}/3d', fn (string $floor) => view('floor3d', [
        'floor' => $floor, 'seat' => null, 'composeRefusal' => ComposeCredential::refusal(),
    ]))->name('floor3d.view');
    Route::get('/floor/{floor}/3d/{seat}', fn (string $floor, string $seat) => view('floor3d', [
        'floor' => $floor, 'seat' => $seat, 'composeRefusal' => ComposeCredential::refusal(),
    ]))->name('floor3d.seat');

    // § 4.4's `/floor/{floor}/{seat_id}` — the drill-down open (Appendix B row 10). The SAME page: "the
    // drill-down is a panel over the floor rather than a route of its own, because closing it must not
    // cost a reconnect" (§ 4), so the seat segment is handed over as data exactly as the floor's is,
    // and the client resolves it against the floor's own desks once it holds them.
    Route::get('/floor/{floor}/{seat}', fn (string $floor, string $seat) => view('floor', [
        'floor' => $floor, 'seat' => $seat, 'composeRefusal' => ComposeCredential::refusal(),
    ]))->name('floor.seat');

    // ⛔ THE DESK COMPOSE BOX — `docs/design/BOARD-TASK.md § 15.4`, card#9417: the floor's ONE write,
    // a comment on the card the seat is joined to. Here and not in `routes/fleet.php`: the read plane
    // admits an `mzr_` machine token, which carries no account and so can never be an operator, and
    // D2 § 8.2's REST surface is `GET`-only by contract. In `web`, so the group's CSRF check applies.
    // `can:operate` refuses an observer `403`; `throttle:compose` is per account
    // (`App\Providers\AppServiceProvider`). The segment is D1 § 3.1's seat slug, so a malformed one is
    // the router's `404` and reaches no gate and no store. A seat is addressed by its `seat_id` alone
    // since card#13117 (plan-13117-seat-identity.md § 3.3) — browser-only, so no window was kept.
    Route::post('/desk/{seat_id}/compose', [DeskComposeController::class, 'store'])
        ->where('seat_id', Slug::SEAT_ID)
        ->middleware(['can:operate', 'throttle:compose'])
        ->name('desk.compose');

    // THE ASSET ROUTE — `docs/design/FLOOR.md` Appendix B row 14: the one HTTP surface for the art,
    // inside the floor's own gate because the art is the floor's. A prefix no other route claims,
    // and deliberately not under `/floor/`, where `/floor/{floor}` would read `art` as a floor key.
    // ⛔ `{path}` ADMITS `/` — Laravel's parameter matches none without a `where()`, and the
    // tileset's images sit in subdirectories — and nothing wider than this character class:
    // containment is `App\Floor\FloorAssets::served()`'s, never the pattern's.
    Route::get('/art/floor/{path}', [ArtController::class, 'floor'])
        ->where('path', '[A-Za-z0-9._/-]+')
        ->name('art.floor');
    Route::get('/art/characters/{path}', [ArtController::class, 'characters'])
        ->where('path', '[A-Za-z0-9._/-]+')
        ->name('art.characters');

    // ⭐ THE SESSION KEEPALIVE — card#12434, operator ruling 2026-10-26: "As long as the browser is
    // connected, the login should not time out." `wire/fleet-client.js` asks for it while its stream is
    // connected, at the interval it derives from the lifetime the layout hands the page. It does nothing
    // itself: the session middleware every route in this group runs is what saves the session row
    // (`last_activity`) and re-issues the cookie with a fresh `Expires`. Both halves are needed, because
    // the cookie expires on its own clock (`expire_on_close` is false). A long-lived stream response
    // does neither after connect (`docs/design/FLEET-STATE.md § 9`).
    // Here and not in `routes/fleet.php`: it reads nothing from the fleet, and an `mzr_` token has no
    // session to keep. The `api/` prefix is what makes a guest a `401` and not a login redirect
    // (`bootstrap/app.php`), and that `401` is the F6 signal the client already acts on.
    Route::get('/api/session/keepalive', fn () => response()->noContent())->name('session.keepalive');
});

/*
 * THE ADMIN CONSOLE (card#9070) — mounted here, inside GATE 1's stack, because it is a browser
 * page like the dashboard and earns the same two middleware for the same reason, plus a third:
 * `can:operate` (card#9415), which refuses an observer `403`. Its own routes, and the whole
 * argument for its authorization model — including the extra `password.confirm` on the agent
 * tokens module (card#12331) — are in `routes/admin.php`.
 *
 * The prefix and the name prefix are stated HERE rather than inside that file so that every URL
 * and every route name the console owns is decided in one line, beside the middleware that
 * guards them.
 */
Route::middleware(['auth', 'mfa', 'can:operate'])
    ->prefix('admin')
    ->name('admin.')
    ->group(base_path('routes/admin.php'));
