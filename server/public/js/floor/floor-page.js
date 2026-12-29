/**
 * THE FLOOR PAGE's WIRING, ITS RENDERER A PARAMETER — `docs/design/FLOOR.md` Appendix B row 8, § 4.4's `/floor/{floor}`;
 * hoisted out of `floor/main.js` (`docs/design/plan-13033-stage2-3d-floor.md` § 4, M6 and round 3's M2; card#13033 stage 2
 * slice 2) so the 2-D page and the 3-D floor (`/floor/{floor}/3d`, slice 4) are one page over two renderers, never two
 * copies of this wiring. `floor/main.js` calls it with `floor/painter-renderer.js` and `route: '2d'`.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ THE RENDERER CONTRACT. `renderer` answers two things, and the page touches no camera module itself:
 *  · `camera(screen, moved)`, called at once — `{ show(camera), current(camera), fit(), focus(key, inset), uncover(),
 *    resize(surface), gestures(stage), keys: { acts, shortcuts? } }`: what the page shows a camera with, the camera a paint
 *    draws at (`current()`, a glide's step where one is in flight), *Fit the floor*, a desk brought into what a card over
 *    the drawing leaves of it (`inset`, CSS px) and that card gone, what the drawing's `ResizeObserver` calls, the pointer's
 *    wiring on the stage, and the acts `wire/camera-keys.js` is handed with the shortcuts `offerKeys()` names (its own
 *    default where a renderer gives none). Bound before the art answers because the page wires its surface, gestures,
 *    keys and *Fit* at load, as it did inline: a resize before the art answers still reaches the screen. It calls
 *    `moved(camera, led)` with every camera it shows itself, `null` where the view is no scene rect at a zoom; `led` is
 *    whether the view went to where the keyboard's focus did, and not where the viewer moved it.
 *  · `create(art, hooks)`, called once the art modules have answered (`loadArt()`) — the drawing, `{ paint(scene,
 *    camera), swapProps(changes), refresh(view), paintCab(host, ride), cabTheme(dialog) }`, over `hooks` `{ failed, select,
 *    link, ride, rideNow, clock }` — `swapProps()` puts another prop on desks the last paint drew, with no paint between (each
 *    `{ key, element }`, a work act's: § 6.9), and a renderer that draws no act does nothing; `link(seatId)` the desk's drill-down URL on this route, for a renderer that writes its desks as links;
 *    `rideNow()` the ride at this instant or `null`, for a renderer that steps the ride's leaves itself: the ride's clock
 *    can start again after a paint (§ 4.5's arrival), which the painted scene's `ride` does not see.
 * `route` is `'2d'` or `'3d'`: the URL shape the page reads and writes (§ 4.4; the 3-D floor's segment follows the
 * floor's, the seat's follows it; `floor/floor-screen.js`'s `floorRoute()` states it), and the kind of the routes the
 * cab's stops lead to — a ride arrives on the route kind it began on (§ 4.5).
 *
 * ⛔ THIS FILE DECIDES NO WORD AND NO ORDER. The floor, its desks, the room render, the coordination line and the failure
 * renders are `floor/floor-screen.js`'s frame; the health line is `floor/status-strip.js`'s, written by `floor/health-paint.js`; who needs a person — the
 * tab's title, the header's list, the roster's first rows — is `floor/attention.js`'s over the page's `FleetClient`; and
 * the roster's cards and its dock are `desk/roster.js`'s. Every one of those is exercised headlessly under `node`. What IS
 * checked of this file is that every element id it addresses exists on `resources/views/floor.blade.php` and the reverse
 * (`FloorPageWiringTest`). If a rule appears below that is not in one of those modules, it is in the wrong file.
 *
 * ⛔ THE CLIENT PROTOCOL IS CONSTRUCTED WITH ITS SCHEDULER, AND ONLY WITH IT (Appendix B row 8's ⛔) — by
 * `wire/live-page.js`, which the lobby shares since card#7341 step 9. A real `EventSource` held without the stream
 * recovery inherits the browser's own reconnect, which re-runs none of § 2.2's steps 1–5; the wiring test reds if this
 * page stops constructing it there.
 *
 * ⛔ THE BOUND A PAGE NEEDS AND THE HARNESS MUST NOT HAVE IS APPLIED FOR IT: the animation log is `wire/live-page.js`'s,
 * constructed with § 12's retention (`ANIMATION_LOG_RETENTION`, § 14 item 26). The floor screen's `post_ref` memory is
 * bounded by § 12's *Remembered coordination post identities* inside the screen itself (`coord/post-memory.js`,
 * card#12239), so a harness run carries it too.
 *
 * ⛔ A RENDER FOLLOWS EVERY THING THAT CAN CHANGE WHAT THE PROTOCOL HOLDS, coalesced into one `screen.render()` at a time
 * (`wire/live-page.js` says why). The 1 s age tick re-draws the desks' ages from the last frame and drains nothing (§ 2.5).
 *
 * ⛔ THE ROOM IS DRAWN BY THE RENDERER FROM THE FRAME's `scene` (Appendix B row 14). This file imports the art modules
 * (`loadArt()`, the asset route's URLs), hands the screen the scene's inputs once they answer, and paints each frame's
 * scene; the renderer reports every asset it could not draw back to the screen, which is § 9 F14's placeholder and the
 * strip's `art` line on the next render. Below the drawing each desk is also its row of the LIST VIEW (Appendix B row
 * 15, slice A), the desks as text beside the drawing at every size: `desk/desk-list.js`'s `deskListRow()` decides every
 * line from the desk model and this file paints them.
 *
 * ⛔ THE CAMERA IS THE RENDERER's (Appendix B row 15, § 4.5); this file supplies the drawing surface's size — the drawing
 * element's own box, re-read whenever it changes — wires the keyboard and the zoom buttons (through
 * `wire/camera-keys.js`, which the lobby shares) to the renderer's acts and *Fit the floor* to its fit, and offers them
 * from each frame's camera. The drawing is shown at every window size — there is no minimum and no substitute view
 * (§ 4.5, the operator's ruling of 2026-10-01 on card#7341): a window smaller than the room is one the viewer pans and
 * zooms across, and the desk list — `paintDesks()`, over `deskListRow()` — is painted below it at every size too.
 *
 * ⛔ THE DRILL-DOWN IS OPENED FROM A DESK AND CLOSED TO THE FLOOR WITHOUT LEAVING THE PAGE (§ 4, § 4.3; Appendix B row
 * 10). Selecting a desk pushes the seat's URL (§ 4.4) into the browser's history and asks the screen to open the panel;
 * the URL is the screen's to decide (`frame.seat`) and this file's to perform, as the floor segment's redirect already
 * is — a panel a retirement closed takes the seat segment off the URL with it. The panel's strings are
 * `drilldown/main.js`'s slots over the model the frame carries; nothing is fetched here, and no second stream is opened.
 * The keyboard follows it: `drilldown/panel-focus.js` moves focus in and hands it back, and Escape closes the panel as
 * its button does — except in the cab, whose dialog has an Escape of its own.
 *
 * ⛔ THE ELEVATOR RIDES, AND THE PAGE PERFORMS THE RIDE THE SCREEN DECIDES (§ 4.5, card#11795). The drawn elevator is the
 * renderer's control, and its press is the screen's `ride()`; everything after it — each phase's entry, the ride's one
 * timer, the cab dialog (`#floor-cab`, `partials/ride-cab.blade.php` under the `floor` prefix), a stop's press, the
 * cab's Escape, and the departing page's one `pageswap` rule — is `wire/ride-page.js`'s, which the lobby wires with its
 * own dialog (card#12113: one ride, one cab). This file hands it the screen, its paint, the renderer's `paintCab()`, the
 * drawn elevator and the last painted frame's ride, and calls its `perform()` last in every paint; a press's fetches for
 * the floor behind the cab's doors (card#12987) each ask for a render as they land, so the cab repaints on the floor's
 * arrival. The arrival is the layout head script's (`wire/ride-arrival.js` says how the halves meet): the screen is told
 * before its first render, and the hold ends on the first frame that drew a scene — `revealed()` is called there and
 * nowhere else.
 *
 * ⛔ A WALL SCREEN (§ 4.4) IS THIS PAGE WITH `wire/wall-mode.js` STARTED ON IT: every address the page writes keeps the
 * parameter, and a resize of the drawing fits the floor again, since nobody is there to press *Fit the floor*.
 */

