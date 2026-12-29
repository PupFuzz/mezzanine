/**
 * The lobby, wired to the page — `docs/design/FLOOR.md § 4.1`, § 4.4's `/` row, § 4.5's ride, Appendix B rows 9 and 24.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ THIS FILE DECIDES NOTHING. The strings it writes come from `lobby-screen.js`'s frame — built over
 * `lobby-model.js`, `../floor/status-strip.js`, `../wire/failure-render.js` and `../wire/ride.js` — and, for the tab's
 * title, the header's list of who needs a person, the health line and the notice board, from `../floor/attention.js` over
 * the page's `FleetClient`, `../floor/status-strip.js`'s `healthLine()` and `headlines.js`'s `boardNotes()`; every
 * one of those is exercised headlessly under `node`. What IS checked of this layer is that every element
 * id it addresses exists on the page and the reverse, and how it wires the protocol, the camera and the ride
 * (`LobbyPageWiringTest`); the room's paint and the directory's are `building-paint.js`'s and `directory.js`'s, which
 * probes drive on a stand-in DOM.
 *
 * ⛔ THE LOBBY RUNS THE CLIENT PROTOCOL (card#7341 step 9). `wire/live-page.js` constructs it with its scheduler — the
 * floor page's own construction, shared — so this page opens the stream, reads the snapshot through the protocol and
 * renders the population the protocol holds. § 4.1's discrepancy trigger is the protocol's alone.
 *
 * ⛔ NO ANIMATION BUT A17's SKY AND A28's WALKERS. § 6.5: "a snapshot never animates". An agent that arrived or left crosses
 * the room (`lobby-walks.js`), repainted on each of the browser's frames while anyone does. The other § 6.2 row is A17's — the
 * room's one window (§ 4.1) — whose value the screen sets on a delivered `feed.heartbeat` and which this page paints as
 * a STEP through the page's bounded animation log (`wire/live-page.js`), which this page hands to the screen and uses
 * nowhere else. The cab, and the elevator's leaves but for a walker, are the viewer's own ride (§ 6.3's exception), the camera's glides
 * the viewer's own head (§ 4.5): neither is a fact.
 *
 * A WALL SCREEN (§ 4.4) is this page with `wire/wall-mode.js` started on it: its tour begins here, and a resize fits the
 * room again.
 *
 * ⭐ THE ROOM, THE DIRECTORY AND THE CAMERA (§ 4.1, § 4.5). `#lobby-building` is the drawing surface — a clipping
 * drawing only while the room is drawn (`building-scene.js`'s `surfaceStyle()`) — and `#lobby-room` the camera's layer
 * in it: the room's drawing (`building-paint.js`'s `roomDrawing()`) and, while the room is drawn and the board's
 * fitted face is not under § 12's *Board dock width*, the building line's box at the board's rect, moved and scaled by
 * the camera's one transform, its text shrunk on a small board. Otherwise the line stands above the room. The notices
 * stand on the notice board on the same terms, and otherwise under the room. Where each stands, its `data-home` and
 * the surface's `touch-action` are `directory.js`'s `dockingEntry()`'s alone, which this file calls on every paint
 * (decision 72). The directory stands beside the room, or under it in a narrow window, as tall as its plaques: the
 * page scrolls and it never does, and the camera never moves for it. The camera hook, `view()`, is the one place a
 * camera is shown — fit, wheel, pinch, key, drag, every glide step, resize — and it calls `directory.js`'s
 * `showDirectory()`, the one writer of the line's counter-scale, on every camera it shows and never from a render. The
 * wheel, the drag, the pinch, the keys, the zoom buttons and *Fit the lobby* are the floor page's own wires
 * (`wire/camera-gestures.js`, `wire/camera-keys.js`, `wire/camera-view.js`).
 *
 * ⭐ THE ELEVATOR RIDES AS THE FLOOR's DOES (§ 4.5, card#12113). The drawn elevator is a control in the room
 * (`building-paint.js`), and its press is the screen's `ride()`; everything after it — each phase's entry, the ride's
 * one timer, the cab dialog (`#lobby-cab`, `partials/ride-cab.blade.php` under the `lobby` prefix), a stop's press,
 * the cab's Escape, and the departing page's one `pageswap` rule — is `wire/ride-page.js`'s, which the floor wires with
 * its own dialog. This file hands it the screen, its paint, `floor/cab-paint.js`'s `paintCab()`, the drawn elevator
 * and the last painted frame's ride, and calls its `perform()` last in every paint. The cab and the room's cab are in
 * the house theme's elevator palette once `loadHousePalette()` answers. A press's fetches for the floor behind the cab's
 * doors (card#12987) each ask for a render as they land, so the cab repaints on the floor's arrival. The arrival is the layout head script's: the
 * screen is told before its first render, and the hold ends on the first frame that drew the room — `revealed()` is
 * called there and nowhere else.
 */

