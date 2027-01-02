/**
 * THE LOBBY'S DIRECTORY, PAINTED, AND THE PLACE OF WHAT STANDS ON THE ROOM'S TWO BOARDS — `docs/design/FLOOR.md` § 4.1: one
 * plaque per floor in the page's flow beside the drawn room, and the entry that stands the building line on the wall board
 * and the notices on the notice board.
 * **What a plaque shows is § 4.1's table and `lobby-model.js`'s alone; this module states only what its own code does.**
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ THIS MODULE DECIDES NO FACT. Every string is the plaque's — its `name`, `href`, `accessible_name`, `chips`,
 * `staffing`, `markers`, `attention` and `floor_totals` (`lobby-model.js`'s `plate()`). A figure computed here
 * would be a second derivation free to disagree with the model, which is AT-D3-15's whole subject.
 *
 * ⭐ EACH BOX HAS THREE HOMES, AND ONE ENTRY WRITES WHICH (§ 4.1, decision 72). `dockingEntry()` is the ONE writer of every
 * state the dock changes: where a box stands, its `data-home` — `board` in the camera's layer, `dock` at its place in the
 * page's markup (the building line above the drawn room, the notices under it), `flow` there with no room drawn (the markup
 * ships `flow`) — and the drawing surface's `touch-action`, `none` only while a box stands on its board, where the gesture
 * wire listens. The boards differ in size, so a window can hold the line on its board and dock the notices.
 *
 * ⛔ THE TEXT IS NEVER SCALED BY THE CAMERA (§ 4.1, decision 37). On the board the box stands in the camera's layer at its
 * rect in scene px (`building-scene.js`'s `lobbyScene()`), so it stays on the board at every zoom and pan; inside it, a
 * FACE is counter-scaled — its size the box's at the camera's zoom, `scale()` by the zoom's inverse. ONE WRITER:
 * `showDirectory()` sets the two custom properties the face reads (`--lobby-zoom`, `--lobby-scale`), called by the page's
 * camera hook (`lobby/main.js`'s `view()`) on every camera the page shows and never from a render, so the face can never go
 * stale between a render and the camera moves that follow it.
 *
 * ⛔ A SMALL BOARD SHRINKS ITS TEXT, FACE AND ALL, AND THE WINDOW DECIDES BY HOW MUCH, NEVER THE CAMERA (§ 4.1, decision
 * 72). A fitted face smaller than its board's least face lays out as a face of that size at `1rem` and is scaled down by
 * `boardText()` to fit its box; under `TEXT_FLOOR` the box docks instead.
 *
 * ⛔ EVERY LINE IS READ WHOLE: this module builds a row per part and the sheet wraps a row wider than its plaque, so a
 * plaque grows taller rather than hiding a figure (§ 4.1 says which part of the name row gives way).
 */

import { fitZoom, framesNothing } from '../wire/camera.js';

/** A room the fleet reports no seat for, in § 4.6's words. */
export const ROOM_NOT_REPORTED = 'no seats reported for this room';

/**
 * ⭐ THE ONE WRITER — the counter-scale the face in the layer reads, for `camera`: `--lobby-zoom` (the camera's zoom,
 * which sizes the face to its box on the screen) and `--lobby-scale` (its inverse, which scales the face back into the
 * box). A camera that frames nothing writes nothing: the room is not drawn and the face flows in the page.
 *
 * @param {{style: {setProperty: function(string, string): void}}} layer the camera's layer, `#lobby-room`
 * @param {object} camera a `wire/camera.js` camera — the one the room is shown under
 */
export function showDirectory(layer, camera) {
    if (framesNothing(camera)) {
        return;
    }

    layer.style.setProperty('--lobby-zoom', String(camera.zoom));
    layer.style.setProperty('--lobby-scale', String(1 / camera.zoom));
}

