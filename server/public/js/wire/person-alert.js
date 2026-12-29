/**
 * THE PERSON ALERT — a chime and a browser notification for each agent that starts to need a person, and the bell in the
 * page header that turns either on (`docs/design/FLOOR.md § 5.8`). Off until this browser's viewer turns it on.
 *
 * ⛔ THE TRIGGER IS A COMPARISON OF SETS, NEVER A MESSAGE. The stream replays nothing, so a wait that began while the page
 * was cut off arrives in a snapshot and in no delta. What rings is a member of *who needs a person* this tab has not seen.
 */

import { countShown, isAsking } from './needs-person.js';
import { sayIn } from './page-element.js';
import { keyOf } from './seat-key.js';

const SETTINGS = 'mezzanine.alerts';
const CHIMED = 'mezzanine.alerts.chimed';
const SEEN = 'mezzanine.alerts.seen';
const LOCK = 'mezzanine-chime';

/** § 12's *Chime interval*: at most one chime in this long in one browser, however many agents and tabs. */
export const CHIME_INTERVAL_MS = 10_000;

/** The chime's two notes, `[<Hz>, <seconds after the chime starts>]`, and how long each rings. */
const NOTES = [[880, 0], [1174.66, 0.16]];
const NOTE_S = 0.4;

/** One member per seat of `attentionNow().needing`, in its order: what it needs a person for, so a second wait is another member. */
export function needingSet(needing) {
    return needing.map((seat) => {
        const need = isAsking(seat) ? seat.blocked_since : 'stuck';

        return `${keyOf(seat)}|${need}`;
    });
}

export function unseen(set, seen) {
    return set.filter((member) => !seen.includes(member));
}

/** ⛔ The agent, the tier and the floor, and nothing else of the seat: a notification shows on a lock screen. */
export function alertText(seat, floorName) {
    const said = `${seat.seat_id} ${isAsking(seat) ? 'needs you' : 'is stuck'}`;

    return floorName === null ? said : `${said} — ${floorName}`;
}

/**
 * A notification's tag, one to each wait: a browser puts a notification in the place of an open one of its tag with no
 * popup, and one an earlier page made is still open and beyond this page's reach. A stuck seat says only when it last did
 * something, which a new stall moves. ⛔ That time is no part of its member of the set: it can move within one stall too.
 */
function tagOf(seat) {
    const since = isAsking(seat) ? seat.blocked_since : seat.activity.last_received_at;

    return `${keyOf(seat)}|${since}`;
}

/** One key of a browser storage. A storage the browser refuses is stood in for by what this page last wrote. */
function kept(open, key) {
    let own = null;
    let refused = false;

    const attempt = (act) => {
        try {
            return act(open());
        } catch {
            refused = true;

            return null;
        }
    };

    return {
        read() {
            const held = refused ? null : attempt((storage) => storage.getItem(key));

            return refused ? own : held;
        },
        write(text) {
            own = text;
            attempt((storage) => storage.setItem(key, text));
        },
        get refused() { return refused; },
    };
}

/** The settings as stored; what cannot be read as them is both off. */
function settingsIn(text) {
    try {
        const { chime, notify } = JSON.parse(text);

        return { chime: chime === true, notify: notify === true };
    } catch {
        return { chime: false, notify: false };
    }
}

function playChime(context) {
    for (const [hz, after] of NOTES) {
        const at = context.currentTime + after;
        const tone = context.createOscillator();
        const level = context.createGain();

        tone.frequency.value = hz;
        level.gain.setValueAtTime(0.2, at);
        level.gain.exponentialRampToValueAtTime(0.001, at + NOTE_S);
        tone.connect(level);
        level.connect(context.destination);
        tone.start(at);
        tone.stop(at + NOTE_S);
    }
}

/** The bell's elements, in the page's `[data-person-alert]`; `turn(name)` is asked for when a switch is pressed. */
function bellIn(doc, turn) {
    const make = (tag, className, parent) => {
        const node = doc.createElement(tag);

        node.className = className;
        parent.append(node);

        return node;
    };
    const bell = make('details', 'person-alert', doc.querySelector('[data-person-alert]'));
    const summary = make('summary', '', bell);
    const name = make('span', 'visually-hidden', summary);
    const card = make('div', 'person-alert-card', bell);

    make('p', '', card).textContent = 'When an agent needs you, on any floor:';

    const switches = [['chime', 'Play a chime'], ['notify', 'Show a notification']].map(([setting, text]) => {
        const button = make('button', '', card);

        button.textContent = text;
        button.setAttribute('type', 'button');
        button.setAttribute('role', 'switch');
        button.addEventListener('click', () => turn(setting));

        return [setting, button];
    });
    const limits = make('p', 'person-alert-limits', card);

    return function draw(settings, said) {
        const on = settings.chime || settings.notify;

        switches.forEach(([setting, button]) => button.setAttribute('aria-checked', String(settings[setting])));
        summary.dataset.on = String(on);
        summary.dataset.limited = String(said !== '');
        sayIn(name, `Alerts are ${on ? 'on' : 'off'}. ${said}`.trim());
        sayIn(limits, said);
    };
}

