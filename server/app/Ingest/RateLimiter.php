<?php

namespace App\Ingest;

use App\Support\FixedWindow;
use Illuminate\Contracts\Cache\Repository;

/**
 * D1 § 12.3's limits. Three of the four are evaluated at step 5. The failed-authentication one is
 * decided here too, by `refuseFailedAuth()`, but it is CALLED from inside step 4 (`TokenResolver`,
 * and the coordination hook's signature check) — see `TokenResolver` for why evaluating it at
 * step 5 with the others would make it unfireable.
 *
 * | Limit                  | Keyed on       | Value           | Over-limit                 |
 * |------------------------|----------------|-----------------|----------------------------|
 * | Requests               | token binding  | 120 / minute    | 429, `retry_after_s: 30`   |
 * | Events                 | token binding  | 20,000 / hour   | 429, `retry_after_s: 60`   |
 * | Body size              | —              | 256 KiB         | 413  (step 2, not step 5)  |
 * | Failed authentications | source IP      | 60 / hour       | 429  (step 4, TokenResolver)|
 *
 * The `retry_after_s` values are D1's literals, not a computed time-to-window-edge. A computed
 * one would be a second, undeclared number on a surface the reporter clamps and honours
 * (§ 11.5), and D1 states these two outright.
 *
 * FIXED WINDOWS, deliberately. A fixed window admits up to 2× the limit across a window boundary,
 * which for these numbers means 240 requests or 40,000 events in one pathological minute or hour.
 * That is acceptable because of what the numbers are FOR: § 12.3 sets 120/min above the 79 requests
 * a minute a correct reporter can make, so only a spin loop reaches it, and 20,000/hour at ~26×
 * headroom that bounds one runaway seat's storage to ~10 MB/hour. A runaway seat is past either limit
 * in every window, so a 2× boundary effect does not change what either catches, and a sliding window
 * costs a per-request sorted-set write on the request path § 6.1 budgets one query for.
 */
final class RateLimiter
{
    public const REQUESTS_LIMIT = 120;

    public const REQUESTS_WINDOW_S = 60;

    public const REQUESTS_RETRY_AFTER_S = 30;

    public const EVENTS_LIMIT = 20000;

    public const EVENTS_WINDOW_S = 3600;

    public const EVENTS_RETRY_AFTER_S = 60;

    public function __construct(private readonly Repository $cache) {}

    /**
     * § 12.1 step 5 — every limit except the failed-authentication one, which step 4 owns.
     *
     * `$claimedEventCount` is the number of elements the batch's `events` array claims, read
     * WITHOUT validating it: step 8 is where `events` becomes valid or not, and reading a count
     * here does not reorder that. A batch whose `events` is not an array contributes 0 to the
     * hour and is refused at step 8 on its own merits.
     */
    public function check(TokenBinding $binding, int $claimedEventCount): ?Refusal
    {
        $requests = FixedWindow::hit($this->cache, sprintf('ingest:req:%d', $binding->seatRef), self::REQUESTS_WINDOW_S, 1);

        if ($requests > self::REQUESTS_LIMIT) {
            return Refusal::rateLimited(
                self::REQUESTS_RETRY_AFTER_S,
                self::REQUESTS_LIMIT,
                self::REQUESTS_WINDOW_S,
                'requests for this seat',
            );
        }

        $events = FixedWindow::hit(
            $this->cache,
            sprintf('ingest:ev:%d', $binding->seatRef),
            self::EVENTS_WINDOW_S,
            max(0, $claimedEventCount),
        );

        if ($events > self::EVENTS_LIMIT) {
            return Refusal::rateLimited(
                self::EVENTS_RETRY_AFTER_S,
                self::EVENTS_LIMIT,
                self::EVENTS_WINDOW_S,
                'events for this seat',
            );
        }

        return null;
    }

    /**
     * D1 § 12.3's failed-authentication bucket, keyed `(route, source IP)`.
     *
     * `$route` is the bucket's ROUTE half: the coordination receipt passes `coord`, so its
     * step-3 refusals spend a budget of their own — D1 § 18.8: "reusing a limit's value must not
     * silently widen who is in its population", and that route is reachable by anyone on the
     * internet. The default is the seat planes' one shared bucket (the ingest and the read plane,
     * `App\Http\Middleware\FleetReadGate`).
     */
    public function hitFailedAuth(string $ip, string $route = 'ingest'): int
    {
        return FixedWindow::hit(
            $this->cache,
            $route.':authfail:'.hash('sha256', $ip),
            TokenResolver::FAILED_AUTH_WINDOW_S,
            1,
        );
    }

    /**
     * One failed authentication: increment first, THEN decide between `429` and `401` (D1 § 12.1
     * step 4). The order matters — the request that crosses the limit is itself a failure and must be
     * counted before the limit is read, or the 61st request is evaluated against a count of 59.
     *
     * `$limited` names what the limit counts, in the `429`'s message. `$route` is `hitFailedAuth()`'s.
     */
    public function refuseFailedAuth(string $ip, string $limited, string $route = 'ingest'): Refusal
    {
        if ($this->hitFailedAuth($ip, $route) > TokenResolver::FAILED_AUTH_LIMIT) {
            return Refusal::rateLimited(
                TokenResolver::FAILED_AUTH_RETRY_AFTER_S,
                TokenResolver::FAILED_AUTH_LIMIT,
                TokenResolver::FAILED_AUTH_WINDOW_S,
                $limited,
            );
        }

        return Refusal::unauthenticated();
    }
}