import { livePage } from '../wire/live-page.js';
import { startAgeTicker } from '../wire/age-readout.js';
import { cameraView } from '../wire/camera-view.js';
import { cameraGestures } from '../wire/camera-gestures.js';
import { cameraKeys, offerKeys } from '../wire/camera-keys.js';
import { framesNothing } from '../wire/camera.js';
import { arrival, revealed } from '../wire/ride-arrival.js';
import { pageElement, sayIn } from '../wire/page-element.js';
import { ridePage } from '../wire/ride-page.js';
import { attentionTitle } from '../wire/needs-person.js';
import { WALL_QUERY, isWall, nextStop, wallMode } from '../wire/wall-mode.js';
import { attentionEntries, attentionNow } from '../floor/attention.js';
import { cabTheme, loadCharacters, loadHousePalette, paintCab } from '../floor/cab-paint.js';
import { healthPaint } from '../floor/health-paint.js';
import { healthLine } from '../floor/status-strip.js';
import { startLobbyScreen } from './lobby-screen.js';
import { boardNotes } from './headlines.js';
import { needPersonLine, startFailure } from './lobby-model.js';
import { lobbyScene, surfaceStyle } from './building-scene.js';
import { paintRoom, roomDrawing, themeRoomCab } from './building-paint.js';
import { chipSpans, dockingEntry, renderDirectory, showDirectory } from './directory.js';
import { renderNoticeBoard } from './notice-board.js';
import { walkerPainter } from './walker-paint.js';

/**
 * A missing element throws (`wire/page-element.js`), leaving the page's own placeholders standing — each of which says it
 * is WAITING, never a zero and never a calm fleet. `LobbyPageWiringTest` makes it unreachable in the first place by
 * set-differencing these ids against the page's, in both directions.
 */
const el = (id) => pageElement(document, 'the lobby page', id);
const say = (id, text) => sayIn(el(id), text);

/** A list element rebuilt from lines the model has already decided the text of. */
function list(id, lines) {
    const node = el(id);

    node.replaceChildren(...lines.map((line) => {
        const item = document.createElement('li');

        item.textContent = line;

        return item;
    }));
    node.hidden = lines.length === 0;
}

/** The document element: the layout head script's record of a ride arrival, and the hold it ended (§ 4.5). */
const html = document.documentElement;

/** The browser's timers, as the ride's one timer uses them. */
const timers = { after: (ms, fire) => window.setTimeout(fire, ms), cancel: (id) => window.clearTimeout(id) };

const building = el('lobby-building');
const layer = el('lobby-room');
const scene = lobbyScene();

/**
 * THE DOCKING ENTRY (§ 4.1, decision 72) — the one writer of where the building line and the notices stand, their
 * `data-home` and the surface's `touch-action`, re-asked on every paint, every resize and every change of the page's text size.
 */
const dock = dockingEntry(window, document, { building, layer, line: el('lobby-line'), notices: el('lobby-board'), scene });

/**
 * The room's drawing surface in CSS px AS THE ROOM IS DRAWN IN IT — the element the camera looks in, at the size the
 * camera frames the room at.
 *
 * ⛔ WHILE THE ROOM IS NOT DRAWN THE SURFACE HAS NO SIZE OF ITS OWN, so it is measured under the drawn style and put
 * back (card#12319). Un-drawn, `#lobby-building` holds only the empty camera's layer, and `surfaceStyle(null)` gives it no height, so it measures ZERO high in every browser at every
 * window size; and `wire/camera.js` rightly refuses a surface with no area. Read as it stood, the page's first read —
 * the screen's camera, before any snapshot — threw, and the lobby never opened its stream. Both writes are in this
 * one synchronous call, so no frame is ever painted with the drawn style on an un-drawn page; `surfaceStyle()` sets
 * every member either way, so the put-back is exactly `paintScene()`'s un-drawn style.
 */
