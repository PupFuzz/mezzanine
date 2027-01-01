// The generator of `fx-helper-returns` (docs/design/FLOOR.md § 11, AT-D3-45; card#16148): it writes
// server/tests/Feature/Floor/fixtures/fx-helper-returns.json.
//
//   node tools/design/gen-fx-helper-returns.mjs            rewrite the fixture
//   node tools/design/gen-fx-helper-returns.mjs --check    write nothing; exit 1 when the file differs from what it would
//                                                          write (a stale copy after a route, a wait or a map changed, or
//                                                          a hand edit)
//   node tools/design/gen-fx-helper-returns.mjs <run>      print that one run as JSON to stdout, write nothing
//
// Every run but one is fx-intern-walk's `snapshot-seated` with aimla-impl-1's helpers replaced by the run's own, seated
// from the snapshot at stools 0, 1, … in order; `back-in-one-render-on-a-trip` is fx-snack's `intern-trip` with a second
// helper beside the one that goes to the snack corner. Every instant a note places INSIDE a walk is read off the legs the
// shipped floor screen draws for that walk (`fixture-walks.mjs`).
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { I, ROOT, clone, delta, emit, inLeg, isLeg, load, probe, runClock, walkOn } from './fixture-walks.mjs';

const { ELEVATOR_DOOR: D } = await import(pathToFileURL(join(ROOT, 'server', 'public', 'js', 'floor', 'scene.js')).href);

const SEAT = 'aimla-impl-1';
/** SEAT's state version in the snapshot. */
const V0 = 31107;
const SPECIES = ['lemon', 'otter', 'pumpkin', 'avocado', 'watermelon', 'pepper', 'peach', 'banana', 'hedgehog', 'snail'];

/** Helper `n`, the oldest first: seated from the snapshot it is at stool `n`. */
const helper = (n) => ({
    call_id: `01K3TD1A2B3C4D5E6F7G8H9J${String(n).padStart(2, '0')}`,
    title: `helper ${n}`,
    subagent_type: 'coder',
    activity_state: 'working',
    started_at: `2026-08-23T14:22:${String(n + 1).padStart(2, '0')}.004Z`,
    species: SPECIES[n],
});
/** `subagents[]` as the wire orders it: newest first, the eight newest. */
const array = (ns) => [...ns].sort((a, b) => b - a).slice(0, 8).map(helper);
const patch = (ns) => ({ subagents: array(ns), subagents_open: ns.length });
const upTo = (n) => Array.from({ length: n }, (_, i) => i);

const base = load('fx-intern-walk').runs['snapshot-seated'];
const when = base.http['/api/fleet/snapshot'][0].body.server_time;
const clockOf = () => when;

const runs = {};

/**
 * One run: `seated` helpers in the snapshot, and `steps`, each the helpers out after it — `[at_ms, [helpers], more]`, `more`
 * laid on the message (`with_next`) or, as `skip`, a version left out before it (a gap, which the page answers by fetching
 * the seat).
 */
function make(seated, steps, until, note = '') {
    const r = clone(base);
    const seat = r.http['/api/fleet/snapshot'][0].body.installs[0].seats.find((s) => s.seat_id === SEAT);
    let v = V0;

    Object.assign(seat, patch(seated));

    for (const [at, ns, { skip = false, ...more } = {}] of steps) {
        v += skip ? 2 : 1;
        r.messages.push({ ...delta(at, SEAT, v, patch(ns), clockOf), ...more });

        if (skip) {
            r.http[`/api/fleet/seats/${SEAT}`] = [{ status: 200, body: { api_version: 2, server_time: when, install_id: 'aimla', ...clone(seat), ...patch(ns), state_version: v, detail: null } }];
        }
    }

    r.until_ms = until;
    r.note = note;

    return r;
}

/** Helper `n`'s A10 walk on the render at the last of `steps`. */
function walking(seated, steps, n) {
    const at = steps.at(-1)[0];

    return walkOn(probe(make(seated, steps, at)), at, (e) => e.animation_id === 'A10' && e.call_id === helper(n).call_id, `A10 walk of helper ${n}`);
}

