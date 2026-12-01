/**
 * WHERE A SWIMMER IS — the pose of a theme part list's swimmer (`resources/floor/themes/parts-3d.js`'s `swimmer()`: the
 * aquarium's fish) at an instant, which `floor3d/furniture.js` stands its mesh at every step. Decorative motion inside
 * its piece's own body (`docs/design/FLOOR.md` § 6.3's amplitude bound): it moves along `x` within `reach` of its rest
 * and never leaves the piece; `tools/floor-models/selftest.mjs`'s `swim` leg holds every sampled pose inside the
 * tank.
 *
 * ⛔ PURE, NO THREE: a pose is two numbers, so the selftest reads the same function the renderer does.
 */

/** How much of the swim's speed is left where the turn starts and ends, as a fraction of its fastest: below it, it turns. */
const TURN = 0.3;

/**
 * The swimmer's pose at `t` ms on the floor's clock, or its REST pose for `t` `null` (reduced motion): `dx` its shift
 * along `x` from where its parts are drawn, and `yaw` its turn about `y` in radians — `0` heading toward `+x`, `π`
 * toward `−x`, passing through the tank's depth as it slows at each end.
 */
export function swimPose({ reach, period, phase }, t) {
    if (t === null) {
        return { dx: 0, yaw: 0 };
    }

    const a = 2 * Math.PI * (t / period + phase);
    const v = Math.max(-1, Math.min(1, Math.cos(a) / TURN));

    return { dx: reach * Math.sin(a), yaw: (Math.PI / 2) * (1 - v) };
}
