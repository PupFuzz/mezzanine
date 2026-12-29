/**
 * The probe `Tests\Feature\Floor\TheThreeDFloorsClockIsSetNotAccumulatedTest` reads the 3-D floor's clock through —
 * `docs/design/plan-13033-stage2-3d-floor.md` § 8 item 2's clock legs (card#13033 stage 2 slice 5): `floor3d/clip-clock.js`
 * asked, over the shipped character tree and the animation set's own held renderings, which form each character shows at
 * an instant. argv[2] is the client's `wire/` directory (the shipped one or a MUTATED COPY of the tree); stdout is
 * `{ "legs": { "<leg>": [defect, …] }, "printed": { … } }`.
 *
 * ⛔ THE EXPECTED FRAME IS DERIVED HERE, NOT READ BACK: `⌊T × fps⌋ + loopOffset(key, length)` mod `length`, from the
 * tree's own `loopOffset()` and the rendering's own `frame_interval_ms`, so a clock that drops the offset, keys on the
 * row's class, or keeps its own time reds against arithmetic it does not share.
 */

import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const wire = process.argv[2];
const HERE = fileURLToPath(new URL('.', import.meta.url));
const C = await import(pathToFileURL(join(HERE, '..', '..', '..', '..', 'resources', 'characters', 'index.js')).href);
const { heldRendering } = await import(pathToFileURL(join(wire, 'animation-set.js')).href);
const { PICTURE_OF_ACT } = await import(pathToFileURL(join(wire, '..', 'desk', 'work-act.js')).href);
const K = await import(pathToFileURL(join(wire, '..', 'floor3d', 'clip-clock.js')).href);

const legs = { pose: [], offset: [], phase: [], still: [], repeat: [], walk: [], snack: [], forms: [] };
const printed = { reads: 0, pairs: {} };

/** The seat keys the probe reads: a corpus wide enough that a pair of them differs in phase for every loop length. */
const KEYS = Array.from({ length: 24 }, (_, i) => `aimla:aimla-seat-${i}`);
/** The instants read, ms after the paint: across several loops, on and between frame boundaries. */
const INSTANTS = [0, 1, 249, 250, 251, 999, 1000, 1749, 2250, 4003, 7777];

const expectedFrame = (key, held, since, length) => (Math.floor(since / held.frame_interval_ms) + C.loopOffset(key, length)) % length;

/** The clip each work act is drawn with, by the row that holds its desk — `FLOOR.md` § 6.9's table, written out here. */
const CLIP_OF_ACT = {
    A3: { write: 'work', read: 'read', search: 'search', browse: 'consult', run: 'work', plan: 'consult', question: 'present', tool: 'work', delegate: 'delegate', work: 'work' },
    A4: { think: 'think' },
};
/** Every form the clock names: each held row's, and each work act's on its row. */
const FORMS = Object.entries(K.HELD_FORMS).flatMap(([id, form]) => (CLIP_OF_ACT[id] === undefined ? [[id, id, form, null]]
    : Object.entries(CLIP_OF_ACT[id]).map(([act, clip]) => [`${id} ${act}`, id, { ...form, clip }, act])));

// ── the acts' table, and each act's own picture: acts of two clips never share a pose, and a clip steps between two ──
const ACTS = Object.values(CLIP_OF_ACT).flatMap(Object.keys);

if (JSON.stringify([...ACTS].sort()) !== JSON.stringify(Object.keys(PICTURE_OF_ACT).sort())) {
    legs.forms.push(`the acts are [${Object.keys(PICTURE_OF_ACT)}], and this table's [${ACTS}]`);
}

const clips = [...new Set(Object.values(PICTURE_OF_ACT).map(({ clip }) => clip))];
const drawnPoses = clips.flatMap((clip) => [...new Set(C.CLIPS[clip].map((pose) => JSON.stringify(C.POSES[pose])))]);

if (new Set(drawnPoses).size !== drawnPoses.length) {
    legs.forms.push(`two of the acts' clips [${clips}] share a pose`);
}

for (const clip of clips.filter((name) => !['think', 'present'].includes(name))) {
    if (new Set(C.CLIPS[clip].map((pose) => JSON.stringify(C.POSES[pose]))).size !== 2) {
        legs.forms.push(`the ${clip} clip does not step between two poses`);
    }
}

