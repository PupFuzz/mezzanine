/**
 * The probe the PHP suite drives the lobby's client model through — `node`, no dependencies, no
 * network, no DOM.
 *
 * ⛔ IT IMPORTS THE SHIPPED MODULES AND RE-IMPLEMENTS NOTHING. The module directory is argv[2],
 * so the same probe runs against `public/js/lobby` and against a MUTATED COPY of it in a temp
 * directory — which is how every planted control in `tests/Feature/Lobby` re-mints its defect
 * against the real code rather than against a second copy of the logic.
 *
 * stdin  — JSON: `{ "snapshot": <a GET /api/fleet/snapshot body>,
 *                   "layout": <the floors GET /api/building answered (§ 4.6, D2 § 8.7), or absent =
 *                              each install the snapshot carries placed on a floor of its own, named by
 *                              its id — the building the card#13117 migration leaves; `[]` is the empty
 *                              layout, every room on the Unassigned floor>,
 *                   "notices": [[held, total], …],           // § 4.1's words for each pair
 *                   "boards": <absent, or a list of boards for § 4.1's notes, each `{ "picture", "now_ms",
 *                              "unconfirmed": [<seat_id>], "seats", "floors", "since_ms", "journal",
 *                              "last_day" }` — `journal` as `FleetClient#takeWire()` answers it, `last_day` as `last-day.js`
 *                              holds the server's answer>,
 *                   "last_day": <absent, or `[[<ms>, <a scripted answer>], …]`, the instants the last 24 hours are asked for>,
 *                   "context_candidates": <absent, or seat objects for § 4.1's (b) population>,
 *                   "primitives": <absent, or a list of argument lists for `floors()`>,
 *                   "scenario": <absent, or a scripted run of the building surface — below> }`
 * stdout — JSON: `{ "render_states": [...], "model": {...}, "plates": [...] | null,
 *                   "primitives": { "floors": [...] } | null, "notices": [...],
 *                   "directory": { "marker_cap", "context_attention_pct", "long_call_ms",
 *                                  "context_candidates": [<seat_id>, …] | null },
 *                   "scenario": [<one record per step>] | null }`
 *
 * THE SCENARIO drives the shipped lobby entry — `lobby-screen.js` over the client protocol
 * (`../wire/fleet-client.js`) and `../wire/building.js` — against a scripted `fetch` and a stream
 * that opens and never speaks: `{ "responses": { "<path>": [{ "status", "body" } | { "status",
 * "text" } | { "unreachable": true }, …] }, "rendered": [install_id, …], "steps": [{ "do": "enter" |
 * "refresh" | "rooms" | "room.map" | "building.layout", … }] }`. `enter` is the page's own start —
 * the protocol's connect, then the render that asks for the layout once the snapshot has applied;
 * `refresh` is the lobby's Refresh control. It records, after every step, every request issued so
 * far IN ORDER, what the step returned, the protocol's phase, the rooms the client holds, and the
 * lobby it would render. ⛔ The stream here never delivers a message — what the stream drives is the
 * HARNESS's (`tests/Feature/Floor/fleet-client-probe.mjs`, AT-D3-15); this probe asks what the
 * lobby's entry fetches and composes, which is Appendix B row 13's gate. ⛔ A REQUEST THE SCENARIO SCRIPTED NO RESPONSE FOR EXITS NON-ZERO: the
 * client reads a `fetch` that throws as *the browser could not reach the server*, so an unscripted
 * request answered by a throw would turn a request the test never expected into a green failure
 * render.
 *
 * Any throw exits non-zero with the message on stderr: a probe that swallowed one would turn a
 * client that crashes on an unrecognised member into a green test (AT-D3-11's whole subject).
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { scriptedFetch } from '../Support/scripted-fetch.mjs';
import { HARNESS_SURFACE } from '../Support/harness-surface.mjs';

const dir = process.argv[2];

if (typeof dir !== 'string' || dir === '') {
    console.error('usage: node lobby-probe.mjs <module-dir>  (JSON payload on stdin)');
    process.exit(2);
}

const url = (file) => pathToFileURL(join(dir, file)).href;

const { RENDER_STATES, isRenderState } = await import(url('render-state.js'));
const model = await import(url('lobby-model.js'));
const { boardNotes } = await import(url('headlines.js'));
const screen = await import(url('lobby-screen.js'));

const payload = JSON.parse(readFileSync(0, 'utf8') || '{}');


// The building the card#13117 migration leaves a store in: each reported install on a floor of its own, named by its id
// (the seats in no room excepted — they are the Unassigned floor's). A test that means another building names its layout.
const layout = payload.layout ?? (payload.snapshot?.installs ?? [])
    .map((install) => String(install.install_id))
    .filter((id) => id !== 'unassigned')
    .map((id) => ({ floor: id, name: id, aliases: [], rooms: [{ install: id, form: 'open' }] }));

console.log(JSON.stringify({
    render_states: RENDER_STATES,
    // The membership predicate, sampled on values the caller names — so a test can assert the
    // client does not KNOW a value as well as that it does not render it as one.
    membership: Object.fromEntries((payload.membership_probe ?? []).map((v) => [String(v), isRenderState(v)])),
    // `authored`: the rooms with an authored map (`GET /api/building`'s `rooms[]`), for the Unassigned floor.
    model: payload.snapshot === undefined ? null : model.lobbyModel(payload.snapshot, layout, null, null, payload.authored ?? []),
    // § 4.1's floor list as the directory and both cabs read it (`lobby-model.js`'s `floors()`), over the layout
    // named (absent, one floor per install).
    plates: payload.snapshot === undefined ? null : model.floors(payload.snapshot, layout, null, payload.authored ?? []),
    // The composition PRIMITIVE, called directly: `floors()`, once per argument list
    // named here, each list spread after the snapshot. So `[]` calls with no layout argument at all
    // and `[null]` passes `null`, the two a JSON `layout` member cannot tell apart.
    primitives: payload.primitives === undefined ? null : {
        floors: payload.primitives.map((args) => model.floors(payload.snapshot, ...args)),
    },
    // § 4.1's two ratified sentences, worded for each `(held, total)` pair named here.
    notices: (payload.notices ?? []).map(([held, total]) => model.discrepancyNotice(held, total)),
    // The directory plaque's § 12 figures as the module carries them (card#12113), and § 4.1's (b)
    // population over the seats named here, as `seat_id` — AT-D3-27's reading of the
    // population a threshold is asked of, which the attention line alone cannot show.
    directory: {
        marker_cap: model.MARKER_CAP,
        context_attention_pct: model.CONTEXT_ATTENTION_PCT,
        long_call_ms: model.LONG_CALL_MS,
        context_candidates: payload.context_candidates === undefined
            ? null
            : model.contextCandidates(payload.context_candidates).map((s) => s.seat_id),
    },
    // § 4.1's notice board, as the page asks for it (`boardNotes()`), over the journal this page has applied.
    boards: (payload.boards ?? []).map((board) => boardNotes(
        { picture: board.picture, now_ms: board.now_ms, isConfirmed: (seat) => !board.unconfirmed.includes(seat.seat_id) },
        board.seats,
        board.floors,
        screen.narrated(screen.openNarration(board.since_ms), board.journal),
        board.last_day,
    )),
    // The lobby's hold of the last 24 hours (`last-day.js`), asked at each instant named with the answer beside it: what it
    // then holds, the paths it has read, and the statuses it reported.
    last_day: payload.last_day === undefined ? null : await askLastDay(payload.last_day),
    scenario: payload.scenario === undefined ? null : await runScenario(payload.scenario),
}, null, 2));

/** `[[ms, <scriptedFetch entry>], …]` → `[{ held, reads, refused }, …]`, one after each ask has settled. */
async function askLastDay(asks) {
    const { LAST_DAY_PATH, LastDay } = await import(url('last-day.js'));
    const { fetch: fetchImpl, requests } = scriptedFetch({ [LAST_DAY_PATH]: asks.map(([, answer]) => answer) });
    const refused = [];
    const day = new LastDay(fetchImpl, (status) => refused.push(status));
    const said = [];

    for (const [at] of asks) {
        await day.ask(at);
        said.push({ held: day.held, reads: [...requests], refused: [...refused] });
    }

    return said;
}

