<?php

namespace Tests\Feature\Floor;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * **The browser tab's title counts the agents that need a person, while the page's picture is current, and the header lists
 * the same agents** — `docs/design/FLOOR.md § 4.4`: `wire/needs-person.js`, `floor/attention.js` and
 * `floor/status-strip.js`'s `picture()`, driven through `needs-person-probe.mjs`, and both floor routes' own wiring,
 * started by `StartsTheFloorPage`.
 *
 * Each control plants one defect in a copy of the shipped modules and names a case it breaks. The lobby page's
 * title is read by `Tests\Feature\Lobby\TheLobbyStartsBeforeItsRoomIsDrawnTest`.
 */
class TheTabTitleCountsWhoNeedsAPersonTest extends TestCase
{
    use PlantsBreakTheirOwnCase;
    use RefreshDatabase;
    use StartsTheFloorPage;

    private const PROBE = __DIR__.'/needs-person-probe.mjs';

    /** The server's time of the last full read in every `pictures` case that has one. */
    private const READ_MS = 1_787_000_000_000;

    /** @var array<string, int> */
    private const COUNTS = ['asking and stuck' => 2, 'stale over a blocked activity' => 0, 'asking, read failed' => 0, 'neither' => 0];

    /** @var array<string, string> */
    private const TITLES = [
        'live' => '(2) Mezzanine',
        'live, nobody' => 'Mezzanine',
        'polling' => '(2) The Greenhouse · Mezzanine',
        'polling, nobody' => 'Mezzanine',
        'connecting' => '(connecting) Mezzanine',
        'not current' => '(not current) Mezzanine',
    ];

    /** @var array<string, string> */
    private const PICTURES = [
        'nothing received' => 'connecting',
        'the stream spoke, no read yet' => 'connecting',
        'no read, silent' => 'not_current',
        'no read, stream down' => 'not_current',
        'live, first read refused' => 'not_current',
        'live' => 'live',
        'live, a read refused' => 'not_current',
        'live, store unreadable' => 'not_current',
        'reload required' => 'not_current',
        'signed out' => 'not_current',
        'down, read 5 s old' => 'polling',
        'down, read just under 45 s old' => 'polling',
        'down, read 45 s old' => 'not_current',
        'down, read 60 s old' => 'not_current',
        'down, read 60 s old, message 5 s old' => 'polling',
        'down, no server time' => 'not_current',
    ];

    private const PM = ['aimla-pm — The Burrow', '/floor/the-burrow/aimla-pm'];

    private const REVIEW = ['aimla-review — The Burrow', '/floor/the-burrow/aimla-review'];

    /** What the header holds after each of `writes()`, and how many of the list's items stood before it. */
    private const HEADERS = [
        'two of them' => ['hidden' => false, 'pill' => '2 need you', 'count' => 2, 'list' => [self::PM, self::REVIEW], 'kept' => 0],
        'the same, again' => ['hidden' => false, 'pill' => '2 need you', 'count' => 2, 'list' => [self::PM, self::REVIEW], 'kept' => 2],
        'one of them, its floor unknown' => ['hidden' => false, 'pill' => '1 needs you', 'count' => 1, 'list' => [['aimla-review', null]], 'kept' => 1],
        'not current' => ['hidden' => true, 'pill' => '', 'count' => 0, 'list' => [], 'kept' => 0],
    ];

    /** @var array<string, list<array{text: string, floor: string|null, href: string|null}>> */
    private const PLACES = [
        'on a floor' => [['text' => self::PM[0], 'floor' => 'The Burrow', 'href' => self::PM[1]]],
        'no layout' => [['text' => 'aimla-pm', 'floor' => null, 'href' => null]],
    ];

    public function test_the_count_the_title_and_the_picture(): void
    {
        $this->assertSame([], $this->defects());
    }

    /** @return array<string, array{list<string>, string}> */
    public static function plants(): array
    {
        $module = '../wire/needs-person.js';

        return [
            'keyed on activity_state' => [
                [$module, "seat.render_state === 'blocked'", "seat.activity_state === 'blocked'"], 'counts: stale over a blocked activity'],
            'an unconfirmed seat counted' => [
                [$module, 'confirmed === true && ', ''], 'counts: asking, read failed'],
            'every write assigned' => [
                [$module, 'if (title !== written.title) {', 'if (true) {'], 'assigned'],
            'the list built again on every write' => [
                [$module, 'const held = [...list.children];', 'list.replaceChildren(); const held = [];'], 'headers: one of them, its floor unknown'],
            'the header counting a floor that is not current' => [
                [$module, 'countShown(picture) ? entries : []', 'entries'], 'headers: not current'],
            'the figure a narrow window shows left off the pill' => [
                [$module, 'pill.dataset.count = shown.length;', ''], 'headers: two of them'],
            'a floor nobody can name linked' => [
                [$module, 'if (href === null) {', 'if (false) {'], 'headers: one of them, its floor unknown'],
            'the floor left off an entry' => [
                ['attention.js', 'floor: floor.name, ', ''], 'places: on a floor'],
            'the bound moved up' => [
                ['status-strip.js', '< SILENCE_MS ?', '<= SILENCE_MS ?'], 'pictures: down, read 45 s old'],
            'live read off feedStatus() alone' => [
                self::liveReadOffTheFeedAlone(),
                'pictures: live, first read refused'],
            'connecting only until the stream speaks' => [
                ['status-strip.js', "!refused && feed.mode === 'normal'", "!refused && feedStatus(feed) === CONNECTING && feed.mode === 'normal'"],
                'pictures: the stream spoke, no read yet'],
        ];
    }

