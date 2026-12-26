<?php

namespace Tests\Feature\Floor;

use Tests\Feature\Support\DrivesAShippedClientModule;
use Tests\TestCase;

/**
 * **The camera's page wire — one for every page with a camera.** `docs/design/FLOOR.md` Appendix B rows 15
 * and 16 (card#7343 r1, r2): `wire/camera-gestures.js`, the wheel, the drag and the touch pinch, and `wire/camera-keys.js`,
 * the keyboard and the zoom buttons, which the floor and the lobby wire to their screen's camera acts; and
 * `wire/camera-view.js`, how each page shows the camera — at once, or as a glide. The gestures and the keys each take
 * an option (the wheel's point, the keys' shortcuts), and the legs that pass none hold the callers that pass none.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ THE SHIPPED MODULES, UNDER `node`, WITH STAND-IN ELEMENTS AND A STUBBED FRAME CLOCK
 * (`camera-wire-probe.mjs`). These files were exercised by nothing until this: the gestures and the keys
 * lived inline in the floor page's DOM entry (and the gestures in the lobby's too), checked only as source
 * lines by the pages' wiring tests, and the glide was the browser's frame clock. Each defect below is
 * planted in the shipped file and watched red — the floor's own keyboard and zoom-button checks among
 * them, moved here with the code they check (card#7343 r2-2).
 *
 * ⛔ THE WHEEL CHOOSES BY `ctrlKey`, AND TWO FINGERS PINCH (§ 4.5, the operator's ruling of 2026-10-01 on
 * card#11045): a plain wheel is the screen's `pan()` with its `deltaX`, `deltaY` and `deltaMode`; a
 * Ctrl+wheel its `zoom()` about the cursor with its `deltaY` and `deltaMode`; either taken from the page. A
 * second finger down while a press is held pinches — each move a `pinch()` about the fingers' midpoint, both
 * pointers captured, the gesture no click — and when one lifts the other drags on. A plain wheel the
 * screen's pan answers it did not consume — the camera at its edge (Q3) — is left to the page, untouched.
 * Safari's trackpad pinch, its own `gesture*` events (card#11045 PR-C), is a `pinch()` about the cursor by
 * each scale over the last, taken from the page so Safari sends no Ctrl+wheel after it; a touch pinch iOS
 * also reports as gesture events zooms once, by its pointers; and a lobby mid-ride takes the gesture as it
 * takes the wheel. Each rule is planted out in the shipped module and watched red.
 *
 * ⛔ NOTHING FRAMED, NOTHING TAKEN (card#7343 r4b, the seat's ruling, widening r3b's on the wheel): over a
 * drawing whose camera frames nothing — the uncomposed lobby, whose list flows in the page — every event is
 * left to the browser: the wheel, a `dragstart`, a press and its `user-select`, a second finger's pinch, the move's capture and pan,
 * the click after a drag, and the arrow and zoom keys, a capture a pan took being released at the move;
 * and nothing of the camera is offered — the zoom buttons, the page's framing control and its gesture hint hidden, the
 * drawing no tab stop and naming no `aria-keyshortcuts` — with an unchanged offer written nowhere
 * (`offerKeys()`; card#7343 comment 7692). Each gate is planted out alone and watched red on its own
 * step of `unframedDefects()`, and planted always-shut and watched red on the framed checks, which are the
 * controls that a framed drawing keeps every behaviour.
 *
 * ⛔ A PRESS NEVER DRAGS AN ELEMENT OUT AND NEVER SELECTS TEXT (card#7343 r2-3): a `dragstart` in the
 * drawing is refused, and the drawing is `user-select: none` from a primary press until it ends — and
 * selectable again after, however it ended.
 *
 * ⛔ AN INTERRUPTED GLIDE STOPS WHERE IT IS — the floor's fit, the lobby's *Fit the lobby* and its focus glides alike.
 *
 * ⛔ A GESTURE OVER AN ELEMENT THAT DECLARES IT SCROLLS IS ITS OWN WHILE IT CAN MOVE (card#12113, § 4.1's directory):
 * the wheel, and the drag decided at its first move and kept — `scrollerDefects()`.
 *
 * ⛔ THE WIRES' OPTIONS, EACH DEFAULTING TO WHAT THE FLOOR AND THE LOBBY DO: the plain wheel hands
 * `pan()` the cursor beside its deltas; `offerKeys()` names the shortcuts a page gives it. The legs above, which pass none
 * of them, are the controls that the floor and the lobby see no change.
 *
 * ⚠ WHAT THIS DOES NOT HOLD: that a browser delivers these events to these listeners, honours
 * `user-select` (or its WebKit-prefixed form), or paints what is applied — card#11045 PR-B drove the pages
 * in headless Chromium by hand, and card#11045 PR-C dispatched synthetic `gesture*` events in a headless
 * browser — never a real trackpad, touch screen, Mac Safari or iPhone; nor that Safari, as WebKit's own
 * layout test holds, sends no Ctrl+wheel after a prevented gesture event; the pages' wiring tests
 * hold that each page hands its drawing, its zoom buttons and its screen's acts to `cameraGestures()` and
 * `cameraKeys()`, and grows no copy of either beside them.
 */
class TheCameraWireIsOneForEveryPageTest extends TestCase
{
    use DrivesAShippedClientModule;

    protected function moduleDir(): string
    {
        return realpath(__DIR__.'/../../../public/js/wire')
            ?: $this->fail('server/public/js/wire does not exist');
    }

    protected function probeScript(): string
    {
        return __DIR__.'/camera-wire-probe.mjs';
    }

    // ── The glide ──────────────────────────────────────────────────────────────────────────────

