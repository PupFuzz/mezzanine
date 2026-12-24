<?php

namespace Tests\Feature\Lobby;

use App\Building\Layouts;
use App\Fold\Clock;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\Feature\Feed\FeedTestCase;

/**
 * `docs/design/FLOOR.md` Appendix B row 13's lobby half — the layout the lobby stacks comes from
 * `GET /api/building` (`docs/design/FLEET-STATE.md § 8.7`), fetched after the snapshot (§ 4.4's `/` row,
 * § 2.2 step 3b), and never from the page — and § 9 F17, *a failed layout request composes no building*.
 * card#9208 build slice 3.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⭐ EVERY RESPONSE HANDED TO THE CLIENT HERE WAS SERVED. The snapshot, the building, the refusals and
 * the `building.layout` message are read off the real routes and the real outbox, then replayed to the
 * shipped modules through `lobby-probe.mjs`'s scripted `fetch` — so what is asserted is the client
 * against the surface as it answers, and not against a body written in this file. The two exceptions
 * are named where they occur: a request that never reaches a status, and a `200` whose body is not a
 * layout, neither of which this server can be made to answer.
 *
 * ⚠ WHAT NO CHECK HERE COVERS: `main.js`, which puts these models into elements. There is no browser on
 * this host. `LobbyPageWiringTest` holds the element ids both ways, and the first test below holds that
 * the page carries no layout for the client to read instead of the fetch.
 *
 * ⚠ THE ENTRY IS THE CLIENT PROTOCOL'S SINCE card#7341 STEP 9. The lobby constructs
 * `public/js/wire/fleet-client.js` (Appendix B row 9) and `lobby-screen.js` asks for the layout on
 * the first render that finds the protocol's snapshot applied; the probe drives exactly that, over a
 * stream that opens and never speaks. A `building.layout` the stream would deliver is applied here by
 * calling the building client's own apply, which is the half row 13 owns — the stream's delivery of
 * it is the harness's to drive.
 */
class TheLobbyFetchesTheBuildingTest extends FeedTestCase
{
    use DrivesTheLobbyClient;

    private const SNAPSHOT = '/api/fleet/snapshot';

    private const BUILDING = '/api/building';

    /**
     * The plant CONTROLS 21 and 28 share: the entry's layout request made on a render whether or not a
     * snapshot has applied. Two controls, because the defect has two faces — a layout asked for before
     * the snapshot answered, and a layout asked for after a snapshot that was refused.
     */
    private const LAYOUT_BEFORE_THE_SNAPSHOT = [
        'lobby-screen.js',
        'if (!this.#layoutAsked && this.#client.feed.applied) {',
        'if (!this.#layoutAsked) {',
    ];

    /** @return array{status: int, body: mixed} */
    private function served(string $path): array
    {
        $response = $this->actingAs($this->enrolled())->getJson($path);

        return ['status' => $response->status(), 'body' => $response->json()];
    }

    /** The rig's install, reporting, and a composed building around it. */
    private function aComposedBuilding(): void
    {
        $this->deliver($this->cleanTurn());
        $this->fold();

        // The rig's own install on a floor of its own, and the composed one (card#13117: a room no floor places is
        // drawn on the Unassigned floor, which this rig is not about).
        Layouts::save((string) json_encode(['floors' => [['name' => 'aimla', 'rooms' => ['aimla' => ['form' => 'open']]], ['name' => 'the solos', 'rooms' => [
            'zeta' => ['form' => 'office'],
            'sola' => ['form' => 'office'],
        ]]]], JSON_PRETTY_PRINT), 'ops@example.com', Layouts::version());
    }

    /**
     * @param  array<string, list<array<string, mixed>>>  $responses
     * @param  list<array<string, mixed>>  $steps
     * @return list<array<string, mixed>>
     */
    private function scenario(array $responses, array $steps, ?string $moduleDir = null): array
    {
        return $this->probe(['scenario' => ['responses' => $responses, 'steps' => $steps]], $moduleDir)['scenario'];
    }

