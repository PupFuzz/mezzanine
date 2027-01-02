<?php

namespace App\Http\Controllers\Auth;

use App\Auth\RememberedBrowser;
use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\View\View;

/**
 * The screen that displays the recovery codes `resources/views/auth/two-factor-challenge.blade.php`
 * accepts, and the account's remembered browsers.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⚠ THE CODES CAN BE SHOWN AGAIN, AND HIDING THEM WOULD NOT MAKE THEM UNREADABLE. Fortify stores them
 * ENCRYPTED, reversibly, with `APP_KEY` — `Laravel\Fortify\TwoFactorAuthenticatable::recoveryCodes()`
 * decrypts and returns them — and registers `GET /user/two-factor-recovery-codes`
 * (`RecoveryCodeController::index`, route name `two-factor.recovery-codes`), which returns them as
 * JSON behind `auth` + `password.confirm`. That route is part of
 * `Features::twoFactorAuthentication()` and cannot be removed without the whole feature. A "shown
 * once" screen would leave it as the only way to read the codes and claim a property that is false.
 * So they are shown here, behind the vendor route's gate PLUS `mfa`, and the page states the honest
 * property: anyone with the account's password and a session can read them, and a regeneration is
 * what invalidates a leaked set.
 *
 * ⛔ `password.confirm` IS THE GATE THAT MATTERS AND IS NOT DECORATION. A stolen session cookie
 * alone must not read the codes: without it, an attacker who has a session but not the password
 * could copy eight standing bypasses of the second factor and keep them after the session is
 * revoked. With it, a session with no password confirmation inside `auth.password_timeout`
 * (`config/auth.php`) must enter the password before the codes are shown; a stolen cookie for a
 * session that confirmed inside that window still reads them. Outside that window the attacker
 * needs the password — at which point they can re-enrol anyway, so the codes add nothing to what
 * they already hold.
 */
class TwoFactorRecoveryCodeController extends Controller
{
    public function show(Request $request): View
    {
        $user = $request->user();

        return view('auth.two-factor-recovery-codes', [
            // `recoveryCodes()` decrypts; an account mid-enrolment that has a secret has codes too
            // (`EnableTwoFactorAuthentication` writes both in one `forceFill`), so the only state
            // with nothing to show is one that never enrolled — and `mfa` on this route has
            // already refused that.
            'codes' => $user->recoveryCodes(),
            // The page's "Remembered browsers" section.
            'browsers' => RememberedBrowser::listFor($request, $user),
        ]);
    }
}
