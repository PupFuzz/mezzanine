<?php

namespace Tests\Feature\Floor;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Feature\Support\DrivesAShippedClientModule;
use Tests\Feature\Support\ReadsAServedPage;
use Tests\TestCase;

/**
 * **The floor page's own gate** — `docs/design/FLOOR.md` Appendix B row 8: "every element the DOM
 * entry addresses exists on the Blade view and every element the view declares is written into, and the
 * view serves the entry as a module whose every import resolves". Shaped like `Tests\Feature\Lobby\LobbyPageWiringTest`.
 * card#7341 step 8.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ IT READS THE FLOOR PAGE ALONE — the served view and its wiring, `public/js/floor/main.js` with the hoisted page it
 * calls (`floor/floor-page.js`) and the 2-D renderer it hands that page (`floor/painter-renderer.js`), read as one entry
 * (card#13033 stage 2 slice 2, plan § 4's M3: re-pointed, not re-written) — and names no
 * fixture and not the harness, as the row says. Every fact the page draws is asserted headlessly
 * elsewhere; what this holds is the contract between the page's two halves, which no browser on the
 * build host can witness.
 *
 * ⛔ AND THE TWO THINGS ROW 8 SAYS THE PAGE MUST CARRY THAT NOTHING ELSE CAN CHECK: that the client
 * protocol is constructed WITH its scheduler — a real `EventSource` without the stream recovery
 * inherits the browser's own reconnect (row 8's ⛔) — and that the animation log is `wire/live-page.js`'s,
 * constructed with § 12's retention figure (§ 14 item 26), re-derived from § 12 rather than copied here.
 *
 * ⛔ WIDENED TO THE PAINTER's ELEMENTS (Appendix B row 14, card#7341 step 11): the page's drawing is
 * `public/js/floor/painter.js`'s, which addresses the view's drawing element itself, so the ids it
 * addresses join the entry's in the both-directions check, and the entry must construct the painter
 * from that module — a painter nobody constructs addresses nothing and would pass vacuously.
 *
 * ⛔ AND TO THE CAMERA's (Appendix B row 15): the entry hands the screen the drawing surface's size and
 * wires the wheel (a plain wheel's pan, a Ctrl+wheel's zoom), the touch pinch and the drag through
 * `wire/camera-gestures.js` (the lobby's too since card#7343 r1; the pan and the pinch card#11045's)
 * and the keyboard and the zoom buttons through `wire/camera-keys.js` (the lobby's too since card#7343
 * r2-2) — the rules of both — `deltaMode` and `ctrlKey`, the primary button only, the end on a
 * `pointercancel` or a buttonless move, which key zooms and which way an arrow pans — are held
 * by `TheCameraWireIsOneForEveryPageTest`, and here only that the entry hands those modules its
 * drawing, its zoom buttons and the screen's acts, with no copy of its own — and the fit-floor control
 * and a resize (which
 * re-shows the camera at once, stopping a glide) to the screen's camera acts — a camera no event
 * reaches is a floor that never moves and would pass AT-D3-21, which drives the acts directly. And the
 * drawing is reachable: it takes focus, and neither it nor the painter's `<svg>` is an image, whose
 * children — the desks — would be presentational; a desk activates on Enter and Space, and the desk the
 * keyboard was on keeps focus across the painter's rebuild of the `<svg>` — restored only when the
 * keyboard was inside the drawing.
 *
 * ⛔ AND TO THE RIDE's (§ 4.5, card#11795): the cab's elements exist both ways (the check above), the painter is
 * constructed with the elevator's press, the cab's `cancel` asks the screen (`escape()`) and re-asks the
 * departing page's one rule of a transition already let through, the page's one `pageswap` listener IS that
 * rule (`wire/ride-arrival.js`'s `skipUnlessCabLeaving`, fed the last painted frame's ride) and nothing listens
 * on `pagehide`, the ride arms ONE timer at ONE site, the arrival is handed to the screen before the first
 * render and the hold is ended only under `frame.scene !== null`, the lobby stop is the page's own link, and the
 * view declares `data-ride-reveals`. The rule itself is run under `node`: it lets a transition through only for
 * `leaving` with the cab open, and its text touches no document. ⭐ Since card#12113 the phase performer, the
 * cab's `cancel`, `pageswap` and `pageshow` wiring and the ride's timer are `wire/ride-page.js`'s, which both pages
 * share, so the ride's checks read the entry AND that module, and the entry is held to wiring it under the
 * `floor` prefix; the cab's markup is `partials/ride-cab.blade.php`, which the view includes under that prefix
 * and never restates, and whose ids are the module's `cabIds()` — so the both-ways check reads them from there.
 *
 * ⚠ WHAT A GREEN HERE IS NOT: evidence that anything renders, lays out or is legible.
 */
