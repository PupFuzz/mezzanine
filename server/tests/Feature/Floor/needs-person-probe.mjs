/**
 * WHO NEEDS A PERSON, THE TAB's TITLE AND THE HEADER's LIST — `wire/needs-person.js`, `floor/status-strip.js`'s `picture()`
 * and `floor/attention.js`, asked over the seats, feeds and entries the driving test hands in. `node`, no dependencies; the
 * document is the title and the three elements the writer addresses. Driven by
 * `Tests\Feature\Floor\TheTabTitleCountsWhoNeedsAPersonTest`.
 *
 * argv[2]: the `wire/` module directory (the shipped one, or a mutated copy's); the floor's modules are read from
 * `../floor/` beside it. stdin: JSON
 * `{ "counts": {<name>: [{ "seat": <a D2 § 8.2.1 seat object's members>, "confirmed": <bool> }]},
 *    "titles": {<name>: [<base>, <count>, <picture>]},
 *    "pictures": {<name>: { "feed": <`FleetClient#feed`>, "last_read_ms": <n|null>, "now_ms": <n|null> }},
 *    "places": {<name>: { "seats": [<seat>], "floors": <the composed building> | null }},
 *    "writes": [[<base>, <picture>, [<entry>, …]], …] }`.
 * stdout: JSON `{ "counts": {<name>: n}, "titles": {<name>: text}, "pictures": {<name>: picture}, "places": {<name>: [<entry>]},
 * "assigned": [<each text one `attentionTitle()` assigned to its document's `title` over `writes`, in order>],
 * "headers": [{ "hidden", "pill", "count": <the figure alone, as the pill holds it for a narrow window>, "list": [[<text>, <href>|null]], "kept": <how many of the list's items the last write left> }] }`,
 * `headers` one per write.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Element } from './fake-floor-page.mjs';

const dir = process.argv[2];
const { counts, titles, pictures, places, writes } = JSON.parse(readFileSync(0, 'utf8'));

const { attentionTitle, needingPerson, titleFor } = await import(pathToFileURL(join(dir, 'needs-person.js')).href);
const { picture } = await import(pathToFileURL(join(dir, '..', 'floor', 'status-strip.js')).href);
const { attentionEntries } = await import(pathToFileURL(join(dir, '..', 'floor', 'attention.js')).href);

const each = (cases, answer) => Object.fromEntries(Object.entries(cases).map(([name, given]) => [name, answer(given)]));

const assigned = [];
const page = new Map(['attention', 'attention-count', 'attention-list'].map((id) => [id, new Element(id)]));
const write = attentionTitle({
    set title(text) { assigned.push(text); },
    getElementById: (id) => page.get(id) ?? null,
    createElement: (name) => new Element(name),
});
let items = [];

const headers = writes.map((given) => {
    write(...given);

    const list = page.get('attention-list').children;
    const kept = list.filter((item) => items.includes(item)).length;

    items = [...list];

    return {
        hidden: page.get('attention').hidden,
        pill: page.get('attention-count').textContent,
        count: page.get('attention-count').dataset.count ?? null,
        list: list.map(({ children: [link] }) => [link.textContent, link.getAttribute('href') ?? null]),
        kept,
    };
});

process.stdout.write(JSON.stringify({
    counts: each(counts, (held) => {
        const confirmed = new Map(held.map(({ seat, confirmed: is }, i) => [{ install_id: 'aimla', seat_id: `s-${i}`, ...seat }, is]));

        return needingPerson(confirmed.keys(), (seat) => confirmed.get(seat)).length;
    }),
    titles: each(titles, (given) => titleFor(...given)),
    pictures: each(pictures, (given) => picture(given.feed, given.last_read_ms, given.now_ms)),
    places: each(places, ({ seats, floors }) => attentionEntries(seats, floors, (floor, seatId) => `/floor/${floor.floor}/${seatId}`)),
    assigned,
    headers,
}));
