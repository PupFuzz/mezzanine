<?php

namespace App\Support;

/**
 * The one rule `APP_URL` is held to: an `http://` or `https://` address that names a host. Laravel's URL
 * generator can be pinned only to such an origin (`AppServiceProvider::pinUrlOrigin`), so the application
 * refuses to boot on any other — and `bin/deploy.sh` (gate A10c) asks this same class, before it takes the
 * site down, whether the host's `APP_URL` would boot.
 *
 * ⛔ STANDALONE, AND THE DEPLOY DEPENDS ON IT. `bin/deploy.sh` reads this file out of the release being
 * deployed and runs it on its own — no autoloader, no framework — then calls `AppUrl::scheme()` by
 * name. Keep it free of every other class, and keep that method's name and contract; a change to either
 * makes the deploy refuse with "the release's APP_URL rule could not be evaluated". `bin/deploy.selftest.sh`
 * runs this file that way, so either change reds its A10c controls.
 */
final class AppUrl
{
    /**
     * The lowercased scheme, `http` or `https`, when `$url` is an address with that scheme and a host;
     * null for anything else — a non-string, an empty string, no scheme, another scheme, or no host.
     */
    public static function scheme(mixed $url): ?string
    {
        $parts = is_string($url) ? parse_url($url) : false;
        $scheme = is_array($parts) ? strtolower($parts['scheme'] ?? '') : '';

        if (! in_array($scheme, ['http', 'https'], true) || ($parts['host'] ?? '') === '') {
            return null;
        }

        return $scheme;
    }
}
