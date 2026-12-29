/**
 * What a page knows about the agents that need a person, read off its `FleetClient` once — for the tab's title, the
 * header's list and the roster alike (`docs/design/FLOOR.md § 4.4`), so no two of them can count differently.
 */

import { correctedNowMs, wireMs } from '../wire/duration.js';
import { needingPerson } from '../wire/needs-person.js';
import { keyOf } from '../wire/seat-key.js';
import { picture } from './status-strip.js';

/**
 * @returns {{picture: string, now_ms: number|null, isConfirmed: function(object): boolean, needing: Array<object>}}
 *          `now_ms` the browser's clock corrected by the offset the client holds; `needing` the building's seats that need
 *          a person, in the order every list of them is in
 */
export function attentionNow(client, browserNowMs) {
    const nowMs = correctedNowMs(client.clockOffsetMs, browserNowMs);
    const isConfirmed = (seat) => !client.readStatus(keyOf(seat)).missing;

    return {
        picture: picture(client.feed, wireMs(client.membershipAsOf), nowMs),
        now_ms: nowMs,
        isConfirmed,
        needing: needingPerson(client.seats.values(), isConfirmed),
    };
}

/**
 * The header's list, each agent with its floor: one entry to each seat of `needing`, in its order, its `floor` the floor's
 * name. `floors` is the composed building (`lobby/lobby-model.js`'s `floors()`), or `null` with no layout held: the page
 * then cannot say where an agent's desk is, and its `floor` and `href` are `null`.
 */
export function attentionEntries(needing, floors, hrefOf) {
    return needing.map((seat) => {
        const floor = floors?.find(({ rooms }) => rooms.some((room) => room.install_id === seat.install_id)) ?? null;

        if (floor === null) {
            return { text: seat.seat_id, floor: null, href: null };
        }

        return { text: `${seat.seat_id} — ${floor.name}`, floor: floor.name, href: hrefOf(floor, seat.seat_id) };
    });
}
