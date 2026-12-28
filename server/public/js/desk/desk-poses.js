/**
 * § 7.1's *Desk* column, as data — which pose, glyph, lighting and monitor each recognised
 * `render_state` draws (`docs/design/FLOOR.md § 7.1`). It lives in a module of its own, with no
 * imports, so that `wire/animation-set.js` can read the column's empty chair (§ 6.2's walk note item 1,
 * card#9566) without importing `desk/desk-render.js`, which imports the animation set: the lobby loads
 * the set on one path only, and a cycle through the desk render would put the set on a second one.
 */

/**
 * § 7.1's **Desk** column, as a picture per member: who is at the desk, in what pose, under what
 * light, and what the monitor shows. `glyph` is the state's own mark; `lighting` is § 7.3's
 * treatment column for the states it dims.
 *
 * ⛔ `stale` AND `offline` ARE THE EMPTY CHAIR, WITH NOBODY IN IT — never `idle`'s sleeper
 * (§ 7.5's *Asleep* bullet, AT-D3-5's third RED). "A sleeper is a *character*, an empty chair is
 * an *absence*, and neither needs the z's to be told from the other."
 */
export const DESK = Object.freeze({
    working: { pose: 'at-keyboard', glyph: 'working', lighting: 'full', monitor: 'on' },
    idle: { pose: 'asleep', glyph: 'asleep', lighting: 'full', monitor: 'off' },
    blocked: { pose: 'raised-hand', glyph: 'attention', lighting: 'full', monitor: 'on' },
    stalled: { pose: 'head-in-hands', glyph: 'stalled', lighting: 'full', monitor: 'on' },
    unknown: { pose: 'present', glyph: 'question', lighting: 'full', monitor: 'on' },
    catching_up: { pose: 'present', glyph: 'replay', lighting: 'desaturated', monitor: 'on' },
    stale: { pose: 'empty-chair', glyph: 'empty-chair', lighting: 'dimmed', monitor: 'on' },
    offline: { pose: 'empty-chair', glyph: 'empty-chair', lighting: 'dark', monitor: 'on' },
    disabled: { pose: 'present', glyph: 'monitor-off', lighting: 'dimmed', monitor: 'off' },
});

/**
 * § 7.3's treatment column as figures: how a desk under each `lighting` value is drawn. `fade` is the share of the
 * desk it keeps — the 2-D floor's group opacity, the 3-D floor's share of its colour against the floor's boards — and `saturation` the share of its
 * colour, CSS `saturate()`'s argument. The one table both floors draw from: `floor/painter.js` writes its `lighting-*`
 * classes from it, and `floor3d/desk-light.js` its shader's figures.
 */
export const LIGHTING = Object.freeze({
    full: Object.freeze({ fade: 1, saturation: 1 }),
    desaturated: Object.freeze({ fade: 1, saturation: 0.3 }),
    dimmed: Object.freeze({ fade: 0.72, saturation: 1 }),
    dark: Object.freeze({ fade: 0.45, saturation: 1 }),
});

/** § 7.1's *thinking*, A4's condition: a `working` seat's turn is open with no call in it. */
export function isThinking(seat) {
    return seat.render_state === 'working' && seat.open_calls === 0 && seat.open_turn === true;
}

/** § 7.1's desk while its agent is thinking. */
export const THINKING = Object.freeze({ pose: 'leaning-back', glyph: 'thinking', lighting: 'full', monitor: 'on' });

/** The pose of a desk with nobody at it. */
export const EMPTY_CHAIR = 'empty-chair';

/**
 * What an agent's picture shows: its own character in the pose its desk draws, or the empty chair of an agent that is not
 * there, that the page could not re-read, or whose state it does not know (§ 7.1, § 7.5).
 */
export function faceOf(seat, confirmed) {
    const desk = !confirmed || !Object.hasOwn(DESK, seat.render_state) ? { pose: EMPTY_CHAIR, glyph: null }
        : isThinking(seat) ? THINKING : DESK[seat.render_state];

    return { seat_id: seat.seat_id, species: seat.character?.species ?? null, pose: desk.pose, glyph: desk.glyph };
}
