<?php

namespace App\Read;

use Illuminate\Database\Query\Builder;

/**
 * `docs/design/FLEET-STATE.md § 4.10`'s read filter — **the only place in this application that
 * decides whether a retired seat is still rendered.**
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ A RETIRED SEAT LEAVES THE READ SURFACES **AT `retired_at`**, with no grace period. An agent
 * that is not reporting is an absence; a removal is a deliberate act by an operator, and its seat
 * and desk go immediately.
 *
 * ⛔ **REMOVAL IS DRIVEN BY THE EXPLICIT RETIREMENT, NEVER BY ABSENCE.** `retired_at` is written by
 * one act (`App\Fleet\SeatRetirement`, § 2.1's two operator entry points), and § 4.10 states the
 * rule: "Nothing else — no timeout, no purge, no silence — ever removes a row from the fleet". A
 * seat that has merely stopped reporting still renders, degraded: `stale` at 300 s, `offline` at
 * 900 s ([FLOOR.md § 7.1](../../../docs/design/FLOOR.md)). So the predicate below is keyed on
 * `retired_at`, an announcement — and never on staleness, a delta's contents, or a seat's absence
 * from anything.
 *
 * ⚠ A RETIRED DESK DOES NOT LINGER TO KEEP *"we removed it"* DISTINGUISHABLE FROM *"it went
 * quiet"*. A quiet seat is visibly present and degraded, so a removed seat being GONE is maximally
 * different from it. `Purge::RETENTION_DAYS` is § 6.7's EVENT retention and decides nothing about
 * rendering.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ WHY IT IS A CLASS AND NOT A `where()` AT EACH READ SITE.
 *
 * Every read of the seats on the floor needs the predicate — the snapshot's seat list, § 8.2.4's
 * `seats_total` / `seats_live` / `max_fold_lag_ms` population, the seat-detail and timeline
 * endpoints, the headlines and the admin console among them; `grep -rn 'RetirementFilter::'
 * server/app` prints them all — and § 8.2.4 states in terms what happens when two fields of one
 * object read two populations: "a `stale` seat 117 s behind would set `fleet.fold` to `lagging`
 * while `max_fold_lag_ms` read `0`". A second hand-written copy of this predicate is exactly that
 * disagreement waiting to be written, and a `whereNull` at each site is a rule the next surface can
 * forget.
 *
 * It is also AT-D2-23's RED made into a single mutation point, and both mutations are one line
 * here: `renderable()` widened to keep retired seats, and `retired()` narrowed to a window.
 */
final class RetirementFilter
{
    /**
     * Restrict a query that has `seats` joined (or is `seats`) to the seats § 4.10 renders — the
     * ones no operator has retired.
     */
    public static function renderable(Builder $query): Builder
    {
        return $query->whereNull('seats.retired_at');
    }

    /**
     * The exact complement: the seats an operator HAS retired.
     *
     * ⛔ THE COMPLEMENT LIVES HERE, BESIDE THE PREDICATE IT NEGATES, because the admin console is
     * the retirement record's home (§ 4.10), and a console that hand-wrote
     * `whereNotNull('seats.retired_at')` would be the second copy of one boundary. The first thing
     * two spellings would disagree about is a seat that is on neither list.
     *
     * There is no window on this one either, deliberately: § 6.7 retains `seats` forever, so every
     * retirement this install ever performed is answerable here.
     */
    public static function retired(Builder $query): Builder
    {
        return $query->whereNotNull('seats.retired_at');
    }
}