/** The scripted run — see this file's header. Imported only when asked for. */
async function runScenario(scenario) {
    const { LobbyScreen } = await import(url('lobby-screen.js'));
    const { surfaceStyle } = await import(url('building-scene.js'));
    const { Building } = await import(url('../wire/building.js'));
    const { FleetClient } = await import(url('../wire/fleet-client.js'));
    const { createAnimationLog } = await import(url('../wire/animation-log.js'));

    // ⚠ THE SCRIPTED FETCH IS `../Support/scripted-fetch.mjs`, HOISTED AT ITS SECOND CALLER
    // (card#7341 step 3). This probe scripts no response with a `delay_ms` and passes no `schedule`,
    // so every response settles on the next microtask.
    const { fetch: fetchImpl, requests, unscripted } = scriptedFetch(scenario.responses);

    /** A stream that opens and never speaks — this probe asks what the ENTRY fetches, not what a feed drives. */
    class SilentEventSource {
        addEventListener() {}

        close() {}
    }

    // No scheduler: this client recovers nothing, so a refused cold read stays refused and the
    // run is exactly the steps it scripts.
    const clock = { now: () => 0 };
    const client = new FleetClient(fetchImpl, SilentEventSource, clock);
    const surface = new Building(fetchImpl);
    // The room's drawing surface (Appendix B row 24's camera): this probe asks what the entry
    // fetches and composes and moves no camera, so the surface is the harness's default size
    // (`../Support/harness-surface.mjs`). Nor is it asked about the last 24 hours, which no composition reads.
    const screen = new LobbyScreen(client, surface, { ask() {}, held: null }, clock, createAnimationLog(), { surface: HARNESS_SURFACE });
    const rendered = scenario.rendered ?? [];
    const records = [];
    const settle = () => new Promise((resolve) => setImmediate(resolve));

    for (const step of scenario.steps ?? []) {
        let result = null;
        let beforeSnapshot = null;

        switch (step.do) {
            case 'enter': {
                client.start();
                // The page's first render, which runs before the snapshot has answered — and what
                // had been asked for by then, which is § 4.4's "then" made observable.
                const first = screen.render();

                beforeSnapshot = [...requests];
                await first;
                await settle();
                break;
            }
            case 'refresh':
                await screen.refresh();
                break;
            case 'rooms':
                await surface.enterRooms(step.rooms);
                break;
            case 'room.map':
                result = await surface.applyRoomMap(step.message, step.rendered ?? rendered);
                break;
            case 'building.layout':
                result = await surface.applyLayout(step.message);
                break;
            default:
                throw new Error(`unknown scenario step: ${step.do}`);
        }

        // The page renders after every settled event; the render is what makes the entry's layout
        // request once a snapshot has applied.
        const frame = await screen.render();

        records.push({
            requests: [...requests],
            before_snapshot: beforeSnapshot,
            result,
            phase: client.phase,
            layout_failure: surface.layoutFailure,
            rooms: Object.fromEntries(rendered.map((id) => [id, surface.room(id)])),
            lobby: frame.summary,
            // The drawn room's scene, or `null` — drawn once a full snapshot has applied, with or without a layout
            // (§ 9 F17: the room carries no fact).
            room: frame.room,
            // `#lobby-building`'s own style over this frame's scene — a clipping drawing only while the room is
            // drawn, the style `lobby/main.js` applies.
            surface: surfaceStyle(frame.scene),
            discrepancy: frame.discrepancy,
            failure: frame.failure,
        });
    }

    if (unscripted.length > 0) {
        console.error(`the client issued requests the scenario scripted no response for: ${unscripted.join(', ')}`);
        process.exit(3);
    }

    return records;
}
