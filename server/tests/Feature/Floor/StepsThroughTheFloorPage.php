<?php

namespace Tests\Feature\Floor;

/**
 * A served floor page walked through named steps by `panel-keyboard-probe.mjs`, over the four-seat snapshot fixture. The
 * using class refreshes the database: the page is served to a signed-in user.
 */
trait StepsThroughTheFloorPage
{
    use StartsTheFloorPage;

    private const SEAT = 'aimla-pm';

    private const DETAIL = '/api/fleet/seats/'.self::SEAT;

    private const TIMELINE = self::DETAIL.'/timeline?limit=50';

    private const OTHER = 'aimla-impl-1';

    private const ARRIVAL = 'aimla-arrival';

    protected function probeScript(): string
    {
        return __DIR__.'/panel-keyboard-probe.mjs';
    }

    /**
     * @param  array<string, array<string, mixed>|null>  $answers  what an API path answers in place of the usual; `null`, a 404
     * @return list<array{step: string, focus: string, open: bool, text: string|null, unsendable: bool, rows: list<array{string, string, list<string>}>, scrolled: bool, moves: list<mixed>, dock: string, peek: string|null, tags: string|null, activity: list<string>, older: bool, details: string|null, pictures: array<string, string|null>, said: list<list<string>>, helpers: list<string>, flags: list<array{string, array<string, string>}>, selected: bool|null}>
     */
    private function steps(array $steps, string $path = '/floor/aimla', ?string $dir = null, array $answers = []): array
    {
        $html = $this->page($path);
        $this->assertGreaterThan(0, preg_match_all('/\sid="([^"]+)"/', $html, $ids));

        $http = $this->snapshotHttp();
        $snapshot = $http['/api/fleet/snapshot'];
        $timeline = self::TIMELINE;

        return $this->probe([
            'ids' => $ids[1],
            'root' => $this->rootData($html),
            'http' => array_filter($answers + [
                $timeline => ['events' => [], 'next_before' => 'page-2'],
                "{$timeline}&before=page-2" => ['events' => [], 'next_before' => null],
                '/api/fleet/seats/'.self::ARRIVAL => ['seat_id' => self::ARRIVAL, 'server_time' => $snapshot['server_time']] + $snapshot['installs'][0]['seats'][0],
            ] + $http),
            'route' => str_contains($path, '/3d') ? '3d' : '2d',
            'seat' => self::SEAT,
            'other' => self::OTHER,
            'steps' => $steps,
        ], $dir);
    }
}