/**
 * A box's style for its home — at its rect in scene px while it stands on the board, and nothing while it is docked or
 * flows with no room drawn, so it stands in the page; its face's, on the board, sized to the box on the screen over the
 * board's text share and counter-scaled by the two properties `showDirectory()` writes and then by that share, so it
 * fills its box with its text at `text` of the page's size; docked or flowing at the page's text size with no
 * counter-scale. Every member is set either way. Written by `dockingEntry()` alone.
 *
 * @param {{x: number, y: number, w: number, h: number}} rect the box's rect, in scene px
 * @param {number|null} text the board's text share (`boardText()`) while the box stands on the board
 *   (`data-home="board"`), and `null` everywhere else
 * @returns {{box: object, face: object}}
 */
export function boxStyles(rect, text) {
    const drawn = text !== null;

    return {
        box: {
            position: drawn ? 'absolute' : '',
            left: drawn ? `${rect.x}px` : '',
            top: drawn ? `${rect.y}px` : '',
            width: drawn ? `${rect.w}px` : '',
            height: drawn ? `${rect.h}px` : '',
            overflow: drawn ? 'hidden' : '',
        },
        face: {
            width: drawn ? `calc(${rect.w / text}px * var(--lobby-zoom, 1))` : '',
            height: drawn ? `calc(${rect.h / text}px * var(--lobby-zoom, 1))` : '',
            transform: drawn ? `scale(var(--lobby-scale, 1)) scale(${text})` : '',
            transformOrigin: drawn ? '0 0' : '',
        },
    };
}

/**
 * § 12's *Board dock width*: the face, in `em` of its own text, the board's text lays out in. A board at the room's fit
 * that holds it reads at the page's own text size; a smaller one shrinks its text until it does.
 */
export const BOARD_FACE = Object.freeze({ w: 24, h: 15 });

/** § 12's *Notice board dock width*: the notice board's least face, as `BOARD_FACE` is the building line's. */
export const NOTICE_FACE = Object.freeze({ w: 16, h: 29 });

/** The room's two boards, each the member of `lobbyScene()` its box stands at and the least face it is read at. */
export const LINE_BOARD = Object.freeze({ rect: 'board_face', least: BOARD_FACE });
export const NOTICE_BOARD = Object.freeze({ rect: 'notice_face', least: NOTICE_FACE });

/** § 12's *Board dock width*: the least share of the page's `1rem` the board's text may shrink to; under it, dock. */
export const TEXT_FLOOR = 0.6;

/**
 * The window width, in CSS px, from which the directory stands beside the room. Under it the page is one column, and the
 * building line stands first in it rather than in the drawing. ⛔ The sheet's `@media (min-width: 900px)` is the same figure.
 */
export const BESIDE_PX = 900;

/**
 * The share of the page's `1rem` a board's text reads at over `surface`: `1` where the board's face at the room's
 * fit — the camera's fit zoom over the room's extent, times the box's rect — holds its least face at `rem`, and otherwise
 * the share at which it holds it, the narrower of its two figures. The camera's zoom never enters it: the fit's does.
 *
 * @param {{width: number, height: number}} surface the drawing surface in CSS px
 * @param {number} rem the page's `1rem` in CSS px
 * @param {{extent: object, board_face: object, notice_face: object}} scene `building-scene.js`'s `lobbyScene()`
 * @param {{rect: string, least: {w: number, h: number}}} board `LINE_BOARD` or `NOTICE_BOARD`
 * @returns {number}
 */
export function boardText(surface, rem, scene, board) {
    const zoom = fitZoom(surface, scene.extent);
    const face = scene[board.rect];

    return Math.min(1, (face.w * zoom) / (board.least.w * rem), (face.h * zoom) / (board.least.h * rem));
}