    /**
     * Every page that counts asks whether each agent could still be read: with that answer planted false, neither the title
     * nor the header counts anyone.
     */
    public function test_no_page_counts_an_agent_it_could_not_re_read(): void
    {
        $lost = $this->mutatedModules(['attention.js', '!client.readStatus(keyOf(seat)).missing', 'false']);
        $http = $this->snapshotHttp();

        foreach (['/floor/aimla', '/floor/aimla/3d'] as $path) {
            foreach ([[null, '(1) aimla · Mezzanine', '1 needs you'], [$lost, 'aimla · Mezzanine', '']] as [$dir, $title, $pill]) {
                $page = $this->startedPage($path, $http, dir: $dir);

                $this->assertSame([$title, $pill], [$page['title'], $page['attention']], $path);
            }
        }
    }

    /** Both floor routes write it: the floor's name, and the asking and the stuck seat of a floor read a moment ago. */
    public function test_both_floor_routes_write_the_title_over_the_floors_name(): void
    {
        $http = $this->snapshotHttp();
        $http['/api/fleet/snapshot']['installs'][0]['seats'][0]['render_state'] = 'stalled';
        $http['/api/building']['layout']['floors'][0]['name'] = 'The Greenhouse';

        foreach (['/floor/aimla', '/floor/aimla/3d'] as $path) {
            $this->assertSame('(2) The Greenhouse · Mezzanine', $this->startedPage($path, $http)['title'], $path);
        }
    }

    public function test_one_module_writes_the_title(): void
    {
        $this->assertSame(['wire/needs-person.js'], $this->titleWriters($this->jsRoot(), $this->jsFiles()));
    }

    public function test_red_a_second_title_writer_is_named(): void
    {
        $dir = $this->mutatedModules(['floor-page.js', '        lastFrame = frame;', "        lastFrame = frame;\n        document.title = 'Mezzanine';"]);

        $this->assertSame(['floor/floor-page.js'], $this->titleWriters(dirname($dir), [$dir.'/floor-page.js']));
    }

    /**
     * @param  list<string>  $files
     * @return list<string> each of `$files`, relative to `$root`, that assigns to a `.title`
     */
    private function titleWriters(string $root, array $files): array
    {
        return array_values(array_map(
            static fn (string $file): string => substr($file, strlen($root) + 1),
            array_filter($files, static fn (string $file): bool => preg_match('/\.title\s*=(?!=)/', (string) file_get_contents($file)) === 1),
        ));
    }