// ── every held row's form, moving: the pose, the blink, the marks at the frame the arithmetic names ──
for (const [id, row, form, act] of FORMS) {
    const held = heldRendering(row, true);

    if (held.motion !== true || typeof held.frame_interval_ms !== 'number') {
        legs.forms.push(`CONTROL: ${id}'s held rendering does not move (${JSON.stringify(held)}) — its loop was not read`);
        continue;
    }

    const length = K.loopLength(C, form);
    const clip = form.clip === undefined ? null : C.CLIPS[form.clip];

    for (const key of KEYS) {
        for (const since of INSTANTS) {
            const got = K.heldAt(C, { key, pose: 'present', held, act }, since);
            const f = expectedFrame(key, held, since, length);

            printed.reads++;

            if (got.frame !== f) {
                legs.pose.push(`${id} ${key} at ${since} ms is on loop frame ${got.frame}, not ${f}`);
            }

            if (clip !== null && got.pose !== clip[f % clip.length]) {
                legs.pose.push(`${id} ${key} at ${since} ms shows ${got.pose}, not its clip's ${clip[f % clip.length]}`);
            }

            if (form.blink && got.blink !== (f % K.BLINK_LOOP === K.BLINK_LOOP - 1)) {
                legs.pose.push(`${id} ${key} at ${since} ms has its eyes ${got.blink ? 'shut' : 'open'} on loop frame ${f}`);
            }

            if (form.mark === 'zs' && JSON.stringify(got.marks.levels) !== JSON.stringify(C.zLevels(f % C.SLEEP_LOOP))) {
                legs.pose.push(`${id} ${key} at ${since} ms lights its z's ${got.marks.levels}, not the pulse's ${C.zLevels(f % C.SLEEP_LOOP)}`);
            }

            if (form.mark !== undefined && form.mark !== 'zs' && got.marks.levels[0] !== C.markerLevel(f % C.SLEEP_LOOP)) {
                legs.pose.push(`${id} ${key} at ${since} ms lights its marker ${got.marks.levels[0]}, not the pulse's ${C.markerLevel(f % C.SLEEP_LOOP)}`);
            }

            // the next step is the next frame boundary: no step drawn twice, none skipped
            const boundary = held.frame_interval_ms - (since % held.frame_interval_ms);

            if (length > 1 && got.next !== boundary) {
                legs.pose.push(`${id} ${key} at ${since} ms asks for its next frame in ${got.next} ms, not at the step ${boundary} ms on`);
            }
        }
    }

    // ── the offset: at the paint, a key whose offset is not 0 is not on frame 0 ──
    const offsetKey = KEYS.find((k) => C.loopOffset(k, length) !== 0);

    if (offsetKey === undefined) {
        legs.offset.push(`CONTROL: no key of the corpus has a loop offset other than 0 over ${id}'s ${length} frames`);
    } else if (K.heldAt(C, { key: offsetKey, pose: 'present', held, act }, 0).frame === 0) {
        legs.offset.push(`${id} ${offsetKey} is on loop frame 0 at the paint, its offset ${C.loopOffset(offsetKey, length)} not applied`);
    }

    // ── two characters in one state at one instant: some pair shows different forms ──
    const pair = KEYS.flatMap((a) => KEYS.map((b) => [a, b])).find(([a, b]) => C.loopOffset(a, length) !== C.loopOffset(b, length));

    if (pair === undefined) {
        legs.phase.push(`CONTROL: no two keys of the corpus differ in offset over ${id}'s ${length} frames — the phase was not measured`);
    } else {
        const [a, b] = pair.map((key) => K.heldAt(C, { key, pose: 'present', held, act }, 1000));

        printed.pairs[id] = [...pair, a.frame, b.frame];

        if (a.frame === b.frame) {
            legs.phase.push(`${id}: ${pair[0]} and ${pair[1]} differ in offset and are on one loop frame (${a.frame}) at one instant`);
        }
    }

    // ── a held loop repeats: a whole loop later it is on the same frame ──
    for (const key of KEYS.slice(0, 4)) {
        const a = K.heldAt(C, { key, pose: 'present', held, act }, 500);
        const b = K.heldAt(C, { key, pose: 'present', held, act }, 500 + length * held.frame_interval_ms);

        if (a.frame !== b.frame || a.pose !== b.pose) {
            legs.repeat.push(`${id} ${key} is on frame ${a.frame} and a loop later on ${b.frame}`);
        }
    }

    // ── a held rendering whose `motion` is false: its still at every instant, and no step asked for ──
    for (const reduced of [heldRendering(row, true, true), heldRendering(row, false)]) {
        for (const since of INSTANTS) {
            const got = K.heldAt(C, { key: KEYS[1], pose: 'present', held: reduced, act }, since);
            const still = K.heldAt(C, { key: KEYS[1], pose: 'present', held: reduced, act }, 0);

            if (clip !== null && got.pose !== clip[0]) {
                legs.still.push(`${id} held without motion shows ${got.pose}, not its clip's first pose ${clip[0]}`);
            }

            if (got.frame !== null || got.next !== null || JSON.stringify(got) !== JSON.stringify(still)) {
                legs.still.push(`${id} held without motion (${JSON.stringify(reduced)}) at ${since} ms is ${JSON.stringify(got)} — not its still, unstepped`);
            }
        }
    }
}