/**
 * Where a board's box stands (§ 4.1, decision 72): `flow` with no room drawn; with it drawn, `dock` where the page is
 * one column or the board's text over the surface (`boardText()`) would be under `TEXT_FLOOR` of the page's `rem`, and
 * `board` otherwise.
 *
 * @param {boolean} drawn whether the room is drawn
 * @param {boolean} beside whether the directory stands beside the room (`BESIDE_PX`)
 * @param {{width: number, height: number}} surface the drawing surface in CSS px
 * @param {number} rem the page's `1rem` in CSS px
 * @param {object} scene `building-scene.js`'s `lobbyScene()`
 * @param {object} board `LINE_BOARD` or `NOTICE_BOARD`
 * @returns {'flow'|'dock'|'board'}
 */
export function homeFor(drawn, beside, surface, rem, scene, board) {
    if (!drawn) {
        return 'flow';
    }

    return !beside || boardText(surface, rem, scene, board) < TEXT_FLOOR ? 'dock' : 'board';
}

/**
 * ⭐ THE DOCKING ENTRY — the ONE writer of every state the dock changes (§ 4.1, decision 72). `place(drawn)` asks
 * `homeFor()` over the window's width, the surface as it measures now and the page's `1rem` as a probe measures it, and
 * then moves each box — into the camera's layer for `board`, back to its own place in the markup otherwise — only when its
 * parent is not already the right one, so a render that keeps the home moves nothing; writes its `data-home`, and its and
 * its face's styles (`boxStyles()`). Last it writes the surface's `touch-action`: `none` while either stands on its board,
 * where the gesture wire reads the drags, and `auto` otherwise, where the browser owns every touch. The homes are re-asked on
 * every `resize` and on every change of the page's text size — which fires no `resize` — through a `ResizeObserver` on a
 * hidden `1rem` probe, so neither an `em` bound nor the text share goes stale.
 *
 * @param {Window} win the page's window (its `matchMedia`, its `ResizeObserver` and its `resize`)
 * @param {Document} doc the page's document
 * @param {{building: Element, layer: Element, line: Element, notices: Element, scene: object}} at the surface, which stands
 *   in the room's column; the camera's layer; the two boxes, each in that column with its face its first child; and the
 *   room's scene
 * @returns {{place: function(boolean=): void}}
 */
export function dockingEntry(win, doc, { building, layer, line, notices, scene }) {
    // Each box with what follows it in the markup, which is where it goes back to.
    const boxes = [[line, LINE_BOARD], [notices, NOTICE_BOARD]].map(([box, board]) => ({ box, board, next: box.nextElementSibling }));
    const column = building.parentElement;
    const beside = win.matchMedia(`(min-width: ${BESIDE_PX}px)`);
    const probe = doc.createElement('span');

    probe.setAttribute('aria-hidden', 'true');
    Object.assign(probe.style, { position: 'absolute', width: '1rem', height: '1rem', visibility: 'hidden', pointerEvents: 'none' });
    column.append(probe);

    let drawn = false;

    const place = (isDrawn = drawn) => {
        drawn = isDrawn;
        const surface = { width: building.clientWidth, height: building.clientHeight };
        const rem = probe.getBoundingClientRect().height;
        let anyOnBoard = false;

        for (const { box, board, next } of boxes) {
            const home = homeFor(drawn, beside.matches, surface, rem, scene, board);
            const onBoard = home === 'board';
            const styles = boxStyles(scene[board.rect], onBoard ? boardText(surface, rem, scene, board) : null);

            if (box.parentElement !== (onBoard ? layer : column)) {
                if (onBoard) {
                    layer.append(box);
                } else {
                    column.insertBefore(box, next);
                }
            }

            box.setAttribute('data-home', home);
            Object.assign(box.style, styles.box);
            Object.assign(box.firstElementChild.style, styles.face);
            anyOnBoard ||= onBoard;
        }

        building.style.touchAction = anyOnBoard ? 'none' : 'auto';
    };

    new win.ResizeObserver(() => place()).observe(probe);
    win.addEventListener('resize', () => place());

    return { place };
}

/** An element of `tag` with `className` and, where given, its text. */
function el(doc, tag, className, text = null) {
    const node = doc.createElement(tag);

    node.className = className;

    if (text !== null) {
        node.textContent = text;
    }

    return node;
}

