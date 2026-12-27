<?php

namespace Tests\Feature\Floor;

/**
 * What the snack trip's test and the restroom break's test read the same way: the breaks a run drew, the desk a walker
 * left, and the chain of breaks its key gives it, re-derived in PHP from § 12's rows through this trait's own copy of the
 * character tree's seeded draw — never read from the page's module.
 *
 * The class names its break: `BREAK`, the prefix of the break's draw fields (`snack`, `restroom`), and `BREAK_ROW`, its
 * § 6.2 row (`A25`, `A26`). Each class holds its own runs and its own chains.
 */
trait FollowsACharactersBreak
{
    use ReadsTheDrawnScenes;

    /** @var array<string, array<string, mixed>> the shipped tree's runs, replayed once per process */
    private static array $runs = [];

    /** @var array<string, list<int>> */
    private static array $chains = [];

    /** § 12's rows of this break, read out of the document. @return array{gap: array{0: int, 1: int}, day: int, anchor: int, ...} */
    abstract private function section12(): array;

    /** One run of the shipped tree (cached), or of a planted copy. */
    private function breakRun(string $run, ?string $dir = null): array
    {
        return $dir === null ? self::$runs[$run] ??= $this->floorRun($run) : $this->floorRun($run, $dir);
    }

    /** @return list<array<string, mixed>> the breaks a frame draws (`BREAK_ROW` effects with frames), of one walker where named */
    private function trips(array $frame, ?string $walker = null): array
    {
        return array_values(array_filter($frame['scene']['effects'] ?? [], static fn (array $e): bool => $e['animation_id'] === self::BREAK_ROW
            && ($e['frames'] ?? 0) > 0 && ($walker === null || $e['walker_key'] === $walker)));
    }

    /** @return list<array<string, mixed>> the held rows of one id one seat wrote */
    private function held(array $result, string $key, string $id): array
    {
        return array_values(array_filter($result['animation_log'], static fn (array $r): bool => $r['class'] === 'held'
            && $r['animation_id'] === $id && $r['seat_id'] === $key));
    }

    private function drawsCharacter(array $frame, string $key): bool
    {
        return in_array('character', $this->kinds($this->deskIn($frame, $key)), true);
    }

    /** The first frame drawing a break of the walker — on a leg of kind `$legKind` where one is named — with its effect and its instant, or `null`. @return array{0: array, 1: array, 2: int}|null */
    private function anyTrip(array $result, string $walker, ?string $legKind = null): ?array
    {
        foreach ($this->drawn($result) as $r) {
            foreach ($this->trips($r['frame'], $walker) as $t) {
                if ($legKind === null || $t['leg_kind'] === $legKind) {
                    return [$r['frame'], $t, $r['at']];
                }
            }
        }

        return null;
    }

    /** The run's clock 0 as a corrected server instant, ms — its snapshot's `server_time`, which the run fetches at 0. */
    private function clockZero(string $run): int
    {
        $time = $this->fixture($run)['http']['/api/fleet/snapshot'][0]['body']['server_time'];

        return (int) round((float) (new \DateTimeImmutable($time))->format('U.u') * 1000);
    }

    /** The character tree's seeded draw (`resources/characters/seed.js`): FNV-1a over `key#field`, then fmix32. */
    private function seedDraw(string $key, string $field): int
    {
        $mul = static fn (int $a, int $b): int => (($a * ($b & 0xFFFF)) + ((($a * ($b >> 16)) & 0xFFFF) << 16)) & 0xFFFFFFFF;
        $h = 2166136261;

        foreach (unpack('C*', "{$key}#{$field}") as $byte) {
            $h = $mul($h ^ $byte, 16777619);
        }

        $h ^= $h >> 16;
        $h = $mul($h, 0x85EBCA6B);
        $h ^= $h >> 13;
        $h = $mul($h, 0xC2B2AE35);

        return $h ^ ($h >> 16);
    }

    /**
     * § 12's *Snack anchor* and *Snack gap*, or the restroom's two rows, re-derived: the start seconds of walker `$key`'s
     * breaks of day `$day`, from its anchor up to the next day's, each gap uniform over the range and narrowed only to land
     * a whole gap before the next anchor (§ 6.6 item 4).
     *
     * @return list<int>
     */
    private function chainOf(string $key, int $day): array
    {
        return self::$chains["{$key} {$day}"] ??= (function () use ($key, $day): array {
            $f = $this->section12();
            $anchor = fn (int $d): int => $d * $f['day'] + $this->seedDraw($key, self::BREAK."-anchor:{$d}") % $f['anchor'];
            $next = $anchor($day + 1);
            $starts = [$anchor($day)];

            for ($s = $starts[0]; $next - $s > $f['gap'][1];) {
                $hi = min($f['gap'][1], $next - $s - $f['gap'][0]);
                $s += $f['gap'][0] + $this->seedDraw($key, self::BREAK."-gap:{$s}") % ($hi - $f['gap'][0] + 1);
                $starts[] = $s;
            }

            return $starts;
        })();
    }

    /** The first break of `$key` after second `$after`, re-derived. */
    private function nextBreak(string $key, int $after): int
    {
        $f = $this->section12();

        for ($d = intdiv($after, $f['day']) - 1; ; $d++) {
            foreach ($this->chainOf($key, $d) as $s) {
                if ($s > $after) {
                    return $s;
                }
            }
        }
    }
}
