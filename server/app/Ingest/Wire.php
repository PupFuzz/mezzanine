<?php

namespace App\Ingest;

use App\Support\Anchored;

/**
 * D1 § 6.0's type vocabulary, in one place, so the same reading of "ULID" or "rfc3339_ms" is used
 * everywhere the ingest checks one.
 */
final class Wire
{
    /*
     * The patterns below are UNANCHORED bodies, matched through `Anchored::pattern()`. Its `D` is what
     * refuses a value ending in a line break, which PCRE's bare `$` lets through.
     */

    /**
     * ULID = 26-char Crockford base32. The alphabet is `0123456789ABCDEFGHJKMNPQRSTVWXYZ` —
     * uppercase, and without `I`, `L`, `O`, `U`. It is `fleet-reporter.js`'s own `CROCKFORD`: a
     * pattern one character narrower than the producer's alphabet rejects a valid batch permanently
     * (§ 11.5).
     */
    public const ULID = '[0-9A-HJKMNP-TV-Z]{26}';

    /**
     * § 4.3 step 9's own pattern, quoted from § 12.1: "`kind` a string matching
     * `^[a-z]+\.[a-z_]+$`".
     */
    public const KIND = '[a-z]+\.[a-z_]+';

    /**
     * § 3.2. The reporter already replaces a value failing this with `null` and counts
     * `bad_session_id`, so a conforming reporter cannot reach the refusal — which is § 12.1
     * step 9's own justification for being strict there. It is enforced rather than assumed
     * because `sessions.session_id` and `events.session_id` are `ascii_bin` columns
     * (`docs/design/FLEET-STATE.md § 6.4`): a non-ASCII value would fail at the storage layer
     * instead, and a storage failure is a `5xx`, which § 11.5 makes RETRYABLE — an infinite
     * retry loop in place of one honest permanent refusal.
     */
    public const SESSION_ID = '[A-Za-z0-9._:-]{1,128}';

    /**
     * § 6.3's `console_url`: the claude.ai address of a session's console, and nothing
     * else. The ingest does NOT check it — § 12.1 step 10 refuses a published byte bound and no
     * pattern — so the FOLD does, before the value can reach the store or a link
     * (`App\Fold\Projector::turnStart()`): a value that fails it is stored as `NULL` and counted.
     */
    public const CONSOLE_URL = 'https:\/\/claude\.ai\/code\/session_[A-Za-z0-9]{8,64}';

    /*
     * The published FORMATS of the `data` strings the fold writes into an ASCII column
     * (`docs/design/FLEET-STATE.md § 6.4`), each beside the D1 row that publishes it. The ingest
     * checks none of them — § 12.1 step 10 refuses a byte bound and no pattern — so the fold does,
     * through `App\Fold\FoldEvent::conforming()`: a value off its format is stored `NULL` and
     * counted `format_refused.<field>` (D2 § 7.2). Each body carries its field's own
     * byte bound, so a value the ingest let through at its bound matches at the same length.
     * The `call_id`/`request_id` fields are D1 § 6.0 ULIDs and use `ULID`; `previous_session_id`
     * is a § 3.2 session id and uses `SESSION_ID`; the two protocol-agent fields are slugs and use
     * `App\Support\Slug::AGENT_NAME`.
     */

    /** D1 § 6.1's `harness_label` — `^[A-Za-z0-9._/-]+$`, ≤ 32 B. */
    public const HARNESS_LABEL = '[A-Za-z0-9._\/-]{1,32}';

    /** D1 § 6.5's `tool_name` — `^[A-Za-z0-9_.-]{1,64}$`, "else the literal `INVALID_TOOL_NAME`". */
    public const TOOL_NAME = '[A-Za-z0-9_.-]{1,64}';

    /** D1 § 6.5: the literal a `tool_name` that failed its pattern is sent as. */
    public const INVALID_TOOL_NAME = 'INVALID_TOOL_NAME';

    /**
     * D1 § 6.14's `board_fingerprint` — 16 lowercase hex, the first 16 of a SHA-256 over the
     * seat's normalized board API base; D2 § 6.4 stores it in an ASCII `CHAR(16)`.
     */
    public const BOARD_FINGERPRINT = '[0-9a-f]{16}';

    /** D2 § 6.4's `seats.board_user_id INT UNSIGNED` — the width D1 § 3.1 bounds `board_user_id` to. */
    public const BOARD_USER_MAX = 4_294_967_295;

    /** D1 § 6.7's `subagent_type` — `^[A-Za-z0-9_-]+$`, ≤ 32 B. */
    public const SUBAGENT_TYPE = '[A-Za-z0-9_-]{1,32}';

    /**
     * D1 § 6.5's `harness_call_ref` — "≤ 64 B, opaque". D1 publishes no pattern for it, so the only
     * format there is to hold it to is the column's: ASCII, which is what D2 § 6.4 stores it in.
     */
    public const HARNESS_CALL_REF = '[\x00-\x7F]{1,64}';

