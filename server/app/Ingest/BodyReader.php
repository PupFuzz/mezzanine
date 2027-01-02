<?php

namespace App\Ingest;

use Illuminate\Http\Request;

/**
 * D1 § 12.1 steps 1–3: content type, size, parse. "Cheapest and most-fatal first; the first
 * failure wins and nothing is ingested."
 *
 * These three run BEFORE authentication, which is what makes § 12.1's attribution rule possible:
 * a refusal here has no established identity, so it is counted globally as
 * `unattributed_refusals` and no seat is rendered degraded. The order is not a preference.
 */
final class BodyReader
{
    /** D1 § 4.4 — the batch body cap, uncompressed. */
    public const MAX_BYTES = 262144;   // 256 KiB

    /**
     * The input chunk size for a gzip body, and the reason it is 1 KiB is measured rather than
     * chosen. See `decompress()`.
     */
    private const INFLATE_CHUNK = 1024;

    /**
     * @return array<mixed>|Refusal the decoded batch, or the refusal
     */
    public function read(Request $request): array|Refusal
    {
        $refused = self::refuseContentType($request);

        if ($refused !== null) {
            return $refused;
        }

        $bytes = $this->bytes($request);

        return $bytes instanceof Refusal ? $bytes : self::parse($bytes);
    }

    /**
     * Step 1: the content type.
     *
     * § 12.1 step 1 names the MEDIA TYPE — "Content-Type is application/json" — while § 4.1
     * says the reporter sends `application/json; charset=utf-8` and "any other value is
     * 415". Those are not the same test, and this ingest applies the FORMER: parameters are
     * ignored and the media type must be `application/json`.
     *
     * A refusal here is `415`, which § 11.5 lists as NOT retryable, so it quarantines the batch
     * permanently. Matching the full string would refuse a conforming client that omitted the
     * charset — the parameter is optional in every JSON media-type registration — for a difference
     * that changes nothing about how the bytes parse.
     */
    private static function refuseContentType(Request $request): ?Refusal
    {
        $contentType = (string) $request->header('Content-Type', '');

        return self::isJson($contentType) ? null : Refusal::unsupportedMediaType($contentType);
    }

    /** Step 2: the size, before and after inflating. */
    private function bytes(Request $request): string|Refusal
    {
        $raw = $request->getContent();

        if (strlen($raw) > self::MAX_BYTES) {
            return Refusal::batchTooLarge(self::MAX_BYTES, strlen($raw));
        }

        if (! str_contains(strtolower((string) $request->header('Content-Encoding', '')), 'gzip')) {
            return $raw;
        }

        $inflated = $this->decompress($raw);

        if ($inflated === null) {
            return Refusal::malformedBody('Content-Encoding is gzip but the body did not inflate.');
        }

        if ($inflated === false) {
            // "decompression is capped at 256 KiB and aborted past it — an uncapped inflate
            // is an unbounded allocation from an authenticated-but-compromised seat."
            // `received_bytes` reports the compressed size, because the decompressed size is
            // precisely the number we refused to compute.
            return Refusal::batchTooLarge(self::MAX_BYTES, strlen($raw));
        }

        return $inflated;
    }