function surface() {
    const drawn = layer.hasAttribute('data-drawn');

    if (!drawn) {
        Object.assign(building.style, surfaceStyle(scene));
    }

    const size = { width: building.clientWidth, height: building.clientHeight };

    if (!drawn) {
        Object.assign(building.style, surfaceStyle(null));
    }

    return size;
}

/**
 * ⛔ THE CAMERA IS THE ONLY THING THAT MOVES THE VIEW. While it draws the room `#lobby-building` clips the layer, and a
 * clipping element can still be SCROLLED — focus moving to the drawn elevator scrolls it into view — which slides the
 * room out from under the camera. So its scroll is held at the origin on every camera shown and on every scroll the
 * browser makes, and what the browser's scroll-into-view was for, a focused control the viewer can see, is the camera's
 * instead (the `focusin` below).
 */
function unscroll() {
    building.scrollTop = 0;
    building.scrollLeft = 0;
}

/**
 * The room's zoom buttons — handed to `wire/camera-keys.js` to wire — its framing control, *Fit the lobby*, and the
 * gesture hint under the drawing: all four offered by `offerKeys()` on every camera shown (card#7343 c7692).
 */
const zoomButtons = { zoomIn: el('lobby-zoom-in'), zoomOut: el('lobby-zoom-out'), fit: el('lobby-fit'), hint: el('lobby-hint') };

/**
 * THE PAGE's ONE CAMERA HOOK: one camera on the room — `wire/camera.js`'s `view` as the layer's CSS transform — and the
 * building line's counter-scale from that SAME camera (`showDirectory()`), on EVERY camera this function shows. Nothing
 * framed is no transform at all: the placeholders as they flow. The camera is offered only while it frames something
 * (card#7343 r4b): the keys, the zoom buttons, *Fit the lobby* and the drawing's tab stop are `offerKeys()`'s, from the
 * screen's camera, never a glide's step towards it.
 */
function view(camera) {
    const framed = !framesNothing(camera);

    if (framed) {
        unscroll();
    }

    layer.style.transform = framed ? `scale(${camera.zoom}) translate(${-camera.x}px, ${-camera.y}px)` : '';
    showDirectory(layer, camera);
    offerKeys(building, zoomButtons, screen.camera());
}

const { show, glideTo, current } = cameraView(view);

/** How many agents need a person (§ 4.4): the browser tab's title, over the one the page was served with, and the header's list. */
const writeAttention = attentionTitle(document);
const servedTitle = document.title;

/** The health line (§ 5.5): the header's pill, its readings' tones and the problems under the header. */
const writeHealth = healthPaint(document, 'the lobby page', 'lobby');

/** The ride of the frame the page last painted — what the departing page's `pageswap` rule reads (§ 4.5). */
let lastFrame = null;

/** The room's drawing, built once; its press is the screen's ride (`cab.act()`), wired below. */
const room = roomDrawing(document, () => cab.act(screen.ride()));

/** The walkers' painter (§ 6.2's A28), and the character tree: asked for by the first walker, `null` until it answers. */
const paintWalks = walkerPainter(document, layer, room);
let characters = null;
let charactersAsked = false;

/** The browser frame the walkers are next painted on, or `null` while nobody is crossing. */
let walkFrame = null;

/** The walkers as they stand, over the last painted frame's ride — and again on the next frame while anyone is crossing. */
function paintWalkers(walks, ride) {
    paintWalks(walks, ride, characters);

    if (walks.crossing && !charactersAsked) {
        charactersAsked = true;
        loadCharacters().then((tree) => {
            characters = tree;
        });
    }

    if (walks.crossing && walkFrame === null) {
        walkFrame = window.requestAnimationFrame(() => {
            walkFrame = null;
            paintWalkers(screen.walks(), lastFrame.scene.ride);
        });
    }
}

