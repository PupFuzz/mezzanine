/**
 * THE CAMERA'S KEYS ON A PAGE — the keyboard and the zoom buttons, wired from a focusable drawing and two buttons to a
 * screen's camera acts, on the floor page and the lobby alike. `docs/design/FLOOR.md` § 4.5, Appendix B rows 15 and 16.
 *
 * ⛔ THIS FILE DECIDES NOTHING ABOUT THE CAMERA. How far a notch zooms and a pan moves are the screen's acts; the camera an act
 * leaves is handed to `show`. What is decided here is which key does what:
 *  · `+` or `=` zooms in and `-` or `_` out, one notch about the drawing's centre, and so does each zoom button;
 *  · an arrow key pans by `PAN_STEP_PX`, the view moving the way the arrow points, and hands `drag()` whether Shift is held:
 *    the 3-D floor's act (`floor3d/camera-acts.js`) pans with it and turns without it, and the 2-D ones do not read it;
 *  · Page Up and Page Down raise and lower the eye on a screen whose acts offer `riseStep()`, and elsewhere scroll the page;
 *  · a key with Ctrl, Cmd or Alt, and any other key, is the browser's or the focused element's, and passes through;
 *  · NOTHING FRAMED, NOTHING OFFERED AND NOTHING TAKEN. While the screen's `camera()` frames nothing (`camera.js`'s
 *    `framesNothing()`) every key is the browser's, and `offerKeys()` hides the controls and takes the drawing out of the tab
 *    order, so that nobody is sent to a camera that would do nothing. A drawing that had the keyboard then loses it to the page.
 */

import { PAN_STEP_PX, framesNothing } from './camera.js';

/** The zoom keys, in notches — positive in, negative out. */
const KEY_ZOOM = { '+': 1, '=': 1, '-': -1, '_': -1 };

/** The pan keys, as a drag of the scene by `PAN_STEP_PX`: the view moves the way the arrow points. */
const KEY_PAN = {
    ArrowLeft: [PAN_STEP_PX, 0],
    ArrowRight: [-PAN_STEP_PX, 0],
    ArrowUp: [0, PAN_STEP_PX],
    ArrowDown: [0, -PAN_STEP_PX],
};

/** The rise keys, in steps — positive up, negative down. */
const KEY_RISE = { PageUp: 1, PageDown: -1 };

/**
 * The keys the drawing names in `aria-keyshortcuts` while it is offered: the zoom keys by their first
 * spelling each, and every pan key. A screen with other keys names its own (`offerKeys()`'s `shortcuts`).
 */
const KEY_SHORTCUTS = ['+', '-', ...Object.keys(KEY_PAN)].join(' ');

/**
 * @param {EventTarget} element the focusable drawing the keys are pressed on
 * @param {{zoomIn: EventTarget, zoomOut: EventTarget}} buttons the page's zoom-in and zoom-out buttons
 * @param {{zoomStep: function(number): object, drag: function(number, number, {shift: boolean}): object,
 *         riseStep?: function(number): object, camera: function(): {bounds: object|null}}} acts the screen's camera
 *        acts, each returning the camera it leaves, and the camera as it stands — `riseStep` only where the eye rises
 * @param {function(object): void} show puts a camera on the drawing (`camera-view.js`'s `show`)
 */
export function cameraKeys(element, buttons, acts, show) {
    element.addEventListener('keydown', (event) => {
        if (event.ctrlKey || event.metaKey || event.altKey) {
            return;
        }

        if (framesNothing(acts.camera())) {
            return;
        }

        if (event.key in KEY_ZOOM) {
            event.preventDefault();
            show(acts.zoomStep(KEY_ZOOM[event.key]));
        } else if (event.key in KEY_PAN) {
            event.preventDefault();
            show(acts.drag(...KEY_PAN[event.key], { shift: event.shiftKey }));
        } else if (event.key in KEY_RISE && acts.riseStep !== undefined) {
            event.preventDefault();
            show(acts.riseStep(KEY_RISE[event.key]));
        }
    });

    buttons.zoomIn.addEventListener('click', () => {
        show(acts.zoomStep(1));
    });
    buttons.zoomOut.addEventListener('click', () => {
        show(acts.zoomStep(-1));
    });
}

/**
 * The camera offered while it frames something, and withdrawn while it frames nothing: the zoom buttons,
 * the page's framing control and its gesture hint shown or hidden, and the drawing a tab stop naming its
 * `aria-keyshortcuts`, or neither. A page calls it on every camera it shows, with the screen's own camera and not a
 * glide's step towards it.
 *
 * ⛔ IT WRITES ONLY WHEN THE OFFER CHANGES, read off the drawing's own `aria-keyshortcuts`: a glide shows a
 * camera on every frame, and the offer then changes on none of them. That reading is sound because the
 * page's markup starts with the whole offer withdrawn — no `aria-keyshortcuts`, no `tabindex`, every button
 * hidden — and nothing but this function writes any of it.
 *
 * @param {Element} element the focusable drawing `cameraKeys()` was handed
 * @param {{zoomIn: HTMLElement, zoomOut: HTMLElement, fit: HTMLElement, hint: HTMLElement}} buttons the same
 *        zoom buttons, the page's framing control, and the page's gesture hint
 * @param {{bounds: object|null}} camera the screen's camera as it stands
 * @param {string} [shortcuts] what the drawing names in `aria-keyshortcuts` while offered — `KEY_SHORTCUTS` by default;
 *        a page whose acts move nothing on some of the keys names only those that work
 */
export function offerKeys(element, buttons, camera, shortcuts = KEY_SHORTCUTS) {
    const offered = !framesNothing(camera);

    if (element.hasAttribute('aria-keyshortcuts') === offered) {
        return;
    }

    buttons.zoomIn.hidden = !offered;
    buttons.zoomOut.hidden = !offered;
    buttons.fit.hidden = !offered;
    buttons.hint.hidden = !offered;

    if (offered) {
        element.setAttribute('aria-keyshortcuts', shortcuts);
        element.setAttribute('tabindex', '0');
    } else {
        element.removeAttribute('aria-keyshortcuts');
        element.removeAttribute('tabindex');
    }
}
