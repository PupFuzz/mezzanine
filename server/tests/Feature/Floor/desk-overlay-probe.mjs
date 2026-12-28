/**
 * THE NAME TAGS AND THE PEEK CARD — `floor/desk-tags.js`'s figures, and `floor/desk-overlay.js` over a stand-in stage whose
 * desks are made again on every paint, as the 2-D painter makes them. `node`, no dependencies. Driven by
 * `Tests\Feature\Floor\TheDesksAreReadableAtAnyZoomTest`.
 *
 * argv[2]: the floor's module directory (the shipped `public/js/floor`, or a mutated copy's). stdin: JSON
 * `{ "modes": {<name>: [<zoom>, <desk width>]}, "places": {<name>: [<desk>, <stage>, <card>]}, "seats": [<seat object>, …],
 *    "lost": <the seat id the page could not re-read>, "walks": {<name>: [<step>, …]} }`.
 * stdout: JSON `{ "modes": {<name>: mode}, "places": {<name>: {left, top}}, "covers": <the tag's middle is inside the drawn
 * nameplate and chip together>, "tags": {<seat id>: [<its words>, <its tier>]}, "layer": [<mode>, <transform>, <zoom property>],
 * "left": <the tags once one desk has gone>, "walks": {<name>: [<after each step, `null` or [<name on the card>, <it stands
 * beside that desk>]>, …]} }`.
 *
 * ⛔ The events are fired by hand: that a browser fires `pointerover` and `focusin` so is not modelled.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Element } from './fake-floor-page.mjs';

const dir = process.argv[2];
const { modes, places, seats, lost, walks } = JSON.parse(readFileSync(0, 'utf8'));
const load = (path) => import(pathToFileURL(join(dir, path)).href);
const { PEEK_GAP, peekPlace, tagMode, tagPlace } = await load('desk-tags.js');
const { deskPeek, deskTags } = await load('desk-overlay.js');
const { deskRects } = await load('desk-layout.js');
const { rosterModel } = await load('../desk/roster.js');

const each = (cases, answer) => Object.fromEntries(Object.entries(cases).map(([name, given]) => [name, answer(given)]));
const document = { createElement: (name) => new Element(name) };
const { rows } = rosterModel({
    seats, nowMs: Date.parse('2026-08-23T14:41:10Z'), picture: 'live', composed: true, isConfirmed: ({ seat_id: id }) => id !== lost, hrefOf: (id) => id,
});
const BOX = { w: 440, h: 276 };
const desks = rows.map(({ key }, i) => ({ key, box: { x: 500 * i, y: 40, ...BOX } }));

function covers() {
    const place = tagPlace(desks[1].box);
    const { plate, chip } = deskRects({ width: BOX.w, height: BOX.h }, { w: 0, h: 0 });
    const [x, y] = [place.x - desks[1].box.x, place.y - desks[1].box.y];

    return x > plate.x && x < plate.x + plate.w && y > plate.y && y < chip.y + chip.h;
}

const box = new Element('div');
const tags = deskTags(document, box);

tags.paint(rows, desks);
tags.show({ x: 30, y: 10, zoom: 0.5 });

const layer = box.children[0];
const words = () => Object.fromEntries(layer.children.map((tag) => [tag.dataset.key, [tag.children.map((part) => part.textContent).filter(Boolean).join(' '), tag.dataset.tier]]));
const worn = { tags: words(), layer: [box.dataset.mode, layer.style.transform, layer.style['--floor-zoom']] };

tags.paint(rows, desks.slice(1));

/** One walk of the mouse, the keyboard and the page over a new stage. */
function walk(steps) {
    const stage = new Element('div');
    const card = new Element('div');
    let paints = 0;
    let standing = [];
    let painted = rows;
    let peek = null;

    stage.box = { left: 0, top: 100, right: 1400, bottom: 800 };
    card.hidden = true;

    const drawnDesk = (key) => standing.find((desk) => desk.getAttribute('data-key') === key) ?? null;
    /** Every desk made again, further along: a card that kept its old place no longer stands beside its desk. */
    const paint = (listed) => {
        paints += 1;
        painted = listed;
        standing = listed.map(({ key }, i) => {
            const desk = new Element('g');

            desk.setAttribute('data-key', key);
            desk.box = { left: 60 + 300 * i + 10 * paints, top: 200, right: 260 + 300 * i + 10 * paints, bottom: 400 };

            return desk;
        });
        peek.paint(listed);
    };
    const fire = (type, desk, more = {}) => {
        for (const listener of stage.listeners[type]) {
            listener({ target: desk ?? stage, pointerType: 'mouse', buttons: 0, relatedTarget: null, ...more });
        }
    };
    const [one, two] = ['one', 'two'].map((name) => rows.find((row) => row.name === name).key);
    const does = {
        'mouse on one': () => fire('pointerover', drawnDesk(one)),
        'mouse on two': () => fire('pointerover', drawnDesk(two)),
        'mouse off one': () => fire('pointerout', drawnDesk(one)),
        'touch on one': () => fire('pointerover', drawnDesk(one), { pointerType: 'touch' }),
        'keyboard on one': () => { drawnDesk(one).focusVisible = true; fire('focusin', drawnDesk(one)); },
        'keyboard off one': () => fire('focusout', drawnDesk(one)),
        'a press focuses one': () => fire('focusin', drawnDesk(one)),
        repaint: () => paint(painted),
        'repaint, focus put back': () => peek.during(() => {
            fire('focusout', drawnDesk(one));
            paint(painted);
            drawnDesk(one).focusVisible = true;
            fire('focusin', drawnDesk(one));
        }),
        'one goes': () => paint(painted.filter(({ key }) => key !== one)),
        'the viewer moves the camera': () => peek.moved(false),
        'the camera follows the keyboard': () => { drawnDesk(one).box.left -= 30; drawnDesk(one).box.right -= 30; peek.moved(true); },
        dismiss: () => peek.dismiss(),
    };

    peek = deskPeek(document, stage, card, drawnDesk, () => null);
    paint(rows);

    return steps.map((step) => {
        does[step]();

        if (card.hidden) {
            return null;
        }

        const name = card.children.find((part) => part.getAttribute('class') === 'roster-name').textContent;
        const desk = drawnDesk(rows.find((row) => row.name === name).key);

        return [name, desk !== null && card.style.left === `${desk.box.right + PEEK_GAP}px` && card.style.top === `${desk.box.top - stage.box.top}px`];
    });
}

console.log(JSON.stringify({
    modes: each(modes, (given) => tagMode(...given)),
    places: each(places, (given) => peekPlace(...given)),
    covers: covers(),
    ...worn,
    left: Object.keys(words()),
    walks: each(walks, walk),
}));
