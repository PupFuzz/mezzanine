/**
 * THE ONE TIME CONVERTER — every instant a page of this product shows goes through this file: the
 * floor and the lobby through `clockTime()`, the server-rendered pages through `dateTimeLabel()`
 * (`local-times.js` rewrites each `<time data-utc>` the server emitted).
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⚠ ONE COPY. The lobby, the drill-down and the age readouts import it from here: a second copy of one
 * behaviour is a defect rather than a style choice — the first thing two copies do is agree with each
 * other until one of them is edited. Anything another screen needs of the wire's clock belongs here too.
 *
 * ⛔ THE VIEWER'S BROWSER ZONE, AND NOTHING ELSE (card#9446, the operator's ruling of 2026-09-14).
 * Storage and the wire stay UTC; the server emits UTC only; the zone an instant is SHOWN in is
 * whatever `Intl.DateTimeFormat().resolvedOptions().timeZone` says in the viewer's own browser.
 * There is no stored per-user zone, no picker and no setting, and none is to be added here. With
 * JavaScript off the server's labelled UTC text stays on the page.
 *
 * ⛔ ONE CONVERTER IS GUARDED BY PATTERN. `Tests\Feature\Support\EveryTimeGoesThroughTheConverterTest`
 * scans the shipped client, the views and the controllers and reds on the raw-print shapes it names
 * (its docblock says which shapes it cannot see). What THIS file does with a zone is
 * `Tests\Feature\Support\TheConverterShowsTheViewersZoneTest`'s.
 *
 * The optional `zone` argument every export takes is an IANA zone name for the tests that pin one;
 * every shipped caller leaves it out, which is the browser's own zone.
 */

import { wireMs } from './duration.js';

/** The fields each reading of an instant is made of, by name. */
const FIELDS = {
    stamp: {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
        timeZoneName: 'shortOffset',
    },
    calendar: {
        weekday: 'short',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
    },
};

/** One formatter per reading and zone: the floor re-renders its stamps every second. */
const formatters = new Map();

function read(fields, ms, zone) {
    const key = `${fields} ${zone ?? ''}`;
    let format = formatters.get(key);

    if (format === undefined) {
        format = new Intl.DateTimeFormat('en-GB', { timeZone: zone, ...FIELDS[fields] });
        formatters.set(key, format);
    }

    return Object.fromEntries(format.formatToParts(new Date(ms)).map(({ type, value }) => [type, value]));
}

function parts(ms, zone) {
    const out = read('stamp', ms, zone);

    // ICU writes a zero offset `GMT` or `GMT+0`; it is UTC, and the server's own label says so.
    out.zone = /^GMT(\+0)?$/.test(out.timeZoneName) ? 'UTC' : out.timeZoneName;

    return out;
}

/**
 * `HH:MM:SS` in the viewer's zone, out of an `rfc3339_ms` wire instant (D2 § 8.2.1) — the form
 * `docs/design/FLOOR.md § 2.4` publishes for every *as of HH:MM:SS* stamp, § 4.1's *membership as
 * of*, § 5.7's coordination receipt stamps, and a seat-clock claim (which stays labelled *seat
 * clock* by its caller: the label names whose clock made the claim, not the zone it is shown in).
 *
 * ⛔ IT IS NOT A DURATION AND NEVER BECOMES ONE. § 2.4 draws that line itself — "a timestamp is
 * not a duration" — and the ages beside these stamps are `duration.js`'s.
 *
 * ⛔ AN UNZONED VALUE IS NOT GUESSED AT. The instant is read by `wireMs()`, which admits the
 * `Z`-designated wire spelling only, so the store's own spelling (`2026-08-23 14:23:14.201`) cannot
 * be shown in the wrong zone with confidence.
 *
 * `null` for a null or unreadable value — the caller applies its own section's absence render,
 * and NEVER a zero, an epoch, or the string "null".
 */
export function clockTime(wireTime, zone) {
    const ms = wireMs(wireTime);

    return ms === null ? null : clockTimeAt(ms, zone);
}

/**
 * `clockTime()`'s form for an instant the page read off the browser's own clock, which no wire value carries.
 *
 * @param {number} ms milliseconds since the epoch
 */
export function clockTimeAt(ms, zone) {
    const p = parts(ms, zone);

    return `${p.hour}:${p.minute}:${p.second}`;
}

/**
 * `YYYY-MM-DD HH:MM:SS GMT±H[:MM]` in the viewer's zone — a server-rendered page's instant, which
 * carries its date and its own offset label because a console row can be months old and on the
 * other side of a daylight-saving change from today. A zero offset is labelled `UTC`, which is the
 * server's own JavaScript-off label for the same text. `null` for an unreadable value.
 */
export function dateTimeLabel(wireTime, zone) {
    const ms = wireMs(wireTime);

    if (ms === null) {
        return null;
    }

    const p = parts(ms, zone);

    return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second} ${p.zone}`;
}

/**
 * The viewer's zone as an offset label at one instant — `GMT+5:30`, `GMT-4`, or `UTC` — the label a
 * page that shows bare `HH:MM:SS` stamps says once (`local-times.js`'s `data-zone-note`).
 *
 * @param {number} ms the instant the label is true at, milliseconds since the epoch
 */
export function zoneLabel(ms, zone) {
    return parts(ms, zone).zone;
}

/**
 * An instant as a calendar says it in the viewer's zone, for the words of a chart — `{weekday: 'Sat', day: '27',
 * month: 'Dec', year: '2026', hour: '14', minute: '05'}`. A date with no time (`2026-12-14`, a day the server named) is
 * the same day in every zone: it is read here at midnight in `UTC`.
 *
 * @param {number} ms milliseconds since the epoch
 */
export function calendarParts(ms, zone) {
    const { weekday, day, month, year, hour, minute } = read('calendar', ms, zone);

    return { weekday, day, month, year, hour, minute };
}

/** The IANA name of the viewer's zone, for the one read that groups by the viewer's own days (`GET /api/stats/series`). */
export function viewerZone() {
    return new Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** An instant as the wire writes it (`rfc3339_ms`, D2 § 8.2.1), for a request that names one. */
export function wireAt(ms) {
    return new Date(ms).toISOString();
}
