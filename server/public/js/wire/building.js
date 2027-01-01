/**
 * The building surface's client — `docs/design/FLEET-STATE.md § 8.7`'s two endpoints, as every screen
 * reads them: the LAYOUT (`GET /api/building`) and each room's MAP
 * (`GET /api/building/rooms/{install_id}/map`), held by version. `docs/design/FLOOR.md` Appendix B
 * row 13, card#9208 build slice 3.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ AN AUTHORED DOCUMENT IS FETCHED WHOLE AND BY VERSION, AND A MESSAGE ONLY SAYS ONE CHANGED
 * (D2 § 8.7). `building.layout` carries a `layout_version` and `room.map` a `map_version`; neither
 * carries the document, so each apply below compares a version with the one held and FETCHES — there
 * is no path that patches a held document from a message.
 *
 * ⛔ A FAILED REQUEST IS HELD AS A FAILURE, NEVER AS A DOCUMENT (§ 9 F16, F17; § 13 decision 30). The
 * two substitutions that would make every screen draw something — the shipped default for a room, the
 * EMPTY layout for the building — are both a building the operator did not author drawn with
 * confidence, and for a `503` D2's forbidden clean zero. So a failure keeps whatever was held before it
 * (F16's extent, F17's *last known layout*), or nothing, and says so beside it.
 *
 * ⛔ THE `fetch` IS INJECTED. There is no browser on the build host; every decision here — what to
 * fetch, what to reuse, what a failure leaves — is driven under `node` against a scripted `fetch`
 * (`tests/Feature/Lobby/lobby-probe.mjs`) over bodies the real routes served.
 *
 * ⚠ WHO CALLS WHAT. The lobby screen (`lobby/lobby-screen.js`, Appendix B step 9) fetches the layout
 * once the client protocol's snapshot has applied, and applies `building.layout` off its own stream.
 * `enterRooms()` and both message applies are called by the floor screen (`floor/floor-screen.js`,
 * Appendix B step 7), which the floor page (`floor/main.js`, step 8) runs over the client protocol's
 * stream. They are exercised by `Tests\Feature\Building\TheClientHoldsRoomMapsByVersionTest`, the
 * lobby suite and the floor suite.
 */

import { Backoff } from './backoff.js';

/** § 8.7's layout endpoint. */
export const LAYOUT_PATH = '/api/building';

/** § 8.7's map endpoint for one room. The segment is D1 § 3.1's slug; it is encoded, never trusted. */
export function roomMapPath(installId) {
    return `/api/building/rooms/${encodeURIComponent(installId)}/map`;
}

/**
 * One same-origin GET, as `{ status, ok, body }`.
 *
 * `status` is `null` when the request never reached a status — the browser could not reach the
 * server — which is a failure with no code to name, and is kept apart from every code so no caller
 * renders it as one. `body` is the parsed JSON object, or `null` when the body is not one.
 *
 * `fetchImpl` is called as a plain function, never as a method of anything: each page passes
 * `livePage()`'s `fetch` (`wire/live-page.js`), and a probe passes `scriptedFetch`'s.
 */
export async function request(fetchImpl, path) {
    let response;

    try {
        response = await fetchImpl(path, {
            credentials: 'same-origin',
            headers: { Accept: 'application/json' },
        });
    } catch {
        return { status: null, ok: false, body: null };
    }

    const body = await response.json().catch(() => null);

    return {
        status: response.status,
        ok: response.ok,
        body: body !== null && typeof body === 'object' ? body : null,
    };
}

/**
 * A `200` is § 8.7's layout only when it carries the members a screen composes from. A `200` that does
 * not — a proxy's page, a body cut short — is a failed request, and reading it as `floors: []` would
 * compose the EMPTY layout's building out of it, which is F17's "Never" arriving through a status code.
 */
function isLayoutAnswer(body) {
    return Number.isInteger(body?.layout?.layout_version)
        && Array.isArray(body.layout.floors)
        && Array.isArray(body.rooms);
}

/** Likewise a map: § 8.7's envelope, for the room that was asked for. */
function isMapAnswer(body, installId) {
    return body?.install_id === installId
        && (body.source === 'authored' || body.source === 'default')
        && (Number.isInteger(body.map_version) || body.map_version === null)
        && body.map !== null
        && typeof body.map === 'object';
}

/**
 * § 2.5's event-log line for an applied `room.map`: "naming the room and the revision". A removal is
 * `map_version: null` — "the room is back on the shipped default" (D2 § 8.3's row) — and is named as
 * that rather than as a revision numbered `null`.
 *
 * The wording is § 2.5's, ratified by the operator (card#7342, 2026-09-25): the two members and
 * nothing else. The line is RETURNED, not written: the client's
 * event record is § 5.5's, built at Appendix B step 3 in `wire/fleet-client.js`; step 7 is what
 * delivers a `room.map` to this apply and writes the line it returns into that record.
 */
