<?php

namespace App\Auth;

use Laravel\Fortify\Actions\ConfirmTwoFactorAuthentication as FortifyConfirmTwoFactorAuthentication;

/**
 * Fortify's enrolment confirm, which hands the submitted code to the one-time-password library as it came.
 * `code[]=x` comes as an array, and the library casts it to a string. A list is passed on as an empty code
 * instead, so the refusal is Fortify's own for a code that is not valid. Every other value passes unchanged,
 * a JSON client's number included, which the library accepts.
 */
final class ConfirmTwoFactorAuthentication extends FortifyConfirmTwoFactorAuthentication
{
    public function __invoke($user, $code)
    {
        parent::__invoke($user, is_array($code) ? '' : $code);
    }
}
