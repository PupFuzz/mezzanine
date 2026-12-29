<?php

namespace Tests\Feature\Floor;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * **A chime and a notification for each agent that starts to need a person, once, in a browser that turned them on** —
 * `docs/design/FLOOR.md § 5.8`: `wire/person-alert.js` driven through `person-alert-probe.mjs`, told what
 * `floor/attention.js` answers; its mount on the served pages; and both floor routes telling it, started by
 * `StartsTheFloorPage`. The lobby telling it is `Tests\Feature\Lobby\TheLobbyStartsBeforeItsRoomIsDrawnTest`'s.
 *
 * Each control plants one defect in a copy of the shipped modules and names a case it breaks. ⚠ The browser here is a
 * stand-in: that a real one sounds the notes and shows the notification is seen in a browser.
 */
class ThePersonAlertTest extends TestCase
{
    use PlantsBreakTheirOwnCase;
    use RefreshDatabase;
    use StartsTheFloorPage;

    private const PROBE = __DIR__.'/person-alert-probe.mjs';

    private const BRAMBLE = 'bramble needs you — The Attic';

    private const STUCK = 'bramble is stuck — The Attic';

    /** The tag of the probe's first wait of bramble, of its next one, and of fern's. */
    private const FIRST = 'bramble|2026-08-23T14:20:00.000Z';

    private const SECOND = 'bramble|2026-08-23T14:21:00.000Z';

    private const FERN = 'fern|2026-08-23T14:20:00.000Z';

    private const UNABLE = 'This browser cannot show notifications from a page.';

    /** @var array<string, mixed> each case's answer; `[<chimes, by tab>], [<notifications>]` where it says no more */
    private const CASES = [
        'off until it is turned on' => [[[false, false], 'Alerts are off.', 0, [0], []], [[true, true], 'Alerts are on.', 1, [0], []]],
        'a seat starts waiting while the bell is off' => [[0], []],
        'the first look' => [[0], []],
        'a seat starts waiting' => [[1], [self::BRAMBLE], [self::FIRST]],
        'a seat gets stuck' => [[1], [self::STUCK]],
        'a seat starts waiting while the page is cut off' => [[2], ['fern needs you — The Attic', self::BRAMBLE]],
        'a page that is not current' => [[0], []],
        'a seat starts waiting while the page polls' => [[1], [self::BRAMBLE]],
        'no layout held' => [[1], ['bramble needs you', 'fern is stuck']],
        'reloaded over the same wait' => [[1, 0], [self::BRAMBLE]],
        'a seat starts waiting while the page reloads' => [[0, 1], [self::BRAMBLE]],
        'the same seat waits again' => [[2], [self::BRAMBLE, self::BRAMBLE], [self::SECOND]],
        'the same seat is stuck again' => [[2], [self::STUCK, self::STUCK]],
        'something moves on a stuck seat' => [[1], [self::STUCK]],
        'the same seat is stuck again while the page is cut off' => [[2], [self::STUCK, self::STUCK]],
        'the same seat waits again after a page change' => [self::BRAMBLE, self::BRAMBLE],
        'the same seat is stuck again after a page change' => [self::STUCK, self::STUCK],
        'two tabs, and one wait straight after another' => [self::BRAMBLE, self::BRAMBLE],
        'two tabs, and something moves on a stuck seat between them' => [self::STUCK],
        'a wait ends' => [[self::FIRST, self::FERN], [self::FIRST, self::FERN], [self::FERN], []],
        'a seat the page could not re-read' => [[0], []],
        'ten seats at once' => [[1], 10, 10],
        'one chime in ten seconds' => [1, 1, 2, 3],
        'two tabs, one suspended' => [0, 1, 1],
        'two tabs that both can sound' => [1, 2],
        'a browser with no Web Locks' => [[1], [self::BRAMBLE]],
        'the bell turned off in another tab' => [[false, false], [0, 0], []],
        'a page that cannot make a notification' => [[1], [], self::UNABLE],
        'a browser with no notifications' => [[1], [], self::UNABLE],
        'permission refused' => ['Notifications are blocked in this browser.', 'Alerts are on. Notifications are blocked in this browser.'],
        'permission not answered' => 'This browser has not allowed notifications yet: turn them off and on to be asked again.',
        'sound held until a click' => ['Sound is off until you click this page.', ''],
        'a browser that keeps no settings' => [[1], [self::BRAMBLE], [true, true], 'This browser keeps no settings, so these last until you leave the page.'],
        'a notification activated' => [[1, ['/floor/attic/bramble'], true], [2, ['/floor/attic/bramble']]],
    ];

    /** The mount as the partial the three live views include writes it. */
    private const MOUNT = '<div data-person-alert></div>';

