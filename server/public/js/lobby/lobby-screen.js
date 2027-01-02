/**
 * THE LOBBY SCREEN — `docs/design/FLOOR.md § 4.1`'s building summary over the client protocol: the drawn room and the
 * floor directory beside it, each plaque's figures, the fleet totals, the discrepancy check's words, the membership
 * stamp, the indicators, the feed status with its resync count, the client's event record — and § 4.5's ride
 * from the room's elevator. Appendix B rows 9 and 24 (card#7341 step 9; card#12113).
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ IT IS A MODEL AND NOT A PAGE. Every fact is decided here or in the pure modules it composes, and asserted
 * headlessly through the harness (`tests/Feature/Floor/fleet-client-probe.mjs`); its page is `lobby/main.js`, which
 * draws each frame and decides nothing. The same split `floor/floor-screen.js` keeps, for the same reason: a decision made
 * here is checked under `node`, with no browser.
 *
 * ⛔ THE LOBBY RENDERS THE PROTOCOL'S POPULATION AND FETCHES NO SNAPSHOT OF ITS OWN. The protocol is the one § 4.1
 * trigger (`FleetClient#check`, one fetch per distinct `(N, M)`, a failed fetch spending nothing, one in flight), and
 * this screen renders the words over the very pair the protocol compares (`discrepancyState()`), so the words and the
 * fetch can never name two different disagreements.
 *
 * ⛔ SILENCE ONCE NO CHECK CAN EVER RUN (§ 4.1). A client that has applied no full snapshot (`feed.applied`) has no
 * population to compare, and such a page already carries § 9's failure render; a disagreement against a client
 * holding nothing would be a count nothing measured.
 *
 * ⛔ THE LAYOUT IS FETCHED AFTER THE SNAPSHOT (§ 4.4's `/` row). The first render that finds a full snapshot applied
 * asks for it, once; a `building.layout` the stream delivers re-fetches it (§ 2.5); a `room.map` is not the lobby's,
 * because a plaque draws no room interior (§ 4.1, D2 § 8.7). The building's last 24 hours are asked for after it
 * (`last-day.js`), and no frame waits for them.
 *
 * ⛔ THE JOURNAL IS DRAINED HERE, on every render. The lobby reads its `building.layout` entries, its `feed.heartbeat` and
 * `feed.established` entries for the sky, and its applied `seat.delta`s for the count the notice board says
 * (`narrated()`) and the walkers — and nothing but the sky and the walkers animates on this screen.
 *
 * ⭐ THE ROOM's ONE WINDOW CARRIES § 6.2 A17's SKY, ON A17's DRIVER (§ 4.1). Its value is the floor's own —
 * `floor/floor-layout.js`'s `RoomClock`, which sets the phase on a delivered `feed.heartbeat` or the feed's
 * establishment and on nothing else — and its firing is the floor's own, through the one animation set, which this
 * screen constructs drawing A17 and A28 (`edgeRows`): a heartbeat writes one A17 row, and no delta, retirement, camera
 * act or ride writes one. So the sky follows the VIEWER's clock, steps only on the heartbeat and freezes when the feed
 * dies (§ 9 F1). Under `prefers-reduced-motion` A17's row is logged without motion and the sky steps the same.
 *
 * ⭐ AN AGENT THAT ARRIVES OR LEAVES CROSSES THE ROOM (§ 6.2's A28; `lobby-walks.js`), and nobody else does: each applied
 * delta that fires A1 or A2 writes one A28 row and starts one walker. At most § 12's *Lobby walkers* cross at once, and
 * under `prefers-reduced-motion` none does: a row with no walker is logged without motion, and the board's last note counts it.
 *
 * ⭐ THE CAMERA AT ROOM SCALE (§ 4.5, Appendix B row 24). This screen holds row 15's camera (`../wire/camera.js`) as
 * the floor screen holds it: framing the drawn room (`building-scene.js`'s `lobbyScene()`) from the first frame that
 * draws it — fit, § 6.5's setting and not a move — and keeping the viewer's zoom and pan on every later render. The
 * room is drawn once a full snapshot has applied, with or without a layout (the room carries no fact, § 9 F17).
 * *Fit the lobby* is `fit()`; the keyboard's focus on the elevator outside the view brings the camera to the
 * elevator's rect (`focusOn()`), and moves nothing when it is already in view.
 *
 * ⭐ THE ELEVATOR's RIDE IS THE FLOOR's (§ 4.5, card#12113): `wire/ride.js`'s `Ride`, the one state machine both screens
 * hold, constructed with what is the lobby's own — `endsRide()`, the sign-in prompt alone (the lobby has no redirect
 * and no floor to lose); `currentStop`, the lobby's `null` with *Lobby* as its name; and the stops, § 4.1's plaques of
 * the composed floors (`lobby-model.js`'s `floors()`), re-derived on every frame — and asked on every frame for
 * `frame.ride` (`rideFrame()`) and `scene.ride` (`sceneRide()`, the leaves and the view behind the cab's doors, with the
 * floor's model behind them attached by `floor/door-views.js`, card#12987). A press is accepted only on a frame that drew
 * the room, and the arrival flag `arriveByRide()` records is consumed by
 * the first render that draws it. The page paints `rideView()` after each ride method rather than waiting on a
 * render. ⛔ NO CAB POSITION ANYWHERE: the ride is navigation, which is never state (§ 4.5).
 *
 * ⛔ NAVIGATION IS NEVER STATE (§ 4.5). A ride, a zoom and a pan draw nothing and drain nothing, and write no animation-log
 * row — a ride's press fetches the stops' maps, tilesets and theme modules for the view behind the cab's doors and nothing
 * a frame reads as a fact (`floor/door-views.js`, card#12987): the one path to the log on this screen is `render()`'s `edges()` over a drained journal
 * (`TheBuildingCameraMovesTheViewerAndNeverTheFleetTest` holds the camera acts to an unchanged log, and the lobby page's
 * whole import graph to its one path; `TheLobbysElevatorIsTheFloorsRideTest` holds the ride's acts to it).
 */

