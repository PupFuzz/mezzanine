/**
 * The scripted `fetch` every client probe drives the shipped modules through — ONE interface, and
 * one file, for the lobby's probe and the floor's.
 *
 *   scriptedFetch(responses, { schedule } = {}) -> { fetch, requests, unscripted }
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ WHY IT IS HOISTED. `tests/Feature/Lobby/lobby-probe.mjs` grew one of these inline; the fleet
 * client's probe needs the same thing with one addition (a response that settles on the caller's
 * own clock instead of on the next microtask). Two copies of a fake transport is two definitions
 * of what a failure IS, and the failure shapes — a status, an unreachable server, a body that is
 * not JSON — are exactly what the clients under test make decisions from. So the whole thing lives
 * here and each probe supplies its own scheduling.
 *
 * ⛔ AN UNSCRIPTED REQUEST IS RECORDED AND ITS PROMISE REJECTS. A client reads a `fetch` that
 * throws as *the browser could not reach the server* — a perfectly ordinary failure it renders
 * calmly — so a request the scenario never anticipated would otherwise become a GREEN failure
 * render instead of a test that noticed. The list is returned; each probe decides how loudly to
 * say so.
 *
 * ⛔ THE BODY IS DEEP-COPIED ON EVERY READ. A client that merges a response object into what it
 * holds would otherwise share structure with the fixture, and a later mutation would rewrite the
 * scenario's own input — a test whose fixture changes under it reports on something nobody wrote.
 *
 * @param {Object<string, Array<Object>>} responses pathname → a queue of
 *   `{status, body}` | `{status, text}` | `{unreachable: true}`, each optionally carrying
 *   `delay_ms`. ⚠ THE LOOKUP KEY IS THE PATHNAME, with any query string stripped, while
 *   `requests` keeps the full path: a resync is `…/seats/a/b?resync_from=48220` and a test must be
 *   able to assert that exact string while the scenario scripts one response for the seat. (No
 *   request on the lobby's or the building's side carries a query string, so this changes nothing
 *   for them — re-derive with
 *   `grep -rn "'/api/[^']*?" server/tests/Feature/Lobby server/tests/Feature/Building`.)
 *
 *   Two optional members on an entry, both for a scenario that polls (FLOOR § 9 F1):
 *   · `times: N` — the entry answers N requests before the queue moves on, so ten polls of one
 *     snapshot are one entry in the fixture rather than ten copies of it;
 *   · `clocked: true` — the body's `server_time` is advanced by the SCENARIO clock at the moment the
 *     response settles (`clock()` below), which is what a live server's clock does between polls. A
 *     poll answered with the snapshot's original `server_time` would move the client's clock offset
 *     backwards by the elapsed time and every age on the page with it — a server that stopped its
 *     own clock, which no fixture means to describe.
 * @param {{schedule?: function(number, string, function(): void): void, clock?: function(): number}} options
 *   `schedule` is absent for a probe with no clock — the response settles on the next microtask
 *   turn — and present for one that drives a scenario clock, where the response settles when that
 *   clock fires `schedule(delay_ms, label, fire)`. `clock` reads the scenario clock, in ms since the
 *   scenario started, for `clocked` entries. `again(pathname, last)` is asked of each request to a path
 *   already asked for, with the entry that answered it last: an entry it returns answers this one and
 *   leaves the queue for the requests it was written for; `null` takes the queue's next.
 */
export function scriptedFetch(responses, { schedule, clock, again = () => null } = {}) {
    const queues = Object.create(null);
    const last = Object.create(null);

    for (const [path, list] of Object.entries(responses ?? {})) {
        // Each entry with a count of the requests it has left to answer, held HERE rather than on
        // the fixture's own object, which a repeated run in the same process reads again.
        queues[path] = list.map((entry) => ({ entry, left: entry.times ?? 1 }));
    }

    const requests = [];
    const unscripted = [];

    const answer = (next) => {
        if (next.unreachable === true) {
            throw new TypeError('Failed to fetch');
        }

        let body = next.body;

        if (next.clocked === true && body !== null && typeof body === 'object' && typeof body.server_time === 'string') {
            const at = new Date(Date.parse(body.server_time) + (clock?.() ?? 0)).toISOString();

            body = { ...body, server_time: at };
        }

        // ⛔ EXACTLY THE MEMBERS THE PAGE'S RESPONSE HAS (`wire/live-page.js`'s `pageFetch`), no more:
        // a member only this fake has is a probe that passes over a page that throws.
        // `Tests\Feature\Floor\TheHarnessFetchIsNoWiderThanThePagesTest` reds when the two differ.
        return {
            status: next.status,
            ok: next.status >= 200 && next.status < 300,
            json: async () => (next.text !== undefined
                ? JSON.parse(next.text)
                : JSON.parse(JSON.stringify(body))),
            // An asset's response — a tileset is read as text (`floor/tileset.js`), and a scripted
            // `text` is returned as written.
            text: async () => (next.text !== undefined ? next.text : JSON.stringify(body)),
        };
    };

    const fetch = (path) => {
        requests.push(path);

        const pathname = path.split('?')[0];
        const queue = queues[pathname] ?? [];
        const repeat = last[pathname] === undefined ? null : again(pathname, last[pathname]);
        const head = repeat === null ? queue[0] : undefined;
        const next = repeat ?? head?.entry;

        if (head !== undefined && --head.left <= 0) {
            queue.shift();
        }

        last[pathname] = next;

        if (next === undefined) {
            unscripted.push(path);

            return Promise.reject(new Error(`unscripted request: GET ${path}`));
        }

        if (schedule === undefined) {
            return Promise.resolve().then(() => answer(next));
        }

        return new Promise((resolve, reject) => schedule(next.delay_ms ?? 0, `response ${path}`, () => {
            try {
                resolve(answer(next));
            } catch (error) {
                reject(error);
            }
        }));
    };

    return { fetch, requests, unscripted };
}