class FloorPageWiringTest extends TestCase
{
    use DrivesAShippedClientModule;
    use ReadsAServedPage;
    use RefreshDatabase;

    protected function moduleDir(): string
    {
        return realpath(__DIR__.'/../../../public/js/floor')
            ?: $this->fail('server/public/js/floor does not exist');
    }

    protected function probeScript(): string
    {
        return __DIR__.'/fleet-client-probe.mjs';
    }

    public function test_every_element_the_entry_addresses_exists_on_the_page_and_the_reverse(): void
    {
        $this->assertSame([], $this->wiringDefects($this->floorPage(), $this->pageJs()));
    }

    /** Appendix B row 14: the entry constructs the painter from `floor/painter.js`, whose ids are checked above. */
    public function test_the_entry_paints_the_room_with_the_painter_module(): void
    {
        $this->assertSame([], $this->painterDefects($this->pageJs()));
    }

    /** Appendix B row 15: the surface's size reaches the screen and every viewer act reaches the camera. */
    public function test_the_entry_wires_the_surface_and_the_viewers_acts_to_the_screens_camera(): void
    {
        $this->assertSame([], $this->cameraDefects($this->pageJs()));
    }

    /** Appendix B row 15: the drawing takes the keyboard's focus and exposes the desks inside it. */
    public function test_the_drawing_is_focusable_and_never_an_image_so_its_desks_are_exposed(): void
    {
        $this->assertSame([], $this->exposureDefects($this->floorPage(), $this->painterJs()));
    }

    /**
     * card#11045 PR-A (the operator's ruling; design review r3 MINOR-6): the sections below the room
     * are `<details>`, closed by default, each holding its list root with the root's heading in its
     * `<summary>`; the drill-down panel and the drawing are inside none of them.
     */
    public function test_the_sections_below_the_room_are_closed_details_and_the_panel_is_outside_them(): void
    {
        $this->assertSame([], $this->sectionDefects($this->floorPage()));
    }

    /**
     * card#11045 PR-A: the header's building counts are the lobby's `fleetTotals()` — `fleet.seats_total`
     * and `fleet.seats_live` read from the wire, never recounted (§ 4.1 row 3, AT-D3-15) — carried on the
     * status strip the page already paints, and painted into `#floor-fleet-counts`.
     */
    public function test_the_header_counts_are_the_lobbys_totals_never_recounted(): void
    {
        $this->assertSame([], $this->countDefects($this->pageJs()));
    }

    /** § 4.5 (card#11795): the entry performs the ride the screen decides, and the arrival the layout records. */
    public function test_the_entry_performs_the_ride_and_its_arrival(): void
    {
        $this->assertSame([], $this->rideDefects($this->pageJs(), $this->floorPage()));
    }

    /**
     * card#12113: the floor's cab is the one partial both pages include — the view includes it under the `floor` prefix
     * and declares no cab of its own, and the dialog the page serves is the partial's, byte for byte.
     */
    public function test_the_cab_is_the_shared_partial_under_the_floors_prefix(): void
    {
        $this->assertSame([], $this->partialDefects($this->floorView(), $this->floorPage()));
    }

    /** § 4.5 (card#11795): the departing page's one `pageswap` rule, run under `node`. */
    public function test_the_pageswap_rule_lets_a_transition_through_only_for_a_cab_leaving(): void
    {
        $this->assertSame([], $this->skipDefects($this->rideArrivalJs()));
    }

    public function test_the_page_serves_the_entry_as_a_module_and_every_import_resolves(): void
    {
        $html = $this->floorPage();

        $this->assertStringContainsString('type="module"', $html);
        $this->assertStringContainsString('/js/floor/main.js', $html, 'the page does not load the floor entry');
        $this->assertStringContainsString('data-floor="aimla"', $html, 'the route did not hand the page its floor segment');
        $this->assertGreaterThan(0, $this->assertEveryRelativeImportResolves($this->moduleDir()),
            'no relative import was found — the check measured nothing');
    }

    /** § 4.4: the route is inside the `auth` + `mfa` group, as the lobby is. */
    public function test_the_route_is_behind_login_and_the_second_factor(): void
    {
        $this->get('/floor/aimla')->assertRedirect(route('login'));
        $this->actingAs(User::factory()->twoFactorUnenrolled()->create())
            ->get('/floor/aimla')
            ->assertRedirect(route('two-factor.enroll'));
    }

