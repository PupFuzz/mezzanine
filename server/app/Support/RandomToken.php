<?php

namespace App\Support;

/**
 * The random part of every credential and id this server mints: `$bytes` bytes from a CSPRNG in
 * base64url without padding, so 32 bytes are 43 characters and 16 bytes are 22. The caller owns the
 * byte count and the prefix.
 */
final class RandomToken
{
    /** @param  int<1, max>  $bytes */
    public static function base64url(int $bytes): string
    {
        return rtrim(strtr(base64_encode(random_bytes($bytes)), '+/', '-_'), '=');
    }
}