// ── the still forms are the reduced cells: every z and the marker at full brightness, the clip's first pose ──
const stillZs = K.heldAt(C, { key: KEYS[0], pose: 'asleep', held: heldRendering('A6', true, true), act: null }, 0);

if (JSON.stringify(stillZs.marks?.levels) !== JSON.stringify(C.zLevels(0).map(() => 3)) || stillZs.pose !== 'asleep') {
    legs.still.push(`A6's still is ${JSON.stringify(stillZs)} — not the asleep pose with every z at full brightness`);
}

// ── a walker: the walk clip steps only inside a `walk` leg; on every other leg, and after the walk, it stands ──
// One trip with a leg of every kind the scene builds — a snack table's and a restroom door's `stand`, the restroom's
// `inside` wait, a call button's press, a cab ride entered by its step and the elevator's `step` stand, an intern's
// `seat` — each between two walks. The leg covering an instant is found here by its own half-open frames.
const I = 250;
const pt = (x, y) => ({ x, y });
const walkLeg = (start, frames, a, b) => ({ kind: 'walk', start, frames, points: [a, b], length: Math.hypot(b.x - a.x, b.y - a.y) });
const trip = {
    frames: 54,
    frame_interval_ms: I,
    elapsed_ms: 0,
    legs: [
        walkLeg(0, 8, pt(0, 0), pt(80, 0)),
        { kind: 'stand', start: 8, frames: 8, at: pt(80, 0), why: 'snack' },
        walkLeg(16, 4, pt(80, 0), pt(80, 40)),
        { kind: 'stand', start: 20, frames: 4, at: pt(80, 40), why: 'door' },
        { kind: 'inside', start: 24, frames: 6, at: pt(80, 40) },
        walkLeg(30, 4, pt(80, 40), pt(40, 40)),
        { kind: 'stand', start: 34, frames: 2, at: pt(40, 40), why: 'press' },
        walkLeg(36, 4, pt(40, 40), pt(40, 80)),
        { kind: 'cab', start: 40, frames: 4, at: pt(40, 90), enter: { from: pt(40, 80), frames: 2 } },
        { kind: 'stand', start: 44, frames: 2, at: pt(40, 80), why: 'step' },
        { kind: 'seat', start: 46, frames: 4, at: pt(40, 80) },
        walkLeg(50, 4, pt(40, 80), pt(0, 80)),
    ],
};
const tripSpan = trip.frames * I;
const covering = (t) => trip.legs.find((l) => t >= l.start * I && t < (l.start + l.frames) * I) ?? null;
const sampled = new Set();
const stepped = new Set();

for (let since = 0; since <= tripSpan + 1000; since += 125) {
    const { t, running } = K.inFlightAt(trip, tripSpan, since);
    const got = K.walkAt(C, trip, t, running);
    const leg = running ? covering(t) : null;
    const want = leg?.kind === 'walk' ? C.CLIPS.walk[Math.floor(t / I) % C.CLIPS.walk.length] : C.CLIPS.walk[0];
    const name = leg === null ? 'ended' : `${leg.kind}${leg.why === undefined ? '' : `:${leg.why}`}`;

    sampled.add(name);

    if (leg?.kind === 'walk' && got.pose !== C.CLIPS.walk[0]) {
        stepped.add(leg.start);
    }

    if (got.pose !== want || got.leg !== (leg?.kind ?? null)) {
        legs.walk.push(`the walker at ${since} ms (${name}) shows ${got.pose} on a ${got.leg} leg — not ${want} on ${leg?.kind ?? null}`);
    }
}