    /** @return list<string> the floor keys the lobby stacked */
    private function stacked(array $record): array
    {
        return array_column($record['lobby']['floors'], 'floor');
    }

    public function test_the_page_carries_no_layout_and_the_client_reads_none_from_it(): void
    {
        $html = $this->actingAs($this->enrolled())->get('/dashboard')->assertOk()->getContent() ?: '';
        $js = (string) file_get_contents($this->moduleDir().'/main.js');

        // Two delivery paths for one building is the *which of the two am I looking at* question D2 § 13
        // row 41 refuses. The fetch is the one; the page must not still carry a second.
        $this->assertStringNotContainsString('application/json', $html,
            'the lobby page still inlines a JSON document — the layout reaches the client twice');
        $this->assertStringNotContainsString('lobby-layout"', $html,
            'the lobby page still declares the retired #lobby-layout island');
        $this->assertStringNotContainsString("'lobby-layout'", $js,
            'main.js still reads the layout out of the page');
        $this->assertStringContainsString("from './lobby-screen.js'", $js,
            'main.js no longer runs the lobby screen — nothing on the page fetches the layout');
    }

    public function test_the_lobby_fetches_the_snapshot_then_the_building_and_stacks_the_fetched_layout(): void
    {
        $this->aComposedBuilding();

        $responses = [
            self::SNAPSHOT => [$this->served(self::SNAPSHOT)],
            self::BUILDING => [$this->served(self::BUILDING)],
        ];

        [$entered] = $this->scenario($responses, [['do' => 'enter']]);

        // § 4.4's `/` row: "`GET /api/fleet/snapshot`, then `GET /api/building`" — and "then" is
        // measured, not read off the list: the page's first render runs before the snapshot answers,
        // and it must not ask for the layout.
        $this->assertSame([self::SNAPSHOT, self::BUILDING], $entered['requests']);
        $this->assertSame([self::SNAPSHOT], $entered['before_snapshot'],
            'the layout was requested before the snapshot had answered');
        $this->assertSame(['aimla', 'the-solos'], $this->stacked($entered),
            'the lobby did not stack the floors GET /api/building answered');
        $this->assertSame('the solos', $entered['lobby']['floors'][1]['name']);
        $this->assertSame(['sola', 'zeta'], array_column($entered['lobby']['floors'][1]['rooms'], 'install_id'));
        $this->assertNull($entered['lobby']['layout_statement']);
        $this->assertSame([], $entered['lobby']['unclaimed']);

        // ⛔ CONTROL 20 — the fetch made and its answer dropped: the layout is taken as the EMPTY layout's
        // floors whatever the surface said. Every request is still issued in order; only the composition
        // is lost, which is exactly how a client reading its layout from somewhere else would look.
        $dropped = $this->mutatedModules([
            '../wire/building.js',
            'floors: body.layout.floors };',
            'floors: [] };',
        ]);
        [$ignored] = $this->scenario($responses, [['do' => 'enter']], $dropped);

        $this->assertSame([self::SNAPSHOT, self::BUILDING], $ignored['requests']);
        $this->assertNotSame(['aimla', 'the-solos'], $this->stacked($ignored),
            'CONTROL 20 did not bite: the fetched layout was discarded and the lobby still stacked it');

        // ⛔ CONTROL 21 — the order reversed: the layout asked for on the first render, whether or not
        // the snapshot has answered.
        $reversed = $this->mutatedModules(self::LAYOUT_BEFORE_THE_SNAPSHOT);

        $this->assertSame([self::SNAPSHOT, self::BUILDING], $this->scenario($responses, [['do' => 'enter']], $reversed)[0]['before_snapshot'],
            'CONTROL 21 did not bite: the building was requested before the snapshot answered and the order check stayed clean');
    }

