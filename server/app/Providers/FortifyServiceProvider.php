<?php

namespace App\Providers;

use App\Auth\ConfirmTwoFactorAuthentication;
use App\Auth\RedirectIfTwoFactorAuthenticatable;
use App\Auth\TwoFactorReset;
use App\Http\Responses\RecoveryCodesGeneratedResponse;
use App\Http\Responses\TwoFactorConfirmedResponse;
use App\Http\Responses\TwoFactorLoginResponse;
use App\Support\SubmittedText;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;
use Laravel\Fortify\Actions\ConfirmTwoFactorAuthentication as FortifyConfirmTwoFactorAuthentication;
use Laravel\Fortify\Contracts\RecoveryCodesGeneratedResponse as RecoveryCodesGeneratedResponseContract;
use Laravel\Fortify\Contracts\TwoFactorConfirmedResponse as TwoFactorConfirmedResponseContract;
use Laravel\Fortify\Contracts\TwoFactorLoginResponse as TwoFactorLoginResponseContract;
use Laravel\Fortify\Fortify;

/**
 * Fortify is headless: it registers the routes and owns the credential logic, and the
 * application supplies every view and every rate limiter. Only the bindings that a feature
 * enabled in config/fortify.php actually reaches are made here — a binding for a disabled
 * feature is wiring to a route that is never registered.
 */
class FortifyServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        /*
         * Card#9077. Fortify's own service provider binds this contract as a SINGLETON in its
         * `register()`, and package providers register before application ones, so rebinding here
         * replaces it before anything resolves it. What changes is the browser landing only — see
         * `App\Http\Responses\RecoveryCodesGeneratedResponse` for why the regeneration route stays
         * Fortify's rather than being copied into this application.
         */
        $this->app->singleton(RecoveryCodesGeneratedResponseContract::class, RecoveryCodesGeneratedResponse::class);

        /*
         * Card#9445, the same mechanism: where a browser lands once its enrolment code is accepted.
         * See `App\Http\Responses\TwoFactorConfirmedResponse`.
         */
        $this->app->singleton(TwoFactorConfirmedResponseContract::class, TwoFactorConfirmedResponse::class);

        /*
         * Card#12179, the same mechanism: an accepted challenge with "Remember this browser for 30
         * days" ticked also sets the remembered-browser cookie. See `App\Http\Responses\TwoFactorLoginResponse`.
         */
        $this->app->singleton(TwoFactorLoginResponseContract::class, TwoFactorLoginResponse::class);

        // Fortify's confirm controller resolves this action by its class name, so the binding is what it runs.
        $this->app->bind(FortifyConfirmTwoFactorAuthentication::class, ConfirmTwoFactorAuthentication::class);
    }

    public function boot(): void
    {
        // Card#12179: Fortify's own stage, with one decision changed — a browser remembered for the
        // account continues past the challenge. `App\Auth\RedirectIfTwoFactorAuthenticatable` owns it.
        Fortify::redirectUserForTwoFactorAuthenticationUsing(RedirectIfTwoFactorAuthenticatable::class);

        Fortify::loginView(fn () => view('auth.login'));
        Fortify::twoFactorChallengeView(fn () => view('auth.two-factor-challenge'));
        Fortify::confirmPasswordView(fn () => view('auth.confirm-password'));

        /*
         * TWO LIMITS, BOTH APPLIED, and the second is the one that holds.
         *
         *   · PER ADDRESS AND SOURCE, 5 a minute — keyed on the submitted TEXT. It cannot bound
         *     guessing on its own: the `users.email` collation (`utf8mb4_unicode_ci`) matches an
         *     address carrying an ignorable character (a zero-width space, a combining mark) to the
         *     real account, and no text normalisation folds every such spelling into one key, so
         *     each spelling starts a fresh bucket.
         *   · PER SOURCE, 20 a minute — keyed on the IP alone, so no spelling of any address
         *     escapes it. It is also what throttles one source probing many different addresses.
         *
         * ⛔ NEITHER KEY LOOKS THE ACCOUNT UP, which is what keeps the limiter from being an
         * enumeration oracle: an address with no account consumes the same budget and earns the
         * same 429 as one with an account. Keying on a found account (Fortify 1.45's `user:<id>`)
         * would make "did I get throttled" answer "does this account exist".
         *
         * ⚠ The per-source limit inherits `docs/PLAN.md § 5`'s `TrustProxies` obligation: behind an
         * untrusted reverse proxy every request shares the proxy's address, and so one 20-a-minute
         * budget for every sign-in on the host.
         */
        RateLimiter::for('login', function (Request $request) {
            $throttleKey = Str::transliterate(Str::lower(SubmittedText::of($request->input(Fortify::username()))).'|'.$request->ip());

            return [
                Limit::perMinute(5)->by($throttleKey),
                Limit::perMinute(20)->by('ip:'.$request->ip()),
            ];
        });

        // Keyed on the pending login id rather than the IP: the challenge is the step an
        // attacker with a stolen password brute-forces, and it is a six-digit space.
        RateLimiter::for('two-factor', function (Request $request) {
            return Limit::perMinute(5)->by($request->session()->get('login.id'));
        });

        /*
         * Card#9471 · THE MOVE-TO-A-NEW-AUTHENTICATOR CONFIRM. `two-factor` above cannot serve it: it
         * keys on the PENDING login id, which a signed-in session does not carry, so every account
         * would share one bucket. This keys on the signed-in account (`auth` runs before it) with the
         * challenge's budget. `App\Http\Controllers\Auth\TwoFactorMoveController` states what it is
         * for, which is not stopping a guessed code.
         */
        RateLimiter::for('two-factor-move', function (Request $request) {
            return Limit::perMinute(5)->by('two-factor-move:user:'.$request->user()->getAuthIdentifier());
        });

        /*
         * ⛔ CARD#9077 · THE EMAILED RESET REQUEST — TWO LIMITS, BOTH APPLIED, because the endpoint
         * has two distinct abuses and one key cannot answer both.
         *
         *   · PER ADDRESS — an attacker who wants one person's mailbox flooded, or who wants a
         *     legitimate reset drowned in noise so the real code is missed, hits ONE address from
         *     many sources. 3/hour is generous for a person who has genuinely lost a device and is
         *     far below a useful flood. ⚠ This limit keys on the submitted TEXT, and the collation
         *     matches spellings it does not fold together (an ignorable combining mark passes the
         *     `email` rule), so it is the visible throttle for an ordinary repeat and NOT what
         *     bounds the mailbox: `App\Auth\TwoFactorReset::request()` caps the codes mailed per
         *     ACCOUNT, silently, with the same budget.
         *   · PER SOURCE — an attacker walking a list of addresses to find which ones exist, or
         *     simply making this application into a mail relay, hits MANY addresses from a few
         *     sources. The IP limit stands on its own rather than being part of a composite key,
         *     which is what throttles that — the same shape as `login`'s per-source limit.
         *
         * ⛔ THE ACCOUNT KEY IS THE SUBMITTED ADDRESS, NOT A FOUND ACCOUNT, and that is the whole
         * of why the limiter is not itself an enumeration oracle: an address with no account
         * consumes the same budget and earns the same 429 as one with an account. Keying on a
         * lookup would make "did I get throttled" answer "does this account exist".
         *
         * ⚠ THE SAME `CACHE_STORE` DEPENDENCY THE LOGIN PATH ALREADY HAS. These limits live in the
         * cache; `CACHE_STORE=array` makes them per-request and therefore decorative. `.env.example`
         * ships `database` and `docs/PLAN.md § 5` states the obligation — this route is now a second
         * thing that rests on it.
         *
         * ⚠ AND THE SAME `TrustProxies` DEPENDENCY: behind an untrusted reverse proxy every request
         * appears to come from the proxy, so the per-source limit becomes one shared bucket —
         * coarse, and failing safe, but not per-client. `docs/PLAN.md § 5` owns that setting.
         */
        RateLimiter::for('two-factor-reset', function (Request $request) {
            $address = Str::transliterate(Str::lower(trim(SubmittedText::of($request->input('email')))));

            return [
                Limit::perHour(TwoFactorReset::PER_ACCOUNT_PER_HOUR)->by('two-factor-reset:address:'.$address),
                Limit::perHour(10)->by('two-factor-reset:ip:'.$request->ip()),
            ];
        });

        /*
         * The CONSUME half. It carries no address — the code alone identifies the account — so
         * there is one key and it is the source. The limit is not what makes guessing hopeless
         * (100 bits of entropy is: see `App\Auth\TwoFactorReset`); it is what stops an endpoint
         * that does a database write per request from being a cheap way to load the store.
         */
        RateLimiter::for('two-factor-reset-confirm', function (Request $request) {
            return Limit::perHour(10)->by('two-factor-reset-confirm:ip:'.$request->ip());
        });
    }
}