/** The fill a chip or a marker reads: its member's `--state-<member>` token, or the sheet's unrecognised ink. */
function fill(state, recognised) {
    return recognised ? `var(--state-${state})` : 'var(--state-ink-unconfirmed)';
}

/** A tally's chips, one element each (§ 4.1) — a plaque's, and the building line's. */
export function chipSpans(doc, chips) {
    return chips.map((chip) => {
        const node = el(doc, 'span', `lobby-chip${chip.recognised ? '' : ' unrecognised'}`, chip.text);

        node.style.setProperty('--fill', fill(chip.state, chip.recognised));

        return node;
    });
}

/**
 * One plaque, as elements: the name row — the numeral, the floor's name as the plaque's one link (to its key's route,
 * named by the plaque's accessible name), the rooms where the plaque names any, the agents and desks — the tally row
 * (one chip per member), the marker row (the first markers and the *+N more* tag), one row per attention part, and
 * the totals row. A floor with an agent that needs a person is ringed where it stands: the building's order is kept.
 *
 * @param {Document} doc the page's `document`, or the probe's stand-in
 * @param {object} plaque a `lobby-model.js` plaque
 * @param {number} index its place in the directory, from `0`
 */
export function plaqueRow(doc, plaque, index) {
    const row = el(doc, 'li', `lobby-plaque${plaque.needs_person ? ' needs-person' : ''}`);

    row.dataset.floor = plaque.floor;
    row.dataset.key = `floor:${plaque.floor}`;

    const head = el(doc, 'div', 'lobby-plaque-row lobby-plaque-head');
    const link = el(doc, 'a', 'lobby-plaque-name');

    link.href = plaque.href;
    link.setAttribute('aria-label', plaque.accessible_name);
    link.append(el(doc, 'span', 'lobby-plaque-numeral', String(index + 1)), doc.createTextNode(plaque.name));
    head.append(link);

    // § 4.1 row 1: a floor of more than one room names its rooms, each by its `install_id` alone; a room the fleet
    // reports no seat for is marked as such in § 4.6's words.
    if (plaque.rooms.length > 1 || plaque.rooms.some((room) => !room.reported)) {
        head.append(el(doc, 'span', 'lobby-plaque-rooms', `rooms: ${plaque.rooms
            .map((room) => (room.reported ? room.install_id : `${room.install_id} (${ROOM_NOT_REPORTED})`))
            .join(', ')}`));
    }

    head.append(el(doc, 'span', 'lobby-plaque-staffing', plaque.staffing.text));

    const tally = el(doc, 'div', 'lobby-plaque-row lobby-plaque-tally');

    tally.append(...chipSpans(doc, plaque.chips));

    const markerRow = el(doc, 'div', 'lobby-plaque-row lobby-plaque-markers');

    for (const marker of plaque.markers.shown) {
        const node = el(doc, 'span', `lobby-marker ${marker.shape}`);

        node.setAttribute('role', 'img');
        node.setAttribute('aria-label', marker.name);
        node.style.setProperty('--fill', fill(marker.state, marker.recognised));
        markerRow.append(node);
    }

    if (plaque.markers.more !== null) {
        markerRow.append(el(doc, 'span', 'lobby-marker-more', plaque.markers.more));
    }

    row.append(head, tally, markerRow);

    // § 4.1: the attention line names only what needs a look, a row per part, and is ABSENT when nothing does.
    for (const part of plaque.attention ?? []) {
        const line = el(doc, 'div', `lobby-plaque-row lobby-plaque-attention ${part.part}`, part.text);

        row.append(line);
    }

    row.append(el(doc, 'div', 'lobby-plaque-row lobby-plaque-totals', plaque.floor_totals.text));

    return row;
}

/**
 * § 9 F17's directory: an install of the snapshot as a plain link, *`install_id` — no floor claimed*, with no plaque
 * figures — every seat still reachable through its own link, which § 4.4 resolves once the layout is readable.
 */