    public function test_a_layout_request_that_fails_on_a_cold_start_composes_no_building(): void
    {
        $this->aComposedBuilding();

        $snapshot = $this->served(self::SNAPSHOT);
        $user = $this->enrolled();
        Schema::drop('building_layout');
        $refusal = ['status' => 503, 'body' => $this->actingAs($user)->getJson(self::BUILDING)->assertStatus(503)->json()];

        // F17: "on a cold start there is no layout to keep, so under that statement it lists the
        // snapshot's installs as rooms with no floor claimed, each a link to `/floor/{install_id}`".
        // The unreachable request and the 200 that is not a layout cannot be made to happen on this
        // server; they are the two ways a request fails without a refusal body, and the client must read
        // both as failures rather than as the empty layout.
        $arms = [
            'a 503 the surface served' => [$refusal, 'the building layout could not be loaded — HTTP 503'],
            'a request that never reached a status' => [['unreachable' => true], 'the building layout could not be requested — the browser could not reach the server'],
            'a 200 whose body is not a layout' => [['status' => 200, 'text' => '{"floors": []}'], 'the building layout could not be loaded — HTTP 200, and the body is not a layout'],
        ];

        foreach ($arms as $arm => [$answer, $statement]) {
            $responses = [self::SNAPSHOT => [$snapshot], self::BUILDING => [$answer]];

            [$record] = $this->scenario($responses, [['do' => 'enter']]);

            $this->assertSame([], $record['lobby']['floors'], "$arm: a failed layout request composed a building");
            // § 4.1 under F17: the room carries no fact, so it is drawn once the snapshot has applied — with no plaque on
            // its board, the installs listed unclaimed.
            $this->assertNotNull($record['room'], "$arm: the room was not drawn under F17 — it carries no fact and needs no layout");
            $this->assertSame([['install_id' => 'aimla', 'href' => '/floor/aimla', 'held' => 1]], $record['lobby']['unclaimed'], $arm);
            $this->assertSame($statement, $record['lobby']['layout_statement'], $arm);
            $this->assertNull($record['lobby']['layout_kept'], "$arm: a cold start claimed a last known layout it never had");
            // Every seat the client holds is still counted, so § 4.1's discrepancy check does not read
            // an uncomposed lobby as one holding no seats — and since card#7341 step 9 the count is the
            // protocol's, which no layout composes.
            $this->assertNull($record['discrepancy'], $arm);
        }

        // ⛔ CONTROL 22 — F17's "Never", planted: a failed request taken as the empty layout.
        $empty = $this->mutatedModules([
            '../wire/building.js',
            "            this.#layoutFailure = answered ? null : { status };\n",
            "            this.#layoutFailure = answered ? null : { status };\n            this.#layout ??= { layout_version: 0, floors: [] };\n",
        ]);
        [$composed] = $this->scenario([self::SNAPSHOT => [$snapshot], self::BUILDING => [$refusal]], [['do' => 'enter']], $empty);

        $this->assertNotSame([], $composed['lobby']['floors'],
            'CONTROL 22 did not bite: a failed layout request was composed as the empty layout and the check stayed clean');
    }

