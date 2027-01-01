<?php

namespace Tests\Unit\Stats;

use App\Stats\Spans;
use PHPUnit\Framework\Attributes\TestWith;
use PHPUnit\Framework\TestCase;

class SpansTest extends TestCase
{
    /**
     * @param  list<array{int, int}>  $gaps
     * @param  list<array{int, int}>  $left
     */
    #[TestWith([[], [[10, 100]]])]
    #[TestWith([[[20, 30], [50, 60]], [[10, 20], [30, 50], [60, 100]]])]
    #[TestWith([[[90, 120]], [[10, 90]]], 'a gap that outlasts the span')]
    #[TestWith([[[120, 130]], [[10, 100]]], 'a gap past the span')]
    #[TestWith([[[50, 40]], [[10, 50], [50, 100]]], 'a gap that ends before it starts takes nothing away and counts nothing twice')]
    public function test_a_span_less_its_gaps(array $gaps, array $left): void
    {
        $this->assertSame($left, Spans::less(10, 100, $gaps));
    }
}