    public function test_the_alert_rings_and_shows_what_each_case_says(): void
    {
        $this->assertSame([], $this->defects());
    }

    /** @return array<string, array{list<string>, string}> */
    public static function plants(): array
    {
        $alert = '../wire/person-alert.js';
        $plant = static fn (string $anchor, string $replacement, string $case): array => [[$alert, $anchor, $replacement], $case];

        return [
            'on before anyone asked for it' => $plant('return { chime: false, notify: false };', 'return { chime: true, notify: true };', 'off until it is turned on'),
            'permission asked for as the page loads' => $plant("    apply();\n\n    return {", "    notifications?.requestPermission();\n    apply();\n\n    return {", 'off until it is turned on'),
            'who the tab saw kept only while the bell is on' => $plant('if (JSON.stringify(set) !== before) {', 'if ((on.chime || on.notify) && JSON.stringify(set) !== before) {', 'a seat starts waiting while the bell is off'),
            'the first look ringing' => $plant('before === null ? [] :', 'before === null ? set :', 'the first look'),
            'what was seen never stored' => $plant('seen.write(JSON.stringify(set));', '', 'a seat starts waiting'),
            'rung again on every paint' => $plant('!seen.includes(member)', 'true', 'a seat starts waiting'),
            'a stuck agent said to be asking' => $plant("isAsking(seat) ? 'needs you' : 'is stuck'", "'needs you'", 'a seat gets stuck'),
            'only what a delta brings ringing: the first picture after a gap taken as a first look' => $plant(
                "if (!countShown(attention.picture)) {\n", "if (!countShown(attention.picture)) {\n                session().setItem(SEEN, null);\n", 'a seat starts waiting while the page is cut off'),
            'a page that is not current ringing' => $plant('if (!countShown(attention.picture)) {', 'if (false) {', 'a page that is not current'),
            'only a live stream ringing' => $plant('if (!countShown(attention.picture)) {', "if (attention.picture !== 'live') {", 'a seat starts waiting while the page polls'),
            'a floor nobody can name named' => $plant('return floorName === null ? said :', 'return', 'no layout held'),
            'what was seen lost with the page' => $plant('kept(session, SEEN)', 'kept(() => undefined, SEEN)', 'a seat starts waiting while the page reloads'),
            'every wait of a seat one wait' => $plant('isAsking(seat) ? seat.blocked_since', "isAsking(seat) ? 'asking'", 'the same seat waits again'),
            'a notification left up when its wait is over' => $plant('                shown.close();
                made.delete(member);', '', 'a wait ends'),
            'the last notification still up as the next is made' => $plant('            takeDown(set);', '            if (fresh.length === 0) { takeDown(set); }', 'the same seat waits again'),
            'a notification taken down only while they are on' => $plant('            takeDown(set);', '            if (on.notify) { takeDown(set); }', 'a wait ends'),
            'an agent the page lost rung for' => [['../wire/needs-person.js', 'confirmed === true && ', ''], 'a seat the page could not re-read'],
            'a chime for each agent' => $plant('> CHIME_INTERVAL_MS) {', '>= 0) {', 'one chime in ten seconds'),
            'a clock set back holding the chime' => $plant('Math.abs(clock.now() - Number(chimed.read()))', 'clock.now() - Number(chimed.read())', 'one chime in ten seconds'),
            'one notification for all of them' => $plant('{ tag: member }', "{ tag: 'mezzanine' }", 'ten seats at once'),
            'one tag for every wait of a seat' => $plant('{ tag: member }', '{ tag: keyOf(seat) }', 'the same seat waits again after a page change'),
            'one tag for every wait of a seat, in two tabs' => $plant('{ tag: member }', '{ tag: keyOf(seat) }', 'two tabs, and one wait straight after another'),
            'every stall of a seat one stall' => $plant('seat.blocked_since : seat.stalled_since', "seat.blocked_since : 'stuck'", 'the same seat is stuck again while the page is cut off'),
            'a stuck seat rung for whenever something moves on it' => $plant('seat.blocked_since : seat.stalled_since', 'seat.blocked_since : seat.activity.last_received_at', 'something moves on a stuck seat'),
            'a stall another tab has shown shown again' => $plant('seat.blocked_since : seat.stalled_since', 'seat.blocked_since : seat.activity.last_received_at', 'two tabs, and something moves on a stuck seat between them'),
            'a suspended tab taking the lock' => $plant("        if (context?.state !== 'running') {\n            return;\n        }\n", '', 'two tabs, one suspended'),
            'the last chime read before the lock' => $plant('locks.request(LOCK, play);', 'const last = chimed.read(); locks.request(LOCK, () => { if (clock.now() - Number(last) > CHIME_INTERVAL_MS) { playChime(context); } });', 'two tabs that both can sound'),
            'a lock asked for where there is none' => $plant('if (locks === undefined) {', 'if (false) {', 'a browser with no Web Locks'),
            'another tab\'s switch not heard' => $plant("['storage', 'click', 'keydown']", "['click', 'keydown']", 'the bell turned off in another tab'),
            'a click that starts no sound' => $plant("['storage', 'click', 'keydown']", "['storage']", 'sound held until a click'),
            'a notification that cannot be made not said' => $plant("        } catch {\n            unable = true;", "        } catch {\n            ", 'a page that cannot make a notification'),
            'permission asked of a browser that has none' => $plant('next.notify && !unable', 'next.notify', 'a browser with no notifications'),
            'a refused permission not said' => $plant("notifications.permission === 'denied'", 'false', 'permission refused'),
            'an unanswered permission not said' => $plant("notifications.permission === 'default'", 'false', 'permission not answered'),
            'a storage that throws taking the switch with it' => $plant('return refused ? own : held;', 'return held;', 'a browser that keeps no settings'),
            'the task title said' => $plant("'needs you' : 'is stuck'}`;", "'needs you' : 'is stuck'} \${seat.task.title}`;", 'a seat starts waiting'),
            'an activated notification opening no desk' => $plant('view.location.assign(href);', '', 'a notification activated'),
        ];
    }

    /** The lobby and both floor routes each mount one bell, outside the count that hides itself; a page with no live client mounts none. */
    public function test_every_live_page_mounts_one_bell_that_always_shows(): void
    {
        foreach (['/dashboard', '/floor/aimla', '/floor/aimla/3d'] as $path) {
            $html = $this->page($path);

            $this->assertSame([], $this->mountDefects($html, 1), $path);

            // CONTROLS — the partial left out of the view, and the bell put inside the element that hides itself.
            $this->assertNotSame([], $this->mountDefects(str_replace(self::MOUNT, '', $html), 1), $path);
            $inside = str_replace([self::MOUNT, '<summary id="attention-count"'], ['', self::MOUNT.'<summary id="attention-count"'], $html);
            $this->assertSame(['it stands inside #attention'], $this->mountDefects($inside, 1), $path);
        }

        $this->assertSame([], $this->mountDefects($this->page('/admin'), 0));
    }

    /** @return list<string> */
    private function mountDefects(string $html, int $expected): array
    {
        $dom = new \DOMDocument;
        @$dom->loadHTML($html);
        $page = new \DOMXPath($dom);
        $found = $page->query('//*[@data-person-alert]')->length;

        return array_values(array_filter([
            $found === $expected ? null : "it carries {$found} [data-person-alert], not {$expected}",
            $page->query('//*[@id="attention"]//*[@data-person-alert]')->length === 0 ? null : 'it stands inside #attention',
        ]));
    }

    /** Both floor routes tell the alert who needs a person, on the paint that titles the tab. */
    public function test_both_floor_routes_tell_the_alert_who_needs_a_person(): void
    {
        $http = $this->snapshotHttp();
        $silent = $this->mutatedModules(['floor-page.js', '        alert.after(attention, entries);', '']);

        foreach (['/floor/aimla', '/floor/aimla/3d'] as $path) {
            $this->assertSame('["aimla-review|2026-08-23T14:19:40.006Z"]', $this->startedPage($path, $http)['alert_seen'], $path);
            $this->assertNull($this->startedPage($path, $http, dir: $silent)['alert_seen'], "CONTROL: {$path} that never tells it");
        }
    }

    /** § 12 states the interval the module keeps. */
    public function test_the_chime_interval_is_the_documents(): void
    {
        $this->assertSame(1, preg_match('/^\| Chime interval \| \*\*(\d+) s\*\*/m', $this->floorMd(), $stated), '§ 12\'s chime row did not parse');
        $this->assertSame(1, preg_match('/^export const CHIME_INTERVAL_MS = ([\d_]+);$/m', (string) file_get_contents($this->jsRoot().'/wire/person-alert.js'), $kept));
        $this->assertSame((int) $stated[1] * 1000, (int) str_replace('_', '', $kept[1]));
    }

    /** @return array<string, string> the answers that are not the expected ones, by case */
    private function defects(?string $floorDir = null): array
    {
        $said = $this->probe([], ($floorDir ?? $this->moduleDir()).'/../wire', self::PROBE);

        $this->assertSame(array_keys(self::CASES), array_keys($said), 'the probe ran other cases than the ones expected');

        $wrong = array_filter(self::CASES, static fn (mixed $answer, string $name): bool => $said[$name] !== $answer, ARRAY_FILTER_USE_BOTH);

        return array_map(static fn (string $name): string => (string) json_encode($said[$name], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), array_combine(array_keys($wrong), array_keys($wrong)));
    }
}
