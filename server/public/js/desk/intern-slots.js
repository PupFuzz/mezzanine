/**
 * THE INTERNS' SLOTS — `docs/design/FLOOR.md § 6.2`'s *Interns ride the elevator too*, item 13 (card#12450): the place
 * at the side table each intern keeps for as long as it is in `subagents[]`, and what one delta did to them.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ A SLOT IS KEPT, NEVER RE-DERIVED FROM THE ARRAY'S ORDER. The array is newest first, so laying the interns by
 * index moves every seated one a place along on each gain — harmless for a still sprite, and wrong for a walk: the
 * anchor a walk was routed to would move under it, and the seated would jump. So a seat holds `call_id → slot`, over
 * `0 … STOOL_CAP − 1` (`floor/desk-layout.js`'s `stoolSlots()`, row-major), the way a seat holds its desk slot
 * (§ 3.2's discipline, one level down):
 *   · a `call_id` it LOSES leaves its slot, and that slot is KEPT for it while its walk out is on screen — a hole stays a
 *     hole until a later gain fills it, and the row is never compacted, since compaction is the shift this exists to
 *     remove;
 *   · a `call_id` a delta's array GAINS takes its own kept slot; else the lowest slot neither held nor kept; else, with
 *     every slot held or kept, the lowest kept one. Those with a kept slot of their own are seated first, then the others
 *     in `started_at` ascending order (then `call_id` by code unit), so two viewers holding one array in two orders agree;
 *   · a NON-DELTA replace of the seat's object (a snapshot, a resync, an insert, a reconnect) REBUILDS the map from the
 *     delivered array by the same choice, oldest first from slot 0 — the map a delta-driven history with no departures
 *     also reaches, so a reload moves nobody on the common seat (§ 6.5: a snapshot is drawn as delivered).
 *
 * ⛔ `kept` IS WHAT THE CALLER HANDS IN, `call_id → slot`, and a kept slot that some intern HOLDS is not kept: it is
 * nobody's to come back to. A kept slot is never an entry of the map, so it is never drawn occupied.
 *
 * Pure functions over plain data; `desk/desk-floor.js` holds the maps across renders.
 */

/** § 8.1's cap: the array D2 caps at 8, which is the slot count (`floor/desk-layout.js`'s `STOOL_CAP`). */
export const SLOT_CAP = 8;

const elements = (seat) => (Array.isArray(seat?.subagents) ? seat.subagents : []).filter((s) => typeof s?.call_id === 'string');

/** `started_at` ascending, then `call_id` by code unit — never `localeCompare`, so every viewer orders alike. */
const oldestFirst = (a, b) => {
    const [x, y] = [a.started_at ?? '', b.started_at ?? ''];

    return x < y ? -1 : x > y ? 1 : a.call_id < b.call_id ? -1 : a.call_id > b.call_id ? 1 : 0;
};

/** The slots 0 … the cap − 1, in order. */
const ALL_SLOTS = Object.freeze(Array.from({ length: SLOT_CAP }, (_, i) => i));

/**
 * Seat `gained` in `slots`, which it adds to: each at its own kept slot, else the lowest neither held nor kept, else the
 * lowest kept. Answers the elements seated, in the order they were; one that finds every slot held is not seated.
 */
function seatGained(slots, gained, kept) {
    const held = new Set(slots.values());
    const reserved = new Set(kept.values());
    const own = (s) => kept.has(s.call_id) && !held.has(kept.get(s.call_id));
    const oldest = [...gained].sort(oldestFirst);
    const seated = [];

    for (const s of [...oldest.filter(own), ...oldest.filter((e) => !own(e))]) {
        const slot = own(s) ? kept.get(s.call_id)
            : ALL_SLOTS.find((k) => !held.has(k) && !reserved.has(k)) ?? ALL_SLOTS.find((k) => !held.has(k));

        if (slot === undefined) {
            break;
        }

        held.add(slot);
        slots.set(s.call_id, slot);
        seated.push(Object.freeze({ ...s, slot }));
    }

    return seated;
}

/**
 * The map a non-delta replace delivers: the array oldest first from slot 0, on the slots not kept for an intern still
 * walking out.
 *
 * @param {Map<string, number>} kept `call_id → slot`, the slots kept for the seat's interns walking out
 */
export function rebuildSlots(seat, kept = new Map()) {
    const slots = new Map();

    seatGained(slots, elements(seat), kept);

    return slots;
}

/**
 * One applied delta's effect on a seat's map, and what it did to the interns: `gained` and `lost` (each element with
 * the slot it takes or leaves), and `exact` — item 15's rule, `subagents_open ≤ 8` on both sides, which is when the
 * array is the whole set and a lost `call_id` is a stop and a gained one a spawn.
 *
 * @param {Map<string, number>} prev the seat's map before the delta
 * @param {object} before the seat object before the merge
 * @param {object} after the seat object after it
 * @param {Map<string, number>} kept `call_id → slot`, the slots kept for the seat's interns walking out going into the
 *        delta; the ones this delta empties are kept beside them, so nothing it gains is seated on a slot it empties
 *        while another is free
 * @returns {{slots: Map<string, number>, gained: list<object>, lost: list<object>, exact: boolean}}
 */
export function advanceSlots(prev, before, after, kept = new Map()) {
    const present = new Set(elements(after).map((s) => s.call_id));
    const had = new Map(elements(before).map((s) => [s.call_id, s]));
    const slots = new Map([...prev].filter(([id]) => present.has(id)));
    const lost = [...prev].filter(([id]) => !present.has(id))
        .map(([id, slot]) => Object.freeze({ ...(had.get(id) ?? { call_id: id }), slot }));
    const gained = seatGained(slots, elements(after).filter((e) => !prev.has(e.call_id)),
        new Map([...kept, ...lost.map((s) => [s.call_id, s.slot])]));

    // A count the wire did not deliver as an integer says nothing about the reduction, so it is not exact: the stool
    // fills or empties with no walk, which claims no start and no stop.
    const within = (seat) => Number.isInteger(seat?.subagents_open) && seat.subagents_open <= SLOT_CAP;

    return { slots, gained, lost, exact: within(before) && within(after) };
}
