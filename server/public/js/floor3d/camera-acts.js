/**
 * THE 3-D FLOOR's CAMERA ACTS — what the house keys wire (`wire/camera-keys.js`) is handed on the 3-D floor: the renderer
 * contract's `keys.acts` (`floor/floor-page.js`'s header), each a call on the controls' public methods. No DOM and no
 * Three: the controls are injected (`OrbitControls` on the page, slice 4; a stub recording its calls under `node`,
 * `tests/Feature/Floor/camera-acts-probe.mjs`). `docs/design/plan-13033-stage2-3d-floor.md` § 3.6 and § 12 item 3
 * (card#13033 stage 2 slice 2).
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ THE KEYBOARD MAP (the seat's ruling, plan § 12 item 3): an arrow turns —
 * `←`/`→` the azimuth, `↑`/`↓` the tilt, within the limits the controls hold — by the turn a drag of `PAN_STEP_PX`
 * across the stage makes (`wire/camera.js`'s `turnOf()`, a drag's rate); Shift + an arrow pans the target
 * along the floor by the same step; `+`/`−` and the zoom buttons dolly by the house notch (`ZOOM_STEP`); *Fit the floor*
 * sets the entry pose and ends a glide; Page Up / Page Down raise and lower the eye by `RISE_STEP` (`riseStep()`), and Alt + a vertical
 * drag by its movement (`rise()`, which the renderer hands the drag `stage-gestures.js` reads). The keys wire hands each arrow as a drag of the scene (`dx`, `dy`) with its
 * modifiers, so the view moves the way the arrow points, as on every page. Each act ends in the controls' own update
 * (every public method of theirs updates) and the renderer's clamp, and answers the camera the wire gates on.
 *
 * ⛔ RISING MOVES THE TARGET AND THE EYE BY ONE VECTOR, straight up or down, so the view's direction and distance are
 * kept; the clamp holds the target's `y` within 0 to `ROOM_H_U` and moves the eye back with it, and the polar
 * limit keeps the eye above the target. ONCE THE TARGET IS ON THE FLOOR, A LOWERING GOES ON WITH THE EYE ALONE (the
 * operator's answer to card#13033's Q4): the target stays, the eye comes straight down and the view tilts toward
 * level, down to the polar limit and the minimum distance; a raise from that pose repays the eye's own lowering first,
 * so Page Up retraces Page Down. A drag of `dy` px rises `dy` px of the scene at the target's distance — the
 * rate `OrbitControls` pans at (its `_pan()`), so the room follows the pointer when the eye looks level. A key's step
 * is a share of the room's height at every distance, so a press is the same climb close in and at the fit.
 */

import { ZOOM_STEP, turnOf } from '../wire/camera.js';
import { ROOM_H_U } from '../floor/floor-world.js';

/** How far one Page Up or Page Down lifts the eye, world units: an eighth of the room's height (§ 12's *Floor 3-D camera*). */
export const RISE_STEP = ROOM_H_U / 8;

/** What the 3-D floor's stage names in `aria-keyshortcuts` while it is offered — every key above moves something. */
export const SHORTCUTS = '+ - ArrowLeft ArrowRight ArrowUp ArrowDown Shift+ArrowLeft Shift+ArrowRight Shift+ArrowUp Shift+ArrowDown PageUp PageDown';

/**
 * @param {object} controls `rotateLeft(angle)`, `rotateUp(angle)`, `pan(dx, dy)`, `dollyIn(scale)`, `dollyOut(scale)`,
 *        `getDistance()`, `target` and `object.position` (each with `x`, `y`, `z` and `set(x, y, z)`), `object.fov`
 *        (degrees), `object.updateMatrix()`, `enableDamping` and `update()` — `OrbitControls`'s public members and its perspective camera's
 * @param {{surface: function(): {width: number, height: number}, entry: function(): {position: object, target: object},
 *          clamp: function(): void, bounds: function(): object|null}} view the stage's size, the entry pose
 *        (`view-limits.js`'s `limits().entry`, re-derived on a resize), the renderer's clamp, and the box the
 *        camera frames (`null` while it frames nothing)
 * @returns {{drag: function(number, number, {shift: boolean}=): object, zoomStep: function(number): object,
 *            rise: function(number): object, riseStep: function(number): object, fit: function(): object,
 *            lookAt: function({x: number, z: number}, {right?: number, bottom?: number}=): object, camera: function(): {bounds: object|null}}}
 */