export function roomMapLine(installId, mapVersion) {
    return mapVersion === null
        ? `room ${installId}: map removed — back on the shipped default`
        : `room ${installId}: map revision ${mapVersion}`;
}

export class Building {
    #fetch;

    /** The scheduler the layout's retry waits on, or `null`: a client without one retries nothing. */
    #timers;

    /** § 9 F17's retry: how long the next one waits, and the one pending, or `null`. */
    #backoff = new Backoff();

    #retry = null;

    /** `{ layout_version, floors }` from the last layout request that succeeded, or `null`. */
    #layout = null;

    /** `{ status }` of the last layout request when it failed; `null` once one succeeds. */
    #layoutFailure = null;

    /** How many layout requests were issued, and which of them the held layout came from. */
    #layoutReads = 0;

    #layoutRead = 0;

    /**
     * install_id → the `map_version` the client was last TOLD is current: `/api/building`'s `rooms[]`,
     * then each successful map fetch's own answer, which is newer than any `rooms[]` read before it. A
     * room absent here is unauthored — the default, `null` (§ 8.7: "a room absent here renders the
     * shipped default").
     */
    #reported = new Map();

    /** install_id → `{ held: { source, map_version, map } | null, failure: { status } | null }`. */
    #rooms = new Map();

    /**
     * @param {Function} fetchImpl
     * @param {{after: function(number, function(): void): *, cancel: function(*): void}|null} timers the page's
     */
    constructor(fetchImpl, timers = null) {
        this.#fetch = fetchImpl;
        this.#timers = timers;
    }

    /**
     * `GET /api/building` — on connect (§ 2.2 step 3b), and again on a `building.layout` (§ 2.5).
     *
     * On success the layout and every authored room's version replace what was held. On failure
     * NOTHING held is touched: the floors a screen already holds stay, labelled *last known layout* by
     * the screen (F17), and a client that held none holds none.
     *
     * ⛔ TWO REQUESTS CAN OVERLAP — the floor's entry and the one after a stream's first message — SO THE
     * LATER-ISSUED ONE DECIDES. An older answer never replaces a newer layout, and never clears a newer
     * request's failure: the layout it carries is then F17's *last known*.
     *
     * A failure is asked again with backoff (F17), for as long as the failures last. A call replaces the retry pending
     * and starts the backoff again, since what a page asks on — a stream that has just spoken, a message, the viewer —
     * says the server may be back.
     *
     * @returns {Promise<boolean>} whether the request succeeded
     */
    fetchLayout() {
        this.#backoff.reset();

        return this.#readLayout();
    }

    async #readLayout() {
        this.#cancelRetry();

        const read = ++this.#layoutReads;
        const { status, body } = await request(this.#fetch, LAYOUT_PATH);
        const answered = status === 200 && isLayoutAnswer(body);

        if (read === this.#layoutReads) {
            this.#layoutFailure = answered ? null : { status };

            // A `401` is F6's: the page asks for a sign-in, and nothing is read again before it.
            if (!answered && status !== 401) {
                this.#armRetry();
            }
        }

        if (!answered || read < this.#layoutRead) {
            return answered;
        }

        this.#layoutRead = read;
        this.#layout = { layout_version: body.layout.layout_version, floors: body.layout.floors };
        this.#reported = new Map(body.rooms.map((room) => [String(room.install_id), room.map_version]));

        return true;
    }