import { arrange } from '../wire/arrange.js';
import { pageElement, sayIn } from '../wire/page-element.js';
import { livePage } from '../wire/live-page.js';
import { startAgeTicker } from '../wire/age-readout.js';
import { ROUTE_SEGMENTS, floorRoute, startFloorScreen } from './floor-screen.js';
import { renderCompose, renderDrillDown } from '../drilldown/main.js';
import { ComposeBox } from '../drilldown/compose-box.js';
import { PanelFocus } from '../drilldown/panel-focus.js';
import { loadArt, measurer } from './painter.js';
import { artInputs } from './floor-compose.js';
import { cameraKeys, offerKeys } from '../wire/camera-keys.js';
import { deskListRow } from '../desk/desk-list.js';
import { arrival, revealed } from '../wire/ride-arrival.js';
import { ridePage } from '../wire/ride-page.js';
import { keyOf } from '../wire/seat-key.js';
import { attentionTitle } from '../wire/needs-person.js';
import { WALL_QUERY, isWall, nextStop, wallMode } from '../wire/wall-mode.js';
import { discrepancyNotice } from '../lobby/lobby-model.js';
import { clockTime } from '../wire/clock.js';
import { attentionEntries, attentionNow } from './attention.js';
import { healthLine } from './status-strip.js';
import { healthPaint } from './health-paint.js';
import { NARROW_PX, dockFor, rosterModel } from '../desk/roster.js';
import { agentPictures } from './agent-picture.js';
import { rosterPaint } from './roster-paint.js';
import { deskPeek, deskTags } from './desk-overlay.js';