    /**
     * § 4.1 (card#12113; card#7343 r3's rule, carried to the room): `#lobby-building` is a clipping drawing only while the
     * room is drawn, which is once a full snapshot has applied — F17's cold start included, because the room carries no
     * fact and its board then lists the snapshot's installs unclaimed. Before a snapshot has applied — and on § 9 F4's
     * refused one — nothing is drawn and the page's placeholders flow in the page, every event over them the browser's.
     */
    public function test_the_room_is_drawn_once_a_snapshot_has_applied_and_never_before(): void
    {
        $this->aComposedBuilding();

        $snapshot = $this->served(self::SNAPSHOT);
        $building = $this->served(self::BUILDING);
        $composed = [self::SNAPSHOT => [$snapshot], self::BUILDING => [$building]];
        $cold = [self::SNAPSHOT => [$snapshot], self::BUILDING => [['unreachable' => true]]];

        [$drawn] = $this->scenario($composed, [['do' => 'enter']]);
        $this->assertNotNull($drawn['room'], 'a composed lobby drew no room');
        $this->assertSame([], $this->surfaceDefects($drawn));

        [$f17] = $this->scenario($cold, [['do' => 'enter']]);
        $this->assertNotSame([], $f17['lobby']['unclaimed'], 'the cold start listed no room — the F17 clause read nothing');
        $this->assertNotNull($f17['room'], 'the room was not drawn under F17');
        $this->assertSame([], $this->surfaceDefects($f17));

        $user = $this->enrolled();
        Schema::drop('seat_state');
        $refused = [self::SNAPSHOT => [['status' => 503, 'body' => $this->actingAs($user)->getJson(self::SNAPSHOT)->assertStatus(503)->json()]], self::BUILDING => [$building]];

        [$flowing] = $this->scenario($refused, [['do' => 'enter']]);
        $this->assertNull($flowing['room'], 'a lobby whose snapshot was refused drew the room — a calm empty office');
        $this->assertSame([], $this->surfaceDefects($flowing));

        // ⛔ CONTROL — the surface a clipping drawing whether or not the room is drawn: r3's regression.
        $clipped = $this->mutatedModules(['building-scene.js', 'const drawn = scene !== null;', 'const drawn = true;']);
        [$regressed] = $this->scenario($refused, [['do' => 'enter']], $clipped);

        $this->assertNotSame([], $this->surfaceDefects($regressed), 'CONTROL (an undrawn lobby clipped in a fixed box) did not bite');

        // ⛔ CONTROL — a drawn room that never clips: the room spills over the page under the camera.
        $spilled = $this->mutatedModules(['building-scene.js', "overflow: drawn ? 'hidden' : '',", "overflow: '',"]);
        [$unclipped] = $this->scenario($composed, [['do' => 'enter']], $spilled);

        $this->assertNotSame([], $this->surfaceDefects($unclipped), 'CONTROL (a drawn room that never clips) did not bite');
    }

    /**
     * What is wrong with a record's surface: a drawn room in a surface that neither holds the room's shape nor clips,
     * or an undrawn lobby in a surface that does either.
     *
     * @return list<string>
     */
    private function surfaceDefects(array $record): array
    {
        $surface = $record['surface'];

        if ($record['room'] !== null) {
            return array_values(array_filter([
                $surface['aspectRatio'] === '' ? 'a drawn room in a surface with no shape of its own' : null,
                $surface['overflow'] !== 'hidden' ? 'a drawn room whose surface does not clip it' : null,
            ]));
        }

        // The surface's `touch-action` is not `surfaceStyle()`'s since card#12187: `directory.js`'s docking entry writes it,
        // `auto` with no room drawn, and `TheLobbyIsADrawnRoomTest`'s docking-entry test holds that, and that
        // `surfaceStyle()` writes none.
        return array_values(array_filter([
            $surface['aspectRatio'] !== '' ? "a lobby with no room drawn held in a {$surface['aspectRatio']} box" : null,
            $surface['overflow'] !== '' ? "a lobby with no room drawn clipped ({$surface['overflow']})" : null,
        ]));
    }

    /**
     * A refused snapshot is F4's render with nothing to compose, so the entry asks for no layout.
     */
    public function test_a_refused_snapshot_asks_for_no_layout(): void
    {
        $this->aComposedBuilding();

        $building = $this->served(self::BUILDING);
        $user = $this->enrolled();
        Schema::drop('seat_state');
        $refused = ['status' => 503, 'body' => $this->actingAs($user)->getJson(self::SNAPSHOT)->assertStatus(503)->json()];

        // A layout answer is scripted anyway, so a layout request shows as a REQUEST the assertion
        // counts rather than as the probe refusing an unscripted one.
        $responses = [self::SNAPSHOT => [$refused], self::BUILDING => [$building]];

        [$record] = $this->scenario($responses, [['do' => 'enter']]);

        $this->assertSame([self::SNAPSHOT], $record['requests'], 'a refused snapshot still asked for the layout');
        $this->assertSame('snapshot-failed', $record['phase']);
        $this->assertStringStartsWith('fleet state is unavailable — the store could not be read at ', (string) $record['failure']['statement'],
            'the refused snapshot is not the store statement § 9 F4 words');
        $this->assertNull($record['layout_failure']);

        // ⛔ CONTROL 28 — the snapshot's outcome ignored: the layout is fetched whatever the snapshot said.
        $blind = $this->mutatedModules(self::LAYOUT_BEFORE_THE_SNAPSHOT);

        $this->assertNotSame([self::SNAPSHOT], $this->scenario($responses, [['do' => 'enter']], $blind)[0]['requests'],
            'CONTROL 28 did not bite: the layout was fetched after a refused snapshot and the check stayed clean');
    }

