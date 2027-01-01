// Drives `wire/clock.js` — the one time converter (card#9446) — over the cases on stdin, under the
// module directory named by argv[2] (the shipped `public/js`). Each case is
// `[wire, zone]`; a null zone is the runtime's own, which is `TZ` under node and the browser's on a page.
import { readFileSync } from 'node:fs';

const { calendarParts, clockTime, dateTimeLabel, viewerZone, wireAt, zoneLabel } = await import(`${process.argv[2]}/wire/clock.js`);
const payload = JSON.parse(readFileSync(0, 'utf8'));
const zone = (z) => (z === null ? undefined : z);

process.stdout.write(JSON.stringify({
    cases: payload.cases.map(([wire, z]) => ({
        clock: clockTime(wire, zone(z)),
        label: dateTimeLabel(wire, zone(z)),
    })),
    calendar: (payload.calendar ?? []).map(([ms, z]) => Object.values(calendarParts(ms, zone(z))).join(' ')),
    viewer_zone: viewerZone(),
    wire: (payload.calendar ?? []).map(([ms]) => wireAt(ms)),
    zone_label: zoneLabel(payload.zone_at_ms, zone(payload.zone)),
}));