    /** A glide interrupted — by a show, as a wheel, a drag or a resize shows, or by another glide — stops where it is. */
    public function test_green_a_glide_interrupted_stops_where_it_is(): void
    {
        $log = $this->glideLog([['op' => 'glide', 'ms' => 850], ['op' => 'frame', 'ms' => 100], ['op' => 'show'], ['op' => 'frame', 'ms' => 1000]]);

        $this->assertSame([['applied' => 'from'], ['applied' => 'between'], ['applied' => 'other']], $log);

        $other = $this->glideLog([['op' => 'glide', 'ms' => 850], ['op' => 'frame', 'ms' => 100], ['op' => 'glide_other', 'ms' => 0], ['op' => 'frame', 'ms' => 1000]]);

        $this->assertSame([['applied' => 'from'], ['applied' => 'between'], ['applied' => 'from'], ['applied' => 'other']], $other);
    }

    /** A glide that runs its length ends on its destination, and a cut (reduced motion) is there at once. */
    public function test_green_a_glide_ends_on_its_destination_whether_it_glides_or_cuts(): void
    {
        $glided = $this->glideLog([['op' => 'glide', 'ms' => 850], ['op' => 'frame', 'ms' => 400], ['op' => 'frame', 'ms' => 500], ['op' => 'frame', 'ms' => 500]]);

        $this->assertSame([['applied' => 'from'], ['applied' => 'between'], ['applied' => 'to']], $glided);
        $this->assertSame([['applied' => 'from'], ['applied' => 'to']], $this->glideLog([['op' => 'glide', 'ms' => 0]]));
    }

    /**
     * The camera a render draws with (`current()`): a glide in flight keeps its step, and once it has run its length, or
     * was interrupted, or cut, the render's own camera stands.
     */
    public function test_green_a_render_keeps_a_glide_in_flight_and_no_other(): void
    {
        $this->assertSame([], $this->currentDefects());
    }

    // ── The wires' options: the wheel's point, the keys ──

    /** The plain wheel hands the cursor on the drawing to `pan()` beside its deltas — the deltas first, as before. */
    public function test_green_the_plain_wheel_hands_pan_its_point(): void
    {
        $this->assertSame([], $this->panPointDefects());
    }

    /** `offerKeys()` given the keys a page advertises names exactly those — and withdraws them as it withdraws the default. */
    public function test_green_the_keys_a_page_advertises_are_the_ones_named(): void
    {
        $this->assertSame([], $this->shortcutDefects());
    }

    /** @return list<string> */
    private function currentDefects(): array
    {
        $read = ['op' => 'current'];
        $defects = [];

        foreach ([
            'glided' => [[$read, ['op' => 'glide', 'ms' => 850], ['op' => 'frame', 'ms' => 400], $read, ['op' => 'frame', 'ms' => 500], $read],
                [['current' => 'from'], ['applied' => 'from'], ['applied' => 'between'], ['current' => 'between'], ['applied' => 'to'], ['current' => 'from']]],
            'cut' => [[['op' => 'glide', 'ms' => 0], $read],
                [['applied' => 'from'], ['applied' => 'to'], ['current' => 'from']]],
            'interrupted' => [[['op' => 'glide', 'ms' => 850], ['op' => 'frame', 'ms' => 100], ['op' => 'show'], $read],
                [['applied' => 'from'], ['applied' => 'between'], ['applied' => 'other'], ['current' => 'from']]],
        ] as $what => [$ops, $want]) {
            array_push($defects, ...$this->logDefects($this->glideLog($ops), $want, $what));
        }

        return $defects;
    }

    /** @return list<string> */
    private function panPointDefects(): array
    {
        $log = $this->probe(['gestures' => [['type' => 'wheel', 'clientX' => 110, 'clientY' => 220, 'deltaX' => -30, 'deltaY' => 120, 'deltaMode' => 0, 'ctrlKey' => false]], 'pan_point' => true])['log'];
        $want = [
            ['show' => ['act' => 'pan', 'delta' => ['deltaX' => -30, 'deltaY' => 120, 'deltaMode' => 0], 'point' => ['x' => 100, 'y' => 200]]],
            ['event' => 'wheel', 'default_prevented' => true, 'propagation_stopped' => false, 'user_select' => '', 'webkit_user_select' => ''],
        ];

        return $this->logDefects($log, $want, 'pan point');
    }

    /**
     * The wheel's two acts and Safari's pinch are each handed the input event's own `timeStamp` as their last argument —
     * the time an act that times a gesture reads its gap from.
     */
    public function test_green_each_wheel_and_pinch_act_is_handed_its_events_time(): void
    {
        $this->assertSame([], $this->eventTimeDefects());
    }

    /** @return list<string> */
    private function eventTimeDefects(): array
    {
        $log = $this->probe(['gestures' => [
            ['type' => 'wheel', 'clientX' => 110, 'clientY' => 220, 'deltaX' => 0, 'deltaY' => -40, 'deltaMode' => 0, 'ctrlKey' => false, 'timeStamp' => 1001],
            ['type' => 'wheel', 'clientX' => 110, 'clientY' => 220, 'deltaX' => 0, 'deltaY' => -40, 'deltaMode' => 0, 'ctrlKey' => true, 'timeStamp' => 1002],
            ['type' => 'gesturestart', 'scale' => 1, 'clientX' => 110, 'clientY' => 220, 'timeStamp' => 1003],
            ['type' => 'gesturechange', 'scale' => 2, 'clientX' => 110, 'clientY' => 220, 'timeStamp' => 1004],
        ], 'event_time' => true])['log'];
        $times = array_values(array_map(static fn (array $e) => ($e['show']['at'] ?? null), array_filter($log, static fn (array $e): bool => isset($e['show']))));

        return $times === [1001, 1002, 1004] ? [] : ['the acts were handed '.json_encode($times).' as their events\' times, not [1001, 1002, 1004]'];
    }

