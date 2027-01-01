/**
 * THE POINTER ON THE 3-D FLOOR's STAGE — `OrbitControls` reading it, and the three things it does not read as this floor
 * needs them: an Alt + left-drag, a click, and a wheel at a dolly limit. `docs/design/FLOOR.md` § 4.5.
 *
 * ⛔ THE CONTROLS READ THE POINTER THEMSELVES, so this is not the house wire (`wire/camera-gestures.js`), whose drag pans
 * and whose wheel is the screen's to answer; the two share how far a press moves before it is a drag (`DRAG_SLOP_PX`).
 * What a rise, a click or a camera is, is the renderer's (`floor-paint.js`): this file decides which gesture was made.
 *
 * ⛔ THE ORDER THE LISTENERS ARE ADDED IN IS THE RULE. The Alt press is taken ahead of the click's listener and the
 * controls', and stopped there: a rise neither turns nor pans, and is no click where it comes up.
 */

import { DRAG_SLOP_PX } from '../wire/camera-gestures.js';

/**
 * Connects `controls` to `stage`, and the stage's own gestures beside them, for as long as the page stands.
 *
 * @param {HTMLElement} stage the element the viewer points at; its context menu is the controls' to suppress, since a
 *        right-drag pans
 * @param {OrbitControls} controls connected here
 * @param {{framed: function(): boolean, rise: function(number): void, click: function(number, number): void}} on whether
 *        the camera has a pose to move — asked on each event, since it is taken once the stage is measured; what an
 *        Alt + left-drag's movement of `dy` CSS px down the stage does; and what a click at `(clientX, clientY)` does
 */
export function stageGestures(stage, controls, { framed, rise, click }) {
    /** The Alt + left-drag under way: its pointer, and the height it was last read at. */
    let rising = null;

    stage.addEventListener('pointerdown', (event) => {
        if (!event.altKey || event.button !== 0 || !framed()) {
            return;
        }

        event.stopImmediatePropagation();
        event.preventDefault();
        stage.setPointerCapture(event.pointerId);
        rising = { id: event.pointerId, y: event.clientY };
    });
    stage.addEventListener('pointermove', (event) => {
        if (rising?.id !== event.pointerId) {
            return;
        }

        rise(event.clientY - rising.y);
        rising.y = event.clientY;
    });

    for (const type of ['pointerup', 'pointercancel']) {
        stage.addEventListener(type, (event) => {
            if (rising?.id === event.pointerId) {
                rising = null;
            }
        });
    }

    /**
     * The press that is a click when it comes up: the primary pointer's, which on a touch screen is a finger put down
     * while no other was. A second finger, wherever on the page it lands, ends it, and so does moving as far as a drag,
     * even if the pointer then comes back to where it went down.
     */
    let press = null;
    const travelled = (event) => Math.hypot(event.clientX - press.x, event.clientY - press.y) >= DRAG_SLOP_PX;

    // Captured on the document: a floor label stops its own `pointerdown` before the stage's listeners.
    stage.ownerDocument.addEventListener('pointerdown', (event) => {
        if (!event.isPrimary) {
            press = null;
        }
    }, { capture: true });
    stage.addEventListener('pointerdown', (event) => {
        press = event.isPrimary && event.button === 0 ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null;
    });
    stage.addEventListener('pointermove', (event) => {
        if (press?.id === event.pointerId && travelled(event)) {
            press = null;
        }
    });
    stage.addEventListener('pointerup', (event) => {
        const clicked = press?.id === event.pointerId && !travelled(event);

        press = null;

        if (clicked) {
            click(event.clientX, event.clientY);
        }
    });

    controls.connect(stage);
    // A wheel that would dolly past a limit is the page's scroll: captured, and stopped before the controls take it. Their
    // `enableZoom` is no way to say so — it outlasts the wheel, and a two-finger pinch reads it too.
    stage.addEventListener('wheel', (event) => {
        const d = controls.getDistance();
        const atLimit = event.deltaY < 0 ? d <= controls.minDistance + 1e-6 : d >= controls.maxDistance - 1e-6;

        if (framed() && event.deltaY !== 0 && atLimit) {
            event.stopPropagation();
        }
    }, { capture: true, passive: true });
}
