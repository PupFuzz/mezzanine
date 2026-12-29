/**
 * ONE TIMER, SET AGAIN AS OFTEN AS WHAT IT WAITS FOR CHANGES — the floor screen's walk ends and its props' dwell ends
 * (`floor/floor-screen.js`) each wait on the earliest of several instants, which every paint can move. Setting it drops
 * what it was set for, so at most one is ever pending.
 */
export class OneTimer {
    #timers;

    #fire;

    /** The pending timer, or `null`. */
    #pending = null;

    /** The instant it is set for, on the page's clock. */
    #due = 0;

    /**
     * @param {{after: function(number, function(): void): *, cancel: function(*): void}} timers the page's
     * @param {function(): void} fire
     */
    constructor(timers, fire) {
        this.#timers = timers;
        this.#fire = fire;
    }

    /** Fire `ms` after `now`, in place of whatever it was set for; with `null`, never. */
    set(now, ms) {
        this.#cancel();

        if (ms !== null) {
            this.#due = now + ms;
            this.#pending = this.#timers.after(ms, () => {
                this.#pending = null;
                this.#fire();
            });
        }
    }

    /** Fire at once if its instant has come and the browser has not run it yet; whether it did. */
    overtake(now) {
        if (this.#pending === null || now < this.#due) {
            return false;
        }

        this.#cancel();
        this.#fire();

        return true;
    }

    #cancel() {
        if (this.#pending !== null) {
            this.#timers.cancel(this.#pending);
            this.#pending = null;
        }
    }
}