    /** @return list<string> */
    private function shortcutDefects(): array
    {
        $log = $this->probe(['offer' => [true, false, true], 'shortcuts' => '+ - ArrowLeft ArrowRight'])['log'];

        return $this->logDefects(array_map(static fn (array $e): array => ['framed' => $e['framed'], 'keyshortcuts' => $e['keyshortcuts']], $log),
            [['framed' => true, 'keyshortcuts' => '+ - ArrowLeft ArrowRight'], ['framed' => false, 'keyshortcuts' => null], ['framed' => true, 'keyshortcuts' => '+ - ArrowLeft ArrowRight']], 'shortcuts');
    }

    // ── The gestures ───────────────────────────────────────────────────────────────────────────

    public function test_green_the_gestures_reach_the_acts_as_both_pages_need_them(): void
    {
        $this->assertSame([], $this->gestureDefects());
    }

    // ── The edge (card#11045 Q3) ───────────────────────────────────────────────────────────────

    /**
     * A plain wheel the screen's pan did not consume — the camera at its edge — is the page's: no camera
     * shown and the default untouched, so the page scrolls on; a Ctrl+wheel there is still the zoom's.
     */
    public function test_green_a_wheel_the_pan_released_is_the_pages_scroll(): void
    {
        $this->assertSame([], $this->releasedDefects());
    }

    /** @return list<string> */
    private function releasedDefects(): array
    {
        $wheel = static fn (bool $ctrl): array => ['type' => 'wheel', 'clientX' => 110, 'clientY' => 220, 'deltaX' => 0, 'deltaY' => 120, 'deltaMode' => 0, 'ctrlKey' => $ctrl];
        $expected = [
            ['event' => 'wheel', 'default_prevented' => false, 'propagation_stopped' => false, 'user_select' => '', 'webkit_user_select' => ''],
            ['show' => ['act' => 'zoom', 'point' => ['x' => 100, 'y' => 200], 'delta' => ['deltaY' => 120, 'deltaMode' => 0]]],
            ['event' => 'wheel', 'default_prevented' => true, 'propagation_stopped' => false, 'user_select' => '', 'webkit_user_select' => ''],
        ];

        return $this->logDefects($this->probe(['gestures' => [$wheel(false), $wheel(true)], 'pan_consumed' => false])['log'], $expected, 'released wheel');
    }

    // ── An element that declares it scrolls (card#12113, FLOOR.md § 4.1) ─────────────────────────

    /**
     * AT-D3-21's building half: a wheel or a drag begun over the lobby's directory — an element inside the drawing that
     * declares it scrolls (`data-camera-scrolls`) — moves the directory while it can move that way and the camera once it
     * cannot; a Ctrl+wheel over it is the camera's zoom; a drag decides its owner at its first move and keeps it, so it
     * never flips from scrolling the list to panning the room half-way; and a drag that scrolled is no click either.
     * ⚠ Synthetic events: the touch half — a real finger, whose native scroll `touch-action: none` keeps out of the way —
     * is unverified until a real device has run it (§ 14 item 39(4)).
     */
    public function test_green_a_gesture_over_a_scroller_is_its_own_while_it_can_move(): void
    {
        $this->assertSame([], $this->scrollerDefects());
    }