    /** @return array<string, string> the answers that are not the expected ones, by case */
    private function defects(?string $floorDir = null): array
    {
        $said = $this->probe([
            'counts' => $this->counts(),
            'titles' => [
                'live' => ['Mezzanine', 2, 'live'],
                'live, nobody' => ['Mezzanine', 0, 'live'],
                'polling' => ['The Greenhouse · Mezzanine', 2, 'polling'],
                'polling, nobody' => ['Mezzanine', 0, 'polling'],
                'connecting' => ['Mezzanine', 2, 'connecting'],
                'not current' => ['Mezzanine', 2, 'not_current'],
            ],
            'pictures' => $this->pictures(),
            'places' => $this->places(),
            'writes' => $this->writes(),
        ], ($floorDir ?? $this->moduleDir()).'/../wire', self::PROBE);

        $defects = [];

        $said['headers'] = array_combine(array_keys(self::HEADERS), $said['headers']);

        foreach (['counts' => self::COUNTS, 'titles' => self::TITLES, 'pictures' => self::PICTURES, 'places' => self::PLACES, 'headers' => self::HEADERS] as $group => $expected) {
            $this->assertSame(array_keys($expected), array_keys($said[$group]), "the probe answered other {$group} than the ones expected");

            foreach ($expected as $name => $answer) {
                if ($said[$group][$name] !== $answer) {
                    $defects["{$group}: {$name}"] = json_encode([$said[$group][$name], 'not', $answer], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                }
            }
        }

        if ($said['assigned'] !== ['(2) Mezzanine', '(1) Mezzanine', '(not current) Mezzanine']) {
            $defects['assigned'] = 'the title was assigned '.json_encode($said['assigned'], JSON_UNESCAPED_UNICODE);
        }

        return $defects;
    }

    /** @return array<string, array{seats: list<array<string, string>>, floors: list<array<string, mixed>>|null}> */
    private function places(): array
    {
        $seats = [['install_id' => 'aimla', 'seat_id' => 'aimla-pm']];

        return [
            'on a floor' => ['seats' => $seats, 'floors' => [
                ['floor' => 'attic', 'name' => 'Attic', 'rooms' => [['install_id' => 'sola']]],
                ['floor' => 'the-burrow', 'name' => 'The Burrow', 'rooms' => [['install_id' => 'kanban'], ['install_id' => 'aimla']]],
            ]],
            'no layout' => ['seats' => $seats, 'floors' => null],
        ];
    }

    /** @return list<array{string, string, list<array{text: string, href: string|null}>}> the header of each is `HEADERS`' */
    private function writes(): array
    {
        [$pm, $review] = array_map(static fn (array $entry): array => ['text' => $entry[0], 'href' => $entry[1]], [self::PM, self::REVIEW]);

        return [
            ['Mezzanine', 'live', [$pm, $review]],
            ['Mezzanine', 'live', [$pm, $review]],
            ['Mezzanine', 'live', [['text' => 'aimla-review', 'href' => null]]],
            ['Mezzanine', 'not_current', [$review]],
        ];
    }

    /** @return array<string, list<array{seat: array<string, string>, confirmed: bool}>> */
    private function counts(): array
    {
        $seat = static fn (string $render, string $activity, bool $confirmed = true): array => [
            'seat' => ['render_state' => $render, 'activity_state' => $activity], 'confirmed' => $confirmed];

        return [
            'asking and stuck' => [$seat('blocked', 'blocked'), $seat('stalled', 'stalled')],
            'stale over a blocked activity' => [$seat('stale', 'blocked')],
            'asking, read failed' => [$seat('blocked', 'blocked', false)],
            'neither' => [$seat('working', 'working'), $seat('idle', 'idle')],
        ];
    }

    /** @return array<string, array{feed: array<string, mixed>, last_read_ms: int|null, now_ms: int|null}> */
    private function pictures(): array
    {
        $message = static fn (int $ms): array => ['server_time' => gmdate('Y-m-d\TH:i:s', intdiv($ms, 1000)).'.000Z'];
        $case = static fn (array $feed, ?int $readMs, ?int $nowMs): array => [
            'feed' => $feed + [
                'mode' => 'normal', 'down_cause' => null, 'silent' => false, 'connected' => true, 'last_message' => null,
                'store' => null, 'refusal' => null, 'signed_out' => null, 'reload_required' => false, 'applied' => true,
            ],
            'last_read_ms' => $readMs,
            'now_ms' => $nowMs,
        ];
        $spoke = ['last_message' => $message(self::READ_MS)];
        $unread = ['applied' => false];
        $down = ['mode' => 'down', 'down_cause' => 'silent', 'silent' => true, 'connected' => false];
        $refusal = ['refusal' => ['status' => 500, 'error' => null]];
        $read = self::READ_MS;
        $soon = $read + 5_000;

        return [
            'nothing received' => $case($unread, null, null),
            'the stream spoke, no read yet' => $case($unread + $spoke, null, $soon),
            'no read, silent' => $case($unread + ['silent' => true], null, null),
            'no read, stream down' => $case($unread + $down, null, null),
            'live, first read refused' => $case($unread + $spoke + $refusal, null, $soon),
            'live' => $case($spoke, $read, $soon),
            'live, a read refused' => $case($spoke + $refusal, $read, $soon),
            'live, store unreadable' => $case($spoke + ['store' => $message($read)], $read, $soon),
            'reload required' => $case($spoke + ['mode' => 'reload-required', 'reload_required' => true], $read, $soon),
            'signed out' => $case($spoke + ['signed_out' => ['since' => $message($read)['server_time']]], $read, $soon),
            'down, read 5 s old' => $case($down, $read, $soon),
            'down, read just under 45 s old' => $case($down, $read, $read + 44_999),
            'down, read 45 s old' => $case($down, $read, $read + 45_000),
            'down, read 60 s old' => $case($down, $read, $read + 60_000),
            'down, read 60 s old, message 5 s old' => $case($down + ['last_message' => $message($read + 55_000)], $read, $read + 60_000),
            'down, no server time' => $case($down, $read, null),
        ];
    }
}