    public function test_the_entry_constructs_the_protocol_with_its_recovery_and_the_log_with_section_12s_bound(): void
    {
        $this->assertSame([], $this->bindingDefects($this->pageJs()));
    }

    /**
     * § 4.4 (card#13117): the address bar reads the DRAWN floor's key — so `/floor/The-Nook`, which the screen resolves
     * by lowering it, is replaced by `/floor/the-nook` — and every link the page builds carries that key too.
     */
    public function test_the_address_bar_and_the_desk_links_carry_the_drawn_floors_key(): void
    {
        $this->assertSame([], $this->routeDefects($this->pageJs()));

        // The control: the segment as served, which leaves a typed spelling in the bar.
        $served = str_replace('return lastFrame?.floor?.key ?? root.dataset.floor;', 'return root.dataset.floor;', $this->pageJs());
        $this->assertNotSame($served, $this->pageJs());
        $this->assertNotSame([], $this->routeDefects($served), 'CONTROL (the bar keeping the typed segment) did not bite');
    }

    /** @return list<string> */
    private function routeDefects(string $js): array
    {
        $needles = [
            'return lastFrame?.floor?.key ?? root.dataset.floor;',
            '    const route = routeOf(floorSegment(), frame.seat);',
            "        link.href = routeOf(floorSegment(), desk.seat_id);",
        ];

        return array_values(array_filter($needles, fn (string $needle) => ! str_contains($js, $needle)));
    }

    /** § 2.5: the 1 s tick moves the breaks on before the scene it redraws is read, so no render has to. */
    public function test_the_age_tick_advances_the_screen_before_it_reads_the_scene(): void
    {
        $ticks = static fn (string $js): bool => preg_match(
            '/startAgeTicker\(screen\.desks, clock, window, \(readouts\) => \{(?:(?!\n    \}\);).)*\n\s+screen\.advance\(\);(?:(?!\n    \}\);).)*screen\.sceneView\(/s', $js) === 1;

        $this->assertTrue($ticks($this->pageJs()), 'the tick redraws the scene without moving the breaks on');
        $this->assertFalse($ticks(str_replace('            screen.advance();', '', $this->pageJs())), 'CONTROL: the tick without its advance');
    }

    /** @return array<string, string> */
    private function wiringDefects(string $html, string $js): array
    {
        $declared = $this->declaredIds($html);
        $addressed = array_values(array_unique(array_merge(
            $this->addressedIds($js),
            $this->painterIds($this->painterJs()),
            $this->cabIds($js, $this->ridePageJs()),
            $this->healthIds($js, 'the floor page', 'floor'),
        )));
        sort($addressed);

        $this->assertGreaterThan(10, count($declared), 'the page declares almost no floor elements — the parse has stopped reading it');
        $this->assertGreaterThan(10, count($addressed), 'the entry addresses almost no elements — the parse has stopped reading the page\'s wiring');

        $defects = [];
        $undeclared = array_values(array_diff($addressed, $declared));
        $unwritten = array_values(array_diff($declared, $this->accountedFor($html, $addressed)));

        if ($undeclared !== []) {
            $defects['undeclared'] = 'the page\'s wiring writes into elements the page does not declare: '.implode(', ', $undeclared);
        }

        if ($unwritten !== []) {
            $defects['unwritten'] = 'the page declares elements nothing writes into: '.implode(', ', $unwritten);
        }

        return $defects;
    }