    /** @return list<string> */
    private function scrollerDefects(): array
    {
        $wheel = static fn (bool $ctrl, int $dy, bool $over = true): array => ['type' => 'wheel', 'clientX' => 110, 'clientY' => 220, 'deltaX' => 0, 'deltaY' => $dy, 'deltaMode' => 0, 'ctrlKey' => $ctrl] + ($over ? ['over' => 'scroller'] : []);
        $down = static fn (int $x, int $y): array => ['type' => 'pointerdown', 'isPrimary' => true, 'button' => 0, 'clientX' => $x, 'clientY' => $y, 'pointerId' => 7, 'over' => 'scroller'];
        $move = static fn (int $x, int $y): array => ['type' => 'pointermove', 'buttons' => 1, 'clientX' => $x, 'clientY' => $y, 'pointerId' => 7];
        $up = ['type' => 'pointerup', 'pointerId' => 7];
        $entry = static fn (string $type, bool $prevented, int $top, string $select = ''): array => ['event' => $type, 'default_prevented' => $prevented, 'propagation_stopped' => false, 'user_select' => $select, 'webkit_user_select' => $select, 'scroll_top' => $top];
        $pan = static fn (int $dy): array => ['show' => ['act' => 'pan', 'delta' => ['deltaX' => 0, 'deltaY' => $dy, 'deltaMode' => 0]]];
        $drag = static fn (int $dx, int $dy): array => ['show' => ['act' => 'drag', 'dx' => $dx, 'dy' => $dy]];
        $defects = [];

        // The wheel: a list that can move down takes the notch, to its end, and then the room has it; at its top a notch
        // up is the room's; a Ctrl+wheel over it is the room's zoom whatever the list could do.
        $wheels = $this->probe(['gestures' => [$wheel(false, 100), $wheel(false, 100), $wheel(false, 100), $wheel(true, -120)],
            'scroller' => ['scrollTop' => 0, 'clientHeight' => 100, 'scrollHeight' => 300]])['log'];
        array_push($defects, ...$this->logDefects($wheels, [
            $entry('wheel', true, 100),
            $entry('wheel', true, 200),
            $pan(100),
            $entry('wheel', true, 200),
            ['show' => ['act' => 'zoom', 'point' => ['x' => 100, 'y' => 200], 'delta' => ['deltaY' => -120, 'deltaMode' => 0]]],
            $entry('wheel', true, 200),
        ], 'scroller wheel'));

        $top = $this->probe(['gestures' => [$wheel(false, -100)], 'scroller' => ['scrollTop' => 0, 'clientHeight' => 100, 'scrollHeight' => 300]])['log'];
        array_push($defects, ...$this->logDefects($top, [$pan(-100), $entry('wheel', true, 0)], 'scroller wheel at its top'));

        // The drag: begun over the list, moving up (the list scrolls down) — the list's, by the drag's own movement, kept
        // through a sideways move; released, its click is no click.
        $drags = $this->probe(['gestures' => [$down(100, 200), $move(100, 150), $move(100, 120), $move(160, 120), $up, ['type' => 'click']],
            'scroller' => ['scrollTop' => 0, 'clientHeight' => 100, 'scrollHeight' => 300]])['log'];
        array_push($defects, ...$this->logDefects($drags, [
            ['event' => 'pointerdown', 'default_prevented' => false, 'propagation_stopped' => false, 'user_select' => 'none', 'webkit_user_select' => 'none', 'scroll_top' => 0],
            ['capture' => 7],
            $entry('pointermove', false, 50, 'none'),
            $entry('pointermove', false, 80, 'none'),
            $entry('pointermove', false, 80, 'none'),
            $entry('pointerup', false, 80),
            ['event' => 'click', 'default_prevented' => true, 'propagation_stopped' => true, 'user_select' => '', 'webkit_user_select' => '', 'scroll_top' => 80],
        ], 'scroller drag'));

        // At its end the list cannot move down, so the same drag is the room's from its first move — and stays the room's.
        $atEnd = $this->probe(['gestures' => [$down(100, 200), $move(100, 150), $move(100, 120), $up],
            'scroller' => ['scrollTop' => 200, 'clientHeight' => 100, 'scrollHeight' => 300]])['log'];
        array_push($defects, ...$this->logDefects($atEnd, [
            ['event' => 'pointerdown', 'default_prevented' => false, 'propagation_stopped' => false, 'user_select' => 'none', 'webkit_user_select' => 'none', 'scroll_top' => 200],
            ['capture' => 7],
            $drag(0, -50),
            $entry('pointermove', false, 200, 'none'),
            $drag(0, -30),
            $entry('pointermove', false, 200, 'none'),
            $entry('pointerup', false, 200),
        ], 'scroller drag at its end'));

        // A drag begun over the list that moves mostly sideways is the room's, and stays the room's when it turns vertical.
        $sideways = $this->probe(['gestures' => [$down(100, 200), $move(150, 190), $move(150, 150), $up],
            'scroller' => ['scrollTop' => 0, 'clientHeight' => 100, 'scrollHeight' => 300]])['log'];
        array_push($defects, ...$this->logDefects($sideways, [
            ['event' => 'pointerdown', 'default_prevented' => false, 'propagation_stopped' => false, 'user_select' => 'none', 'webkit_user_select' => 'none', 'scroll_top' => 0],
            ['capture' => 7],
            $drag(50, -10),
            $entry('pointermove', false, 0, 'none'),
            $drag(0, -40),
            $entry('pointermove', false, 0, 'none'),
            $entry('pointerup', false, 0),
        ], 'sideways drag over the scroller'));

        // ⛔ AND OFF THE SCROLLER NOTHING CHANGED: a wheel over the drawing itself pans the room though a scroller exists.
        $off = $this->probe(['gestures' => [$wheel(false, 100, false)], 'scroller' => ['scrollTop' => 0, 'clientHeight' => 100, 'scrollHeight' => 300]])['log'];
        array_push($defects, ...$this->logDefects($off, [$pan(100), $entry('wheel', true, 0)], 'wheel off the scroller'));

        return $defects;
    }



    // ── The framing gate ───────────────────────────────────────────────────────────────────────

    /**
     * card#7343 r4b (the seat's ruling): a camera that frames nothing leaves every event to the browser.
     * The framed half — a framed drawing keeping every behaviour — is `gestureDefects()` and `keyDefects()`.
     */
    public function test_green_over_a_drawing_that_frames_nothing_every_event_is_the_browsers(): void
    {
        $this->assertSame([], $this->unframedDefects());
    }

    /** card#7343 r4b: the zoom buttons and `aria-keyshortcuts` are offered while the camera frames something, and only then. */
    public function test_green_the_keys_are_offered_only_while_the_camera_frames_something(): void
    {
        $this->assertSame([], $this->offerDefects());
    }

    // ── The keys and the zoom buttons ───────────────────────────────────────────────────────────

    public function test_green_the_keys_and_the_zoom_buttons_reach_the_acts_as_both_pages_need_them(): void
    {
        $this->assertSame([], $this->keyDefects());
    }

    // ── The checks ─────────────────────────────────────────────────────────────────────────────

    /**
     * @param  list<array<string, mixed>>  $ops
     * @return list<array<string, string>>
     */
    private function glideLog(array $ops): array
    {
        return $this->probe(['view' => $ops])['log'];
    }

