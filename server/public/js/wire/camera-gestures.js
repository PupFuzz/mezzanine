/**
 * THE CAMERA'S GESTURES ON A PAGE — the wheel, the drag, the touch pinch and Safari's trackpad pinch, wired from one
 * element to a screen's camera acts, on the 2-D floor, the lobby and the Stats chart alike. `docs/design/FLOOR.md` § 4.5,
 * Appendix B rows 15 and 16.
 *
 * ⛔ THIS FILE DECIDES NOTHING ABOUT THE CAMERA. How far a wheel pans, where a Ctrl+wheel or a pinch zooms to and how far a
 * drag pans are the screen's acts; the camera an act leaves is handed to `show`. What is decided here is the gesture:
 *  · NOTHING FRAMED, NOTHING TAKEN. While the screen's `camera()` frames nothing (`camera.js`'s `framesNothing()`) there is
 *    nothing to move, and every event is the browser's: the wheel scrolls the page, a link drags, a press selects text and
 *    follows the link it is on. Each handler asks afresh, since what is framed can come or go between two events.
 *  · THE WHEEL CHOOSES BY `ctrlKey`. A plain wheel, a trackpad's two-finger scroll among them, is `pan()`; a Ctrl+wheel, as
 *    which a browser also delivers a trackpad's pinch, is `zoom()` about the pointer. The event is taken from the page only
 *    where the act answers that it `consumed` it, so a wheel past the camera's edge scrolls the page.
 *  · A DRAG is the primary pointer's primary button. A press is a click until it has moved `DRAG_SLOP_PX`; then its pointer
 *    is captured.
 *  · A SECOND POINTER DOWN WHILE THE FIRST IS PRESSED IS A PINCH: each move of either is `pinch()`, by the fingers' spread
 *    over their spread at the last move, from their last midpoint to this one. When one lifts, the other drags on from where
 *    it is. A third pointer is ignored.
 *  · A PRESS ENDS at its `pointerup`, at a `pointercancel`, at a move with no primary button held (a release outside the
 *    element before the capture is not heard), and where the element itself loses a pointer the press still holds.
 *  · A DRAG THAT MOVED IS NO CLICK, neither its handlers nor its default action: a drag may end over a link.
 *  · A PRESS SELECTS NO TEXT AND DRAGS NO ELEMENT OUT. The drawing is `user-select: none` from the press to its end, and a
 *    `dragstart` is refused. The `pointerdown` is not cancelled: that would also suppress the compatibility mouse events,
 *    and in some engines the focus the press gives.
 *
 * ⚠ NOT VERIFIED ON A REAL DEVICE: these gestures have been driven by synthetic events in headless browsers, never by a real
 * trackpad, a real touch screen or a real Safari.
 */

import { framesNothing } from './camera.js';

/** How far a press must move, in CSS px, before it is a drag and no longer a click. */
export const DRAG_SLOP_PX = 4;

/**
 * Watches the presses on `element` and answers, when asked, whether the one held is a tap or a click still: one pointer
 * alone, never `DRAG_SLOP_PX` from where it went down — a second finger, or a move that far, ends it for good.
 *
 * @param {EventTarget} element heard ahead of whatever reads the same events on its document, so the answer is the event's own
 * @returns {function(): boolean} `false` too while nothing is pressed
 */
export function tapHeld(element) {
    /** Where the press went down, while it is a tap. */
    let from = null;
    const end = () => {
        from = null;
    };

    element.addEventListener('pointerdown', (event) => {
        from = event.isPrimary ? { x: event.clientX, y: event.clientY } : null;
    });
    element.addEventListener('pointermove', (event) => {
        if (from !== null && Math.hypot(event.clientX - from.x, event.clientY - from.y) >= DRAG_SLOP_PX) {
            end();
        }
    });
    element.addEventListener('pointerup', end);
    element.addEventListener('pointercancel', end);

    return () => from !== null;
}

/** Whether a pointer moves with no primary button held: nothing presses it any more, whatever the browser has told of its lift. */
export const unpressed = ({ buttons }) => (buttons & 1) === 0;

