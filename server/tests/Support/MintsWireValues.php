<?php

namespace Tests\Support;

use Illuminate\Support\Carbon;

/** The ids, instants and server clock every rig that writes wire events of its own needs. */
trait MintsWireValues
{
    /**
     * A ULID in the reporter's own alphabet — `fleet-reporter.js`'s `CROCKFORD`, uppercase and
     * without I, L, O, U. A fixture generator using a different alphabet would make every test
     * exercise the refusal path instead of the one it names.
     */
    protected function ulid(): string
    {
        $alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
        $out = '';

        for ($i = 0; $i < 26; $i++) {
            $out .= $alphabet[random_int(0, 31)];
        }

        return $out;
    }

    protected function wireTime(int $ms): string
    {
        return (new \DateTimeImmutable('@'.intdiv($ms, 1000), new \DateTimeZone('UTC')))
            ->modify('+'.($ms % 1000).' milliseconds')
            ->format('Y-m-d\TH:i:s.v\Z');
    }

    protected function advanceServerClock(int $seconds): void
    {
        Carbon::setTestNow(Carbon::now()->addSeconds($seconds));
    }
}