/** The phase the room's window was last painted at, threaded through `paintRoom()`. */
let painted = null;

/** The room and the two boards' boxes for one frame — every member set either way. */
function paintScene(frame) {
    const drawn = frame.scene !== null;

    Object.assign(building.style, surfaceStyle(frame.scene));
    Object.assign(layer.style, drawn
        ? { position: 'relative', width: `${scene.extent.w}px`, height: `${scene.extent.h}px`, transformOrigin: '0 0' }
        : { position: '', width: '', height: '', transformOrigin: '' });

    // Where the building line and the notices stand — on a board, docked, or flowing with no room drawn — over the surface as
    // just styled.
    dock.place(drawn);

    room.art.style.display = drawn ? 'block' : 'none';
    // The layer's record that the room is drawn, which a browser tool waits on (`tools/design/floor-ride.browser.mjs`);
    // no style reads it.
    layer.toggleAttribute('data-drawn', drawn);

    if (drawn) {
        painted = paintRoom(document, room, frame.scene.ride, frame.sky, painted);
        paintWalkers(frame.scene.walks, frame.scene.ride);
    }
}

/** The directory's plaques for one frame — `null` before a snapshot has applied, when the placeholders stand. */
function paintDirectory(frame) {
    if (frame.summary !== null) {
        renderDirectory(document, el('lobby-floors'), frame.summary);
    }
}

/** The frame's composed building, or `null` while no layout places anyone on a floor. */
function composedFloors(frame) {
    return frame.summary === null || frame.summary.floors.length === 0 ? null : frame.summary.floors;
}

/** The chips the building line shows, as written: their elements are replaced only when what they say changes. */
let chipsWritten = '[]';

/** The building line (§ 4.1), written on change: the figures of the held picture, and who needs a person as `attention` answered. */
function paintBuildingLine({ building_line: line, stamp }, attention) {
    const chips = JSON.stringify(line.chips);

    sayIn(el('lobby-counts'), line.counts);
    sayIn(el('lobby-needing'), needPersonLine(attention));

    if (chips !== chipsWritten) {
        el('lobby-chips').replaceChildren(...chipSpans(document, line.chips));
        el('lobby-chips').hidden = line.chips.length === 0;
        chipsWritten = chips;
    }

    sayIn(el('lobby-reporting'), line.reporting);
    sayIn(el('lobby-stamp'), stamp);
}

/**
 * What the page says of this instant: whether its picture is current, and who needs a person. One answer, read once, for
 * the health line, the tab's title, the header's list, the building line and the notices, so they change together (§ 4.4) — on every
 * paint, and on every 1 s tick, since a picture goes out of date with no message to say so.
 */
function paintNow(frame) {
    const attention = attentionNow(client, clock.now());

    writeHealth(healthLine({
        feed: client.feed,
        fleet: client.fleet,
        strip: frame.strip,
        picture: attention.picture,
        last_read: client.membershipAsOf,
        discrepancy: frame.discrepancy,
        layout_failure: frame.summary?.layout_statement ?? null,
        // The floor's three: the lobby draws no room map, no 3-D floor and no desk art.
        map_failed: false,
        undrawn: false,
        art_failed: false,
    }));
    const entries = attentionEntries(attention.needing, composedFloors(frame),
        (floor, seatId) => `${floor.href}/${encodeURIComponent(seatId)}`);

    writeAttention(servedTitle, attention.picture, entries);
    alert.after(attention, entries);
    wall?.after(attention, entries);

    if (frame.summary !== null) {
        paintBuildingLine(frame.summary, attention);
        renderNoticeBoard(document, el('lobby-notices'), boardNotes(attention, client.seats.values(), composedFloors(frame), frame.narration));
    }
}

