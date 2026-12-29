<?php

use Illuminate\Support\Facades\Schedule;

/*
 * `docs/design/FLEET-STATE.md § 2.1`'s **purge** process — HOURLY, its stated cadence.
 *
 * The other two long-lived processes (`mezzanine:fold`, `mezzanine:sweep`) are NOT here and must
 * not be: § 2.1 gives them a SUPERVISOR, not a schedule, because they are continuous loops with
 * their own poll intervals (≤ 1 s and 15 s). A scheduler entry for either would start a second
 * copy every minute of a daemon that is already running.
 *
 * `withoutOverlapping()` because § 6.7 gives one pass a **60-second wall-clock budget** and the
 * cadence is hourly: a pass that hits its budget has, by definition, more to do, and a second
 * process entering the same bounded-batch DELETE loop would double the store's write load at
 * exactly the moment it is already behind. The purge is idempotent — it deletes what is past
 * retention — so overlapping is not a correctness problem; it is the wrong response to the one
 * condition that could produce it.
 */
Schedule::command('mezzanine:purge')->hourly()->withoutOverlapping();

/*
 * `docs/design/FLEET-STATE.md § 2.1`'s **board poll** process — every minute, the cadence
 * `docs/design/BOARD-TASK.md § 3.2` settles. A schedule entry and not a supervised daemon, for the
 * reason the purge entry above gives: a bounded read of the configured boards, then one transaction.
 *
 * `withoutOverlapping()` so a poll slower than a minute makes the next ticks skip instead of starting
 * a second poll beside it — and with an EXPIRY, which § 3.1 makes part of the design rather than a
 * deployment detail: the framework's default lock lasts a day, so a poll killed mid-run would hold it
 * long after every title it was protecting had aged out at D2 § 4.9's 30-minute bound.
 *
 * TEN MINUTES, derived in BOARD-TASK.md § 12's row. It must exceed a LIVE poll's own length, or a slow
 * poll gets a second copy beside it: the longest is the hourly full read of every board, about fifty
 * pages. And it must end well inside the 30-minute bound: with the last good poll at T, a poll killed at
 * T+1 holding the lock is followed by another at T+12.
 */
Schedule::command('mezzanine:board-poll')->everyMinute()->withoutOverlapping(10);

/*
 * `docs/design/FLEET-STATE.md § 2.1`'s **stats** process — the long-term record of agents and helpers, every
 * five minutes, which is the width of its buckets. Its first runs on a host collect the history still held.
 *
 * `withoutOverlapping(10)` for the board poll's two reasons: a slow run makes the next tick skip, and a run
 * that was killed holds the lock for ten minutes and not a day.
 */
Schedule::command('mezzanine:stats')->everyFiveMinutes()->withoutOverlapping(10);