    /**
     * One scripted pass through every gesture rule: each step is an event and what must follow it —
     * the acts shown and the captures taken, then whether the event had its default prevented and its
     * propagation stopped.
     *
     * @return list<string>
     */
    private function gestureDefects(): array
    {
        $down = static fn (int $x, bool $primary = true, int $button = 0, int $id = 7): array => ['type' => 'pointerdown', 'isPrimary' => $primary, 'button' => $button, 'clientX' => $x, 'clientY' => 0, 'pointerId' => $id];
        $move = static fn (int $x, int $y = 0, int $buttons = 1, int $id = 7): array => ['type' => 'pointermove', 'buttons' => $buttons, 'clientX' => $x, 'clientY' => $y, 'pointerId' => $id];
        $up = static fn (int $id = 7): array => ['type' => 'pointerup', 'pointerId' => $id];
        $lost = static fn (int $id): array => ['type' => 'lostpointercapture', 'pointerId' => $id];
        $drag = static fn (int $dx, int $dy): array => ['show' => ['act' => 'drag', 'dx' => $dx, 'dy' => $dy]];
        $wheel = static fn (bool $ctrl, float $dx, float $dy, int $mode): array => ['type' => 'wheel', 'clientX' => 110, 'clientY' => 220, 'deltaX' => $dx, 'deltaY' => $dy, 'deltaMode' => $mode, 'ctrlKey' => $ctrl];
        $gesture = static fn (string $phase, float $scale, int $x = 110, int $y = 220): array => ['type' => "gesture{$phase}", 'scale' => $scale, 'clientX' => $x, 'clientY' => $y];
        $safari = static fn (array $from, array $to, int|float $factor): array => ['show' => ['act' => 'pinch', 'from' => $from, 'to' => $to, 'factor' => $factor]];

        // [event, what it produces, default prevented, propagation stopped, the drawing's user-select after it —
        // the standard property and the WebKit-prefixed one alike]
        $steps = [
            // A plain wheel — a mouse's notch, a trackpad's two-finger scroll — pans, with both its deltas and its
            // mode, and is not the page's scroll (card#11045).
            [$wheel(false, -30, 120, 1), [['show' => ['act' => 'pan', 'delta' => ['deltaX' => -30, 'deltaY' => 120, 'deltaMode' => 1]]]], true, false, ''],
            // A Ctrl+wheel — a mouse's Ctrl+notch, or a trackpad's pinch — zooms about the cursor on the drawing,
            // with its mode, and is not the browser's page zoom.
            [$wheel(true, 0, -120, 1), [['show' => ['act' => 'zoom', 'point' => ['x' => 100, 'y' => 200], 'delta' => ['deltaY' => -120, 'deltaMode' => 1]]]], true, false, ''],
            // Nothing inside the drawing is dragged out of it — a link a pan starts on least of all.
            [['type' => 'dragstart'], [], true, false, ''],
            // A secondary button never drags, and never holds the text either.
            [$down(0, true, 2), [], false, false, ''],
            [$move(50, 0, 3), [], false, false, ''],
            [$up(), [], false, false, ''],
            // Nor does a pointer that is not the primary one.
            [$down(0, false), [], false, false, ''],
            [$move(50), [], false, false, ''],
            [$up(), [], false, false, ''],
            // A press is a click until it moves the slop; then the pointer is captured and each move pans.
            // From the press until it ends, the drawing's text is not selectable.
            [$down(0), [], false, false, 'none'],
            [$move(3), [], false, false, 'none'],
            [['type' => 'dragstart'], [], true, false, 'none'],
            [$move(10), [['capture' => 7], $drag(10, 0)], false, false, 'none'],
            [$move(15, 5), [$drag(5, 5)], false, false, 'none'],
            // Another pointer's move — a pen hovering, say — moves nothing.
            [$move(90, 0, 1, 9), [], false, false, 'none'],
            [$up(), [], false, false, ''],
            // The capture the release lets go of is lost after it (card#11045): that ends nothing twice, and the
            // click below is still the drag's.
            [$lost(7), [], false, false, ''],
            // A drag that moved is no click — neither its handlers nor its default action — and only once.
            [['type' => 'click'], [], true, true, ''],
            [['type' => 'click'], [], false, false, ''],
            // A press that never moved the slop is a click.
            [$down(0), [], false, false, 'none'],
            [$move(2), [], false, false, 'none'],
            [$up(), [], false, false, ''],
            [['type' => 'click'], [], false, false, ''],
            // A pointer the browser took back ends the drag, and is no click either.
            [$down(0), [], false, false, 'none'],
            [$move(10), [['capture' => 7], $drag(10, 0)], false, false, 'none'],
            [['type' => 'pointercancel', 'pointerId' => 7], [], false, false, ''],
            [$move(30), [], false, false, ''],
            [['type' => 'click'], [], false, false, ''],
            // A capture the browser revoked with neither a pointerup nor a pointercancel ends the press too
            // (card#11045): the next touch, under a new pointer id, is a press of its own — never the stale
            // press's pinch second finger, which would capture both and zoom.
            [$down(0), [], false, false, 'none'],
            [$move(10), [['capture' => 7], $drag(10, 0)], false, false, 'none'],
            [$lost(7), [], false, false, ''],
            [$down(50, true, 0, 12), [], false, false, 'none'],
            [$move(52, 0, 1, 12), [], false, false, 'none'],
            [$up(12), [], false, false, ''],
            // A move with the primary button no longer held ends the drag (released outside the drawing).
            [$down(0), [], false, false, 'none'],
            [$move(20, 0, 0), [], false, false, ''],
            [$move(40), [], false, false, ''],
            // Two fingers (card#11045): the second down while the first is pressed — both captured — and each
            // move a pinch: the spread 100 → 200 zooms by 2, its midpoint (50, 0) → (100, 0) on the page,
            // (40, -20) → (90, -20) on the drawing at (10, 20).
            [$down(0), [], false, false, 'none'],
            [$down(100, false, 0, 8), [['capture' => 7], ['capture' => 8]], false, false, 'none'],
            [$move(200, 0, 1, 8), [['show' => ['act' => 'pinch', 'from' => ['x' => 40, 'y' => -20], 'to' => ['x' => 90, 'y' => -20], 'factor' => 2]]], false, false, 'none'],
            // A third finger is ignored.
            [$down(300, false, 0, 9), [], false, false, 'none'],
            // The first finger lifts: the second drags on from where it is — and the lifted finger's capture,
            // lost after its pointerup, ends nothing.
            [$up(7), [], false, false, 'none'],
            [$lost(7), [], false, false, 'none'],
            [$move(210, 0, 1, 8), [$drag(10, 0)], false, false, 'none'],
            [$up(8), [], false, false, ''],
            // A pinch is no click.
            [['type' => 'click'], [], true, true, ''],
            // A pinch whose second finger lifts first, and whose first then lifts without moving: still no click.
            [$down(0), [], false, false, 'none'],
            [$down(100, false, 0, 8), [['capture' => 7], ['capture' => 8]], false, false, 'none'],
            [$move(50, 0, 1, 8), [['show' => ['act' => 'pinch', 'from' => ['x' => 40, 'y' => -20], 'to' => ['x' => 15, 'y' => -20], 'factor' => 0.5]]], false, false, 'none'],
            [$up(8), [], false, false, 'none'],
            [$up(7), [], false, false, ''],
            [['type' => 'click'], [], true, true, ''],
            // Safari's trackpad pinch (card#11045 PR-C): its own gesture events, each with the CUMULATIVE scale.
            // Every one is taken from the page — its page zoom, and the Ctrl+wheel Safari sends after a gesture
            // event left unprevented, which would zoom the pinch a second time. The start zooms nothing; each
            // change, and the end, is a pinch about the cursor on the drawing (110, 220) → (100, 200), by its
            // scale over the last one's: 1 → 1.5 → 3 → 1.5 is 1.5, 2, then 0.5.
            [$gesture('start', 1), [], true, false, ''],
            [$gesture('change', 1.5), [$safari(['x' => 100, 'y' => 200], ['x' => 100, 'y' => 200], 1.5)], true, false, ''],
            [$gesture('change', 3), [$safari(['x' => 100, 'y' => 200], ['x' => 100, 'y' => 200], 2)], true, false, ''],
            [$gesture('end', 1.5), [$safari(['x' => 100, 'y' => 200], ['x' => 100, 'y' => 200], 0.5)], true, false, ''],
            // A second gestureend (WebKit bug 233137) has no scale to step from: taken, and nothing moves.
            [$gesture('end', 1.5), [], true, false, ''],
            // ONE TOUCH PINCH ZOOMS ONCE. iOS fires gesture events for a touch screen's two fingers as well as
            // their pointer events: the pointer pinch zooms it (spread 100 → 200, by 2), and the gesture events
            // — whichever of the second finger's pointerdown and the gesturestart comes first — move nothing.
            [$down(0), [], false, false, 'none'],
            [$gesture('start', 1, 60, 20), [], true, false, 'none'],
            [$down(100, false, 0, 8), [['capture' => 7], ['capture' => 8]], false, false, 'none'],
            [$gesture('change', 2, 110, 20), [], true, false, 'none'],
            [$move(200, 0, 1, 8), [['show' => ['act' => 'pinch', 'from' => ['x' => 40, 'y' => -20], 'to' => ['x' => 90, 'y' => -20], 'factor' => 2]]], false, false, 'none'],
            [$gesture('end', 2, 110, 20), [], true, false, 'none'],
            [$up(8), [], false, false, 'none'],
            [$up(7), [], false, false, ''],
            [['type' => 'click'], [], true, true, ''],
        ];

        $expected = [];

        foreach ($steps as [$event, $produces, $prevented, $stopped, $userSelect]) {
            array_push($expected, ...$produces);
            $expected[] = ['event' => $event['type'], 'default_prevented' => $prevented, 'propagation_stopped' => $stopped, 'user_select' => $userSelect, 'webkit_user_select' => $userSelect];
        }

        return $this->logDefects($this->probe(['gestures' => array_column($steps, 0)])['log'], $expected, 'gesture');
    }