export function cameraActs(controls, { surface, entry, clamp, bounds }) {
    const camera = () => Object.freeze({ bounds: bounds() });
    const settled = () => {
        clamp();

        return camera();
    };
    /**
     * What is left of a turn or a pan still gliding, paid out by one update undamped, so the pose an act sets next is where
     * the view stays. It moves the camera: an act that keeps any of the pose reads it first.
     */
    const endGlide = () => {
        const { enableDamping } = controls;

        controls.enableDamping = false;
        controls.update();
        controls.enableDamping = enableDamping;
    };
    /** The target and the eye lifted `h` world units together, then clamped. */
    /**
     * The eye's own lowering still owed back to a raise (`h`, units), with the pose the last lift left — a raise repays
     * it only from there, so a turn or a walk in between leaves the next raise lifting the two together.
     */
    let owed = null;
    const lift = (h) => {
        const { target, object: { position } } = controls;
        // the controls' update re-derives the pose from its angles, so "where it was left" allows rounding
        const here = owed !== null && ['x', 'y', 'z'].every((k) => Math.abs(target[k] - owed.target[k]) < 1e-6 && Math.abs(position[k] - owed.eye[k]) < 1e-6);
        const debt = here ? owed.h : 0;
        let alone;
        let both;

        if (h < 0) {
            // the target down to the floor (y 0); the rest the eye's alone, no lower than the polar limit and the minimum
            // distance let it stand over the target
            both = Math.max(h, -target.y);
            alone = 0;

            if (h < both) {
                const across = Math.hypot(position.x - target.x, position.z - target.z);
                const lowest = Math.max(across / Math.tan(controls.maxPolarAngle), Math.sqrt(Math.max(0, controls.minDistance ** 2 - across ** 2)));

                alone = Math.max(h - both, Math.min(0, lowest - (position.y - target.y)));
            }
        } else {
            // a raise repays the eye's own lowering first
            alone = Math.min(h, debt);
            both = h - alone;
        }

        target.set(target.x, target.y + both, target.z);
        position.set(position.x, position.y + both + alone, position.z);
        controls.update();

        const shown = settled();
        const left = debt - alone;

        owed = left > 0 ? { h: left, eye: { x: position.x, y: position.y, z: position.z }, target: { x: target.x, y: target.y, z: target.z } } : null;

        return shown;
    };

    return {
        drag(dx, dy, modifiers = {}) {
            if (modifiers.shift) {
                controls.pan(dx, dy);
            } else {
                const { width } = surface();

                controls.rotateLeft(turnOf(dx, width));
                controls.rotateUp(turnOf(dy, width));
            }

            return settled();
        },

        zoomStep(notches) {
            // The controls' factor is the distance's (`dollyIn(s)` multiplies it by `s`, `dollyOut(s)` divides it, as their
            // wheel passes one factor under 1 to both): a notch in is the distance over `ZOOM_STEP`, a notch out times it.
            const scale = ZOOM_STEP ** -Math.abs(notches);

            if (notches > 0) {
                controls.dollyIn(scale);
            } else {
                controls.dollyOut(scale);
            }

            return settled();
        },

        /** The eye and the target raised by a drag of the scene `dy` px down the stage (lowered by one up). */
        rise(dy) {
            const { height } = surface();

            return lift((2 * dy * controls.getDistance() * Math.tan((controls.object.fov * Math.PI) / 360)) / height);
        },

        /** The eye and the target raised `steps` key steps (`RISE_STEP` each), lowered for a negative count. */
        riseStep(steps) {
            return lift(steps * RISE_STEP);
        },

        /**
         * The target to a point of the floor with the eye moved by the same vector, so the angles and the distance stay as
         * they stand, a glide ended there; then both slid by half of what `inset` covers, so the point stands in the middle
         * of the rest of the stage.
         */
        lookAt({ x, z }, { right = 0, bottom = 0 } = {}) {
            const { target, object: { position } } = controls;

            const eye = { x: position.x - target.x, y: position.y - target.y, z: position.z - target.z };

            endGlide();
            position.set(x + eye.x, eye.y, z + eye.z);
            target.set(x, 0, z);
            controls.update();
            // a pan runs along the camera's matrix, which the controls' update leaves as the glide's end had it
            controls.object.updateMatrix();
            controls.pan(-right / 2, -bottom / 2);

            return settled();
        },

        fit() {
            const { position, target } = entry();

            endGlide();
            controls.target.set(target.x, target.y, target.z);
            controls.object.position.set(position.x, position.y, position.z);
            controls.update();

            return settled();
        },

        camera,
    };
}
