<?php

namespace App\Http\Controllers\Concerns;

use App\Building\Revisions;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/**
 * What the console's two revision pages — a room's map's and the building layout's — do alike: choose the two
 * revisions a diff compares, and serve one as a file (`docs/design/FLEET-STATE.md § 6.11`).
 */
trait ReviewsRevisions
{
    /**
     * The revisions of `$subject` the request's `from` and `to` name. One that was never written is a 404.
     *
     * @param  string  $kind  `Revisions::ROOM_MAP` or `Revisions::LAYOUT`
     * @return array{object, object}
     */
    private static function compared(Request $request, string $kind, string $subject): array
    {
        $validated = $request->validate([
            'from' => ['required', 'integer', 'min:1'],
            'to' => ['required', 'integer', 'min:1'],
        ]);

        $from = Revisions::get($kind, $subject, (int) $validated['from']);
        $to = Revisions::get($kind, $subject, (int) $validated['to']);

        abort_if($from === null || $to === null, 404);

        return [$from, $to];
    }

    /** An authored document as a download, byte for byte as it was authored. `$filename` is a header value. */
    private static function download(string $document, string $filename): Response
    {
        return response($document, 200, [
            'Content-Type' => 'application/json; charset=utf-8',
            'Content-Disposition' => 'attachment; filename="'.$filename.'"',
        ]);
    }
}
