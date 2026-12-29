<?php

namespace Tests\Unit\Fold;

use App\Fold\Clock;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** `Clock::strict()` reads a time only as its format writes it, and `Clock::fromWire()` only what `Clock::wire()` writes. */
class ClockTest extends TestCase
{
    public function test_what_wire_writes_is_read_back_as_the_same_time(): void
    {
        foreach (['2026-08-23 14:23:14.201', '2026-08-23 14:23:14.000', '2024-02-29 23:59:59.999', '9999-12-31 23:59:59.999'] as $sql) {
            $this->assertSame($sql, Clock::fromWire(Clock::wire($sql)));
        }
    }

    #[DataProvider('notWireTimes')]
    public function test_any_other_spelling_is_refused(string $given): void
    {
        $this->expectException(\InvalidArgumentException::class);
        Clock::fromWire($given);
    }

    public function test_a_time_is_read_only_as_its_format_writes_it(): void
    {
        $this->assertSame('2024-02-29 00:00:00.000', Clock::sql(Clock::strict('Y-m-d', '2024-02-29')));

        foreach (['2026-02-29', '2026-8-05', '2026-08-05 ', "2026-08-05\0", 'today', ''] as $given) {
            $this->assertNull(Clock::strict('Y-m-d', $given), json_encode($given));
        }
    }

    /** @return array<string, array{string}> */
    public static function notWireTimes(): array
    {
        return [
            'nothing' => [''],
            'a day the month does not have' => ['2026-02-31T00:00:00.000Z'],
            '29 February in a common year' => ['2026-02-29T00:00:00.000Z'],
            'month 13' => ['2026-13-01T00:00:00.000Z'],
            'hour 25' => ['2026-08-05T25:00:00.000Z'],
            'one digit for the day and the hour' => ['2026-8-5T1:00:00.000Z'],
            'a two-digit year' => ['26-08-05T01:00:00.000Z'],
            'two fractional digits' => ['2026-08-05T01:00:00.12Z'],
            'no fraction' => ['2026-08-05T01:00:00Z'],
            'an offset' => ['2026-08-05T01:00:00.000+00:00'],
            'a NUL byte' => ["2026-08-05T01:00:00\0.000Z"],
            'a line break after it' => ["2026-08-05T01:00:00.000Z\n"],
        ];
    }
}