const RIDE = 60000;
const add = (name, seated, steps, note, until = steps.at(-1)[0] + RIDE) => {
    runs[name] = make(seated, steps, until, note);
};

const lost = [1000, []];
const alone = walking([0], [lost], 0);
const both = [1000, []];
const pair = { 0: walking([0, 1], [both], 0), 1: walking([0, 1], [both], 1) };
/** Of the pair, the one that waits its turn at the call plates beside its stool, and the one that boards first. */
const inLine = [0, 1].find((n) => pair[n].effect.legs.some(isLeg('stand', 'line')));
const boards = (n) => pair[n].effect.legs.find(isLeg('cab')).start;
const first = boards(0) < boards(1) ? 0 : 1;

// ── F1a — not yet off its stool ─────────────────────────────────────────────────────────────────────────────────────────
{
    const at = inLeg(alone, isLeg('seat'), 0.5);

    add('back-while-fading', [0], [lost, [at, [0]]],
        `The helper at stool 0 is lost at 1000 ms and gained again at ${at} ms, its laptop half faded: it has not stood up, so it stays seated and its laptop comes back from where the fade had reached.`);

    const steps = [lost, [at, [0]], [at + 500, []]];

    add('back-while-fading-then-gone', [0], steps,
        `back-while-fading, then the helper is lost again at ${at + 500} ms, its laptop half-way back: the laptop fades out from where it is and the helper walks out.`);

    const line = inLeg(pair[inLine], isLeg('stand', 'line'), 0.5);

    add('back-while-in-line', [0, 1], [both, [line, [inLine]]],
        `Two helpers are lost at 1000 ms and helper ${inLine} is gained again at ${line} ms, while it waits its turn at the call plates beside its stool, its laptop gone: it stays seated and its laptop comes back from nothing. The other walks on.`);
}

// ── F1b — walking; two let go together, the second back first ──────────────────────────────────────────────────────────
let turned;
{
    const t1 = inLeg(pair[1], isLeg('walk'), 0.5);
    const t0 = Math.max(inLeg(pair[0], isLeg('walk'), 0.9), t1 + 500);

    turned = [both, [t1, [1]]];
    add('back-mid-floor', [0, 1], [...turned, [t0, [0, 1]]],
        `Helpers at stools 0 and 1 are lost together at 1000 ms; helper 1 is gained again at ${t1} ms, half-way along its walk to the call plate, and helper 0 at ${t0} ms, on its own walk: each turns where it is and walks back to the stool it left.`);
}

// ── F1c — waiting at the elevator, another behind it ───────────────────────────────────────────────────────────────────
{
    const wait = Math.max(inLeg(pair[first], isLeg('stand', 'wait'), 0.5), inLeg(pair[1 - first], isLeg('stand', 'wait'), 0.05));

    add('pair-leaves', [0, 1], [both], 'Two helpers lost at 1000 ms and nothing after: both walk out and ride together — what back-at-the-elevator\'s other helper is compared with.');
    add('back-at-the-elevator', [0, 1], [both, [wait, [first]]],
        `Two helpers are lost at 1000 ms; helper ${first} is gained again at ${wait} ms, while both wait at their spots by the elevator: it walks back to its stool, and the other boards on its own wait.`);
}

// ── F1d — in the cab ───────────────────────────────────────────────────────────────────────────────────────────────────
{
    const cab = alone.effect.legs.find(isLeg('cab'));
    const open = inLeg(alone, isLeg('cab'), (0.5 * D.step) / cab.frames);
    const closing = inLeg(alone, isLeg('cab'), (D.step + D.close / 2) / cab.frames);

    add('back-in-the-open-cab', [0], [lost, [open, [0]]],
        `The helper is gained again at ${open} ms, stepped into the cab with the leaves still open: it steps back out and walks to its stool.`);
    add('back-in-the-closing-cab', [0], [lost, [closing, [0]]],
        `The helper is gained again at ${closing} ms, in the cab half-way through the leaves closing over it: they shut, open again, and it steps out and walks to its stool.`);
}