export function unclaimedRow(doc, room) {
    const row = el(doc, 'li', 'lobby-plaque unclaimed');
    const link = el(doc, 'a', 'lobby-plaque-name', `${room.install_id} — no floor claimed`);

    row.dataset.key = `room:${room.install_id}`;
    link.href = room.href;
    row.append(link);

    return row;
}

/**
 * The plaque `old` brought up to `fresh` IN PLACE, keeping its link element — the one a keyboard focuses — and its name
 * row: the link's href, name and text are rewritten, the name row's other parts and every other row replaced, and the
 * plaque's own class — its ring — is the fresh one's. A focused
 * link is never removed from the document, so a re-render (the 1 s tick's included) never takes the keyboard's focus.
 */
function patchPlaque(old, fresh) {
    const [oldHead] = old.children;
    const [freshHead, ...rows] = [...fresh.children];
    const link = oldHead.firstElementChild;
    const freshLink = freshHead.firstElementChild;

    link.href = freshLink.href;
    link.setAttribute('aria-label', freshLink.getAttribute('aria-label'));
    link.replaceChildren(...freshLink.childNodes);

    while (oldHead.lastChild !== link) {
        oldHead.lastChild.remove();
    }

    oldHead.append(...[...freshHead.children].slice(1));

    while (old.lastChild !== oldHead) {
        old.lastChild.remove();
    }

    old.append(...rows);
    old.className = fresh.className;
}

/** A kept row brought up to date: a plaque in place (`patchPlaque()`), an unclaimed room's link in place, the empty line as it is. */
function patchRow(old, fresh) {
    if (old.dataset.key.startsWith('floor:')) {
        patchPlaque(old, fresh);

        return;
    }

    if (old.dataset.key.startsWith('room:')) {
        const link = old.firstElementChild;
        const freshLink = fresh.firstElementChild;

        link.href = freshLink.href;
        link.textContent = freshLink.textContent;
    }
}

/**
 * The directory's list for one summary: a plaque per floor, in the model's order, or under § 9 F17 the snapshot's
 * installs unclaimed — and, with neither, the layout's being awaited or the fleet's having none IN WORDS, because an empty list and a lobby that
 * failed to draw are the same pixels.
 *
 * ⛔ A RE-RENDER KEEPS THE KEYBOARD's PLACE. Where the list already holds the same rows in the same order — a plaque per
 * floor, or § 9 F17's unclaimed rooms, keyed by `data-key` — each is brought up to date in place (`patchRow()`), so a
 * focused link stays focused across every render and every 1 s tick, and the page's scroll stays where the viewer left
 * it. Any other change rebuilds the list.
 *
 * @param {Document} doc the page's `document`, or the probe's stand-in
 * @param {Element} list the plaques' list, `#lobby-floors`
 * @param {{floors: Array<object>, unclaimed: Array<object>, layout_pending: boolean|undefined}} summary the lobby frame's `summary`
 */
export function renderDirectory(doc, list, summary) {
    const rows = [
        ...summary.floors.map((plaque, i) => plaqueRow(doc, plaque, i)),
        ...summary.unclaimed.map((room) => unclaimedRow(doc, room)),
    ];

    if (rows.length === 0) {
        const none = el(doc, 'li', 'lobby-plaque none', summary.layout_pending
            ? 'waiting for the building layout'
            : 'no installs are provisioned — the fleet reports none');

        none.dataset.key = summary.layout_pending ? 'pending' : 'none';
        rows.push(none);
    }

    const held = [...list.children];
    const keyOf = (li) => li.dataset.key ?? null;
    const same = held.length === rows.length && held.every((li, i) => keyOf(li) !== null && keyOf(li) === keyOf(rows[i]));

    if (!same) {
        list.replaceChildren(...rows);

        return;
    }

    held.forEach((li, i) => patchRow(li, rows[i]));
}
