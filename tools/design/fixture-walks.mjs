// What the generators of the floor fixtures whose deltas land INSIDE a walk share (`gen-fx-turn-back.mjs`,
// `gen-fx-helper-returns.mjs`): a run is replayed through the harness's own probe, the walk it draws is read back, and the
// next delta lands a stated fraction of the way through a named leg of it. So a re-routed desk, a moved plate or a
// re-seeded wait moves the instants with it, and a generator's `--check` says so.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FX = join(ROOT, 'server', 'tests', 'Feature', 'Floor', 'fixtures');
const { LOOP_FPS } = await import(pathToFileURL(join(ROOT, 'server', 'public', 'js', 'wire', 'animation-set.js')).href);

/** One loop frame, ms. */
export const I = 1000 / LOOP_FPS;

export const load = (name) => JSON.parse(readFileSync(join(FX, `${name}.json`), 'utf8'));
export const clone = (v) => JSON.parse(JSON.stringify(v));

/** One replay through the harness's probe — the shipped floor screen over the run. */
export function probe(scenario) {
    const out = spawnSync('node', [join(ROOT, 'server/tests/Feature/Floor/fleet-client-probe.mjs'), join(ROOT, 'server/public/js/wire')],
        { input: JSON.stringify(scenario), maxBuffer: 1 << 30, cwd: join(ROOT, 'server') });

    if (out.status !== 0) {
        throw new Error(`the probe failed: ${out.stderr}`);
    }

    return JSON.parse(out.stdout).runs[0];
}

/** The effect `pick` selects on a run's render at `at` ms — `{ effect, at }`, the walk's own start on the run's clock. */
export function walkOn(result, at, pick, what) {
    // Several renders can land at one instant (one per delta of a tick); the walk is the last of them that draws it.
    const fx = result.floor_renders.filter((x) => x.at === at && x.trigger === 'render' && x.frame.scene !== null).reverse()
        .map((x) => x.frame.scene.effects.find((e) => e.frames > 0 && pick(e)))
        .find((e) => e !== undefined);

    if (fx === undefined) {
        throw new Error(`no ${what} on the render at ${at} ms`);
    }

    return { effect: fx, at: at - fx.elapsed_ms };
}

/** The instant (whole ms on the run's clock) `frac` of the way through the first leg of `walk` that `pick` selects. */
export function inLeg(walk, pick, frac) {
    const leg = walk.effect.legs.find(pick);

    if (leg === undefined) {
        throw new Error(`the walk has no such leg: ${walk.effect.legs.map((l) => l.kind + (l.why ? `:${l.why}` : '')).join(' ')}`);
    }

    return Math.round(walk.at + (leg.start + frac * leg.frames) * I);
}

export const isLeg = (kind, why) => (l) => l.kind === kind && (why === undefined || l.why === why);

/** A seat delta at `at_ms`, its envelope's clock fields read off `clockOf`. */
export function delta(at, seat, v, patch, clockOf) {
    const changed = Object.keys(patch);
    const when = clockOf(at);

    return { at_ms: at, envelope: { feed_version: 4, t: 'seat.delta', server_time: when, install_id: 'aimla', seat_id: seat, state_version: v, at: when, changed, patch } };
}

/** The clock of a run that carries one server instant on every message. */
export const constClock = (template) => {
    const first = template.messages.find((m) => m.envelope.t === 'seat.delta');

    return () => first.envelope.server_time;
};

/** The clock of a run that carries its clock 0 plus the message's own instant. */
export const runClock = (template) => {
    const c0 = Date.parse(template.http['/api/fleet/snapshot'][0].body.server_time);

    return (at) => new Date(c0 + at).toISOString();
};

/**
 * The generator's command line over the fixture `<name>.json` it writes: with no argument, write it; `--check`, write
 * nothing and exit 1 where the file differs; a run's name, print that run alone.
 */
export function emit(name, generator, out) {
    const arg = process.argv[2] ?? null;
    const bytes = `${JSON.stringify(out)}\n`;
    const path = join(FX, `${name}.json`);

    if (arg === null) {
        writeFileSync(path, bytes);
        console.log(path.slice(ROOT.length + 1));

        return;
    }

    if (arg !== '--check') {
        if (out.runs[arg] === undefined) {
            console.error(`no run named ${arg}; the runs are: ${Object.keys(out.runs).join(' ')}`);
            process.exitCode = 2;

            return;
        }

        process.stdout.write(JSON.stringify(out.runs[arg]));

        return;
    }

    let held = null;

    try {
        held = readFileSync(path, 'utf8');
    } catch {
        // a missing file is stale like a differing one
    }

    if (held === bytes) {
        console.log(`fresh: ${name}.json matches the generator`);
    } else {
        console.log(`stale: server/tests/Feature/Floor/fixtures/${name}.json differs from what the generator writes — run node tools/design/${generator}`);
        process.exitCode = 1;
    }
}
