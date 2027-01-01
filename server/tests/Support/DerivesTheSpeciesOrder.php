<?php

namespace Tests\Support;

use App\Characters\SpeciesList;

trait DerivesTheSpeciesOrder
{
    /**
     * The preference order AS PUBLISHED (§ 6.13): the list rotated to start at the key's own draw — derived here from
     * the draw and the list, never through `SpeciesList::preference()`, the code under test.
     *
     * @return list<string>
     */
    private function preferenceOf(string $key): array
    {
        $keys = SpeciesList::current()->keys;
        $at = (int) array_search(SpeciesList::current()->drawOf($key), $keys, true);

        return array_merge(array_slice($keys, $at), array_slice($keys, 0, $at));
    }
}
