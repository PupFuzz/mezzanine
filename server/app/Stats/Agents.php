<?php

namespace App\Stats;

use App\Read\SeatIdentity;

/**
 * The agents of the record as one reader may see them (`docs/design/plan-16028-stats.md § 9.1`): each by its
 * `seat_id`, which is the name the floor shows.
 *
 * A retired agent's history stays, and no other page shows an observer that agent, so to an observer every
 * retired agent is one unnamed entry. The `seat_id` is hidden with the name because it is the name.
 */
final class Agents
{
    /** The key of the retired agents taken together. No `seat_id` can be it: one holds no underscore. */
    public const RETIRED = '_retired';

    /**
     * @param  array<int, string>  $keys  seat_ref => the key it is read under
     * @param  array<string, bool>  $retired  key => whether it is a retired agent's
     */
    private function __construct(private readonly array $keys, private readonly array $retired) {}

    public static function seenBy(bool $operator): self
    {
        $seats = SeatIdentity::query()->get(['seats.id', 'seats.seat_id', 'seats.retired_at']);

        // A store kept from per-install ids can hold a retired row and a live one of the same id.
        $live = $seats->whereNull('retired_at')->pluck('seat_id')->flip();
        $keys = $retired = [];

        foreach ($seats as $seat) {
            $gone = ! $live->has($seat->seat_id);
            $key = $gone && ! $operator ? self::RETIRED : $seat->seat_id;
            $keys[(int) $seat->id] = $key;
            $retired[$key] = $gone;
        }

        return new self($keys, $retired);
    }

    public function keyOf(int $seatRef): string
    {
        return $this->keys[$seatRef];
    }

    /**
     * @param  list<string>  $keys
     * @return list<int>|null their seat_refs, or null when one of them is no agent this reader may see
     */
    public function refs(array $keys): ?array
    {
        return array_diff($keys, $this->keys) === [] ? array_keys(array_intersect($this->keys, $keys)) : null;
    }

    /**
     * @param  list<int>  $seatRefs
     * @return list<array{key: string, seat_id: string|null, retired: bool}>
     */
    public function entries(array $seatRefs): array
    {
        $keys = array_unique(array_intersect_key($this->keys, array_flip($seatRefs)));
        sort($keys);        // in the seats' own order the retired entry's place would say where its name falls

        return array_map(fn (string $key): array => [
            'key' => $key, 'seat_id' => $key === self::RETIRED ? null : $key, 'retired' => $this->retired[$key],
        ], $keys);
    }
}
