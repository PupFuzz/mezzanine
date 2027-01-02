<?php

namespace App\Fold;

/**
 * `DATETIME(3)` ↔ milliseconds, in one place.
 *
 * Every timestamp this plane stores is a UTC `DATETIME` — `DATETIME(3)` everywhere but the stats
 * tables, whose bucket and gap bounds are whole seconds — and never `TIMESTAMP`, because MySQL
 * converts a `TIMESTAMP` by session time zone and does not convert a `DATETIME`
 * (`docs/design/FLEET-STATE.md § 6.3`). The store hands them back as `Y-m-d H:i:s.v` strings, so
 * every age arithmetic goes through here rather than through a `strtotime` at the call site, which
 * would silently pick up the process time zone. The wire's spelling of the same instant is written
 * and read here too; `App\Console\UtcTimeOption` spells it once more, among the forms a command
 * option may take.
 */
final class Clock
{
    public const FORMAT = 'Y-m-d H:i:s.v';

    private const WIRE = 'Y-m-d\TH:i:s.v\Z';

    public static function sql(\DateTimeInterface $at): string
    {
        return $at->format(self::FORMAT);
    }

    /** Milliseconds since the epoch, from a stored `DATETIME(3)` value. */
    public static function toMs(?string $sql): ?int
    {
        if ($sql === null || $sql === '') {
            return null;
        }

        $dt = \DateTimeImmutable::createFromFormat('!'.self::FORMAT, $sql, new \DateTimeZone('UTC'))
            // The one other form this value has: a whole second written without its `.000`, which the
            // strict format above does not parse. MariaDB writes the `.000` of a `DATETIME(3)`; the stats
            // tables' plain `DATETIME` bounds, which the stats series read passes here, come without it.
            ?: \DateTimeImmutable::createFromFormat('!Y-m-d H:i:s', $sql, new \DateTimeZone('UTC'));

        if ($dt === false) {
            throw new \InvalidArgumentException('not a DATETIME(3) value: '.$sql);
        }

        return (int) round((float) $dt->format('U.u') * 1000);
    }

    /** A stored `DATETIME(3)` value, from milliseconds since the epoch. */
    public static function fromMs(int $ms): string
    {
        return self::sql(self::moment($ms));
    }

    /**
     * The **wire** spelling of a stored `DATETIME(3)`: `docs/design/FLEET-STATE.md § 8.2.1`'s
     * `rfc3339_ms` — `2026-08-23T14:23:14.201Z`, always three fractional digits, always `Z`.
     */
    public static function wire(?string $sql): ?string
    {
        $ms = self::toMs($sql);

        return $ms === null ? null : self::wireFromMs($ms);
    }

    /**
     * The INVERSE of `wire()`: § 8.2.1's `rfc3339_ms` back to a stored `DATETIME(3)` value.
     *
     * A parameter a client round-trips through this server (`App\Read\TimelineCursor`) is read by the
     * exact inverse of what wrote it. Swapping the `T` and the `Z` out at the caller would also admit
     * `2026-08-23 14:23:14.201`, `…T…` without the `Z`, and a bare date with neither.
     *
     * @throws \InvalidArgumentException on anything that is not the spelling `wire()` emits
     */
    public static function fromWire(string $wire): string
    {
        return self::sql(self::strict(self::WIRE, $wire)
            ?? throw new \InvalidArgumentException('not an rfc3339_ms value: '.$wire));
    }

    /**
     * The UTC time `$given` names, or null unless it is written exactly as `$format` writes it.
     *
     * PHP's parser alone is looser: it carries 31 February over to March and takes one digit where the
     * format has two, so what it read is written out again and compared.
     */
    public static function strict(string $format, string $given): ?\DateTimeImmutable
    {
        try {
            $at = \DateTimeImmutable::createFromFormat('!'.$format, $given, new \DateTimeZone('UTC'));
        } catch (\ValueError) {
            return null;          // a NUL byte in the value
        }

        return $at !== false && $at->format($format) === $given ? $at : null;
    }

    public static function wireFromMs(int $ms): string
    {
        return self::wireAt(self::moment($ms));
    }

    /** The wire spelling of a moment in hand, which the caller holds in UTC: the `Z` is written, never computed. */
    public static function wireAt(\DateTimeInterface $at): string
    {
        return $at->format(self::WIRE);
    }

    /** The UTC moment `$ms` milliseconds after the epoch. */
    private static function moment(int $ms): \DateTimeImmutable
    {
        return (new \DateTimeImmutable('@'.intdiv($ms, 1000), new \DateTimeZone('UTC')))
            ->modify('+'.($ms % 1000).' milliseconds');
    }
}