    /**
     * Every event over a camera that frames nothing, each step labelled with the gate it proves: no act,
     * show or capture, the default not prevented, the propagation not stopped and the text selectable —
     * the browser's event, untouched. From the start (`"framed": false`): the wheel; a `dragstart` (a room
     * link's native drag); a press on a room's link that moves the slop and more and is released, whose
     * click is the browser's, so the link is followed; and the arrow and zoom keys. And mid-press, the camera ceasing to
     * frame between two events: a press that has not yet panned pans nothing more (the move's gate), and
     * one that has panned is no veto on its click (the click's gate).
     *
     * @return list<string>
     */
    private function unframedDefects(): array
    {
        $down = static fn (int $x, int $id = 7): array => ['type' => 'pointerdown', 'isPrimary' => $id === 7, 'button' => 0, 'clientX' => $x, 'clientY' => 0, 'pointerId' => $id];
        $move = static fn (int $x, int $id = 7): array => ['type' => 'pointermove', 'buttons' => 1, 'clientX' => $x, 'clientY' => 0, 'pointerId' => $id];
        $untouched = static fn (string $type, string $select = ''): array => ['event' => $type, 'default_prevented' => false, 'propagation_stopped' => false, 'user_select' => $select, 'webkit_user_select' => $select];
        $this->assertSame(1, preg_match('/export const DRAG_SLOP_PX = (\d+);/', (string) file_get_contents($this->moduleDir().'/camera-gestures.js'), $m),
            "camera-gestures.js's DRAG_SLOP_PX did not parse");
        $slop = (int) $m[1];

        $checks = [
            'wheel' => ['gestures', false, [
                [['type' => 'wheel', 'clientX' => 110, 'clientY' => 220, 'deltaX' => 0, 'deltaY' => 100, 'deltaMode' => 0, 'ctrlKey' => false], [$untouched('wheel')]],
                // A Ctrl+wheel over a page whose camera frames nothing is the browser's page zoom.
                [['type' => 'wheel', 'clientX' => 110, 'clientY' => 220, 'deltaX' => 0, 'deltaY' => -100, 'deltaMode' => 0, 'ctrlKey' => true], [$untouched('wheel')]],
            ]],
            'dragstart' => ['gestures', false, [
                [['type' => 'dragstart'], [$untouched('dragstart')]],
            ]],
            // Safari's trackpad pinch over a page whose camera frames nothing is the browser's — and so is the
            // Ctrl+wheel Safari then sends, which the wheel's own gate leaves to the page (card#11045 PR-C).
            'gesture' => ['gestures', false, [
                [['type' => 'gesturestart', 'scale' => 1, 'clientX' => 110, 'clientY' => 220], [$untouched('gesturestart')]],
                [['type' => 'gesturechange', 'scale' => 2, 'clientX' => 110, 'clientY' => 220], [$untouched('gesturechange')]],
                [['type' => 'gestureend', 'scale' => 2, 'clientX' => 110, 'clientY' => 220], [$untouched('gestureend')]],
            ]],
            // A press on a room's link that moves the slop, then further, and is released: the link is followed.
            'press' => ['gestures', false, [
                [$down(0), [$untouched('pointerdown')]],
                [$move($slop), [$untouched('pointermove')]],
                [$move($slop + 10), [$untouched('pointermove')]],
                [['type' => 'pointerup', 'pointerId' => 7], [$untouched('pointerup')]],
                [['type' => 'click'], [$untouched('click')]],
            ]],
            // A framed press, and then nothing framed before a second finger comes down (card#11045): no pinch
            // starts — nothing captured — and neither finger's move moves anything.
            'press then a second finger' => ['gestures', true, [
                [$down(0), [$untouched('pointerdown', 'none')]],
                [['type' => 'reframe', 'framed' => false], [['reframed' => false]]],
                [$down(100, 8), [$untouched('pointerdown', 'none')]],
                // The second finger is no part of the press: its move is nothing to it.
                [$move(200, 8), [$untouched('pointermove', 'none')]],
            ], 'press'],
            // A framed press, and then nothing framed before it has panned: it pans nothing, and is not captured.
            'move' => ['gestures', true, [
                [$down(0), [$untouched('pointerdown', 'none')]],
                [['type' => 'reframe', 'framed' => false], [['reframed' => false]]],
                [$move(10), [$untouched('pointermove')]],
                [$move(20), [$untouched('pointermove')]],
                [['type' => 'pointerup', 'pointerId' => 7], [$untouched('pointerup')]],
            ]],
            // A framed press that panned, and then nothing framed before it moves again (card#7343 c7692 item 3):
            // the move gate releases the capture the pan took, so the release and its click land on what is
            // under the pointer — and it pans nothing more. The move gate's own step, a second scenario.
            'move after a pan' => ['gestures', true, [
                [$down(0), [$untouched('pointerdown', 'none')]],
                [$move(10), [['capture' => 7], ['show' => ['act' => 'drag', 'dx' => 10, 'dy' => 0]], $untouched('pointermove', 'none')]],
                [['type' => 'reframe', 'framed' => false], [['reframed' => false]]],
                [$move(20), [['release' => 7], $untouched('pointermove')]],
                [['type' => 'pointerup', 'pointerId' => 7], [$untouched('pointerup')]],
                [['type' => 'click'], [$untouched('click')]],
            ], 'move'],
            // A framed press that panned, and then nothing framed before its click: the click is the browser's.
            'click' => ['gestures', true, [
                [$down(0), [$untouched('pointerdown', 'none')]],
                [$move(10), [['capture' => 7], ['show' => ['act' => 'drag', 'dx' => 10, 'dy' => 0]], $untouched('pointermove', 'none')]],
                [['type' => 'reframe', 'framed' => false], [['reframed' => false]]],
                [['type' => 'pointerup', 'pointerId' => 7], [$untouched('pointerup')]],
                [['type' => 'click'], [$untouched('click')]],
            ]],
            'keys' => ['keys', false, array_map(static fn (string $key): array => [['type' => 'keydown', 'key' => $key], [$untouched('keydown')]],
                ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', '+', '=', '-', '_'])],
        ];

        $defects = [];

        // Each check reds on its gate's step: its own name, or the step it names as its fourth member.
        foreach ($checks as $name => $check) {
            [$mode, $framed, $steps] = $check;
            $step = $check[3] ?? $name;
            $expected = array_merge(...array_column($steps, 1));
            $log = $this->probe([$mode => array_column($steps, 0), 'framed' => $framed])['log'];

            foreach ($this->logDefects($log, $expected, "unframed {$name}") as $defect) {
                $defects[] = "[{$step}] {$defect}";
            }
        }

        return $defects;
    }

    /**
     * `offerKeys()` over a camera that frames nothing, then something, then nothing, then something: the zoom
     * buttons hidden exactly while nothing is framed, and `aria-keyshortcuts` absent then — and, while framed,
     * naming the arrow keys and `+` and `-`, and no key `keyDefects()` does not show being taken.
     *
     * @return list<string>
     */
    private function offerDefects(): array
    {
        // Twice in a row each way, as a glide shows one camera after another; the markup starts withdrawn.
        $offers = [false, false, true, true, false, false, true];
        $log = $this->probe(['offer' => $offers])['log'];
        $taken = ['+', '=', '-', '_', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
        $defects = [];

        foreach ($log as $i => $entry) {
            $framed = $entry['framed'];

            if ($entry['zoom_in_hidden'] === $framed || $entry['zoom_out_hidden'] === $framed) {
                $defects[] = sprintf('offer %d (%s): a zoom button is %s', $i, $framed ? 'framed' : 'nothing framed', $framed ? 'hidden' : 'shown');
            }

            // card#7343 c7692 item 2: the page's framing control — Fit the floor, Fit the lobby — with them.
            if ($entry['fit_hidden'] === $framed) {
                $defects[] = sprintf('offer %d (%s): the framing control is %s', $i, $framed ? 'framed' : 'nothing framed', $framed ? 'hidden' : 'shown');
            }

            // card#11045: the gesture hint — untrue of a page whose wheel scrolls it — with them.
            if ($entry['hint_hidden'] === $framed) {
                $defects[] = sprintf('offer %d (%s): the gesture hint is %s', $i, $framed ? 'framed' : 'nothing framed', $framed ? 'hidden' : 'shown');
            }

            // card#7343 c7692 item 1: the drawing is a tab stop while — and only while — its camera frames.
            if ($entry['tabindex'] !== ($framed ? '0' : null)) {
                $defects[] = $framed
                    ? "offer {$i} (framed): the keyboard cannot reach the drawing (tabindex ".json_encode($entry['tabindex']).')'
                    : "offer {$i} (nothing framed): the drawing is a tab stop for a camera that does nothing (tabindex {$entry['tabindex']})";
            }

            // card#7343 c7692 item 4: an offer that did not change writes nothing — a glide shows a camera every frame.
            $wrote = $entry['writes'] - ($log[$i - 1]['writes'] ?? 0);
            $changed = $framed !== ($log[$i - 1]['framed'] ?? false);

            if (! $changed && $wrote !== 0) {
                $defects[] = "offer {$i} ({$entry['framed']}): the offer did not change and was written {$wrote} times — it churns on every glide frame";
            }

            if (! $framed && $entry['keyshortcuts'] !== null) {
                $defects[] = "offer {$i} (nothing framed): the drawing names keys that do nothing: {$entry['keyshortcuts']}";
            }

            if ($framed) {
                $named = explode(' ', (string) $entry['keyshortcuts']);

                foreach (array_diff(['+', '-', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'], $named) as $missing) {
                    $defects[] = "offer {$i} (framed): the drawing does not name {$missing}";
                }

                foreach (array_diff($named, $taken) as $extra) {
                    $defects[] = "offer {$i} (framed): the drawing names {$extra}, which no key handler takes";
                }
            }
        }

        return count($log) === count($offers) ? $defects : [...$defects, 'the offer log has '.count($log).' entries, not '.count($offers)];
    }

    /**
     * One scripted pass through every key and button rule — row 15's, which the floor's inline copy held
     * and `wire/camera-keys.js` holds for both pages since card#7343 r2-2: each step is an event and what
     * must follow it, then whether it had its default prevented.
     *
     * @return list<string>
     */
    private function keyDefects(): array
    {
        $this->assertSame(1, preg_match('/export const PAN_STEP_PX = (\d+);/', (string) file_get_contents($this->moduleDir().'/camera.js'), $m),
            "camera.js's PAN_STEP_PX did not parse");
        $step = (int) $m[1];
        $key = static fn (string $key, array $modifiers = []): array => ['type' => 'keydown', 'key' => $key] + $modifiers;
        $zoom = static fn (int $notches): array => ['show' => ['act' => 'zoomStep', 'notches' => $notches]];
        $pan = static fn (int $dx, int $dy): array => ['show' => ['act' => 'drag', 'dx' => $dx, 'dy' => $dy]];

        // [event, what it produces, default prevented]
        $steps = [
            [$key('+'), [$zoom(1)], true],
            [$key('='), [$zoom(1)], true],
            [$key('-'), [$zoom(-1)], true],
            [$key('_'), [$zoom(-1)], true],
            // The view moves the way the arrow points: the scene is dragged the other way.
            [$key('ArrowLeft'), [$pan($step, 0)], true],
            [$key('ArrowRight'), [$pan(-$step, 0)], true],
            [$key('ArrowUp'), [$pan(0, $step)], true],
            [$key('ArrowDown'), [$pan(0, -$step)], true],
            // A key with a modifier is the browser's — Ctrl + is the page zoom — and passes through.
            [$key('+', ['ctrlKey' => true]), [], false],
            [$key('-', ['metaKey' => true]), [], false],
            [$key('ArrowLeft', ['altKey' => true]), [], false],
            // Every other key is untouched: a focused desk's or plate link's Enter and Space are theirs — and Page Up and
            // Page Down, which raise the eye only where a screen's acts offer `riseStep()` (the 3-D floor's), scroll here.
            [$key('Enter'), [], false],
            [$key(' '), [], false],
            [$key('PageUp'), [], false],
            [$key('PageDown'), [], false],
            // The zoom buttons: one notch each, about the centre.
            [['type' => 'click', 'on' => 'zoom_in'], [$zoom(1)], false],
            [['type' => 'click', 'on' => 'zoom_out'], [$zoom(-1)], false],
        ];

        $expected = [];

        foreach ($steps as [$event, $produces, $prevented]) {
            array_push($expected, ...$produces);
            $expected[] = ['event' => $event['type'], 'default_prevented' => $prevented, 'propagation_stopped' => false, 'user_select' => '', 'webkit_user_select' => ''];
        }

        return $this->logDefects($this->probe(['keys' => array_column($steps, 0)])['log'], $expected, 'key');
    }

    /**
     * @param  list<array<string, mixed>>  $log
     * @param  list<array<string, mixed>>  $expected
     * @return list<string>
     */
    private function logDefects(array $log, array $expected, string $what): array
    {
        foreach ($expected as $i => $entry) {
            if (($log[$i] ?? null) !== $entry) {
                return [sprintf('entry %d of the %s log is %s, not %s', $i, $what, json_encode($log[$i] ?? null), json_encode($entry))];
            }
        }

        return count($log) === count($expected) ? [] : [sprintf('the %s log has %d entries, not %d', $what, count($log), count($expected))];
    }
}