    /**
     * § 4.5's ride, as the entry wires it (card#11795). Each key is one property a page that rides must keep.
     *
     * @return array<string, string>
     */
    private function rideDefects(string $js, string $html): array
    {
        $defects = [];
        // The entry and the performer both pages share (card#12113), read as one: every needle below is in one of them.
        $code = (string) preg_replace('/^\s*(\/\/|\*|\/\*\*).*$/m', '', $js."\n".$this->ridePageJs());

        foreach (['floor-cab', 'floor-cab-heading', 'floor-cab-stops', 'floor-cab-status', 'floor-cab-feed', 'floor-cab-layout', 'floor-cab-doors', 'floor-cab-panel'] as $id) {
            if (! str_contains($html, 'id="'.$id.'"')) {
                $defects['cab'] = "the view declares no #{$id}";
            }
        }

        if (preg_match('/<dialog id="floor-cab"/', $html) !== 1) {
            $defects['cab'] = 'the cab is not a <dialog>';
        }

        if (preg_match('/<html\b[^>]*\bdata-ride-reveals\b/', $html) !== 1) {
            $defects['declared'] = 'the floor view does not declare data-ride-reveals on <html>';
        }

        $wired = [
            'press' => ['ride: () => cab.act(screen.ride()),'],
            // The entry wires the shared performer under its own prefix, with the last painted frame's ride.
            'performer' => ["import { ridePage } from '../wire/ride-page.js';", "const cab = ridePage({\n        prefix: 'floor',", '    lastRide: () => lastFrame?.ride ?? null,'],
            'performed' => ['    cab.perform({'],
            'cancel' => ["cab.addEventListener('cancel', (event) => {", 'act(screen().escape(event.cancelable));'],
            'cancel-reask' => ['outbound = skipUnlessCabLeaving(outbound, lastRide());'],
            'pageswap' => ["import { skipUnlessCabLeaving } from './ride-arrival.js';",
                "window.addEventListener('pageswap', (event) => {\n        outbound = skipUnlessCabLeaving(event.viewTransition, lastRide());\n    });"],
            'pageshow' => ["window.addEventListener('pageshow', (event) => {", 'act(screen().returned());'],
            'arrival' => ['const rideArrival = arrival(html, performance.now());', 'screen.arriveByRide(rideArrival);'],
            'lobby' => ["const lobbyHref = document.querySelector('a.floor-home').href;", '    lobby_href: lobbyHref,'],
            'navigation' => ['window.location.assign(ride.route);'],
            'wake' => ['    wake: requestRender,'],
        ];

        foreach ($wired as $key => $needles) {
            foreach ($needles as $needle) {
                if (! str_contains($code, $needle)) {
                    $defects[$key] = "the entry does not wire the ride's {$key} (`{$needle}` is missing)";
                }
            }
        }

        // One `pageswap` listener, and none on `pagehide`: nothing on the unload path changes the DOM (R3-2).
        if (substr_count($code, "addEventListener('pageswap'") !== 1) {
            $defects['pageswap-dom'] = 'the entry registers '.substr_count($code, "addEventListener('pageswap'").' pageswap listeners — exactly one, the skip rule';
        }

        if (str_contains($code, "'pagehide'")) {
            $defects['pagehide'] = 'the entry listens on pagehide';
        }

        // One timer site for the ride, and no browser timer of the page's own beside `timers`.
        if (substr_count($code, 'timers.after(') !== 1 || preg_match_all('/window\.setTimeout\(/', $code) !== 1) {
            $defects['timer'] = 'the ride does not arm its one timer at one site through `timers` (count `timers.after(` and `window.setTimeout(`)';
        }

        // The arrival is handed to the screen before the client starts (before any render can be asked for).
        if (strpos($code, 'screen.arriveByRide(') === false || strpos($code, 'screen.arriveByRide(') > strpos($code, 'client.start();')) {
            $defects['arrival'] = 'the screen is not told of the arrival before the client starts';
        }

        // The hold ends on the first drawn scene and on nothing else: one call, guarded by that member alone.
        if (substr_count($code, 'revealed(') !== 1) {
            $defects['reveal-site'] = 'revealed() is called at '.substr_count($code, 'revealed(').' sites — one, in paint';
        }

        if (! str_contains($code, "        if (frame.scene !== null) {\n            revealed(html);\n        }\n")) {
            $defects['reveal'] = 'revealed() is not called under `frame.scene !== null` alone';
        }

        // The ride's navigation is `location.assign`, never a history entry the page pushes itself.
        if (preg_match('/pushState\([^)]*ride/', $code) === 1) {
            $defects['navigation'] = 'the ride pushes a history entry';
        }

        return $defects;
    }

