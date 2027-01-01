/**
 * THE 3-D FLOOR's BODIES — every character the floor world (`floor/floor-world.js`) draws a body for: each sitter, each
 * intern, each walker, built by `floor3d/creature-paint.js`, and the clock that chooses each body's pose at the instant a
 * frame is drawn; the ground shade (`floor3d/ground-shade.js`) lies under the still ones (`still()`) and the walkers
 * (`walking()`), each walker's shade following its body as drawn (`foot()`). One of the
 * renderer's parts, composed by `floor3d/floor-paint.js`, which owns the frame; `docs/design/plan-13033-stage2-3d-floor.md`
 * §§ 3.3 and 3.5.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ THE CLOCK (plan § 3.5) IS `floor3d/clip-clock.js`'s, ASKED WHEN THE FRAME RUNS: a seated body's form `since` the paint
 * that drew it (its held loop's clip — a working sitter's its desk's work act's, FLOOR.md § 6.9 — its blink, its marks), a walker's time its effect's `elapsed_ms` plus the time since
 * that paint. The time is set on every frame, never accumulated, and a body whose held rendering does not move is its
 * still — no time is set for it at all.
 *
 * ⛔ THE MARKS OVER A BODY ARE LABELS (plan § 3.5's A6, A7, A9 rows; § 3.9): the sleeper's three z's and a state marker,
 * each lit as the 2-D pulse lights it (`data-level` 0–3, the character tree's `zLevels()` and `markerLevel()`), and a
 * walker's thought bubble (A25's food thought, A26's restroom line, and on its walk home its return line) or, while it
 * chats at the snack tables, its speech mark, positioned
 * by the marks' own `CSS2DRenderer` over the canvas — DOM, so they cost no draw call — in the marks layer, apart from the
 * desks' reading-ordered labels.
 *
 * ⛔ AN INTERN's LAPTOP IS ITS MATERIAL's OPACITY (A24, A10): shown or not as its stool's activity says, faded over the
 * row's frames a step a frame — from the opacity the scene says it starts at — and, on a walk, faded over the walk's
 * `seat` leg (in as it sits, out before it stands) and not carried while it walks.
 *
 * ⛔ A SEATED BODY IS LIT AS ITS DESK IS (§ 7.3's treatment, `floor3d/desk-light.js`) — a sitter and its interns alike,
 * from the desk's `lighting` at the last paint, set as each frame places it; a walker is in full light.
 *
 * ⛔ A SITTER SITS ON ITS CHAIR (`floor3d/seat-fit.js`): its body fitted when first built at its desk, and again only
 * when the desk itself changes (`fits()` — a desk moved is not one changed, and a measure costs up to most of a second),
 * and every pose it shows there drawn in its seated form — on the seat, legs forward, asleep forward or back as its fit
 * chose — with its chair stood round it (`chairs()`, which the floor stands its furniture from). A walker and an intern
 * are never seated.
 *
 * ⛔ A WALKER IS ITS BODY AWAY FROM ITS DESK: drawn under the walk, never twice; a body is built once per key and species,
 * and a body the world no longer draws is disposed.
 */

import { Vector3 } from '../vendor/three/three.module.js';
import { CSS2DObject } from '../vendor/three/examples/jsm/renderers/CSS2DRenderer.js';
import { createCreature } from './creature-paint.js';
import { seatFit } from './seat-fit.js';
import { heldAt, inFlightAt, walkAt } from './clip-clock.js';
import { onTerm } from './terms.js';
import { headingAt, turnOf, walkerAt } from '../floor/floor-world.js';
import { chatAt } from '../floor/snack-act.js';
import { thoughtAt } from '../floor/trips.js';

/** Where a body's marks float: this share of its height above its feet (over the head, clear of a raised hand). */
const MARK_RISE = 1.08;
/** Where a walker's thought bubble floats: this share of its height above its feet. */
const THOUGHT_RISE = 1.45;
/**
 * Where a chatting walker's speech mark stands: its foot at this share of the creature's own crown. Two chatting walkers
 * stand a body apart, so a mark floated clear of the tallest creature is drawn over the partner behind it.
 */
const CHAT_RISE = 1.06;