// ── F2a — lost and back in one render ──────────────────────────────────────────────────────────────────────────────────
add('back-in-one-render', [0, 1], [[1000, [], { with_next: true }], [1000, [1]]],
    'One render applies a delta that loses the helpers at stools 0 and 1 and a delta that gains helper 1 again: helper 1 stays seated where it is, and helper 0 walks out.');

// ── F2b — the same, on a snack trip ────────────────────────────────────────────────────────────────────────────────────
{
    const TRIP = 'aimla-pm';
    const trip = clone(load('fx-snack').runs['intern-trip']);
    const clock = runClock(trip);
    const seat = trip.http['/api/fleet/snapshot'][0].body.installs[0].seats.find((s) => s.seat_id === TRIP);
    const older = { ...helper(0), started_at: '2024-06-26T01:48:30.004Z' };
    const flip = trip.messages.find((m) => m.envelope.t === 'seat.delta');
    const visitor = { ...flip.envelope.patch.subagents[0], started_at: seat.subagents[0].started_at };

    Object.assign(seat, { subagents: [...seat.subagents, older], subagents_open: 2 });
    flip.envelope.patch = { subagents: [visitor, older], subagents_open: 2 };
    flip.envelope.changed = Object.keys(flip.envelope.patch);

    const on = probe({ ...trip, until_ms: 30500 });
    const snack = walkOn(on, 30500, (e) => e.animation_id === 'A25' && e.intern_key?.endsWith(`~${visitor.call_id}`), 'snack trip');
    const at = inLeg(snack, isLeg('stand'), 0.5);
    const v = flip.envelope.state_version;

    trip.messages = [...trip.messages,
        { ...delta(at, TRIP, v + 1, { subagents: [], subagents_open: 0 }, clock), with_next: true },
        delta(at, TRIP, v + 2, { subagents: [visitor], subagents_open: 1 }, clock)].sort((a, b) => a.at_ms - b.at_ms);
    trip.note = `fx-snack's intern-trip with an older helper at stool 0, so the visitor's stool is 1. At ${at} ms, with the visitor at the snack table, one render applies a delta that loses both and a delta that gains the visitor again: its trip goes on, and ends at stool 1.`;
    runs['back-in-one-render-on-a-trip'] = trip;
}

// ── F3 — a reconnect during the walk out ───────────────────────────────────────────────────────────────────────────────
{
    const at = inLeg(alone, isLeg('walk'), 0.5);

    add('resync-with-it', [0], [lost, [at, [0], { skip: true }]],
        `The helper is lost at 1000 ms, and at ${at} ms, half-way along its walk to the call plate, the page misses a delta and fetches the seat, which holds the helper: it is on its stool at once, and nothing walks.`);

    const single = walking([0, 1], [[1000, [1]]], 0);
    const seen = inLeg(single, isLeg('walk'), 0.3);
    const back = inLeg(single, isLeg('walk'), 0.7);

    add('resync-without-it', [0, 1], [[1000, [1]], [seen, [1], { skip: true }], [back, [0, 1]]],
        `Helper 0 is lost at 1000 ms; at ${seen} ms, on its walk, the page misses a delta and fetches the seat, which holds helper 1 alone: helper 1 keeps stool 1, and helper 0 walks on. At ${back} ms helper 0 is gained again: it turns back to stool 0.`);
    add('resync-behind-its-return', [0], [lost, [at, [0], { with_next: true }], [at, [], { skip: true, with_next: true }]],
        `The helper is lost at 1000 ms; at ${at} ms, half-way along its walk to the call plate, one render applies a delta that gains it and the seat fetched behind a missed delta, which no longer holds it: it walks on.`);
}

// ── F4 — back and gone again in one render, over the walk out ──────────────────────────────────────────────────────────
for (const [name, pick, frac, where] of [['back-and-gone-mid-floor', isLeg('walk'), 0.5, 'half-way along its walk to the call plate'],
    ['back-and-gone-at-the-elevator', isLeg('stand', 'wait'), 0.3, 'while it waits at its spot by the elevator']]) {
    const at = inLeg(alone, pick, frac);

    add(name, [0], [lost, [at, [0], { with_next: true }], [at, []], [at + 250, [1]]],
        `The helper is lost at 1000 ms, and at ${at} ms, ${where}, one render applies a delta that gains it and a delta that loses it: its walk out goes on as it was. A helper gained at ${at + 250} ms sits one stool along.`);
}