    /**
     * `skipUnlessCabLeaving()` under `node`: a transition kept only for `leaving` with the cab open, skipped once
     * otherwise, and the rule's text names no document, dialog or painter member.
     *
     * @return array<string, string>
     */
    private function skipDefects(string $source): array
    {
        $defects = [];
        $body = preg_match('/export function skipUnlessCabLeaving\([^)]*\) \{(.*?)\n\}/s', $source, $m) === 1 ? $m[1] : '';

        $this->assertNotSame('', $body, 'ride-arrival.js has no skipUnlessCabLeaving() this check can read');

        if (preg_match('/\b(document|dialog|painter|querySelector|getElementById)\b/', $body, $hit) === 1) {
            $defects['dom'] = "the rule reads `{$hit[1]}` — the cab's state is the frame's";
        }

        $dir = (string) tempnam(sys_get_temp_dir(), 'ride');
        unlink($dir);
        mkdir($dir);
        file_put_contents($dir.'/ride-arrival.js', $source);
        $script = 'globalThis.document = { querySelector: () => ({ open: true }) };'
            .'const m = await import('.json_encode('file://'.$dir.'/ride-arrival.js').');'
            .'const cases = [["leaving","open"],["leaving","closed"],["chosen","open"],["entering","open"],["inside","open"],["staying","open"],["arriving","open"],[null,null]];'
            .'console.log(JSON.stringify(cases.map(([phase, cab]) => { let skips = 0; const t = { skipTransition() { skips++; } };'
            .' const kept = m.skipUnlessCabLeaving(t, phase === null ? null : { phase, cab }); return [phase, cab, skips, kept === t]; })))';
        $out = shell_exec('node --input-type=module -e '.escapeshellarg($script).' 2>&1');
        array_map('unlink', glob($dir.'/*') ?: []);
        rmdir($dir);

        $rows = json_decode((string) $out, true);
        $this->assertIsArray($rows, "node could not run the rule: {$out}");

        foreach ($rows as [$phase, $cab, $skips, $kept]) {
            $keep = $phase === 'leaving' && $cab === 'open';

            if ($skips !== ($keep ? 0 : 1) || $kept !== $keep) {
                $defects["{$phase}/{$cab}"] = "with ride {phase: {$phase}, cab: {$cab}} the rule skipped {$skips} time(s) and ".($kept ? 'kept' : 'did not keep').' the transition';
            }
        }

        return $defects;
    }

    private function rideArrivalJs(): string
    {
        return (string) file_get_contents($this->jsRoot().'/wire/ride-arrival.js');
    }

    /** @return array<string, string> */
    private function bindingDefects(string $js): array
    {
        return [...$this->livePageDefects($js), ...$this->pageLogDefects($js)];
    }

    /** @return array<string, string> */
    private function cameraDefects(string $js): array
    {
        $defects = [];
        $wired = [
            // … read off the drawing's own box and re-read on every change of it (card#11045 PR-A, MAJOR-A).
            'surface' => ['surface: surface(),', 'view.resize(surface())', 'screen.resize(surface);', "const box = el('floor-drawing');",
                'return { width: box.clientWidth, height: box.clientHeight };', 'new ResizeObserver(() => {', '}).observe(stage);'],
            // … and the camera as it stands, so the wheel is the page's scroll while it frames nothing (card#7343 r3b).
            // card#11045: the wheel's two acts (a plain wheel's pan, a Ctrl+wheel's zoom) and the touch pinch.
            'wheel' => ["import { cameraGestures } from '../wire/camera-gestures.js';", 'cameraGestures(stage, { pan: screen.pan, zoom: screen.zoom, pinch: screen.pinch, drag: screen.drag, camera: screen.camera }, show);'],
            'pinch' => ["import { cameraGestures } from '../wire/camera-gestures.js';", 'cameraGestures(stage, { pan: screen.pan, zoom: screen.zoom, pinch: screen.pinch, drag: screen.drag, camera: screen.camera }, show);'],
            'drag' => ["import { cameraGestures } from '../wire/camera-gestures.js';", 'cameraGestures(stage, { pan: screen.pan, zoom: screen.zoom, pinch: screen.pinch, drag: screen.drag, camera: screen.camera }, show);'],
            'resize' => ["screen.resize(surface);\n                    show(screen.camera());\n"],
            // … and the camera as it stands, so every key is the browser's while it frames nothing (card#7343 r4b).
            'keyboard' => ["import { cameraKeys, offerKeys } from '../wire/camera-keys.js';", 'cameraKeys(stage, zoomButtons, view.keys.acts, view.show);',
                'keys: { acts: { zoomStep: screen.zoomStep, drag: screen.drag, camera: screen.camera } },'],
            // … and the zoom buttons, *Fit the floor*, the gesture hint (card#11045) and the drawing's keys and
            // tab stop offered from each frame's camera (card#7343 r4b, comment 7692).
            'buttons' => ["const zoomButtons = { zoomIn: el('floor-zoom-in'), zoomOut: el('floor-zoom-out'), fit: el('floor-fit'), hint: el('floor-hint') };",
                "    offerKeys(el('floor-drawing'), zoomButtons, frame.camera, view.keys.shortcuts);"],
            'fit' => ["el('floor-fit').addEventListener('click'", 'screen.fitFloor()'],
        ];

        foreach ($wired as $act => $needles) {
            foreach ($needles as $needle) {
                if (! str_contains($js, $needle)) {
                    $defects[$act] = "the entry does not wire the {$act} to the screen's camera (`{$needle}` is missing)";
                }
            }
        }

        // One gesture wiring for both pages (card#7343 r1): a pointer, wheel or drag listener here is a copy.
        if (preg_match("/addEventListener\\('(wheel|pointerdown|pointermove|pointerup|pointercancel|dragstart)'/", $js, $m) === 1) {
            $defects['gestures'] = "the entry wires a {$m[1]} of its own beside wire/camera-gestures.js";
        }

        // And one key wiring (card#7343 r2-2): a keydown listener, or a zoom step of the entry's own, is a copy.
        if (preg_match("/addEventListener\\('keydown'|\\.zoomStep\\(/", $js, $m) === 1) {
            $defects['keys'] = "the entry wires `{$m[0]}` of its own beside wire/camera-keys.js";
        }

        return $defects;
    }