/**
 * Safari's own trackpad pinch: `gesturestart`, `gesturechange` and `gestureend`, each with the pinch's cumulative `scale`
 * since its start and the pointer's place, which holds still through it (danburzo.ro/dom-gestures, "Anatomy of a gesture").
 * Each step is the screen's `pinch()`, by the `scale` over the last event's.
 *
 * ⛔ ONE PINCH ZOOMS ONCE. Safari also sends a Ctrl+wheel after each gesture event left unprevented (WebKit bug 225788, and
 * WebKit's `LayoutTests/fast/events/gesture/wheel-from-gesture.html`), so a framed drawing prevents every one. iOS and iPadOS
 * send these events for a touch screen's pinch beside its pointer events ("Safari mobile: touch or gesture events?", same
 * page), and the pointers zoom that one: while a press is held a gesture event moves nothing. The first finger's press is
 * held by the first `gesturechange`, whether the second's `pointerdown` or the `gesturestart` comes first.
 *
 * ⚠ A pinch that rotates as it scales may still open Safari's tab overview, whatever is prevented (WebKit bug 233141, per
 * danburzo).
 *
 * @param {EventTarget} element
 * @param {{pinch: function(object, object, number): object}} acts
 * @param {function(object): void} show
 * @param {{local: function(number, number): object, unframed: function(): boolean, pressed: function(): boolean}} wire
 *        `cameraGestures()`'s own: a client point on the drawing, its gate, and whether a press is held
 */
function safariPinch(element, acts, show, { local, unframed, pressed }) {
    /**
     * The last event's scale and point, `null` unless a gesture is under way. Kept on every event, whatever is decided below,
     * so that the step after a skipped one is still from the event before it.
     */
    let gesture = null;

    function onGesture(event) {
        const was = gesture;
        const at = local(event.clientX, event.clientY);

        gesture = event.type === 'gestureend' ? null : { scale: event.scale, at };

        if (unframed()) {
            return;
        }

        event.preventDefault();

        // A `gesturestart` has no scale to step from, and neither has a second `gestureend` (WebKit bug 233137, per danburzo).
        if (pressed() || was === null) {
            return;
        }

        show(acts.pinch(was.at, at, event.scale / was.scale));
    }

    for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
        element.addEventListener(type, onGesture, { passive: false });
    }
}

/**
 * @param {EventTarget & {getBoundingClientRect: function(): {left: number, top: number},
 *         setPointerCapture: function(number): void, releasePointerCapture: function(number): void,
 *         style: object}} element the drawing the viewer points at
 * @param {{pan: function(object, object): {camera: object, consumed: boolean},
 *         zoom: function(object, object): {camera: object, consumed: boolean},
 *         pinch: function(object, object, number): object, drag: function(number, number): object,
 *         camera: function(): {bounds: object|null}}} acts the screen's camera acts: the wheel's two
 *        each return the camera it leaves and whether it consumed the event, the pointer's two the camera it leaves;
 *        and the camera as it stands
 * @param {function(object): void} show puts a camera on the drawing
 */
