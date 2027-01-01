<?php

namespace Tests\Feature\Floor;

trait ReadsTheElevatorLeavesRow
{
    /** § 12's *Elevator leaves* row, read out of the document once per process. @return array{open: int, step: int, close: int} */
    private function door(): array
    {
        static $door = null;

        if ($door === null) {
            $this->assertSame(1, preg_match('/^\| \*\*Elevator leaves: opening \/ step \/ closing\*\* \| \*\*(\d+) \/ (\d+) \/ (\d+) frames\*\* \|/m', $this->floorMd(), $m),
                '§ 12 carries no *Elevator leaves* row in the form this test reads');
            $door = ['open' => (int) $m[1], 'step' => (int) $m[2], 'close' => (int) $m[3]];
        }

        return $door;
    }
}