    /** @return array<string, string> */
    private function exposureDefects(string $html, string $painter): array
    {
        $defects = [];

        if (preg_match('/<div id="floor-drawing"([^>]*)>/', $html, $m) !== 1) {
            return ['focus' => 'the page declares no #floor-drawing'];
        }

        // card#7343 comment 7692 item 1: `offerKeys()` makes the drawing a tab stop once its camera frames the
        // floor, and the markup starts with it withdrawn — the early return `offerKeys()` takes reads that.
        if (str_contains($m[1], 'tabindex')) {
            $defects['focus'] = 'the drawing is a tab stop in the markup, before any camera frames it — `offerKeys()` offers it';
        }

        if (preg_match('/<button type="button" id="floor-fit"([^>]*)>/', $html, $fit) !== 1 || preg_match('/(^|\s)hidden(\s|$)/', $fit[1]) !== 1) {
            $defects['fit'] = 'Fit the floor is shown in the markup, before any camera frames the floor — `offerKeys()` offers it';
        }

        // card#11045: the gesture hint names the camera's gestures, untrue until a camera frames the floor.
        if (preg_match('/<p id="floor-hint"([^>]*)>/', $html, $hint) !== 1 || preg_match('/(^|\s)hidden(\s|$)/', $hint[1]) !== 1) {
            $defects['hint'] = 'the gesture hint is shown in the markup, before any camera frames the floor — `offerKeys()` offers it';
        }

        if (str_contains($m[1], 'role="img"')) {
            $defects['drawing'] = 'the drawing is an image — its desks are presentational';
        }

        if (preg_match("/svg = node\\('svg', \\{[^}]*role: '(\\w+)'/", $painter, $r) !== 1 || $r[1] === 'img') {
            $defects['painter'] = 'the painter\'s <svg> is an image (or states no role) — its desks are presentational';
        }

        if (! str_contains($painter, 'onPress(group, () => select(desk.seat_id));') || ! str_contains($this->cabPaintJs(), "if (event.key === 'Enter' || event.key === ' ') {")) {
            $defects['activate'] = 'a desk is not pressed by `cab-paint.js`\'s `onPress()`, or that answers Enter alone — a role="button" also answers Space';
        }

        // The painter rebuilds the <svg> on every paint: the focused desk's key is noted before the
        // rebuild and focus is put back on the rebuilt desk after it, or a keyboard user on a desk
        // drops to the page's body at the next render — and only when the keyboard WAS inside the
        // drawing, or every repaint would pull focus off whatever else on the page the viewer is on.
        $noted = strpos($painter, 'const focusedKey = host.contains(document.activeElement)');
        $rebuilt = strpos($painter, 'host.replaceChildren(svg);');
        $guarded = strpos($painter, 'if (focusedKey !== null) {');
        $restored = strpos($painter, 'svg.querySelector(`[data-key="${CSS.escape(focusedKey)}"]`) ?? host).focus(');

        if ($noted === false || $rebuilt === false || $guarded === false || $restored === false
            || ! ($noted < $rebuilt && $rebuilt < $guarded && $guarded < $restored)) {
            $defects['refocus'] = 'the painter does not put focus back on the desk it rebuilt — noted before `host.replaceChildren(svg)`, and `.focus(` called on the rebuilt desk (or the drawing) after it, under `if (focusedKey !== null)`';
        }

        return $defects;
    }