    /**
     * D1 § 4.2's `reporter_version` and `runtime_version`, held to their COLUMN's format: ASCII, the
     * charset D2 § 6.4 stores both in. The 1…24-byte bound is checked first, by
     * `BatchValidator`, as a refusal; this pattern is the null-and-count check that follows it.
     *
     * Not semver for `reporter_version`, though § 4.2 types it so: an ASCII build off the pattern is
     * stored as sent, because it is what `update_required` badges as a build that is not current
     * (`SchemaVersions::reporterIsOutdated()`, AT-D2-30's `0.3.0-dev`), and nulling it would clear
     * that badge. `runtime_version` is § 4.2's bare `string`, so the column's format is the only one
     * it has.
     */
    public const ENVELOPE_VERSION = '[\x00-\x7F]{1,24}';

    /** § 4.3 — `data` is kind-specific and ≤ 3 KiB serialized. */
    public const DATA_MAX_BYTES = 3072;

    /** § 4.2 — 1…200 elements. */
    public const MAX_EVENTS_PER_BATCH = 200;

    /** § 4.3 — `seq` is 1…2^53−1 ("all integers fit in a JS safe integer", § 6.0). */
    public const SEQ_MAX = 9007199254740991;

    /**
     * Serialize the way every cap in D1 is measured.
     *
     * § 6.14: "Both figures are on the serialized form with no insignificant whitespace —
     * `JSON.stringify`, which is the form every cap in this document is measured on". PHP's
     * defaults are NOT that form: `json_encode` escapes `/` as `\/` and non-ASCII as `\uXXXX`,
     * neither of which `JSON.stringify` does. The difference is not cosmetic on this wire —
     * `data.descriptor` is a sanitized command line full of slashes — so measuring D1's 3 KiB cap
     * with PHP's defaults would refuse batches the producer measured as in-bounds, and § 12.4
     * would take their ≤ 199 valid neighbours with them.
     */
    public static function serialize(mixed $value): string
    {
        return json_encode($value, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    }

    /**
     * `rfc3339_ms` = `YYYY-MM-DDTHH:MM:SS.sssZ`, UTC, always three fractional digits (§ 6.0) —
     * which is exactly what the reporter's `new Date(ms).toISOString()` produces.
     *
     * The parse is deliberately TOLERANT of the fractional-digit count and of an explicit
     * offset, and strict about nothing else: the value's only job here is to become a
     * `DATETIME(3)`, and refusing a parseable-but-differently-shaped timestamp would be a
     * permanent refusal (§ 11.5) bought for no correctness at all.
     */
    public static function parseTimestamp(mixed $value): ?\DateTimeImmutable
    {
        if (! is_string($value) || $value === '') {
            return null;
        }

        try {
            $dt = new \DateTimeImmutable($value);
        } catch (\Throwable) {
            return null;
        }

        return $dt->setTimezone(new \DateTimeZone('UTC'));
    }

    public static function isUlid(mixed $value): bool
    {
        return self::conforms($value, self::ULID);
    }

    /**
     * Is this value a string on the format `$pattern` publishes — the one match both planes that
     * null-and-count a value off its format use: the fold for a `data` field
     * (`App\Fold\FoldEvent::conforming()`) and the ingest for a batch-envelope field
     * (`BatchValidator`). A non-string is never on a string's format.
     */
    public static function conforms(mixed $value, string $pattern): bool
    {
        return is_string($value) && preg_match(Anchored::pattern($pattern), $value) === 1;
    }

    /**
     * Is this decoded value a JSON **object** (`{…}`) rather than a JSON **array** (`[…]`)?
     *
     * ⛔ THE ANSWER IS THE DECODER'S, AND NO PREDICATE ON A PHP ARRAY CAN GIVE IT. `json_decode($raw, true)`
     * decodes `{}` and `[]` TO THE SAME PHP VALUE, `[]`, so nothing written after it can tell them apart —
     * and both sides of the difference matter: D1 § 6.0 permits `{}` as an event whose every `data` field
     * is null, and § 12.1 refuses `[]`. Under § 12.4 refusing one event takes the batch's ≤ 199 valid
     * neighbours with it, permanently (§ 11.5). So `BodyReader` decodes objects as `stdClass`, and this
     * test is an `instanceof` and nothing else.
     *
     * ⛔ THERE IS NO ARRAY ARM. That decoder emits `stdClass` for a JSON object, a PHP LIST for a JSON array,
     * and a scalar, so an associative PHP array here is a hand-built one: a test that means "the empty
     * object" writes `(object) []`, the value the decoder produces for `{}`.
     */
    public static function isJsonObject(mixed $value): bool
    {
        return $value instanceof \stdClass;
    }

    /**
     * § 6.0: "A missing key and an explicit `null` are the same thing. The server normalises
     * missing → `null` before validation."
     *
     * It reads an `object` as well as an `array`: the decoded wire document is a `stdClass` tree
     * (`BodyReader`), and this is the ONE accessor every step of § 12.1 reads a field through. An
     * `(array)` cast at a call site would erase the object/array distinction `isJsonObject()` reads.
     *
     * @param  array<mixed>|object  $subject
     */
    public static function field(array|object $subject, string $key): mixed
    {
        return is_array($subject) ? ($subject[$key] ?? null) : ($subject->{$key} ?? null);
    }
}
