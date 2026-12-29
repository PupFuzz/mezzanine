/**
 * WHEN A WAITING BIRD LETS THE 3-D FLOOR REST — the probe `AFinishedEffectLeavesTheDrawingTest` reads
 * `floor3d/transient-paint.js`'s `place()` through. argv[2] is the client's `wire/` directory (the shipped one or a mutated
 * copy); stdin carries `{ "scene": <a drawn scene with an A22 bird going out> }`. That bird is admitted twice to a
 * fresh `EffectsInFlight`, a frame apart, so the second waits for the ledge. stdout is `{ wait_frames, before, after }`:
 * the frames it waits, and what `place()` answers one millisecond before that bird's last frame ends and as it ends.
 */

import { readFileSync } from 'node:fs';
import { wireThree } from './stood-furniture.mjs';

const { scene } = JSON.parse(readFileSync(0, 'utf8'));
const js = wireThree(process.argv[2]);
const { Group } = await import(js('vendor/three/three.module.js'));
const { floorTransients } = await import(js('floor3d/transient-paint.js'));
const { floorWorld } = await import(js('floor/floor-world.js'));
const { EffectsInFlight } = await import(js('floor/in-flight.js'));

const entry = floorWorld(scene).effects.find((e) => e.kind === 'bird' && e.effect.leg === 'departure');
const { started_at, elapsed_ms, elapsed_frames, ...effect } = entry.effect;
const I = effect.frame_interval_ms;
const holder = new EffectsInFlight(I);
const ctx = { journal: [], anchors: new Map(), threshold: null, unconfirmed: () => null, stilled: false, side: () => 'neither', lattice_key: null };

holder.render([effect], 0, ctx);
holder.render([{ ...effect, cause: `${effect.cause}-twin` }], I, ctx);

const waiting = holder.current(I).find((fx) => fx.started_at === I);
const transients = floorTransients({ group: new Group() });

transients.paint({ effects: [{ ...entry, effect: waiting }] }, I);

// the holder's own end of it, once the first bird — admitted a frame before, its span the shorter — has gone
const first = I + holder.nextEnd(I);
const end = first + holder.nextEnd(first);

process.stdout.write(JSON.stringify({ wait_frames: waiting.wait_frames, before: transients.place(end - 1), after: transients.place(end) }));
