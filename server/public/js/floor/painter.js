/**
 * THE PAINTER — `docs/design/FLOOR.md` Appendix B row 14's DOM half: it turns `floor/scene.js`'s
 * scene into one SVG drawing surface and reports back which assets failed to load.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ THIS FILE DECIDES NOTHING. Where every tile, desk element, bubble, line and § 6.2 form lands is
 * the scene's, read headlessly by AT-D3-19 and AT-D3-20; there is no browser on the build host, so
 * nothing here has been laid out or rasterised by a check. What IS checked is that the element it
 * addresses exists on the floor view (`FloorPageWiringTest`), that the asset route serves the
 * two modules it imports (`TheArtRouteServesOnlyWhatTheGatesJudgedTest`, which reads the specifiers
 * below out of this file), and — over a fake DOM — the nodes it writes: each desk's at its layout
 * element (`TheNewDeskKeepsEveryLeafTest`, `painter-probe.mjs`), and each tile as itself, in order,
 * identical neighbours as one primitive (`TheFloorsTilesDrawWithoutSeamsTest`, `tile-seams-probe.mjs`).
 * A rule found here that is not in the scene is in the wrong file.
 *
 * ⛔ ONE SPACE: SVG (§ 13 row 15 leaves the surface to the builder). Tiles, desks, nameplates,
 * bubbles and the coordination birds are drawn into one `<svg>` whose `viewBox` is the camera's view
 * (`wire/camera.js`, Appendix B row 15) over the scene's space, so the camera scales them together — the lesson `docs/design/floor-preview/README.md`
 * records of a bubble no gate measured. SVG is resolution-independent, which is § 4.5's property;
 * the bridge tileset's raster tiles resample, and that is their residue (§ 10.3), not the layer's. The
 * characters do not: each frame is a standalone SVG document behind an `<image>` (§ 10.2, card#11046),
 * which the browser draws as vector at every zoom — measured, not assumed (§ 10.2).
 *
 * ⛔ THE TWO ART MODULES ARE IMPORTED BY THE ASSET ROUTE's ABSOLUTE URLS, DYNAMICALLY. A relative
 * specifier from `server/public/js/` to `resources/` resolves on disk and 404s in a browser (row 14's
 * ⚠), and a STATIC import that failed would take the whole floor page down with it — the text desk
 * list included — which is the empty office § 9 exists against. A failed import is reported as the
 * failed asset it is (§ 9 F14) and the page keeps every fact.
 *
 * ⛔ THE ELEVATOR IS A CONTROL (§ 4.5, card#11795): a `role="button"` group over its surround, wired as a
 * desk is — a click, Enter and Space each call the page's `ride` once — and `aria-disabled` while a ride is in
 * flight. Its leaves are the RIDE's while the scene carries `scene.ride` (`rideLeaves()`), each phase's door
 * motion delayed past its fade and placed at the phase's elapsed time so a re-paint neither restarts nor
 * reorders it; with no ride they are the walks' (`leafAnimation()`), as before. The cab's interior is
 * `paintCab()`'s (`floor/cab-paint.js` since card#12113, which both pages draw the cab with), into the cab dialog's own element: the room in depth `drawCabInterior()` draws (card#12051), and on
 * its back wall the door in the house theme's elevator palette, a plain dial, the view of the stop the doors open on
 * seen through it — the ride's `beyond`: the stop's own floor (`drawFloorView()`, card#12987) or the lobby (`drawLobbyView()`,
 * card#12113) — the two leaves in the building's door colours, and no text — the cab's words are
 * the page's (`floor/cab-panel.js`); beside the door, a decorative call plate that names, lights and does nothing
 * (card#12071). The band's leaves open onto the same room, seen from the landing, drawn behind them (card#12052).
 *
 * ⛔ THE ONE TIMER HERE IS A HELD LOOP's OWN FRAMES, at the interval the scene carries (§ 6.3's
 * second bullet: "except a state-held loop's own frames at the fixed rate"), and it runs only for a
 * character whose held render the animation set drew WITH motion, or while a walker is in flight — A1's or
 * A2's, an intern's A10 (card#12450) or a snack trip's A25 (card#12749) — its stride and its place among the
 * desks, its row's own bounded frames (card#12194).
 * Decorative motion is the stylesheet's, at the cycle the scene states.
 */

import { BUBBLE_PAD, FONT, FONT_NAME, FONT_SCREEN, FRAME_UNITS_PER_PX, STOOL_GLYPH, TYPE_ROLES, walkerCharacter } from './desk-layout.js';
import { SKY_PAINT } from './floor-layout.js';
import { SUNLIGHT, skyMarks } from './window-light.js';
import { ELEVATOR_DOOR, leafLevel, thoughtAt } from './scene.js';
import { snackAct } from './snack-act.js';
import { cabSpan, cabStep, floorStackOrder, pointAt } from './route.js';
import { BIRD_LIFT, HOP_SCALE, arcPath, birdShapes, birdhouseShapes, envelopeShapes, legShapes, ringShapes, standingLegShapes, stillNotes } from './bird.js';
import { burstAttrs, burstShapes } from './burst.js';
import { RENDER_STATES } from '../lobby/render-state.js';
import { CAB_STYLE, ELEVATOR_NAME, LANDING, LEAF_OPEN, THEME_REGISTRY, cabTheme, clippedTo, drawCabInterior, node, onPress, paintCab, rideLeaves, shapes, svgUri, themeModule } from './cab-paint.js';
import { keyOf } from '../wire/seat-key.js';
import { LIGHTING } from '../desk/desk-poses.js';

// The cab's drawing is `cab-paint.js`'s (both pages draw it); its names stay readable from here.
export { CAB, CAB_STYLE, LANDING, LOBBY_VIEW, OFFICE, THEME_REGISTRY, cabLeaves, cabTheme, drawCabInterior, drawFloorView, drawLobbyView, drawOfficeView, paintCab, rideLeaves, svgUri, themeInputs, themeModule } from './cab-paint.js';

/** The character tree's entry — `resources/characters/index.js`, by the asset route. */
export const CHARACTER_TREE = '/art/characters/index.js';

/** The desk props' drawings — `resources/floor/acts.js`, by the asset route. */
export const DESK_PROPS = '/art/floor/acts.js';

/** § 10.4's art contract: a desk's art is drawn in proportion, centred, on its rect's floor line. */
const MEET = 'xMidYMax meet';

/** A text's type role when its element names none — `fit()`'s own default (`desk-layout.js`). */
const FACT = 'fact';

/**
 * § 7.3's `lighting-*` classes on a desk's group, one a treatment that changes the desk, written from the table the 3-D
 * floor draws its desks from too (`desk/desk-poses.js`'s `LIGHTING`).
 */
function lightingClasses() {
    return Object.entries(LIGHTING).filter(([, t]) => t.fade !== 1 || t.saturation !== 1)
        .map(([name, { fade, saturation }]) => {
            const rules = [fade === 1 ? null : `opacity:${fade}`, saturation === 1 ? null : `filter:saturate(${saturation})`];

            return `.lighting-${name}{${rules.filter((r) => r !== null).join(';')}}`;
        }).join('');
}

/**
 * The drawing's own stylesheet — which palette token each class paints with, and the § 6.2 forms'
 * keyframes, placed inside the SVG so the drawing carries it wherever the camera takes it. ⛔ NO COLOUR
 * IS WRITTEN HERE: every one is a `var(--…)` token whose value is `public/css/mezzanine.css`'s `:root`,
 * the palette's one home (card#11045; `ThePageChromeIsOneLinkedStylesheetTest` reds on a token that
 * sheet does not declare, and on a hex colour here). Presentation only: every duration, reach and
 * step count is the scene's, set per element; nothing here decides WHETHER anything moves.
 */
