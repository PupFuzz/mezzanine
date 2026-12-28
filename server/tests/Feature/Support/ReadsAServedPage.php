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

    /**
     * The ids `floor/health-paint.js` writes under the prefix a page's script hands it, read out of that module.
     *
     * @return list<string>
     */
    private function healthIds(string $js, string $page, string $prefix): array
    {
        $this->assertStringContainsString("healthPaint(document, '{$page}', '{$prefix}')", $js);
        $this->assertSame(1, preg_match('/ = \[([^\]]+)\]\.map\(el\);/', (string) file_get_contents($this->jsRoot().'/floor/health-paint.js'), $named),
            'the health painter names no element — the parse has stopped reading floor/health-paint.js');
        preg_match_all("/'([a-z-]+)'/", $named[1], $m);

        return array_map(static fn (string $id): string => "{$prefix}-{$id}", $m[1]);
    }
}