/**
 * Start the floor page over `document` and `window`.
 *
 * @param {Document} document
 * @param {Window} window
 * @param {{renderer: {camera: function(object): object, create: function(object, object): object}, route: '2d'|'3d'}} options
 */
export function startFloorPage(document, window, { renderer, route }) {
    const kind = ROUTE_SEGMENTS[route];

    const el = (id) => pageElement(document, 'the floor page', id);
    const say = (id, text) => sayIn(el(id), text);

    /** One `<li>` in `node` per line a model has already decided the text of, a line that has not changed left as it is. */
    function items(node, lines) {
        const held = [...node.children];

        lines.forEach((line, i) => {
            const item = held[i] ?? document.createElement('li');

            sayIn(item, line);

            if (i >= held.length) {
                node.append(item);
            }
        });
        held.slice(lines.length).forEach((item) => item.remove());
        node.hidden = lines.length === 0;
    }

    function list(id, lines) {
        items(el(id), lines);
    }

    const root = el('floor');

    /** The furniture box (`resources/floor/furniture-box.js`), as the served page carries it: no scene is laid out without it. */
    const furnitureBox = JSON.parse(root.dataset.furnitureBox);

    /** The document element: the layout head script's record of a ride arrival, and the hold it ended (§ 4.5). */
    const html = document.documentElement;

    /** The header's *Mezzanine* link, which leads to the lobby — the one source of the cab's lobby stop (§ 4.5). */
    const lobbyHref = document.querySelector('a.floor-home').href;

    /** The browser's timers, as the screen's walks and the ride's one timer use them. */
    const timers = { after: (ms, fire) => window.setTimeout(fire, ms), cancel: (id) => window.clearTimeout(id) };

    /**
     * The drawing's zoom buttons — handed to `wire/camera-keys.js` to wire — its framing control, *Fit the floor*, and
     * the gesture hint under the drawing (card#11045): all four offered by `offerKeys()` on every render (card#7343
     * comment 7692).
     */
    const zoomButtons = { zoomIn: el('floor-zoom-in'), zoomOut: el('floor-zoom-out'), fit: el('floor-fit'), hint: el('floor-hint') };

    /** The drawing element — the stage the renderer draws on and the keys are pressed on. */
    const stage = el('floor-drawing');

    /**
     * How many agents need a person (§ 4.4): the browser tab's title, over the page's name — the served one until a floor is
     * composed — and the header's list of them.
     */
    const writeAttention = attentionTitle(document);
    const servedTitle = document.title;

    /** The header's health line and the problems under it, as `floor/health-paint.js` writes them. */
    const writeHealth = healthPaint(document, 'the floor page', 'floor');

    let lastFrame = null;

    /** The renderer's drawing, once the art modules have answered (Appendix B row 14). */
    let drawing = null;

    /**
     * The drawing surface: `#floor-drawing`'s own box, as the lobby reads `#lobby-building`'s. Its height is the page
     * chrome sheet's (`public/css/mezzanine.css`: the room takes the viewport height the chrome above it leaves, which
     * changes whenever a banner, a statement or a notice is shown), so it is read off the element and never off the
     * window — a surface the drawing is not is one the camera fits wrongly, and the painter's `viewBox` then letterboxes
     * the room off every pointer position (card#11045, design review r3 MAJOR-A).
     */
    function surface() {
        const box = el('floor-drawing');

        return { width: box.clientWidth, height: box.clientHeight };
    }

    const { client, clock, alert, fetch: pageFetch, requestRender, log } = livePage(() => screen.render());

    /** § 4.4's URL shapes for this page and its route kind, the floor segment first and the seat's last. */
    function routeOf(floor, seat) {
        return floorRoute(route, floor, seat);
    }

    /** Whether nobody attends this page (§ 4.4's wall screen). */
    const onWall = isWall(document);

    /** `routeOf()` as the browser's address and its next page: a wall screen's stays one when it is loaded again. */
    function addressOf(floor, seat) {
        return routeOf(floor, seat) + (onWall ? WALL_QUERY : '');
    }

    /**
     * The floor segment the page's URLs carry: the drawn floor's own key once a frame has resolved one (§ 4.4 — an
     * address typed in another case reads canonically from then on), else the route's segment as served.
     */
    function floorSegment() {
        return lastFrame?.floor?.key ?? root.dataset.floor;
    }

    /** The seat segment the URL carries now — the one after the route kind's — or `null` on the floor alone. */
    function seatSegment() {
        const parts = window.location.pathname.split('/').filter((part) => part !== '');
        const at = 2 + kind.length;

        return parts.length > at ? decodeURIComponent(parts[at]) : null;
    }

    /** The agents' pictures (`floor/agent-picture.js`), once the art modules have answered; none before. */
    let pictures = () => null;
    const pictureOf = (face) => pictures(face);

    /** The control a desk is drawn as now, or `null`: a paint may make it again. */
    const drawnDesk = (key) => stage.querySelector(`:is(a, [tabindex])[data-key="${CSS.escape(key)}"]`);

    /** The 2-D drawing's name tags (the 3-D floor's labels are a fixed size) and either drawing's peek card (§ 4.2). */
    const tags = route === '2d' ? deskTags(document, el('floor2d-tags')) : null;
    const peek = deskPeek(document, stage, el('floor-peek'), drawnDesk, pictureOf);

    /** The camera the 2-D drawing was last shown with. */
    let shownAt = null;

    function showTags(camera) {
        const at = `${camera.x} ${camera.y} ${camera.zoom}`;
        const same = at === shownAt;

        shownAt = at;
        tags.show(camera);

        return same;
    }

    /** The renderer's camera moved (the contract above): the tags go with it, and the peek card is over. */
    function cameraMoved(camera, led) {
        if (camera === null || !showTags(camera)) {
            peek.moved(led);
        }
    }

    /**
     * Where the keyboard goes as the panel opens, repaints and closes. A close goes to the roster card or the Desks row the
     * desk was opened from, else to the drawn desk, else to the drawing, else, on a floor nothing draws, to the list's disclosure.
     */
    const panelFocus = new PanelFocus(document, el('floor-panel'), (seatId) => [
        drawnDesk(keyOf({ seat_id: seatId })),
        stage,
        el('floor-desks').closest('details').querySelector('summary'),
    ]);

    /** The seat whose desk is to be brought out from behind the panel once the panel is drawn, or `null`. */
    let bringing = null;

    /** § 4.3's "opened by selecting a desk" — from the drawing, the roster or the list, one path; `link` is the one pressed. */
    function openDesk(seatId, link = null) {
        bringing = null;
        peek.dismiss();
        panelFocus.opening(seatId, link);
        window.history.pushState(null, '', addressOf(floorSegment(), seatId));
        screen.openPanel(seatId).then(requestRender);
        requestRender();
    }

    /** What the drawing and the roster share, and the roster's own cards. */
    const shared = el('floor-shared');
    const paintCards = rosterPaint(document, el('floor-roster-cards'), (seatId, link) => {
        openDesk(seatId, link);
        bringing = seatId;
    }, pictureOf);

    /** The window's size the dock was chosen at, or `null` while there is no choice. */
    let dockedAt = null;

    /**
     * Where the roster stands (§ 4.2): the dock chosen over the box the drawing and the roster share, which no choice
     * changes, and the floor's extent; or a stacked list, where the page is too narrow for a choice or draws no floor.
     * With no floor framed the page keeps the dock it has. A choice stands until the window's size changes: a notice or a
     * problem line above the drawing takes height from the box too, and moves no roster.
     */
    function placeRoster() {
        const extent = lastFrame?.scene?.extent ?? null;
        const width = shared.clientWidth;
        const stacked = width < NARROW_PX || root.dataset.webgl === 'none';
        const place = { stacked: String(stacked) };
        const size = `${window.innerWidth} ${window.innerHeight}`;

        if (stacked) {
            place.dock = 'under';
            dockedAt = null;
        } else if (extent !== null && size !== dockedAt) {
            const chrome = stage.parentElement.clientHeight - stage.clientHeight;

            place.dock = dockFor({ w: width, h: shared.clientHeight - chrome }, extent);
            dockedAt = size;
        }

        const moved = Object.entries(place).filter(([name, value]) => shared.dataset[name] !== value);

        for (const [name, value] of moved) {
            shared.dataset[name] = value;
        }

        // At once, and not from the drawing's own observer: the frame being painted may be the one the 3-D floor's entry
        // pose is taken on, over the stage as the dock leaves it.
        if (moved.length > 0) {
            view.resize(surface());
        }
    }

    /**
     * The roster over the same agents the Desks list holds, and its words over the drawing: the tags' and the peek card's.
     * Before a floor has been read, the page's own words stand.
     */
    function paintRoster(listed, { picture, now_ms: nowMs, isConfirmed }) {
        if (!client.feed.applied) {
            return;
        }

        const { header, rows } = rosterModel({
            // A seat can leave between the render the desks were read at and the tick that re-reads their ages.
            seats: listed.flatMap(([key]) => client.seats.get(key) ?? []),
            isConfirmed,
            nowMs,
            picture,
            composed: lastFrame.composed,
            hrefOf: (seatId) => routeOf(floorSegment(), seatId),
        });

        sayIn(el('floor-roster-count'), header);
        paintCards(rows, shared.dataset.dock === 'beside' || shared.dataset.stacked === 'true');
        tags?.paint(rows, lastFrame.scene?.desks ?? []);
        peek.paint(rows);
    }

    /** What the open panel covers of the drawing: its right in a window with room beside the panel, else its foot. */
    function covered() {
        const room = stage.getBoundingClientRect();
        const card = el('floor-panel').getBoundingClientRect();
        // A short sheet can stand wholly below the drawing, and covers none of it.
        const [right, bottom] = [room.right - card.left, Math.max(0, room.bottom - card.top)];

        return room.width - right >= room.height - bottom ? { right } : { bottom };
    }

    /**
     * The desk a roster card opened, brought into view beside the panel — and the whole drawing back once the panel goes. The
     * page first goes to the drawing's top where the drawing is partly out of the window, and on a stacked page, whose panel
     * is a sheet over the window's foot. A page that draws no floor has no desk to bring.
     */
    function bringDesk(panel) {
        if (panel === null) {
            view.uncover();
        } else if (panel.seat.seat_id === bringing) {
            if (root.dataset.webgl !== 'none') {
                const { top, bottom } = stage.getBoundingClientRect();

                if (shared.dataset.stacked === 'true' || top < 0 || bottom > window.innerHeight) {
                    stage.scrollIntoView();
                }

                view.focus(keyOf(panel.seat), covered());
            }

            bringing = null;
        }
    }

    /** The Desks list's rows by seat, each kept for as long as its seat is listed, so the keyboard stays on its link. */
    let deskRows = new Map();

    function deskRow(seatId) {
        const row = { item: document.createElement('li'), link: document.createElement('a'), lines: document.createElement('ul') };

        row.link.addEventListener('click', (event) => {
            event.preventDefault();
            openDesk(seatId, row.link);
        });
        row.item.append(row.link, row.lines);

        return row;
    }

    /**
     * The agents both lists hold, the drawn floor's (§ 4.5): those the frame placed at a desk and those in its overflow
     * row. With no layout held the frame cannot tell which floor a seat is on, and every held seat is listed (§ 9 F17).
     */
    function listedDesks(frame, desks) {
        const onFloor = new Set([...Object.keys(frame.desk_positions ?? {}), ...(frame.overflow ?? [])]);

        return Object.entries(desks).filter(([key]) => !frame.composed || onFloor.has(key));
    }

    /**
     * The roster, and under it the desks, each its list-view row (Appendix B row 15): the row's first line — the
     * nameplate's — is a link to the desk's own drill-down (§ 4.3: "opened by selecting a desk"), and the rest of its lines
     * follow it. The link is a real URL (§ 4.4) so it can be opened, copied or bookmarked; a plain click opens the panel in
     * place.
     */
    function paintDesks(frame, desks, attention) {
        const node = el('floor-desks');
        const listed = listedDesks(frame, desks);

        paintRoster(listed, attention);
        deskRows = new Map(listed.map(([key, desk]) => {
            const [first, ...rest] = deskListRow(desk);
            const row = deskRows.get(key) ?? deskRow(desk.seat_id);
            const { link, lines } = row;

            link.href = routeOf(floorSegment(), desk.seat_id);

            if (link.textContent !== first) {
                link.textContent = first;
            }

            items(lines, rest);

            return [key, row];
        }));
        arrange(node, [...deskRows.values()].map((row) => row.item));
        node.hidden = listed.length === 0;
        node.dataset.dimmed = String(frame.failure.sign_in !== null);
        el('floor-roster-cards').dataset.dimmed = node.dataset.dimmed;
    }

    /**
     * BOARD-TASK § 15.10's compose block (card#9417) — present on an OPERATOR's page only (`@can('operate')`), so on an
     * observer's this is `null` and nothing below touches it. The server's render-time refusal (§ 15.5) and the form's
     * CSRF token are read off the block, once.
     */
    const composeBlock = document.querySelector('[data-panel-compose]');
    const composeBox = composeBlock === null ? null : new ComposeBox(pageFetch, {
        csrf: composeBlock.querySelector('input[name="_token"]')?.value ?? '',
        unconfigured: composeBlock.dataset.composeRefusal ? {
            class: composeBlock.dataset.composeRefusal,
            key: composeBlock.dataset.composeKey || null,
        } : null,
    });

    /** The held seat object the open panel is over — the target line is computed from it alone (§ 15.10). */
    function panelSeat(panel) {
        return panel === null ? null : client.seats.get(keyOf(panel.seat)) ?? null;
    }

    /** The open drill-down, or none — `drilldown/main.js` fills the slots from the frame's model. */
    function paintPanel(panel) {
        if (panel === null) {
            panelFocus.close();

            return;
        }

        panelFocus.paint(panel.seat.seat_id, () => {
            const node = el('floor-panel');

            renderDrillDown(node, panel, pictureOf);
            el('floor-panel-retry').hidden = !panel.can_retry;
            el('floor-panel-more').hidden = !panel.activity.more;

            const seat = panelSeat(panel);

            renderCompose(node, composeBox === null || seat === null ? null : composeBox.view(seat));
        });
    }

    /** The user's close: back to the floor, its address with it. */
    function closePanel() {
        window.history.pushState(null, '', addressOf(floorSegment(), null));
        screen.closePanel();
        requestRender();
    }

    /** The header's health line (§ 5.5): the pill, the tone of each reading that has one, and the problems no other element prints. */
    function paintHealth(frame, pictured) {
        const { feed } = client;
        const counts = client.discrepancyState();
        const discrepancy = feed.applied && counts !== null ? discrepancyNotice(counts.held, counts.total) : null;
        const lastRead = clockTime(client.membershipAsOf);
        const line = healthLine({
            feed,
            fleet: client.fleet,
            strip: frame.strip,
            picture: pictured,
            last_read: client.membershipAsOf,
            discrepancy,
            layout_failure: frame.statement,
            map_failed: frame.rooms.some((room) => room.map_failed === true),
            undrawn: root.dataset.webgl === 'none',
            art_failed: frame.strip.art !== null,
        });

        writeHealth(line);
        say('floor-last-read', lastRead === null ? 'not read yet' : `last read ${lastRead}`);
        say('floor-discrepancy', discrepancy);
    }

    /**
     * Who needs a person, and whether the page's picture is current, onto the three places outside the roster that say so.
     * The roster is painted from the answer, so the four change together (§ 4.4).
     */
    function paintAttention(frame) {
        const attention = attentionNow(client, clock.now());
        const entries = attentionEntries(attention.needing, screen.floors(), (floor, seatId) => routeOf(floor.floor, seatId));

        paintHealth(frame, attention.picture);
        writeAttention(frame.floor === null ? servedTitle : `${frame.floor.name} · Mezzanine`, attention.picture, entries);
        alert.after(attention, entries);
        wall?.after(attention, entries);

        return attention;
    }

    function paint(frame) {
        lastFrame = frame;

        // § 4.4 row 3: the redirect is decided by the screen and performed here — on the FLOOR segment, with the seat
        // segment untouched ("a published drill-down link resolves for the same reason a published floor link does").
        if (frame.redirect !== null) {
            window.location.replace(addressOf(frame.redirect, frame.seat));

            return;
        }

        // The seat segment follows the screen's: a panel a retirement closed takes it off the URL. The floor segment is
        // the drawn floor's key (§ 4.4, card#13117), so `/floor/The-Nook` reads `/floor/the-nook` once it is drawn.
        const route = routeOf(floorSegment(), frame.seat);

        if (window.location.pathname !== route) {
            window.history.replaceState(null, '', addressOf(floorSegment(), frame.seat));
        }

        const strip = frame.strip;
        const attention = paintAttention(frame);

        say('floor-feed', `feed: ${strip.feed}`);
        say('floor-connection', `stream: ${strip.connection}`);
        say('floor-resyncs', strip.resyncs);
        say('floor-fleet-counts', `building: ${strip.totals}`);
        say('floor-last-message', strip.last_message);
        // § 9 F14: the strip's own line when art the room drawing asked for did not load.
        say('floor-art', strip.art);

        for (const indicator of strip.indicators) {
            say(`floor-${indicator.key}`, indicator.detail === null
                ? `${indicator.label}: ${indicator.value}`
                : `${indicator.label}: ${indicator.value} · ${indicator.detail}`);
        }

        const failure = frame.failure;

        say('floor-statement', failure.statement);
        say('floor-kept', failure.kept);
        say('floor-banner', failure.banner);
        say('floor-layout-statement', frame.statement);
        el('floor-signin').hidden = failure.sign_in === null;
        say('floor-signin-prompt', failure.sign_in?.prompt ?? null);
        say('floor-not-live', failure.sign_in?.label ?? null);

        // § 4.6: the floor's name, as the screen carries it; before a floor is composed the heading names the segment
        // the route was entered on. The page header's nav item for this page carries the same name.
        el('floor-name').textContent = el('nav-floor').textContent = frame.floor === null ? `The floor ${root.dataset.floor}` : frame.floor.name;

        // § 6.5: a room with no value is drawn as having none — "unset", never a plausible time.
        const room = frame.room;
        const face = el('floor-clock');

        face.textContent = room === null ? 'clock not set — no live feed yet' : `${room.text} (${room.label})`;
        face.setAttribute('aria-label', room === null ? 'clock not set' : room.text);
        say('floor-sky', room === null ? 'sky not set' : `sky: ${room.sky}`);

        list('floor-notices', [...frame.notices]);
        list('floor-rooms', frame.composed ? [] : frame.rooms.map((r) => `${r.install_id} — no floor claimed`));
        list('floor-overflow', [...(frame.overflow ?? [])]);
        // card#12239: no coordination list — nothing coordination-related is held on this page (FLOOR.md § 5.7); each
        // post is an edge drawn on arrival, and an end it could not draw is a line of the log.

        // § 9 F6/F7: the floor beneath the sign-in prompt is dimmed, never blanked — the drawing as the list.
        el('floor-drawing').dataset.dimmed = String(frame.failure.sign_in !== null);
        el('floor-camera').hidden = frame.scene === null;
        // The camera is offered only while it frames the floor (card#7343 r4b, comment 7692): with nothing framed its
        // controls do nothing, so the zoom buttons and *Fit the floor* are hidden and the drawing is no tab stop and
        // names no keys. Whether a floor is framed is the screen's (`frame.camera`), whichever renderer draws it.
        offerKeys(el('floor-drawing'), zoomButtons, frame.camera, view.keys.shortcuts);

        placeRoster();

        // § 4.5: the room is drawn at every window size. A render never moves the viewer: a glide in flight keeps its
        // step, and otherwise the drawing shows the screen's camera, which the render left where the viewer put it.
        const camera = view.current(frame.camera);

        peek.during(() => drawing?.paint(frame.scene ?? null, camera));
        paintDesks(frame, frame.desks.desks, attention);

        if (tags !== null) {
            showTags(camera);
        }

        paintPanel(frame.panel);
        bringDesk(frame.panel);
        list('floor-log', client.eventLog);
        el('floor-log-link').hidden = client.eventLog.length === 0;

        // § 4.5: the arrival's hold ends on the first drawn scene — on nothing else (`wire/ride-arrival.js`).
        if (frame.scene !== null) {
            revealed(html);
        }

        // Last, so a phase performed at once paints its next frame over this one, never under it.
        cab.perform({
            ride: frame.ride,
            cab: frame.scene?.ride ?? null,
            feed: `feed: ${frame.strip.feed}`,
            layout: frame.last_known_layout === null || frame.last_known_layout === false ? null : frame.last_known_layout,
        });
    }

    /** The drawn elevator, which the renderer rebuilds on every paint. */
    function elevator() {
        return el('floor-drawing').querySelector('[data-key="elevator"]');
    }

    /**
     * THE ELEVATOR's CAB (§ 4.5, card#11795) — the page's `#floor-cab` dialog, wired to the screen's ride by the module
     * both pages share (card#12113). The drawing is the renderer's `paintCab()`, from the frame's `scene.ride`, once the
     * art has answered.
     */
    const cab = ridePage({
        prefix: 'floor',
        screen: () => screen,
        paint,
        paintCab: (host, ride) => drawing?.paintCab(host, ride),
        elevator,
        lastRide: () => lastFrame?.ride ?? null,
        timers,
    });

    const screen = startFloorScreen(client, pageFetch, clock, log, paint, {
        floor: root.dataset.floor,
        seat: root.dataset.seat === '' ? null : root.dataset.seat,
        // § 4.5: the cab's stops are routes of this kind, so a ride arrives on the route kind it began on.
        route,
        reduce: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        surface: surface(),
        lobby_href: lobbyHref,
        // § 6.2's walk note item 4: a walk's last frame is a paint-only refresh on the browser's timer — it reaches
        // `paint` and never `screen.render()`, so it drains nothing and writes no animation-log row.
        timers,
        // § 6.9: a work act's prop at the end of its dwell — into the drawing as it stands, and never a paint.
        swapProps: (changes) => drawing.swapProps(changes),
        // card#12987: a ride's press-time fetch for the view behind the cab's doors asks for a render as it lands.
        wake: requestRender,
    });

    /** The renderer's camera over the screen (the contract above): bound now, before the art answers. */
    const view = renderer.camera(screen, cameraMoved);

    /** The wall screen (§ 4.4), its tour on this page's own kind of floor route; `null` on a page a person attends. */
    const wall = onWall ? wallMode({
        doc: document,
        view: window,
        fetch: (address) => window.fetch(address),
        location: window.location,
        health: el('floor-health'),
        feed: () => client.feed,
        next: () => {
            const { isConfirmed } = attentionNow(client, clock.now());
            const stop = nextStop(screen.floors(), client.seats.values(), isConfirmed, lastFrame?.floor?.key ?? null);

            return stop === null ? null : addressOf(stop.floor, null);
        },
    }) : null;

    // § 4.5: entered by a ride — the layout head script's record — so the first drawn scene arrives (the screen's
    // `arriving`), told before the first render.
    const rideArrival = arrival(html, performance.now());

    if (rideArrival !== null) {
        screen.arriveByRide(rideArrival);
    }

    // § 2.5's 1 s tick: the ages over the desks the last render read — and the open panel's — with nothing drained.
    // The breaks move on first, so the scene the drawing is refreshed from is this instant's.
    startAgeTicker(screen.desks, clock, window, (readouts) => {
        if (lastFrame !== null) {
            const desks = screen.desks.view(readouts);

            screen.advance();
            peek.during(() => drawing?.refresh(screen.sceneView(desks)));
            paintDesks(lastFrame, desks.desks, paintAttention(lastFrame));

            paintPanel(screen.panelView(lastFrame.floor?.name ?? null));
        }
    });

    // Appendix B row 14: the art modules, by the asset route. The screen draws no scene until they have answered; a
    // module that failed is reported as the failed asset it is (§ 9 F14).
    loadArt().then(({ characters, props, registry, themes, failed }) => {
        drawing = renderer.create({ characters, props, themes, registry }, {
            failed: (ids) => {
                screen.assetsFailed(ids);
                requestRender();
            },
            select: openDesk,
            link: (seatId) => routeOf(floorSegment(), seatId),
            ride: () => cab.act(screen.ride()),
            rideNow: () => screen.rideNow(),
            clock,
        });
        pictures = agentPictures({ characters, chair: themes[registry?.HOUSE_THEME]?.chair ?? null, box: furnitureBox });
        // § 4.5 (card#12039): the cab's drawing and its button popup in the house theme's elevator palette.
        drawing.cabTheme(cab.dialog);

        screen.sceneInputs(artInputs({ box: furnitureBox, characters, registry, themes }, measurer()));
        screen.assetsFailed(failed);
        requestRender();
    });

    // § 4.3: the panel's user actions. Each asks for a render once its requests have answered.
    el('floor-panel-close').addEventListener('click', closePanel);
    panelFocus.escape(window, cab.dialog, closePanel);
    peek.escape(window);
    el('floor-panel-retry').addEventListener('click', () => {
        screen.retryPanel().then(requestRender);
    });
    el('floor-panel-more').addEventListener('click', () => {
        screen.morePanel().then(requestRender);
    });

    // BOARD-TASK § 15.10: the compose post — one press, one request, the render asked for on the answer.
    // `compose-box.js` refuses a press while one is in flight, so a double click sends one comment.
    composeBlock?.querySelector('[data-panel-compose-post]')?.addEventListener('click', () => {
        const seat = panelSeat(lastFrame?.panel ?? null);

        if (seat !== null) {
            composeBox.post(seat, composeBlock.querySelector('[data-panel-compose-text]').value).then(requestRender);
            requestRender();
        }
    });

    // Appendix B row 15: the viewer's camera (§ 4.5, the operator's ruling of 2026-10-01 on card#11045). The pointer is
    // the renderer's to wire (`gestures`); the keyboard and the zoom buttons are `wire/camera-keys.js`'s — the lobby's
    // too — over the renderer's acts. None renders — each shows the camera an act hands back, and each leaves its event
    // to the browser while the camera frames nothing (card#7343 r4b).
    view.gestures(stage);
    cameraKeys(stage, zoomButtons, view.keys.acts, view.show);
    el('floor-fit').addEventListener('click', () => {
        view.fit();
    });
    // A resize of the DRAWING reaches the renderer's camera at once, before the render it asks for. The drawing's box,
    // not the window's: the chrome above it grows and shrinks with what the page has to say (a banner, a statement, a
    // notice), and each of those resizes the drawing with no window resize at all (card#11045, design review r3 MAJOR-A).
    new ResizeObserver(() => {
        view.resize(surface());

        if (onWall) {
            view.fit();
        }

        requestRender();
    }).observe(stage);
    // The dock is asked again when the box it is chosen over changes; the drawing's own resize then re-reads its surface.
    new ResizeObserver(placeRoster).observe(shared);

    // Back and forward move the seat segment; the screen resolves it on the next render (§ 4.4).
    window.addEventListener('popstate', () => {
        screen.routeSeat(seatSegment());
        requestRender();
    });

    // § 4.4: "deep-linking to a floor on a cold start runs the whole of § 2.2 first".
    client.start();
    screen.enter().then(requestRender);
}
