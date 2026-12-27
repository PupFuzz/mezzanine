<?php

namespace Tests\Support;

use App\Models\User;
use Database\Factories\UserFactory;
use Laravel\Fortify\Fortify;

/** What a signed-in browser does to its own account, through Fortify's own routes. */
trait DrivesTheAccountForms
{
    /**
     * Satisfy `password.confirm` the way a browser does — through Fortify's own route, not by
     * writing the session key this application does not own the name of.
     */
    private function confirmPassword(): void
    {
        $this->post(route('password.confirm.store'), ['password' => UserFactory::password()])
            ->assertSessionHasNoErrors();
    }

    private function signOut(): void
    {
        // Only when signed in: a guest's POST to `logout` is refused by `auth`, which stores the
        // previous URL as the intended one and so moves where the next sign-in lands.
        if ($this->isAuthenticated()) {
            $this->post(route('logout'));
        }

        $this->assertGuest();
    }

    private function secretOf(User $user): string
    {
        return Fortify::currentEncrypter()->decrypt($user->two_factor_secret);
    }
}