export const STYLE = `
text{font:${FONT};fill:var(--scene-ink)}text.role-name{font:${FONT_NAME}}text.role-screen{font:${FONT_SCREEN}}
.wall{fill:url(#house-wall)}.wall-top{stop-color:var(--house-wall)}.wall-bottom{stop-color:var(--house-wall-2)}
.slab{fill:var(--house-trim)}
.window{fill:var(--scene-glass)}
.portal-hole{fill:var(--scene-glass)}
${Object.keys(SKY_PAINT).map((phase) => `.sky-${phase}{fill:url(#sky-${phase})}`).join('')}
.plane{fill:var(--scene-floor)}
.clock-face{fill:var(--scene-clock-face);stroke:var(--scene-trim);stroke-width:3}.clock.unset .clock-face{stroke-dasharray:6 4}
.clock.cased .clock-face{fill:none;stroke:none}.clock.cased.unset .clock-face{stroke:var(--scene-trim)}
.hand{stroke:var(--scene-ink);stroke-linecap:round}.hand.hour{stroke-width:4}.hand.minute{stroke-width:2}
.monitor{fill:var(--scene-monitor)}.monitor.lit-on{fill:var(--scene-monitor-on)}
.t-monitor-text.lit-on{fill:var(--state-ink)}
.placeholder{fill:var(--scene-placeholder);stroke:var(--scene-placeholder-edge);stroke-dasharray:4 3}
.stool{fill:var(--scene-stool)}.stool.untitled{fill:none;stroke:var(--scene-stool);stroke-dasharray:3 2}
.intern-edge{fill:none;stroke:var(--scene-stool);stroke-width:1.5;stroke-dasharray:3 2}
.badge{fill:var(--scene-badge);stroke:var(--scene-badge-edge)}
${RENDER_STATES.map((state) => `.chip.state-${state}{fill:var(--state-${state});stroke:var(--state-${state})}`).join('')}
.chip.unconfirmed{fill:var(--scene-paper);stroke-width:1.5;stroke-dasharray:3 2}.chip.unrecognised{fill:var(--scene-paper);stroke:var(--scene-unrecognised);stroke-width:1.5;stroke-dasharray:3 2}
.t-chip{fill:var(--state-ink)}.t-chip.unconfirmed{fill:var(--state-ink-unconfirmed)}.t-chip.unrecognised{fill:var(--scene-unrecognised)}
.flag{fill:var(--scene-flag);stroke:var(--scene-flag-edge)}.t-flag{fill:var(--scene-flag-ink)}
.plate{fill:var(--scene-plate);stroke:var(--scene-plate-edge)}
.facts-plate{fill:var(--scene-plate);stroke:var(--scene-plate-edge);stroke-opacity:.35}
.gauge-track{fill:var(--scene-gauge-track)}.gauge-fill{fill:var(--scene-gauge-fill)}
.bubble{fill:var(--scene-paper);stroke:var(--scene-trim)}.snack-thought-text{font-style:italic}
.restroom-leaf{transform-box:fill-box;transform-origin:left center}.restroom-leaf rect{fill:var(--door);stroke:var(--door-edge);stroke-width:1.5}.restroom-leaf circle{fill:var(--lamp-dim)}
${[0, 1, 2, 3, 4].map((n) => `@keyframes restroom-leaf-${n}{from{transform:scaleX(${1 - (n / 4) * (1 - LEAF_OPEN)})}to{transform:scaleX(${1 - (n / 4) * (1 - LEAF_OPEN)})}}`).join('')}
.restroom-bar{transform-origin:center top}
${[0, 1, 2, 3, 4].map((n) => `@keyframes restroom-bar-${n}{from{transform:scaleY(${1 - (n / 4) * (1 - LEAF_OPEN)})}to{transform:scaleY(${1 - (n / 4) * (1 - LEAF_OPEN)})}}`).join('')}
${[0, 1, 2, 3].map((n) => `@keyframes restroom-fade-${n}{from{opacity:${n / 4}}to{opacity:${n / 4}}}`).join('')}
.restroom-vacant rect{fill:var(--restroom-vacant)}.restroom-occupied rect{fill:var(--restroom-occupied)}.restroom-field-mark{fill:none;stroke:var(--scene-paper);stroke-width:1.6}
.restroom-occupied{opacity:0;animation-fill-mode:none}.restroom-vacant{animation-fill-mode:none}
@keyframes restroom-hide{from{opacity:0}to{opacity:0}}.bubble-trail{fill:var(--scene-paper);stroke:var(--scene-trim)}.bubble-under{fill:var(--scene-bubble-under)}
${lightingClasses()}
.strip-header{font-weight:bold}
.decor{fill:var(--lamp);opacity:.25}.decor-moving{animation:decor ease-in-out infinite alternate}
@keyframes decor{from{opacity:.12}to{opacity:.34}}
@keyframes ring-reach{from{transform:scale(0)}to{transform:scale(1)}}
@keyframes ring-fade{from{transform:scale(1);opacity:1}to{transform:scale(1);opacity:0}}
.fx-walker,.fx-walker-step{offset-rotate:0deg;animation-name:glide;animation-timing-function:linear;animation-fill-mode:both}.fx-walker-leg{opacity:0}.fx-walker-shown{opacity:0;pointer-events:none;animation-name:walker-shown;animation-fill-mode:none}
@keyframes glide{from{offset-distance:0%}to{offset-distance:100%}}
@keyframes walker-shown{from{opacity:1}to{opacity:1}}
.fx-laptop{animation-name:laptop;animation-fill-mode:both}
.snack-prop{opacity:0;animation-name:walker-shown;animation-fill-mode:none}.snack-prop-act{animation-fill-mode:none}
.snack-cup{fill:var(--scene-snack-cup);stroke:var(--scene-trim)}.snack-coffee-top{fill:var(--scene-snack-coffee)}.snack-cup-handle{fill:none;stroke:var(--scene-trim);stroke-width:1.2}
.snack-gaze,.snack-chat{opacity:0}.snack-chat-dot{fill:var(--scene-ink)}
.snack-dough{fill:var(--scene-snack-dough);stroke:var(--scene-trim);fill-rule:evenodd}.snack-icing{fill:var(--scene-snack-icing);fill-rule:evenodd}
@keyframes snack-lift{from{transform:translate(var(--snack-lift-x),var(--snack-lift-y))}to{transform:translate(var(--snack-lift-x),var(--snack-lift-y))}}
@keyframes snack-sip{from{transform:translate(var(--snack-mouth-x),var(--snack-mouth-y)) rotate(-25deg)}to{transform:translate(var(--snack-mouth-x),var(--snack-mouth-y)) rotate(-25deg)}}
@keyframes snack-bite{from{transform:translate(calc(var(--snack-mouth-x) - 2px),var(--snack-mouth-y))}to{transform:translate(calc(var(--snack-mouth-x) - 2px),var(--snack-mouth-y))}}
@keyframes laptop{from{opacity:var(--laptop-from)}to{opacity:var(--laptop-to)}}
${CAB_STYLE}
.fx-bird{offset-rotate:0deg;opacity:0;animation-name:fly;animation-timing-function:linear}
@keyframes fly{from{offset-distance:0%;opacity:1}to{offset-distance:100%;opacity:1}}
.wing-up{animation:flap-up steps(1) infinite}.wing-down{animation:flap-down steps(1) infinite}
@keyframes flap-up{0%{opacity:1}50%{opacity:0}}@keyframes flap-down{0%{opacity:0}50%{opacity:1}}
.fx-perched{opacity:0;animation-name:perched;animation-timing-function:linear}
@keyframes perched{from{opacity:1}to{opacity:1}}
.fx-hop{offset-rotate:0deg;opacity:0;animation-name:hop;animation-timing-function:ease-in-out}.fx-hop.hop-out{animation-direction:reverse}
@keyframes hop{from{offset-distance:0%;opacity:1;transform:scale(1)}70%{opacity:1}to{offset-distance:100%;opacity:0;transform:scale(${HOP_SCALE})}}
.fx-rest{opacity:0;animation-name:rest;animation-fill-mode:forwards}
@keyframes rest{from{opacity:1}88%{opacity:1}89%{opacity:.5}99%{opacity:.5}to{opacity:0}}
.fx-perch{animation-name:perch;animation-fill-mode:forwards}
@keyframes perch{from{opacity:1}99%{opacity:1}to{opacity:0}}
.fx-notes{transform-box:fill-box;transform-origin:center;transform:scale(0)}
`;

/**
 * The art modules, each or `null` with the failed asset id beside it: the character tree, the desk props, the theme registry —
 * and every theme the registry names (FLOOR.md § 10.6 item 1), each under its own asset id `theme:<name>`, so a
 * theme whose import is rejected is § 9 F14's for the floors drawn in it (item 8). ⛔ ONLY ART THE FLOOR CAN BE
 * DRAWN WITHOUT IS LOADED HERE: the furniture box, which every rect is laid out in, comes with the page
 * (`floor-page.js`).
 *
 * @returns {Promise<{characters: object|null, props: object|null, registry: object|null, themes: Object<string, object|null>,
 *          failed: list<string>}>}
 */
export async function loadArt() {
    const failed = [];
    const load = async (specifier, asset = specifier) => {
        try {
            return await import(specifier);
        } catch {
            failed.push(asset);

            return null;
        }
    };

    const [characters, props, registry] = await Promise.all([load(CHARACTER_TREE), load(DESK_PROPS), load(THEME_REGISTRY)]);
    const names = registry === null ? [] : [...registry.THEMES];
    const modules = await Promise.all(names.map((name) => load(themeModule(name), `theme:${name}`)));

    return { characters, props, registry, themes: Object.fromEntries(names.map((name, i) => [name, modules[i]])), failed };
}

/**
 * The page's own text measurer — § 5.1 rule 4's measured box — answering in the TYPE ROLE it is asked
 * for (`desk-layout.js`'s `TYPE_ROLES`: the fact role, and the nameplate's name role, Q2), one canvas
 * font per role. A role the table does not declare is refused: a width measured in a guessed font is
 * the guess rule 4 forbids.
 */
export function measurer() {
    const contexts = new Map(Object.entries(TYPE_ROLES).map(([role, type]) => {
        const context = document.createElement('canvas').getContext('2d');

        context.font = type.font;

        return [role, { context, line: type.line }];
    }));

    return (text, role) => {
        const type = contexts.get(role);

        if (type === undefined) {
            throw new TypeError(`the measurer has no type role ${JSON.stringify(role)} — TYPE_ROLES declares ${[...contexts.keys()].join(', ')}`);
        }

        return { w: type.context.measureText(String(text)).width, h: type.line };
    };
}

/** The break rows drawn as a walker: A25's snack trip (card#12749) and A26's restroom visit (card#12786). */
const BREAKS = Object.freeze(['A25', 'A26']);

/**
 * The § 6.2 rows drawn as a walker (card#9566, card#12194) — and a seat's snack trip, A25's drawing (card#12749), which
 * is a walk out, a stand and a walk home on the same primitive, and its restroom visit, A26's (card#12786).
 */
const isWalk = (fx) => fx.animation_id === 'A1' || fx.animation_id === 'A2' || (BREAKS.includes(fx.animation_id) && typeof fx.intern_key !== 'string');

/**
 * An intern's A10 walk (card#12450), and an intern's snack trip (card#12749) or restroom visit (card#12786): drawn as a
 * walker too, keyed by its intern key.
 */
const isInternWalk = (fx) => (fx.animation_id === 'A10' || BREAKS.includes(fx.animation_id)) && typeof fx.intern_key === 'string';

/**
 * One continuous motion's identity across paints (card#12345, card#12194). A bird flight: its row, its post, its leg
 * and its two ends — what `scene.js`'s `travel()` drew it from, so two flights of one post (one per destination) stay
 * apart. A walk: its row, its seat and its causing row — one walk per seat per row, so a later walk of the same seat
 * never inherits a cancelled one's origin.
 */
function effectKey(fx) {
    // card#12749: one trip per walker per break (card#12785: a break is its start second), and its walk home a motion of
    // its own.
    if (BREAKS.includes(fx.animation_id)) {
        return `${fx.animation_id} ${fx.walker_key} ${fx.start_s} ${fx.leg_kind}`;
    }

    if (isInternWalk(fx)) {
        return `A10 ${fx.intern_key} ${fx.cause} ${fx.leg_kind}`;
    }

    if (isWalk(fx)) {
        return `${fx.animation_id} ${keyOf(fx)} ${fx.cause}`;
    }

    if (fx.animation_id === 'A27') {
        return `A27 ${keyOf(fx)} ${fx.cause}`;
    }

    return `${fx.animation_id} ${fx.install_id} ${fx.cause} ${fx.leg ?? ''} ${fx.from.x},${fx.from.y}>${fx.to.x},${fx.to.y}`;
}

/**
 * The painter, over the floor view's own drawing element, `#floor-drawing`, which `FloorPageWiringTest` holds
 * to the view in both directions.
 *
 * @param {{characters: object|null, props: object|null, themes: Object<string, object|null>,
 *          failed: function(list<string>): void, select: function(string, string): void, ride: function(): void,
 *          house: string|null, clock: {now: function(): number}}} options `themes` the theme modules `loadArt()` held, by name;
 *          `ride` the elevator's press (§ 4.5); `house` the house theme's name, whose elevator palette the cab is drawn
 *          in; `clock` the page's clock, the one a bird's or a walker's `started_at` was read from (`pinEffects()`)
 */
export function createPainter({ characters, props = null, themes = {}, failed, select, ride = () => {}, house = null, clock = { now: () => Date.now() } }) {
    const host = document.getElementById('floor-drawing');

    if (host === null) {
        throw new Error('the painter has no #floor-drawing to paint into');
    }

    const reported = new Set();
    const report = (id) => {
        if (id !== null && !reported.has(id)) {
            reported.add(id);
            failed([id]);
        }
    };
    // THE ONE CACHE OF CHARACTER ART: asset and drawing → its frame URIs, made once each. The character tree
    // holds none (it is pure, `resources/characters/index.js`), so this Map is the whole of what a page
    // keeps. An intern's key is minted per dispatch, so an intern this paint draws neither at its desk nor walking is
    // dropped from it (`evictInterns()`) — that is what bounds the INTERNS' entries. A seat's entries are kept, as the
    // pixel tree's cache kept them: those are bounded by the distinct seats a page has drawn, each in at most
    // its walk and the drawings the tree has for poses (`poseFrames()`), not dropped.
    const frames = new Map();
    // The interns whose frames are held, and those this paint drew — recorded by `characterFrames()`, which makes
    // every frame held, so the eviction knows of each drawing of an intern, seated or walking.
    const interns = new Set();
    let drawnInterns = new Set();
    // The characters a held loop or a walk steps this paint, each `[el, uris, loopFrom, offset, window]`: its frames,
    // where its held loop starts in them (`loopFrom`, § 10.4 item 4), the offset into that loop it steps from (the
    // seat's own for a held loop, 0 for a walk), and for a walker the window it strides in — `{ entry, from_ms, to_ms }`,
    // its walk leg's span in effect time against its pinned origin; a held loop has none and steps every tick — never a
    // copy of the URIs on the element: a frame is kilobytes, and a tick would parse every one of them.
    let stepping = [];
    // Each desk's act slot (§ 6.9) as this paint drew it, by the desk's key: what `swapProps()` draws another prop into.
    let actSlots = new Map();

    // card#12451: each intern's A24 laptop fade in flight this paint, by intern key — the stool the desk draws reads it.
    let laptopFades = new Map();
    let loop = null;
    let svg = null;
    // card#12345, card#12194: where on the document timeline each continuous motion in flight began — a bird's flight,
    // a walker's glide — keyed by the effect (`effectKey()`), so every rebuild of the drawing draws it from ONE origin
    // (`pinEffects()`). Bounded by the effects in flight: an effect this paint does not draw is dropped.
    let origins = new Map();
    // The continuous motions this paint drew, each `{ key, started_at, elapsed_ms, nodes, began }`: its start on the
    // page's clock, elapsed ms at this paint, its animated nodes, and its origin on the document timeline.
    let pinned = [];
    // This paint's origins as they are recorded, so two effects of one key in one paint share one.
    let starts = new Map();
    // card#12457: each animation `pin()` has pinned, by its delay as the node's style wrote it — `pin()` moves part of
    // the start into the delay, so a second pin of the same animation must move the authored delay, not the moved one.
    // Weak: an animation is dropped with its node.
    const authored = new WeakMap();
    // THE ONE CACHE OF THEME DOCUMENTS (FLOOR.md § 10.6 item 2): a document's URI, KEYED ON ITS INPUTS — the
    // theme, the function and every input — and never on its asset id, because a map re-save changes a
    // plane's grid, slots and runs under the same asset id, and a cache keyed on the id would draw the old
    // room. An entry this paint did not draw is dropped after it, so the cache holds one floor's documents.
    const documents = new Map();
    let drawnDocuments = new Set();

    /**
     * Theme documents as image URIs, made ALL OR NONE (§ 10.6 item 8): every document of one failure unit —
     * a desk's furniture set, the band — is generated before any is drawn, so one throw yields that unit's
     * fallback and never a half-drawn set; the unit is reported under `asset`. A theme module the page does
     * not hold is that unit's failure too.
     *
     * @param {string} asset the unit's asset id
     * @param {string} theme the theme's name
     * @param {list<{fn: string, input: object}>} docs
     * @returns {list<string>|null} the URIs, in order, or `null` when the unit failed
     */
    const themeUris = (asset, theme, docs) => {
        const module = themes[theme] ?? null;
        const keys = docs.map((d) => JSON.stringify([theme, d.fn, d.input]));

        try {
            const uris = keys.map((key, i) => {
                if (!documents.has(key)) {
                    if (module === null || typeof module[docs[i].fn] !== 'function') {
                        throw new Error(`the theme ${theme} draws no ${docs[i].fn}`);
                    }

                    documents.set(key, svgUri(module[docs[i].fn](docs[i].input)));
                }

                return documents.get(key);
            });

            for (const key of keys) {
                drawnDocuments.add(key);
            }

            return uris;
        } catch {
            report(asset);

            return null;
        }
    };

    /**
     * A character's frames as image URIs with where its held loop starts in them, `{ uris, loopFrom }`, made once per
     * asset and drawing: a desk's frames for its pose — the tree's `poseFrames()`, `uris[0]` the pose's static form and
     * `uris[loopFrom ..]` its held loop (§ 10.4's frame contract: the sleeper's for `asleep` and the marker's pulse for a
     * pose with a marker, each its still ahead of the loop, the walk's for every other pose) — a walker's walk frames
     * (`at` null, `loopFrom` 0), or an intern's — `intern` `'laptop'`, its `internFrames()`: its laptop still, then its
     * typing sway from `loopFrom` 1; `intern` `'chibi'` (card#12451), its `chibiFrame()` alone, an idle intern's drawing
     * with no laptop, still — the tree handed the intern key (`internKey()`) in the seat's place. `loopFrom`
     * is kept beside the URIs because a property on the list `.map()` returns is lost. The cache key is the asset with
     * the drawing it holds, so a desk asleep and its walker never share frames. A tree that failed to load, or a
     * generator that throws for this key, is § 9 F14 for this asset and never a throw out of the paint.
     *
     * ⛔ `species` IS THE BODY, AND IT IS IN THE CACHE KEY (card#12443). For a seat it is the seat object's delivered
     * `character.species`, for an intern its own delivered `subagents[].species` (card#13258), each handed to the tree's
     * forced-species path. A frame cached under the asset alone would keep a desk in its old body after a snapshot
     * moved it. A species that is not a string — a seat object with no `character`, an intern the wire delivers no
     * species for — or one the tree does not hold (a throw) is § 9 F14 for this asset: the placeholder, and never the
     * key's own body or its seat's.
     *
     * @param {{pose: string, glyph?: string, desk_top: number, clear?: object[]}|null} at a desk's pose, its § 7.1 glyph,
     *        its desk's top edge and the clear rects a sleeper's z's and a marker keep out of (`characterOverdraw()`), or
     *        `null`
     * @param {'chibi'|'laptop'|null} intern an intern's frames, on its feet or at its laptop; `null` for a seat's
     * @param {number|null} gaze a standing walker's eyes turned that way (the tree's `gazeToward()`), or `null`
     * @returns {{uris: string[], loopFrom: number}|null}
     */
    const characterFrames = (seatId, asset, species, at = null, intern = null, gaze = null) => {
        if (characters === null || typeof species !== 'string') {
            report(asset);

            return null;
        }

        // `at.clear` is not in the key: a sleeper's and a marker's clear rects are `characterOverdraw()`'s of the one
        // furniture box and the character's size, the same for every desk, so the pose, its glyph and the desk's top edge
        // already name the drawing.
        // A layout whose clear rects differ by desk must add them here.
        const drawing = `${intern === 'chibi' ? `${asset}~chibi` : intern !== null ? asset : at === null ? `${asset}#walk` : `${asset}#${at.pose}/${at.glyph ?? ''}@${at.desk_top}`}~${species}`;
        const key = gaze === null ? drawing : `${drawing}~gaze${gaze}`;

        if (intern !== null) {
            interns.add(asset);
            drawnInterns.add(asset);
        }

        if (!frames.has(key)) {
            try {
                // § 10.4's frame contract item 3 (card#12448): an intern's frames are the tree's `internFrames()` — the
                // still with its laptop, then the typing sway's loop — in `poseFrames()`'s shape.
                const drawn = gaze !== null ? { frames: [characters.gazeFrame(seatId, species, gaze, intern === 'chibi')], loopFrom: 0 }
                    : intern === 'chibi' ? { frames: [characters.chibiFrame(seatId, species)], loopFrom: 0 }
                    : intern !== null ? characters.internFrames(seatId, species)
                    : at === null ? { frames: characters.walkFrames(seatId, species), loopFrom: 0 }
                        : characters.poseFrames(seatId, { pose: at.pose, glyph: at.glyph ?? null, deskTop: at.desk_top, clear: at.clear, species });

                frames.set(key, { uris: drawn.frames.map(svgUri), loopFrom: drawn.loopFrom });
            } catch {
                report(asset);

                return null;
            }
        }

        return frames.get(key);
    };

    // A desk prop's frames as image URIs, by its name, made once each: `props` is a fixed table, so this is bounded by it.
    const propFrames = new Map();

    /** A desk prop's frames, the still first, all of them its loop — or `null`, reported, when no drawing of it was loaded. */
    const propArt = (e) => {
        if (!propFrames.has(e.prop)) {
            const drawing = props?.ACT_PROPS[e.prop] ?? null;

            if (drawing === null) {
                report(e.asset);

                return null;
            }

            propFrames.set(e.prop, { uris: drawing.frames.map((_, i) => svgUri(props.propDocument(drawing, i))), loopFrom: 0 });
        }

        return propFrames.get(e.prop);
    };

    /** A desk prop drawn into `g`, moving only beside a character this paint drew (`sat`): its image, or `null` for no drawing. */
    const standProp = (g, e, sat, seatId) => {
        const drawn = propArt(e);

        return drawn === null ? null : heldArt(g, drawn, { ...e, overdraw: e, animation: sat ? e.animation : null }, 'prop', seatId);
    };

    /** A desk's act slot, drawn empty for an act with no prop. */
    const drawAct = (slot, e) => {
        slot.image = e.prop === null ? null : standProp(slot.node, e, slot.sat, slot.seat_id);
    };

    /**
     * Another prop in the act slot of desks the last paint drew (§ 6.9): the one that stood there leaves the loop with its
     * image, and the new one joins the loop already running. Nothing else in the drawing is touched — a paint would build
     * all of it again and start the loop over.
     */
    function swapProps(changes) {
        for (const { key, element } of changes) {
            const slot = actSlots.get(key);

            stepping = stepping.filter(([el]) => el !== slot.image);
            slot.node.replaceChildren();
            drawAct(slot, element);
        }
    }

    /** The frames of every intern this paint did not draw, dropped — after its desks and its walkers are painted. */
    const evictInterns = () => {
        for (const asset of interns) {
            if (!drawnInterns.has(asset)) {
                interns.delete(asset);

                // An intern's frames are held under its asset and its body (`characterFrames()`).
                for (const key of [...frames.keys()].filter((k) => k.startsWith(`${asset}~`))) {
                    frames.delete(key);
                }
            }
        }
    };

    /** An image in its rect. Tiles stretch to their cell (`none`); the desk's art is `art()`'s. */
    const image = (parent, href, x, y, w, h, asset, extra = {}) => {
        const el = node('image', { href, x, y, width: w, height: h, preserveAspectRatio: 'none', ...extra }, parent);

        el.addEventListener('error', () => report(asset ?? href), { once: true });

        return el;
    };

    /**
     * card#12451: the laptop's fade (§ 12's *Laptop fade*), on the image that carries it — from `from` to `to` over
     * `frames` loop frames, stepped at the loop rate, `elapsed` ms in; outside its span it holds its ends.
     */
    const laptopOver = (el, from, to, frameCount, interval, elapsed) => {
        el.setAttribute('style', `animation-duration:${(frameCount * interval) / 1000}s;`
            + `animation-timing-function:steps(${frameCount});animation-delay:${-elapsed / 1000}s`);
        // The fade's two ends are the element's own custom properties, which the `laptop` keyframes read.
        el.style.setProperty('--laptop-from', String(from));
        el.style.setProperty('--laptop-to', String(to));

        return el;
    };

    /**
     * One HELD drawing — a desk's character, an intern (§ 6.2 A23, card#12448), or a prop on the desk — from its frames and its
     * element's `animation`, `overdraw` and `asset`. § 6.2's per-seat loop phase (card#12187): a held render that MOVES
     * starts at its own offset into its LOOP — `uris[loopFrom ..]`, whose length is the loop's, never the list's — the
     * tree's `loopOffset()` over `key`, the seat's or the intern key, so two characters in one state never
     * step in lockstep, and is pushed to step; one that does not move is `uris[0]`, the still, the canonical
     * reduced-motion form, whatever its offset. § 10.4's frame contract (card#12187, card#12259): the art viewport is
     * the element's overdraw, past its rect — never the rect itself.
     */
    const heldArt = (g, drawn, e, cls, key) => {
        const { uris, loopFrom } = drawn;
        const moves = e.animation?.motion === true && e.animation.frame_interval_ms !== null;
        const offset = moves ? characters.loopOffset(key, uris.length - loopFrom) : 0;
        const el = art(g, moves ? uris[loopFrom + offset] : uris[0], e.overdraw, e.asset, cls);

        if (moves) {
            stepping.push([el, uris, loopFrom, offset]);
        }

        return el;
    };

    /**
     * A desk's art in its rect (§ 10.4's art contract): a CLIPPING VIEWPORT — a nested `<svg>` at the
     * element's rect, `overflow: hidden` — holding the image drawn `xMidYMax meet`, kept in proportion,
     * centred and standing on the rect's floor line. Whatever the art file draws past its own frame is
     * clipped at the rect the layout gave it, so no art reaches a neighbouring element or the box's edge.
     */
    const art =(parent, href, e, asset, cls) => {
        const port = node('svg', { x: e.x, y: e.y, width: e.w, height: e.h, viewBox: `0 0 ${e.w} ${e.h}`, overflow: 'hidden', class: 'art' }, parent);

        return image(port, href, 0, 0, e.w, e.h, asset, { class: cls, preserveAspectRatio: MEET });
    };

    /** A text at its type role's baseline, in its role's font (`TYPE_ROLES`; no role is the fact role). */
    const text = (parent, e, cls) => {
        const role = e.role ?? FACT;
        const el = node('text', {
            x: e.x,
            y: e.y + TYPE_ROLES[role].baseline,
            class: role === FACT ? cls : `${cls} role-${role}`,
            'data-id': e.id ?? null,
        }, parent);

        el.textContent = e.text;

        return el;
    };

    /**
     * One element's text as painted — one text a line, each on its role's line below the last (a wrapped text, the
     * screen's, has more than one: card#12446) — in its class: the monitor's text carries its lit state, so its ink
     * is the screen's (§ 10.6). The paint and the 1 s refresh both draw through it.
     */
    const textLines = (parent, e, id) => {
        const cls = e.lit ? `t-${e.kind} lit-${e.lit}` : `t-${e.kind}`;

        return (e.lines ?? [e]).map((line, i) => text(parent, { ...e, id, y: e.y + i * TYPE_ROLES[e.role ?? FACT].line, text: line.text }, cls));
    };

    function paintDesk(layer, desk) {
        const group = node('g', {
            class: `desk lighting-${desk.lighting}${desk.placeholder ? ' placeholder' : ''}`,
            'data-key': desk.key,
            tabindex: 0,
            role: 'button',
            'aria-label': desk.seat_id,
        }, layer);

        onPress(group, () => select(desk.seat_id));

        // § 10.6 item 8: the desk's furniture set, generated whole before any of it is drawn; a throw leaves
        // the set undrawn and reported, and the next render draws the desk's placeholder.
        const furniture = desk.elements.filter((e) => e.doc !== undefined);
        const uris = furniture.length === 0 ? [] : themeUris(furniture[0].doc.set, furniture[0].doc.theme, furniture.map((e) => e.doc));
        const docOf = new Map(uris === null ? [] : furniture.map((e, i) => [e, uris[i]]));

        // § 7.4's fade (card#12346): a run of elements the layout fades is drawn into ONE group at its opacity, so the
        // run is composited once — the faded character does not show the chair and the desk through it.
        let faded = null;
        // Whether this paint drew the desk's character: a prop moves on that character's held loop and on no other.
        let sat = false;

        desk.elements.forEach((e, i) => {
            const id = `${desk.key}:${i}`;

            if (e.opacity === undefined) {
                faded = null;
            } else if (faded === null) {
                faded = node('g', { class: 'fold-lag', opacity: e.opacity }, group);
            }

            const g = faded ?? group;

            if (e.doc !== undefined) {
                // The chair's back, the desk's back, the monitor's frame, the desk props and the side table
                // with its seats: each its theme's document, at its rect, in a clipping viewport.
                if (docOf.has(e)) {
                    art(g, docOf.get(e), e, e.doc.set, e.kind);
                }

                return;
            }

            switch (e.kind) {
                case 'character': {
                    const drawn = characterFrames(desk.seat_id, e.asset, e.species, { pose: e.pose, glyph: e.glyph, desk_top: e.desk_top, clear: e.clear });

                    if (drawn !== null) {
                        // A sleeper's z's stand above and beside its head, and a standing or walking body's tilted parts
                        // reach past the rect's side, so its viewport is its overdraw (`heldArt()`).
                        heldArt(g, drawn, e, 'character', desk.seat_id);
                        sat = true;
                    }

                    break;
                }
                case 'prop':
                    if (e.member === 'act') {
                        actSlots.set(desk.key, { node: node('g', {}, g), image: null, seat_id: desk.seat_id, sat });
                        drawAct(actSlots.get(desk.key), e);
                    } else {
                        standProp(g, e, sat, desk.seat_id);
                    }

                    break;
                case 'gauge-bar':
                    node('rect', { x: e.x, y: e.y, width: e.w, height: e.h, class: 'gauge-track' }, g);
                    node('rect', { x: e.x, y: e.y, width: e.w * (e.pct / 100), height: e.h, class: 'gauge-fill' }, g);
                    break;
                case 'badge':
                case 'flag':
                    node('rect', { x: e.x, y: e.y, width: e.w, height: e.h, rx: 3, class: e.kind }, g);
                    text(g, { ...e, x: e.x + e.text_dx, id }, e.kind === 'badge' ? 'badge-text' : 't-flag');
                    break;
                case 'chip': {
                    // The state's colour (§ 7.1, Q4 a) by its RECOGNISED member only: an unrecognised
                    // state's raw string is never a class on the desk (Q0); its chip is the hollow red one.
                    const look = [
                        e.unrecognised ? 'unrecognised' : `state-${e.render_state}`,
                        e.unconfirmed ? 'unconfirmed' : null,
                    ].filter(Boolean).join(' ');

                    node('rect', { x: e.x, y: e.y, width: e.w, height: e.h, rx: 7, class: `chip ${look}` }, g);
                    text(g, { ...e, x: e.x + (e.w - e.text_w) / 2, id }, `t-chip ${look}`);
                    break;
                }
                case 'stool':
                    if (e.art) {
                        // § 8 / Q3: the intern's sprite in its clipping viewport — the tree's chibi frame with its
                        // laptop under its own key, face-on, `xMidYMax meet`, foot on the rect's floor line;
                        // typing while § 6.2 A23's held rendering draws motion, else its still. The viewport is the stool's
                        // overdraw (§ 10.4's frame contract item 3, card#12259): the rect widened to the row's
                        // pitch, so a tilted frame's ear or cap is not cut at the rect's side. An untitled
                        // intern is drawn dashed (§ 8): its sprite with a dashed edge at its own stool rect —
                        // rx 3, no fill, `--scene-stool` at 1.5 wide, dashed `3 2` — and its fallback glyph
                        // below is dashed `3 2` with no fill (the designer's rulings on card#11058 PR-C).
                        const drawn = characterFrames(e.key, e.asset, e.species, null, 'laptop');
                        // card#12451: an idle intern sits in its chibi frame with no laptop, still; a laptop fade in
                        // flight draws the chibi under the laptop's still at the fade's opacity (A24).
                        const fade = laptopFades.get(e.key) ?? null;
                        const chibi = e.activity === 'idle' || fade !== null ? characterFrames(e.key, e.asset, e.species, null, 'chibi') : null;

                        if (drawn !== null) {
                            const cls = e.untitled ? 'intern untitled' : 'intern';

                            if (fade !== null && chibi !== null) {
                                art(g, chibi.uris[0], e.overdraw, e.asset, cls);
                                laptopOver(art(g, drawn.uris[0], e.overdraw, e.asset, `${cls} fx-laptop`), fade.from, fade.to, fade.frames, fade.frame_interval_ms, fade.elapsed_ms ?? 0);
                            } else if (e.activity === 'idle' && chibi !== null) {
                                art(g, chibi.uris[0], e.overdraw, e.asset, cls);
                            } else {
                                // § 6.2 A23 (card#12448): the intern types — its sway loop steps while the interns' held
                                // rendering draws motion, from the intern's own offset (§ 6.2's per-seat loop phase, over
                                // the intern key), so a row's interns do not all sway as one; where it draws none, the
                                // still, which is the row's reduced-motion form.
                                heldArt(g, drawn, e, cls, e.key);
                            }

                            if (e.untitled) {
                                node('rect', { x: e.x, y: e.y, width: e.w, height: e.h, rx: 3, class: 'intern-edge' }, g);
                            }
                        }
                    } else {
                        // § 9 F14's per-stool fallback: the glyph inside its rect, that stool alone.
                        node('rect', {
                            x: e.x + (e.w - STOOL_GLYPH) / 2,
                            y: e.y + e.h - STOOL_GLYPH,
                            width: STOOL_GLYPH,
                            height: STOOL_GLYPH,
                            class: e.untitled ? 'stool untitled' : 'stool',
                        }, g);
                    }
                    break;
                case 'facts-plate':
                    // § 10.6 (card#11468): the facts' one backdrop, painted after the art and before the facts on it.
                    node('rect', { x: e.x, y: e.y, width: e.w, height: e.h, rx: e.rx, class: 'facts-plate' }, g);
                    break;
                case 'monitor':
                case 'placeholder':
                case 'plate':
                    node('rect', {
                        x: e.x,
                        y: e.y,
                        width: e.w,
                        height: e.h,
                        class: [e.kind, e.lit ? `lit-${e.lit}` : null, e.untitled ? 'untitled' : null].filter(Boolean).join(' '),
                    }, g);
                    break;
                default:
                    if (typeof e.text === 'string') {
                        textLines(g, e, id);
                    }
            }
        });

        if (desk.bubble !== null) {
            const b = desk.bubble;

            // § 5.1 (card#11468): the thought trail, smallest first, then the cloud the scene traced round the rect.
            for (const c of b.trail) {
                node('circle', { cx: c.x, cy: c.y, r: c.r, class: 'bubble-trail' }, group);
            }

            node('path', { d: b.cloud.d, class: 'bubble' }, group);
            // The headline's lines, one text a line, then each line under it.
            b.lines.forEach((line, i) => {
                text(group, { x: b.x + BUBBLE_PAD, y: b.y + BUBBLE_PAD + i * TYPE_ROLES[FACT].line, text: line.text, id: `${desk.key}:bubble` }, 'bubble-text');
            });

            b.under.forEach((line, i) => {
                text(group, { x: b.x + BUBBLE_PAD, y: b.y + BUBBLE_PAD + (b.lines.length + i) * TYPE_ROLES[FACT].line, text: line, id: `${desk.key}:bubble${i + 2}` }, 'bubble-under');
            });
        }

        return group;
    }

    /**
     * The bird carrying its envelope, facing its heading (flipped when that points left) and drawn
     * `BIRD_LIFT` px above its flight's point. `flap` alternates the wing every loop frame at the floor's
     * rate; without it the wing is drawn still, down. `standing` (card#12445, the portal bird on the birdhouse's
     * perch): it stands on its longer legs, its feet on the perch, so it holds the envelope in its beak rather than under it.
     */
    function bird(parent, headingDeg, flapSeconds, beak = 'closed', standing = false) {
        const left = Math.abs(headingDeg) > 90;
        const g = node('g', { transform: `translate(0 ${-BIRD_LIFT})${left ? ' scale(-1 1)' : ''}` }, parent);

        shapes(node('g', { transform: standing ? 'translate(15 3) rotate(14) scale(0.8)' : 'translate(0 12)' }, g), envelopeShapes());
        shapes(g, standing ? standingLegShapes() : legShapes());

        if (flapSeconds === null) {
            shapes(g, birdShapes('down', beak));
        } else {
            shapes(node('g', { class: 'wing-up', style: `animation-duration:${flapSeconds}s` }, g), birdShapes('up', beak));
            shapes(node('g', { class: 'wing-down', style: `animation-duration:${flapSeconds}s` }, g), birdShapes('down', beak));
        }

        return g;
    }

    /**
     * card#12345, card#12194: a continuous motion drawn by a later paint continues from where the earlier paint drew it.
     * Every paint rebuilds the drawing, and a rebuilt CSS animation starts when the browser first styles it — a moment
     * that differs from paint to paint by however long each paint took — so a negative delay alone redraws the motion
     * from a new origin each time, and the bird or the walker jumps (the live floor measured several rebuilds of one
     * flight inside two seconds). So the first paint of an effect records, on the document timeline, the instant the
     * effect began (`origin()`), and every paint of it pins its nodes' animations to that instant (`pin()`): the motion
     * is one function of the timeline across every rebuild. Pinned once the drawing is in the document, where its
     * animations exist.
     *
     * That instant is the effect's own start (`started_at`, on the page's clock) carried onto the timeline by a LIVE
     * reading of both clocks — `performance.now()` is the document timeline's clock, read now. Never
     * `document.timeline.currentTime`: it holds the last frame's time for as long as a task runs, so a paint at the end
     * of a long task would date the effect up to that task's length early, before its row arrived, and the motion's
     * first drawn point would be that far along. The origin is computed whether or not the browser can pin, so the
     * walker's stride and its depth reconcile read one clock everywhere; a browser with no `getAnimations()`, or a
     * timeline with no time (an inactive document), pins nothing and keeps the negative delay alone (`canPin()`).
     */
    function origin(entry) {
        entry.began = origins.get(entry.key) ?? starts.get(entry.key) ?? performance.now() - (clock.now() - entry.started_at);
        starts.set(entry.key, entry.began);
        pinned.push(entry);

        return entry;
    }

    /** Whether this browser can pin an animation's start: `Element.getAnimations()` and a timeline with a time. */
    function canPin() {
        if (typeof host.getAnimations !== 'function' || !Number.isFinite(document.timeline?.currentTime)) {
            return false;
        }

        return true;
    }

    /**
     * One effect's nodes pinned to its origin. Each node's CSS delay already carries this paint's `elapsed_ms`, so the
     * instant that makes the delayed animation read the timeline from `began` is `began + elapsed_ms`. Called for every
     * effect after the drawing is in the document (`pinEffects()`), and again for a walker whose node the depth
     * reconcile moved, because a re-inserted node's animations are new.
     *
     * card#12457: that instant is never written as the animation's START. It is a live reading (`origin()`), so it can
     * be later than the time the browser draws the next frame at — `document.timeline.currentTime` holds the last
     * frame's time through the task, and the next frame's time may be taken before this paint runs (the bird-flight row
     * read the new node's animation at a negative current time on that frame). An animation started after the frame it
     * is drawn in is in its BEFORE phase there whatever its delay — the boundary of that phase is never earlier than its
     * start — and a node drawn only by its animation (`.fx-bird`'s `opacity:0` outside its run, fill `none`) is not
     * drawn for that frame: the bird blinked after a repaint. So the start is the timeline's time now, which no later
     * frame precedes, and the difference goes into the animation's own delay: the motion reads the timeline from the
     * same instant exactly, and is drawn from the first frame after the repaint. The delay moved is always the node's AUTHORED
     * one, held per animation (`authored`), so pinning an animation again — the depth reconcile re-pins a walker's
     * every node, the cab's that never moved included — moves its authored delay, never a delay already moved.
     */
    function pin(entry) {
        const start = document.timeline.currentTime;
        const instant = entry.began + entry.elapsed_ms;

        for (const el of entry.nodes) {
            for (const animation of el.getAnimations()) {
                const delay = authored.get(animation) ?? animation.effect.getTiming().delay;

                authored.set(animation, delay);
                animation.startTime = start;
                animation.effect.updateTiming({ delay: delay + instant - start });
            }
        }
    }

    function pinEffects() {
        origins = starts;

        if (!canPin()) {
            return;
        }

        for (const entry of pinned) {
            pin(entry);
        }
    }

    /**
     * Every § 6.2 effect this paint draws: the birds and the ring into the `effects` layer, which has no
     * depth; each walker into `floor` — its floor element into the floor stack, its cab element into the band's cab.
     * Returns the walkers, for the stack's order and the loop's reconcile.
     */
    function paintEffects(layer, effects, floor) {
        const walkers = [];


        for (const fx of effects) {
            const seconds = (fx.frames * fx.frame_interval_ms) / 1000;
            // § 6.2's walk note item 8: an effect still in flight from an earlier render is drawn at the
            // frame it has reached — a negative delay — never restarted. A continuous motion — a bird's flight, a
            // walker's glide — is drawn at the instant it has reached instead (`elapsed_ms`, and `pinEffects()`).
            const ago = ((fx.elapsed_frames ?? 0) * fx.frame_interval_ms) / 1000;
            const style = fx.frames > 0 ? `animation-duration:${seconds}s;animation-timing-function:steps(${fx.frames});animation-delay:${-ago}s` : null;

            if (isWalk(fx) || isInternWalk(fx)) {
                // A walk drawn without its motion (no route, no desk, no band — walk note item 7) has no legs and no frames.
                if (fx.frames > 0 && (fx.legs ?? []).length > 0) {
                    walkers.push(paintWalker(floor, fx));
                }

                continue;
            }

            if (fx.animation_id === 'A24') {
                // card#12451: drawn on the stool by `paintDesk()`, which reads it from `laptopFades`.
                continue;
            }

            if (fx.animation_id === 'A19' || fx.animation_id === 'A22') {
                // card#12241: the bird carries the envelope along its own arc, the wing alternating every
                // frame, and on touchdown sets the envelope down on the desk, where it rests and fades —
                // nothing persists. Reduced motion (§ 6.4): the still envelope at the desk for the moving
                // form's own duration, then gone (the operator: *"a still envelope that disappears after
                // some time"*). A22's portal bird is the same flight (`scene.js`'s `travel()`): to the
                // birdhouse's perch with no rest, where its reduced form is the still envelope at the
                // portal, or from the perch to the desk.
                const restAt = { x: fx.to.x + 14, y: fx.to.y - 4 };
                const rest = (n) => node('g', { transform: `translate(${restAt.x} ${restAt.y}) rotate(-8)`, ...n }, layer);

                if (fx.frames > 0) {
                    // card#12345 (the operator, 2026-10-25: *"It is a little too fast and is not smooth (the bird
                    // jumps locations)"*): the flight moves CONTINUOUSLY along its arc — `linear`, never `steps()` —
                    // so its last drawn position is the desk or the perch, and it is drawn at the exact instant it has
                    // reached (`elapsed_ms`), so a repaint mid-flight continues it rather than snapping it back to its
                    // frame's start. The bird is drawn only while it flies (`.fx-bird`'s opacity outside its run).
                    // Every part starts where the scene put it, from the effect's start, and `wait_frames` later.
                    const flown = fx.elapsed_ms / 1000;
                    const at = (frame) => ((fx.wait_frames + frame) * fx.frame_interval_ms) / 1000 - flown;
                    const flap = (2 * fx.frame_interval_ms) / 1000;
                    const g = node('g', {
                        class: 'fx-bird',
                        style: `animation-duration:${seconds}s;animation-delay:${at(fx.flight_start)}s;offset-path:path('${arcPath(fx.from, fx.to)}')`,
                    }, layer);

                    bird(g, fx.heading_deg, flap);

                    const animated = [g];

                    if (fx.perch !== null) {
                        // card#12445 (the operator, 2026-10-26): the portal bird STANDS on the birdhouse's perch for
                        // the ledge dwell — its feet on the peg (`perchPoint()`), the wing still — and hops between
                        // the perch and the hole: up into it, shrinking out of sight, going out; out of it onto the
                        // perch coming in (the same hop, reversed). The hop runs from where it stands to where, at
                        // `HOP_SCALE`, its body is centred on the hole. It faces the way it flies.
                        const p = fx.perch;
                        const frame = (n) => (n * fx.frame_interval_ms) / 1000;
                        const inside = { x: p.hole.x, y: p.hole.y + BIRD_LIFT * HOP_SCALE };
                        const ledge = node('g', { transform: `translate(${p.point.x} ${p.point.y})` }, layer);
                        const perched = node('g', { class: 'fx-perched', style: `animation-duration:${frame(p.dwell_frames)}s;animation-delay:${at(p.dwell_start)}s` }, ledge);
                        const hop = node('g', {
                            class: `fx-hop hop-${p.hop}`,
                            style: `animation-duration:${frame(p.hop_frames)}s;animation-delay:${at(p.hop_start)}s;offset-path:path('M ${p.point.x} ${p.point.y} L ${inside.x} ${inside.y}')`,
                        }, layer);

                        bird(perched, fx.heading_deg, null, 'closed', true);
                        bird(hop, fx.heading_deg, flap, 'closed', true);
                        animated.push(perched, hop);
                    }

                    if (fx.rest_frames > 0) {
                        const restS = (fx.rest_frames * fx.frame_interval_ms) / 1000;

                        animated.push(shapes(rest({ class: 'fx-rest', style: `animation-duration:${restS}s;animation-timing-function:steps(${fx.rest_frames});animation-delay:${at(fx.flight_start + fx.frames)}s` }), envelopeShapes()));
                    }

                    origin({ key: effectKey(fx), started_at: fx.started_at, elapsed_ms: fx.elapsed_ms, nodes: animated });
                } else {
                    shapes(rest({ class: 'fx-still' }), envelopeShapes());
                }
            } else if (fx.animation_id === 'A27') {
                const g = shapes(node('g', burstAttrs(fx, fx.at), layer), burstShapes(fx.frames > 0));

                if (fx.frames > 0) {
                    origin({ key: effectKey(fx), started_at: fx.started_at, elapsed_ms: fx.elapsed_ms, nodes: [g, ...g.children] });
                }
            } else if (fx.animation_id === 'A20') {
                // The operator's QA ruling, drawn as the scene counted it: the ring reaches the floor's
                // far corner over `reach_frames`, and only then fades over `fade_frames`. card#12241: the
                // bird perches at the sender's desk and SINGS — its beak open — and the ring is one ring of
                // notes. Reduced motion: the perched bird, beak open, with three still notes.
                const origin = fx.at;
                const perch = node('g', { transform: `translate(${origin.x} ${origin.y})` }, layer);

                if (fx.frames > 0) {
                    const reach = (fx.reach_frames * fx.frame_interval_ms) / 1000;
                    const fade = (fx.fade_frames * fx.frame_interval_ms) / 1000;

                    shapes(node('g', {
                        class: 'fx-notes',
                        style: `animation:ring-reach ${reach}s steps(${fx.reach_frames}) ${-ago}s forwards,ring-fade ${fade}s steps(${fx.fade_frames}) ${reach - ago}s forwards`,
                    }, perch), ringShapes(fx.radius));
                    bird(node('g', { class: 'fx-perch', style: `${style}` }, perch), 0, (2 * fx.frame_interval_ms) / 1000, 'open');
                } else {
                    // The class names the element and styles nothing: a stroke set here would be inherited by
                    // every bird shape that sets none of its own (the belly, eye, highlight and blush).
                    const still = bird(node('g', { class: 'fx-broadcast-marker' }, perch), 0, null, 'open');

                    shapes(still, stillNotes());
                }
            }
        }

        // card#12744: the riders in the cab, the one deepest in drawn first — a rider further in is behind one nearer the
        // doors — ties in the order they were drawn. Placed once, before anything is pinned, so no animation restarts.
        const riders = walkers.filter((x) => x.cab !== null);
        const deepFirst = [...riders].sort((a, b) => a.cab_y - b.cab_y);

        if (deepFirst.some((w, i) => w !== riders[i])) {
            for (const w of deepFirst) {
                floor.cab.insertBefore(w.cab, null);
            }
        }

        return walkers;
    }

    /**
     * One walker — A1's or A2's (§ 6.2's walk note items 3–5, card#12194), an intern's A10 (card#12450) or a snack trip's
     * A25 (card#12749), which is a walk out, a stand at its table and a walk home: the character, its feet on the scene's
     * routed path, as TWO elements — the scene decided every number, and `elapsed_ms` is how far into the walk this
     * paint lands. Neither is ever a pointer target (`.fx-walker-shown`'s `pointer-events:none`): the elevator under a
     * waiting walker and a desk it stands in front of keep every press.
     *
     * - THE FLOOR ELEMENT, in the floor stack: `g.fx-walker-shown` is drawn only through the walker's floor legs (its
     *   `walker-shown` run), and inside it `g.fx-walker` GLIDES the walk leg — `offset-distance` 0 → 100 % along the
     *   path, `linear`, `fill-mode: both`, so before the leg it stands at the path's first point and after it at its
     *   last, which is where every `stand` leg stands. A walker with more than one walk leg (a departure waiting at a
     *   spot beside the threshold walks to it, then from it, card#12705) has one such glide per leg, every one a child
     *   of the floor element (`g.fx-walker.fx-walker-leg`), each drawn by its own `walker-shown` run from its walk's
     *   start to the next walk's.
     * - THE CAB ELEMENT, in the band's cab behind the leaves, drawn only through the `cab` leg — so the opening leaves
     *   reveal it and the closing ones cover it — at the leg's rider spot (the threshold for a lone rider), gliding
     *   between the threshold and its spot through the leg's step (`g.fx-walker-step`, card#12744). The riders in the
     *   cab are ordered deepest first (`paintEffects()`).
     *
     * The animated groups are pinned together to one origin (`origin()`); the floor image strides only inside its walk
     * legs (their `stepping` windows) and stands at its phase-0 frame outside them; the cab image never strides.
     */
    function paintWalker(floor, fx) {
        const I = fx.frame_interval_ms;
        const sec = (ms) => ms / 1000;
        const elapsed = fx.elapsed_ms ?? 0;
        // card#12450: an intern's turn-round in the cab or on the threshold, and its gain-and-loss blink, walk no leg: its
        // floor legs, if any, stand at the threshold. card#12705: a departure that waits at a spot beside the threshold
        // walks twice — to its spot, and from it to the threshold when it boards.
        const walks = fx.legs.filter((l) => l.kind === 'walk');
        const inCab = fx.legs.filter((l) => l.kind === 'cab');
        const inDoor = fx.legs.filter((l) => l.kind === 'inside');
        // card#12786: an `inside` leg at a back door is drawn in the door's recess, under its leaf — never on the floor;
        // card#13033: at a side door it is drawn on the floor, standing at the threshold, faded by the door (`fade`).
        const restroom = inDoor.length === 0 ? null : floor.restroom(inDoor[0].at);
        const faded = restroom?.fade ?? null;
        const onFloor = fx.legs.filter((l) => l.kind !== 'cab' && (l.kind !== 'inside' || faded !== null));
        const intern = isInternWalk(fx);
        const span = (legs) => (legs.length === 0 ? null : {
            from: Math.min(...legs.map((l) => l.start)) * I,
            to: Math.max(...legs.map((l) => l.start + l.frames)) * I,
        });
        const shownStyle = (s) => `animation-duration:${sec(s.to - s.from)}s;animation-delay:${sec(s.from - elapsed)}s`;
        const floorSpan = span(onFloor);
        // The cab element's span: the one `route.js` names, which the 3-D floor shows a rider in its cab room through too.
        const inCabSpan = cabSpan(fx);
        // The floor element's runs: its floor legs' span, less every `inside` leg inside it (card#12786) that a recess draws.
        const runs = floorSpan === null ? [] : (faded === null ? inDoor : []).reduce((acc, l) => acc.flatMap((r) => {
            const a = l.start * I;
            const b = (l.start + l.frames) * I;

            return b <= r.from || a >= r.to ? [r] : [...(a > r.from ? [{ from: r.from, to: a }] : []), ...(b < r.to ? [{ from: b, to: r.to }] : [])];
        }), [floorSpan]);
        const runsStyle = runs.length <= 1 ? (runs.length === 0 ? 'animation-duration:0s' : shownStyle(runs[0]))
            : `animation-name:${runs.map(() => 'walker-shown').join(',')};animation-duration:${runs.map((r) => `${sec(r.to - r.from)}s`).join(',')};`
                + `animation-delay:${runs.map((r) => `${sec(r.from - elapsed)}s`).join(',')}`;
        const shown = node('g', { class: 'fx-walker-shown', style: runsStyle }, floor.stack);
        const fade = faded === null ? null : faded(shown, fx, inDoor);
        const body = fade?.node ?? shown;
        // One glide per walk leg, each drawn only through its own SEGMENT — from its walk's start (the first from the
        // walker's first floor frame) to the next walk's — by a second animation on the glide itself (`.fx-walker-leg`), so
        // before its walk the walker stands at the path's first point and after it at its last, which is where every
        // `stand` leg between two walks stands, and every glide is a child of the floor element. A walker with one walk (or
        // none) has the one glide, shown through the floor element's run alone, as it always was.
        const segments = (walks.length === 0 ? [null] : walks).map((walk, i, all) => {
            const still = walk === null ? (onFloor[0]?.at ?? inCab[0].at) : null;
            const path = walk === null ? `M ${still.x} ${still.y} L ${still.x} ${still.y}` : `M ${walk.points.map((p) => `${p.x} ${p.y}`).join(' L ')}`;
            const leg = all.length === 1 ? null : { from: i === 0 ? floorSpan.from : walk.start * I, to: i === all.length - 1 ? floorSpan.to : all[i + 1].start * I };
            const glide = node('g', {
                class: leg === null ? 'fx-walker' : 'fx-walker fx-walker-leg',
                style: walk === null
                    ? `offset-path:path('${path}');animation-duration:0s`
                    : leg === null
                        ? `offset-path:path('${path}');animation-duration:${sec(walk.frames * I)}s;animation-delay:${sec(walk.start * I - elapsed)}s`
                        : `offset-path:path('${path}');animation-name:glide,walker-shown;animation-timing-function:linear,linear;animation-fill-mode:both,none;`
                            + `animation-duration:${sec(walk.frames * I)}s,${sec(leg.to - leg.from)}s;animation-delay:${sec(walk.start * I - elapsed)}s,${sec(leg.from - elapsed)}s`,
            }, body);

            return { walk, glide };
        });
        const cab = inCabSpan === null || floor.cab === null ? null : node('g', {
            class: 'fx-walker-shown fx-walker-cab',
            style: shownStyle(inCabSpan),
        }, floor.cab);
        // card#12744: the rider stands at its cab leg's spot — the threshold for a lone rider — and steps between the
        // threshold and its spot inside the cab along its leg's step (`cabStep()`), glided as a walk leg is, at the
        // speed that covers it in its frames.
        const standing = inCab[0] ?? null;
        const step = standing === null ? null : cabStep(standing);
        const spot = standing?.at ?? null;
        const inner = cab === null
            ? null
            : step === null
                ? node('g', { transform: `translate(${spot.x} ${spot.y})` }, cab)
                : node('g', {
                    class: 'fx-walker-step',
                    style: `offset-path:path('M ${step.from.x} ${step.from.y} L ${step.to.x} ${step.to.y}');animation-duration:${sec(step.frames * I)}s;animation-delay:${sec(step.start * I - elapsed)}s`,
                }, cab);
        // card#12786: the walker inside the restroom door — standing at the threshold, clipped to the door's recess and
        // drawn under its leaf — through its `inside` legs alone, so the closing leaf covers it and the opening one shows it.
        const recess = restroom?.clip ?? null;
        const door = recess === null ? null : node('g', {
            class: 'fx-walker-shown fx-walker-inside',
            style: `animation-name:${inDoor.map(() => 'walker-shown').join(',')};animation-duration:${inDoor.map((l) => `${sec(l.frames * I)}s`).join(',')};`
                + `animation-delay:${inDoor.map((l) => `${sec(l.start * I - elapsed)}s`).join(',')}`,
        }, recess);
        const stood = inDoor[0]?.at ?? null;
        const occupant = door === null ? null : node('g', { transform: `translate(${stood.x} ${stood.y})` }, door);
        const animated = [shown, ...segments.map((sg) => sg.glide), ...(door === null ? [] : [door])];
        const entry = origin({ key: effectKey(fx), started_at: fx.started_at, elapsed_ms: elapsed, nodes: cab === null ? animated : [...animated, cab, ...(step === null ? [] : [inner])] });
        // Who walks — the tree's key and the species beside it, as the 3-D world reads them (`walkerCharacter()`).
        const who = walkerCharacter(fx);
        const asset = who.asset;
        // card#12450: an intern walks at its chibi frame and glides (the tree hands no walk frames for an intern key),
        // with its laptop drawn over it through its `seat` legs.
        const drawn = intern ? characterFrames(who.key, asset, who.species, null, 'chibi') : characterFrames(who.key, asset, who.species);

        if (drawn === null) {
            // § 9 F14: the art failed, so the walker is the placeholder rectangle at the character's size.
            for (const parent of [...segments.map((sg) => sg.glide), inner, occupant].filter((p) => p !== null)) {
                node('rect', { x: -fx.size.w / 2, y: -fx.size.h, width: fx.size.w, height: fx.size.h, class: 'placeholder' }, parent);
            }
        } else {
            // § 10.4's frame contract (card#12259): the walker's image is the character's frame at its overdraw size,
            // centred on the feet — the standing frame is drawn in the widened frame, so the image is the same width
            // the desk's viewport is; `fx.size` stays the character's rect, the placeholder's size above.
            const at = (parent) => image(parent, drawn.uris[0], -fx.frame.w / 2, -fx.frame.h, fx.frame.w, fx.frame.h, asset, { class: intern ? 'intern' : 'character', preserveAspectRatio: MEET });

            for (const { walk, glide } of segments) {
                const el = at(glide);

                if (glide === segments[0].glide) {
                    chatGaze(el, fx, entry, (gaze) => image(glide, characterFrames(who.key, asset, who.species, null, intern ? 'chibi' : null, gaze).uris[0],
                        -fx.frame.w / 2, -fx.frame.h, fx.frame.w, fx.frame.h, asset, { class: 'snack-gaze', preserveAspectRatio: MEET }));
                }

                if (!intern && walk !== null) {
                    const window = { entry, from_ms: walk.start * I, to_ms: (walk.start + walk.frames) * I };

                    // A walk starts at its stand frame: A1's and A2's walks are the whole list, `loopFrom` 0, and take no loop
                    // offset (§ 10.4 item 4); it strides only inside its walk legs. The cab's image is never stepped.
                    stepping.push([el, drawn.uris, drawn.loopFrom, 0, window]);
                }
            }

            // card#12450/card#12451: the intern's laptop through its `seat` leg — rising from 0 to 1 on an arrival whose
            // intern is HELD working at this paint (none where it went idle on the way), falling to 0 on a departure. The
            // `seat` leg is at the slot, so its laptop is the segment's that stands there: the first on a departure, the
            // last on an arrival.
            const seatLeg = intern ? fx.legs.find((l) => l.kind === 'seat') ?? null : null;
            const laptop = seatLeg === null ? null : characterFrames(who.key, asset, who.species, null, 'laptop');

            if (seatLeg !== null && laptop !== null) {
                const to = fx.leg_kind === 'arrive' ? (fx.held_activity === 'idle' ? 0 : seatLeg.laptop_to) : seatLeg.laptop_to;
                const glide = (fx.leg_kind === 'arrive' ? segments[segments.length - 1] : segments[0]).glide;
                const over = image(glide, laptop.uris[0], -fx.frame.w / 2, -fx.frame.h, fx.frame.w, fx.frame.h, asset, { class: 'intern fx-laptop', preserveAspectRatio: MEET });

                laptopOver(over, seatLeg.laptop_from, to, seatLeg.frames, I, elapsed - seatLeg.start * I);
                // Pinned with the walker's own nodes: a repaint re-creates this image, and an unpinned animation
                // would restart from its full delay on every paint and never reach its `seat` leg.
                entry.nodes.push(over);
            }

            if (inner !== null) {
                at(inner);
            }

            if (occupant !== null) {
                at(occupant);
            }
        }

        // card#12785 (FLOOR.md § 6.6 item 4): a walker's thought, which the scene laid out relative to the walker's feet —
        // drawn inside every glide, so it travels with the walker on each leg and stands with it at the table: the trail,
        // smallest first, then the cloud, then the line or two of its text. card#13521: each glide carries the bubble its
        // walk begins under (`thoughtAt()`), so the walk home's glide carries the return line.
        for (const { walk, glide } of segments) {
            const thought = thoughtAt(fx, (walk?.start ?? 0) * I);

            if (thought === null) {
                continue;
            }

            const g = node('g', { class: 'snack-thought' }, glide);

            for (const c of thought.trail) {
                node('circle', { cx: c.x, cy: c.y, r: c.r, class: 'bubble-trail' }, g);
            }

            node('path', { d: thought.cloud.d, class: 'bubble' }, g);

            for (const line of thought.lines) {
                text(g, { x: line.x, y: line.y, text: line.text, id: `${fx.walker_key}:thought` }, 'bubble-text snack-thought-text');
            }
        }

        // FLOOR.md § 6.6 item 4's act at the table: the break's cup or donut over the walker standing there.
        const act = snackAct(fx);

        if (act !== null) {
            snackProp(segments[0].glide, fx, act, entry);
            // A seat's own crest, or the top of an intern's frame, which its chibi fills; a lost drawing's rect.
            speechMark(segments[0].glide, fx, entry, () => (drawn === null || intern ? 0 : characters.crestTop(who.key, { species: who.species }) / FRAME_UNITS_PER_PX) - fx.size.h);
        }

        return { key: intern ? fx.intern_key : keyOf(fx), fx, entry, pins: fade?.pin ? [fade.pin] : [], node: shown, cab, cab_y: standing?.at.y ?? null };
    }

    /**
     * The snack table's act on the 2-D floor (FLOOR.md § 6.6 item 4), from the timeline the 3-D floor steps its body by
     * (`snack-act.js`'s `snackAct()`): the item drawn at the standing walker's hand — inside the glide of its walk out,
     * which stands at the table through the stand — from the end of the reach to the set-down, and raised toward its
     * mouth through each lift and each sip or bite. The 2-D character is one still frame, so the item carries the motion.
     * Its animations are pinned with the walker's own nodes, as the laptop's are, so a repaint does not restart them.
     */
    function snackProp(glide, fx, act, entry) {
        const I = fx.frame_interval_ms;
        const elapsed = fx.elapsed_ms ?? 0;
        const sec = (frames) => (frames * I) / 1000;
        const { w, h } = fx.size;
        const u = w * 0.07;
        const hand = { x: w * 0.3, y: -h * 0.42 };
        const mouth = { x: w * 0.1, y: -h * 0.66 };
        const inHand = act.phases.filter((p) => p.shown);
        const first = inHand[0];
        const last = inHand[inHand.length - 1];
        const prop = node('g', {
            class: `snack-prop snack-${act.item}`,
            transform: `translate(${hand.x} ${hand.y})`,
            style: `animation-duration:${sec(last.start + last.frames - first.start)}s;animation-delay:${sec(first.start) - elapsed / 1000}s`,
        }, glide);
        const raised = act.phases.filter((p) => p.phase !== 'hold' && p.shown);
        const moving = node('g', {
            class: 'snack-prop-act',
            style: `animation-name:${raised.map((p) => `snack-${p.phase}`).join(',')};`
                + `animation-duration:${raised.map((p) => `${sec(p.frames)}s`).join(',')};`
                + `animation-delay:${raised.map((p) => `${sec(p.start) - elapsed / 1000}s`).join(',')}`,
        }, prop);

        moving.style.setProperty('--snack-lift-x', `${(mouth.x - hand.x) / 2}px`);
        moving.style.setProperty('--snack-lift-y', `${(mouth.y - hand.y) / 2}px`);
        moving.style.setProperty('--snack-mouth-x', `${mouth.x - hand.x}px`);
        moving.style.setProperty('--snack-mouth-y', `${mouth.y - hand.y}px`);

        // Each drawn about the hand: the cup standing on it, the donut facing the viewer.
        const ring = (r, hole) => `M ${r} 0 A ${r} ${r} 0 1 0 ${-r} 0 A ${r} ${r} 0 1 0 ${r} 0 Z M ${hole} 0 A ${hole} ${hole} 0 1 1 ${-hole} 0 A ${hole} ${hole} 0 1 1 ${hole} 0 Z`;

        if (act.item === 'coffee') {
            node('path', { d: `M ${u} ${-1.4 * u} q ${0.9 * u} 0 ${0.9 * u} ${0.7 * u} q 0 ${0.7 * u} ${-0.9 * u} ${0.7 * u}`, class: 'snack-cup-handle' }, moving);
            node('rect', { x: -u, y: -2.2 * u, width: 2 * u, height: 2.2 * u, rx: 0.3 * u, class: 'snack-cup' }, moving);
            node('ellipse', { cx: 0, cy: -2.2 * u, rx: 0.85 * u, ry: 0.3 * u, class: 'snack-coffee-top' }, moving);
        } else {
            node('path', { d: ring(1.4 * u, 0.45 * u), class: 'snack-dough' }, moving);
            node('path', { d: ring(1.1 * u, 0.45 * u), class: 'snack-icing' }, moving);
        }

        entry.nodes.push(prop, moving);
    }

    /** The style that runs `name` through each of `spans` (`{ from_ms, to_ms }` into `fx`) and through no other instant. */
    function throughSpans(name, spans, fx) {
        const list = (of) => spans.map((s) => `${of(s) / 1000}s`).join(',');

        return `animation-name:${spans.map(() => name).join(',')};animation-duration:${list((s) => s.to_ms - s.from_ms)};animation-delay:${list((s) => s.from_ms - (fx.elapsed_ms ?? 0))}`;
    }

    /**
     * A chatting walker's eyes on its partner (FLOOR.md § 6.6 item 4's *The chat*): the 2-D character always faces the
     * viewer, so through each chat its standing image `el` gives way to the same drawing with the eyes turned (`draw`, an
     * image of the gaze it is handed). Pinned with the walker's own nodes, as `snackProp()`'s are.
     */
    function chatGaze(el, fx, entry, draw) {
        const chats = fx.chats ?? [];

        if (chats.length === 0) {
            return;
        }

        el.setAttribute('style', throughSpans('restroom-hide', chats, fx));
        entry.nodes.push(el);

        for (const chat of chats) {
            const gaze = draw(characters.gazeToward(chat.toward));

            gaze.setAttribute('style', throughSpans('walker-shown', [chat], fx));
            entry.nodes.push(gaze);
        }
    }

    /**
     * The speech mark over a chatting walker's head through its turns: a small bubble of three dots, its tail's tip at
     * `crest()`, the head's top from the walker's feet.
     */
    function speechMark(glide, fx, entry, crest) {
        const turns = (fx.chats ?? []).flatMap((c) => c.turns);

        if (turns.length === 0) {
            return;
        }

        const u = fx.size.w * 0.07;
        const mark = node('g', { class: 'snack-chat', transform: `translate(0 ${crest()})`, style: throughSpans('walker-shown', turns, fx) }, glide);

        node('path', { d: `M ${-2 * u} ${-4 * u} h ${4 * u} a ${1.5 * u} ${1.5 * u} 0 0 1 0 ${3 * u} h ${-1.2 * u} l ${-0.8 * u} ${u} l ${-0.8 * u} ${-u} h ${-1.2 * u} a ${1.5 * u} ${1.5 * u} 0 0 1 0 ${-3 * u} Z`, class: 'bubble' }, mark);

        for (const x of [-1.6 * u, 0, 1.6 * u]) {
            node('circle', { cx: x, cy: -2.5 * u, r: 0.45 * u, class: 'snack-chat-dot' }, mark);
        }

        entry.nodes.push(mark);
    }

    /**
     * The elevator's leaves (§ 6.2's walk note item 10): open while any walk in flight is in its door
     * frames — one open-then-close per merged span the scene carries, in frames from this paint. Not while a
     * ride holds them (§ 4.5): then they are `rideLeaves()`'s, and a walk's span adds nothing.
     */
    function leafAnimation(doors, interval) {
        const sec = (frames) => (frames * interval) / 1000;

        return doors.flatMap((d) => [
            `leaf-open ${sec(ELEVATOR_DOOR.open)}s steps(${ELEVATOR_DOOR.open}) ${sec(d.from)}s forwards`,
            `leaf-close ${sec(ELEVATOR_DOOR.close)}s steps(${ELEVATOR_DOOR.close}) ${sec(d.to - ELEVATOR_DOOR.close)}s forwards`,
        ]).join(',');
    }

    /**
     * The camera's view onto the drawing — a navigation act re-sets the `viewBox` and re-draws
     * nothing, because a camera move is the viewer's head and never a fact (§ 4.5).
     */
    function view(camera) {
        if (svg !== null && camera.bounds !== null) {
            const v = camera.view;

            svg.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`);
        }
    }

    function paint(scene, camera) {
        if (loop !== null) {
            clearInterval(loop);
            loop = null;
        }

        if (scene === null) {
            host.replaceChildren();
            svg = null;

            return;
        }

        // The leaves this paint draws for a walk's door span (`scene.doors`), pinned with the walkers below.
        let walkLeaves = null;

        // Every paint rebuilds the drawing, so the desk the keyboard was on is replaced under it: note
        // its key while focus is inside the drawing, and put focus back on the rebuilt desk below.
        const focusedKey = host.contains(document.activeElement)
            ? document.activeElement.closest('[data-key]')?.getAttribute('data-key') ?? null
            : null;

        // A group and never an image: an image's children are presentational, and the desks inside are
        // buttons a screen reader and the keyboard must reach (§ 4.3's drill-down opens from one).
        svg = node('svg', { width: '100%', height: '100%', class: 'floor-scene', role: 'group', 'aria-label': 'the floor' });
        view(camera);
        node('style', {}, svg).textContent = STYLE;

        // The band's flat fallback fill, one gradient top to bottom — the stops' colours are tokens (the style
        // above), so the palette keeps its one home. It is drawn on every paint, under the theme's wall.
        const defs = node('defs', {}, svg);
        const gradient = node('linearGradient', { id: 'house-wall', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);

        node('stop', { offset: 0, class: 'wall-top' }, gradient);
        node('stop', { offset: 1, class: 'wall-bottom' }, gradient);

        // The windows' sky, one gradient per phase — `floor-layout.js`'s `SKY_PAINT`, the one phase→paint
        // table the lobby's windows and backdrop read too (card#7343 r1): the reference's window gradient,
        // `top` to `bot`. The window's class names the phase (`sky-*` above), so the scene decides nothing new.
        for (const [phase, paint] of Object.entries(SKY_PAINT)) {
            const sky = node('linearGradient', { id: `sky-${phase}`, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);

            node('stop', { offset: 0, 'stop-color': paint.top }, sky);
            node('stop', { offset: 1, 'stop-color': paint.bot }, sky);
        }

        // The sunlight's fade, from the band's foot to its near edge: the same for every patch of a floor (`SUNLIGHT`).
        if (scene.band !== null) {
            const from = scene.band.y + scene.band.h + SUNLIGHT.gap;
            const sun = node('linearGradient', { id: 'sunlight', gradientUnits: 'userSpaceOnUse', x1: 0, y1: from, x2: 0, y2: from + SUNLIGHT.reach }, defs);

            for (const [offset, colour, opacity] of SUNLIGHT.stops) {
                node('stop', { offset, 'stop-color': colour, 'stop-opacity': opacity }, sun);
            }
        }

        drawnDocuments = new Set();

        const band = scene.band;
        // The band's cab clip group, over the cab's room and under the leaves — where a walker in its `cab` legs is drawn.
        let cabLayer = null;

        if (band !== null) {
            const g = node('g', { class: 'band' }, svg);
            // § 10.6 item 8: the band's documents — the wall, each window's surround, the elevator's surround
            // and the clock's case — are one unit, generated whole or not drawn at all.
            const docs = scene.band_docs === null ? null : themeUris(scene.band_docs.asset, scene.band_docs.theme, scene.band_docs.docs);
            const at = (i) => (docs === null ? null : { href: docs[i], rect: scene.band_docs.docs[i].rect, cls: scene.band_docs.docs[i].fn });
            const drawDoc = (d) => {
                if (d !== null) {
                    art(g, d.href, d.rect, scene.band_docs.asset, d.cls);
                }
            };

            node('rect', { x: band.x, y: band.y, width: band.w, height: band.h, class: 'wall' }, g);
            drawDoc(at(0));

            // The glazing and its sky (A17) — the night's stars and moon in it — are the painter's on every theme; each
            // window's surround is drawn over its glazing.
            band.windows.forEach((w, i) => {
                node('rect', { x: w.x, y: w.y, width: w.w, height: w.h, rx: 4, class: `window sky-${w.sky ?? 'unset'}` }, g);

                for (const mark of skyMarks(w, w.sky, i, band.windows.length)) {
                    node('path', { ...mark, class: 'night-sky' }, g);
                }

                drawDoc(at(1 + i));
            });

            // The two-door elevator: its surround is the theme's, its leaves the painter's, in the building's
            // door colours — the ride's while a ride holds them (§ 4.5, card#11795), else opening only inside an
            // A1 or A2 walk (§ 4.2, card#9566). The elevator is a CONTROL: a button over its surround, which
            // rides (§ 4.5) — `aria-disabled` while a ride is in flight, when the screen refuses the press.
            const e = band.elevator;
            const riding = scene.ride !== null && scene.ride !== undefined;
            const leaves = riding
                ? rideLeaves(scene.ride)
                : (scene.doors ?? []).length === 0 ? null : `animation:${leafAnimation(scene.doors, 1000 / scene.loop_fps)}`;
            // The theme's surround first: the control — its leaves and its hit area — is drawn over it, so a press
            // anywhere on the surround reaches the control rather than the image under it.
            drawDoc(at(1 + band.windows.length));

            // ⛔ THE CAB BEHIND THE LEAVES (card#12052): `drawCabInterior()`'s room fitted to the doorway and clipped to it,
            // over the surround's recess and under the leaves, so whenever they open — a ride's or a walk's — the cab is
            // seen inside. It is scenery: drawn once with the band, still, and nothing in the scene says it is there. Its
            // colours are the dialog's cab's — the house theme's elevator palette (`cabPalette()`), the sheet's door frame
            // and lamp (`.band-cab`) with none.
            const palette = cabPalette();
            const inside = node('g', {
                class: 'band-cab',
                'aria-hidden': 'true',
                style: palette === null ? null : `--cab-frame:${palette.frame};--cab-lamp:${palette.lamp}`,
            }, g);
            const doorway = { x: e.x, y: e.y, w: e.w, h: e.h };

            cabLayer = clippedTo(inside, node('defs', {}, inside), doorway, 'band-cab');
            drawCabInterior(cabLayer, doorway, 'band-cab', LANDING);

            const control = node('g', {
                class: 'elevator',
                'data-key': 'elevator',
                tabindex: 0,
                role: 'button',
                'aria-label': ELEVATOR_NAME,
                'aria-disabled': riding ? 'true' : null,
            }, g);

            onPress(control, ride);

            // The two leaves meet at the seam, each edged in the door's edge colour: the seam is theirs, so it opens with them.
            const left = node('rect', { x: e.x, y: e.y, width: e.seam - e.x - 1, height: e.h, rx: 3, class: 'elevator-leaf left', style: leaves }, control);
            const right = node('rect', { x: e.seam + 1, y: e.y, width: e.x + e.w - e.seam - 1, height: e.h, rx: 3, class: 'elevator-leaf right', style: leaves }, control);

            if (!riding && leaves !== null) {
                walkLeaves = [left, right];
            }
            // The control's hit area is the surround — frame, header and call buttons — over everything in it.
            node('rect', { x: e.surround.x, y: e.surround.y, width: e.surround.w, height: e.surround.h, class: 'elevator-hit' }, control);

            // The clock: its case is the theme's; its hands and its unset treatment are the painter's (A17),
            // over a plain face that is what is left when the case is not drawn.
            const c = band.clock;
            const cx = c.x + c.w / 2;
            const cy = c.y + c.h / 2;
            const cased = docs !== null;

            drawDoc(at(2 + band.windows.length));

            const face = node('g', {
                class: ['clock', c.set ? null : 'unset', cased ? 'cased' : null].filter(Boolean).join(' '),
                role: 'img',
                'aria-label': c.set ? c.text : 'clock not set',
            }, g);

            node('circle', { cx, cy, r: c.w / 2, class: 'clock-face' }, face);

            if (c.set) {
                node('line', { x1: cx, y1: cy, x2: cx, y2: cy - c.w * 0.25, class: 'hand hour', transform: `rotate(${c.hour_angle_deg} ${cx} ${cy})` }, face);
                node('line', { x1: cx, y1: cy, x2: cx, y2: cy - c.w * 0.4, class: 'hand minute', transform: `rotate(${c.minute_angle_deg} ${cx} ${cy})` }, face);
            }

            // card#12241: THE BIRD PORTAL — the birdhouse on its bracket right of the clock, on every floor,
            // its hole painted with the windows' sky. Still: no idle motion, and nothing in the scene says
            // it is there but the frame (COORD-STORE.md § 6.1).
            if (band.portal !== undefined && band.portal !== null) {
                shapes(node('g', { class: 'portal', role: 'img', 'aria-label': 'the bird portal' }, g),
                    birdhouseShapes(band.portal, band.portal.sky));
            }
        }

        if (scene.slab !== null) {
            node('rect', { x: scene.slab.x, y: scene.slab.y, width: scene.slab.w, height: scene.slab.h, class: 'slab' }, svg);
        }

        // ⛔ THE FLOOR NEVER DRAWS A TILE's IMAGE (FLOOR.md § 10.6 item 6). Each grid in the scene's order — the
        // hallway's, then each room's — is its flat `--scene-floor` fill, its theme's plane over it (the floor,
        // the light, the accent region, the walls and the landing), its desks' rugs, the sunlight
        // over them, then the standing pieces placed on it, each its theme's document at its tile's cell rect, in tile order.
        const tiles = node('g', { class: 'tiles' }, svg);

        for (const [n, plane] of scene.planes.entries()) {
            node('rect', { x: plane.x, y: plane.y, width: plane.w, height: plane.h, class: 'plane' }, tiles);

            if (plane.doc !== null) {
                const uris = themeUris(plane.doc.asset, plane.doc.theme, [plane.doc]);

                if (uris !== null) {
                    art(tiles, uris[0], plane, plane.doc.asset, 'theme-plane');
                }
            }

            for (const rug of scene.rugs.filter((r) => r.room === plane.install_id)) {
                const uris = themeUris(rug.doc.asset, rug.doc.theme, [rug.doc]);

                if (uris !== null) {
                    art(tiles, uris[0], rug, rug.doc.asset, 'theme-rug');
                }
            }

            // The sunlight lies ON this floor and its rugs, under everything standing on them: each patch in a viewport of
            // the floor it is seen within, which cuts it at a wall.
            for (const { x0, x1, y0, y1, left, right, within: r } of scene.daylight.filter((p) => p.plane === n)) {
                const seen = node('svg', { x: r.x, y: r.y, width: r.w, height: r.h, viewBox: `${r.x} ${r.y} ${r.w} ${r.h}`, class: 'sunlight' }, tiles);

                node('polygon', { points: `${x0},${y0} ${x1},${y0} ${x1 + right},${y1} ${x0 + left},${y1}`, fill: 'url(#sunlight)' }, seen);
            }

            for (const piece of scene.scenery.filter((p) => p.room === plane.install_id)) {
                const uris = themeUris(piece.doc.asset, piece.doc.theme, [piece.doc]);

                if (uris !== null) {
                    // card#13033: a restroom door set into a side wall is drawn at its drawing box over the wall.
                    art(tiles, uris[0], piece.draw ?? piece, piece.doc.asset, `scenery ${piece.kind}`);
                }
            }
        }

        // card#12786 (FLOOR.md § 6.7 items 2 and 4): EACH RESTROOM DOOR's OCCUPANT, LEAF AND FIELD — the painter's, at the
        // scene's rects, over the theme's frame and recess: the recess clip a visitor inside is drawn in, the leaf in the
        // building's door colours hinged at its left jamb, and the slider's field — a green field with a ring for vacant, a
        // red one with a bar for occupied, shape as well as colour, never a word. Their motion is the holder's timeline in
        // frames from `doors_at`, as sampled steps, pinned to that instant as the elevator's leaves are.
        //
        // card#13033 — a door set into a SIDE wall: its leaf is a BAR over the doorway in the wall, sliding into the wall
        // toward the back jamb (the doorway's far end), and it covers nobody, so its visitor stands at the threshold in the
        // floor stack and FADES where a back door's leaf covers it: the door answers, for each visitor, its opacity through
        // that visitor's `inside` legs as the leaf's own level at every frame (`fadeRuns()`), from the leaf's own runs —
        // so the walker is hidden on exactly the frames the leaf is shut, whichever exit timeline the holder handed it.
        const restroomAt = [];
        const doorNodes = [];
        const doorFrameMs = 1000 / scene.loop_fps;
        const ms = (f) => (f * doorFrameMs) / 1000;

        for (const [n, d] of (scene.restroom_doors ?? []).entries()) {
            const side = d.facing !== 'back';
            // a back door's recess clip, under its leaf, where its visitor inside is drawn
            const clip = side ? null : clippedTo(tiles, node('defs', {}, tiles), d.recess, `restroom-${n}`);
            const leaf = node('g', { class: side ? 'restroom-leaf restroom-bar' : 'restroom-leaf' }, tiles);
            const field = node('g', { class: 'restroom-field', 'aria-hidden': 'true' }, tiles);
            const vacant = node('g', { class: 'restroom-vacant' }, field);
            const occupied = node('g', { class: 'restroom-occupied' }, field);
            const r = d.field;

            if (side) {
                node('rect', { x: d.bar.x, y: d.bar.y, width: d.bar.w, height: d.bar.h, rx: 1 }, leaf);
            } else {
                node('rect', { x: d.recess.x, y: d.recess.y, width: d.recess.w, height: d.recess.h, rx: 1.5 }, leaf);
                node('circle', { cx: d.recess.x + d.recess.w - 7, cy: d.recess.y + d.recess.h * 0.55, r: 2 }, leaf);
            }

            node('rect', { x: r.x, y: r.y, width: r.w, height: r.h, rx: 2 }, vacant);
            node('circle', { cx: r.x + r.w / 2, cy: r.y + r.h / 2, r: Math.min(r.w, r.h) * 0.27, class: 'restroom-field-mark' }, vacant);
            node('rect', { x: r.x, y: r.y, width: r.w, height: r.h, rx: 2 }, occupied);
            node('path', { d: `M ${r.x + r.w * 0.28} ${r.y + r.h / 2} H ${r.x + r.w * 0.72}`, class: 'restroom-field-mark' }, occupied);

            // The leaf's openness, a step per frame (0 shut … 4 open): its level after every move as its base, and one run
            // per frame range whose level differs from it.
            const marks = [...new Set([0, ...d.leaf.flatMap((m) => Array.from({ length: m.frames + 1 }, (_, k) => m.start + k)).filter((f) => f > 0)])].sort((a, b) => a - b);
            const final = leafLevel(d.leaf, Infinity);
            const step = (v) => Math.round(v * 4);
            const levels = marks.map((f, i) => ({ from: f, to: marks[i + 1] ?? f, level: step(leafLevel(d.leaf, i + 1 < marks.length ? (f + marks[i + 1]) / 2 : f)) }))
                .filter((x) => x.to > x.from);
            const leafRuns = levels.filter((x) => x.level !== step(final));
            const motion = side ? { name: 'restroom-bar', scale: 'scaleY' } : { name: 'restroom-leaf', scale: 'scaleX' };

            leaf.setAttribute('style', `transform:${motion.scale}(${1 - (step(final) / 4) * (1 - LEAF_OPEN)})`
                + (leafRuns.length === 0 ? '' : `;animation:${leafRuns.map((x) => `${motion.name}-${x.level} ${ms(x.to - x.from)}s linear ${ms(x.from)}s`).join(',')}`));

            // A side door's visitor's opacity through `windows` (its `inside` legs, in this door's frames): the leaf's level
            // on every frame range of them where the leaf is not fully open, full opacity everywhere else.
            const fadeRuns = (windows) => levels.flatMap((x) => windows.map(([a, b]) => ({ from: Math.max(a, x.from), to: Math.min(b, x.to), level: x.level })))
                .filter((x) => x.to > x.from && x.level < 4);

            restroomAt.push({ at: d.threshold, clip, fadeRuns: side ? fadeRuns : null });

            if (d.occupied.length > 0) {
                const runsOf = (name) => d.occupied.map((o) => `${name} ${ms(o.frames)}s linear ${ms(o.start)}s`).join(',');

                occupied.setAttribute('style', `animation:${runsOf('walker-shown')}`);
                vacant.setAttribute('style', `animation:${runsOf('restroom-hide')}`);
            }

            doorNodes.push(leaf, vacant, occupied);
        }

        for (const d of scene.decorative) {
            node('ellipse', {
                cx: d.glow.cx,
                cy: d.glow.cy,
                rx: d.glow.rx,
                ry: d.glow.ry,
                class: d.motion ? `decor decor-${d.decoration} decor-moving` : `decor decor-${d.decoration}`,
                style: d.motion ? `animation-duration:${d.cycle_ms / 1000}s` : null,
            }, tiles);
        }

        // ⛔ THE FLOOR STACK (§ 6.2's walk note item 9, card#12194): the desks in the scene's order — never re-sorted, so
        // § 10.4 item 3's draw order and the keyboard's tab order hold — with each walker's floor element placed among
        // them by its feet's depth (`floorStackOrder()`). Desk nodes are made here and never re-inserted afterwards.
        const desks = node('g', { class: 'desks' }, svg);

        drawnInterns = new Set();
        stepping = [];
        actSlots = new Map();
        laptopFades = new Map(scene.effects.filter((fx) => fx.animation_id === 'A24' && fx.frames > 0 && typeof fx.intern_key === 'string')
            .map((fx) => [fx.intern_key, fx]));

        const deskNodes = new Map(scene.desks.map((desk) => [desk.key, paintDesk(desks, desk)]));

        for (const key of documents.keys()) {
            if (!drawnDocuments.has(key)) {
                documents.delete(key);
            }
        }

        if (scene.strip !== null) {
            text(svg, scene.strip.header, 'strip-header');
        }

        pinned = [];
        starts = new Map();

        // § 6.2's walk note item 10 (card#12450): a walk's leaves are in frames from `scene.doors_at`, the render's instant
        // on the page's clock, and are pinned to it on the timeline as a walker is to its own start — so the leaves open on
        // the frame the walker's cab leg does, however long the scene took to build and the browser to lay the paint out.
        if (walkLeaves !== null && Number.isFinite(scene.doors_at)) {
            pinned.push({ key: null, elapsed_ms: 0, nodes: walkLeaves, began: performance.now() - (clock.now() - scene.doors_at) });
        }

        const effectsLayer = node('g', { class: 'effects' }, svg);
        // card#12786: a door's leaf and field pinned to the render's instant, as the elevator's leaves are — and, card#13033,
        // each side door's visitor's fade with them, on the same instant.
        const doorsBegan = Number.isFinite(scene.doors_at) ? performance.now() - (clock.now() - scene.doors_at) : null;

        if (doorNodes.length > 0 && doorsBegan !== null) {
            pinned.push({ key: null, elapsed_ms: 0, nodes: doorNodes, began: doorsBegan });
        }

        // card#12786: beside the stack and the cab, the door whose threshold an `inside` leg stands at — a back door's recess
        // clip, or (card#13033) a side door's `fade()`: a group under `parent` carrying the visitor's opacity through its
        // `legs`, those legs moved into the door's frames (an effect's frame `f` is the door's `f + (started_at − doors_at)`
        // ÷ the frame), pinned to the door's instant beside its leaf.
        const walkers = paintEffects(effectsLayer, scene.effects, Object.assign({ stack: desks, cab: cabLayer }, {
            restroom: (at) => {
                const door = restroomAt.find((x) => x.at !== null && x.at.x === at.x && x.at.y === at.y);
                const fade = (parent, fx, legs) => {
                    const shift = (fx.started_at - scene.doors_at) / doorFrameMs;
                    const runs = door.fadeRuns(legs.map((l) => [l.start + shift, l.start + l.frames + shift]));
                    const g = node('g', {
                        class: 'restroom-fade',
                        style: runs.length === 0 ? null : `animation:${runs.map((x) => `restroom-fade-${x.level} ${ms(x.to - x.from)}s linear ${ms(x.from)}s`).join(',')}`,
                    }, parent);
                    const pin = doorsBegan === null ? null : { key: null, elapsed_ms: 0, nodes: [g], began: doorsBegan };

                    if (pin !== null) {
                        pinned.push(pin);
                    }

                    return { node: g, pin };
                };

                return door === undefined ? null : { clip: door.clip, fade: door.fadeRuns === null ? null : fade };
            },
        }));

        evictInterns();

        const depths = scene.desks.map((desk) => ({ key: desk.key, depth_y: desk.depth_y }));
        const deskNode = (key) => deskNodes.get(key);

        // Each walker where its feet stand at this instant, before the drawing is in the document.
        stack(desks, depths, deskNode, walkers, performance.now(), false);

        host.replaceChildren(svg);
        pinEffects();

        // The desk the keyboard was on, rebuilt; a desk the render removed leaves focus on the drawing
        // itself, where the camera's keys still reach, rather than dropping it to the page's body.
        // Known limit: focus lands on a freshly drawn desk at every repaint, so a screen reader may
        // announce the focused desk again after each update (untested with a screen reader). The
        // upstream fix is keyed reuse of desk nodes here — reconcile desks by `data-key` instead of
        // rebuilding the <svg> — which keeps the focused node itself and makes this restore unneeded.
        if (focusedKey !== null) {
            (svg.querySelector(`[data-key="${CSS.escape(focusedKey)}"]`) ?? host).focus({ preventScroll: true });
        }

        // ⛔ ONE LOOP, ONE CLOCK (card#12194): § 6.2's held loops and the walkers' stride and depth, at the interval the
        // scene carries — one interval for the whole floor. Each character steps through its OWN held loop — a walker's
        // walk, a sleeper's pulse after its still — so a loop of one length never draws another drawing's frames, from the
        // offset it was pushed with: the seat's own for a held loop, 0 for a walk. The loop is `uris[loopFrom ..]`
        // (§ 10.4 item 4), so the still never steps. A walker strides only inside its walk legs and stands at its phase-0
        // frame outside them, its time `performance.now() − began` — the origin its pinned animations read.
        const walking = walkers.length > 0;
        const interval = scene.desks.map((d) => [d.held, d.interns_held]).flat().find((h) => h?.motion)?.frame_interval_ms ?? (walking ? 1000 / scene.loop_fps : null);

        if ((stepping.length > 0 || walking) && interval !== null) {
            let tick = 0;

            loop = setInterval(() => {
                tick += 1;

                const now = performance.now();

                for (const [el, uris, loopFrom, offset, window = null] of stepping) {
                    if (window !== null && !strides(window, now)) {
                        el.setAttribute('href', uris[loopFrom]);

                        continue;
                    }

                    el.setAttribute('href', uris[loopFrom + ((tick + offset) % (uris.length - loopFrom))]);
                }

                // The depth reconcile: a walker whose place in the order changed is moved and re-pinned. A browser
                // that cannot pin moves none — a move would restart its glide with nothing to put it back.
                if (walking && canPin()) {
                    stack(desks, depths, deskNode, walkers, now, true);
                }
            }, interval);
        }
    }

    /** Whether a walker strides at `now`: inside its walk leg, on its pinned origin. */
    function strides(window, now) {
        const t = now - window.entry.began;

        return t >= window.from_ms && t < window.to_ms;
    }

    /**
     * Each walker's floor element placed in the floor stack where `floorStackOrder()` puts it at `now`: before the
     * desk or walker that follows it in that order. Only a walker whose next sibling is wrong is moved, from the back
     * of the order forward, so every walker ends immediately before its successor and the desks — never moved — keep
     * their order. A moved node is removed and re-inserted, which restarts its animations, so when the drawing is live
     * (`repin`) every move is followed by `pin()` (card#12194's design r3 MJ2).
     */
    function stack(layer, depths, deskNode, walkers, now, repin) {
        const order = floorStackOrder(depths, walkers.map((w) => ({ key: w.key, y: pointAt(w.fx, now - w.entry.began).y, walker: w })));
        const nodeOf = (o) => (o === undefined ? null : o.kind === 'desk' ? deskNode(o.key) : o.item.walker.node);

        for (let i = order.length - 1; i >= 0; i--) {
            if (order[i].kind !== 'walker') {
                continue;
            }

            const el = order[i].item.walker.node;
            const next = nodeOf(order[i + 1]);

            if (el.nextSibling !== next) {
                layer.insertBefore(el, next);

                if (repin) {
                    // its own animations, and (card#13033) a side door's fade on it, pinned to the door's instant
                    for (const entry of [order[i].item.walker.entry, ...order[i].item.walker.pins]) {
                        pin(entry);
                    }
                }
            }
        }
    }

    /** The 1 s tick: the desks' text re-read, nothing else re-drawn (§ 2.5). */
    function refresh(scene) {
        if (svg === null || scene === null) {
            return;
        }

        for (const desk of scene.desks) {
            desk.elements.forEach((e, i) => {
                if (typeof e.text !== 'string') {
                    return;
                }

                const id = `${desk.key}:${i}`;
                const nodes = [...svg.querySelectorAll(`[data-id="${CSS.escape(id)}"]`)];
                const lines = e.lines ?? [e];

                if (nodes.length === 0) {
                    return;
                }

                if (nodes.length === lines.length) {
                    nodes.forEach((n, j) => {
                        n.textContent = lines[j].text;
                    });

                    return;
                }

                // A wrapped text whose line count moved with its words (an age ticking on the screen, card#12446):
                // its lines re-drawn where they stood.
                const parent = nodes[0].parentNode;
                const after = nodes[nodes.length - 1].nextSibling;

                for (const n of nodes) {
                    n.remove();
                }

                for (const n of textLines(parent, e, id)) {
                    parent.insertBefore(n, after);
                }
            });
        }
    }

    /** The house theme's elevator palette — `{frame, lamp}` — or `null` when that theme did not load. */
    function cabPalette() {
        return themes[house]?.PALETTE?.elevator ?? null;
    }

    return {
        paint,
        swapProps,
        refresh,
        view,
        paintCab,
        // The page's dialog in this painter's house theme — `cabTheme()` with the palette this painter holds.
        cabTheme: (el) => cabTheme(el, cabPalette()),
    };
}
