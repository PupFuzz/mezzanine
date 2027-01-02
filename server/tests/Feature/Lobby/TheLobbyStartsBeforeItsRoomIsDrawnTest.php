<?php

namespace Tests\Feature\Lobby;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * **The lobby starts before its room is drawn** (card#12319) — `lobby/main.js`, the page's own script, run as the page
 * runs it (`lobby-page-probe.mjs`), over a stand-in document carrying every element the rendered `/dashboard` declares.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ WHAT IT CAUGHT. card#12187 moved the directory and the readings out of `#lobby-building` into the page's flow, so
 * before the first snapshot the surface holds only the empty camera's layer and measures ZERO high. The page built the
 * screen's camera from that measurement before it opened the stream; `wire/camera.js` refused the surface (rightly),
 * the module threw, and the lobby sat on *waiting for the fleet snapshot* with no stream and no read, on every load at
 * every window size. Nothing in CI ran the page's script: the module probes drive the screen and the paint, never
 * `main.js`, and the browser tools that do load the page (`tools/design/floor-ride.browser.mjs`) were not wired into CI
 * (card#12326 since wired that tool's `starts` row, which loads the page in headless Chromium on every pull request).
 * This test runs the script itself.
 *
 * ⛔ AND WHAT THE PAGE SAYS WHEN IT CANNOT START: the statement at the top of the page and the directory carry
 * `lobby-model.js`'s `startFailure()`, every WAITING placeholder is gone, no health line claims anything, and the error
 * still reaches the console.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: a layout. The stand-in models ONE browser fact — the un-drawn surface's zero height, as
 * measured in Chromium (the probe's header) — and the real-surface check is `floor-ride.browser.mjs`'s lobby rows.
 */
class TheLobbyStartsBeforeItsRoomIsDrawnTest extends TestCase
{
    use RefreshDatabase;
    use StartsTheLobbyPage;

    public function test_green_the_page_opens_its_stream_and_reads_the_snapshot_with_no_room_drawn(): void
    {
        foreach (self::SURFACES as $name => $surface) {
            $this->assertSame([], $this->startDefects($this->start($surface)), "[{$name}]");
        }
    }

    public function test_green_a_lobby_that_cannot_start_says_so_at_the_top_and_in_its_directory(): void
    {
        // A surface with no area even with the room's style on it: the camera cannot start.
        $run = $this->start(['width' => 0, 'height' => 0]);

        $this->assertSame([], $this->failureDefects($run));
    }

    /**
     * The tab and the header once the fleet has been read (§ 4.4): both count the asking and the stuck seat, the asking one
     * first in the header's list. The building read answers no layout, so no plaque is drawn — the stand-in carries no DOM
     * for one — and the list links to no desk.
     */
    public function test_green_the_tab_and_the_header_name_the_agents_that_need_a_person(): void
    {
        $this->assertSame(['(2) Mezzanine', '2 need you', [['aimla-review', null], ['aimla-pm', null]]], $this->attention($this->snapshot()));
    }

    /** A lobby left on a wall (§ 4.4) goes on to the first floor holding somebody who needs a person; one a person attends stays. */
    public function test_green_a_wall_screens_tour_starts_from_the_lobby(): void
    {
        $went = fn (bool $wall): array => $this->start(self::SURFACES['laptop'], $this->tourHttp(), ['wall' => $wall])['went'];

        $this->assertSame(['/floor/aimla?wall=1'], $went(true));
        $this->assertSame([], $went(false));
    }

    /** A layout that could not be read holds the tour on the lobby until its retry (§ 9 F17) answers; nobody reloads the page. */
    public function test_green_a_wall_screens_tour_resumes_once_a_failed_layout_is_read_again(): void
    {
        $toured = function (?string $dir): array {
            $run = $this->start(self::SURFACES['laptop'], $this->tourHttp(), ['wall' => true, 'layout_fails_once' => true], $dir);

            return [$run['layout_statements'], $run['went']];
        };
        $refused = 'the building layout could not be loaded — HTTP 503';

        $this->assertSame([[$refused, null], ['/floor/aimla?wall=1']], $toured(null));

        // CONTROLS — a client that retries nothing, and a page that hands it no timers.
        $this->assertSame([[$refused, $refused], []], $toured($this->mutatedModules(['../wire/building.js', '                this.#armRetry();', ''])));
        $this->assertSame([[$refused, $refused], []], $toured($this->mutatedModules(['main.js', "        timers,\n        // A ride's press-time", "        // A ride's press-time"])));
    }

    /** @return array<string, array<string, mixed>> the fleet, a layout holding its floor, and that floor's page */
    private function tourHttp(): array
    {
        $run = json_decode((string) file_get_contents(__DIR__.'/../Floor/fixtures/fx-snapshot-4.json'), true)['runs']['slots']['http'];

        return ['/api/fleet/snapshot' => $this->snapshot(), '/api/building' => $run['/api/building'][0]['body'], '/floor/aimla?wall=1' => []];
    }

    /** The person alert (§ 5.8) is told who needs a person by the paint that titles the tab. */
    public function test_green_the_person_alert_is_told_who_needs_a_person(): void
    {
        $seen = fn (?array $plant): ?string => $this->start(self::SURFACES['laptop'], ['/api/fleet/snapshot' => $this->snapshot(), '/api/building' => null],
            dir: $plant === null ? null : $this->mutatedModules($plant))['alert_seen'];

        $this->assertSame('["aimla-review|2026-08-23T14:19:40.006Z","aimla-pm|2026-08-23T14:21:00.000Z"]', $seen(null));
        $this->assertNull($seen(['main.js', '    alert.after(attention, entries);', '']), 'CONTROL: a lobby that never tells the alert');
    }

    /** An agent whose three re-reads failed is one the page cannot vouch for: neither the tab nor the header counts it. */
    public function test_green_an_agent_the_page_could_not_re_read_is_counted_nowhere(): void
    {
        $this->assertSame(['(1) Mezzanine', '1 needs you', [['aimla-review', null]]], $this->attention($this->snapshot(), lost: 0));

        // With nobody else asking, there is no count at all.
        $quiet = $this->snapshot();
        $quiet['installs'][0]['seats'] = array_map(static fn (array $seat): array => $seat['seat_id'] === 'aimla-review' ? ['render_state' => 'working'] + $seat : $seat,
            $quiet['installs'][0]['seats']);

        $this->assertSame(['Mezzanine', null, []], $this->attention($quiet, lost: 0));

        // CONTROLS — a count that trusts what was last read, and a header list that is never written.
        $this->assertSame('(2) Mezzanine', $this->attention($this->snapshot(), 0, ['../wire/needs-person.js', 'confirmed === true && ', ''])[0]);
        $this->assertSame([], $this->attention($this->snapshot(), null, ['../wire/needs-person.js', '            writeEntries(doc, list, shown);', ''])[2]);
    }

    /**
     * While the layout's first answer is on its way the page shows what the snapshot holds and names the layout as what it
     * waits for: *no floor claimed* is § 9 F17's statement about a layout that could not be read, and nothing has failed here.
     */
    public function test_green_a_layout_still_on_its_way_claims_no_floor_missing(): void
    {
        $waiting = fn (array $http, ?string $dir = null): array => array_intersect_key(
            $this->start(self::SURFACES['laptop'], ['/api/fleet/snapshot' => $this->snapshot()] + $http, ['late' => ['/api/fleet/snapshot'], 'later_ms' => 1000], $dir),
            ['floors' => 0, 'layout_statements' => 0]);

        $this->assertSame(['layout_statements' => [null, null], 'floors' => ['waiting for the building layout']], $waiting([]));

        $run = $this->start(self::SURFACES['laptop'], ['/api/fleet/snapshot' => $this->snapshot()], ['late' => ['/api/fleet/snapshot'], 'later_ms' => 1000]);

        $this->assertSame('4 agents', $run['says'][1]['counts']);
        $this->assertNotSame([], $run['says'][1]['notices']);
        $this->assertSame('4 agents · 4 reporting', $run['totals']['text']);

        // CONTROLS — a lobby that reads a layout on its way as one that failed, and a layout that failed.
        $claimed = ['aimla — no floor claimed'];
        $this->assertSame($claimed, $waiting([], $this->mutatedModules(['lobby-screen.js', "this.#building.layoutState === 'pending'", 'false']))['floors']);
        $this->assertSame($claimed, $waiting(['/api/building' => null])['floors']);
    }

    /** *Refresh* recovers at once (§ 9 F17): its own read fills the lobby while the first is still unanswered. */
    public function test_green_refresh_fills_the_lobby_while_the_first_layout_read_hangs(): void
    {
        $run = $this->start(self::SURFACES['laptop'], $this->tourHttp(), ['late' => ['/api/fleet/snapshot'], 'layout_hangs_once' => true, 'refreshed' => true, 'later_ms' => 1000]);

        $this->assertCount(1, $run['floors']);
        $this->assertSame('1 floor · 4 agents', $run['says'][1]['counts']);

        // CONTROL — a tick that keeps what the last frame drew.
        $kept = $this->mutatedModules(['lobby-screen.js', '{ ...this.#drawn, summary: this.#summary() }', '{ ...this.#drawn, summary: this.#drawn.summary === null ? null : this.#summary() }']);
        $this->assertSame([], $this->start(self::SURFACES['laptop'], $this->tourHttp(), ['late' => ['/api/fleet/snapshot'], 'layout_hangs_once' => true, 'refreshed' => true, 'later_ms' => 1000], $kept)['floors']);
    }

    /** A session that ends on the layout's retry is over in the page's readings at once: no later message repaints them. */
    public function test_green_a_layout_retry_the_server_refuses_ends_the_feeds_reading(): void
    {
        $feed = fn (?string $dir): string => $this->start(self::SURFACES['laptop'], $this->tourHttp(),
            ['layout_fails_once' => true, 'signed_out' => ['/api/building']], $dir)['feed']['text'];

        $this->assertStringStartsWith('feed: not live since ', $feed(null));
        $this->assertStringStartsWith('feed: connecting', $feed($this->mutatedModules(
            ['lobby-screen.js', '        const feed = client.feed;', ''],
            ['lobby-screen.js', '        // Before anything of the client is read:', '        const feed = client.feed; // Before anything of the client is read:'],
        )), 'CONTROL: the feed read before the refusal');
    }

    /** The four-seat snapshot with its first seat stuck, beside the one that asks. */
    private function snapshot(): array
    {
        $run = json_decode((string) file_get_contents(__DIR__.'/../Floor/fixtures/fx-snapshot-4.json'), true)['runs']['slots'];
        $snapshot = $run['http']['/api/fleet/snapshot'][0]['body'];
        $snapshot['installs'][0]['seats'][0]['render_state'] = 'stalled';
        $snapshot['installs'][0]['seats'][0]['stalled_since'] = '2026-08-23T14:21:00.000Z';

        return $snapshot;
    }

    /**
     * @param  array<string, mixed>  $snapshot
     * @param  int|null  $lost  the place of the seat whose every re-read fails, after three deltas the page could not apply
     * @param  list<string>|null  $plant
     * @return array{string, string|null, list<array{string, string|null}>} the tab's title, the header's count and its list
     */
    private function attention(array $snapshot, ?int $lost = null, ?array $plant = null): array
    {
        $run = $this->start(self::SURFACES['laptop'], ['/api/fleet/snapshot' => $snapshot, '/api/building' => null],
            $lost === null ? [] : $this->losing($snapshot, $lost),
            $plant === null ? null : $this->mutatedModules($plant));

        return [$run['title'], $run['attention'], $run['attention_list']];
    }

    /**
     * @param  array<string, mixed>  $run
     * @return list<string>
     */
    private function startDefects(array $run): array
    {
        $defects = [];

        if ($run['threw'] !== null) {
            $defects[] = 'the page threw at startup: '.$run['threw'];
        }

        if (count($run['streams']) !== 1) {
            $defects[] = 'the page opened '.count($run['streams']).' streams, not one';
        }

        // The startup measures the surface under the room's style; with no room drawn it must put the un-drawn
        // style back (review F1), or an empty surface keeps the room's aspect, its 80vh cap, its clip and its grab
        // cursor until the first render. Read as the stream opened — before any render could re-write it.
        foreach ($run['style_at_stream'] as $style) {
            $kept = array_keys(array_filter($style, static fn ($v): bool => $v !== ''));

            if ($kept !== []) {
                $defects[] = 'the un-drawn surface kept the room\'s style after the startup measured it: '.implode(', ', $kept);
            }
        }

        // Every read stays pending here, so the tab says the page is connecting and counts nobody.
        if ($run['title'] !== '(connecting) Mezzanine') {
            $defects[] = "the tab's title reads `{$run['title']}` before the first read has answered";
        }

        if ($run['reads'] === []) {
            $defects[] = 'the page made no read';
        }

        if ($run['start_failure'] === null || $run['start_failure']['hidden'] !== true) {
            $defects[] = 'the start-failure statement is shown on a page that started';
        }

        return $defects;
    }

    /**
     * @param  array<string, mixed>  $run
     * @return list<string>
     */
    private function failureDefects(array $run): array
    {
        $defects = [];
        $statement = $run['start_failure'];

        if ($run['threw'] === null) {
            $defects[] = 'the page did not re-throw its start failure, so the console carries no cause';
        }

        if ($statement === null || $statement['hidden'] !== false || ! str_starts_with($statement['text'], 'the lobby could not start — ')) {
            $defects[] = 'the page does not say at its top that the lobby could not start';
        } elseif ($run['threw'] !== null && ! str_contains($statement['text'], $run['threw'])) {
            $defects[] = 'the statement does not carry the cause';
        }

        // Standing, the pill would say *Connecting…* for as long as the page is open.
        if ($run['says'][0]['pill'] !== null) {
            $defects[] = "the health line reads `{$run['says'][0]['pill']}` over a lobby that did not start";
        }

        foreach (['counts', 'stamp'] as $part) {
            if ($run['says'][0][$part] !== null) {
                $defects[] = "the building line still says its {$part} over a lobby that did not start";
            }
        }

        foreach (['feed', 'totals'] as $cell) {
            if (($run[$cell]['hidden'] ?? null) !== true) {
                $defects[] = "the {$cell} placeholder still stands over a lobby that did not start";
            }
        }

        if ($statement === null || $run['floors'] !== [$statement['text']]) {
            $defects[] = 'the directory does not say the lobby could not start';
        }

        return $defects;
    }
}