/** One lobby frame onto the page. */
function paint(frame) {
    lastFrame = frame;

    paintNow(frame);

    // § 5.5 / § 4.1: the feed status with the resync count beside it — this page's own connection.
    say('lobby-feed', `feed: ${frame.strip.feed}`);
    say('lobby-resyncs', frame.strip.resyncs);

    // § 9 F4/F5, F6/F7 and F8 — the failure renders, the floor page's words for the lobby too.
    const failure = frame.failure;

    say('lobby-statement', failure.statement);
    say('lobby-kept', failure.kept);
    say('lobby-banner', failure.banner);
    el('lobby-signin').hidden = failure.sign_in === null;
    say('lobby-signin-prompt', failure.sign_in?.prompt ?? null);
    say('lobby-not-live', failure.sign_in?.label ?? null);

    // § 4.1: the disagreement, rendered rather than resolved by picking a winner.
    say('lobby-discrepancy', frame.discrepancy);

    // § 5.5's record: this client's own narration, newest first, and the readings' link to it once it holds a line.
    list('lobby-log', [...frame.event_log]);
    el('lobby-log-link').hidden = frame.event_log.length === 0;

    // The directory's height is what gives the page its scrollbar, and the drawn room's style its size: both are applied
    // BEFORE `surface()` is read below, so the camera is asked over the width the room is left with.
    paintDirectory(frame);
    paintScene(frame);

    const summary = frame.summary;

    if (summary !== null) {
        const size = surface();
        const camera = size.width === frame.camera.surface.width && size.height === frame.camera.surface.height
            ? frame.camera
            : screen.resize(size);

        // § 4.5: a floor's ride into the lobby holds the cab's snapshot until the first drawn room, and ends it there.
        revealed(html);

        // A render never moves the viewer: a glide in flight keeps its step, and otherwise the room shows the screen's
        // camera, which the render left where the viewer put it.
        view(current(camera));

        // § 9 F17's statement, in its own region beside F4/F5's store statement.
        say('lobby-layout-statement', summary.layout_statement);
        say('lobby-layout-kept', summary.layout_kept);

        el('lobby-totals').textContent = summary.totals;

        // Three indicators plus § 5.3's ingest recency, each into its OWN element — D2 § 8.2.4's "no aggregate rolls
        // three health facts into one" held by the shape of the page.
        for (const indicator of summary.indicators) {
            el(`lobby-${indicator.key}`).textContent = indicator.detail === null
                ? `${indicator.label}: ${indicator.value}`
                : `${indicator.label}: ${indicator.value} · ${indicator.detail}`;
        }
    } else {
        view(current(frame.camera));
    }

    // Last, so a phase performed at once paints its next frame over this one, never under it.
    cab.perform({
        ride: frame.ride,
        cab: frame.scene?.ride ?? null,
        feed: `feed: ${frame.strip.feed}`,
        layout: summary?.layout_kept ?? null,
    });
}

/**
 * THE ELEVATOR's CAB (§ 4.5) — the page's `#lobby-cab` dialog, wired to the screen's ride by the module both pages
 * share (card#12113: one ride, one cab). The drawing is `cab-paint.js`'s `paintCab()`, from the frame's `scene.ride`.
 */
const cab = ridePage({
    prefix: 'lobby',
    screen: () => screen,
    paint,
    paintCab,
    elevator: () => room.control,
    lastRide: () => lastFrame?.ride ?? null,
    timers,
});

/** The placeholders that say the page is WAITING — for the stream, or for the fleet snapshot it brings. */
const WAITING = ['lobby-counts', 'lobby-stamp', 'lobby-feed', 'lobby-resyncs', 'lobby-totals', 'lobby-store', 'lobby-derivation', 'lobby-sweep', 'lobby-stats', 'lobby-ingest'];

/**
 * ⛔ A LOBBY THAT CANNOT START SAYS SO, AND NEVER WAITS (card#12319). The screen — its camera included — is built
 * before the stream is opened, so a throw there leaves no stream and no render, and every placeholder would say
 * *waiting for the fleet snapshot* for as long as the page is open. The statement at the top of the page and the directory
 * say instead that the lobby could not start, and why (`lobby-model.js`'s `startFailure()`); the error is re-thrown, so
 * the console carries it as well.
 */
function cannotStart(error) {
    const statement = startFailure(error);

    say('lobby-start-failure', statement);

    for (const id of WAITING) {
        say(id, null);
    }

    list('lobby-floors', [statement]);
}

const { client, clock, alert, fetch: pageFetch, requestRender, log } = livePage(() => screen.render());
let screen;

