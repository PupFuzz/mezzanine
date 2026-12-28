/**
 * THE ROSTER's MODEL — `desk/roster.js`'s `rosterModel()`, `grouped()` and `dockFor()`, and `wire/camera.js`'s
 * `bringIntoView()` and `uncover()`, asked over the seats, boxes and rects the driving test hands in. `node`, no
 * dependencies, no DOM. Driven by `Tests\Feature\Desk\TheRosterPutsWhoNeedsAPersonFirstTest`.
 *
 * argv[2]: the `desk/` module directory (the shipped one, or a mutated copy's). stdin: JSON
 * `{ "lists": {<name>: { "seats": [<seat object, in desk order>], "lost": [<seat id the page could not re-read>],
 *      "now_ms": n, "picture": <picture>, "composed": bool }},
 *    "docks": {<name>: [<box>, <extent>]},
 *    "moves": {<name>: { "surface": <{width, height}>, "bounds": <rect>, "steps": <how many zoom steps in from the fit>, "rect": <rect>, "inset": <inset>,
 *      "shrunk": <the surface once the desk is in view, {width, height}>, "dragged": <by the viewer then, CSS px> }} }`.
 * stdout: JSON `{ "lists": {<name>: { "header", "rows", "groups": [[<heading>, [<seat id>]]] }}, "docks": {<name>: dock},
 * "moves": {<name>: { "same": <the camera handed back itself>, "zoomed": <its zoom changed>, "centre": <where the rect's
 * middle stands on the surface, CSS px>, "held": <a later render's clamp left it there>, "back": <uncovered, the view it
 * had before, or on a surface that shrank the fit> }} }`.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = process.argv[2];
const { lists, docks, moves } = JSON.parse(readFileSync(0, 'utf8'));
const load = (path) => import(pathToFileURL(join(dir, path)).href);
const { dockFor, grouped, rosterModel } = await load('roster.js');
const { bringIntoView, createCamera, fit, frameOn, panBy, resize, uncover, zoomStep } = await load('../wire/camera.js');

const each = (cases, answer) => Object.fromEntries(Object.entries(cases).map(([name, given]) => [name, answer(given)]));

function list({ seats, lost, now_ms: nowMs, picture, composed }) {
    const model = rosterModel({
        seats, nowMs, picture, composed, isConfirmed: (seat) => !lost.includes(seat.seat_id), hrefOf: (id) => `/floor/aimla/${id}`,
    });

    return { ...model, groups: grouped(model.rows).map(({ heading, rows }) => [heading, rows.map((row) => row.seat_id)]) };
}

const viewOf = ({ x, y, zoom }) => [x, y, zoom].map((n) => Math.round(n * 1000));

function move({ surface, bounds, steps, rect, inset, shrunk = surface, dragged = 0 }) {
    const whole = fit(frameOn(createCamera(surface), bounds));
    const before = steps === 0 ? whole : zoomStep(whole, steps);
    const after = bringIntoView(before, rect, inset);
    const later = frameOn(after, bounds);
    const closing = uncover(dragged === 0 ? resize(after, shrunk) : panBy(resize(after, shrunk), dragged, 0));
    const home = shrunk === surface ? before : fit(resize(before, shrunk));

    return {
        same: after === before,
        zoomed: after.zoom !== before.zoom,
        centre: [(rect.x + rect.w / 2 - after.x) * after.zoom, (rect.y + rect.h / 2 - after.y) * after.zoom].map(Math.round),
        held: JSON.stringify(viewOf(later)) === JSON.stringify(viewOf(after)),
        back: JSON.stringify(viewOf(closing)) === JSON.stringify(viewOf(home)),
    };
}

process.stdout.write(JSON.stringify({
    lists: each(lists, list), docks: each(docks, (given) => dockFor(...given)), moves: each(moves, move),
}));