    #armRetry() {
        this.#retry = this.#timers?.after(this.#backoff.next(), () => {
            this.#retry = null;
            this.#readLayout();
        }) ?? null;
    }

    #cancelRetry() {
        if (this.#retry !== null) {
            this.#timers.cancel(this.#retry);
            this.#retry = null;
        }
    }

    /**
     * Which layout request the layout held came from, `0` with none held: it moves with every answer applied, a retry's
     * included, so a screen can tell that the rooms' reported versions were read again.
     */
    get layoutRead() {
        return this.#layoutRead;
    }

    /** The floors the last successful layout request answered, or `null` when none has. */
    get floors() {
        return this.#layout === null ? null : this.#layout.floors;
    }

    /**
     * The rooms the client was last told have an authored map — `rooms[]`, then each map answer and `room.map` it
     * applied, a removal taking the room out. The browser's composition draws such a room on the Unassigned floor when
     * no floor places it (`lobby/lobby-model.js`'s `floors()`, § 4.6), as the server's does.
     *
     * @returns {list<string>}
     */
    get authored() {
        return [...this.#reported].filter(([, version]) => version !== null).map(([installId]) => installId);
    }

    /** The `layout_version` of the layout held, or `null` when none is — part of what a walk's route reads (`floor/walks.js`). */
    get layoutVersion() {
        return this.#layout === null ? null : this.#layout.layout_version;
    }

    /** `{ status }` when the last layout request failed, else `null`. */
    get layoutFailure() {
        return this.#layoutFailure;
    }

    /**
     * Where the layout request stands (card#11825): `pending` until a layout request has settled,
     * then `ready` when the last one succeeded and `failed` when it did not — a failure over a
     * layout held before it included, which is F17's *last known layout*.
     *
     * ⛔ PENDING IS NOT A FAILURE WITH NO STATUS. A screen draws frames before `GET /api/building`
     * answers, and both a pending request and one that never reached the server leave no status to
     * read, so a screen inferring *failed* from a missing status states F17 on every cold load.
     * Screens read this instead.
     *
     * @returns {'pending'|'ready'|'failed'}
     */
    get layoutState() {
        if (this.#layoutFailure !== null) {
            return 'failed';
        }

        return this.#layout === null ? 'pending' : 'ready';
    }

    /**
     * A `building.layout` message (D2 § 8.3). § 2.5: the client fetches `GET /api/building` again "when
     * the message's `layout_version` differs from the one it holds" — and F17's recovery is "on the next
     * `building.layout`", so a client whose last request failed fetches on any.
     *
     * @returns {Promise<boolean>} whether it fetched
     */
    async applyLayout(message) {
        if (this.#layoutFailure === null
            && this.#layout !== null
            && message?.layout_version === this.#layout.layout_version) {
            return false;
        }

        await this.fetchLayout();

        return true;
    }

    /** The version the client was last told is current for a room — `null` for the default. */
    reportedVersion(installId) {
        return this.#reported.get(installId) ?? null;
    }

    /**
     * What the client holds for a room: the last map a request answered (`held`), and the last
     * request's failure (`failure`). `null` for a room never entered.
     *
     * ⛔ WHILE `failure` IS SET, `held` IS F16's EXTENT AND NOT A MAP TO DRAW: "the room renders its
     * desks with no map … the mapless room keeps the extent of the last map the client held for it".
     * That render is step 7's.
     */
    room(installId) {
        return this.#rooms.get(installId) ?? null;
    }

    /**
     * § 9 F16's predicate, the one every reader of a room's map asks: a room is MAPLESS when it was never answered or its
     * last request failed — under a failure `held` is F16's extent, not a map to draw. The floor page draws the room's
     * desks with no map by it (`floor/floor-screen.js`), and the cab's door view draws the floor's bare room by it
     * (`floor/door-view.js`), so the two cannot disagree on which rooms have a map.
     */
    mapless(installId) {
        const room = this.room(installId);

        return room === null || room.failure !== null;
    }

    /**
     * § 4.4's floor entry: fetch each room "whose map the client does not already hold at the
     * `map_version` `/api/building` reported". A room whose last request failed is fetched again
     * whatever it holds — entering a room is F16's "retry on the user's action".
     */
    async enterRooms(installIds) {
        for (const installId of installIds) {
            if (this.#holds(installId, this.reportedVersion(installId))) {
                continue;
            }

            await this.#fetchRoom(installId);
        }
    }

    /**
     * A `room.map` message (D2 § 8.3). D2 § 8.7: "A client applies a `room.map` only for a room it
     * renders and ignores the rest"; § 2.5: it "fetches the room's map when the message's `map_version`
     * differs from the one it holds". F16's recovery — "on the next `room.map` for that room" — is the
     * same test, because a room whose request failed holds nothing current.
     *
     * ⚠ AN IGNORED MESSAGE CHANGES NOTHING HERE, AS D2 WRITES IT — including the version the client
     * was told for that room. A map held for a room the client stopped rendering therefore stays at its
     * old version until `/api/building` is read again. The floor screen (`floor/floor-screen.js`) keeps one
     * `Building` for the life of its page, and enters its rooms again after each layout read.
     *
     * @param {Iterable<string>} rendered the rooms the client renders now
     * @returns {Promise<{applied: boolean, line: string|null}>} `line` is § 2.5's one event-log line
     */
    async applyRoomMap(message, rendered) {
        const id = String(message?.install_id);
        const version = message?.map_version ?? null;

        if (!new Set(rendered).has(id)) {
            return { applied: false, line: null };
        }

        if (this.#holds(id, version)) {
            return { applied: false, line: null };
        }

        const line = roomMapLine(id, version);

        await this.#fetchRoom(id);

        return { applied: true, line };
    }

    /** Whether a room's held map is current at `version`, with no failure standing against it. */
    #holds(installId, version) {
        const room = this.#rooms.get(installId);

        return room !== undefined
            && room.failure === null
            && room.held !== null
            && room.held.map_version === version;
    }

    async #fetchRoom(id) {
        const held = this.#rooms.get(id)?.held ?? null;
        const { status, body } = await request(this.#fetch, roomMapPath(id));

        if (status !== 200 || !isMapAnswer(body, id)) {
            // F16's "Never": no default in its place. What was held stays — as the extent, under the
            // failure — and a room that held nothing holds nothing.
            this.#rooms.set(id, { held, failure: { status } });

            return;
        }

        this.#rooms.set(id, {
            held: { source: body.source, map_version: body.map_version, map: body.map },
            failure: null,
        });
        this.#reported.set(id, body.map_version);
    }
}
