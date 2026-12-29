<?php

namespace App\Stats;

/**
 * Arithmetic on half-open spans of milliseconds, `[from, to)`. A list of spans is in order and does not
 * overlap itself.
 */
final class Spans
{
    /**
     * The spans of `$length` ms that start at each of `$starts`, merged where they touch or overlap.
     *
     * @param  list<int>  $starts  in ascending order
     * @return list<array{int, int}>
     */
    public static function following(array $starts, int $length): array
    {
        return self::merged(array_map(fn (int $at): array => [$at, $at + $length], $starts));
    }

    /**
     * @param  list<array{0: int, 1: int}>  $spans  in order of their start
     * @return list<array{int, int}>
     */
    public static function merged(array $spans): array
    {
        $out = [];

        foreach ($spans as [$from, $to]) {
            $last = array_key_last($out);

            if ($last !== null && $from <= $out[$last][1]) {
                $out[$last][1] = max($out[$last][1], $to);
            } else {
                $out[] = [$from, $to];
            }
        }

        return $out;
    }

    /**
     * What `$a` and `$b` have in common. A third member of an `$a` span is kept on every piece of it.
     *
     * @param  list<array{0: int, 1: int, 2?: string}>  $a
     * @param  list<array{int, int}>  $b
     * @return list<array{0: int, 1: int, 2?: string}>
     */
    public static function common(array $a, array $b): array
    {
        $out = [];
        $i = $j = 0;

        while ($i < count($a) && $j < count($b)) {
            $from = max($a[$i][0], $b[$j][0]);
            $to = min($a[$i][1], $b[$j][1]);

            if ($from < $to) {
                $out[] = [$from, $to] + $a[$i];
            }

            $a[$i][1] < $b[$j][1] ? $i++ : $j++;
        }

        return $out;
    }

    /**
     * One span less each of `$gaps`. A gap that ends before it starts is empty and takes nothing away.
     *
     * @param  list<array{int, int}>  $gaps  in order of their end
     * @return list<array{int, int}>
     */
    public static function less(int $from, int $to, array $gaps): array
    {
        $out = [];

        foreach ([...$gaps, [$to, $to]] as [$start, $end]) {
            $start = min($start, $to);

            if ($from < $start) {
                $out[] = [$from, $start];
            }

            $from = max($from, $start, $end);
        }

        return $out;
    }

    /**
     * How much of one span falls in each `$size` ms bucket it touches.
     *
     * @return iterable<int, int> bucket start => ms
     */
    public static function byBucket(int $from, int $to, int $size): iterable
    {
        while ($from < $to) {
            $bucket = $from - $from % $size;
            $end = min($to, $bucket + $size);

            yield $bucket => $end - $from;

            $from = $end;
        }
    }
}