import { Building } from '../wire/building.js';
import { AnimationSet, LOOP_FPS, deltaFires } from '../wire/animation-set.js';
import { correctedNowMs } from '../wire/duration.js';
import { RoomClock } from '../floor/floor-layout.js';
import { createCamera, fit, focusOn, frameOn, glideMs, heldCameraActs, unframe, within } from '../wire/camera.js';
import { failureRender } from '../wire/failure-render.js';
import { Ride, LOBBY_STOP } from '../wire/ride.js';
import { statusStrip } from '../floor/status-strip.js';
import { lobbyScene } from './building-scene.js';
import { DoorViews } from '../floor/door-views.js';
import { TilesetLoader } from '../floor/tileset.js';
import { loadThemes } from '../floor/cab-paint.js';
import { discrepancyNotice, floorOf, floors, heldBody, lobbyModel } from './lobby-model.js';
import { LastDay } from './last-day.js';
import { LobbyWalks } from './lobby-walks.js';

/**
 * THE ONE PREDICATE THAT ENDS A LOBBY RIDE (§ 4.5): the sign-in prompt — any read's `401` (§ 9 F6). The lobby has no
 * redirect and no floor to lose, so this is all of it. Handed to the screen's `wire/ride.js` `Ride`, which asks it at
 * the press (the prompt dims the page without making it inert) and on every frame drawn while a ride is in flight.
 */
export function endsRide(frame) {
    return (frame.failure?.sign_in ?? null) !== null;
}

/** What this page has seen happen since it loaded, at the browser's own time `sinceMs` (§ 5.5). */
export function openNarration(sinceMs) {
    return { since_ms: sinceMs, turns: 0, arrived: 0, left: 0 };
}

/** `narration` with the deltas of one drained journal counted in: a turn finished (A27), an agent arrived (A1), one left (A2). */
export function narrated(narration, journal) {
    const count = (row) => journal.filter((entry) => deltaFires(row, entry)).length;

    return {
        ...narration,
        turns: narration.turns + count('A27'),
        arrived: narration.arrived + count('A1'),
        left: narration.left + count('A2'),
    };
}

export class LobbyScreen {
    #client;

    #building;

    /** The building's last 24 hours (`last-day.js`), for the notice board's note. */
    #lastDay;

    #clock;

    /** § 6.2 A17's driver — the floor's (`floor-layout.js`'s `RoomClock`) — whose `sky` is drawn in the room's window. */
    #room;

    /** The animation set, drawing A17 and A28 (`edgeRows`): the lobby's two § 6.2 rows. */
    #set;

    /** The agents crossing the room (§ 6.2's A28). */
    #walks = new LobbyWalks(1000 / LOOP_FPS);

    /** What this page has seen happen since it loaded (§ 5.5), for the notice board's last note. */
    #narration;

    /**
     * Whether the layout request (§ 4.4) has been made — after the first applied snapshot — since the
     * current stream said it was live: a `building.layout` published before that is on no stream.
     */
    #layoutAsked = false;

    /** The camera (`wire/camera.js`) — the viewer's head, never the fleet's; framed while the room is drawn. */
    #camera;