    /**
     * F17's refusal lives in the composition primitive, so a caller that reaches `floors()` or `plates()`
     * with no layout held (Appendix B step 7's floor route is the next one) gets no building, and not
     * the EMPTY layout's building. The empty layout, an actual `[]`, is § 4.6's legal document and still
     * composes — every reported room on the Unassigned floor (card#13117).
     */
    public function test_the_composition_primitives_compose_no_building_from_no_layout(): void
    {
        $this->deliver($this->cleanTurn());
        $this->fold();

        $snapshot = $this->served(self::SNAPSHOT)['body'];

        $primitives = $this->probe(['snapshot' => $snapshot, 'primitives' => [[], [null], [[]]]])['primitives'];

        foreach (['floors', 'plates'] as $primitive) {
            [$absent, $null, $empty] = $primitives[$primitive];

            $this->assertNull($absent, "$primitive() called with no layout composed a building");
            $this->assertNull($null, "$primitive() called with a null layout composed a building");
            $this->assertSame(['unassigned'], array_column($empty, 'floor'),
                "$primitive() no longer composes the empty layout as the Unassigned floor");
        }

        $this->assertSame(0, $primitives['plates'][2][0]['level']);
    }

    public function test_a_layout_request_that_fails_after_a_building_layout_keeps_the_last_known_layout(): void
    {
        $this->aComposedBuilding();

        $snapshot = $this->served(self::SNAPSHOT);
        $first = $this->served(self::BUILDING);

        $this->wire->forget();
        Layouts::save((string) json_encode(['floors' => [['name' => 'aimla', 'rooms' => ['aimla' => ['form' => 'open']]], ['name' => 'sola', 'rooms' => ['sola' => ['form' => 'open']]]]]), 'ops@example.com', Layouts::version());
        [$message] = $this->wire->ofType('building.layout');
        $second = $this->served(self::BUILDING);

        $records = $this->scenario(
            [
                self::SNAPSHOT => [$snapshot],
                self::BUILDING => [$first, ['status' => 500, 'body' => ['message' => 'Server Error']], $second],
            ],
            [
                ['do' => 'enter'],
                // The version this client already holds: § 2.5 fetches only on one that differs.
                ['do' => 'building.layout', 'message' => ['t' => 'building.layout', 'layout_version' => $first['body']['layout']['layout_version']]],
                ['do' => 'building.layout', 'message' => $message['payload']],
                // F17's recovery: "on the next `building.layout`" — the same message again, after a failure.
                ['do' => 'building.layout', 'message' => $message['payload']],
            ],
        );

        [, $unchanged, $failed, $recovered] = $records;

        $this->assertSame([self::SNAPSHOT, self::BUILDING], $unchanged['requests'], 'a building.layout naming the held version fetched again');
        $this->assertFalse($unchanged['result']);

        $this->assertTrue($failed['result']);
        $this->assertSame(['aimla', 'the-solos'], $this->stacked($failed), 'a failed re-fetch dropped the layout the client already held');
        $this->assertSame('the building layout could not be loaded — HTTP 500', $failed['lobby']['layout_statement']);
        $this->assertSame('last known layout', $failed['lobby']['layout_kept']);

        $this->assertSame([self::SNAPSHOT, self::BUILDING, self::BUILDING, self::BUILDING], $recovered['requests']);
        $this->assertSame(['aimla', 'sola'], $this->stacked($recovered));
        $this->assertSame([['install' => 'sola', 'form' => 'open']], array_map(
            fn (array $room) => ['install' => $room['install_id'], 'form' => $room['form']],
            $recovered['lobby']['floors'][1]['rooms'],
        ), 'the recovered fetch did not replace the last known layout');
        $this->assertNull($recovered['lobby']['layout_statement']);
        $this->assertNull($recovered['lobby']['layout_kept']);
    }