try {
    screen = startLobbyScreen(client, pageFetch, clock, log, paint, {
        surface: surface(),
        reduce: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        lobby_href: el('lobby').dataset.lobbyHref,
        // card#12987: a ride's press-time fetch for the view behind the cab's doors asks for a render as it lands.
        wake: requestRender,
    });
} catch (error) {
    cannotStart(error);

    throw error;
}

/** The wall screen (§ 4.4), whose tour starts from here; `null` on a page a person attends. */
const wall = isWall(document) ? wallMode({
    doc: document,
    view: window,
    fetch: (address) => window.fetch(address),
    location: window.location,
    health: el('lobby-health'),
    feed: () => client.feed,
    next: () => {
        const { isConfirmed } = attentionNow(client, clock.now());
        const floors = lastFrame === null ? null : composedFloors(lastFrame);
        const stop = nextStop(floors, client.seats.values(), isConfirmed, null);

        return stop === null ? null : stop.href + WALL_QUERY;
    },
}) : null;

// The room's drawing stands first in the camera's layer, under the boards' boxes.
layer.prepend(room.art);

// § 4.5 (card#12039): the cab's drawing, its button popup and the room's cab in the house theme's elevator palette.
loadHousePalette().then((palette) => {
    cabTheme(cab.dialog, palette);
    themeRoomCab(room.cab, palette);
});

// § 4.5: entered by a ride — the layout head script's record — so the first drawn room arrives (the screen's
// `arriving`), told before the first render.
const rideArrival = arrival(html, performance.now());

if (rideArrival !== null) {
    screen.arriveByRide(rideArrival);
}

// § 2.5's 1 s tick (`wire/age-readout.js`'s ticker, its second page): the ages, the directory's long-call threshold and
// whether the picture is still current, re-read at the corrected clock, nothing drained, no camera moved.
startAgeTicker(client, clock, window, () => {
    const frame = screen.tickView();

    if (frame !== null) {
        lastFrame = frame;
        paintNow(frame);
        paintDirectory(frame);
    }
});

// § 2.3 names "the lobby's refresh control" as one of the three paths to a fresh membership picture: one full
// snapshot through the protocol, then the layout.
el('lobby-refresh').addEventListener('click', () => {
    screen.refresh().then(requestRender);
});

/** *Fit the lobby*: the whole room in view, gliding there — or cutting, under reduced motion. */
function fitRoom() {
    const { from, to, glide_ms: ms } = screen.fitLobby();

    glideTo(from, to, ms);
}

el('lobby-fit').addEventListener('click', fitRoom);

// A plain wheel or a trackpad's two-finger scroll pans; a Ctrl+wheel or a trackpad's pinch zooms about the cursor; one
// finger or the primary button drags to pan, and two fingers pinch to zoom about their midpoint (§ 4.5, the operator's
// ruling of 2026-10-01 on card#11045) — the floor's wires, each leaving its event to the browser while the camera
// frames nothing.
cameraGestures(building, { pan: screen.pan, zoom: screen.zoom, pinch: screen.pinch, drag: screen.drag, camera: screen.camera }, show);
cameraKeys(building, zoomButtons, { zoomStep: screen.zoomStep, drag: screen.drag, camera: screen.camera }, show);
// Focus can scroll the clipping surface; the camera alone moves the view (`unscroll()`).
building.addEventListener('scroll', unscroll);
// The keyboard's focus on the elevator outside the view brings the camera to the elevator's rect — the screen's
// `focusElevator()`, which leaves a rect already in view where it is.
// Only the keyboard's focus: a press focuses too, and a press is a click or a pan (`:focus-visible` is the line).
building.addEventListener('focusin', (event) => {
    if (!event.target.matches(':focus-visible') || event.target.closest('[data-key="elevator"]') === null) {
        return;
    }

    const focus = screen.focusElevator();

    if (focus !== null) {
        glideTo(focus.from, focus.to, focus.glide_ms);
    }
});
// A resize re-shows the screen's camera at once, stopping a glide in flight over the old surface.
window.addEventListener('resize', () => {
    show(screen.resize(surface()));

    if (wall !== null) {
        fitRoom();
    }
});

// § 4.4: the stream first, then the snapshot (§ 2.2) — and the layout after it, on the first render that finds the
// snapshot applied.
client.start();
requestRender();
