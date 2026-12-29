<?php

namespace Tests\Feature\Floor;

use App\Models\User;
use Tests\Feature\Support\DrivesAShippedClientModule;

/**
 * A floor page as its route serves it, with its own wiring (`floor/floor-page.js`) started over it by
 * `floor-art-loss-probe.mjs`. The using class refreshes the database: the page is served to a signed-in user.
 */
trait StartsTheFloorPage
{
    use DrivesAShippedClientModule;

    protected function moduleDir(): string
    {
        return $this->jsRoot().'/floor';
    }

    protected function probeScript(): string
    {
        return __DIR__.'/floor-art-loss-probe.mjs';
    }

    /**
     * The four-seat snapshot fixture's first answer on each path the page fetches.
     *
     * @return array<string, array<string, mixed>>
     */
    private function snapshotHttp(): array
    {
        $run = json_decode((string) file_get_contents(__DIR__.'/fixtures/fx-snapshot-4.json'), true)['runs']['slots'];

        return array_map(static fn (array $responses): array => $responses[0]['body'], $run['http']);
    }

    /**
     * @param  array<string, array<string, mixed>>  $http  the body each path answers with; a path not named answers 404
     * @param  string|null  $refuse  an `/art/…` path whose requests are refused, `$times` of them or every one
     * @param  array<string, string>  $root  `#floor`'s data attributes set by the page's own script before the wiring starts
     * @param  bool  $ride  whether the page was entered by a ride
     * @param  bool  $wall  whether the page is a wall screen (§ 4.4)
     * @return array{desks: int|null, asked: list<string>, listed: list<string>, overflow: list<string>, statement: string, notices: list<string>, title: string, attention: string, alert_seen: string|null, roster: list<string>, roster_count: string, name: string, nav: string, health: array<string, mixed>, ride: array{at_reveal: string|null, after: string|null}}
     */
    private function startedPage(string $path, array $http, ?string $refuse = null, ?int $times = null, ?string $dir = null, array $root = [], bool $ride = false, bool $wall = false): array
    {
        $html = $this->page($path);
        $this->assertGreaterThan(0, preg_match_all('/\sid="([^"]+)"/', $html, $ids));

        return $this->probe([
            'ids' => $ids[1],
            'root' => $root + $this->rootData($html),
            'route' => str_ends_with($path, '/3d') ? '3d' : '2d',
            'http' => $http,
            'refuse' => $refuse,
            'times' => $times,
            'ride' => $ride,
            'wall' => $wall,
        ], $dir);
    }

    private function page(string $path): string
    {
        return $this->actingAs(User::factory()->twoFactorConfirmed()->create())->get($path)->assertOk()->getContent() ?: '';
    }

    /**
     * `#floor`'s data attributes, under the names the browser's `dataset` gives them.
     *
     * @return array<string, string>
     */
    private function rootData(string $html): array
    {
        $this->assertSame(1, preg_match('/<section id="floor"[^>]*>/', $html, $tag), 'the page serves no #floor');
        preg_match_all('/\sdata-([a-z-]+)="([^"]*)"/', $tag[0], $m, PREG_SET_ORDER);

        $data = [];

        foreach ($m as [, $name, $value]) {
            $data[lcfirst(str_replace('-', '', ucwords($name, '-')))] = html_entity_decode($value);
        }

        return $data;
    }
}