export function cameraGestures(element, acts, show) {
    /** The press: its pointer, where it last was, whether it has panned, and the pointers it has captured. */
    let drag = null;
    /** The second finger and the pinch's last midpoint and spread — `null` unless two pointers are down. */
    let pinch = null;
    let dragged = false;

    /** The one gate: nothing is framed, and the event is the browser's. */
    const unframed = () => framesNothing(acts.camera());

    /** A point on the drawing, in CSS px from its top-left, from a client point. */
    const local = (x, y) => {
        const r = element.getBoundingClientRect();

        return { x: x - r.left, y: y - r.top };
    };

    /** The two fingers' midpoint on the drawing and their spread. */
    const span = () => {
        const a = drag;
        const b = pinch;

        return { mid: local((a.x + b.x) / 2, (a.y + b.y) / 2), spread: Math.hypot(b.x - a.x, b.y - a.y) };
    };

    /** Capture a pointer for the press, once. */
    const capture = (id) => {
        if (!drag.captured.includes(id)) {
            drag.captured.push(id);
            element.setPointerCapture(id);
        }
    };

    /** The press is over, however it ended: the drawing's text is selectable again. */
    function release() {
        drag = null;
        pinch = null;
        element.style.userSelect = '';
        element.style.webkitUserSelect = '';
    }

    element.addEventListener('dragstart', (event) => {
        if (unframed()) {
            return;
        }

        event.preventDefault();
    });

    element.addEventListener('wheel', (event) => {
        if (unframed()) {
            return;
        }

        const { camera, consumed } = event.ctrlKey
            ? acts.zoom(local(event.clientX, event.clientY), { deltaY: event.deltaY, deltaMode: event.deltaMode })
            : acts.pan({ deltaX: event.deltaX, deltaY: event.deltaY, deltaMode: event.deltaMode }, local(event.clientX, event.clientY));

        if (!consumed) {
            return;
        }

        event.preventDefault();
        show(camera);
    }, { passive: false });

    safariPinch(element, acts, show, { local, unframed, pressed: () => drag !== null });

    element.addEventListener('pointerdown', (event) => {
        // Another pointer pressed while the press is down is its pinch's second finger.
        const second = drag !== null && event.pointerId !== drag.id;

        if (second ? pinch !== null || event.button !== 0 : !event.isPrimary || event.button !== 0) {
            return;
        }

        if (unframed()) {
            return;
        }

        if (second) {
            pinch = { id: event.pointerId, x: event.clientX, y: event.clientY };
            Object.assign(pinch, span());
            drag.moved = true;
            capture(drag.id);
            capture(event.pointerId);

            return;
        }

        dragged = false;
        pinch = null;
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, captured: [] };
        element.style.userSelect = 'none';
        element.style.webkitUserSelect = 'none';
    });

    element.addEventListener('pointermove', (event) => {
        if (drag === null || unpressed(event)) {
            release();

            return;
        }

        const finger = event.pointerId === drag.id ? drag : event.pointerId === pinch?.id ? pinch : null;

        // A pointer that is neither the press nor its pinch moves nothing.
        if (finger === null) {
            return;
        }

        if (unframed()) {
            // A press that has panned holds its pointers captured: let them go, so that the release and its click land on
            // what is under the pointer and not on the drawing.
            for (const id of drag.captured) {
                element.releasePointerCapture(id);
            }
            release();

            return;
        }

        if (pinch !== null) {
            const was = { mid: pinch.mid, spread: pinch.spread };

            finger.x = event.clientX;
            finger.y = event.clientY;
            Object.assign(pinch, span());
            show(acts.pinch(was.mid, pinch.mid, was.spread > 0 ? pinch.spread / was.spread : 1));

            return;
        }

        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;

        if (!drag.moved && Math.hypot(dx, dy) < DRAG_SLOP_PX) {
            return;
        }

        if (!drag.moved) {
            drag.moved = true;
            capture(event.pointerId);
        }

        drag.x = event.clientX;
        drag.y = event.clientY;

        show(acts.drag(dx, dy));
    });

    element.addEventListener('pointerup', (event) => {
        // One finger of a pinch lifts: the other drags on from where it is.
        if (pinch !== null && (event.pointerId === drag.id || event.pointerId === pinch.id)) {
            if (event.pointerId === drag.id) {
                drag.id = pinch.id;
                drag.x = pinch.x;
                drag.y = pinch.y;
            }
            pinch = null;

            return;
        }

        if (drag !== null && event.pointerId !== drag.id) {
            return;
        }

        dragged = drag?.moved === true;
        release();
    });

    element.addEventListener('pointercancel', () => {
        dragged = false;
        release();
    });

    // A capture lost with no `pointerup` or `pointercancel`, as by a script's `releasePointerCapture()`, ends the press: held on,
    // it would take the next touch for its pinch's second finger. Not a pointer the press holds no longer: a lifted finger loses
    // its capture after its `pointerup` has handed the drag to the other. And not a child's loss, which bubbles to here: a touch
    // is given to the child it lands on, and `capture()` takes it over while the finger drags on.
    element.addEventListener('lostpointercapture', (event) => {
        if (event.target === element && drag !== null && (event.pointerId === drag.id || event.pointerId === pinch?.id)) {
            release();
        }
    });

    element.addEventListener('click', (event) => {
        if (!dragged) {
            return;
        }

        dragged = false;

        if (unframed()) {
            return;
        }

        event.preventDefault();
        event.stopPropagation();
    }, { capture: true });
}
