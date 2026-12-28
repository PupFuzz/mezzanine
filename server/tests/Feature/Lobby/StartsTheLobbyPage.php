<?php

namespace Tests\Feature\Lobby;

use App\Models\User;

/**
 * The lobby page's own script started over the elements the rendered `/dashboard` declares (`lobby-page-probe.mjs`), for
 * every test that reads what the page then says.
 */
trait StartsTheLobbyPage
{
    use DrivesTheLobbyClient;

    private const PROBE = __DIR__.'/lobby-page-probe.mjs';

    /** A laptop's surface and a phone's, each as the room's style draws it (width by the room's aspect, under 80vh). */
    private const SURFACES = ['laptop' => ['width' => 1384, 'height' => 692], 'phone' => ['width' => 374, 'height' => 187]];

    /**
     * @param  array{width: int, height: int}  $surface
     * @param  array<string, array<string, mixed>|null>  $http  the body each path answers with; a read of any other stays pending
     * @param  array<string, mixed>  $more  the probe's other members
     * @return array<string, mixed>
     */
    private function start(array $surface, array $http = [], array $more = [], ?string $dir = null): array
    {
        return $this->probe($more + $this->pageElements() + ['surface' => $surface, 'http' => (object) $http], $dir, self::PROBE);
    }

    /**
     * Every id the rendered page declares — the stand-in document's elements — and the ones it ships `hidden`.
     *
     * @return array{ids: list<string>, hidden: list<string>}
     */
    private function pageElements(): array
    {
        $html = $this->servedLobby();

        preg_match_all('/<[a-z0-9]+\s[^>]*?\bid="([^"]+)"[^>]*>/i', $html, $m, PREG_SET_ORDER);

        $ids = [];
        $hidden = [];

        foreach ($m as [$tag, $id]) {
            $ids[] = $id;

            if (preg_match('/\shidden(?=[\s>\/=])/', $tag) === 1) {
                $hidden[] = $id;
            }
        }

        $this->assertContains('lobby-building', $ids, 'the rendered page declares no #lobby-building — the parse has stopped reading it');
        $this->assertContains('lobby-start-failure', $hidden, 'the page does not ship its start-failure statement hidden — the parse has stopped reading it');

        return ['ids' => array_values(array_unique($ids)), 'hidden' => array_values(array_unique($hidden))];
    }

    /**
     * `start()`'s members under which the page loses a seat: every re-read of it fails, after three deltas the page could
     * not apply.
     *
     * @param  array<string, mixed>  $snapshot
     * @return array<string, mixed>
     */
    private function losing(array $snapshot, int $place): array
    {
        $seat = $snapshot['installs'][0]['seats'][$place];
        $skipped = static fn (int $n): array => ['install_id' => $seat['install_id'], 'seat_id' => $seat['seat_id'], 'server_time' => $snapshot['server_time'],
            'at' => $snapshot['server_time'], 'state_version' => $seat['state_version'] + 3 * $n, 'changed' => [], 'patch' => (object) []];

        return ['refused' => ["/api/fleet/seats/{$seat['seat_id']}"], 'deltas' => array_map($skipped, [1, 2, 3])];
    }

    private function servedLobby(): string
    {
        return $this->actingAs(User::factory()->twoFactorConfirmed()->create())->get('/dashboard')->assertOk()->getContent() ?: '';
    }
}
