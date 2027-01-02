<?php

namespace App\Console;

use Symfony\Component\Console\Output\OutputInterface;

/**
 * ⛔ THE ONE WAY THIS APPLICATION PRINTS A CREDENTIAL TO AN OPERATOR — the value shown is the
 * value that was stored, byte for byte, whatever characters it contains.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * `Illuminate\Console\Command::line()` writes with `OUTPUT_NORMAL`, so every byte goes through
 * `Symfony\Component\Console\Formatter\OutputFormatter::formatAndWrap()`, which consumes anything
 * shaped like `<style>` and unescapes `\<` and `\>`. `Illuminate\Support\Str::password()` draws from a
 * symbol set that contains `<`, `>` and `\`, so a password printed that way is now and then not the
 * password that was stored, and its holder cannot sign in.
 *
 * ⛔ WHY `OUTPUT_RAW` AND NOT `OutputFormatter::escape()`. `escape()` inserts backslashes that
 * `formatAndWrap()` is relied on to take out again, an inverse pair held across a vendored
 * dependency's versions. `OUTPUT_RAW` writes the bytes it is given. The cost is that the line carries
 * no colour. It selects a type and not a verbosity, so `-q` suppresses this line as it does any other.
 *
 * ⛔ EVERY COMMAND THAT PRINTS A SECRET PRINTS IT HERE — `mezzanine:user:create`,
 * `mezzanine:ingest-token:issue` and `mezzanine:feed-token:issue`. The two tokens are base64url
 * (`App\Support\RandomToken`), which carries none of the three characters; the property belongs to the
 * print rather than to the secret's alphabet, which the next caller's may not share.
 */
final class SecretLine
{
    /**
     * The commands' label column: two spaces, then a twelve-wide label.
     */
    private const LABEL_WIDTH = 12;

    public static function write(OutputInterface $output, string $label, #[\SensitiveParameter] string $value): void
    {
        $output->writeln(
            sprintf('  %-'.self::LABEL_WIDTH.'s%s', $label, $value),
            OutputInterface::OUTPUT_RAW,
        );
    }
}