    /**
     * Step 3: the parse.
     *
     * ⛔ ASSOCIATIVE DECODE IS OFF. `json_decode($raw, true)` maps BOTH `{}` and `[]` onto the same
     * PHP value, `[]`, after which no check downstream can tell a JSON object from a JSON array —
     * and D1 § 12.1 step 9 refuses an event whose `data` is not an object. An ingest that cannot
     * see the difference must either refuse `{}` (which § 6.0 permits, and which § 12.4 makes cost
     * the batch's ≤ 199 valid neighbours, permanently, § 11.5) or accept `[]` (which § 12.1
     * refuses). Decoding objects as `stdClass` keeps the distinction the producer sent, and each
     * check that turns on it refuses for the reason it actually has:
     *
     *   1. this one (`! $decoded instanceof \stdClass`, below);
     *   2. `BatchValidator`'s `events`, which wants an ARRAY;
     *   3. `EventValidator`'s event, and 4. its `data` — both `Wire::isJsonObject`.
     *
     * The console's authored-document readers (`App\Building\BuildingLayout`, `App\Floor\FloorMap`)
     * decode the same way and ask `instanceof \stdClass` inline, as the check below does:
     * `App\Building` does not reach into `App\Ingest`, a layering convention this tree keeps by hand.
     *
     * It also preserves the SPELLING through to the store: `Wire::serialize` writes `{}` for an
     * empty object where an associative decode would have written `[]`, and D2 § 6.4 calls
     * `events.data`'s heartbeat objects "verbatim". A JSON array is a PHP list either way.
     *
     * @return array<mixed>|Refusal
     */
    private static function parse(string $raw): array|Refusal
    {
        try {
            $decoded = json_decode($raw, false, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException $e) {
            return Refusal::malformedBody($e->getMessage());
        }

        if (! $decoded instanceof \stdClass) {
            return Refusal::malformedBody('The body must be a JSON object.');
        }

        // A SHALLOW cast, and shallow is what makes it safe: the envelope becomes the array the
        // pipeline and `BatchValidator` index, while every NESTED value — `events`, and each event's
        // `data` — keeps the type the decoder gave it.
        //
        // ⚠ An empty body object `{}` passes here and is refused at step 6, which is D1's order: step
        // 3's condition is "body parses as JSON and is a JSON object", and § 12.1's closing note
        // requires that "the version answer must be reachable even for a batch that is wrong in other
        // ways". Its answer is `400 unsupported_schema_version`, naming the accepted set.
        return (array) $decoded;
    }

    /**
     * Inflate with a hard ceiling on what is ever held in memory.
     *
     * WHY THE OBVIOUS FORM IS WRONG. `zlib_decode($raw, $maxLength)` and a single
     * `inflate_add($ctx, $whole)` both allocate the FULL decompressed size before anything can
     * check it — measured: a 4,099-byte gzip of 4 MiB produced all 4 MiB in one `inflate_add`
     * call, and a post-hoc length test on the result is a test run after the allocation it was
     * supposed to prevent. A 256 KiB body at DEFLATE's maximum ratio is ~264 MiB, from one
     * authenticated request, and § 12.1 names that allocation as the thing this cap exists for.
     *
     * WHY 1 KiB. `inflate_add`'s output is bounded by its INPUT chunk times DEFLATE's maximum
     * ratio, so the chunk size is the only lever on peak allocation. Measured on this build with
     * a 64 MiB bomb: a 1,024-byte chunk peaks at 1,031,228 bytes (~1.0 MiB), 4,096 at ~4.0 MiB,
     * 8,192 at ~8.0 MiB — a clean ~1007:1, consistent with DEFLATE's ~1032:1 ceiling. 1 KiB
     * therefore bounds the transient at ~1 MiB and costs at most 256 iterations for a full-size
     * body. `IngestGzipCapTest` asserts that measured peak, so raising this constant reds.
     *
     * @return string|false|null the body, `false` if it exceeded the cap, `null` if it is not gzip
     */
    private function decompress(string $raw): string|false|null
    {
        $ctx = @inflate_init(ZLIB_ENCODING_GZIP);

        if ($ctx === false) {
            return null;
        }

        $out = '';

        foreach (str_split($raw, self::INFLATE_CHUNK) as $chunk) {
            $piece = @inflate_add($ctx, $chunk, ZLIB_NO_FLUSH);

            if ($piece === false) {
                return null;
            }

            $out .= $piece;

            if (strlen($out) > self::MAX_BYTES) {
                return false;
            }
        }

        return $out;
    }

    /** Whether a `Content-Type` header names JSON, its parameters ignored — the coordination receipt's step 1 too. */
    public static function isJson(string $contentType): bool
    {
        return strtolower(trim(explode(';', $contentType, 2)[0])) === 'application/json';
    }
}
