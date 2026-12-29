/**
 * HOW LONG A WORK ACT's PROP STANDS — `docs/design/FLOOR.md § 6.9`'s dwell. Commands can change on every stream tick; a
 * prop, once drawn, stands for `PROP_DWELL` loop frames before another replaces it or it is cleared, so it can be read.
 * Pure: the frame is the caller's count, and may be a fraction of one.
 *
 * ⛔ THE PROP ALONE WAITS. The pose, the face, the held row, the bubble and the monitor are the held object's on every
 * render and never pass through here.
 *
 * Of the props that arrive inside one dwell only the newest is drawn, at its end: there is no queue, so a desk is never more
 * than one dwell behind.
 */

/** § 12's *Prop dwell*, in loop frames. */
export const PROP_DWELL = 8;

export class ActDwell {
    /** key → `{ prop, since, want }`: the prop standing, the frame it was first drawn on, and the one its act asks for now. */
    #standing = new Map();

    /**
     * One render: `wants` is key → the prop its act asks for (`null` for none), for every desk that draws an act. A desk not
     * in it — its agent is not working, or is away — stands no prop and leaves none waiting, at once.
     */
    step(wants, frame) {
        for (const key of [...this.#standing.keys()].filter((k) => !wants.has(k))) {
            this.#standing.delete(key);
        }

        for (const [key, want] of wants) {
            this.#settle(key, want, frame);
        }
    }

    /** The desks whose prop's dwell has ended by `frame` with another asked for, that one now standing in its place. */
    release(frame) {
        const ended = [...this.#standing].filter(([, s]) => s.want !== s.prop && frame >= s.since + PROP_DWELL);

        for (const [key, s] of ended) {
            this.#settle(key, s.want, frame);
        }

        return ended.map(([key]) => key);
    }

    /** What stands on a desk: `kept` when its act has gone on to something else, so it is drawn still. */
    shown(key) {
        const { prop = null, want = null } = this.#standing.get(key) ?? {};

        return { prop, kept: prop !== want };
    }

    /** The frame the next kept prop's dwell ends on, or `null` with none kept. */
    nextEnd() {
        const ends = [...this.#standing.values()].filter((s) => s.want !== s.prop).map((s) => s.since + PROP_DWELL);

        return ends.length === 0 ? null : Math.min(...ends);
    }

    #settle(key, want, frame) {
        const standing = this.#standing.get(key);

        if (standing !== undefined && (standing.prop === want || frame < standing.since + PROP_DWELL)) {
            standing.want = want;
        } else if (want === null) {
            this.#standing.delete(key);
        } else {
            this.#standing.set(key, { prop: want, since: frame, want });
        }
    }
}
