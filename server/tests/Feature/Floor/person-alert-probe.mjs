/**
 * THE PERSON ALERT, DRIVEN — `wire/person-alert.js` over stand-ins for the browser's audio, notifications, storages, lock
 * and window, in one or more tabs of one browser. `node`, no dependencies. What it is told each paint is the shipped
 * `floor/attention.js`'s answer over a stand-in client. Driven by `Tests\Feature\Floor\ThePersonAlertTest`.
 *
 * argv[2]: the `wire/` module directory (the shipped one, or a mutated copy's); the floor's modules are read from
 * `../floor/` beside it. stdin: ignored. stdout: JSON, each case of `CASES` by its name with what it answered, or
 * `{ "threw": <the message> }`.
 *
 * ⛔ WHAT THE STAND-INS MODEL is a browser's rule and no more: a write to `localStorage` is told to every OTHER tab; a lock
 * is granted on a later task, one holder at a time; audio starts only where the tab allows it; and a notification made while
 * one of its tag is open takes that one's place without a sound or a popup, so it is not among those `shown`.
 */

import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { FakeStorage } from '../Support/fake-storage.mjs';
import { Element } from './fake-floor-page.mjs';

const dir = process.argv[2];
const { personAlert } = await import(pathToFileURL(join(dir, 'person-alert.js')).href);
const { attentionEntries, attentionNow } = await import(pathToFileURL(join(dir, '..', 'floor', 'attention.js')).href);

const START_MS = 1_787_000_000_000;
const FLOORS = [{ floor: 'attic', name: 'The Attic', rooms: [{ install_id: 'ops' }] }];

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** An agent waiting for an answer, carrying everything a notification must not say. */
const asking = (seat_id, blocked_since = '2026-08-23T14:20:00.000Z') => ({
    seat_id, install_id: 'ops', render_state: 'blocked', blocked_since,
    task: { title: 'SECRET title' }, last_event: { descriptor: 'SECRET command', purpose: 'SECRET purpose' }, activity: { last_received_at: blocked_since },
});
const stuck = (seat_id, stalled_since = '2026-08-23T14:20:00.000Z', last_received_at = stalled_since) => ({
    ...asking(seat_id), render_state: 'stalled', blocked_since: null, stalled_since, api_error_type: 'SECRET error', activity: { last_received_at },
});