/**
 * The page's one alert.
 *
 * @param {{audio: Function, notifications: Function|undefined, storage: function(): Storage, session: function(): Storage,
 *         locks: LockManager|undefined, clock: {now: function(): number}, doc: Document, view: Window}} browser
 *        `AudioContext`, `Notification`, the two storages — each behind a function, because reading one can throw — and
 *        `navigator.locks`; `notifications` and `locks` are `undefined` in a browser that has none
 * @returns {{after: function(object, Array<object>): void}} `after(attention, entries)`: called on every paint with
 *          `attentionNow()`'s answer and `attentionEntries()`'s, one entry to each seat of `attention.needing`
 */
export function personAlert({ audio, notifications, storage, session, locks, clock, doc, view }) {
    const settings = kept(storage, SETTINGS);
    const chimed = kept(storage, CHIMED);
    const seen = kept(session, SEEN);

    /** The page's audio, once the chime is on: a browser holds it suspended until the page is clicked. */
    let context = null;

    /** Whether this browser cannot show a notification from a page: it has none, or making one threw. */
    let unable = notifications === undefined;

    /** The notifications this page has made, by the member of the set each one is for. */
    const made = new Map();

    const draw = bellIn(doc, turn);

    /** What stands between the switches that are on and a person hearing or seeing them. */
    function limits({ chime, notify }) {
        const said = [];

        if (chime && context?.state !== 'running') {
            said.push('Sound is off until you click this page.');
        }

        if (notify && unable) {
            said.push('This browser cannot show notifications from a page.');
        } else if (notify && notifications.permission === 'denied') {
            said.push('Notifications are blocked in this browser.');
        } else if (notify && notifications.permission === 'default') {
            said.push('This browser has not allowed notifications yet: turn them off and on to be asked again.');
        }

        if (settings.refused) {
            said.push('This browser keeps no settings, so these last until you leave the page.');
        }

        return said.join(' ');
    }

    /** The bell as the browser's storage and permissions stand now, and the settings it shows. */
    function refresh() {
        const now = settingsIn(settings.read());

        draw(now, limits(now));

        return now;
    }

    /** The stored settings put into effect. Run in a click, it is what lets the browser start the sound. */
    function apply() {
        if (settingsIn(settings.read()).chime) {
            context ??= new audio();
            context.resume().then(refresh);
        }

        refresh();
    }

    function turn(name) {
        const now = settingsIn(settings.read());
        const next = { ...now, [name]: !now[name] };

        settings.write(JSON.stringify(next));

        if (name === 'notify' && next.notify && !unable) {
            notifications.requestPermission().then(refresh);
        }

        apply();
    }

    /** ⛔ Only a tab that can sound takes the lock, so one that cannot never silences one that can. */
    function chime() {
        if (context?.state !== 'running') {
            return;
        }

        const play = () => {
            // Either side of the last one: a clock set back must not hold the chime silent until it catches up.
            if (Math.abs(clock.now() - Number(chimed.read())) > CHIME_INTERVAL_MS) {
                chimed.write(String(clock.now()));
                playChime(context);
            }
        };

        if (locks === undefined) {
            play();
        } else {
            locks.request(LOCK, play);
        }
    }

    function notify(member, seat, { floor, href }) {
        try {
            const shown = new notifications(alertText(seat, floor), { tag: tagOf(seat) });

            shown.onclick = () => {
                shown.close();
                view.focus();

                if (href !== null) {
                    view.location.assign(href);
                }
            };
            made.set(member, shown);
        } catch {
            unable = true;
        }
    }

    /** Takes down each notification this page made whose wait is over. */
    function takeDown(set) {
        for (const [member, shown] of made) {
            if (!set.includes(member)) {
                shown.close();
                made.delete(member);
            }
        }
    }

    // A setting changed in another tab, and the click or key that lets a browser start this page's sound.
    for (const type of ['storage', 'click', 'keydown']) {
        view.addEventListener(type, apply, true);
    }

    apply();

    return {
        after(attention, entries) {
            const on = refresh();

            if (!countShown(attention.picture)) {
                return;
            }

            const set = needingSet(attention.needing);
            const before = seen.read();
            const fresh = before === null ? [] : unseen(set, JSON.parse(before));

            // Stored before anything rings, so what fails to ring is not tried again on every tick.
            if (JSON.stringify(set) !== before) {
                seen.write(JSON.stringify(set));
            }

            takeDown(set);

            if (fresh.length > 0 && on.chime) {
                chime();
            }

            if (on.notify) {
                attention.needing.forEach((seat, i) => fresh.includes(set[i]) && notify(set[i], seat, entries[i]));
            }
        },
    };
}