    /**
     * F17's recovery is "on the next `building.layout`", so while a layout failure stands a message
     * naming the version the client still holds fetches too. The failure here is a Refresh whose layout
     * request failed, which leaves the held version unchanged.
     */
    public function test_a_building_layout_naming_the_held_version_refetches_while_a_layout_failure_stands(): void
    {
        $this->aComposedBuilding();

        $snapshot = $this->served(self::SNAPSHOT);
        $building = $this->served(self::BUILDING);
        $user = $this->enrolled();
        Schema::drop('building_layout');
        $refusal = ['status' => 503, 'body' => $this->actingAs($user)->getJson(self::BUILDING)->assertStatus(503)->json()];

        $responses = [
            self::SNAPSHOT => [$snapshot, $snapshot],
            self::BUILDING => [$building, $refusal, $building],
        ];
        $steps = [
            ['do' => 'enter'],
            // Refresh — the lobby's control: one snapshot through the protocol, then the layout, and
            // this time the layout request fails.
            ['do' => 'refresh'],
            ['do' => 'building.layout', 'message' => ['t' => 'building.layout', 'layout_version' => $building['body']['layout']['layout_version']]],
        ];

        [, $failed, $recovered] = $this->scenario($responses, $steps);

        $this->assertSame('last known layout', $failed['lobby']['layout_kept']);
        $this->assertSame(['status' => 503], $failed['layout_failure']);

        $this->assertSame([self::SNAPSHOT, self::BUILDING, self::SNAPSHOT, self::BUILDING, self::BUILDING], $recovered['requests'],
            'a building.layout naming the held version did not re-fetch while the layout failure stood');
        $this->assertTrue($recovered['result']);
        $this->assertNull($recovered['layout_failure']);
        $this->assertNull($recovered['lobby']['layout_statement']);
        $this->assertNull($recovered['lobby']['layout_kept']);
        $this->assertSame(['aimla', 'the-solos'], $this->stacked($recovered));

        // ⛔ CONTROL 26 — the failure dropped from the apply's test: only the version is compared, so a
        // client whose last request failed stays failed until the layout changes.
        $versionOnly = $this->mutatedModules([
            '../wire/building.js',
            "        if (this.#layoutFailure === null\n            && this.#layout !== null",
            '        if (this.#layout !== null',
        ]);

        $this->assertNotSame($recovered['requests'], $this->scenario($responses, $steps, $versionOnly)[2]['requests'],
            'CONTROL 26 did not bite: a standing layout failure was not retried and the check stayed clean');
    }

    /**
     * ⚠ THIS WAS THE PAGE'S REFUSAL. While the page inlined the layout, a stored document the reader
     * refuses threw on `/dashboard`; the page no longer reads the layout, so the refusal is
     * `GET /api/building`'s, and what the lobby owes it is F17 — the statement, and no building.
     *
     * The row is planted rather than saved: the store refuses this at the write since card#9208, and the
     * state is reachable only as a rule tightened after a document was stored.
     */
    public function test_a_stored_layout_the_reader_refuses_is_a_failed_request_and_composes_no_building(): void
    {
        $this->deliver($this->cleanTurn());
        $this->fold();

        DB::table('building_layout')->insert([
            'id' => 1,
            'document' => '{"floors":[{"name":"sola","rooms":{"sola":{"form":"cubicle"}}}]}',
            'layout_version' => 1,
            'updated_by' => 'ops@example.com',
            'updated_at' => Clock::sql(now()),
        ]);

        $refused = $this->served(self::BUILDING);
        $this->assertSame(500, $refused['status']);

        [$record] = $this->scenario(
            [self::SNAPSHOT => [$this->served(self::SNAPSHOT)], self::BUILDING => [$refused]],
            [['do' => 'enter']],
        );

        $this->assertSame([], $record['lobby']['floors']);
        $this->assertSame('the building layout could not be loaded — HTTP 500', $record['lobby']['layout_statement']);
        $this->assertSame(['aimla'], array_column($record['lobby']['unclaimed'], 'install_id'));
    }
}