/** One browser: its clock, its `localStorage`, its lock and its notifications, shared by its tabs. */
function browser({ permission = 'default', answer = 'granted', throwing = false, notifying = true, locking = true, storing = true } = {}) {
    const local = new FakeStorage();
    const tabs = [];
    const world = { now: START_MS, asked: 0, shown: [], tray: new Map(), locked: 0 };
    let holding = Promise.resolve();

    class Notification {
        static permission = permission;

        static async requestPermission() {
            world.asked += 1;
            Notification.permission = answer;
        }

        constructor(text, { tag }) {
            if (throwing) {
                throw new TypeError('Illegal constructor');
            }

            Object.assign(this, { text, tag });

            if (!world.tray.has(tag)) {
                world.shown.push(this);
            }

            world.tray.set(tag, this);
        }

        close() {
            this.closed = true;

            if (world.tray.get(this.tag) === this) {
                world.tray.delete(this.tag);
            }
        }
    }

    const locks = { request: (name, held) => { world.locked += 1; holding = holding.then(settle).then(held); } };

    /** One tab: `sounding`, whether it may start audio before a click; `session`, a reloaded tab's kept storage. */
    world.tab = ({ sounding = true, session = new FakeStorage() } = {}) => {
        const listeners = {};
        const mount = new Element('div');
        const tab = { session, notes: 0, went: [], focused: 0, seats: [], floors: FLOORS, lost: [], feed: {} };

        tab.fire = (type) => (listeners[type] ?? []).forEach((heard) => heard({ type }));

        const node = () => ({ connect() {}, frequency: {}, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, stop() {}, start() { tab.notes += 1; } });
        const alert = personAlert({
            audio: class {
                state = 'suspended';

                currentTime = 0;

                async resume() { this.state = sounding ? 'running' : 'suspended'; }

                createOscillator() { return node(); }

                createGain() { return node(); }
            },
            notifications: notifying ? Notification : undefined,
            storage: () => {
                if (!storing) {
                    throw new Error('SecurityError');
                }

                return { getItem: (key) => local.getItem(key), setItem: (key, text) => { local.setItem(key, text); tabs.filter((other) => other !== tab).forEach((other) => other.fire('storage')); } };
            },
            session: () => session,
            locks: locking ? locks : undefined,
            clock: { now: () => world.now },
            doc: { querySelector: (selector) => (selector === '[data-person-alert]' ? mount : null), createElement: (name) => new Element(name) },
            view: {
                addEventListener: (type, heard) => (listeners[type] ??= []).push(heard),
                focus: () => { tab.focused += 1; },
                location: { assign: (href) => tab.went.push(href) },
            },
        });
        const [bell] = mount.children;
        const [, card] = bell.children;
        const [, chime, notify, limits] = card.children;

        /** A press on a switch: a click the window hears first. */
        tab.press = async (button) => { sounding = true; tab.fire('click'); button.dispatch('click'); await settle(); };
        tab.chime = () => tab.press(chime);
        tab.notify = () => tab.press(notify);
        tab.click = () => { sounding = true; tab.fire('click'); };
        tab.on = () => [chime, notify].map((button) => button.getAttribute('aria-checked') === 'true');
        tab.limits = () => limits.textContent;
        tab.name = () => bell.children[0].children[0].textContent;
        /** One paint over the seats the tab holds. */
        tab.paint = async (seats = tab.seats, feed = tab.feed) => {
            tab.seats = seats;
            tab.feed = feed;

            const server = new Date(world.now).toISOString();
            const attention = attentionNow({
                clockOffsetMs: 0,
                membershipAsOf: server,
                readStatus: (key) => ({ missing: tab.lost.includes(key) }),
                seats: new Map(seats.map((seat) => [seat.seat_id, seat])),
                feed: { mode: 'normal', down_cause: null, silent: false, connected: true, last_message: { at: 0, server_time: server }, store: null, refusal: null, signed_out: null, reload_required: false, applied: true, ...feed },
            }, world.now);

            alert.after(attention, attentionEntries(attention.needing, tab.floors, (floor, seatId) => `/floor/${floor.floor}/${seatId}`));
            await settle();
            await settle();
        };
        tabs.push(tab);

        return tab;
    };
    world.texts = () => world.shown.map(({ text }) => text);

    return world;
}

/** What rang and showed: whole chimes, two notes to each, and the notifications' texts. */
const rang = (world, ...tabs) => [tabs.map(({ notes }) => notes / 2), world.texts()];

/** A browser with one tab whose bell is wholly on, which has looked once at a building where nobody needs anyone. */
async function listening(given, tabGiven) {
    const world = browser(given);
    const tab = world.tab(tabGiven);

    await tab.chime();
    await tab.notify();
    await tab.paint([]);

    return [world, tab];
}

const POLLING = { mode: 'down', down_cause: 'silent', silent: true, connected: false };
const NOT_CURRENT = { refusal: { status: 500, error: null } };