/**
 * The bodies.
 *
 * @param {object} ctx
 * @param {Document} ctx.document
 * @param {object} ctx.creatures the group the bodies stand in
 * @param {function(): void} ctx.wake the frame loop's wake: a body built is drawn
 * @param {function(): object} ctx.art the art modules, once the page has them
 * @param {function(string[]): void} ctx.failed § 9 F14's report of an asset that could not be drawn
 * @param {function(): number} ctx.now the clock a body built between frames is placed at (`performance.now()`)
 * @param {object} ctx.marks the group the marks' label objects stand in (the marks layer's scene)
 * @param {function(): void} ctx.seated a sitter was fitted on its chair: its chair stands again (`chairs()`)
 */
export function floorBodies({ document, creatures, wake, art, failed, now: clock, marks, seated }) {
    let world = null;
    let paintedAt = 0;
    /**
     * key → `{ creature | null, spec, dead, mark, thought, chat, read, fit }` — `read` the clock's last answer, for `inspect()`;
     * `fit` a sitter's seat on its chair (`seatFit()`), or `null`
     */
    const bodies = new Map();
    /** intern key → its A24 fade in flight this paint (the world's desk rows) */
    let fades = new Map();
    /** the bodies standing still at the last paint — each its foot and height, what the ground shade lies under */
    let still = [];
    /** the walkers at the last paint — each its key and height, the bodies whose shade follows them */
    let walking = [];

    // A walker away from its desk stands as tall as the floor's seated bodies of its kind (the scene draws all alike).
    const seatHeight = () => world.desks.find((d) => d.sitter !== null)?.sitter.h ?? 1.2;
    const internHeight = () => world.desks.flatMap((d) => d.interns)[0]?.h ?? 0.56;

    /**
     * What the world draws a body for: each sitter, each intern, each walker — its key, body and where it stands. `key` and
     * `species` are what the 2-D painter hands the character tree for the same body: a seat's key and its delivered
     * `character.species`; an intern's key and its own delivered `subagents[].species` (card#13258). A sitter is its desk's
     * art and takes its `art_fade`; an intern is a fact (`FLOOR.md` § 7.4) and a walker is at no desk, so neither does.
     */
    const wantedBodies = () => {
        const out = new Map();

        for (const d of world.desks) {
            if (d.sitter !== null && d.sitter.pose !== 'empty-chair') {
                out.set(d.key, { key: d.key, species: d.sitter.species, chibi: false, h: d.sitter.h, at: d.sitter.at, turn: 0, pose: d.sitter.pose, held: d.sitter.animation ?? null, act: d.sitter.act, walker: null, desk: d.key, seat: d, lighting: d.lighting, art_fade: d.art_fade });
            }

            for (const n of d.interns) {
                out.set(n.key, { key: n.key, species: n.species, chibi: true, h: n.h, at: n.at, turn: n.turn, pose: 'present', held: n.animation ?? null, act: null, walker: null, laptop: n.laptop, desk: d.key, seat: null, lighting: d.lighting });
            }
        }

        for (const w of world.walkers) {
            const { key, species } = w.character;
            const seated = out.get(key);

            // A walker is its body away from its desk: drawn under the walk, never twice — and in full light, as the 2-D
            // floor draws a walker on the floor and not in its desk's group.
            out.set(key, { key, species, chibi: w.chibi, h: seated?.h ?? (w.chibi ? internHeight() : seatHeight()), at: null, pose: 'stand', held: null, act: null, walker: w, desk: null, seat: null, lighting: 'full' });
        }

        return out;
    };

    /**
     * A built sitter's fit on its chair (`floor3d/seat-fit.js`), measured when it first sits — a body built as a walker
     * included — and again only at a desk its fit no longer fits; whether it was fitted now.
     */
    const fit = (b) => {
        if (b.creature === null || b.spec.seat === null || (b.fit !== null && b.fit.fits(b.spec.seat))) {
            return false;
        }

        b.fit = seatFit(b.creature, art().characters, b.spec.seat);

        return true;
    };

    const standBodies = () => {
        const wanted = wantedBodies();

        for (const [key, b] of bodies) {
            const w = wanted.get(key);

            if (w === undefined || w.species !== b.spec.species || w.chibi !== b.spec.chibi) {
                b.creature?.dispose();
                b.creature && creatures.remove(b.creature.mesh);
                b.dead = true;
                unmark(b);
                bodies.delete(key);
            }
        }

        for (const [key, spec] of wanted) {
            if (!bodies.has(key)) {
                const b = { creature: null, spec, dead: false, mark: null, thought: null, chat: null, read: null, fit: null };

                bodies.set(key, b);

                // § 9 F14's asset ids, the 2-D painter's: an intern's sprite, or a seat's character.
                const asset = spec.chibi ? `intern:${key}` : `character:${key}`;
                const C = art().characters;

                // No delivered species — a seat's or an intern's — is F14's, as in 2-D: never the key's own body, which is what
                // the tree's `recipe()` draws for an absent species, and never the seat's.
                if (typeof spec.species !== 'string') {
                    failed([asset]);
                    continue;
                }

                createCreature(document, C, key, { species: spec.species, chibi: spec.chibi, pose: 'stand', height: spec.h })
                    .then((c) => {
                        if (b.dead) {
                            c.dispose();

                            return;
                        }

                        b.creature = c;
                        onTerm(c.mesh, 'characters');
                        creatures.add(c.mesh);
                        // a body built between paints stands its chair now; at a paint the floor stands it after the bodies
                        if (fit(b)) {
                            seated();
                        }

                        place(b, clock());
                        wake();
                    }, () => {
                        failed([asset]);
                    });
            }

            bodies.get(key).spec = spec;
            fit(bodies.get(key));
        }

        still = [...wanted.values()].filter((s) => s.at !== null).map((s) => ({ at: s.at, h: s.h }));
        walking = [...wanted.values()].filter((s) => s.walker !== null).map((s) => ({ key: s.key, h: s.h }));
    };

    /** A label over the scene in the marks layer: an element and its object. */
    const markOf = (className, hidden) => {
        const element = document.createElement('div');

        element.className = className;
        if (hidden) {
            element.setAttribute('aria-hidden', 'true');
        }

        const object = new CSS2DObject(element);

        marks.add(object);

        return { element, object, sig: null };
    };

    const drop = (m) => {
        if (m !== null) {
            marks.remove(m.object);
            m.element.remove();
        }

        return null;
    };

    const unmark = (b) => {
        b.mark = drop(b.mark);
        b.thought = drop(b.thought);
        b.chat = drop(b.chat);
    };

    /** The body's marks at the clock's answer: the z's or the marker over its head, lit as the pulse says, or none. */
    const markBody = (b, state) => {
        const m = state?.marks ?? null;

        if (m === null) {
            b.mark = drop(b.mark);

            return;
        }

        b.mark ??= markOf('floor3d-mark', true);
        b.mark.element.dataset.key = b.spec.key;
        // a page element reads no desk lighting: the marks fade with the sitter they stand over (§ 7.4)
        b.mark.element.style.opacity = b.spec.art_fade === 1 ? '' : String(b.spec.art_fade);

        const glyphs = m.kind === 'zs' ? ['z', 'z', 'Z'] : [m.kind];
        const sig = JSON.stringify([m.kind, m.levels]);

        if (sig !== b.mark.sig) {
            b.mark.sig = sig;
            b.mark.element.dataset.kind = m.kind === 'zs' ? 'zs' : 'marker';
            b.mark.element.replaceChildren(...glyphs.map((g, k) => {
                const glyph = document.createElement('span');

                glyph.className = 'floor3d-glyph';
                glyph.textContent = g;
                glyph.dataset.level = String(m.levels[k]);

                return glyph;
            }));
        }

        b.mark.object.position.set(b.spec.at.x, b.spec.at.y + b.spec.h * MARK_RISE, b.spec.at.z);
    };

    /** A walker's thought bubble `t` ms into its walk (A25, A26: `thoughtAt()` of its effect), over its head wherever it is. */
    const thinkBody = (b, p, t) => {
        const lines = thoughtAt(b.spec.walker.effect, t)?.lines ?? null;

        if (lines === null || p === null) {
            b.thought = drop(b.thought);

            return;
        }

        b.thought ??= markOf('floor3d-label floor3d-bubble floor3d-thought', false);

        const sig = JSON.stringify(lines.map((l) => l.text));

        if (sig !== b.thought.sig) {
            b.thought.sig = sig;
            b.thought.element.replaceChildren(...lines.map((l) => {
                const span = document.createElement('span');

                span.textContent = l.text;

                return span;
            }));
        }

        b.thought.object.position.set(p.x, p.y + b.spec.h * THOUGHT_RISE, p.z);
        b.thought.object.visible = b.creature?.mesh.visible ?? false;
    };

    /** A chatting walker's speech mark over its head at `p` while it speaks (`chatAt()`'s answer), or none. */
    const speakBody = (b, p, chat) => {
        if (chat?.speaking !== true || p === null) {
            b.chat = drop(b.chat);

            return;
        }

        if (b.chat === null) {
            b.chat = markOf('floor3d-chat', true);
            b.chat.object.center.set(0.5, 1);
            b.chat.element.dataset.key = b.spec.key;
            b.chat.element.dataset.kind = 'chat';
            b.chat.element.replaceChildren(...[0, 1, 2].map(() => document.createElement('span')));
        }

        const { top, size, tall } = b.creature.parts;

        b.chat.object.position.set(p.x, p.y + b.spec.h * ((top * size) / tall) * CHAT_RISE, p.z);
    };

    /**
     * An intern's laptop `since` the paint: an A24 fade in flight from its start opacity to its end, a step a frame, else
     * the stool's activity (`laptop`) — with the ms to its next step while it fades (`null` once it has ended).
     */
    const laptopAt = (s, since) => {
        const fx = fades.get(s.key);

        if (fx === undefined) {
            return { opacity: s.laptop ? 1 : 0, next: null };
        }

        const t = (fx.elapsed_ms ?? 0) + since;
        const f = Math.floor(t / fx.frame_interval_ms);

        if (!(fx.frames > 0) || f >= fx.frames) {
            return { opacity: fx.to, next: null };
        }

        return { opacity: fx.from + (fx.to - fx.from) * (f / fx.frames), next: fx.frame_interval_ms - (t % fx.frame_interval_ms) };
    };

    /** A walking intern's laptop at `t` ms into its walk: faded over the walk's `seat` leg, and not carried off it. */
    const walkerLaptop = (fx, t) => {
        const seat = fx.legs.find((l) => l.kind === 'seat');

        if (seat === undefined) {
            return 0;
        }

        const f = t / fx.frame_interval_ms;
        const { laptop_from: from, laptop_to: to } = seat;

        if (f < seat.start) {
            return from;
        }

        return f >= seat.start + seat.frames ? to : from + (to - from) * (Math.floor(f - seat.start) / seat.frames);
    };

    /**
     * One body at `now` (plan § 3.5's clock): a walker at its route's point, turned the way it walks or walked in
     * (`headingAt()`) or, while it chats, to its partner, stepping its walk on a walk leg and standing on every other; a
     * seated body at its place in its held form `since` the paint. Answers when it next needs a frame: `0` every display
     * frame (a walker in flight), a delay in ms (a held loop's or a laptop fade's next step), or `null` (still).
     */
    const place = (b, now) => {
        const c = b.creature;
        const s = b.spec;
        const characters = art().characters;
        const since = now - paintedAt;

        if (c === null) {
            return null;
        }

        c.light(s.lighting, s.art_fade);

        if (s.walker !== null) {
            const fx = s.walker.effect;
            const span = Math.max(...fx.legs.map((l) => l.start + l.frames)) * fx.frame_interval_ms;
            const { t, running } = inFlightAt(fx, span, since);
            const p = walkerAt(world.slab, s.walker, Math.min(t, span));
            const { pose, leg, item } = walkAt(characters, fx, t, running);
            const chat = running ? chatAt(fx, t) : null;

            c.mesh.visible = p !== null && p.shown;

            if (p !== null) {
                // An intern on its seat's step stands at the height the world lifts it to and faces its seat's front
                // (`walkerAt()`).
                c.mesh.position.set(p.x, p.y, p.z);

                if (p.step) {
                    c.mesh.rotation.y = s.walker.seat.turn;
                } else if (chat !== null) {
                    c.mesh.rotation.y = turnOf(chat.toward);
                } else {
                    c.mesh.rotation.y = headingAt(world.slab, s.walker, Math.min(t, span)) ?? c.mesh.rotation.y;
                }
            }

            c.pose(pose);
            c.blink(false);
            c.hold(item);

            if (s.chibi) {
                c.fade(walkerLaptop(fx, Math.min(t, span)));
            }

            b.mark = drop(b.mark);
            thinkBody(b, p, Math.min(t, span));
            speakBody(b, p, chat);
            b.read = { key: s.key, kind: 'walker', desk: s.desk, light: c.lit(), animation_id: fx.animation_id, t, where: p?.where ?? null, at: p === null ? null : { x: p.x, y: p.y, z: p.z }, shown: c.mesh.visible, pose, leg, item: c.holding(), frame: running ? Math.floor(t / fx.frame_interval_ms) : null, now };

            return running ? 0 : null;
        }

        const state = heldAt(characters, { key: s.key, pose: s.pose, held: s.held, act: s.act }, since);
        const laptop = s.chibi ? laptopAt(s, since) : null;

        c.mesh.visible = true;
        c.mesh.position.set(s.at.x, s.at.y, s.at.z);
        c.mesh.rotation.y = s.turn;
        // a sitter in its seated form, on its chair and asleep the way it leans (an intern is never seated)
        c.pose(b.fit === null ? state.pose : b.fit.pose(state.pose));
        c.blink(state.blink);
        // The same creature walked: a trip cut at the table (§ 6.6 item 5's cancel clauses) seats it with its item in hand.
        c.hold(null);

        if (laptop !== null) {
            c.fade(laptop.opacity);
        }

        markBody(b, state);
        b.thought = drop(b.thought);
        b.chat = drop(b.chat);
        b.read = { key: s.key, kind: 'held', desk: s.desk, light: c.lit(), animation_id: s.held?.animation_id ?? null, act: s.act, motion: s.held?.motion === true, t: state.frame === null ? null : since, pose: state.pose, blink: state.blink, frame: state.frame, marks: state.marks, seat: b.fit === null ? null : { lean: b.fit.sleep.lean, pitch: b.fit.sleep.pitch }, now };

        const waits = [state.next, laptop?.next ?? null].filter((n) => n !== null);

        return waits.length === 0 ? null : Math.min(...waits);
    };

    const built = () => [...bodies.values()].filter((b) => b.creature !== null);

    return {
        /** The bodies for a world painted at `at` (ms, `performance.now()`) — the instant every held loop steps from. */
        paint(worldIn, at) {
            world = worldIn;
            paintedAt = at;
            fades = new Map(world.effects.filter((e) => e.kind === 'desk' && e.effect.animation_id === 'A24').map((e) => [e.key, e.effect]));
            standBodies();
        },

        /** Each fitted sitter's chair, desk key → its placement from its desk's own chair (`placementsOf()`'s `chairs`). */
        chairs: () => new Map([...bodies.values()].filter((b) => b.fit !== null).map((b) => [b.spec.key, b.fit.chair])),

        /** The bodies standing still at the last paint (a walker is not one): `[{ at, h }]`. */
        still: () => still,

        /** The walkers at the last paint: `[{ key, h }]`. */
        walking: () => walking,

        /** Where the body under `key` stands as last placed — its foot, `{ x, y, z }` — or `null` while it is not drawn. */
        foot(key) {
            const c = bodies.get(key)?.creature ?? null;

            return c !== null && c.mesh.visible ? c.mesh.position : null;
        },

        /** Every body at `now`; when the next frame is needed — `0`, a delay in ms, or `null` (every body still). */
        place(now) {
            let next = null;

            for (const b of bodies.values()) {
                const n = place(b, now);

                next = n === null ? next : next === null ? n : Math.min(next, n);
            }

            return next;
        },

        /** The built bodies' figures — what the browser leg reads: the counts, each creature's textures, its face on the stage. */
        inspect(camera, surface) {
            const textures = [];

            for (const b of built()) {
                textures.push(...b.creature.textures().map((t) => ({ ...t, float: false })));
                if (b.creature.mesh.skeleton.boneTexture !== null) {
                    const image = b.creature.mesh.skeleton.boneTexture.image;

                    textures.push({ width: image.width, height: image.height, float: true });
                }
            }

            return {
                textures,
                // the clock's last answer for every built body: its time, its pose and its loop frame (the clip row's read)
                clock: built().map((b) => b.read).filter((r) => r !== null),
                meshes: new Set(built().map((b) => b.creature.mesh)),
                bodies: built().length,
                seats: built().filter((b) => !b.spec.chibi).length,
                interns: built().filter((b) => b.spec.chibi).length,
                // each built body's turn about `y`, seated or walking — the facing row's read
                turns: built().map((b) => ({ key: b.spec.key, chibi: b.spec.chibi, walker: b.spec.walker !== null, turn: b.creature.mesh.rotation.y })),
                // where each built body's face patch is on the stage, CSS px — the face leg's pixel read
                faces: built().filter((b) => b.creature.mesh.visible).map((b) => {
                    const p = b.creature.mesh.localToWorld(new Vector3(...b.creature.parts.face.at)).project(camera);

                    return { key: b.spec.key, x: ((p.x + 1) / 2) * surface.width, y: ((1 - p.y) / 2) * surface.height, h: b.spec.h };
                }),
            };
        },
    };
}