for (const name of ['walk', 'stand:snack', 'stand:door', 'inside', 'stand:press', 'cab', 'stand:step', 'seat', 'ended']) {
    if (!sampled.has(name)) {
        legs.walk.push(`CONTROL: no instant on the trip's ${name} leg was read`);
    }
}

if (stepped.size !== trip.legs.filter((l) => l.kind === 'walk').length) {
    legs.walk.push(`CONTROL: the walker stepped off its standing frame on ${stepped.size} of the trip's walk legs — the stride was not seen`);
}

// Without its motion (reduced motion: `frames` 0) the walker stands on every leg, its walks included.
for (const since of [0, 1010, 9 * I, 31 * I]) {
    const still = { ...trip, frames: 0 };
    const { t, running } = K.inFlightAt(still, tripSpan, since);

    if (running || K.walkAt(C, still, t, running).pose !== C.CLIPS.walk[0]) {
        legs.walk.push(`the walker drawn without its motion steps at ${since} ms`);
    }
}

// ── the act at the snack table (FLOOR.md § 6.6 item 4): on a trip carrying its break's item, the `stand` at the table
// steps reach, then rounds of hold, lift and sip or bite while one fits whole, the spare frames on the last hold, then the
// set-down — the item in hand from the end of the reach to the set-down, never on a walk. Expected here from § 6.6's
// phase lengths (`SNACK_ACT_FRAMES`), counted from the stand's first frame, never from the module's own phase list.
const { SNACK_ACT_FRAMES: F } = await import(pathToFileURL(join(wire, '..', 'floor', 'snack-act.js')).href);

for (const item of ['coffee', 'donut']) {
    const stand = { kind: 'stand', start: 8, frames: 61, at: pt(80, 0), why: 'snack' };
    const snackTrip = {
        item, frames: 73, frame_interval_ms: I, elapsed_ms: 0,
        legs: [walkLeg(0, 8, pt(0, 0), pt(80, 0)), stand, walkLeg(69, 4, pt(80, 0), pt(0, 0))],
    };
    const taste = item === 'coffee' ? 'sip' : 'bite';
    const round = F.hold + F.lift + F.taste;
    const rounds = Math.floor((stand.frames - F.reach - F.put) / round);
    const expected = (f) => {
        const rel = f - stand.start;

        if (rel < 0 || rel >= stand.frames) {
            return null;
        }

        if (rel < F.reach) {
            return ['snack-reach', null];
        }

        if (rel >= stand.frames - F.put) {
            return ['snack-put', null];
        }

        const r = rel - F.reach;
        const m = r >= rounds * round ? 0 : r % round;

        return [m < F.hold ? 'snack-hold' : m < F.hold + F.lift ? 'snack-lift' : `snack-${taste}`, item];
    };
    const seen = new Set();

    for (let since = 0; since <= snackTrip.frames * I + 500; since += 125) {
        const { t, running } = K.inFlightAt(snackTrip, snackTrip.frames * I, since);
        const got = K.walkAt(C, snackTrip, t, running);
        const want = running ? expected(Math.floor(t / I)) : null;

        if (want !== null) {
            seen.add(want[0]);
        }

        if (want === null ? got.item !== null || got.pose.startsWith('snack-') : got.pose !== want[0] || got.item !== want[1]) {
            legs.snack.push(`the ${item} walker at ${since} ms shows ${got.pose} holding ${got.item} — not ${want === null ? 'its walk, empty-handed' : `${want[0]} holding ${want[1]}`}`);
        }
    }

    for (const pose of ['snack-reach', 'snack-hold', 'snack-lift', `snack-${taste}`, 'snack-put']) {
        if (!seen.has(pose)) {
            legs.snack.push(`CONTROL: no instant of the ${item} walker's ${pose} was read`);
        }

        if (C.POSES[pose] === undefined) {
            legs.snack.push(`the act's ${pose} is no pose of the character tree`);
        }
    }

    // Without its motion the walker acts nothing and holds nothing.
    const still = K.walkAt(C, { ...snackTrip, frames: 0 }, 20 * I, false);

    if (still.item !== null || still.pose !== C.CLIPS.walk[0]) {
        legs.snack.push(`the ${item} walker drawn without its motion shows ${still.pose} holding ${still.item}`);
    }
}

if (printed.reads === 0) {
    legs.forms.push('CONTROL: no held form was read');
}

process.stdout.write(JSON.stringify({ legs, printed }));
