<?php

namespace App\Support;

/**
 * The wall screen's parameter, `?wall=1` on the lobby and on both floor routes (`docs/design/FLOOR.md § 4.4`), read once:
 * the class it puts on the page's body is what the stylesheet hides the controls by from the first paint, and what
 * `public/js/wire/wall-mode.js` starts on.
 */
final class WallScreen
{
    /** The body's class for this request, over the page's own. */
    public static function pageClass(string $page = ''): string
    {
        return trim($page.(request()->query('wall') === '1' ? ' page-wall' : ''));
    }
}
