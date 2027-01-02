<?php

namespace App\Http\Responses;

use App\Auth\RememberedBrowser;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Laravel\Fortify\Contracts\TwoFactorConfirmedResponse as FortifyContract;
use Symfony\Component\HttpFoundation\Response;

/**
 * Where a browser lands once its enrolment code is accepted: the dashboard — `config/fortify.php`'s
 * `home`, and the first page the enrolment page says becomes reachable — with a sentence saying
 * two-factor authentication is on. Fortify's own response goes `back()` to the enrolment page under a
 * status line reading the literal key `two-factor-authentication-confirmed`, which reads as a failed
 * enrolment.
 *
 * The enrolment view has its own confirmed state for a confirmed account that reaches it some other
 * way (the back button, a bookmark); this class decides only where the confirm POST lands.
 *
 * ⚠ THE JSON BRANCH IS PRESERVED EXACTLY, for the reason `RecoveryCodesGeneratedResponse` gives:
 * overriding a response contract changes it for every caller, and the vendor's shape for an API
 * client is kept.
 *
 * ⚠ TWO SIBLING STATUS KEYS STILL RENDER RAW. Fortify's enable and disable responses are not
 * overridden, and `layouts/app.blade.php` prints `session('status')` as-is, so "Generate a secret"
 * shows `two-factor-authentication-enabled` and "Start over" shows `two-factor-authentication-disabled`.
 * This class and `RecoveryCodesGeneratedResponse` are already two per-status copies: the next status
 * that needs a sentence gets ONE key→sentence map where the layout renders the status, never a third
 * class.
 */
final class TwoFactorConfirmedResponse implements FortifyContract
{
    /**
     * @param  Request  $request
     * @return Response
     */
    public function toResponse($request)
    {
        if ($request->wantsJson()) {
            return new JsonResponse('', 200);
        }

        return redirect()->route('dashboard')->with(
            'status',
            'Two-factor authentication is on. Each sign-in asks for a code from your authenticator app, except on a browser you choose to remember for '
                .RememberedBrowser::LIFETIME_DAYS.' days.'
        );
    }
}