const CASES = {
    'off until it is turned on': async () => {
        const world = browser();
        const tab = world.tab();

        await tab.paint([]);
        await tab.paint([asking('bramble')]);
        const before = [tab.on(), tab.name(), world.asked, ...rang(world, tab)];

        await tab.chime();
        await tab.notify();
        await tab.paint();

        return [before, [tab.on(), tab.name(), world.asked, ...rang(world, tab)]];
    },
    'a seat starts waiting while the bell is off': async () => {
        const [world, tab] = await listening();

        await tab.chime();
        await tab.notify();
        await tab.paint([asking('bramble')]);
        await tab.chime();
        await tab.notify();
        await tab.paint();

        return rang(world, tab);
    },
    'the first look': async () => {
        const world = browser();
        const tab = world.tab();

        await tab.chime();
        await tab.notify();
        await tab.paint([asking('bramble')]);

        return rang(world, tab);
    },
    'a seat starts waiting': async () => {
        const [world, tab] = await listening();

        await tab.paint([asking('bramble')]);
        await tab.paint();
        world.now += 60_000;
        await tab.paint();

        return [...rang(world, tab), world.shown.map(({ tag }) => tag)];
    },
    'a seat gets stuck': async () => {
        const [world, tab] = await listening();

        await tab.paint([stuck('bramble')]);

        return rang(world, tab);
    },
    'a seat starts waiting while the page is cut off': async () => {
        const [world, tab] = await listening();

        await tab.paint([asking('fern')]);
        world.now += 60_000;
        await tab.paint([asking('fern')], NOT_CURRENT);
        await tab.paint([asking('fern'), asking('bramble')], {});

        return rang(world, tab);
    },
    'a page that is not current': async () => {
        const [world, tab] = await listening();

        await tab.paint([asking('bramble')], NOT_CURRENT);

        return rang(world, tab);
    },
    'a seat starts waiting while the page polls': async () => {
        const [world, tab] = await listening();

        await tab.paint([asking('bramble')], POLLING);

        return rang(world, tab);
    },
    'no layout held': async () => {
        const [world, tab] = await listening();

        tab.floors = null;
        await tab.paint([asking('bramble'), stuck('fern')]);

        return rang(world, tab);
    },
    'reloaded over the same wait': async () => {
        const [world, tab] = await listening();

        await tab.paint([asking('bramble')]);
        world.now += 60_000;

        const again = world.tab({ session: tab.session });

        await again.paint([asking('bramble')]);

        return rang(world, tab, again);
    },
    'a seat starts waiting while the page reloads': async () => {
        const [world, tab] = await listening();
        const again = world.tab({ session: tab.session });

        await again.paint([asking('bramble')]);

        return rang(world, tab, again);
    },
    'the same seat waits again': async () => {
        const [world, tab] = await listening();

        await tab.paint([asking('bramble')]);
        world.now += 60_000;
        await tab.paint([asking('bramble', '2026-08-23T14:21:00.000Z')]);

        return [...rang(world, tab), [...world.tray.keys()]];
    },
    'the same seat is stuck again': async () => {
        const [world, tab] = await listening();

        await tab.paint([stuck('bramble')]);
        world.now += 60_000;
        await tab.paint([]);
        await tab.paint([stuck('bramble', '2026-08-23T14:21:00.000Z')]);

        return rang(world, tab);
    },
    'something moves on a stuck seat': async () => {
        const [world, tab] = await listening();

        await tab.paint([stuck('bramble')]);
        world.now += 60_000;
        await tab.paint([stuck('bramble', '2026-08-23T14:20:00.000Z', '2026-08-23T14:21:00.000Z')]);

        return rang(world, tab);
    },
    'the same seat is stuck again while the page is cut off': async () => {
        const [world, tab] = await listening();

        await tab.paint([stuck('bramble')]);
        world.shown[0].close();
        world.now += 60_000;
        await tab.paint([stuck('bramble', '2026-08-23T14:21:00.000Z')]);

        return rang(world, tab);
    },
    'the same seat waits again after a page change': async () => {
        const [world, tab] = await listening();

        await tab.paint([asking('bramble')]);

        const next = world.tab({ session: tab.session });

        await next.paint([asking('bramble')]);
        await next.paint([]);
        await next.paint([asking('bramble', '2026-08-23T14:21:00.000Z')]);

        return world.texts();
    },
    'the same seat is stuck again after a page change': async () => {
        const [world, tab] = await listening();

        await tab.paint([stuck('bramble')]);

        const next = world.tab({ session: tab.session });

        await next.paint([stuck('bramble')]);
        await next.paint([]);
        await next.paint([stuck('bramble', '2026-08-23T14:21:00.000Z')]);

        return world.texts();
    },
    'two tabs, and one wait straight after another': async () => {
        const [world, one] = await listening();
        const two = world.tab();
        const [first, second] = [[asking('bramble')], [asking('bramble', '2026-08-23T14:21:00.000Z')]];

        await two.paint([]);

        for (const seats of [first, second]) {
            await one.paint(seats);
            await two.paint(seats);
        }

        return world.texts();
    },
    'two tabs, and something moves on a stuck seat between them': async () => {
        const [world, one] = await listening();
        const two = world.tab();

        await two.paint([]);
        await one.paint([stuck('bramble')]);
        await two.paint([stuck('bramble', '2026-08-23T14:20:00.000Z', '2026-08-23T14:21:00.000Z')]);

        return world.texts();
    },
    'a wait ends': async () => {
        const [world, tab] = await listening();
        const open = () => [...world.tray.keys()];

        await tab.paint([asking('bramble'), asking('fern')]);

        const waiting = open();

        await tab.paint([asking('fern')], NOT_CURRENT);

        const unknown = open();

        await tab.paint([asking('fern')], {});

        const one = open();

        await tab.notify();
        await tab.paint([]);

        return [waiting, unknown, one, open()];
    },
    'a seat the page could not re-read': async () => {
        const [world, tab] = await listening();

        tab.lost = ['bramble'];
        await tab.paint([asking('bramble')]);

        return rang(world, tab);
    },
    'ten seats at once': async () => {
        const [world, tab] = await listening();

        await tab.paint(Array.from({ length: 10 }, (_, i) => stuck(`s${i}`)));

        const [chimes, texts] = rang(world, tab);

        return [chimes, texts.length, new Set(world.shown.map(({ tag }) => tag)).size];
    },
    'one chime in ten seconds': async () => {
        const [world, tab] = await listening();
        const chimes = [];
        const seats = [];

        for (const wait of [0, 10_000, 1, -3_600_000]) {
            world.now += wait;
            seats.push(asking(`s${seats.length}`));
            await tab.paint([...seats]);
            chimes.push(tab.notes / 2);
        }

        return chimes;
    },
    'two tabs, one suspended': async () => {
        const [world, running] = await listening();
        const suspended = world.tab({ sounding: false });

        await suspended.paint([]);
        await suspended.paint([asking('bramble')]);
        await running.paint([asking('bramble')]);

        return [suspended.notes / 2, running.notes / 2, world.locked];
    },
    'two tabs that both can sound': async () => {
        const [world, one] = await listening();
        const two = world.tab();

        await two.paint([]);
        await Promise.all([one.paint([asking('bramble')]), two.paint([asking('bramble')])]);
        await settle();

        return [(one.notes + two.notes) / 2, world.locked];
    },
    'a browser with no Web Locks': async () => {
        const [world, tab] = await listening({ locking: false });

        await tab.paint([asking('bramble')]);

        return rang(world, tab);
    },
    'the bell turned off in another tab': async () => {
        const [world, one] = await listening();
        const two = world.tab();

        await two.paint([]);
        await one.chime();
        await one.notify();

        const shown = two.on();

        await two.paint([asking('bramble')]);

        return [shown, ...rang(world, one, two)];
    },
    'a page that cannot make a notification': async () => {
        const [world, tab] = await listening({ throwing: true });

        await tab.paint([asking('bramble')]);
        await tab.paint();

        return [...rang(world, tab), tab.limits()];
    },
    'a browser with no notifications': async () => {
        const [world, tab] = await listening({ notifying: false });

        await tab.paint([asking('bramble')]);

        return [...rang(world, tab), tab.limits()];
    },
    'permission refused': async () => {
        const [, tab] = await listening({ answer: 'denied' });

        return [tab.limits(), tab.name()];
    },
    'permission not answered': async () => {
        const [, tab] = await listening({ answer: 'default' });

        return tab.limits();
    },
    'sound held until a click': async () => {
        const [world] = await listening();
        const again = world.tab({ sounding: false });

        const held = again.limits();

        again.click();

        return [held, again.limits()];
    },
    'a browser that keeps no settings': async () => {
        const [world, tab] = await listening({ storing: false });

        await tab.paint([asking('bramble')]);

        return [...rang(world, tab), tab.on(), tab.limits()];
    },
    'a notification activated': async () => {
        const [world, tab] = await listening();

        await tab.paint([asking('bramble')]);
        world.shown[0].onclick();

        const placed = [tab.focused, [...tab.went], world.shown[0].closed];

        tab.floors = null;
        await tab.paint([asking('bramble'), asking('fern')]);
        world.shown[1].onclick();

        return [placed, [tab.focused, tab.went]];
    },
};

const said = {};

for (const [name, run] of Object.entries(CASES)) {
    try {
        said[name] = await run();
    } catch (error) {
        said[name] = { threw: error.message };
    }
}

process.stdout.write(JSON.stringify(said));