// ── F5 — lost, back and gone in one render ─────────────────────────────────────────────────────────────────────────────
add('gone-back-and-gone', [0], [[1000, [], { with_next: true }], [1000, [0], { with_next: true }], [1000, []]],
    'One render applies a delta that loses the seated helper, one that gains it again and one that loses it: one walk out from its stool.');

// ── N2, the control — back and gone again with nothing held ────────────────────────────────────────────────────────────
{
    const ends = Math.ceil(alone.at + alone.effect.frames * I) + 1000;

    add('back-and-gone-after-the-ride', [0], [lost, [ends, [0], { with_next: true }], [ends, []]],
        `The helper is lost at 1000 ms and has ridden away; at ${ends} ms one render gains and loses it: the elevator's leaves open on it in the cab and close over it.`);
}

// ── F6 — the turned walk turned again ──────────────────────────────────────────────────────────────────────────────────
{
    const at = inLeg(walking([0, 1], turned, 1), isLeg('walk'), 0.5);

    add('back-then-gone', [0, 1], [...turned, [at, []]],
        `back-mid-floor's helper 1, turned back to stool 1 at ${turned[1][0]} ms, is lost again at ${at} ms half-way along that walk: it turns from where it is and leaves by the elevator.`);
}

// ── F7 — a newcomer while the stool is kept, and after ─────────────────────────────────────────────────────────────────
{
    const steps = [[1000, [1]]];
    const out = walking([0, 1], steps, 0);
    const during = inLeg(out, isLeg('walk'), 0.5);
    const after = Math.ceil(out.at + out.effect.frames * I) + 20000;

    add('newcomers', [0, 1], [...steps, [during, [1, 2]], [after, [1, 2, 3]]],
        `Helper 0 is lost at 1000 ms. Helper 2 is gained at ${during} ms, while helper 0 walks out: it sits at stool 2, and stool 0 stays empty. Helper 3 is gained at ${after} ms, after that walk has ended: it takes stool 0.`);
}

// ── F8, F9 — a full side table ─────────────────────────────────────────────────────────────────────────────────────────
{
    const all = upTo(8);
    const without = (...ns) => [...all, 8].filter((n) => !ns.includes(n));
    const steps = [[1000, without(3, 8)]];
    const out = walking(all, steps, 3);
    const nine = inLeg(out, isLeg('walk'), 0.2);

    add('full-table', all, [...steps, [nine, without(3)], [nine + 1000, without(3, 5)], [nine + 1500, without(5)]],
        `Eight helpers at stools 0 to 7. Helper 3 is lost at 1000 ms; helper 8, a ninth, is gained at ${nine} ms while helper 3 walks out, and takes stool 3; helper 5 is lost at ${nine + 1000} ms; and helper 3 is gained again at ${nine + 1500} ms, still walking out: its stool is taken, so it is on stool 5 at once, with no walk.`);
    add('nine-out', all, [...steps, [nine, without(3)], [nine + 1000, [...all, 8]]],
        `full-table's first two deltas, then at ${nine + 1000} ms helper 3 is gained again with nine out: the array keeps the eight newest, so helper 0 leaves it, and helper 3 is on stool 0 at once, with no walk.`);
}

emit('fx-helper-returns', 'gen-fx-helper-returns.mjs', {
    note: "docs/design/FLOOR.md § 11's `fx-helper-returns` (card#16148; AT-D3-45): a helper whose `call_id` comes back, over every place its walk out can have reached. aimla-impl-1's helpers are numbered oldest first and are seated from the snapshot at the stool of their number. Each run is a committed run with the deltas its note names, each instant inside a walk read off the legs the shipped floor screen draws for it. Generated by `tools/design/gen-fx-helper-returns.mjs`; regenerate rather than edit.",
    runs,
});
