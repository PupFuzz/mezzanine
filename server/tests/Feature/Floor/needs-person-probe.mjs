/**
 * WHO NEEDS A PERSON, AND THE TAB's TITLE — `wire/needs-person.js` and `floor/status-strip.js`'s `picture()`, asked over
 * the seats, feeds and titles the driving test hands in. `node`, no dependencies, no DOM. Driven by
 * `Tests\Feature\Floor\TheTabTitleCountsWhoNeedsAPersonTest`.
 *
 * argv[2]: the `wire/` module directory (the shipped one, or a mutated copy's); `status-strip.js` is read from
 * `../floor/` beside it. stdin: JSON
 * `{ "counts": {<name>: [{ "seat": <a D2 § 8.2.1 seat object's members>, "confirmed": <bool> }]},
 *    "titles": {<name>: [<base>, <count>, <picture>]},
 *    "pictures": {<name>: { "feed": <`FleetClient#feed`>, "last_read_ms": <n|null>, "now_ms": <n|null> }},
 *    "writes": [[<base>, <count>, <picture>]] }`.
 * stdout: JSON `{ "counts": {<name>: n}, "titles": {<name>: text}, "pictures": {<name>: picture},
 * "assigned": [<each text one `attentionTitle()` assigned to its document's `title` over `writes`, in order>] }`.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = process.argv[2];
const { counts, titles, pictures, writes } = JSON.parse(readFileSync(0, 'utf8'));

const { attentionCount, attentionTitle, titleFor } = await import(pathToFileURL(join(dir, 'needs-person.js')).href);
const { picture } = await import(pathToFileURL(join(dir, '..', 'floor', 'status-strip.js')).href);

const each = (cases, answer) => Object.fromEntries(Object.entries(cases).map(([name, given]) => [name, answer(given)]));

const assigned = [];
const write = attentionTitle({ set title(text) { assigned.push(text); } });

for (const given of writes) {
    write(...given);
}

process.stdout.write(JSON.stringify({
    counts: each(counts, (held) => {
        const confirmed = new Map(held.map(({ seat, confirmed: is }) => [seat, is]));

        return attentionCount(confirmed.keys(), (seat) => confirmed.get(seat));
    }),
    titles: each(titles, (given) => titleFor(...given)),
    pictures: each(pictures, (given) => picture(given.feed, given.last_read_ms, given.now_ms)),
    assigned,
}));