    /** @return array<string, string> */
    private function sectionDefects(string $html): array
    {
        $dom = new \DOMDocument;
        $previous = libxml_use_internal_errors(true);
        $dom->loadHTML($html);
        libxml_clear_errors();
        libxml_use_internal_errors($previous);

        $defects = [];
        $sections = ['floor-desks', 'floor-overflow', 'floor-log'];

        foreach ($sections as $id) {
            $root = $dom->getElementById($id);
            $details = $root === null ? null : $this->ancestor($root, 'details');

            if ($details === null) {
                $defects[$id] = "#{$id} is not inside a <details>";

                continue;
            }

            if ($details->hasAttribute('open')) {
                $defects[$id] = "#{$id}'s <details> is open by default";
            }

            $summary = null;

            foreach ($details->childNodes as $child) {
                if ($child instanceof \DOMElement && $child->tagName === 'summary') {
                    $summary = $child;

                    break;
                }
            }

            $heading = $root->getAttribute('aria-labelledby');

            if ($summary === null || $heading === '' || ! $this->contains($summary, $heading)) {
                $defects[$id] = "#{$id}'s heading (#{$heading}) is not in its <details>' <summary>";
            }
        }

        foreach (['floor-panel', 'floor-drawing', 'floor-camera'] as $id) {
            $node = $dom->getElementById($id);

            if ($node === null || $this->ancestor($node, 'details') !== null) {
                $defects[$id === 'floor-panel' ? 'panel' : $id] = "#{$id} is missing or inside a <details>";
            }
        }

        return $defects;
    }

    private function ancestor(\DOMNode $node, string $tag): ?\DOMElement
    {
        for ($at = $node->parentNode; $at !== null; $at = $at->parentNode) {
            if ($at instanceof \DOMElement && $at->tagName === $tag) {
                return $at;
            }
        }

        return null;
    }

    private function contains(\DOMElement $node, string $id): bool
    {
        foreach ($node->getElementsByTagName('*') as $child) {
            if ($child->getAttribute('id') === $id) {
                return true;
            }
        }

        return false;
    }

    /** @return array<string, string> */
    private function countDefects(string $js): array
    {
        $defects = [];

        if (! str_contains($js, "say('floor-fleet-counts', `building: \${strip.totals}`);")) {
            $defects['paint'] = 'the entry does not paint the strip\'s totals into #floor-fleet-counts';
        }

        $dir = $this->moduleDir();
        $script = 'const s = await import('.json_encode('file://'.$dir.'/status-strip.js').');'
            .'const l = await import('.json_encode('file://'.dirname($dir).'/lobby/lobby-model.js').');'
            .'const feed = { reload_required: false, signed_out: null, mode: "open", silent: false, last_message: null, connected: false, resyncs: 0 };'
            .'const fleets = [{ seats_total: 9, seats_live: 8 }, { seats_total: 2, seats_live: 0 }, { db: "down" }, null];'
            .'console.log(JSON.stringify(fleets.map((f) => [s.statusStrip(feed, f).totals, l.fleetTotals(f)])));';

        foreach ($this->evaluated($script, 'the status strip') as [$strip, $lobby]) {
            if ($strip !== $lobby) {
                $defects['totals'] = "the strip's totals read `{$strip}` where the lobby's read `{$lobby}`";
            }
        }

        return $defects;
    }

    private function floorPage(): string
    {
        return $this->actingAs(User::factory()->twoFactorConfirmed()->create())
            ->get('/floor/aimla')
            ->assertOk()
            ->getContent() ?: '';
    }

    /** The shared ride performer (card#12113), `wire/ride-page.js`. */
    private function ridePageJs(): string
    {
        return (string) file_get_contents($this->jsRoot().'/wire/ride-page.js');
    }

    /**
     * The floor view's own source, before Blade renders it: the page's body, which both floor routes' views include
     * (`partials/floor-page.blade.php`, card#13033 stage 2 slice 4) — the cab is included there, once.
     */
    private function floorView(): string
    {
        return (string) file_get_contents(resource_path('views/partials/floor-page.blade.php'));
    }

    /**
     * The cab ids the performer addresses for the prefix the entry wires it under: `cabIds()` run under `node` over the
     * performer's source as handed in (a control's), the prefix read off the entry's `ridePage({ prefix: … })`.
     *
     * @return list<string>
     */
    private function cabIds(string $js, string $performer): array
    {
        if (preg_match("/ridePage\\(\\{\\s*prefix: '([a-z]+)',/", $js, $m) !== 1) {
            return [];
        }

        $dir = (string) tempnam(sys_get_temp_dir(), 'ridepage');
        unlink($dir);
        mkdir($dir);
        file_put_contents($dir.'/ride-page.js', (string) preg_replace('/^import .*$/m', '', $performer));
        $script = 'const m = await import('.json_encode('file://'.$dir.'/ride-page.js').'); console.log(JSON.stringify(Object.values(m.cabIds('.json_encode($m[1]).'))));';
        $out = shell_exec('node --input-type=module -e '.escapeshellarg($script).' 2>&1');
        array_map('unlink', glob($dir.'/*') ?: []);
        rmdir($dir);

        $ids = json_decode((string) $out, true);
        $this->assertIsArray($ids, "node could not read the performer's cab ids: {$out}");

        return $ids;
    }