    /** `prefers-reduced-motion: reduce`, as the page reads it: *Fit the lobby* and a focus cut. */
    #reduce;

    /** The elevator's ride (§ 4.5) — `wire/ride.js`'s state machine, the floor screen's. */
    #ride;

    /** The views behind the cab's doors (card#12987) — `floor/door-views.js`, over this screen's building and its own loader. */
    #doorViews;

    /** The last frame DRAWN, or `null` — what a press is asked of, what the tick and `rideView()` re-read. */
    #drawn = null;

    /**
     * @param {object} client a `FleetClient`
     * @param {object} building a `wire/building.js` `Building`
     * @param {object} lastDay a `last-day.js` `LastDay`
     * @param {{now: function(): number}} clock the browser's own clock
     * @param {object} log `wire/animation-log.js`'s `createAnimationLog()`
     * @param {{surface: {width: number, height: number}, reduce?: boolean, local_time?: Function, lobby_href?: string|null}} options
     *        the room's drawing surface in CSS px, whether the viewer prefers reduced motion, the viewer's civil time
     *        for the sky (`floor-screen.js`'s `local_time`, for its reason), and the lobby's own route — the cab's
     *        *Lobby* stop's `href`; `wake` the page's render request, asked each time a ride's press-time fetch answers
     * @param {object} [tilesets] a `floor/tileset.js` `TilesetLoader` of the lobby's own — it holds no map and no tileset
     *        but a ride's, for the floor behind the cab's doors (card#12987)
     */
    constructor(client, building, lastDay, clock, log, options, tilesets = null) {
        this.#client = client;
        this.#building = building;
        this.#lastDay = lastDay;
        this.#clock = clock;
        this.#camera = createCamera(options.surface);
        this.#narration = openNarration(clock.now());
        this.#reduce = options.reduce === true;
        this.#room = new RoomClock(clock, options.local_time);
        this.#set = new AnimationSet(log, { reduce: this.#reduce, edgeRows: ['A17', 'A28'] });

        // The cab's stops — the plaques, which the ride offers and whose floors the door view draws.
        const stops = () => this.#stops();

        this.#ride = new Ride({
            clock,
            reduce: this.#reduce,
            lobby_href: options.lobby_href ?? null,
            endsRide,
            currentStop: () => ({ current: null, current_name: LOBBY_STOP }),
            stops,
        });
        // The lobby holds no theme module but the house theme's palette, so the press loads them all for the view.
        this.#doorViews = new DoorViews({ building, tilesets, rows: stops, loadThemes, wake: options.wake });
    }

    /** The camera as it stands — the viewer's head, as data. */
    get camera() {
        return this.#camera;
    }

    /** The seats the protocol holds, in a snapshot body's shape — the one population every figure is read over. */
    #body() {
        return heldBody(this.#client.seats.values(), this.#client.fleet, this.#client.membershipAsOf);
    }

    /**
     * § 2.5's apply path for the lobby: drain the journal, apply any `building.layout` it carried, make the
     * layout request once a snapshot has applied — on entry, and once per live stream — then draw.
     */
    async render() {
        const journal = this.#client.takeWire();

        if (journal.some((entry) => entry.t === 'stream.live')) {
            this.#layoutAsked = false;
        }

        for (const entry of journal) {
            if (entry.t === 'building.layout' && await this.#building.applyLayout(entry)) {
                this.#layoutAsked = true;
            }
        }

        if (!this.#layoutAsked && this.#client.feed.applied) {
            this.#layoutAsked = true;
            await this.#building.fetchLayout();
        }

        if (this.#client.feed.applied) {
            this.#lastDay.ask(this.#clock.now());
        }

        // § 6.2 A17 over the drained journal — the floor's driver and the floor's firing, read at draw time as the
        // floor reads them (`floor-screen.js`'s `#drawFrame`).
        this.#narration = narrated(this.#narration, journal);
        this.#room.take(journal);
        this.#set.edges(journal, correctedNowMs(this.#client.clockOffsetMs, this.#clock.now()), (entry) => this.#walk(entry));

        return this.draw();
    }

    /** Starts the walker of a delta that fired A28; `false` where none is drawn — the most are crossing, or motion is reduced. */
    #walk(entry) {
        return !this.#reduce && this.#walks.start({
            seat_id: entry.seat_id,
            floor: floorOf(entry, this.#stops())?.name ?? null,
            species: entry.after.character?.species ?? null,
            way: deltaFires('A1', entry) ? 'arrive' : 'depart',
        }, this.#clock.now());
    }

    /** The walkers as they stand now, and the leaves they hold — what the page repaints while anyone is crossing. */
    walks() {
        return this.#walks.at(this.#clock.now());
    }

    /** The composed floors: the cab's stops, and what a walker's tag names its floor from. */
    #stops() {
        return floors(this.#body(), this.#building.floors, null, this.#building.authored);
    }

    /**
     * § 2.3's "lobby's refresh control": one full snapshot through the protocol (`FleetClient#refresh`), then the
     * layout, at once whatever retry of it is pending (F17).
     */
    async refresh() {
        await this.#client.refresh();

        if (this.#client.feed.applied) {
            this.#layoutAsked = true;
            await this.#building.fetchLayout();
        }
    }

    /**
     * The lobby, drawn over what the protocol and the building client hold now — pure but for the `401` it reports
     * (§ 9 F6: "ANY read returns 401", the layout request included), the camera it frames on the room — at fit the
     * first time the room is drawn, kept where the viewer put it on every draw after — and the ride's end rule and
     * arrival, which it asks of the frame it draws.
     *
     * `summary` is `null` until a full snapshot has applied: before it the client holds no population, and drawing the
     * directory — *no installs are provisioned* over a fleet not yet read — would be a calm empty office on a page that
     * is still connecting. The page keeps its *waiting* placeholders, and § 9's failure render says why when a read
     * failed. The room is drawn exactly when there is a summary.
     */
    draw() {
        const client = this.#client;

        // Before anything of the client is read: a refusal ends the session, and no later message may come to draw it.
        if (this.#building.layoutFailure?.status === 401) {
            client.readRefused(401);
        }

        const feed = client.feed;
        const state = client.discrepancyState();
        const now = this.#clock.now();
        const room = feed.applied ? lobbyScene() : null;

        // Nothing drawn — no snapshot yet — leaves the camera unframed, and the next framing is a first framing again:
        // at fit.
        this.#camera = room === null ? unframe(this.#camera) : frameOn(this.#camera, room.extent);

        const frame = {
            summary: this.#summary(),
            room,
            camera: this.#camera,
            // § 6.2 A17's sky phase as last set, drawn in the room's window — `null` until a live feed.
            sky: this.#room.tick?.sky ?? null,
            // § 4.1's words over the protocol's own pair — and silence while no check can run.
            discrepancy: feed.applied && state !== null ? discrepancyNotice(state.held, state.total) : null,
            strip: statusStrip(feed, client.fleet),
            failure: failureRender(feed),
            event_log: client.eventLog,
            narration: this.#narration,
            last_day: this.#lastDay.held,
        };

        // The ride's end rule (§ 4.5): a frame that ends a ride carries none.
        this.#ride.observe(frame);

        // § 4.5: the arrival flag's one consumer is the first render that draws the room — this one.
        if (room !== null) {
            this.#ride.arrive(frame, now);
        }

        this.#drawn = this.#withRide(frame, now);

        return this.#drawn;
    }

    /** The directory and the building's figures at the corrected clock now — `null` before a snapshot has applied. */
    #summary() {
        const client = this.#client;

        return client.feed.applied
            ? lobbyModel(this.#body(), this.#building.floors, this.#building.layoutFailure, correctedNowMs(client.clockOffsetMs, this.#clock.now()), this.#building.authored)
            : null;
    }

    /** A frame with what moves by the clock as it stands at `now`: the ride, `frame.ride` and the room's `scene.ride` (§ 4.5), and the walkers. */
    #withRide(frame, now) {
        return Object.freeze({
            ...frame,
            ride: this.#ride.rideFrame(now),
            scene: frame.room === null ? null : Object.freeze({ ...frame.room, ride: this.#doorViews.attach(this.#ride.sceneRide(now)), walks: this.#walks.at(now) }),
        });
    }

    /**
     * § 2.5's 1 s tick: the last drawn frame with the directory's ages and its long-call threshold re-read at the
     * corrected clock now — draining nothing, drawing no § 6.2 row and moving no camera, since a tick is not an apply.
     * A frame drawn with no summary keeps none: the render that first draws the building waits for the layout's answer, and
     * a tick that drew it sooner would say § 9 F17's *no floor claimed* of a layout that has not failed.
     * `null` with nothing drawn yet.
     */
    tickView() {
        if (this.#drawn === null) {
            return null;
        }

        this.#drawn = this.#withRide({ ...this.#drawn, summary: this.#drawn.summary === null ? null : this.#summary() }, this.#clock.now());

        return this.#drawn;
    }

    /**
     * The last drawn frame with the ride as it stands now — what the page paints after a ride method, with no render
     * and no await between the act and its paint. It needs no end rule of its own: `ride()` refuses on a last drawn
     * frame that ends a ride and `draw()` ends the ride on one, so no ride stands over such a frame.
     */
    rideView() {
        if (this.#drawn === null) {
            return null;
        }

        this.#drawn = this.#withRide(this.#drawn, this.#clock.now());

        return this.#drawn;
    }

    /**
     * THE ELEVATOR's RIDE (§ 4.5): the press on the drawn elevator, accepted only on a frame that drew the room; the
     * rest of the press's guard — no ride in flight, and no `endsRide()` holding of the frame — is `wire/ride.js`'s
     * `press()`. Every ride method is synchronous, answers `null` out of phase and `{ phase }` otherwise; the page
     * paints `rideView()` after each one that answered.
     *
     * @returns {{phase: string|null}|null}
     */
    ride() {
        const last = this.#drawn;

        if (last === null || last.room === null) {
            return null;
        }

        const answer = this.#ride.press(last);

        // The press fetches every stop's data for the view behind the cab's doors (card#12987), and wakes the page as it lands.
        if (answer !== null) {
            this.#doorViews.prefetch();
        }

        return answer;
    }

    /** The ride's acts a page may call on its own (`wire/ride.js`'s `acts`) — the press and the arrival are guarded, here. */
    get rideActs() {
        return this.#ride.acts;
    }

    /**
     * This document was entered by a ride (the layout's head script read it off the navigation; § 4.5): the first
     * room drawn before `expires_in_ms` has passed enters `arriving`. Accepted once, before any render.
     */
    arriveByRide(arrival) {
        if (this.#drawn !== null) {
            return null;
        }

        return this.#ride.arriveByRide(arrival);
    }

    /**
     * *Fit the lobby*: the camera framed on the whole room. `glide_ms` is how long the page may take to get there —
     * none under `prefers-reduced-motion`, where the camera cuts.
     *
     * @returns {{from: object, to: object, glide_ms: number}}
     */
    fitLobby() {
        const from = this.#camera;

        this.#camera = fit(from);

        return { from, to: this.#camera, glide_ms: glideMs(this.#reduce) };
    }

    /**
     * The keyboard's focus on the elevator: the camera brought to the elevator's rect when it is not wholly in view;
     * `null` — and nothing moves — when it is, or with no room drawn.
     */
    focusElevator() {
        const rect = this.#drawn?.room?.elevator ?? null;
        const from = this.#camera;

        if (rect === null || within(from.view, rect)) {
            return null;
        }

        this.#camera = focusOn(from, rect);

        return { from, to: this.#camera, glide_ms: glideMs(this.#reduce) };
    }

    /** The viewer's camera acts a page may call (`wire/camera.js`'s `heldCameraActs()`), over the camera this screen holds. */
    get cameraActs() {
        return heldCameraActs(() => this.#camera, (camera) => {
            this.#camera = camera;
        });
    }
}

/**
 * The lobby, started — the shape its page and the harness both drive.
 *
 * @param {object} client a `FleetClient`
 * @param {Function} fetchImpl the page's `fetch` (`wire/live-page.js`) — `wire/building.js`'s injection
 * @param {{now: function(): number}} clock the browser's own clock
 * @param {object} log `wire/animation-log.js`'s `createAnimationLog()` — the page's, bounded (`wire/live-page.js`)
 * @param {function(object): void} draw receives each lobby frame
 * @param {object} options `LobbyScreen`'s, and `timers`, the page's, for the layout's retry (`wire/building.js`)
 */
export function startLobbyScreen(client, fetchImpl, clock, log, draw, options) {
    const lastDay = new LastDay(fetchImpl, (status) => client.readRefused(status));
    const screen = new LobbyScreen(client, new Building(fetchImpl, options.timers), lastDay, clock, log, options, new TilesetLoader(fetchImpl));

    return {
        render: async () => {
            draw(await screen.render());
        },
        refresh: async () => {
            await screen.refresh();
        },
        // § 2.5's 1 s tick and the ride's paint: the last frame re-read, nothing drained (each `null` before a draw).
        tickView: () => screen.tickView(),
        rideView: () => screen.rideView(),
        walks: () => screen.walks(),
        // § 4.5's elevator ride: each synchronous, each answering `null` out of phase; the page paints `rideView()`
        // after each that answered.
        ride: () => screen.ride(),
        ...screen.rideActs,
        arriveByRide: (arrival) => screen.arriveByRide(arrival),
        // Appendix B row 24: the viewer's camera at room scale. None renders; the page shows the camera each returns.
        fitLobby: () => screen.fitLobby(),
        focusElevator: () => screen.focusElevator(),
        ...screen.cameraActs,
        camera: () => screen.camera,
    };
}
