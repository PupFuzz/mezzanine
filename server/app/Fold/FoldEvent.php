<?php

namespace App\Fold;

use App\Ingest\Counters;
use App\Ingest\KindRegistry;
use App\Ingest\Wire;

/**
 * One stored `events` row, with the accessors every projection needs.
 *
 * The accessors are TOLERANT ON PURPOSE, and the tolerance has a stated bound. `data` reached this
 * row through D1 § 12.1's eleven validation steps, which already refused anything malformed and
 * COERCED every unrecognised harness enum value to its unknown member — so a value the fold cannot
 * read is, by construction, a value the ingest chose to accept. Refusing it here would raise inside
 * `project()`, which § 6.5 answers by advancing the cursor past the event and badging the seat
 * `derivation_error`: a validation rule stricter than the ingest's, applied one plane too late,
 * turns a benign field into a lost event and a yellow desk.
 *
 * ⛔ `data` IS THE WIRE'S OWN SHAPE — A `stdClass` TREE — AND NOT AN ASSOCIATIVE ARRAY, and every
 * field read below goes through `App\Ingest\Wire::field()`, the accessor the ingest reads the same
 * fields through. The type holds what the store holds: `EventValidator` refuses a `data` that is not a
 * JSON object, and `BatchWriter`, the only writer of `events`, stores that object. A row that holds
 * anything else was damaged outside this application, so the tolerance above does not cover it:
 * `fromRow()` raises, and § 6.5's poison-event rule quarantines the event by name.
 *
 * What is NOT tolerated is a value outside a column's declared ENUM, because that is a write
 * MariaDB refuses. `enum()` maps anything unrecognised to `null`. An `attention.request`'s `source`
 * and `notification_kind` have NOT NULL columns, so there the insert still fails and § 6.5's
 * poison-event rule answers it, as `Projector`'s note on fabricated fallbacks says. A string the store
 * keeps in an ASCII column is the same case — a non-ASCII value is a write MariaDB refuses — and
 * `conforming()` answers it the same way, holding the value to its published format (card#9346).
 */
final class FoldEvent
{
    private function __construct(
        public readonly int $id,
        public readonly int $seatRef,
        public readonly string $eventId,
        public readonly int $batchRef,
        public readonly string $kind,
        public readonly string $eventTime,
        public readonly string $receivedAt,
        public readonly string $seqEpoch,
        public readonly int $seq,
        public readonly ?string $sessionId,
        public readonly \stdClass $data,
    ) {}

    /** @throws \TypeError when the row's `data` is not a JSON object */
    public static function fromRow(object $row): self
    {
        return new self(
            id: (int) $row->id,
            seatRef: (int) $row->seat_ref,
            eventId: $row->event_id,
            batchRef: (int) $row->batch_ref,
            kind: $row->kind,
            eventTime: $row->event_time,
            receivedAt: $row->received_at,
            seqEpoch: $row->seq_epoch,
            seq: (int) $row->seq,
            sessionId: $row->session_id,
            // Associative decode is off: it maps both `{}` and `[]` onto one PHP value, so a heartbeat's
            // `counters: {}` would reach `seat_state.heartbeat_counters` as `[]`, where § 6.4 declares
            // "last heartbeat's counters object, verbatim".
            data: json_decode((string) $row->data, false),
        );
    }

    /**
     * D1 § 6.0: "A missing key and an explicit `null` are the same thing." Truncation is to the
     * column's width and never to a bound this fold invents — the reporter clamped every value
     * before it wrote, and § 6.3 makes the column deliberately wider than D1's byte cap, so this
     * is a storage guard rather than a second sanitizer.
     */
    public function str(string $key, int $max): ?string
    {
        $value = Wire::field($this->data, $key);

        if (! is_string($value) || $value === '') {
            return null;
        }

        return mb_strlen($value) > $max ? mb_substr($value, 0, $max) : $value;
    }