    /**
     * card#12113: the view includes the shared cab partial under the `floor` prefix and declares no cab markup of its own,
     * and the page serves exactly the partial's dialog.
     *
     * @return array<string, string>
     */
    private function partialDefects(string $view, string $page): array
    {
        $defects = [];

        if (substr_count($view, "@include('partials.ride-cab', ['prefix' => 'floor'])") !== 1 || preg_match('/<dialog\b/', $view) === 1) {
            $defects['partial'] = 'the floor view does not include the shared cab partial once under the floor prefix, or declares a cab of its own';
        }

        $squash = static fn (string $html): string => trim((string) preg_replace('/\s+/', ' ', $html));
        $partial = $squash(view('partials.ride-cab', ['prefix' => 'floor'])->render());

        if (preg_match('/<dialog id="floor-cab".*?<\/dialog>/s', $page, $served) !== 1 || $squash($served[0]) !== $partial) {
            $defects['served'] = 'the page does not serve the cab partial\'s dialog as the partial renders it';
        }

        return $defects;
    }

    /**
     * The floor page's wiring as one entry: `main.js`, the hoisted page it calls and the 2-D renderer it hands that page
     * (card#13033 stage 2 slice 2) — every needle in this file is in one of the three.
     */
    private function pageJs(): string
    {
        return implode("\n", array_map(fn (string $file): string => (string) file_get_contents($this->moduleDir().'/'.$file),
            ['main.js', 'floor-page.js', 'painter-renderer.js']));
    }

    private function painterJs(): string
    {
        return (string) file_get_contents($this->moduleDir().'/painter.js');
    }

    private function cabPaintJs(): string
    {
        return (string) file_get_contents($this->moduleDir().'/cab-paint.js');
    }

    /**
     * Every `floor-*` id the painter addresses — it finds its own drawing element.
     *
     * @return list<string>
     */
    private function painterIds(string $painter): array
    {
        preg_match_all("/getElementById\(\s*'(floor-[a-z-]+)'/", $painter, $m);

        $this->assertNotSame([], $m[1], 'the painter addresses no element — the parse has stopped reading painter.js');

        return $m[1];
    }

    /** @return array<string, string> */
    private function painterDefects(string $js): array
    {
        return str_contains($js, "import { createPainter } from './painter.js';")
            && str_contains($js, "import { loadArt, measurer } from './painter.js';")
            && preg_match('/=\s*createPainter\(/', $js) === 1
            ? []
            : ['painter' => 'the entry does not construct the room drawing\'s painter from floor/painter.js'];
    }

    /** @return list<string> */
    private function declaredIds(string $html): array
    {
        preg_match_all('/id="(floor-[a-z-]+)"/', $html, $m);

        $ids = array_values(array_unique($m[1]));
        sort($ids);

        return $ids;
    }

    /**
     * Every `floor-*` id the page's wiring addresses: the literals its three helpers name, plus the family it
     * builds from the lobby model's indicator keys — derived from the model, never listed.
     *
     * @return list<string>
     */
    private function addressedIds(string $js): array
    {
        preg_match_all("/(?:el|say|list)\(\s*'(floor-[a-z-]+)'/", $js, $m);
        $ids = $m[1];

        $this->assertSame(1, preg_match_all('/`floor-\$\{[A-Za-z0-9_.]+\}`/', $js),
            'the page\'s wiring builds element ids from a template in a number of places this parser does not know');

        foreach ($this->indicatorKeys() as $key) {
            $ids[] = 'floor-'.$key;
        }

        $ids = array_values(array_unique($ids));
        sort($ids);

        return $ids;
    }

    /** @return list<string> */
    private function indicatorKeys(): array
    {
        $model = dirname($this->moduleDir()).'/lobby/lobby-model.js';
        $script = 'const m = await import('.json_encode('file://'.$model).');'
            .'console.log(JSON.stringify(m.indicators({}).map((i) => i.key)));';

        return $this->evaluated($script, 'the lobby model');
    }
}
