/**
 * THE HEALTH LINE — `floor/status-strip.js`'s `healthLine()` over the same module's `statusStrip()` and `picture()`, asked
 * the way `floor/floor-page.js` asks it. `node`, no dependencies, no DOM. Driven by
 * `Tests\Feature\Floor\TheHealthLineSaysNormalOnlyWhenItIsTest`.
 *
 * argv[2]: the floor's module directory (the shipped one, or a mutated copy's). stdin: JSON `{ "cases": {<name>: {
 * "feed": <`FleetClient#feed`>, "fleet": <`fleet{}`> | null, "last_read": <wire instant> | null, "now_ms": <n> | null,
 * "discrepancy": <text> | null, "layout_failure": <text> | null, "map_failed": <bool>, "undrawn": <bool>, "art_failed": <bool> }} }`.
 * stdout: JSON `{ "lines": {<name>: {<healthLine()'s answer>, "word": <pillWord()'s>}}, "labels": <PLAIN_LABELS> }`.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = process.argv[2];
const { cases } = JSON.parse(readFileSync(0, 'utf8'));
const load = (path) => import(pathToFileURL(join(dir, path)).href);
const { PLAIN_LABELS, healthLine, picture, pillWord, statusStrip } = await load('status-strip.js');
const { wireMs } = await load('../wire/duration.js');

const lines = Object.fromEntries(Object.entries(cases).map(([name, { now_ms, ...given }]) => {
    const line = healthLine({
        ...given,
        strip: statusStrip(given.feed, given.fleet, { art_failed: given.art_failed }),
        picture: picture(given.feed, wireMs(given.last_read), now_ms),
    });

    return [name, { ...line, word: pillWord(line) }];
}));

process.stdout.write(JSON.stringify({ lines, labels: PLAIN_LABELS }));