    /**
     * ONE RANGE RULE, APPLIED TO BOTH WIRE ENCODINGS OF THE SAME VALUE.
     *
     * A JSON number and its string spelling are the same value, so they get the same answer: the
     * string is turned into an int FIRST — and only when it is a whole integer inside PHP's int
     * range, so nothing is clamped, though `filter_var` does tolerate surrounding whitespace — and
     * the single range test below then runs on the int whichever way it arrived. The predecessor of this
     * method tested the two encodings separately — `is_int($value) || ctype_digit($value)` — and the
     * two tests disagreed in both directions: `ctype_digit("-5000")` is false so the string was
     * refused while `is_int(-5000)` is true so the number was ACCEPTED and written to an UNSIGNED
     * column, and `ctype_digit` says yes to a digit string of any length so a magnitude above
     * `PHP_INT_MAX` was silently CLAMPED as a string while the same value as a JSON number decoded
     * to a float and was refused.
     *
     * ⛔ THE RANGE IS `>= 0`, AND IT BELONGS HERE RATHER THAN AT THE COLUMN. Every column this
     * method feeds is `UNSIGNED` in § 6.4 — durations, counts, ages, token totals, none of which has
     * a negative reading — so a negative is a value MariaDB would refuse, which is what `enum()` is
     * guarded against for the same reason. Widening the column instead would delete a constraint
     * that is doing its job.
     *
     * A refusal is `null` AND NOT A RAISE, which is the class contract above: every one of those
     * columns is nullable, the ingest does not type-check per-kind `data` fields, and raising here
     * would put § 6.5's poison-event rule between a reporter bug on one field and the whole event.
     */
    public function int(string $key): ?int
    {
        $value = Wire::field($this->data, $key);

        if (is_string($value)) {
            // `filter_var` and not `(int)`: the cast clamps anything above PHP_INT_MAX to it, which
            // invents a value the reporter never sent. This refuses it instead.
            $parsed = filter_var($value, FILTER_VALIDATE_INT);
            $value = $parsed === false ? null : $parsed;
        }

        if (! is_int($value) || $value < 0) {
            return null;
        }

        return $value;
    }

    /**
     * A `data` string held to its published FORMAT — the value, or `null` and one count.
     *
     * ⛔ THE INGEST CHECKS A BYTE BOUND AND NO PATTERN (D1 § 12.1 step 10), SO A VALUE OFF ITS FORMAT
     * REACHES THIS PLANE, AND WHERE ITS COLUMN IS ASCII IT USED TO TAKE THE WHOLE EVENT WITH IT
     * (card#9346). A non-ASCII value fails the write under the store's strict mode, the transaction
     * rolls back, and § 6.5's poison-event rule quarantines the event: on a heartbeat that rolled
     * back `last_heartbeat_received_at`, so one bad label drifted a healthy seat to `stale` with a
     * `derivation_error` badge. The operator's ruling on the card (D18, option (a)): the fold stores
     * `null` for the non-conforming field, counts it, and lands the rest of the event. Refusing the
     * batch at the ingest instead was declined.
     *
     * Every `data` string the fold writes into an ASCII column goes through here, with the pattern
     * D1 publishes for it (`App\Ingest\Wire` keeps the bodies). The whole published format is
     * checked, not only the charset, because a value off its pattern is one a conforming reporter
     * never sends: an ASCII `PM` in a protocol-agent column would be a name no roster member can
     * equal, and stored it would read as a declaration.
     *
     * Missing and `null` are not a violation (§ 6.0: they are one thing) and return `null`
     * uncounted. Anything else that does not match — `""` and a non-string included, as
     * `console_url` always counted them — is `format_refused.<key>`, counted ONCE per event and field however
     * many times a projection reads it (`StateRecompute` reads `harness_label` twice beside the
     * projection's own read). The count is per instance and is a row inside the attempt's
     * transaction, and `Fold` builds a fresh instance per transaction attempt — the window's, and
     * each of the poison-event rule's one-event attempts (card#11573) — so a rolled-back attempt
     * counts nothing and the attempt that lands counts once. The quarantine reads no `data` field.
     * A rebuild's replay counts nothing either: `Counters::replaying()` drops it.
     *
     * `$refusedAs` is for a NOT NULL column, where `null` cannot land: it is the value written in
     * place of a refused one, and it must be the stand-in D1 itself publishes for that case —
     * `tool_name`'s `INVALID_TOOL_NAME` is the only one. A missing value still returns `null`, so a
     * missing `tool_name` keeps § 6.5's poison-event answer (`Projector`'s note on fabricated
     * fallbacks): a name that never arrived and a name that failed its pattern are different facts.
     */
    public function conforming(string $key, string $pattern, ?string $refusedAs = null): ?string
    {
        $value = Wire::field($this->data, $key);

        if ($value === null) {
            return null;
        }

        if (Wire::conforms($value, $pattern)) {
            return $value;
        }

        if (! isset($this->refused[$key])) {
            $this->refused[$key] = true;
            Counters::seat($this->seatRef, Counters::FORMAT_REFUSED.$key);
        }

        return $refusedAs;
    }

    /** @var array<string, true> the keys `conforming()` has already counted for this event */
    private array $refused = [];

    /**
     * One of the members `KindRegistry` declares for this kind's `$key`, or `null` for anything else.
     * The registry is the list the ingest checks the same field against.
     */
    public function enum(string $key): ?string
    {
        $value = Wire::field($this->data, $key);
        $members = KindRegistry::KINDS[$this->kind]['enums'][$key]['members'];

        return is_string($value) && in_array($value, $members, true) ? $value : null;
    }
}
