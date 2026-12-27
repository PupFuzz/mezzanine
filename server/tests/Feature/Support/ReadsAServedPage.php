<?php

namespace Tests\Feature\Support;

use App\Models\User;

/** The lobby page as a browser receives it, and the ids a page's own markup names. */
trait ReadsAServedPage
{
    /** The rendered page, as an MFA-satisfied session actually receives it. */
    private function lobbyPage(): string
    {
        return $this->actingAs(User::factory()->twoFactorConfirmed()->create())
            ->get('/dashboard')
            ->assertOk()
            ->getContent() ?: '';
    }

    /**
     * Ids that are legitimately not written into: the ones the page's own `aria-labelledby`
     * attributes point at, which are headings and are named by the markup itself.
     *
     * @param  list<string>  $addressed
     * @return list<string>
     */
    private function accountedFor(string $html, array $addressed): array
    {
        preg_match_all('/aria-labelledby="([^"]+)"/', $html, $m);

        $aria = [];

        foreach ($m[1] as $value) {
            foreach (preg_split('/\s+/', $value) ?: [] as $id) {
                $aria[] = $id;
            }
        }

        return array_values(array_unique(array_merge($addressed, $aria)));
    }
}
